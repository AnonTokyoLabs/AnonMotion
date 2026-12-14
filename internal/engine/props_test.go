package engine

import (
	"encoding/json"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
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

func TestParseCSSNamedColors(t *testing.T) {
	cases := []struct {
		in      string
		r, g, b uint8
	}{
		{"white", 255, 255, 255},
		{"BLACK", 0, 0, 0},
		{"rebeccapurple", 102, 51, 153},
		{"cornflowerblue", 100, 149, 237},
	}
	for _, tc := range cases {
		c, err := parseColor(tc.in)
		if err != nil {
			t.Fatalf("parseColor(%q): %v", tc.in, err)
		}
		s := c.SRGB()
		if s.R != tc.r || s.G != tc.g || s.B != tc.b || s.A != 255 {
			t.Fatalf("parseColor(%q) = %v, want (%d,%d,%d,255)", tc.in, s, tc.r, tc.g, tc.b)
		}
	}
	if _, err := parseColor("not-a-color"); err == nil {
		t.Fatalf("expected error for invalid color name")
	}
}
