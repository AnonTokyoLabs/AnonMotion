package encoder

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

// Options extends haruhikage.Options with AnonMotion's async decoupled FFmpeg
// pipeline and runtime-probed hardware video encoder support.
type Options struct {
	hk.Options
	EncWorkers      int
	HWEncoder       string
	Preset          string
	SelectedEncoder *string
}

// ChunkFunc prepares an independent chunk sub-composition for [from-warmup, to)
// and returns an optional cleanup function invoked after haruhikage.Video finishes.
type ChunkFunc func(ctx context.Context, from, to, warmup int) (subComp hk.Composition, cleanup func())

// Source supplies composition metadata, audio mixing, and render pass hooks to
// the encoder without coupling encoder to engine internals.
type Source struct {
	Composition     hk.Composition
	SampleRate      int
	CanChunk        bool
	SinglePassOnly  bool
	HasStatefulUI   bool
	HasAudio        bool
	PrefetchCapable bool
	WarmImages      func()
	WarmVideos      func()
	MixAudio        func(from, to int) ([]int16, error)
	WithPass        func(ctx context.Context, from, to, workers int, hasAudioPass bool, fn func() error) error
	NewChunkWorker  func(prefetchCount int) (ChunkFunc, error)
	Err             func() error
}

// Render encodes frames and audio from src into a video, animated image
// (.gif/.webp), or audio-only (.wav/.mp3) file at outPath.
func Render(ctx context.Context, src Source, outPath string, opts Options) error {
	switch ext := strings.ToLower(filepath.Ext(outPath)); ext {
	case ".gif", ".webp":
		return renderAnimatedImage(ctx, src, outPath, ext[1:], opts)
	case ".wav", ".mp3":
		return renderAudioOnly(ctx, src, outPath, ext[1:], opts)
	}
	if src.WarmVideos != nil {
		src.WarmVideos()
	}
	if opts.Encoder == hk.FFmpeg {
		return renderVideoFastFFmpeg(ctx, src, outPath, opts)
	}
	if handled, err := tryRenderVideoChunkedSystem(ctx, src, outPath, opts); handled {
		if errors.Is(err, errors.ErrUnsupported) {
			if _, ffErr := ResolveFFmpegBin(opts.FFmpeg); ffErr == nil {
				return renderVideoFastFFmpeg(ctx, src, outPath, opts)
			}
		}
		return err
	}
	from, to := clampRange(opts.From, opts.To, src.Composition.Frames)
	videoOpts := opts.Options
	if src.SinglePassOnly || src.HasStatefulUI {
		videoOpts.Workers = 1
	}
	err := src.WithPass(ctx, from, to, opts.Workers, true, func() error {
		return hk.Video(ctx, src.Composition, outPath, videoOpts)
	})
	if errors.Is(err, errors.ErrUnsupported) {
		if _, ffErr := ResolveFFmpegBin(opts.FFmpeg); ffErr == nil {
			return renderVideoFastFFmpeg(ctx, src, outPath, opts)
		}
	}
	return err
}

// ResolveFFmpegBin locates the FFmpeg binary in PATH (defaulting to "ffmpeg").
func ResolveFFmpegBin(bin string) (string, error) {
	p, err := exec.LookPath(cmp.Or(bin, "ffmpeg"))
	if err != nil {
		return "", fmt.Errorf("anonmotion: ffmpeg not found: %w", err)
	}
	return p, nil
}

func renderVideoFastFFmpeg(ctx context.Context, src Source, outPath string, opts Options) error {
	ffmpegPath, err := ResolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return err
	}
	selfExe, exeErr := os.Executable()
	if !ffmpegProxySupported.Load() || exeErr != nil {
		return renderVideoAsyncFFmpeg(ctx, src, ffmpegPath, outPath, opts)
	}

	comp := src.Composition
	codec, isWebM, isMP4 := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
	alpha := comp.Transparent && (codec == hk.ProRes4444 || codec == hk.VP9)

	encName, preArgs, videoArgs, err := probeHWEncoderFull(ffmpegPath, codec, opts.HWEncoder, opts.Preset, opts.Bitrate, alpha, "bgra")
	if err != nil {
		return err
	}
	setSelected(opts.SelectedEncoder, encName)

	from, to := clampRange(opts.From, opts.To, comp.Frames)
	totalFrames := to - from
	ext := strings.ToLower(filepath.Ext(outPath))
	if src.CanChunk && (isMP4 || isWebM || ext == ".mov") {
		if encWorkers := chooseEncWorkers(opts.EncWorkers, totalFrames, 48); encWorkers > 1 {
			return renderVideoChunked(ctx, src, outPath, opts, chunkPlan{
				from: from, to: to, encWorkers: encWorkers, totalJSWorkers: defaultWorkers(opts.Workers),
				enc: hk.FFmpeg, selfExe: selfExe, ffmpegPath: ffmpegPath,
				preArgs: preArgs, videoArgs: videoArgs, isWebM: isWebM, isMP4: isMP4,
			})
		}
	}

	videoOpts := opts.Options
	videoOpts.Encoder, videoOpts.FFmpeg = hk.FFmpeg, selfExe
	if src.SinglePassOnly || src.HasStatefulUI {
		videoOpts.Workers = 1
	}
	defer withProxyEnv(ffmpegPath, preArgs, videoArgs, false)()
	return src.WithPass(ctx, from, to, opts.Workers, true, func() error {
		return hk.Video(ctx, comp, outPath, videoOpts)
	})
}

func renderVideoAsyncFFmpeg(ctx context.Context, src Source, ffmpegPath, outPath string, opts Options) error {
	comp := src.Composition
	from, to := clampRange(opts.From, opts.To, comp.Frames)
	if from >= to {
		return fmt.Errorf("anonmotion: invalid frame range [%d, %d)", from, to)
	}

	codec, isWebM, isMP4 := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
	alpha := comp.Transparent && (codec == hk.ProRes4444 || codec == hk.VP9)
	encName, preArgs, videoArgs, err := probeHWEncoderFull(ffmpegPath, codec, opts.HWEncoder, opts.Preset, opts.Bitrate, alpha, "rgba")
	if err != nil {
		return err
	}
	setSelected(opts.SelectedEncoder, encName)

	var soundFile string
	pcm, err := src.MixAudio(from, to)
	if err != nil {
		return err
	}
	if len(pcm) > 0 {
		if soundFile, err = writeTempSoundPCM(filepath.Dir(outPath), pcm); err != nil {
			return err
		}
		defer os.Remove(soundFile)
	}

	args := append(append([]string{"-hide_banner", "-loglevel", "error", "-nostdin", "-y"}, preArgs...),
		rawRGBAInputArgs(comp.Width, comp.Height, comp.FPS)...)
	if soundFile != "" {
		args = append(args, audioMuxArgs(soundFile, src.SampleRate, opts.AudioBitrate, isWebM, false)...)
	}
	args = append(args, videoArgs...)
	if isMP4 {
		args = append(args, "-movflags", "+faststart")
	}
	args = append(args, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709")
	return renderFramesToFFmpeg(ctx, src, from, to, opts, ffmpegPath, args, outPath, alpha)
}

func rawRGBAInputArgs(w, h int, fps float64) []string {
	num, den := fpsFraction(fps)
	return []string{
		"-f", "rawvideo", "-pix_fmt", "rgba",
		"-s", fmt.Sprintf("%dx%d", w, h),
		"-framerate", fmt.Sprintf("%d/%d", num, den),
		"-i", "pipe:0",
	}
}

func runFFmpeg(ctx context.Context, bin, label string, args []string, stdin *bytes.Buffer) error {
	var stderr bytes.Buffer
	cmd := exec.CommandContext(ctx, bin, args...)
	if stdin != nil {
		cmd.Stdin = stdin
	}
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return ffmpegErr(label, &stderr, err)
	}
	return nil
}

// renderFramesToFFmpeg runs the shared decoupled GPU-render -> buffered stdin-pipe
// -> FFmpeg -> atomic-rename pipeline used by async MP4/WebM/MOV and GIF/WebP export.
func renderFramesToFFmpeg(
	ctx context.Context, src Source, from, to int, opts Options,
	ffmpegPath string, args []string, outPath string, unpremul bool,
) error {
	tmpPath, cleanup, commit, err := createTempOut(outPath)
	if err != nil {
		return err
	}
	defer cleanup()

	renderCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	cmd := exec.CommandContext(renderCtx, ffmpegPath, append(args, tmpPath)...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return fmt.Errorf("anonmotion: ffmpeg stdin pipe: %w", err)
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("anonmotion: start ffmpeg: %w", err)
	}

	frameCh := make(chan *image.RGBA, 16)
	writerDone := make(chan struct{})
	var writerErr error
	go func() {
		defer close(writerDone)
		bw := bufio.NewWriterSize(stdin, 4<<20)
		var writeErr error
		for img := range frameCh {
			if writeErr != nil {
				continue
			}
			if unpremul {
				unpremultiplyRGBAInPlace(img.Pix)
			}
			if _, err := bw.Write(img.Pix); err != nil {
				writeErr = err
				cancel()
			}
		}
		if writeErr == nil {
			writeErr = bw.Flush()
		}
		_ = stdin.Close()
		waitErr := cmd.Wait()
		if writeErr != nil {
			writerErr = ffmpegErr("ffmpeg write", &stderr, writeErr)
		} else if waitErr != nil {
			writerErr = ffmpegErr("ffmpeg", &stderr, waitErr)
		}
	}()

	frameOpts := opts.Options
	frameOpts.From, frameOpts.To = from, to
	if src.SinglePassOnly || src.HasStatefulUI {
		frameOpts.Workers = 1
	}
	renderErr := src.WithPass(renderCtx, from, to, opts.Workers, false, func() error {
		return hk.Frames(renderCtx, src.Composition, frameOpts, func(_ int, img *image.RGBA) error {
			select {
			case frameCh <- img:
				return nil
			case <-writerDone:
				return writerErr
			case <-renderCtx.Done():
				return renderCtx.Err()
			}
		})
	})

	close(frameCh)
	<-writerDone
	if err := cmp.Or(renderErr, writerErr, src.Err()); err != nil {
		return err
	}
	return commit()
}

func audioMuxArgs(soundFile string, sampleRate, bitrate int, isWebM, copyVideo bool) []string {
	args := []string{
		"-f", "s16le", "-ar", strconv.Itoa(sampleRate), "-ac", "2", "-i", soundFile,
		"-map", "0:v:0", "-map", "1:a:0",
	}
	if copyVideo {
		args = append(args, "-c:v", "copy")
	}
	return append(args, "-c:a", pickStr(isWebM, "libopus", "aac"), "-b:a", strconv.Itoa(cmp.Or(bitrate, 192000)))
}

func resolveContainerAndCodec(path string, req hk.Codec, transparent bool) (codec hk.Codec, isWebM, isMP4 bool) {
	ext := strings.ToLower(filepath.Ext(path))
	isWebM = ext == ".webm"
	isMP4 = ext == ".mp4" || ext == ".m4v" || ext == ""
	codec = req
	if codec == hk.DefaultCodec {
		switch {
		case isWebM:
			codec = hk.VP9
		case transparent && ext == ".mov":
			codec = hk.ProRes4444
		default:
			codec = hk.H264
		}
	}
	return codec, isWebM, isMP4
}

func clampRange(from, to, frames int) (int, int) {
	from = max(from, 0)
	if to <= 0 || to > frames {
		to = frames
	}
	return from, to
}

func defaultWorkers(w int) int {
	if w > 0 {
		return w
	}
	return min(runtime.GOMAXPROCS(0), 8)
}

func setSelected(dst *string, name string) {
	if dst != nil {
		*dst = name
	}
}

func createTempOut(outPath string) (tmpPath string, cleanup func(), commit func() error, err error) {
	dir := filepath.Dir(outPath)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", nil, nil, err
	}
	f, err := os.CreateTemp(dir, ".anonmotion-out-*"+cmp.Or(filepath.Ext(outPath), ".mp4"))
	if err != nil {
		return "", nil, nil, fmt.Errorf("anonmotion: create temp output: %w", err)
	}
	tmpPath = f.Name()
	_ = f.Close()
	committed := false
	cleanup = func() {
		if !committed {
			_ = os.Remove(tmpPath)
		}
	}
	commit = func() error {
		if err := os.Rename(tmpPath, outPath); err != nil {
			_ = os.Remove(outPath)
			if err2 := os.Rename(tmpPath, outPath); err2 != nil {
				return fmt.Errorf("anonmotion: finalize %s: %w", outPath, err2)
			}
		}
		committed = true
		return nil
	}
	return tmpPath, cleanup, commit, nil
}

func ffmpegErr(prefix string, stderr *bytes.Buffer, err error) error {
	if msg := strings.TrimSpace(stderr.String()); msg != "" {
		return errors.New("anonmotion: " + prefix + ": " + msg)
	}
	return fmt.Errorf("anonmotion: %s: %w", prefix, err)
}

func fpsFraction(fps float64) (num, den int64) {
	if fps <= 0 {
		return 30, 1
	}
	if fps == math.Trunc(fps) {
		return int64(fps), 1
	}
	if n := math.Round(fps * 1001); math.Abs(n/1001-fps) < 1e-3 && math.Mod(n, 1000) == 0 {
		return int64(n), 1001
	}
	return int64(math.Round(fps * 1000)), 1000
}

func writeTempSoundPCM(dir string, pcm []int16) (string, error) {
	f, err := os.CreateTemp(dir, ".anonmotion-sound-*.raw")
	if err != nil {
		return "", err
	}
	bw := bufio.NewWriterSize(f, 1<<18)
	err = binary.Write(bw, binary.LittleEndian, pcm)
	if err == nil {
		err = bw.Flush()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}

func unpremultiplyRGBAInPlace(pix []byte) {
	for i := 0; i+3 < len(pix); i += 4 {
		a := pix[i+3]
		if a == 0 || a == 255 {
			continue
		}
		ai := uint32(a)
		pix[i] = byte(min((uint32(pix[i])*255+ai/2)/ai, 255))
		pix[i+1] = byte(min((uint32(pix[i+1])*255+ai/2)/ai, 255))
		pix[i+2] = byte(min((uint32(pix[i+2])*255+ai/2)/ai, 255))
	}
}
