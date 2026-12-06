package engine

import (
	"encoding/json"
	"testing"

	"github.com/egoist/mygo/plugins/render"
)

func TestCalculateMetadataAndSetupProps(t *testing.T) {
	entry := testdataPath("metadata", "dynamic_meta.tsx")
	eng, err := LoadFile(entry, Options{
		Props: map[string]any{"title": "override-title"},
	})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	spec := eng.Spec()
	var assetsSnap map[string]any
	if err := json.Unmarshal(eng.assetsJSON, &assetsSnap); err != nil {
		t.Fatalf("unmarshal assetsJSON: %v", err)
	}
	got := map[string]any{
		"id":     spec.ID,
		"width":  spec.Width,
		"height": spec.Height,
		"fps":    spec.FPS,
		"frames": spec.Frames,
		"assets": assetsSnap,
	}
	assertGoldenJSON(t, testdataPath("metadata", "golden.json"), got)

	img, err := render.Still(eng.Composition(), 0, render.Options{})
	if err != nil {
		t.Fatalf("render.Still: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS render error: %v", eng.Err())
	}
	assertGoldenPNG(t, testdataPath("metadata", "golden.png"), img, 3, 0.002)
}
