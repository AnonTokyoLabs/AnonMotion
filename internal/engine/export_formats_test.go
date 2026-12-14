package engine

import (
	"bytes"
	"context"
	"image/gif"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
	ammedia "github.com/AnonTokyoLabs/AnonMotion/internal/engine/media"
)

func TestGifDecodeRenderAndFormatExport(t *testing.T) {
	dir := t.TempDir()
	gifBytes := makeTestAnimatedGIF(t)
	gifPath := filepath.Join(dir, "anim.gif")
	if err := os.WriteFile(gifPath, gifBytes, 0o644); err != nil {
		t.Fatal(err)
	}

	// Verify pure-Go GIF decoder frame timestamps & dimensions.
	clip, err := ammedia.DecodePureGoGIF(gifBytes)
	if err != nil {
		t.Fatalf("ammedia.DecodePureGoGIF: %v", err)
	}
	if clip.Width != 32 || clip.Height != 32 || len(clip.Frames) != 3 {
		t.Fatalf("unexpected gif clip: %dx%d frames=%d", clip.Width, clip.Height, len(clip.Frames))
	}
	if clip.DurationMs != 300 {
		t.Fatalf("expected 300ms duration, got %.1f", clip.DurationMs)
	}

	entry := testdataPath("gif", "scene.tsx")
	eng, err := LoadFile(entry, Options{
		Props: map[string]any{"gifPath": gifPath},
	})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	// Render frame 0 (red) and frame 1 (green) and verify both differ and match golden!
	img0, err := render.Still(eng.Composition(), 0, render.Options{})
	if err != nil {
		t.Fatalf("Still 0: %v", err)
	}
	img1, err := render.Still(eng.Composition(), 1, render.Options{})
	if err != nil {
		t.Fatalf("Still 1: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS err: %v", eng.Err())
	}
	if bytes.Equal(img0.Pix, img1.Pix) {
		t.Fatalf("expected GIF frame 0 and frame 1 pixels to differ")
	}
	assertGoldenPNG(t, testdataPath("gif", "golden_frame0.png"), img0, 2, 0.001)
	assertGoldenPNG(t, testdataPath("gif", "golden_frame1.png"), img1, 2, 0.001)

	// Export pure-Go WAV audio for sub-range [1, 4).
	wavOut := filepath.Join(dir, "out.wav")
	if err := eng.RenderVideoWithOptions(context.Background(), wavOut, VideoEncodeOptions{
		Options: render.Options{From: 1, To: 4},
	}); err != nil {
		t.Fatalf("WAV export: %v", err)
	}
	wavData, err := os.ReadFile(wavOut)
	if err != nil || len(wavData) < 44 || string(wavData[:4]) != "RIFF" {
		t.Fatalf("invalid WAV output (len=%d, err=%v)", len(wavData), err)
	}

	// Export animated GIF via FFmpeg palettegen for sub-range [0, 3).
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("skipping FFmpeg GIF export: ffmpeg not found on PATH")
	}
	gifOut := filepath.Join(dir, "out.gif")
	if err := eng.RenderVideoWithOptions(context.Background(), gifOut, VideoEncodeOptions{
		Options: render.Options{From: 0, To: 3},
	}); err != nil {
		t.Fatalf("GIF export: %v", err)
	}
	outGifBytes, err := os.ReadFile(gifOut)
	if err != nil || !bytes.HasPrefix(outGifBytes, []byte("GIF89a")) {
		t.Fatalf("invalid exported GIF (len=%d, err=%v)", len(outGifBytes), err)
	}
	decodedOut, err := gif.DecodeAll(bytes.NewReader(outGifBytes))
	if err != nil || len(decodedOut.Image) != 3 {
		t.Fatalf("expected 3 frames in exported range GIF, got %d (err=%v)", len(decodedOut.Image), err)
	}
}
