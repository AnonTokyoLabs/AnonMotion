package canvas

import (
	"image"
	"math"
	"sync"

	"github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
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

type boundedCache[K comparable, V any] struct {
	mu          sync.RWMutex
	computeMu   sync.Mutex
	m           map[K]V
	order       []K
	maxEntries  int
	fifo        bool
	singleEntry bool
}

func newBoundedCache[K comparable, V any](initCap, maxEntries int, fifo, singleEntry bool) *boundedCache[K, V] {
	return &boundedCache[K, V]{m: make(map[K]V, initCap), maxEntries: maxEntries, fifo: fifo, singleEntry: singleEntry}
}

func (c *boundedCache[K, V]) getOrCompute(key K, compute func() (V, bool)) V {
	c.mu.RLock()
	if v, ok := c.m[key]; ok {
		c.mu.RUnlock()
		return v
	}
	c.mu.RUnlock()

	if c.singleEntry {
		c.computeMu.Lock()
		defer c.computeMu.Unlock()
		c.mu.RLock()
		if v, ok := c.m[key]; ok {
			c.mu.RUnlock()
			return v
		}
		c.mu.RUnlock()
	}

	v, store := compute()
	if !store {
		return v
	}
	c.mu.Lock()
	if c.maxEntries > 0 {
		if c.fifo {
			if len(c.order) >= c.maxEntries {
				delete(c.m, c.order[0])
				c.order = c.order[1:]
			}
			c.order = append(c.order, key)
		} else if len(c.m) >= c.maxEntries {
			clear(c.m)
		}
	}
	c.m[key] = v
	c.mu.Unlock()
	return v
}

type whiteSpanRequest struct {
	active    bool
	span      ui.Span
	pad       int
	maxW      float32
	measuredW float32
}

var (
	rasterTesterMu sync.Mutex
	rasterTester   *ui.Tester
	rasterBox      ui.Element
	rasterTesterW  int
	rasterTesterH  int
	rasterReq      whiteSpanRequest
	rasterWarmBmps []*ui.Bitmap
)

func nextRasterDim(need, cur int) int {
	dim := max(cur, 256)
	for dim < need && dim < 2048 {
		dim *= 2
	}
	return min(dim, 2048)
}

func ensureRasterTesterLocked(cw, ch int) {
	if rasterTester != nil && cw <= rasterTesterW && ch <= rasterTesterH {
		return
	}
	rasterTesterW = nextRasterDim(cw, rasterTesterW)
	rasterTesterH = nextRasterDim(ch, rasterTesterH)
	rasterReq.active = false
	rasterTester = ui.NewTester(func() {
		ui.Box().Ref(&rasterBox).Style(style.Width(style.Fill), style.Height(style.Fill), style.Background(style.RGB(0, 0, 0))).Draw(func(p *ui.Painter, _ ui.Rect) {
			if len(rasterWarmBmps) > 0 {
				for _, b := range rasterWarmBmps {
					p.Image(b, ui.Rect{W: 1, H: 1}, ui.FillBox)
				}
				return
			}
			if !rasterReq.active {
				return
			}
			if mw, _ := p.RichText(float32(rasterReq.pad), float32(rasterReq.pad), rasterReq.maxW, rasterReq.span); mw > 0 {
				rasterReq.measuredW = mw
			}
		})
	}, float32(rasterTesterW), float32(rasterTesterH))
	rasterTester.SetScale(1)
}

// WarmBitmaps pre-builds lazy mipmaps synchronously on the shared ui.Tester.
func WarmBitmaps(bmps []*ui.Bitmap) {
	if len(bmps) == 0 {
		return
	}
	rasterTesterMu.Lock()
	defer rasterTesterMu.Unlock()

	ensureRasterTesterLocked(4, 4)
	rasterReq.active = false
	rasterWarmBmps = bmps
	rasterBox.Repaint()
	rasterTester.Frame()
	rasterWarmBmps = nil
}

func rasterizeWhiteSpan(span ui.Span, cw, ch, pad int, maxW float32) (*image.RGBA, float32) {
	if cw <= 0 || ch <= 0 || cw > 2048 || ch > 2048 {
		return nil, 0
	}
	span.Style = style.Of(span.Style, style.TextColor(style.RGB(255, 255, 255)))

	rasterTesterMu.Lock()
	defer rasterTesterMu.Unlock()

	ensureRasterTesterLocked(cw, ch)
	rasterWarmBmps = nil
	rasterReq = whiteSpanRequest{active: true, span: span, pad: pad, maxW: maxW}
	rasterBox.Repaint()
	rasterTester.Frame()
	measuredW := rasterReq.measuredW
	src := rasterTester.Image()
	rasterReq.active = false
	if src == nil {
		return nil, measuredW
	}
	b := src.Bounds()
	w := min(cw, b.Dx())
	h := min(ch, b.Dy())
	out := image.NewRGBA(image.Rect(0, 0, cw, ch))
	for y := range h {
		sOff := (b.Min.Y+y-b.Min.Y)*src.Stride + 0
		dOff := y * out.Stride
		copy(out.Pix[dOff:dOff+w*4], src.Pix[sOff:sOff+w*4])
	}
	return out, measuredW
}

type measureTextKey struct {
	text string
	fontKey
}

type measureTextSize struct{ w, h float32 }

var measureTextCache = newBoundedCache[measureTextKey, measureTextSize](512, 8192, false, false)

// MeasureTextCached returns cached width and height for text shaped with the given font.
func MeasureTextCached(text, family string, size float32, weight int, italic bool) (float32, float32) {
	sz := measureTextCache.getOrCompute(measureTextKey{text, makeFontKey(family, size, weight, italic)}, func() (measureTextSize, bool) {
		l := ui.ShapeText(text, style.Of(style.Font(family), style.FontSize(size), style.FontWeight(style.Weight(weight)), style.Italic(italic)), 0)
		return measureTextSize{w: l.Width, h: l.Height}, true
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

var fontMetricsCache = newBoundedCache[fontMetricsKey, FontLineMetrics](128, 1024, false, false)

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
	return fontMetricsCache.getOrCompute(fontMetricsKey{makeFontKey(family, size, weight, italic), cjk}, func() (FontLineMetrics, bool) {
		probe := "Hg"
		if cjk {
			probe = "中"
		}
		layout := ui.ShapeText(probe, style.Of(style.Font(family), style.FontSize(size), style.FontWeight(style.Weight(weight)), style.Italic(italic)), 0)
		m := FontLineMetrics{Baseline: size * 0.88, Ascent: size * 0.88, Descent: size * 0.24, Height: layout.Height}
		if len(layout.Lines) > 0 {
			ln := layout.Lines[0]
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

var glyphCache = newBoundedCache[glyphCacheKey, *GlyphMask](64, 0, false, true)

// RasterizeGlyph renders a single character headlessly and thresholds its alpha into a 1-bit mask.
func RasterizeGlyph(ch string, size int, fontFamily string, threshold uint8) *GlyphMask {
	if size <= 0 {
		size = 12
	}
	if threshold == 0 {
		threshold = 105
	}
	return glyphCache.getOrCompute(glyphCacheKey{fontFamily, size, threshold, ch}, func() (*GlyphMask, bool) {
		cw, chH := max(size*2, 16), max(size*2, 16)
		img, measuredW := rasterizeWhiteSpan(ui.Span{Text: ch, Style: style.Of(style.FontSize(float32(size)), style.FontWeight(700), style.Font(fontFamily))}, cw, chH, 0, float32(cw*2))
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
