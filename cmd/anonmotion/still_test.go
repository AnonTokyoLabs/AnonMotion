package main

import (
	"bytes"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestParseStillFrames(t *testing.T) {
	tests := []struct {
		name    string
		raw     string
		total   int
		want    []int
		wantErr string
	}{
		{name: "single", raw: "45", total: 100, want: []int{45}},
		{name: "comma list", raw: "0, 45, 99", total: 100, want: []int{0, 45, 99}},
		{name: "order preserved with dedup", raw: "45,0,45,10,0", total: 100, want: []int{45, 0, 10}},
		{name: "range and singles", raw: "0,10-12,20", total: 100, want: []int{0, 10, 11, 12, 20}},
		{name: "stepped range", raw: "0-60:20", total: 100, want: []int{0, 20, 40, 60}},
		{name: "mixed stepped and overlap", raw: "0-10:5,5-7", total: 100, want: []int{0, 5, 10, 6, 7}},
		{name: "empty", raw: "  ", total: 100, wantErr: "empty frame list"},
		{name: "empty item", raw: "0,,5", total: 100, wantErr: "empty item"},
		{name: "out of range single", raw: "100", total: 100, wantErr: "out of range"},
		{name: "out of range high", raw: "0-100", total: 100, wantErr: "out of bounds"},
		{name: "reversed range", raw: "20-10", total: 100, wantErr: "out of bounds"},
		{name: "zero step", raw: "0-10:0", total: 100, wantErr: "positive integer"},
		{name: "step without range", raw: "10:2", total: 100, wantErr: "START-END:STEP"},
		{name: "non numeric", raw: "abc", total: 100, wantErr: "bad frame index"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseStillFrames(tc.raw, tc.total)
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("parseStillFrames(%q, %d) err=%v, want substring %q", tc.raw, tc.total, err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("parseStillFrames(%q, %d) unexpected error: %v", tc.raw, tc.total, err)
			}
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("parseStillFrames(%q, %d) = %v, want %v", tc.raw, tc.total, got, tc.want)
			}
		})
	}
}

func TestResolveStillOutputPaths(t *testing.T) {
	dir := t.TempDir()

	// Single frame exact path
	got, err := resolveStillOutputPaths("out/hero.png", true, []int{45})
	if err != nil || !reflect.DeepEqual(got, []string{"out/hero.png"}) {
		t.Fatalf("single exact: got=%v err=%v", got, err)
	}
	// Single frame printf pattern
	got, err = resolveStillOutputPaths("out/f%04d.png", true, []int{45})
	if err != nil || !reflect.DeepEqual(got, []string{"out/f0045.png"}) {
		t.Fatalf("single pattern: got=%v err=%v", got, err)
	}
	// Single frame existing directory
	got, err = resolveStillOutputPaths(dir, true, []int{7})
	if err != nil || !reflect.DeepEqual(got, []string{filepath.Join(dir, "f0007.png")}) {
		t.Fatalf("single dir: got=%v err=%v", got, err)
	}
	// Batch with default -o (not explicitly set)
	got, err = resolveStillOutputPaths("still.png", false, []int{0, 45})
	if err != nil || !reflect.DeepEqual(got, []string{"still_f0000.png", "still_f0045.png"}) {
		t.Fatalf("batch default: got=%v err=%v", got, err)
	}
	// Batch with explicit %d pattern
	got, err = resolveStillOutputPaths("out/check_%d.png", true, []int{0, 45, 120})
	if err != nil || !reflect.DeepEqual(got, []string{"out/check_0.png", "out/check_45.png", "out/check_120.png"}) {
		t.Fatalf("batch %%d: got=%v err=%v", got, err)
	}
	// Batch with directory path (no extension)
	got, err = resolveStillOutputPaths("out/stills", true, []int{0, 12})
	if err != nil || !reflect.DeepEqual(got, []string{filepath.Join("out/stills", "f0000.png"), filepath.Join("out/stills", "f0012.png")}) {
		t.Fatalf("batch dir: got=%v err=%v", got, err)
	}
	// Batch with .png path (auto-suffix)
	got, err = resolveStillOutputPaths("out/shot.png", true, []int{5, 15})
	if err != nil || !reflect.DeepEqual(got, []string{"out/shot_f0005.png", "out/shot_f0015.png"}) {
		t.Fatalf("batch png auto-suffix: got=%v err=%v", got, err)
	}
	// Invalid printf verb
	if _, err := resolveStillOutputPaths("out/shot_%s.png", true, []int{0, 1}); err == nil {
		t.Fatalf("expected error for non-integer printf verb")
	}
}

func decodePNGFile(t *testing.T, path string) *image.RGBA {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatalf("open %s: %v", path, err)
	}
	defer f.Close()
	img, err := png.Decode(f)
	if err != nil {
		t.Fatalf("decode %s: %v", path, err)
	}
	rgba, ok := img.(*image.RGBA)
	if !ok {
		b := img.Bounds()
		rgba = image.NewRGBA(b)
		for y := b.Min.Y; y < b.Max.Y; y++ {
			for x := b.Min.X; x < b.Max.X; x++ {
				rgba.Set(x, y, img.At(x, y))
			}
		}
	}
	return rgba
}

func TestRunStillBatchMatchesSingleFrame(t *testing.T) {
	fixture := filepath.Join("..", "..", "internal", "engine", "testdata", "composition_api", "loop_and_sequence.tsx")
	tmp := t.TempDir()

	// Reject conflicting -frame and -frames
	var errBuf bytes.Buffer
	if err := runStillTo(&errBuf, []string{"-frame", "0", "-frames", "0,5", fixture}); err == nil || !strings.Contains(err.Error(), "both -frame and -frames") {
		t.Fatalf("expected mutual-exclusion error, got %v", err)
	}

	// Render batch with ranges, singles, and out-of-order frames
	batchPattern := filepath.Join(tmp, "batch", "f%04d.png")
	var batchBuf bytes.Buffer
	if err := runStillTo(&batchBuf, []string{"-renderer", "cpu", "-frames", "0,4,10-12,18", "-o", batchPattern, fixture}); err != nil {
		t.Fatalf("batch runStillTo failed: %v", err)
	}
	outStr := batchBuf.String()
	if !strings.Contains(outStr, "Rendered 6 stills (loop-seq: 80x80)") {
		t.Fatalf("unexpected batch summary:\n%s", outStr)
	}

	// Verify every batch frame matches single-frame rendering pixel-for-pixel
	for _, fIdx := range []int{0, 4, 10, 11, 12, 18} {
		singlePath := filepath.Join(tmp, "single", "one.png")
		var singleBuf bytes.Buffer
		if err := runStillTo(&singleBuf, []string{"-renderer", "cpu", "-frame", strconvItoa(fIdx), "-o", singlePath, fixture}); err != nil {
			t.Fatalf("single frame %d failed: %v", fIdx, err)
		}
		batchPath := filepath.Join(tmp, "batch", "f"+pad4(fIdx)+".png")
		batchImg := decodePNGFile(t, batchPath)
		singleImg := decodePNGFile(t, singlePath)
		if !bytes.Equal(batchImg.Pix, singleImg.Pix) {
			t.Fatalf("frame %d pixel mismatch between batch still and single still", fIdx)
		}
	}

	// Verify directory output target creates f%04d.png files directly inside the directory
	dirOut := filepath.Join(tmp, "stills_dir")
	var dirBuf bytes.Buffer
	if err := runStillTo(&dirBuf, []string{"-renderer", "cpu", "-frames", "0-15:5", "-o", dirOut, fixture}); err != nil {
		t.Fatalf("directory batch runStillTo failed: %v", err)
	}
	for _, fIdx := range []int{0, 5, 10, 15} {
		p := filepath.Join(dirOut, "f"+pad4(fIdx)+".png")
		img := decodePNGFile(t, p)
		if img.Bounds().Dx() != 80 || img.Bounds().Dy() != 80 {
			t.Fatalf("unexpected bounds for %s: %v", p, img.Bounds())
		}
	}
}

func strconvItoa(n int) string {
	return padN(n, 0)
}

func pad4(n int) string {
	return padN(n, 4)
}

func padN(n, width int) string {
	s := ""
	if n == 0 {
		s = "0"
	} else {
		for n > 0 {
			s = string(rune('0'+n%10)) + s
			n /= 10
		}
	}
	for len(s) < width {
		s = "0" + s
	}
	return s
}
