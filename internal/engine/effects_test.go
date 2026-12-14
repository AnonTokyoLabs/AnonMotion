package engine

import (
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

// TestAll77EffectsCompileAndChain verifies that every one of the 77
// @anonmotion/effects GPU shaders compiles cleanly through TS->Kage and MyGo's
// Kage compiler, and that multi-effect chains and subpath imports render cleanly.
func TestAll77EffectsCompileAndChain(t *testing.T) {
	entry := testdataPath("effects", "all_77.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still failed: %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error: %v", jsErr)
	}
	ctr := img.RGBAAt(64, 64)
	corner := img.RGBAAt(2, 2)
	if ctr.B < 100 {
		t.Fatalf("expected bright center pixel after chained effects, got %+v", ctr)
	}
	if corner.B >= ctr.B {
		t.Fatalf("expected vignette to darken corner (%+v) relative to center (%+v)", corner, ctr)
	}
}
