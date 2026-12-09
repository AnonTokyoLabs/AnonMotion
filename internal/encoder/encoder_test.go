package encoder

import (
	"os/exec"
	"slices"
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
	if !slices.Equal(got, want) {
		t.Fatalf("mismatch:\ngot:  %v\nwant: %v", got, want)
	}
}

func TestRewriteFFmpegVideoArgsNV12VAAPI(t *testing.T) {
	in := []string{
		"-hide_banner", "-f", "rawvideo", "-pix_fmt", "nv12", "-i", "pipe:0",
		"-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p", "-crf", "18",
		"-movflags", "+faststart", "out.mp4",
	}
	vaapi := []string{"-vf", "hwupload,scale_vaapi=format=nv12:out_color_matrix=bt709:out_range=tv", "-c:v", "h264_vaapi", "-qp", "21"}
	got := stripFFmpegFaststart(rewriteFFmpegVideoArgs(in, vaapi))
	want := []string{
		"-hide_banner", "-f", "rawvideo", "-pix_fmt", "nv12", "-i", "pipe:0",
		"-vf", "format=nv12,hwupload", "-c:v", "h264_vaapi", "-qp", "21",
		"out.mp4",
	}
	if !slices.Equal(got, want) {
		t.Fatalf("mismatch:\ngot:  %v\nwant: %v", got, want)
	}
}

func TestChooseEncWorkers(t *testing.T) {
	if got := chooseEncWorkers(0, 1000, 48); got != 1 {
		t.Fatalf("default: got %d, want 1", got)
	}
	if got := chooseEncWorkers(1, 1000, 48); got != 1 {
		t.Fatalf("explicit 1: got %d, want 1", got)
	}
	if got := chooseEncWorkers(3, 1000, 48); got != 3 {
		t.Fatalf("explicit 3: got %d, want 3", got)
	}
	if got := chooseEncWorkers(4, 60, 48); got != 1 {
		t.Fatalf("short range: got %d, want 1", got)
	}
}
