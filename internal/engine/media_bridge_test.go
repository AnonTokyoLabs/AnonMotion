package engine

import (
	"encoding/json"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestMediaUtilsFFTAndWaveform(t *testing.T) {
	mp4Path := makeTestMP4WithAudio(t, t.TempDir())
	entry := testdataPath("media_utils", "analyze.tsx")

	eng, err := LoadFile(entry, Options{
		Props: map[string]any{"videoPath": mp4Path},
	})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	if _, err := render.Still(eng.Composition(), 0, render.Options{}); err != nil {
		t.Fatalf("render.Still: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS render error: %v", eng.Err())
	}

	var got map[string]any
	if err := json.Unmarshal(eng.assetsJSON, &got); err != nil {
		t.Fatalf("unmarshal assetsJSON: %v", err)
	}
	assertGoldenJSON(t, testdataPath("media_utils", "golden.json"), got)
}
