package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
)

func TestDoctorCLI(t *testing.T) {
	var textBuf bytes.Buffer
	if err := runDoctorTo(&textBuf, []string{"-fast"}); err != nil {
		t.Fatalf("doctor text mode failed: %v", err)
	}
	out := textBuf.String()
	for _, want := range []string{"AnonMotion Doctor", "System:", "Renderers:", "External Tools:", "Disk Cache:"} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected %q in doctor output:\n%s", want, out)
		}
	}

	var jsonBuf bytes.Buffer
	if err := runDoctorTo(&jsonBuf, []string{"-fast", "-json"}); err != nil {
		t.Fatalf("doctor json mode failed: %v", err)
	}
	var report engine.DoctorReport
	if err := json.Unmarshal(jsonBuf.Bytes(), &report); err != nil {
		t.Fatalf("invalid doctor JSON: %v\n%s", err, jsonBuf.String())
	}
	if report.OS == "" || !report.Renderer.CPUAvailable {
		t.Fatalf("unexpected doctor JSON report: %+v", report)
	}
}

func TestCleanCLI(t *testing.T) {
	cacheRoot := filepath.Join(t.TempDir(), "anonmotion")
	tmpDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(cacheRoot, "remote"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cacheRoot, "remote", "img.png"), make([]byte, 1024), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(tmpDir, ".anonmotion-out-1.mp4"), make([]byte, 512), 0o644); err != nil {
		t.Fatal(err)
	}

	base := engine.CleanOptions{CacheRootDir: cacheRoot, TempDir: tmpDir}

	var dryBuf bytes.Buffer
	if err := runCleanTo(&dryBuf, []string{"-dry-run", "-json"}, base); err != nil {
		t.Fatalf("clean dry-run failed: %v", err)
	}
	var dryRes engine.CleanResult
	if err := json.Unmarshal(dryBuf.Bytes(), &dryRes); err != nil {
		t.Fatalf("parse clean dry-run json: %v", err)
	}
	if !dryRes.DryRun || dryRes.FilesRemoved != 2 || dryRes.BytesFreed != 1536 {
		t.Fatalf("unexpected dry-run result: %+v", dryRes)
	}

	var cleanBuf bytes.Buffer
	if err := runCleanTo(&cleanBuf, nil, base); err != nil {
		t.Fatalf("clean failed: %v", err)
	}
	if !strings.Contains(cleanBuf.String(), "Removed 2 files") {
		t.Fatalf("unexpected clean output:\n%s", cleanBuf.String())
	}
}

func TestBenchmarkCLIAndHelpers(t *testing.T) {
	cases, err := buildBenchmarkCases("gpu,cpu", "frames,ffmpeg:none", "1,4", "h264", "ultrafast")
	if err != nil {
		t.Fatalf("buildBenchmarkCases failed: %v", err)
	}
	if len(cases) != 8 {
		t.Fatalf("expected 8 matrix cases, got %d", len(cases))
	}
	if _, err := buildBenchmarkCases("invalid", "frames", "1", "h264", ""); err == nil {
		t.Fatalf("expected error on invalid renderer")
	}

	from, to, err := parseBenchmarkEntryFrames("10-25")
	if err != nil || from != 10 || to != 26 {
		t.Fatalf("unexpected range parse: from=%d to=%d err=%v", from, to, err)
	}
	from, to, err = parseBenchmarkEntryFrames("30")
	if err != nil || from != 0 || to != 30 {
		t.Fatalf("unexpected count parse: from=%d to=%d err=%v", from, to, err)
	}
	if got := formatBytes(1536); got != "1.5 KiB" {
		t.Fatalf("formatBytes(1536) = %q, want 1.5 KiB", got)
	}

	var jsonBuf bytes.Buffer
	err = runBenchmarkTo(&jsonBuf, []string{
		"-json",
		"-frames", "3",
		"-width", "160",
		"-height", "90",
		"-runs", "1",
		"-warmup", "0",
		"-renderers", "cpu",
		"-encoders", "frames",
		"-workers", "1",
	})
	if err != nil {
		t.Fatalf("benchmark CLI json mode failed: %v", err)
	}
	var report engine.BenchmarkReport
	if err := json.Unmarshal(jsonBuf.Bytes(), &report); err != nil {
		t.Fatalf("invalid benchmark JSON: %v\n%s", err, jsonBuf.String())
	}
	if report.Frames != 3 || len(report.Results) != 1 || report.Results[0].FPS <= 0 {
		t.Fatalf("unexpected benchmark JSON report: %+v", report)
	}
}
