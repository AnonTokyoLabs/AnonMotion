package engine

import (
	"bytes"
	"encoding/json"
	"flag"
	"image"
	"image/color"
	"image/gif"
	"image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

var updateGolden = flag.Bool("update", false, "update golden test files")

func testdataPath(parts ...string) string {
	all := append([]string{"testdata"}, parts...)
	return filepath.Join(all...)
}

func assertGoldenText(t *testing.T, goldenPath, got string) {
	t.Helper()
	normGot := strings.ReplaceAll(got, "\r\n", "\n")
	if *updateGolden {
		if err := os.MkdirAll(filepath.Dir(goldenPath), 0o755); err != nil {
			t.Fatalf("mkdir golden dir: %v", err)
		}
		if err := os.WriteFile(goldenPath, []byte(normGot), 0o644); err != nil {
			t.Fatalf("write golden %s: %v", goldenPath, err)
		}
		return
	}
	wantBytes, err := os.ReadFile(goldenPath)
	if err != nil {
		t.Fatalf("read golden %s (run `go test ./engine -update` to generate): %v", goldenPath, err)
	}
	normWant := strings.ReplaceAll(string(wantBytes), "\r\n", "\n")
	if normGot != normWant {
		t.Fatalf("golden mismatch for %s:\n--- want ---\n%s\n--- got ---\n%s", goldenPath, normWant, normGot)
	}
}

func assertGoldenJSON(t *testing.T, goldenPath string, got any) {
	t.Helper()
	b, err := json.MarshalIndent(got, "", "  ")
	if err != nil {
		t.Fatalf("marshal golden json: %v", err)
	}
	assertGoldenText(t, goldenPath, string(b)+"\n")
}

// assertGoldenPNG compares img against the golden PNG at goldenPath.
// maxChannelDiff is the per-channel tolerance (0..255) for minor GPU driver
// rounding; maxDiffRatio is the allowed fraction of pixels exceeding that diff.
func assertGoldenPNG(t *testing.T, goldenPath string, img *image.RGBA, maxChannelDiff uint8, maxDiffRatio float64) {
	t.Helper()
	if img == nil {
		t.Fatalf("assertGoldenPNG(%s): nil image", goldenPath)
	}
	if *updateGolden {
		if err := os.MkdirAll(filepath.Dir(goldenPath), 0o755); err != nil {
			t.Fatalf("mkdir golden dir: %v", err)
		}
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err != nil {
			t.Fatalf("encode golden png: %v", err)
		}
		if err := os.WriteFile(goldenPath, buf.Bytes(), 0o644); err != nil {
			t.Fatalf("write golden %s: %v", goldenPath, err)
		}
		return
	}

	raw, err := os.ReadFile(goldenPath)
	if err != nil {
		t.Fatalf("read golden %s (run `go test ./engine -update` to generate): %v", goldenPath, err)
	}
	decoded, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatalf("decode golden %s: %v", goldenPath, err)
	}
	wb := decoded.Bounds()
	gb := img.Bounds()
	if wb.Dx() != gb.Dx() || wb.Dy() != gb.Dy() {
		t.Fatalf("golden %s size mismatch: want %dx%d, got %dx%d",
			goldenPath, wb.Dx(), wb.Dy(), gb.Dx(), gb.Dy())
	}

	w, h := wb.Dx(), wb.Dy()
	total := w * h
	diffPixels := 0
	var worstDiff uint8
	absDiff := func(a, b uint8) uint8 {
		if a > b {
			return a - b
		}
		return b - a
	}

	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			wc := color.RGBAModel.Convert(decoded.At(wb.Min.X+x, wb.Min.Y+y)).(color.RGBA)
			gc := img.RGBAAt(gb.Min.X+x, gb.Min.Y+y)
			dr := absDiff(wc.R, gc.R)
			dg := absDiff(wc.G, gc.G)
			db := absDiff(wc.B, gc.B)
			da := absDiff(wc.A, gc.A)
			d := max(max(dr, dg), max(db, da))
			if d > worstDiff {
				worstDiff = d
			}
			if d > maxChannelDiff {
				diffPixels++
			}
		}
	}
	ratio := float64(diffPixels) / float64(max(total, 1))
	if ratio > maxDiffRatio {
		actualPath := filepath.Join(t.TempDir(), filepath.Base(goldenPath)+".actual.png")
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err == nil {
			_ = os.WriteFile(actualPath, buf.Bytes(), 0o644)
		}
		t.Fatalf("golden PNG mismatch for %s: %d/%d pixels (%.4f%%) exceeded channel diff %d (worst=%d, allowed=%.4f%%); saved actual to %s",
			goldenPath, diffPixels, total, ratio*100, maxChannelDiff, worstDiff, maxDiffRatio*100, actualPath)
	}
}

func makeTestAnimatedGIF(t *testing.T) []byte {
	t.Helper()
	pal := color.Palette{
		color.RGBA{0, 0, 0, 0},
		color.RGBA{255, 40, 40, 255},
		color.RGBA{40, 220, 90, 255},
		color.RGBA{50, 120, 255, 255},
	}
	makeFrame := func(idx uint8) *image.Paletted {
		img := image.NewPaletted(image.Rect(0, 0, 32, 32), pal)
		for y := 4; y < 28; y++ {
			for x := 4; x < 28; x++ {
				img.SetColorIndex(x, y, idx)
			}
		}
		return img
	}
	g := &gif.GIF{
		Image:     []*image.Paletted{makeFrame(1), makeFrame(2), makeFrame(3)},
		Delay:     []int{10, 10, 10},
		Disposal:  []byte{gif.DisposalBackground, gif.DisposalNone, gif.DisposalPrevious},
		LoopCount: 0,
		Config:    image.Config{Width: 32, Height: 32, ColorModel: pal},
	}
	var buf bytes.Buffer
	if err := gif.EncodeAll(&buf, g); err != nil {
		t.Fatalf("gif.EncodeAll: %v", err)
	}
	return buf.Bytes()
}

func makeTestMP4WithAudio(t *testing.T, dir string) string {
	t.Helper()
	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not found in PATH")
	}
	outPath := filepath.Join(dir, "sample.mp4")
	videoEncs := [][]string{
		{"-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"},
		{"-c:v", "libopenh264", "-pix_fmt", "yuv420p"},
		{"-c:v", "mpeg4", "-pix_fmt", "yuv420p"},
	}
	var lastErr error
	var lastOut []byte
	for _, enc := range videoEncs {
		args := []string{
			"-y",
			"-f", "lavfi", "-i", "color=c=0x2266cc:s=64x48:r=25:d=0.6",
			"-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=0.6",
		}
		args = append(args, enc...)
		args = append(args, "-c:a", "aac", "-b:a", "96k", "-shortest", outPath)
		cmd := exec.Command(ffmpegPath, args...)
		out, err := cmd.CombinedOutput()
		if err == nil {
			return outPath
		}
		lastErr, lastOut = err, out
	}
	t.Fatalf("ffmpeg generate sample mp4 failed: %v\n%s", lastErr, string(lastOut))
	return outPath
}

func rmsInt16Range(pcm []int16, startFrame, endFrame int) (rms float64, peak int16) {
	startIdx := startFrame * 2
	endIdx := endFrame * 2
	if startIdx < 0 {
		startIdx = 0
	}
	if endIdx > len(pcm) {
		endIdx = len(pcm)
	}
	if endIdx <= startIdx {
		return 0, 0
	}
	var sum float64
	for i := startIdx; i < endIdx; i++ {
		v := pcm[i]
		av := v
		if av < 0 {
			if av == math.MinInt16 {
				av = math.MaxInt16
			} else {
				av = -av
			}
		}
		if av > peak {
			peak = av
		}
		f := float64(v) / 32767.0
		sum += f * f
	}
	return math.Sqrt(sum / float64(endIdx-startIdx)), peak
}
