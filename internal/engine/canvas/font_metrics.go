package canvas

import (
	"image"
	"math"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

type fontKey struct {
	family   string
	sizeBits uint32
	weight   int
	italic   bool
}

func makeFontKey(family string, size float32, weight int, italic bool) fontKey {
	return fontKey{family: family, sizeBits: math.Float32bits(size), weight: weight, italic: italic}
}

// WarmBitmaps pre-builds lazy mipmaps synchronously so parallel workers never stall.
func WarmBitmaps(bmps []*hk.Bitmap) {
	for _, b := range bmps {
		if b != nil {
			b.WarmMipmaps()
		}
	}
}

func rasterizeWhiteSpan(span hk.Span, cw, ch, pad int, maxW float32) (*image.RGBA, float32) {
	return hk.RasterizeSpan(span, cw, ch, pad, maxW)
}

type measureTextKey struct {
	text string
	fontKey
}

type measureTextSize struct{ w, h float32 }

var measureTextCache = adt.NewBoundedCache[measureTextKey, measureTextSize](adt.BoundedCacheOptions{
	InitCap:    512,
	MaxEntries: 8192,
})

// MeasureTextCached returns cached width and height for text shaped with the given font.
func MeasureTextCached(text, family string, size float32, weight int, italic bool) (float32, float32) {
	sz := measureTextCache.GetOrCompute(measureTextKey{text, makeFontKey(family, size, weight, italic)}, func() (measureTextSize, bool) {
		w, h := hk.MeasureText(text, hk.TextStyle{Family: family, Size: size, Weight: weight, Italic: italic}, 0)
		return measureTextSize{w: w, h: h}, true
	})
	return sz.w, sz.h
}

type fontMetricsKey struct {
	fontKey
	hasCJK bool
}

// FontLineMetrics stores real DirectWrite/CoreText line metrics for a font+size.
type FontLineMetrics struct {
	Baseline, Ascent, Descent, Height float32
}

var fontMetricsCache = adt.NewBoundedCache[fontMetricsKey, FontLineMetrics](adt.BoundedCacheOptions{
	InitCap:    128,
	MaxEntries: 1024,
})

func stringHasCJK(s string) bool {
	for _, r := range s {
		if r >= 0x2E80 {
			return true
		}
	}
	return false
}

// FontLineMetricsCached queries real DirectWrite/CoreText line metrics once per unique font+size.
func FontLineMetricsCached(text, family string, size float32, weight int, italic bool) FontLineMetrics {
	cjk := stringHasCJK(text)
	return fontMetricsCache.GetOrCompute(fontMetricsKey{makeFontKey(family, size, weight, italic), cjk}, func() (FontLineMetrics, bool) {
		probe := "Hg"
		if cjk {
			probe = "中"
		}
		layout := hk.ShapeTextShared(probe, hk.TextStyle{Family: family, Size: size, Weight: weight, Italic: italic}, 0)
		m := FontLineMetrics{Baseline: size * 0.88, Ascent: size * 0.88, Descent: size * 0.24, Height: layout.Height()}
		if ln, ok := layout.LineMetrics(0); ok {
			if ln.Baseline > 0 {
				m.Baseline = ln.Baseline
			}
			if ln.Ascent > 0 {
				m.Ascent = ln.Ascent
			}
			if ln.Descent > 0 {
				m.Descent = ln.Descent
			}
			if ln.Height > 0 {
				m.Height = ln.Height
			}
		}
		if m.Height <= 0 {
			m.Height = m.Baseline + m.Descent
		}
		return m, true
	})
}

// GlyphMask is a cached 1-bit rasterized glyph bitmap for crisp pixel-art text.
type GlyphMask struct {
	W, H       int
	Adv        int
	MinY, MaxY int
	Mask       []uint8
}

type glyphCacheKey struct {
	fontFamily string
	size       int
	threshold  uint8
	ch         string
}

var glyphCache = adt.NewBoundedCache[glyphCacheKey, *GlyphMask](adt.BoundedCacheOptions{
	InitCap:     64,
	SingleEntry: true,
})

// RasterizeGlyph renders a single character headlessly and thresholds its alpha into a 1-bit mask.
func RasterizeGlyph(ch string, size int, fontFamily string, threshold uint8) *GlyphMask {
	if size <= 0 {
		size = 12
	}
	if threshold == 0 {
		threshold = 105
	}
	return glyphCache.GetOrCompute(glyphCacheKey{fontFamily, size, threshold, ch}, func() (*GlyphMask, bool) {
		cw, chH := max(size*2, 16), max(size*2, 16)
		img, measuredW := rasterizeWhiteSpan(hk.Span{Text: ch, Style: hk.TextStyle{Size: float32(size), Weight: 700, Family: fontFamily}}, cw, chH, 0, float32(cw*2))
		minX, minY, maxX, maxY := cw, chH, -1, -1
		if img != nil {
			b := img.Bounds()
			for y := range min(chH, b.Dy()) {
				for x := range min(cw, b.Dx()) {
					c := img.RGBAAt(b.Min.X+x, b.Min.Y+y)
					if max(c.R, max(c.G, c.B)) >= threshold {
						minX, maxX = min(minX, x), max(maxX, x)
						minY, maxY = min(minY, y), max(maxY, y)
					}
				}
			}
		}
		adv := int(math.Round(float64(measuredW)))
		if adv < 1 {
			adv = max(size/2, 4)
		}
		if maxX < minX || maxY < minY {
			return &GlyphMask{Adv: adv}, true
		}
		w, h := maxX-minX+1, maxY-minY+1
		mask := make([]uint8, w*h)
		b := img.Bounds()
		for y := range h {
			for x := range w {
				c := img.RGBAAt(b.Min.X+minX+x, b.Min.Y+minY+y)
				if max(c.R, max(c.G, c.B)) >= threshold {
					mask[y*w+x] = 1
				}
			}
		}
		return &GlyphMask{W: w, H: h, Adv: max(adv, w+1), MinY: minY, MaxY: maxY, Mask: mask}, true
	})
}
