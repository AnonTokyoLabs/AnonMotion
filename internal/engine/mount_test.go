package engine

import (
	"image"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func renderStillFixture(t *testing.T, parts ...string) *image.RGBA {
	t.Helper()
	entry := testdataPath(parts...)
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img, err := render.Still(eng.Composition(), 0, render.Options{})
	if err != nil {
		t.Fatalf("Still(%s): %v", entry, err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS runtime error (%s): %v", entry, err)
	}
	return img
}

func maxPixelDiff(a, b *image.RGBA) (diffPixels, maxDiff int) {
	bounds := a.Bounds()
	abs := func(v int) int {
		if v < 0 {
			return -v
		}
		return v
	}
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			ca, cb := a.RGBAAt(x, y), b.RGBAAt(x, y)
			d := max(abs(int(ca.R)-int(cb.R)), max(abs(int(ca.G)-int(cb.G)), max(abs(int(ca.B)-int(cb.B)), abs(int(ca.A)-int(cb.A)))))
			if d > 2 {
				diffPixels++
				if d > maxDiff {
					maxDiff = d
				}
			}
		}
	}
	return diffPixels, maxDiff
}

// An absolutely positioned element with a multi-effect chain must render at
// its own left/top without doubling the offset.
func TestMultiEffectChainKeepsAbsolutePosition(t *testing.T) {
	img := renderStillFixture(t, "mount", "fx_absolute_pos.tsx")
	red := func(x, y int) bool {
		c := img.RGBAAt(x, y)
		return c.R > 200 && c.G < 40 && c.B < 40
	}
	if !red(150, 90) {
		t.Fatalf("expected red box centre at (150,90), got %v", img.RGBAAt(150, 90))
	}
	if red(270, 90) {
		t.Fatalf("box rendered at a doubled offset (pixel at x=270 is red)")
	}
}

// A transparent-background <Canvas fill> with 2+ effects directly attached
// inside a <Layer> must align identically to wrapping it in <Layer effects={[...]}>.
func TestTransparentCanvasFillMultiEffectsMatchesLayerEffects(t *testing.T) {
	direct := renderStillFixture(t, "mount", "canvas_fx_direct.tsx")
	wrapped := renderStillFixture(t, "mount", "canvas_fx_layer.tsx")

	if dp, md := maxPixelDiff(direct, wrapped); dp > 0 {
		t.Fatalf("direct <Canvas fill effects={[...]}> differed from <Layer effects={[...]}>: %d pixels (maxDiff=%d)", dp, md)
	}
	if c := direct.RGBAAt(100, 65); c.R < 200 {
		t.Fatalf("expected red canvas content at (100,65), got %v", c)
	}
	if c := direct.RGBAAt(240, 135); c.G < 200 || c.R > 40 {
		t.Fatalf("expected 3rd <Canvas fill> green content at (240,135), got %v", c)
	}
}

// Multi-effect chains with inset positioning or transforms must preserve
// geometry and avoid collapsing or clipping the inner element.
func TestMultiEffectChainInsetAndTransforms(t *testing.T) {
	img := renderStillFixture(t, "mount", "fx_inset_transform.tsx")
	if c := img.RGBAAt(80, 50); c.R < 200 || c.G > 40 {
		t.Fatalf("expected inset Canvas red pixel at (80,50), got %v", c)
	}
	if c := img.RGBAAt(220, 130); c.G < 200 || c.R > 40 {
		t.Fatalf("expected translated multi-effect Box green pixel at (220,130), got %v", c)
	}
}

// Plain elements that are siblings of <Layer> or <Sequence> must paint in JSX
// source order, with explicit zIndex overriding tree order.
func TestSiblingPaintOrderWithLayerAndSequence(t *testing.T) {
	t.Run("plain_element_after_layer_renders_on_top", func(t *testing.T) {
		img := renderStillFixture(t, "mount", "order_after_layer.tsx")
		if c := img.RGBAAt(40, 30); c.R < 200 || c.B > 40 {
			t.Fatalf("expected red Box written after Layer to appear on top at (40,30), got %v", c)
		}
		if c := img.RGBAAt(150, 90); c.B < 200 || c.R > 40 {
			t.Fatalf("expected blue Layer background at (150,90), got %v", c)
		}
	})

	t.Run("plain_element_before_layer_stays_under", func(t *testing.T) {
		img := renderStillFixture(t, "mount", "order_before_layer.tsx")
		if c := img.RGBAAt(40, 30); c.B < 200 || c.R > 40 {
			t.Fatalf("expected blue Layer written after Box to cover it at (40,30), got %v", c)
		}
	})

	t.Run("plain_element_sandwiched_between_sequence_and_layer", func(t *testing.T) {
		img := renderStillFixture(t, "mount", "order_sandwich.tsx")
		c := img.RGBAAt(100, 60)
		if c.R < 90 || c.G < 90 || c.B > 30 {
			t.Fatalf("expected red+green blend at (100,60), got %v", c)
		}
		bg := img.RGBAAt(10, 10)
		if bg.G < 90 || bg.B < 90 || bg.R > 30 {
			t.Fatalf("expected blue+green blend at (10,10), got %v", bg)
		}
	})

	t.Run("subtitles_canvas_after_sequence_without_layer_wrapper", func(t *testing.T) {
		img := renderStillFixture(t, "mount", "order_subtitles_after_seq.tsx")
		if c := img.RGBAAt(100, 92); c.R < 200 || c.B > 40 {
			t.Fatalf("expected red subtitle Canvas above Sequence at (100,92), got %v", c)
		}
	})

	t.Run("explicit_zIndex_overrides_tree_order", func(t *testing.T) {
		img := renderStillFixture(t, "mount", "order_zindex.tsx")
		if c := img.RGBAAt(20, 75); c.G < 200 || c.B > 40 {
			t.Fatalf("expected green Box (zIndex=2) on top at (20,75), got %v", c)
		}
		if c := img.RGBAAt(40, 30); c.B < 200 || c.R > 40 {
			t.Fatalf("expected blue Layer (zIndex=1) above default Box at (40,30), got %v", c)
		}
	})
}
