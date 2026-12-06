package canvas

import (
	"image"
	"math"
	"sync"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

const gpuTextStrokeShaderSrc = `package main

var Radius float
var StrokeColor vec4
var FillColor vec4
var ShadowOffset vec2
var ShadowBlur float
var ShadowColor vec4

func sampleRing16(p vec2, r float) float {
	m := 0.0
	const stepAng = 0.3926990817
	for i := 0; i < 16; i++ {
		a := float(i) * stepAng
		s := image0Sample(p + vec2(cos(a), sin(a))*r).a
		if s > m {
			m = s
		}
	}
	return m
}

func sampleRing24(p vec2, r float) float {
	m := 0.0
	const stepAng = 0.2617993878
	for i := 0; i < 24; i++ {
		a := float(i) * stepAng
		s := image0Sample(p + vec2(cos(a), sin(a))*r).a
		if s > m {
			m = s
		}
	}
	return m
}

func sampleDilated(p vec2, r float) float {
	dil := image0Sample(p).a
	if r > 0.25 {
		d1 := sampleRing16(p, r*0.25)
		d2 := sampleRing16(p, r*0.50)
		d3 := sampleRing16(p, r*0.75)
		d4 := sampleRing24(p, r)
		dil = max(dil, max(max(d1, d2), max(d3, d4)))
	}
	return dil
}

func sampleShadowAlpha(sp vec2, blur float, r float) float {
	if blur <= 0.5 {
		return sampleDilated(sp, r)
	}
	sum := sampleDilated(sp, r) * 0.20
	rad1, rad2 := blur*0.45, blur*0.90
	const step6 = 1.0471975512
	for i := 0; i < 6; i++ {
		a1 := float(i) * step6
		sum += sampleDilated(sp+vec2(cos(a1), sin(a1))*rad1, r) * 0.08
		a2 := a1 + 0.5235987756
		sum += sampleDilated(sp+vec2(cos(a2), sin(a2))*rad2, r) * 0.0533333
	}
	return clamp(sum, 0.0, 1.0)
}

func Fragment(dst vec4, pos vec2) vec4 {
	sc := pixelScale()
	p := pos * sc
	r := max(Radius*sc, 0.0)
	out := vec4(0.0)

	if ShadowColor.a > 0.0 {
		shA := ShadowColor.a * sampleShadowAlpha(p-ShadowOffset*sc, max(ShadowBlur*sc, 0.0), r)
		if shA > 0.0 {
			out = vec4(ShadowColor.rgb*shA, shA)
		}
	}
	base := image0Sample(p).a
	dil := sampleDilated(p, r)
	if StrokeColor.a > 0.0 && dil > 0.0 {
		sa := StrokeColor.a * dil
		out = vec4(StrokeColor.rgb*sa, sa) + out*(1.0-sa)
	}
	if FillColor.a > 0.0 && base > 0.0 {
		fa := FillColor.a * base
		out = vec4(FillColor.rgb*fa, fa) + out*(1.0-fa)
	}
	return out
}
`

var getGPUTextStrokeShader = sync.OnceValue(func() *shader.Shader {
	return shader.MustCompile(gpuTextStrokeShaderSrc)
})

type textStrokeCacheKey struct {
	text       string
	fontFamily string
	fontSize   int
	fontWeight int
	italic     bool
	pad        int
}

type textStrokeCacheEntry struct {
	bmp    *ui.Bitmap
	w, h   int
	tw, th float32
}

// TextStrokeCache holds process-wide immutable white-glyph *ui.Bitmap masks.
type TextStrokeCache struct {
	cache *boundedCache[textStrokeCacheKey, *textStrokeCacheEntry]
}

var globalTextStrokeCache = &TextStrokeCache{
	cache: newBoundedCache[textStrokeCacheKey, *textStrokeCacheEntry](64, 256, true, true),
}

func NewTextStrokeCache() *TextStrokeCache { return globalTextStrokeCache }

func (tc *TextStrokeCache) getOrRender(span ui.Span, pad int) *textStrokeCacheEntry {
	key := textStrokeCacheKey{span.Text, span.Font, int(math.Round(float64(span.Size) * 10)), span.Weight, span.Italic, pad}
	return tc.cache.getOrCompute(key, func() (*textStrokeCacheEntry, bool) {
		tw, th := MeasureTextCached(span.Text, span.Font, span.Size, span.Weight, span.Italic)
		if tw < 1 {
			tw = span.Size
		}
		if th < 1 {
			th = span.Size * 1.25
		}
		cw := max(8, int(math.Ceil(float64(tw)))+pad*2+4)
		ch := max(8, int(math.Ceil(float64(th)))+pad*2+4)
		if cw > 2048 || ch > 2048 {
			return nil, false
		}
		capImg, measuredW := rasterizeWhiteSpan(span, cw, ch, pad, 10000)
		if capImg == nil {
			return nil, false
		}
		if measuredW > 0 {
			tw = measuredW
		}
		rgba := image.NewRGBA(image.Rect(0, 0, cw, ch))
		b := capImg.Bounds()
		for y := range min(ch, b.Dy()) {
			for x := range min(cw, b.Dx()) {
				c := capImg.RGBAAt(b.Min.X+x, b.Min.Y+y)
				if a := max(c.R, max(c.G, c.B)); a > 0 {
					off := y*rgba.Stride + x*4
					rgba.Pix[off], rgba.Pix[off+1], rgba.Pix[off+2], rgba.Pix[off+3] = a, a, a, a
				}
			}
		}
		return &textStrokeCacheEntry{bmp: ui.NewBitmap(rgba), w: cw, h: ch, tw: tw, th: th}, true
	})
}

// DrawGPUTextStroke renders stroked (and optionally filled) text using a
// cached white-glyph *ui.Bitmap + circular morphological dilate Kage shader.
func DrawGPUTextStroke(p *ui.Painter, cache *TextStrokeCache, c DrawCmd) bool {
	if !c.HasStroke || c.StrokeW <= 0 || c.Text == "" {
		return false
	}
	radius := c.StrokeW * 0.5
	extraPad := float64(radius)
	if c.HasShadow {
		extraPad = max(extraPad, max(math.Abs(float64(c.ShadowX)), math.Abs(float64(c.ShadowY)))+float64(c.ShadowBlur)+float64(radius))
	}
	pad := min(160, max(16, int(math.Ceil(extraPad+4)/16.0)*16))
	if cache == nil {
		cache = globalTextStrokeCache
	}
	ent := cache.getOrRender(c.baseSpan(), pad)
	if ent == nil || ent.bmp == nil {
		return false
	}
	tx := alignOffsetX(c.X0, ent.tw, c.Align)
	dstRect := ui.Rect{X: tx - float32(pad), Y: c.Y0 - float32(pad), W: float32(ent.w), H: float32(ent.h)}

	var shCol [4]float32
	var shOff [2]float32
	var shBlur float32
	if c.HasShadow {
		shCol, shOff, shBlur = colorToVec4(c.ShadowCol), [2]float32{c.ShadowX, c.ShadowY}, c.ShadowBlur
	}
	getGPUTextStrokeShader().Draw(p, dstRect, shader.Options{
		Images: [4]*ui.Bitmap{ent.bmp},
		Uniforms: map[string]any{
			"Radius": radius, "StrokeColor": colorToVec4(c.StrokeCol), "FillColor": colorToVec4(c.Color),
			"ShadowOffset": shOff, "ShadowBlur": shBlur, "ShadowColor": shCol,
		},
	})
	return true
}
