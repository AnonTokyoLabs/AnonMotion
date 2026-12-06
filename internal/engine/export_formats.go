package engine

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
)

// renderAnimatedImage renders [From, To) into an animated GIF (palettegen + paletteuse)
// or animated WebP (libwebp_anim) via the shared async FFmpeg stdin pipeline.
func (e *Engine) renderAnimatedImage(ctx context.Context, outPath, format string, opts VideoEncodeOptions) error {
	ffmpegBin, err := resolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return err
	}
	comp := e.Composition()
	from, to := e.clampFrameRange(opts.From, opts.To)
	if from >= to {
		return fmt.Errorf("anonmotion: empty frame range [%d, %d)", from, to)
	}
	scale := comp.Scale
	if scale <= 0 {
		scale = 1
	}
	physW, physH := int(float32(comp.Width)*scale), int(float32(comp.Height)*scale)
	if physW <= 0 || physH <= 0 {
		return fmt.Errorf("anonmotion: invalid render dimensions %dx%d", physW, physH)
	}
	outDir := filepath.Dir(outPath)
	if outDir == "" {
		outDir = "."
	}
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return err
	}
	tmpPath := filepath.Join(outDir, fmt.Sprintf(".anonmotion-tmp-%d.%s", os.Getpid(), format))

	fpsNum, fpsDen := fpsFraction(comp.FPS)
	args := []string{
		"-hide_banner", "-loglevel", "error", "-y",
		"-f", "rawvideo", "-pixel_format", "rgba",
		"-video_size", fmt.Sprintf("%dx%d", physW, physH),
		"-framerate", fmt.Sprintf("%d/%d", fpsNum, fpsDen),
		"-i", "pipe:0",
	}
	switch format {
	case "gif":
		vf := "split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a"
		if comp.Transparent {
			vf = "split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=1:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a:alpha_threshold=128"
		}
		args = append(args, "-vf", vf, "-loop", "0", "-f", "gif", tmpPath)
		if opts.SelectedEncoder != nil {
			*opts.SelectedEncoder = "gif (palettegen)"
		}
	case "webp":
		pixFmt := "yuv420p"
		if comp.Transparent {
			pixFmt = "yuva420p"
		}
		args = append(args, "-c:v", "libwebp_anim", "-lossless", "0", "-quality", "85", "-pix_fmt", pixFmt, "-loop", "0", "-f", "webp", tmpPath)
		if opts.SelectedEncoder != nil {
			*opts.SelectedEncoder = "libwebp_anim"
		}
	default:
		return fmt.Errorf("anonmotion: unsupported animated format %q", format)
	}
	return e.renderFramesToFFmpeg(ctx, comp, from, to, opts, ffmpegBin, args, tmpPath, outPath, comp.Transparent)
}

// renderAudioOnly exports only the composition's mixed soundtrack for [From, To)
// to .wav (pure Go RIFF PCM) or .mp3 (via ffmpeg), skipping all GPU video rendering.
func (e *Engine) renderAudioOnly(ctx context.Context, outPath, format string, opts VideoEncodeOptions) error {
	from, to := e.clampFrameRange(opts.From, opts.To)
	if from >= to {
		return fmt.Errorf("anonmotion: empty frame range [%d, %d)", from, to)
	}
	pcm, err := e.MixSoundtrackPCM(from, to)
	if err != nil {
		return err
	}
	if len(pcm) == 0 {
		fps := e.spec.FPS
		if fps <= 0 {
			fps = 30
		}
		pcm = make([]int16, max(1, int(float64(to-from)/fps*float64(playerSampleRate)))*2)
	}
	if outDir := filepath.Dir(outPath); outDir != "" && outDir != "." {
		if err := os.MkdirAll(outDir, 0o755); err != nil {
			return err
		}
	}

	switch format {
	case "wav":
		if opts.SelectedEncoder != nil {
			*opts.SelectedEncoder = "pcm_s16le (pure-go wav)"
		}
		return amaudio.WriteWAV(outPath, playerSampleRate, 2, pcm)
	case "mp3":
		ffmpegBin, err := resolveFFmpegBin(opts.FFmpeg)
		if err != nil {
			return err
		}
		if opts.SelectedEncoder != nil {
			*opts.SelectedEncoder = "libmp3lame"
		}
		cmd := exec.CommandContext(ctx, ffmpegBin,
			"-hide_banner", "-loglevel", "error", "-y",
			"-f", "s16le", "-ar", fmt.Sprintf("%d", playerSampleRate), "-ac", "2", "-i", "pipe:0",
			"-c:a", "libmp3lame", "-q:a", "2", outPath,
		)
		var buf, stderr bytes.Buffer
		buf.Grow(len(pcm) * 2)
		if err := binary.Write(&buf, binary.LittleEndian, pcm); err != nil {
			return err
		}
		cmd.Stdin, cmd.Stderr = &buf, &stderr
		if err := cmd.Run(); err != nil {
			return ffmpegErr("ffmpeg mp3", &stderr, err)
		}
		return nil
	default:
		return fmt.Errorf("anonmotion: unsupported audio format %q", format)
	}
}
