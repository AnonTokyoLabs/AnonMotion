package engine

import (
	"testing"

	"github.com/egoist/mygo/plugins/render"
)

func TestStdlibModularImports(t *testing.T) {
	entry := testdataPath("stdlib", "modular_imports.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	for _, frameIdx := range []int{0, 35, 60} {
		img, err := render.Still(eng.Composition(), frameIdx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still(frame=%d): %v", frameIdx, err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error on frame %d: %v", frameIdx, jsErr)
		}
		if img.Bounds().Dx() != 640 || img.Bounds().Dy() != 360 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
	}
}
