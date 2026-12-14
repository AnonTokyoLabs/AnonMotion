package engine

import (
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestLottieTrailAndLightLeak(t *testing.T) {
	entry := testdataPath("lottie_motion", "scene.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	if eng.Spec().Frames != 30 {
		t.Fatalf("expected 30 frames from getLottieDurationInFrames, got %d", eng.Spec().Frames)
	}
	img, err := render.Still(eng.Composition(), 10, render.Options{})
	if err != nil {
		t.Fatalf("render.Still: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS err: %v", eng.Err())
	}
	assertGoldenPNG(t, testdataPath("lottie_motion", "golden.png"), img, 3, 0.002)
}
