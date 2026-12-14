package engine

import (
	"fmt"
	"image"
	"image/color"
	"math"
	"strings"

	amshader "github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/shader"
)

var bayer4x4 = [4][4]uint8{
	{0, 8, 2, 10}, {12, 4, 14, 6}, {3, 11, 1, 9}, {15, 7, 13, 5},
}

func pixelDims(r *engine.Realm, propsObj *engine.Object) (int, int) {
	pw, ph := 320, 180
	if propsObj != nil {
		if v := propIntOr(r, propsObj, "pixelWidth", 0); v > 0 {
			pw = v
		}
		if v := propIntOr(r, propsObj, "pixelHeight", 0); v > 0 {
			ph = v
		}
	}
	return pw, ph
}

// buildPixelBitmap evaluates PixelCanvas pixels/draw into an immutable *hk.Bitmap.
func (vm *workerVM) buildPixelBitmap(r *engine.Realm, propsObj *engine.Object) (*hk.Bitmap, int, int, error) {
	pw, ph := pixelDims(r, propsObj)
	hasShader := false
	img := image.NewRGBA(image.Rect(0, 0, pw, ph))

	if propsObj != nil {
		if sv, ok := propVal(r, propsObj, keyShader); ok && sv.IsObject() {
			hasShader = true
		}
		if pixVal, ok := propVal(r, propsObj, engine.InternKey("pixels")); ok && !pixVal.IsNullish() {
			if engine.IsCallable(pixVal) {
				res, err := vm.rt.CallFunction(pixVal, moejs.Undefined())
				if err != nil {
					return nil, pw, ph, err
				}
				pixVal = res
			}
			if pixVal.IsObject() {
				if elems, ok := pixVal.AsObject().TypedArrayElements(); ok {
					if srcBytes, ok := elems.([]uint8); ok {
						copy(img.Pix, srcBytes)
					}
				}
			}
		} else if drawFn, ok := propVal(r, propsObj, engine.InternKey("draw")); ok && engine.IsCallable(drawFn) {
			if err := runPixelDraw(vm, img, drawFn); err != nil {
				return nil, pw, ph, err
			}
		}
	}

	bmp := hk.NewBitmap(img)
	if !hasShader {
		bmp = bmp.Pixelated()
	}
	return bmp, pw, ph, nil
}

// buildPixelCanvasElement renders an integer-resolution pixel buffer with
// nearest-neighbor scaling or an optional user-supplied GPU shader pass
// (binding the pixel buffer as image0 with SrcW/SrcH uniforms).
func (vm *workerVM) buildPixelCanvasElement(r *engine.Realm, propsObj *engine.Object) (*ui.Element, error) {
	if vm.audioOnly || vm.skipCanvas {
		return ui.Box(), nil
	}
	pw, ph := pixelDims(r, propsObj)
	bmp, ok := vm.precomp.nextBitmap()
	if !ok {
		var err error
		if bmp, pw, ph, err = vm.buildPixelBitmap(r, propsObj); err != nil {
			return ui.Box(), err
		}
	}

	if propsObj != nil {
		if sv, ok := propVal(r, propsObj, keyShader); ok && sv.IsObject() {
			var sh *shader.Shader
			uniforms := initUniforms(vm)
			uniforms["SrcW"], uniforms["SrcH"] = float32(pw), float32(ph)
			imgs := [4]*hk.Bitmap{bmp}

			if cd, isCD := vm.resolveShaderDesc(sv); isCD {
				if !cd.enabled {
					return ui.Box(), nil
				}
				if cd.kage != "" {
					var cerr error
					if sh, cerr = amshader.GetCachedDynamic(cd.kage); cerr != nil {
						return ui.Box(), fmt.Errorf("<PixelCanvas>: %w", cerr)
					}
					for k, v := range cd.uniforms {
						uniforms[k] = v
					}
				}
			} else if kind, id, ok := extractAssetHandle(r, sv); ok && kind == "shader" {
				var err error
				if sh, err = lookupShaderAsset(vm, id, "<PixelCanvas>"); err != nil {
					return ui.Box(), err
				}
			}
			if sh != nil {
				if uv, ok := propVal(r, propsObj, keyUniforms); ok && uv.IsObject() {
					if raw, err := vm.rt.ToGo(uv); err == nil {
						mergeUniforms(uniforms, raw)
					}
				}
				opts := shader.Options{Uniforms: uniforms, Images: imgs}
				el := ui.Box()
				el.Draw = func(p *hk.Painter, rect hk.Rect) { sh.Draw(p, rect, opts) }
				return el, nil
			}
		}
	}
	return ui.Image(bmp), nil
}

func runPixelDraw(vm *workerVM, img *image.RGBA, drawFn engine.Value) error {
	w, h := img.Bounds().Dx(), img.Bounds().Dy()
	alive := true
	defer func() { alive = false }()

	fn := func(h func(*engine.Realm, []engine.Value) error) any {
		return guardedVoid(&alive, "PixelCanvas context used after draw() callback returned", h)
	}
	setPx := func(x, y int, c color.RGBA) {
		if x < 0 || y < 0 || x >= w || y >= h || c.A == 0 {
			return
		}
		off := img.PixOffset(x, y)
		if c.A == 255 {
			img.Pix[off], img.Pix[off+1], img.Pix[off+2], img.Pix[off+3] = c.R, c.G, c.B, 255
			return
		}
		sa, ia := uint32(c.A), 255-uint32(c.A)
		img.Pix[off] = uint8((uint32(c.R)*sa + uint32(img.Pix[off])*ia) / 255)
		img.Pix[off+1] = uint8((uint32(c.G)*sa + uint32(img.Pix[off+1])*ia) / 255)
		img.Pix[off+2] = uint8((uint32(c.B)*sa + uint32(img.Pix[off+2])*ia) / 255)
		img.Pix[off+3] = uint8(min(uint32(img.Pix[off+3])+sa, 255))
	}
	setBlock := func(x0, y0, scale int, col color.RGBA) {
		for sy := range scale {
			for sx := range scale {
				setPx(x0+sx, y0+sy, col)
			}
		}
	}
	toRGBA := func(s string) (color.RGBA, error) {
		col, err := parseColor(s)
		if err != nil {
			return color.RGBA{}, err
		}
		srgb := col.SRGB()
		return color.RGBA{R: srgb.R, G: srgb.G, B: srgb.B, A: srgb.A}, nil
	}
	argRGBA := func(r *engine.Realm, args []engine.Value, i int) (color.RGBA, error) {
		return toRGBA(argStr(r, args, i, ""))
	}

	pxAPI := map[string]any{
		"width": w, "height": h,
		"clear": fn(func(r *engine.Realm, args []engine.Value) error {
			c, err := argRGBA(r, args, 0)
			if err != nil {
				return err
			}
			for i := 0; i < len(img.Pix); i += 4 {
				img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = c.R, c.G, c.B, c.A
			}
			return nil
		}),
		"set": fn(func(r *engine.Realm, args []engine.Value) error {
			c, err := argRGBA(r, args, 2)
			if err == nil {
				setPx(int(math.Floor(argNum(r, args, 0, 0))), int(math.Floor(argNum(r, args, 1, 0))), c)
			}
			return err
		}),
		"rect": fn(func(r *engine.Realm, args []engine.Value) error {
			c, err := argRGBA(r, args, 4)
			if err != nil {
				return err
			}
			x0, y0 := int(math.Floor(argNum(r, args, 0, 0))), int(math.Floor(argNum(r, args, 1, 0)))
			rw, rh := argInt(r, args, 2, 0), argInt(r, args, 3, 0)
			for dy := range rh {
				for dx := range rw {
					setPx(x0+dx, y0+dy, c)
				}
			}
			return nil
		}),
		"circle": fn(func(r *engine.Realm, args []engine.Value) error {
			c, err := argRGBA(r, args, 3)
			if err != nil {
				return err
			}
			cx, cy, rad := argInt(r, args, 0, 0), argInt(r, args, 1, 0), argInt(r, args, 2, 0)
			for dy := -rad; dy <= rad; dy++ {
				for dx := -rad; dx <= rad; dx++ {
					if dx*dx+dy*dy <= rad*rad {
						setPx(cx+dx, cy+dy, c)
					}
				}
			}
			return nil
		}),
		"line": fn(func(r *engine.Realm, args []engine.Value) error {
			c, err := argRGBA(r, args, 4)
			if err != nil {
				return err
			}
			x0, y0, x1, y1 := argInt(r, args, 0, 0), argInt(r, args, 1, 0), argInt(r, args, 2, 0), argInt(r, args, 3, 0)
			dx, dy := int(math.Abs(float64(x1-x0))), -int(math.Abs(float64(y1-y0)))
			sx, sy := -1, -1
			if x0 < x1 {
				sx = 1
			}
			if y0 < y1 {
				sy = 1
			}
			for errB := dx + dy; ; {
				setPx(x0, y0, c)
				if x0 == x1 && y0 == y1 {
					break
				}
				e2 := 2 * errB
				if e2 >= dy {
					errB += dy
					x0 += sx
				}
				if e2 <= dx {
					errB += dx
					y0 += sy
				}
			}
			return nil
		}),
		"ditherGrad": fn(func(r *engine.Realm, args []engine.Value) error {
			c1, err := argRGBA(r, args, 4)
			if err != nil {
				return err
			}
			c2, err := argRGBA(r, args, 5)
			if err != nil {
				return err
			}
			x0, y0 := int(math.Floor(argNum(r, args, 0, 0))), int(math.Floor(argNum(r, args, 1, 0)))
			rw, rh := argInt(r, args, 2, 0), argInt(r, args, 3, 0)
			for dy := range rh {
				thresh := uint8(math.Round(float64(dy) / float64(max(rh-1, 1)) * 16.0))
				for dx := range rw {
					px, py := x0+dx, y0+dy
					if bayer4x4[py&3][px&3] < thresh {
						setPx(px, py, c2)
					} else {
						setPx(px, py, c1)
					}
				}
			}
			return nil
		}),
		"sprite": fn(func(r *engine.Realm, args []engine.Value) error {
			rows, err := jsStringSlice(r, moejs.Arg(args, 0))
			if err != nil {
				return err
			}
			rawPal, err := vm.rt.ToGo(moejs.Arg(args, 1))
			if err != nil {
				return err
			}
			palMap, _ := rawPal.(map[string]any)
			pal := make(map[byte]color.RGBA, len(palMap))
			for k, v := range palMap {
				if len(k) == 1 {
					if cs, ok := asString(v); ok && cs != "" {
						if col, err := toRGBA(cs); err == nil {
							pal[k[0]] = col
						}
					}
				}
			}
			x0, y0 := int(math.Floor(argNum(r, args, 2, 0))), int(math.Floor(argNum(r, args, 3, 0)))
			scale := max(1, argInt(r, args, 4, 1))
			flipX := moejs.Arg(args, 5).IsTrue()
			for ry, row := range rows {
				for rx := range len(row) {
					ch := row[rx]
					if col, ok := pal[ch]; ok && ch != '.' && ch != ' ' {
						gx := rx
						if flipX {
							gx = len(row) - 1 - rx
						}
						setBlock(x0+gx*scale, y0+ry*scale, scale, col)
					}
				}
			}
			return nil
		}),
		"text": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argRGBA(r, args, 3)
			if err != nil {
				return err
			}
			x0, y0 := int(math.Floor(argNum(r, args, 1, 0))), int(math.Floor(argNum(r, args, 2, 0)))
			scale := max(1, argInt(r, args, 4, 1))
			for _, ch := range strings.ToUpper(argStr(r, args, 0, "")) {
				glyph := pixelFont5x7[ch]
				for row := range 7 {
					for bit := range 5 {
						if (glyph[row]>>(4-bit))&1 == 1 {
							setBlock(x0+bit*scale, y0+row*scale, scale, col)
						}
					}
				}
				x0 += 6 * scale
			}
			return nil
		}),
	}

	apiVal, err := vm.rt.FromGo(pxAPI)
	if err != nil {
		return err
	}
	_, err = vm.rt.CallFunction(drawFn, moejs.Undefined(), apiVal)
	return err
}

var pixelFont5x7 = map[rune][7]uint8{
	'A': {0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}, 'B': {0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E},
	'C': {0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E}, 'D': {0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C},
	'E': {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F}, 'F': {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10},
	'G': {0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F}, 'H': {0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11},
	'I': {0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E}, 'J': {0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0C},
	'K': {0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11}, 'L': {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F},
	'M': {0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11}, 'N': {0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11},
	'O': {0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}, 'P': {0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10},
	'Q': {0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D}, 'R': {0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11},
	'S': {0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E}, 'T': {0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04},
	'U': {0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}, 'V': {0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04},
	'W': {0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11}, 'X': {0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11},
	'Y': {0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04}, 'Z': {0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F},
	'0': {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}, '1': {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E},
	'2': {0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F}, '3': {0x1E, 0x01, 0x01, 0x0E, 0x01, 0x01, 0x1E},
	'4': {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}, '5': {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E},
	'6': {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}, '7': {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08},
	'8': {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}, '9': {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C},
	'!': {0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04}, '?': {0x0E, 0x11, 0x01, 0x06, 0x04, 0x00, 0x04},
	'.': {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04}, ':': {0x00, 0x04, 0x00, 0x00, 0x00, 0x04, 0x00},
	'-': {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00}, '+': {0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00},
	'/': {0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10}, ' ': {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00},
}
