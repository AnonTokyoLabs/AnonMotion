package engine

import (
	"image"
	"testing"

	"github.com/egoist/mygo/plugins/render"
)

func renderFixtureCPU(t *testing.T, fixture string, frame int) *image.RGBA {
	t.Helper()
	entry := testdataPath("shaders", fixture)
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img, err := render.Still(eng.Composition(), frame, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(%s, frame=%d): %v", fixture, frame, err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error (%s): %v", fixture, jsErr)
	}
	return img
}

func countBrightPixels(img *image.RGBA, thresh uint8) int {
	n := 0
	for y := 0; y < img.Bounds().Dy(); y++ {
		for x := 0; x < img.Bounds().Dx(); x++ {
			c := img.RGBAAt(x, y)
			if c.A > 0 && (c.R > thresh || c.G > thresh || c.B > thresh) {
				n++
			}
		}
	}
	return n
}

func TestShaderCompilerEffectsAndClosureCapture(t *testing.T) {
	img0 := renderFixtureCPU(t, "ts_compiler.tsx", 0)
	img10 := renderFixtureCPU(t, "ts_compiler.tsx", 10)

	if got := countBrightPixels(img10, 20); got < 5000 {
		t.Fatalf("expected TS shader to paint frame pixels, got only %d bright pixels", got)
	}
	var sum0, sum10 int64
	for y := 0; y < img0.Bounds().Dy(); y++ {
		for x := 0; x < img0.Bounds().Dx(); x++ {
			c0, c1 := img0.RGBAAt(x, y), img10.RGBAAt(x, y)
			sum0 += int64(c0.R) + int64(c0.G) + int64(c0.B)
			sum10 += int64(c1.R) + int64(c1.G) + int64(c1.B)
		}
	}
	if sum10 <= sum0*2 {
		t.Fatalf("expected frame 10 (luma sum %d) to be significantly brighter than frame 0 (luma sum %d)", sum10, sum0)
	}
}

func TestShaderImageHandleAutoSlot(t *testing.T) {
	img := renderFixtureCPU(t, "image_autoslot.tsx", 0)
	if got := countBrightPixels(img, 0); got < 200 {
		t.Fatalf("expected auto-slotted ImageHandle.sample() to render image pixels, got %d non-zero pixels", got)
	}
}

func TestShaderBridgeCrossFrameCacheNestedObjAndDisabledPadding(t *testing.T) {
	entry := testdataPath("shaders", "bridge_edge_cases.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	// Render frame 0 to populate cachedRed, then frame 1 to test stale descriptor lookup.
	if _, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU}); err != nil {
		t.Fatalf("frame 0: %v", err)
	}
	img1, err := render.Still(eng.Composition(), 1, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("frame 1: %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error: %v", jsErr)
	}
	c := img1.RGBAAt(16, 16)
	if c.R < 200 || c.G > 20 || c.B > 20 {
		t.Fatalf("expected red pixel from cachedRed on frame 1 (no slot aliasing with _unusedGreen), got RGBA=%+v", c)
	}
}
