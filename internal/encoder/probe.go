package encoder

import (
	"cmp"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/egoist/mygo/plugins/render"
)

var (
	ffmpegEncodersCache adt.SyncMap[string, string]
	hwProbeCache        adt.SyncMap[string, bool]
	vaapiProbeCache     adt.SyncMap[string, string]
)

// Status describes the availability of a single FFmpeg video encoder.
type Status struct {
	Codec     string
	Name      string
	Kind      string // "hw" or "sw"
	Available bool
	Selected  bool
	Note      string
}

// ProbeHWEncoder probes the host machine's FFmpeg installation and GPU drivers
// to select the fastest supported encoder for the given codec and request mode.
func ProbeHWEncoder(ffmpegPath string, codec render.Codec, requested string, bitrate int, alpha bool) (string, []string, error) {
	name, _, args, err := probeHWEncoderFull(ffmpegPath, codec, requested, "", bitrate, alpha, "yuv420p")
	return name, args, err
}

func probeHWEncoderFull(ffmpegPath string, codec render.Codec, requested, preset string, bitrate int, alpha bool, rawInputPixFmt string) (string, []string, []string, error) {
	switch codec {
	case render.ProRes:
		return "prores_ks", nil, []string{"-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"}, nil
	case render.ProRes4444:
		return "prores_ks", nil, []string{"-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", pickStr(alpha, "yuva444p10le", "yuv444p10le")}, nil
	case render.VP9:
		args := appendRateArgs([]string{"-c:v", "libvpx-vp9", "-pix_fmt", pickStr(alpha, "yuva420p", "yuv420p"), "-row-mt", "1"}, bitrate, "-crf", "31", "-b:v", "0")
		return "libvpx-vp9", nil, args, nil
	}

	req := cmp.Or(strings.ToLower(strings.TrimSpace(requested)), "auto")
	isHEVC := codec == render.HEVC
	if req == "none" || req == "cpu" || req == "software" || req == "sw" {
		enc, args := softwareEncoderArgs(ffmpegPath, isHEVC, preset, bitrate)
		return enc, nil, args, nil
	}
	candidates := hwCandidates(isHEVC, req)
	if len(candidates) == 0 {
		return "", nil, nil, fmt.Errorf("anonmotion: unknown -hwenc mode %q (expected auto, nvenc, qsv, vaapi, amf, videotoolbox, or none)", requested)
	}
	for _, enc := range candidates {
		if pre, vf, _, ok := probeHWCandidate(ffmpegPath, enc, rawInputPixFmt); ok {
			return enc, pre, hwEncoderArgs(enc, isHEVC, bitrate, rawInputPixFmt, vf), nil
		}
	}
	if req != "auto" {
		return "", nil, nil, fmt.Errorf("anonmotion: requested hardware encoder %q (%s) is not supported by this machine's GPU/FFmpeg", requested, strings.Join(candidates, ", "))
	}
	enc, args := softwareEncoderArgs(ffmpegPath, isHEVC, preset, bitrate)
	return enc, nil, args, nil
}

// ProbeCodecEncoders inspects all candidate hardware and software encoders for
// codec and returns the selected encoder name along with per-encoder status.
func ProbeCodecEncoders(ffmpegPath string, codec render.Codec) (selected string, statuses []Status) {
	isHEVC := codec == render.HEVC
	codecLabel := pickStr(isHEVC, "hevc", "h264")
	selected, _, _, _ = probeHWEncoderFull(ffmpegPath, codec, "auto", "", 0, false, "bgra")

	for _, enc := range hwCandidates(isHEVC, "auto") {
		_, _, note, ok := probeHWCandidate(ffmpegPath, enc, "bgra")
		statuses = append(statuses, Status{
			Codec: codecLabel, Name: enc, Kind: "hw",
			Available: ok, Selected: ok && enc == selected, Note: note,
		})
	}
	swName, swOK := resolveSoftwareEncoder(ffmpegPath, isHEVC)
	statuses = append(statuses, Status{
		Codec: codecLabel, Name: swName, Kind: "sw",
		Available: swOK, Selected: swOK && swName == selected,
	})
	return selected, statuses
}

func probeHWCandidate(ffmpegPath, enc, rawInputPixFmt string) (pre []string, vf, note string, ok bool) {
	if strings.HasSuffix(enc, "_vaapi") {
		dev := FindVAAPIDevice()
		if dev == "" {
			return nil, "", "no /dev/dri/renderD* device", false
		}
		vf, ok = probeVAAPIEncoder(ffmpegPath, enc, dev, rawInputPixFmt)
		if ok {
			pre = []string{"-init_hw_device", "vaapi=va:" + dev, "-filter_hw_device", "va"}
		}
		return pre, vf, dev, ok
	}
	ok = probeEncoderAvailable(ffmpegPath, enc)
	if !ok && !ffmpegEncoderListed(ffmpegPath, enc) {
		note = "not built into ffmpeg"
	}
	return nil, "", note, ok
}

// FindVAAPIDevice returns the primary Linux DRM render node for VA-API, or "".
func FindVAAPIDevice() string {
	if runtime.GOOS != "linux" {
		return ""
	}
	const primary = "/dev/dri/renderD128"
	if _, err := os.Stat(primary); err == nil {
		return primary
	}
	if matches, err := filepath.Glob("/dev/dri/renderD*"); err == nil && len(matches) > 0 {
		return matches[0]
	}
	return ""
}

func hwCandidates(isHEVC bool, req string) []string {
	prefix := pickStr(isHEVC, "hevc_", "h264_")
	switch req {
	case "auto":
		switch runtime.GOOS {
		case "darwin":
			return []string{prefix + "videotoolbox"}
		case "linux":
			return []string{prefix + "nvenc", prefix + "vaapi", prefix + "qsv", prefix + "amf"}
		default:
			return []string{prefix + "nvenc", prefix + "qsv", prefix + "amf"}
		}
	case "nvenc", "qsv", "vaapi", "amf":
		return []string{prefix + req}
	case "videotoolbox", "vt":
		return []string{prefix + "videotoolbox"}
	default:
		return nil
	}
}

func resolveSoftwareEncoder(ffmpegPath string, isHEVC bool) (string, bool) {
	name := pickStr(isHEVC, "libx265", "libx264")
	if ffmpegEncoderListed(ffmpegPath, name) {
		return name, true
	}
	if !isHEVC && ffmpegEncoderListed(ffmpegPath, "libopenh264") {
		return "libopenh264", true
	}
	return name, false
}

func softwareEncoderArgs(ffmpegPath string, isHEVC bool, preset string, bitrate int) (string, []string) {
	enc, _ := resolveSoftwareEncoder(ffmpegPath, isHEVC)
	if enc == "libopenh264" {
		return enc, []string{"-c:v", enc, "-pix_fmt", "yuv420p", "-b:v", strconv.Itoa(cmp.Or(bitrate, 16000000))}
	}
	args := []string{"-c:v", enc, "-preset", cmp.Or(preset, "fast"), "-pix_fmt", "yuv420p"}
	if isHEVC {
		args = append(args, "-tag:v", "hvc1")
	}
	return enc, appendRateArgs(args, bitrate, "-crf", pickStr(isHEVC, "22", "18"))
}

func hwEncoderArgs(enc string, isHEVC bool, bitrate int, rawInputPixFmt, vaapiVF string) []string {
	q := pickStr(isHEVC, "22", "19")
	var args []string
	switch {
	case strings.HasSuffix(enc, "_vaapi"):
		args = appendRateArgs([]string{"-vf", vaapiVF, "-c:v", enc}, bitrate, "-qp", pickStr(isHEVC, "24", "21"))
	case strings.HasSuffix(enc, "_nvenc"):
		pixFmt := "yuv420p"
		if rawInputPixFmt == "bgra" || rawInputPixFmt == "rgba" {
			pixFmt = rawInputPixFmt
		}
		args = appendRateArgs([]string{"-c:v", enc, "-preset", "p4", "-pix_fmt", pixFmt, "-rc", "vbr"}, bitrate, "-cq", q, "-b:v", "0")
	case strings.HasSuffix(enc, "_qsv"):
		args = appendRateArgs([]string{"-c:v", enc, "-preset", "medium", "-pix_fmt", "nv12"}, bitrate, "-global_quality", q)
	case strings.HasSuffix(enc, "_amf"):
		args = appendRateArgs([]string{"-c:v", enc, "-quality", "balanced", "-pix_fmt", "yuv420p"}, bitrate, "-rc", "cqp", "-qp_i", q, "-qp_p", q)
	case strings.HasSuffix(enc, "_videotoolbox"):
		args = appendRateArgs([]string{"-c:v", enc, "-pix_fmt", "yuv420p"}, bitrate, "-q:v", "65")
	}
	if isHEVC {
		args = append(args, "-tag:v", "hvc1")
	}
	return args
}

func appendRateArgs(args []string, bitrate int, qualityArgs ...string) []string {
	if bitrate > 0 {
		return append(args, "-b:v", strconv.Itoa(bitrate))
	}
	return append(args, qualityArgs...)
}

func pickStr(cond bool, t, f string) string {
	if cond {
		return t
	}
	return f
}

func ffmpegEncoderListed(ffmpegPath, encName string) bool {
	encList := ffmpegEncodersCache.LoadOrCompute(ffmpegPath, func() string {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		out, _ := exec.CommandContext(ctx, ffmpegPath, "-hide_banner", "-encoders").Output()
		return string(out)
	})
	return strings.Contains(encList, " "+encName+" ")
}

func runFFmpegProbe(ffmpegPath string, args ...string) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, ffmpegPath, append([]string{"-hide_banner", "-loglevel", "error", "-nostdin"}, args...)...).Run() == nil
}

func probeVAAPIEncoder(ffmpegPath, encName, dev, rawInputPixFmt string) (string, bool) {
	vf := vaapiProbeCache.LoadOrCompute(ffmpegPath+"|"+encName+"|"+dev+"|"+rawInputPixFmt, func() string {
		if !ffmpegEncoderListed(ffmpegPath, encName) {
			return ""
		}
		pixFmt := rawInputPixFmt
		if pixFmt != "bgra" && pixFmt != "rgba" {
			pixFmt = "nv12"
		}
		candidates := []string{
			"hwupload,scale_vaapi=format=nv12:out_color_matrix=bt709:out_range=tv",
			"format=nv12,hwupload",
		}
		if pixFmt == "nv12" {
			candidates = candidates[1:]
		}
		for _, vf := range candidates {
			if runFFmpegProbe(ffmpegPath,
				"-init_hw_device", "vaapi=va:"+dev, "-filter_hw_device", "va",
				"-f", "rawvideo", "-pix_fmt", pixFmt, "-s", "256x256", "-r", "30",
				"-i", "/dev/zero", "-frames:v", "1",
				"-vf", vf, "-c:v", encName, "-qp", "21", "-f", "null", "-",
			) {
				return vf
			}
		}
		return ""
	})
	return vf, vf != ""
}

func probeEncoderAvailable(ffmpegPath, encName string) bool {
	return hwProbeCache.LoadOrCompute(ffmpegPath+"|"+encName, func() bool {
		return ffmpegEncoderListed(ffmpegPath, encName) && runFFmpegProbe(ffmpegPath,
			"-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.04",
			"-frames:v", "1", "-pix_fmt", "yuv420p",
			"-c:v", encName, "-f", "null", "-",
		)
	})
}
