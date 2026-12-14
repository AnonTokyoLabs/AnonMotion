package engine

import (
	"encoding/json"
	"os"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestCaptionsSRTVTTAndTikTokPages(t *testing.T) {
	srtRaw, err := os.ReadFile(testdataPath("captions", "sample.srt"))
	if err != nil {
		t.Fatalf("read sample.srt: %v", err)
	}
	entry := testdataPath("captions", "subtitles.tsx")
	eng, err := LoadFile(entry, Options{
		Props: map[string]any{"srtInput": string(srtRaw)},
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

	var out struct {
		SRTOut  string         `json:"srtOut"`
		VTTOut  string         `json:"vttOut"`
		Summary map[string]any `json:"summary"`
	}
	if err := json.Unmarshal(eng.assetsJSON, &out); err != nil {
		t.Fatalf("unmarshal captions output: %v", err)
	}
	assertGoldenText(t, testdataPath("captions", "golden.srt"), out.SRTOut)
	assertGoldenText(t, testdataPath("captions", "golden.vtt"), out.VTTOut)
	assertGoldenJSON(t, testdataPath("captions", "golden.json"), out.Summary)
}
