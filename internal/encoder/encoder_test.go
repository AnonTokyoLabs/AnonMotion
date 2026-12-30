package encoder

import (
	"os/exec"
	"testing"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

func TestProbeHWEncoder(t *testing.T) {
	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not installed in PATH")
	}

	name, args, err := ProbeHWEncoder(ffmpegPath, hk.H264, "none", 0, false)
	if err != nil {
		t.Fatalf("ProbeHWEncoder(none): %v", err)
	}
	if name != "libx264" || len(args) == 0 {
		t.Fatalf("expected libx264 for none mode, got %q %v", name, args)
	}

	autoName, autoArgs, err := ProbeHWEncoder(ffmpegPath, hk.H264, "auto", 0, false)
	if err != nil {
		t.Fatalf("ProbeHWEncoder(auto): %v", err)
	}
	if autoName == "" || len(autoArgs) == 0 {
		t.Fatalf("expected valid auto encoder, got %q %v", autoName, autoArgs)
	}
	t.Logf("ProbeHWEncoder(auto, H264) selected: %s %v", autoName, autoArgs)

	if _, _, err := ProbeHWEncoder(ffmpegPath, hk.H264, "bogus-mode", 0, false); err == nil {
		t.Fatal("expected error for unknown -hwenc mode")
	}
}

func TestChooseEncWorkers(t *testing.T) {
	probed := false
	cap2 := func() int { probed = true; return 2 }
	cap1 := func() int { return 1 }
	cap0 := func() int { return 0 }
	cap4 := func() int { return 4 }

	if got := chooseEncWorkers(0, 1000, 48, 150, nil); got != 1 {
		t.Fatalf("auto nil cap: got %d, want 1", got)
	}
	if got := chooseEncWorkers(0, 1000, 48, 150, cap0); got != 1 {
		t.Fatalf("auto cap 0: got %d, want 1", got)
	}
	if got := chooseEncWorkers(0, 1000, 48, 150, cap1); got != 1 {
		t.Fatalf("auto cap 1: got %d, want 1", got)
	}
	if got := chooseEncWorkers(0, 200, 48, 150, cap2); got != 1 || probed {
		t.Fatalf("auto short range: got %d (probed=%v), want 1 (probed=false)", got, probed)
	}
	if got := chooseEncWorkers(0, 1000, 48, 150, cap2); got != 2 || !probed {
		t.Fatalf("auto cap 2: got %d (probed=%v), want 2 (probed=true)", got, probed)
	}
	if got := chooseEncWorkers(0, 350, 48, 150, cap4); got != 2 {
		t.Fatalf("auto cap 4 clamped by frame count: got %d, want 2", got)
	}
	if got := chooseEncWorkers(1, 1000, 48, 150, cap2); got != 1 {
		t.Fatalf("explicit 1 overrides auto: got %d, want 1", got)
	}
	if got := chooseEncWorkers(-1, 1000, 48, 150, cap2); got != 1 {
		t.Fatalf("negative request: got %d, want 1", got)
	}
	if got := chooseEncWorkers(3, 1000, 48, 150, cap2); got != 3 {
		t.Fatalf("explicit 3: got %d, want 3", got)
	}
	if got := chooseEncWorkers(4, 60, 48, 150, cap2); got != 1 {
		t.Fatalf("short range: got %d, want 1", got)
	}
}
