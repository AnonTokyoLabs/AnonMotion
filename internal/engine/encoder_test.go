package engine

import (
	"os/exec"
	"testing"

	"github.com/egoist/mygo/plugins/render"
)

func TestProbeHWEncoder(t *testing.T) {
	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not installed in PATH")
	}

	name, args, err := ProbeHWEncoder(ffmpegPath, render.H264, "none", 0, false)
	if err != nil {
		t.Fatalf("ProbeHWEncoder(none): %v", err)
	}
	if name != "libx264" || len(args) == 0 {
		t.Fatalf("expected libx264 for none mode, got %q %v", name, args)
	}

	autoName, autoArgs, err := ProbeHWEncoder(ffmpegPath, render.H264, "auto", 0, false)
	if err != nil {
		t.Fatalf("ProbeHWEncoder(auto): %v", err)
	}
	if autoName == "" || len(autoArgs) == 0 {
		t.Fatalf("expected valid auto encoder, got %q %v", autoName, autoArgs)
	}
	t.Logf("ProbeHWEncoder(auto, H264) selected: %s %v", autoName, autoArgs)

	if _, _, err := ProbeHWEncoder(ffmpegPath, render.H264, "bogus-mode", 0, false); err == nil {
		t.Fatal("expected error for unknown -hwenc mode")
	}
}

func TestRewriteFFmpegVideoArgs(t *testing.T) {
	in := []string{
		"-hide_banner", "-f", "rawvideo", "-pix_fmt", "bgra", "-i", "pipe:0",
		"-c:a", "aac", "-b:a", "192000",
		"-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p", "-crf", "18",
		"-movflags", "+faststart", "-color_primaries", "bt709", "out.mp4",
	}
	nvenc := []string{"-c:v", "h264_nvenc", "-preset", "p4", "-pix_fmt", "yuv420p", "-rc", "vbr", "-cq", "19", "-b:v", "0"}
	got := rewriteFFmpegVideoArgs(in, nvenc)
	want := []string{
		"-hide_banner", "-f", "rawvideo", "-pix_fmt", "bgra", "-i", "pipe:0",
		"-c:a", "aac", "-b:a", "192000",
		"-c:v", "h264_nvenc", "-preset", "p4", "-pix_fmt", "yuv420p", "-rc", "vbr", "-cq", "19", "-b:v", "0",
		"-movflags", "+faststart", "-color_primaries", "bt709", "out.mp4",
	}
	if len(got) != len(want) {
		t.Fatalf("len mismatch: got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("arg[%d]: got %q, want %q (full: %v)", i, got[i], want[i], got)
		}
	}
}
