package encoder

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"encoding/binary"
	"fmt"
	"os"
	"path/filepath"
	"strconv"

	"github.com/AnonTokyoLabs/haruhikage/audio"
)

// renderAnimatedImage renders [From, To) into an animated GIF (palettegen + paletteuse)
// or animated WebP (libwebp_anim) via the shared async FFmpeg stdin pipeline.
func renderAnimatedImage(ctx context.Context, src Source, outPath, format string, opts Options) error {
	ffmpegBin, err := ResolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return err
	}
	comp := src.Composition
	from, to := clampRange(opts.From, opts.To, comp.Frames)
	if from >= to {
		return fmt.Errorf("anonmotion: empty frame range [%d, %d)", from, to)
	}
	scale := cmp.Or(comp.Scale, 1)
	physW, physH := int(float32(comp.Width)*scale), int(float32(comp.Height)*scale)
	if physW <= 0 || physH <= 0 {
		return fmt.Errorf("anonmotion: invalid render dimensions %dx%d", physW, physH)
	}

	args := append([]string{"-hide_banner", "-loglevel", "error", "-nostdin", "-y"},
		rawRGBAInputArgs(physW, physH, comp.FPS)...)
	switch format {
	case "gif":
		vf := pickStr(comp.Transparent,
			"split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=1:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a:alpha_threshold=128",
			"split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a",
		)
		args = append(args, "-vf", vf, "-loop", "0", "-f", "gif")
		setSelected(opts.SelectedEncoder, "gif (palettegen)")
	case "webp":
		args = append(args, "-c:v", "libwebp_anim", "-lossless", "0", "-quality", "85",
			"-pix_fmt", pickStr(comp.Transparent, "yuva420p", "yuv420p"), "-loop", "0", "-f", "webp")
		setSelected(opts.SelectedEncoder, "libwebp_anim")
	default:
		return fmt.Errorf("anonmotion: unsupported animated format %q", format)
	}
	return renderFramesToFFmpeg(ctx, src, from, to, opts, ffmpegBin, args, outPath, comp.Transparent)
}

// renderAudioOnly exports only the composition's mixed soundtrack for [From, To)
// to .wav (pure Go RIFF PCM) or .mp3 (via ffmpeg), skipping all GPU video rendering.
func renderAudioOnly(ctx context.Context, src Source, outPath, format string, opts Options) error {
	comp := src.Composition
	from, to := clampRange(opts.From, opts.To, comp.Frames)
	if from >= to {
		return fmt.Errorf("anonmotion: empty frame range [%d, %d)", from, to)
	}
	pcm, err := src.MixAudio(from, to)
	if err != nil {
		return err
	}
	if len(pcm) == 0 {
		fps := cmp.Or(comp.FPS, 30)
		pcm = make([]int16, max(1, int(float64(to-from)/fps*float64(src.SampleRate)))*2)
	}
	if err := os.MkdirAll(filepath.Dir(outPath), 0o755); err != nil {
		return err
	}

	switch format {
	case "wav":
		setSelected(opts.SelectedEncoder, "pcm_s16le (pure-go wav)")
		f, err := os.Create(outPath)
		if err != nil {
			return err
		}
		bw := bufio.NewWriterSize(f, 1<<16)
		werr := audio.WriteWAVInt16(bw, src.SampleRate, 2, pcm)
		ferr := bw.Flush()
		cerr := f.Close()
		return cmp.Or(werr, ferr, cerr)
	case "mp3":
		ffmpegBin, err := ResolveFFmpegBin(opts.FFmpeg)
		if err != nil {
			return err
		}
		setSelected(opts.SelectedEncoder, "libmp3lame")
		var buf bytes.Buffer
		buf.Grow(len(pcm) * 2)
		if err := binary.Write(&buf, binary.LittleEndian, pcm); err != nil {
			return err
		}
		return runFFmpeg(ctx, ffmpegBin, "ffmpeg mp3", []string{
			"-hide_banner", "-loglevel", "error", "-y",
			"-f", "s16le", "-ar", strconv.Itoa(src.SampleRate), "-ac", "2", "-i", "pipe:0",
			"-c:a", "libmp3lame", "-q:a", "2", outPath,
		}, &buf)
	default:
		return fmt.Errorf("anonmotion: unsupported audio format %q", format)
	}
}
