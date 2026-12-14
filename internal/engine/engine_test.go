package engine_test

import (
	"bytes"
	"context"
	"image"
	"path/filepath"
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestTSXSequenceAndFrameContext(t *testing.T) {
	entry := filepath.Join("testdata", "engine", "sequence_frame.tsx")
	eng, err := engine.LoadFile(entry, engine.Options{
		Props: map[string]any{"label": "custom-prop"},
	})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	comp := eng.Composition()
	img0, err := render.Still(comp, 2, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still frame 2: %v", err)
	}
	img15, err := render.Still(comp, 15, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still frame 15: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS runtime error: %v", err)
	}
	if !hasNonUniformPixels(img0) {
		t.Fatalf("frame 2 rendered blank/uniform pixels")
	}
	if bytes.Equal(img0.Pix, img15.Pix) {
		t.Fatalf("expected frame 2 and frame 15 (different sequences) to differ")
	}
}

func TestMyGoMotionCallbackAndStaleGuard(t *testing.T) {
	entry := filepath.Join("testdata", "engine", "motion_callback.tsx")
	eng, err := engine.LoadFile(entry, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	comp := eng.Composition()

	seen := 0
	err = render.Frames(context.Background(), comp, render.Options{
		Renderer: render.CPU,
		Workers:  3,
	}, func(_ int, img *image.RGBA) error {
		seen++
		if !hasNonUniformPixels(img) {
			t.Errorf("frame %d rendered blank", seen)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("render.Frames: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS runtime error during parallel render: %v", err)
	}
	if seen != 20 {
		t.Fatalf("expected 20 frames, got %d", seen)
	}

	stalePath := filepath.Join("testdata", "engine", "motion_stale.tsx")
	staleEng, err := engine.LoadFile(stalePath, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", stalePath, err)
	}
	_, _ = render.Still(staleEng.Composition(), 1, render.Options{Renderer: render.CPU})
	if staleEng.Err() == nil || !strings.Contains(staleEng.Err().Error(), "after motion() callback returned") {
		t.Fatalf("expected stale handle error, got %v", staleEng.Err())
	}
}

func TestPromoExampleComposition(t *testing.T) {
	promoPath := filepath.Join("..", "..", "examples", "promo.tsx")
	eng, err := engine.LoadFile(promoPath, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile promo.tsx: %v", err)
	}
	spec := eng.Spec()
	if spec.Width != 1920 || spec.Height != 1080 || spec.Frames != 180 {
		t.Fatalf("unexpected promo spec: %+v", spec)
	}
	comp := eng.Composition()

	frames := []int{15, 42, 95, 165}
	var prev []byte
	for _, idx := range frames {
		img, err := render.Still(comp, idx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("Still(%d): %v", idx, err)
		}
		if err := eng.Err(); err != nil {
			t.Fatalf("JS error at frame %d: %v", idx, err)
		}
		if !hasNonUniformPixels(img) {
			t.Fatalf("promo frame %d rendered blank", idx)
		}
		if prev != nil && bytes.Equal(prev, img.Pix) {
			t.Fatalf("promo frame %d unexpectedly identical to previous scene", idx)
		}
		prev = append([]byte(nil), img.Pix...)
	}
}

func TestCustomShadersCanvasPixelAndAudio(t *testing.T) {
	entry := filepath.Join("testdata", "engine", "custom_shaders_audio.tsx")
	eng, err := engine.LoadFile(entry, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	comp := eng.Composition()
	for i := range 4 {
		img, err := render.Still(comp, i, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("Still(%d): %v", i, err)
		}
		if err := eng.Err(); err != nil {
			t.Fatalf("JS err frame %d: %v", i, err)
		}
		if !hasNonUniformPixels(img) {
			t.Fatalf("frame %d rendered blank", i)
		}
	}
}

func TestCustomKageShaderPixelCRTAndGlyph(t *testing.T) {
	entry := filepath.Join("testdata", "engine", "custom_kage_pixel.tsx")
	eng, err := engine.LoadFile(entry, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img, err := render.Still(eng.Composition(), 1, render.Options{})
	if err != nil {
		t.Fatalf("Still: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS err: %v", err)
	}
	if !hasNonUniformPixels(img) {
		t.Fatalf("custom shader + CRT rendered blank")
	}
}

func TestExamplesProjectAllCompositions(t *testing.T) {
	projectPath := filepath.Join("..", "..", "examples", "project.tsx")
	specs, err := engine.ListCompositions(projectPath)
	if err != nil {
		t.Fatalf("ListCompositions: %v", err)
	}
	if len(specs) != 15 {
		t.Fatalf("expected 15 styles in examples/project.tsx, got %d", len(specs))
	}

	for _, spec := range specs {
		t.Run(spec.ID, func(t *testing.T) {
			eng, err := engine.LoadFile(projectPath, engine.Options{CompositionID: spec.ID})
			if err != nil {
				t.Fatalf("LoadFile(%s): %v", spec.ID, err)
			}
			frameIdx := spec.Frames / 2
			img, err := render.Still(eng.Composition(), frameIdx, render.Options{})
			if err != nil {
				t.Fatalf("Still(%s, %d): %v", spec.ID, frameIdx, err)
			}
			if err := eng.Err(); err != nil {
				t.Fatalf("JS runtime error in %s: %v", spec.ID, err)
			}
			if !hasNonUniformPixels(img) {
				t.Fatalf("%s frame %d rendered uniform/blank pixels", spec.ID, frameIdx)
			}
		})
	}
}

func hasNonUniformPixels(img *image.RGBA) bool {
	if img == nil || len(img.Pix) < 8 {
		return false
	}
	r0, g0, b0, a0 := img.Pix[0], img.Pix[1], img.Pix[2], img.Pix[3]
	for i := 4; i+3 < len(img.Pix); i += 4 {
		if img.Pix[i] != r0 || img.Pix[i+1] != g0 || img.Pix[i+2] != b0 || img.Pix[i+3] != a0 {
			return true
		}
	}
	return false
}
