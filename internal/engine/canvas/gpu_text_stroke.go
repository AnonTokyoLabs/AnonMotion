package canvas

import (
	"image"
	"math"
	"sync"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

const gpuTextStrokeFastShaderSrc = `package main

var StrokeColor vec4
var FillColor vec4

func Fragment(dst vec4, pos vec2) vec4 {
	s := image0Sample(pos * pixelScale())
	out := vec4(0.0)
	if StrokeColor.a > 0.0 && s.g > 0.0 {
		sa := StrokeColor.a * s.g
		out = vec4(StrokeColor.rgb*sa, sa)
	}
	if FillColor.a > 0.0 && s.r > 0.0 {
		fa := FillColor.a * s.r
		out = vec4(FillColor.rgb*fa, fa) + out*(1.0-fa)
	}
	return out
}
`

const gpuTextStrokeShadowShaderSrc = `package main

var StrokeColor vec4
var FillColor vec4
var ShadowOffset vec2
var ShadowBlur float
var ShadowColor vec4

func sampleShadowAlpha(sp vec2, blur float) float {
	if blur <= 0.5 {
		return image0Sample(sp).g
	}
	sum := image0Sample(sp).g * 0.20
	rad1, rad2 := blur*0.45, blur*0.90
	const step6 = 1.0471975512
	for i := 0; i < 6; i++ {
		a1 := float(i) * step6
		sum += image0Sample(sp+vec2(cos(a1), sin(a1))*rad1).g * 0.08
		a2 := a1 + 0.5235987756
		sum += image0Sample(sp+vec2(cos(a2), sin(a2))*rad2).g * 0.0533333
	}
	return clamp(sum, 0.0, 1.0)
}

func Fragment(dst vec4, pos vec2) vec4 {
	sc := pixelScale()
	p := pos * sc
	out := vec4(0.0)

	if ShadowColor.a > 0.0 {
		shA := ShadowColor.a * sampleShadowAlpha(p-ShadowOffset*sc, max(ShadowBlur*sc, 0.0))
		if shA > 0.0 {
			out = vec4(ShadowColor.rgb*shA, shA)
		}
	}
	s := image0Sample(p)
	if StrokeColor.a > 0.0 && s.g > 0.0 {
		sa := StrokeColor.a * s.g
		out = vec4(StrokeColor.rgb*sa, sa) + out*(1.0-sa)
	}
	if FillColor.a > 0.0 && s.r > 0.0 {
		fa := FillColor.a * s.r
		out = vec4(FillColor.rgb*fa, fa) + out*(1.0-fa)
	}
	return out
}
`

var (
	getGPUTextStrokeFastShader = sync.OnceValue(func() *shader.Shader {
		return shader.MustCompile(gpuTextStrokeFastShaderSrc)
	})
	getGPUTextStrokeShadowShader = sync.OnceValue(func() *shader.Shader {
		return shader.MustCompile(gpuTextStrokeShadowShaderSrc)
	})
)

type textStrokeCacheKey struct {
	text       string
	fontFamily string
	fontSize   int
	fontWeight int
	italic     bool
	pad        int
	radiusQ    int
}

type textStrokeCacheEntry struct {
	bmp    *ui.Bitmap
	w, h   int
	tw, th float32
}

// TextStrokeCache caches pre-dilated glyph bitmaps (R=fill, G=stroke, A=255).
type TextStrokeCache struct {
	cache *adt.BoundedCache[textStrokeCacheKey, *textStrokeCacheEntry]
}

var globalTextStrokeCache = &TextStrokeCache{
	cache: adt.NewBoundedCache[textStrokeCacheKey, *textStrokeCacheEntry](adt.BoundedCacheOptions{
		InitCap:     256,
		MaxEntries:  4096,
		FIFO:        true,
		SingleEntry: true,
	}),
}

func NewTextStrokeCache() *TextStrokeCache { return globalTextStrokeCache }

type ringOffset struct {
	dx, dy float64
}

var ringOffsetsCache adt.SyncMap[int, []ringOffset]

func getRingOffsets(radiusQ int) []ringOffset {
	return ringOffsetsCache.LoadOrCompute(radiusQ, func() []ringOffset {
		r := float64(radiusQ) * 0.25
		offs := make([]ringOffset, 0, 72)
		addRing := func(n int, rad float64) {
			step := 2 * math.Pi / float64(n)
			for i := range n {
				a := float64(i) * step
				offs = append(offs, ringOffset{dx: math.Cos(a) * rad, dy: math.Sin(a) * rad})
			}
		}
		addRing(24, r)
		addRing(16, r*0.75)
		addRing(16, r*0.50)
		addRing(16, r*0.25)
		return offs
	})
}

func sampleBilinearAlpha(fill []uint8, cw, ch int, fx, fy float64) uint8 {
	if fx < 0 || fy < 0 || fx > float64(cw-1) || fy > float64(ch-1) {
		if fx < 0 {
			fx = 0
		} else if fx > float64(cw-1) {
			fx = float64(cw - 1)
		}
		if fy < 0 {
			fy = 0
		} else if fy > float64(ch-1) {
			fy = float64(ch - 1)
		}
	}
	x0 := int(fx)
	y0 := int(fy)
	x1 := min(x0+1, cw-1)
	y1 := min(y0+1, ch-1)
	tx := fx - float64(x0)
	ty := fy - float64(y0)
	r0 := y0 * cw
	r1 := y1 * cw
	v00 := float64(fill[r0+x0])
	v10 := float64(fill[r0+x1])
	v01 := float64(fill[r1+x0])
	v11 := float64(fill[r1+x1])
	top := v00 + (v10-v00)*tx
	bot := v01 + (v11-v01)*tx
	v := int(math.Round(top + (bot-top)*ty))
	if v > 255 {
		return 255
	}
	if v < 0 {
		return 0
	}
	return uint8(v)
}

func dilateAlphaCircular(fill []uint8, cw, ch, radiusQ int) []uint8 {
	dil := make([]uint8, len(fill))
	copy(dil, fill)
	if radiusQ <= 1 {
		return dil
	}
	minX, minY, maxX, maxY := cw, ch, -1, -1
	for y := range ch {
		row := y * cw
		for x := range cw {
			if fill[row+x] > 0 {
				if x < minX {
					minX = x
				}
				if x > maxX {
					maxX = x
				}
				if y < minY {
					minY = y
				}
				if y > maxY {
					maxY = y
				}
			}
		}
	}
	if maxX < 0 {
		return dil
	}
	ir := int(math.Ceil(float64(radiusQ)*0.25)) + 1
	xStart := max(0, minX-ir)
	xEnd := min(cw-1, maxX+ir)
	yStart := max(0, minY-ir)
	yEnd := min(ch-1, maxY+ir)
	offs := getRingOffsets(radiusQ)

	for y := yStart; y <= yEnd; y++ {
		row := y * cw
		fy := float64(y)
		for x := xStart; x <= xEnd; x++ {
			m := fill[row+x]
			if m == 255 {
				continue
			}
			fx := float64(x)
			for _, o := range offs {
				s := sampleBilinearAlpha(fill, cw, ch, fx+o.dx, fy+o.dy)
				if s > m {
					m = s
					if m == 255 {
						break
					}
				}
			}
			dil[row+x] = m
		}
	}
	return dil
}

func (tc *TextStrokeCache) getOrRender(c DrawCmd, pad, radiusQ int) *textStrokeCacheEntry {
	key := textStrokeCacheKey{c.Text, c.FontFamily, int(math.Round(float64(c.FontSize) * 10)), c.FontWeight, c.Italic, pad, radiusQ}
	return tc.cache.GetOrCompute(key, func() (*textStrokeCacheEntry, bool) {
		tw, th := MeasureTextCached(c.Text, c.FontFamily, c.FontSize, c.FontWeight, c.Italic)
		if tw < 1 {
			tw = c.FontSize
		}
		if th < 1 {
			th = c.FontSize * 1.25
		}
		cw := max(8, int(math.Ceil(float64(tw)))+pad*2+4)
		ch := max(8, int(math.Ceil(float64(th)))+pad*2+4)
		if cw > 2048 || ch > 2048 {
			return nil, false
		}
		capImg, measuredW := rasterizeWhiteSpan(c.baseSpan(), cw, ch, pad, 10000)
		if capImg == nil {
			return nil, false
		}
		if measuredW > 0 {
			tw = measuredW
		}
		fill := make([]uint8, cw*ch)
		b := capImg.Bounds()
		h := min(ch, b.Dy())
		w := min(cw, b.Dx())
		for y := range h {
			sRow := y * capImg.Stride
			dRow := y * cw
			for x := range w {
				sOff := sRow + x*4
				a := max(capImg.Pix[sOff], max(capImg.Pix[sOff+1], capImg.Pix[sOff+2]))
				if a > 0 {
					fill[dRow+x] = a
				}
			}
		}
		dil := dilateAlphaCircular(fill, cw, ch, radiusQ)
		rgba := image.NewRGBA(image.Rect(0, 0, cw, ch))
		for y := range ch {
			sRow := y * cw
			dRow := y * rgba.Stride
			for x := range cw {
				off := dRow + x*4
				rgba.Pix[off] = fill[sRow+x]
				rgba.Pix[off+1] = dil[sRow+x]
				rgba.Pix[off+2] = 0
				rgba.Pix[off+3] = 255
			}
		}
		return &textStrokeCacheEntry{bmp: ui.NewBitmap(rgba), w: cw, h: ch, tw: tw, th: th}, true
	})
}

// DrawGPUTextStroke renders stroked text using a cached pre-dilated glyph bitmap.
func DrawGPUTextStroke(p *ui.Painter, cache *TextStrokeCache, c DrawCmd) bool {
	if !c.HasStroke || c.StrokeW <= 0 || c.Text == "" {
		return false
	}
	radius := c.StrokeW * 0.5
	radiusQ := max(1, int(math.Round(float64(radius)*4)))
	extraPad := float64(radius)
	if c.HasShadow {
		extraPad = max(extraPad, max(math.Abs(float64(c.ShadowX)), math.Abs(float64(c.ShadowY)))+float64(c.ShadowBlur)+float64(radius))
	}
	pad := min(160, max(16, int(math.Ceil(extraPad+4)/16.0)*16))
	if cache == nil {
		cache = globalTextStrokeCache
	}
	ent := cache.getOrRender(c, pad, radiusQ)
	if ent == nil || ent.bmp == nil {
		return false
	}
	tx := alignOffsetX(c.X0, ent.tw, c.Align)
	dstRect := ui.Rect{X: tx - float32(pad), Y: c.Y0 - float32(pad), W: float32(ent.w), H: float32(ent.h)}

	if !c.HasShadow {
		getGPUTextStrokeFastShader().Draw(p, dstRect, shader.Options{
			Images: [4]*ui.Bitmap{ent.bmp},
			Uniforms: map[string]any{
				"StrokeColor": colorToVec4(c.StrokeCol),
				"FillColor":   colorToVec4(c.Color),
			},
		})
		return true
	}

	getGPUTextStrokeShadowShader().Draw(p, dstRect, shader.Options{
		Images: [4]*ui.Bitmap{ent.bmp},
		Uniforms: map[string]any{
			"StrokeColor":  colorToVec4(c.StrokeCol),
			"FillColor":    colorToVec4(c.Color),
			"ShadowOffset": [2]float32{c.ShadowX, c.ShadowY},
			"ShadowBlur":   c.ShadowBlur,
			"ShadowColor":  colorToVec4(c.ShadowCol),
		},
	})
	return true
}
