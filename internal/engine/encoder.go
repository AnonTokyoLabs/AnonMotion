package engine

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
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
	"sync"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo/plugins/render"
)

// VideoEncodeOptions extends render.Options with AnonMotion's async decoupled
// FFmpeg pipeline and runtime-probed hardware video encoder support.
type VideoEncodeOptions struct {
	render.Options
	HWEncoder       string
	SelectedEncoder *string
}

var (
	ffmpegEncodersCache  sync.Map // map[ffmpegPath]string
	hwProbeCache         sync.Map // map["path|encName"]bool
	ffmpegProxySupported atomic.Bool
	ffmpegProxyEnvMu     sync.Mutex
)

const (
	envFFmpegProxy     = "ANONMOTION_FFMPEG_PROXY"
	envFFmpegBin       = "ANONMOTION_FFMPEG_BIN"
	envFFmpegVideoArgs = "ANONMOTION_FFMPEG_VIDEO_ARGS"
)

// InitFFmpegProxy enables zero-copy BGRA hardware-encoder argument rewriting
// when render.Video invokes FFmpeg. Call at the very start of main().
func InitFFmpegProxy() bool {
	if os.Getenv(envFFmpegProxy) != "1" {
		ffmpegProxySupported.Store(true)
		return false
	}
	realBin := os.Getenv(envFFmpegBin)
	if realBin == "" {
		realBin = "ffmpeg"
	}
	var newVideoArgs []string
	if raw := os.Getenv(envFFmpegVideoArgs); raw != "" {
		_ = json.Unmarshal([]byte(raw), &newVideoArgs)
	}
	cmd := exec.Command(realBin, rewriteFFmpegVideoArgs(os.Args[1:], newVideoArgs)...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	env := os.Environ()
	cleanEnv := make([]string, 0, len(env))
	for _, kv := range env {
		if strings.HasPrefix(kv, envFFmpegProxy+"=") || strings.HasPrefix(kv, envFFmpegBin+"=") || strings.HasPrefix(kv, envFFmpegVideoArgs+"=") {
			continue
		}
		cleanEnv = append(cleanEnv, kv)
	}
	cmd.Env = cleanEnv
	if err := cmd.Run(); err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			os.Exit(ee.ExitCode())
		}
		fmt.Fprintf(os.Stderr, "anonmotion ffmpeg proxy: %v\n", err)
		os.Exit(1)
	}
	os.Exit(0)
	return true
}

func rewriteFFmpegVideoArgs(inArgs, newVideoArgs []string) []string {
	if len(newVideoArgs) == 0 {
		return inArgs
	}
	cvIdx := -1
	for i, a := range inArgs {
		if a == "-c:v" {
			cvIdx = i
			break
		}
	}
	if cvIdx < 0 {
		return inArgs
	}
	out := make([]string, 0, len(inArgs)+len(newVideoArgs))
	out = append(out, inArgs[:cvIdx]...)
	out = append(out, newVideoArgs...)
	i := cvIdx
	for i < len(inArgs) {
		switch inArgs[i] {
		case "-c:v", "-preset", "-pix_fmt", "-tag:v", "-crf", "-b:v", "-profile:v", "-row-mt":
			i += 2
			continue
		}
		break
	}
	if i < len(inArgs) {
		out = append(out, inArgs[i:]...)
	}
	return out
}

func resolveFFmpegBin(bin string) (string, error) {
	if bin == "" {
		bin = "ffmpeg"
	}
	p, err := exec.LookPath(bin)
	if err != nil {
		return "", fmt.Errorf("anonmotion: ffmpeg not found: %w", err)
	}
	return p, nil
}

func ffmpegErr(prefix string, stderr *bytes.Buffer, err error) error {
	if msg := strings.TrimSpace(stderr.String()); msg != "" {
		return errors.New("anonmotion: " + prefix + ": " + msg)
	}
	return fmt.Errorf("anonmotion: %s: %w", prefix, err)
}

func atomicRename(tmpPath, outPath string) error {
	if err := os.Rename(tmpPath, outPath); err != nil {
		_ = os.Remove(outPath)
		if err2 := os.Rename(tmpPath, outPath); err2 != nil {
			return fmt.Errorf("anonmotion: finalize %s: %w", outPath, err2)
		}
	}
	return nil
}

func withTempEnv(pairs map[string]string) func() {
	ffmpegProxyEnvMu.Lock()
	type prev struct {
		val string
		ok  bool
	}
	saved := make(map[string]prev, len(pairs))
	for k, v := range pairs {
		pv, ok := os.LookupEnv(k)
		saved[k] = prev{pv, ok}
		_ = os.Setenv(k, v)
	}
	return func() {
		for k, p := range saved {
			if p.ok {
				_ = os.Setenv(k, p.val)
			} else {
				_ = os.Unsetenv(k)
			}
		}
		ffmpegProxyEnvMu.Unlock()
	}
}

func (e *Engine) renderVideoFastFFmpeg(ctx context.Context, outPath string, opts VideoEncodeOptions) error {
	ffmpegPath, err := resolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return err
	}
	comp := e.Composition()
	codec, _, _ := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
	alpha := comp.Transparent && (codec == render.ProRes4444 || codec == render.VP9)

	encName, videoArgs, err := probeHWEncoderWithInput(ffmpegPath, codec, opts.HWEncoder, opts.Bitrate, alpha, "bgra")
	if err != nil {
		return err
	}
	if opts.SelectedEncoder != nil {
		*opts.SelectedEncoder = encName
	}

	if ffmpegProxySupported.Load() {
		if selfExe, exeErr := os.Executable(); exeErr == nil {
			argsJSON, _ := json.Marshal(videoArgs)
			from, to := e.clampFrameRange(opts.From, opts.To)
			videoOpts := opts.Options
			videoOpts.Encoder, videoOpts.FFmpeg = render.FFmpeg, selfExe
			if e.spec.MotionBlur.Samples <= 1 {
				videoOpts.Workers = 1
			}
			restore := withTempEnv(map[string]string{
				envFFmpegProxy: "1", envFFmpegBin: ffmpegPath, envFFmpegVideoArgs: string(argsJSON),
			})
			defer restore()
			return e.withVideoPass(ctx, from, to, opts.Workers, true, func() error {
				return render.Video(ctx, comp, outPath, videoOpts)
			})
		}
	}
	return e.renderVideoAsyncFFmpeg(ctx, outPath, opts)
}

// ProbeHWEncoder probes the host machine's FFmpeg installation and GPU drivers
// to select the fastest supported encoder for the given codec and request mode.
func ProbeHWEncoder(ffmpegPath string, codec render.Codec, requested string, bitrate int, alpha bool) (string, []string, error) {
	return probeHWEncoderWithInput(ffmpegPath, codec, requested, bitrate, alpha, "yuv420p")
}

func probeHWEncoderWithInput(ffmpegPath string, codec render.Codec, requested string, bitrate int, alpha bool, rawInputPixFmt string) (string, []string, error) {
	req := strings.ToLower(strings.TrimSpace(requested))
	if req == "" {
		req = "auto"
	}
	switch codec {
	case render.ProRes:
		return "prores_ks", []string{"-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"}, nil
	case render.ProRes4444:
		pf := "yuv444p10le"
		if alpha {
			pf = "yuva444p10le"
		}
		return "prores_ks", []string{"-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", pf}, nil
	case render.VP9:
		pf := "yuv420p"
		if alpha {
			pf = "yuva420p"
		}
		args := []string{"-c:v", "libvpx-vp9", "-pix_fmt", pf, "-row-mt", "1"}
		if bitrate > 0 {
			args = append(args, "-b:v", strconv.Itoa(bitrate))
		} else {
			args = append(args, "-crf", "31", "-b:v", "0")
		}
		return "libvpx-vp9", args, nil
	}

	isHEVC := codec == render.HEVC
	if req == "none" || req == "cpu" || req == "software" || req == "sw" {
		return softwareEncoderArgs(isHEVC, bitrate)
	}
	candidates := hwCandidates(isHEVC, req)
	if len(candidates) == 0 {
		return "", nil, fmt.Errorf("anonmotion: unknown -hwenc mode %q (expected auto, nvenc, qsv, amf, videotoolbox, or none)", requested)
	}
	for _, enc := range candidates {
		if probeEncoderAvailable(ffmpegPath, enc) {
			return enc, hwEncoderArgs(enc, isHEVC, bitrate, rawInputPixFmt), nil
		}
	}
	if req != "auto" {
		return "", nil, fmt.Errorf("anonmotion: requested hardware encoder %q (%s) is not supported by this machine's GPU/FFmpeg", requested, strings.Join(candidates, ", "))
	}
	return softwareEncoderArgs(isHEVC, bitrate)
}

func hwCandidates(isHEVC bool, req string) []string {
	prefix := "h264_"
	if isHEVC {
		prefix = "hevc_"
	}
	switch req {
	case "auto":
		if runtime.GOOS == "darwin" {
			return []string{prefix + "videotoolbox"}
		}
		return []string{prefix + "nvenc", prefix + "qsv", prefix + "amf"}
	case "nvenc", "qsv", "amf":
		return []string{prefix + req}
	case "videotoolbox", "vt":
		return []string{prefix + "videotoolbox"}
	default:
		return nil
	}
}

func softwareEncoderArgs(isHEVC bool, bitrate int) (string, []string, error) {
	enc, crf := "libx264", "18"
	args := []string{"-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p"}
	if isHEVC {
		enc, crf = "libx265", "22"
		args = []string{"-c:v", "libx265", "-preset", "fast", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"}
	}
	if bitrate > 0 {
		args = append(args, "-b:v", strconv.Itoa(bitrate))
	} else {
		args = append(args, "-crf", crf)
	}
	return enc, args, nil
}

func hwEncoderArgs(enc string, isHEVC bool, bitrate int, rawInputPixFmt string) []string {
	q := "19"
	if isHEVC {
		q = "22"
	}
	var args []string
	switch {
	case strings.HasSuffix(enc, "_nvenc"):
		pixFmt := "yuv420p"
		if rawInputPixFmt == "bgra" || rawInputPixFmt == "rgba" {
			pixFmt = rawInputPixFmt
		}
		args = []string{"-c:v", enc, "-preset", "p4", "-pix_fmt", pixFmt, "-rc", "vbr"}
		if bitrate > 0 {
			args = append(args, "-b:v", strconv.Itoa(bitrate))
		} else {
			args = append(args, "-cq", q, "-b:v", "0")
		}
	case strings.HasSuffix(enc, "_qsv"):
		args = []string{"-c:v", enc, "-preset", "medium", "-pix_fmt", "nv12"}
		if bitrate > 0 {
			args = append(args, "-b:v", strconv.Itoa(bitrate))
		} else {
			args = append(args, "-global_quality", q)
		}
	case strings.HasSuffix(enc, "_amf"):
		args = []string{"-c:v", enc, "-quality", "balanced", "-pix_fmt", "yuv420p"}
		if bitrate > 0 {
			args = append(args, "-b:v", strconv.Itoa(bitrate))
		} else {
			args = append(args, "-rc", "cqp", "-qp_i", q, "-qp_p", q)
		}
	case strings.HasSuffix(enc, "_videotoolbox"):
		args = []string{"-c:v", enc, "-pix_fmt", "yuv420p"}
		if bitrate > 0 {
			args = append(args, "-b:v", strconv.Itoa(bitrate))
		} else {
			args = append(args, "-q:v", "65")
		}
	}
	if isHEVC {
		args = append(args, "-tag:v", "hvc1")
	}
	return args
}

func probeEncoderAvailable(ffmpegPath, encName string) bool {
	key := ffmpegPath + "|" + encName
	if cached, ok := hwProbeCache.Load(key); ok {
		return cached.(bool)
	}
	var encList string
	if cachedList, ok := ffmpegEncodersCache.Load(ffmpegPath); ok {
		encList = cachedList.(string)
	} else {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		out, _ := exec.CommandContext(ctx, ffmpegPath, "-hide_banner", "-encoders").Output()
		cancel()
		encList = string(out)
		ffmpegEncodersCache.Store(ffmpegPath, encList)
	}
	if !strings.Contains(encList, " "+encName+" ") {
		hwProbeCache.Store(key, false)
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	ok := exec.CommandContext(ctx, ffmpegPath,
		"-hide_banner", "-loglevel", "error", "-nostdin",
		"-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.04",
		"-frames:v", "1", "-pix_fmt", "yuv420p",
		"-c:v", encName, "-f", "null", "-",
	).Run() == nil
	hwProbeCache.Store(key, ok)
	return ok
}

// renderFramesToFFmpeg runs the shared decoupled GPU-render -> buffered stdin-pipe
// -> FFmpeg -> atomic-rename pipeline used by both async MP4/WebM/MOV and GIF/WebP export.
func (e *Engine) renderFramesToFFmpeg(
	ctx context.Context, comp render.Composition, from, to int, opts VideoEncodeOptions,
	ffmpegPath string, args []string, tmpPath, outPath string, unpremul bool,
) error {
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	renderCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	cmd := exec.CommandContext(renderCtx, ffmpegPath, args...)
	var stderrBuf bytes.Buffer
	cmd.Stderr = &stderrBuf
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return fmt.Errorf("anonmotion: ffmpeg stdin pipe: %w", err)
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("anonmotion: start ffmpeg: %w", err)
	}

	frameCh := make(chan *image.RGBA, 16)
	writerErrCh := make(chan error, 1)
	go func() {
		bw := bufio.NewWriterSize(stdin, 4<<20)
		var writeErr error
		for img := range frameCh {
			if writeErr != nil {
				continue
			}
			pix := img.Pix
			if unpremul {
				unpremultiplyRGBAInPlace(pix)
			}
			if _, err := bw.Write(pix); err != nil {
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
			writerErrCh <- ffmpegErr("ffmpeg write", &stderrBuf, writeErr)
		} else if waitErr != nil {
			writerErrCh <- ffmpegErr("ffmpeg", &stderrBuf, waitErr)
		} else {
			writerErrCh <- nil
		}
	}()

	frameOpts := opts.Options
	frameOpts.From, frameOpts.To = from, to
	if e.spec.MotionBlur.Samples <= 1 {
		frameOpts.Workers = 1
	}

	renderErr := e.withVideoPass(renderCtx, from, to, opts.Workers, false, func() error {
		return render.Frames(renderCtx, comp, frameOpts, func(_ int, img *image.RGBA) error {
			select {
			case frameCh <- img:
				return nil
			case err := <-writerErrCh:
				writerErrCh <- err
				return err
			case <-renderCtx.Done():
				return renderCtx.Err()
			}
		})
	})

	close(frameCh)
	writerErr := <-writerErrCh
	if renderErr != nil {
		return renderErr
	}
	if writerErr != nil {
		return writerErr
	}
	if jsErr := e.Err(); jsErr != nil {
		return jsErr
	}
	if err := atomicRename(tmpPath, outPath); err != nil {
		return err
	}
	cleanupTmp = false
	return nil
}

func (e *Engine) renderVideoAsyncFFmpeg(ctx context.Context, outPath string, opts VideoEncodeOptions) error {
	ffmpegPath, err := resolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return err
	}
	comp := e.Composition()
	from, to := e.clampFrameRange(opts.From, opts.To)
	if from >= to {
		return fmt.Errorf("anonmotion: invalid frame range [%d, %d)", from, to)
	}

	codec, isWebM, isMP4 := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
	alpha := comp.Transparent && (codec == render.ProRes4444 || codec == render.VP9)
	encName, videoArgs, err := probeHWEncoderWithInput(ffmpegPath, codec, opts.HWEncoder, opts.Bitrate, alpha, "rgba")
	if err != nil {
		return err
	}
	if opts.SelectedEncoder != nil {
		*opts.SelectedEncoder = encName
	}

	outDir := filepath.Dir(outPath)
	if outDir == "" {
		outDir = "."
	}
	var soundFile string
	pcm, err := e.MixSoundtrackPCM(from, to)
	if err != nil {
		return err
	}
	if len(pcm) > 0 {
		if soundFile, err = writeTempSoundPCM(outDir, pcm); err != nil {
			return err
		}
		defer os.Remove(soundFile)
	}

	ext := filepath.Ext(outPath)
	if ext == "" {
		ext = ".mp4"
	}
	tmpFile, err := os.CreateTemp(outDir, ".anonmotion-out-*"+ext)
	if err != nil {
		return fmt.Errorf("anonmotion: create temp output: %w", err)
	}
	tmpPath := tmpFile.Name()
	_ = tmpFile.Close()

	num, den := fpsFraction(comp.FPS)
	args := []string{
		"-hide_banner", "-loglevel", "error", "-nostdin", "-y",
		"-f", "rawvideo", "-pix_fmt", "rgba",
		"-s", fmt.Sprintf("%dx%d", comp.Width, comp.Height),
		"-framerate", fmt.Sprintf("%d/%d", num, den),
		"-i", "pipe:0",
	}
	if soundFile != "" {
		audioBitrate, audioCodec := opts.AudioBitrate, "aac"
		if audioBitrate <= 0 {
			audioBitrate = 192000
		}
		if isWebM {
			audioCodec = "libopus"
		}
		args = append(args,
			"-f", "s16le", "-ar", strconv.Itoa(playerSampleRate), "-ac", "2", "-i", soundFile,
			"-map", "0:v", "-map", "1:a", "-c:a", audioCodec, "-b:a", strconv.Itoa(audioBitrate),
		)
	}
	args = append(args, videoArgs...)
	if isMP4 {
		args = append(args, "-movflags", "+faststart")
	}
	args = append(args, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", tmpPath)

	return e.renderFramesToFFmpeg(ctx, comp, from, to, opts, ffmpegPath, args, tmpPath, outPath, alpha)
}

func resolveContainerAndCodec(path string, req render.Codec, transparent bool) (codec render.Codec, isWebM, isMP4 bool) {
	ext := strings.ToLower(filepath.Ext(path))
	isWebM = ext == ".webm"
	isMP4 = ext == ".mp4" || ext == ".m4v" || ext == ""
	codec = req
	if codec == render.DefaultCodec {
		switch {
		case isWebM:
			codec = render.VP9
		case transparent && ext == ".mov":
			codec = render.ProRes4444
		default:
			codec = render.H264
		}
	}
	return codec, isWebM, isMP4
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
