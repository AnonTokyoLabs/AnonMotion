package engine

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestRunDoctor(t *testing.T) {
	cacheRoot := filepath.Join(t.TempDir(), "anonmotion")
	remoteDir := filepath.Join(cacheRoot, "remote")
	if err := os.MkdirAll(remoteDir, 0o755); err != nil {
		t.Fatal(err)
	}
	payload := []byte("cached-asset-bytes")
	if err := os.WriteFile(filepath.Join(remoteDir, "abc.png"), payload, 0o644); err != nil {
		t.Fatal(err)
	}

	report := RunDoctor(context.Background(), DoctorOptions{
		SkipEncoderProbe: true,
		CacheRootDir:     cacheRoot,
	})

	if report.OS == "" || report.Arch == "" || report.CPUs <= 0 {
		t.Fatalf("unexpected system info: %+v", report)
	}
	if !report.Renderer.CPUAvailable {
		t.Fatalf("expected CPU renderer available, got %+v", report.Renderer)
	}
	if report.Status == "error" {
		t.Fatalf("unexpected error status: %+v", report)
	}
	if !report.Cache.Exists || report.Cache.Files != 1 || report.Cache.TotalBytes != int64(len(payload)) {
		t.Fatalf("unexpected cache info: %+v", report.Cache)
	}
	if _, err := json.Marshal(report); err != nil {
		t.Fatalf("DoctorReport JSON marshal failed: %v", err)
	}
}

func TestCleanCache(t *testing.T) {
	cacheRoot := filepath.Join(t.TempDir(), "anonmotion")
	remoteDir := filepath.Join(cacheRoot, "remote")
	tmpDir := t.TempDir()

	if err := os.MkdirAll(remoteDir, 0o755); err != nil {
		t.Fatal(err)
	}
	cacheFile := filepath.Join(remoteDir, "font.ttf")
	if err := os.WriteFile(cacheFile, make([]byte, 2048), 0o644); err != nil {
		t.Fatal(err)
	}

	strayFile := filepath.Join(tmpDir, ".anonmotion-sound-123.raw")
	if err := os.WriteFile(strayFile, make([]byte, 512), 0o644); err != nil {
		t.Fatal(err)
	}
	strayDir := filepath.Join(tmpDir, "anonmotion-bench-xyz")
	if err := os.MkdirAll(strayDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(strayDir, "clip.mp4"), make([]byte, 1024), 0o644); err != nil {
		t.Fatal(err)
	}
	unrelated := filepath.Join(tmpDir, "keep-me.txt")
	if err := os.WriteFile(unrelated, []byte("keep"), 0o644); err != nil {
		t.Fatal(err)
	}

	// Dry run must report counts without removing anything.
	dry, err := CleanCache(CleanOptions{
		DryRun:       true,
		CacheRootDir: cacheRoot,
		TempDir:      tmpDir,
	})
	if err != nil {
		t.Fatalf("dry-run clean failed: %v", err)
	}
	if !dry.DryRun || dry.FilesRemoved != 3 || dry.BytesFreed != 2048+512+1024 {
		t.Fatalf("unexpected dry-run result: %+v", dry)
	}
	if _, err := os.Stat(cacheFile); err != nil {
		t.Fatalf("dry-run should not remove cache file: %v", err)
	}

	// Cache-only clean should leave temp files untouched.
	cacheRes, err := CleanCache(CleanOptions{
		IncludeCache: true,
		CacheRootDir: cacheRoot,
		TempDir:      tmpDir,
	})
	if err != nil {
		t.Fatalf("cache-only clean failed: %v", err)
	}
	if cacheRes.FilesRemoved != 1 || cacheRes.BytesFreed != 2048 {
		t.Fatalf("unexpected cache-only result: %+v", cacheRes)
	}
	if _, err := os.Stat(cacheFile); !os.IsNotExist(err) {
		t.Fatalf("expected cache file removed, stat err=%v", err)
	}
	if _, err := os.Stat(strayFile); err != nil {
		t.Fatalf("cache-only clean should keep stray temp file: %v", err)
	}

	// Temp-only clean should remove stray anonmotion files and keep unrelated files.
	tempRes, err := CleanCache(CleanOptions{
		IncludeTemp:  true,
		CacheRootDir: cacheRoot,
		TempDir:      tmpDir,
	})
	if err != nil {
		t.Fatalf("temp-only clean failed: %v", err)
	}
	if tempRes.FilesRemoved != 2 || tempRes.BytesFreed != 512+1024 {
		t.Fatalf("unexpected temp-only result: %+v", tempRes)
	}
	if _, err := os.Stat(strayFile); !os.IsNotExist(err) {
		t.Fatalf("expected stray temp file removed")
	}
	if _, err := os.Stat(strayDir); !os.IsNotExist(err) {
		t.Fatalf("expected stray bench dir removed")
	}
	if _, err := os.Stat(unrelated); err != nil {
		t.Fatalf("unrelated file must never be removed: %v", err)
	}
}

func TestRunBenchmarkSynthetic(t *testing.T) {
	report, err := RunBenchmark(context.Background(), BenchmarkOptions{
		Width:  160,
		Height: 90,
		From:   0,
		To:     4,
		Runs:   2,
		Warmup: 0,
		Cases: []BenchmarkCase{
			{Renderer: render.CPU, Encoder: "frames", Codec: render.H264, Workers: 1},
		},
	})
	if err != nil {
		t.Fatalf("RunBenchmark synthetic failed: %v", err)
	}
	if report.CompositionID != "anonmotion-benchmark" || report.Width != 160 || report.Height != 90 || report.Frames != 4 {
		t.Fatalf("unexpected benchmark metadata: %+v", report)
	}
	if len(report.Results) != 1 {
		t.Fatalf("expected 1 result, got %d", len(report.Results))
	}
	r := report.Results[0]
	if r.Error != "" {
		t.Fatalf("unexpected benchmark case error: %s", r.Error)
	}
	if len(r.RunsMs) != 2 || r.MedianMs <= 0 || r.FPS <= 0 {
		t.Fatalf("unexpected timing metrics: %+v", r)
	}
	if report.FastestOverall == "" {
		t.Fatalf("expected FastestOverall to be populated")
	}
}

func TestRunBenchmarkEntryFixture(t *testing.T) {
	fixture := filepath.Join("testdata", "composition_api", "html_style.tsx")
	report, err := RunBenchmark(context.Background(), BenchmarkOptions{
		EntryPath: fixture,
		From:      0,
		To:        3,
		Runs:      1,
		Warmup:    0,
		Cases: []BenchmarkCase{
			{Renderer: render.CPU, Encoder: "frames", Codec: render.H264, Workers: 1},
			{Renderer: render.CPU, Encoder: "bogus-enc", Codec: render.H264, Workers: 1},
		},
	})
	if err != nil {
		t.Fatalf("RunBenchmark entry fixture failed: %v", err)
	}
	if len(report.Results) != 2 {
		t.Fatalf("expected 2 results, got %d", len(report.Results))
	}
	if report.Results[0].Error != "" || report.Results[0].FPS <= 0 {
		t.Fatalf("expected valid first benchmark result, got %+v", report.Results[0])
	}
	if report.Results[1].Error == "" {
		t.Fatalf("expected error for unknown encoder, got %+v", report.Results[1])
	}
}
