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

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/egoist/mygo/plugins/render"
	"github.com/egoist/mygo/ui"
)

// VideoEncodeOptions extends render.Options with AnonMotion's async decoupled
// FFmpeg pipeline and runtime-probed hardware video encoder support.
type VideoEncodeOptions struct {
	render.Options
	HWEncoder       string
	Preset          string
	SelectedEncoder *string
}

var (
	ffmpegEncodersCache  adt.SyncMap[string, string]
	hwProbeCache         adt.SyncMap[string, bool]
	vaapiProbeCache      adt.SyncMap[string, string]
	ffmpegProxySupported atomic.Bool
	ffmpegProxyEnvMu     sync.Mutex
)

const (
	envFFmpegProxy          = "ANONMOTION_FFMPEG_PROXY"
	envFFmpegBin            = "ANONMOTION_FFMPEG_BIN"
	envFFmpegPreArgs        = "ANONMOTION_FFMPEG_PRE_ARGS"
	envFFmpegVideoArgs      = "ANONMOTION_FFMPEG_VIDEO_ARGS"
	envFFmpegStripFaststart = "ANONMOTION_FFMPEG_NO_FASTSTART"
	envEncWorkers           = "ANONMOTION_ENC_WORKERS"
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
	var preArgs, newVideoArgs []string
	if raw := os.Getenv(envFFmpegPreArgs); raw != "" {
		_ = json.Unmarshal([]byte(raw), &preArgs)
	}
	if raw := os.Getenv(envFFmpegVideoArgs); raw != "" {
		_ = json.Unmarshal([]byte(raw), &newVideoArgs)
	}
	args := rewriteFFmpegAllArgs(os.Args[1:], preArgs, newVideoArgs)
	if os.Getenv(envFFmpegStripFaststart) == "1" {
		args = stripFFmpegFaststart(args)
	}
	env := os.Environ()
	cleanEnv := make([]string, 0, len(env))
	for _, kv := range env {
		if strings.HasPrefix(kv, envFFmpegProxy+"=") || strings.HasPrefix(kv, envFFmpegBin+"=") ||
			strings.HasPrefix(kv, envFFmpegPreArgs+"=") || strings.HasPrefix(kv, envFFmpegVideoArgs+"=") ||
			strings.HasPrefix(kv, envFFmpegStripFaststart+"=") {
			continue
		}
		cleanEnv = append(cleanEnv, kv)
	}
	execFFmpegProxy(realBin, args, cleanEnv)
	return true
}

func stripFFmpegFaststart(args []string) []string {
	out := make([]string, 0, len(args))
	for i := 0; i < len(args); i++ {
		if args[i] == "-movflags" && i+1 < len(args) && args[i+1] == "+faststart" {
			i++
			continue
		}
		out = append(out, args[i])
	}
	return out
}

func rewriteFFmpegAllArgs(inArgs, preArgs, newVideoArgs []string) []string {
	args := rewriteFFmpegVideoArgs(inArgs, newVideoArgs)
	if len(preArgs) == 0 {
		return args
	}
	insertAt := 0
	for i, a := range args {
		if a == "-f" || a == "-i" {
			insertAt = i
			break
		}
	}
	out := make([]string, 0, len(args)+len(preArgs))
	out = append(out, args[:insertAt]...)
	out = append(out, preArgs...)
	out = append(out, args[insertAt:]...)
	return out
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
	codec, isWebM, isMP4 := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
	alpha := comp.Transparent && (codec == render.ProRes4444 || codec == render.VP9)

	encName, preArgs, videoArgs, err := probeHWEncoderFull(ffmpegPath, codec, opts.HWEncoder, opts.Preset, opts.Bitrate, alpha, "bgra")
	if err != nil {
		return err
	}
	if opts.SelectedEncoder != nil {
		*opts.SelectedEncoder = encName
	}

	if ffmpegProxySupported.Load() {
		if selfExe, exeErr := os.Executable(); exeErr == nil {
			from, to := e.clampFrameRange(opts.From, opts.To)
			nWorkers := opts.Workers
			if nWorkers <= 0 {
				nWorkers = min(runtime.GOMAXPROCS(0), 8)
			}
			totalFrames := to - from
			if totalFrames >= 48 {
				nWorkers = min(nWorkers, max(1, totalFrames/24))
			}
			ext := strings.ToLower(filepath.Ext(outPath))
			canChunk := nWorkers > 1 && e.spec.MotionBlur.Samples <= 1 && e.assets.VideoCount() == 0 &&
				totalFrames >= nWorkers*24 && (isMP4 || isWebM || ext == ".mov")
			if canChunk {
				return e.renderVideoChunked(ctx, comp, from, to, nWorkers, nWorkers, render.FFmpeg, selfExe, ffmpegPath, preArgs, videoArgs, isWebM, isMP4, outPath, opts)
			}

			preJSON, _ := json.Marshal(preArgs)
			argsJSON, _ := json.Marshal(videoArgs)
			videoOpts := opts.Options
			videoOpts.Encoder, videoOpts.FFmpeg = render.FFmpeg, selfExe
			if e.spec.MotionBlur.Samples <= 1 {
				videoOpts.Workers = 1
			}
			restore := withTempEnv(map[string]string{
				envFFmpegProxy: "1", envFFmpegBin: ffmpegPath,
				envFFmpegPreArgs: string(preJSON), envFFmpegVideoArgs: string(argsJSON),
			})
			defer restore()
			return e.withVideoPass(ctx, from, to, opts.Workers, true, func() error {
				return render.Video(ctx, comp, outPath, videoOpts)
			})
		}
	}
	return e.renderVideoAsyncFFmpeg(ctx, outPath, opts)
}

// tryRenderVideoChunkedSystem runs multiple concurrent render.System sessions
// (e.g. zero-copy NVENC, VideoToolbox, Media Foundation) with decoupled JS
// prefetch workers and losslessly concatenates the resulting chunks via ffmpeg
// -c:v copy. This saturates multi-engine hardware encoders (1/2/3 NVENC chips,
// Apple Silicon media engines) while staying safely below GeForce's 8-session
// concurrent NVENC cap.
func (e *Engine) tryRenderVideoChunkedSystem(ctx context.Context, outPath string, opts VideoEncodeOptions) (bool, error) {
	if opts.Encoder != render.System || e.spec.MotionBlur.Samples > 1 || e.assets.VideoCount() != 0 {
		return false, nil
	}
	ext := strings.ToLower(filepath.Ext(outPath))
	isMP4 := ext == ".mp4" || ext == ".m4v"
	if !isMP4 && ext != ".mov" {
		return false, nil
	}
	ffmpegPath, err := resolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return false, nil
	}
	from, to := e.clampFrameRange(opts.From, opts.To)
	totalFrames := to - from
	totalWorkers := opts.Workers
	if totalWorkers <= 0 {
		totalWorkers = min(runtime.GOMAXPROCS(0), 8)
	}
	if totalWorkers <= 1 {
		return false, nil
	}
	comp := e.Composition()
	maxEnc := 6 // cleanly divides 1/2/3 NVENC engines and stays under 8-session GeForce cap
	if totalWorkers < 12 || comp.Width*comp.Height > 1920*1080 {
		maxEnc = 4
	}
	if raw := strings.TrimSpace(os.Getenv(envEncWorkers)); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil {
			if v <= 1 {
				return false, nil
			}
			maxEnc = v
		}
	}
	encWorkers := min(totalWorkers, maxEnc)
	encWorkers = min(encWorkers, totalFrames/90)
	if encWorkers <= 1 {
		return false, nil
	}
	return true, e.renderVideoChunked(ctx, comp, from, to, encWorkers, totalWorkers, render.System, "", ffmpegPath, nil, nil, false, isMP4, outPath, opts)
}

func (e *Engine) renderVideoChunked(
	ctx context.Context, comp render.Composition, from, to, encWorkers, totalJSWorkers int,
	chunkEncoder render.Encoder, selfExe, ffmpegPath string, preArgs, videoArgs []string,
	isWebM, isMP4 bool, outPath string, opts VideoEncodeOptions,
) error {
	total := to - from
	e.assets.WarmImages()
	outDir := filepath.Dir(outPath)
	if outDir == "" {
		outDir = "."
	}
	chunkDir, err := os.MkdirTemp(outDir, ".anonmotion-chunks-*")
	if err != nil {
		return fmt.Errorf("anonmotion: create chunk temp dir: %w", err)
	}
	defer os.RemoveAll(chunkDir)

	ext := filepath.Ext(outPath)
	if ext == "" {
		ext = ".mp4"
	}

	renderCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	type audioRes struct {
		file string
		err  error
	}
	audioCh := make(chan audioRes, 1)
	go func() {
		if !e.HasAudio() {
			audioCh <- audioRes{}
			return
		}
		pcm, err := e.MixSoundtrackPCM(from, to)
		if err != nil || len(pcm) == 0 {
			audioCh <- audioRes{err: err}
			return
		}
		sf, err := writeTempSoundPCM(chunkDir, pcm)
		audioCh <- audioRes{file: sf, err: err}
	}()

	warmup := 0
	if e.HasStatefulUI() {
		warmup = min(int(math.Ceil(max(comp.FPS, 1))), 30)
	}

	if chunkEncoder == render.FFmpeg {
		preJSON, _ := json.Marshal(preArgs)
		argsJSON, _ := json.Marshal(videoArgs)
		restore := withTempEnv(map[string]string{
			envFFmpegProxy: "1", envFFmpegBin: ffmpegPath,
			envFFmpegPreArgs: string(preJSON), envFFmpegVideoArgs: string(argsJSON),
			envFFmpegStripFaststart: "1",
		})
		defer restore()
	}

	chunksPerWorker := 2
	minChunkFrames := 120
	if chunkEncoder == render.System {
		minChunkFrames = 150
	}
	if warmup > 0 {
		minChunkFrames = max(warmup*4, 150)
	} else if chunkEncoder == render.FFmpeg && total >= encWorkers*360 {
		chunksPerWorker = 3
	}
	numChunks := min(encWorkers*chunksPerWorker, max(encWorkers, total/minChunkFrames))
	numChunks = min(numChunks, total)
	if numChunks < 1 {
		numChunks = 1
	}

	needsPrefetch := e.NeedsPrefetchPool() && totalJSWorkers > encWorkers

	chunkPaths := make([]string, numChunks)
	var nextChunk atomic.Int64
	var doneFrames atomic.Int64
	var progMu sync.Mutex
	startTime := time.Now()

	var errMu sync.Mutex
	var firstChunkErr error
	setChunkErr := func(err error) {
		if err == nil {
			return
		}
		errMu.Lock()
		if firstChunkErr == nil {
			firstChunkErr = err
			cancel()
		}
		errMu.Unlock()
	}

	var wg sync.WaitGroup
	for workerID := range encWorkers {
		prefetchCount := 0
		if needsPrefetch {
			prefetchCount = max(1, (totalJSWorkers+workerID)/encWorkers)
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
			if err != nil {
				setChunkErr(err)
				return
			}
			var prefetchVMs []*workerVM
			if prefetchCount > 0 {
				prefetchVMs = make([]*workerVM, prefetchCount)
				for k := range prefetchCount {
					pvm, err := e.newBoundVM(defaultWorkerMemoryLimit)
					if err != nil {
						setChunkErr(err)
						return
					}
					prefetchVMs[k] = pvm
				}
			}
			for {
				idx := int(nextChunk.Add(1) - 1)
				if idx >= numChunks || renderCtx.Err() != nil {
					return
				}
				cFrom := from + (total*idx)/numChunks
				cTo := from + (total*(idx+1))/numChunks
				cLen := cTo - cFrom
				if cLen <= 0 {
					continue
				}
				cWarmup := 0
				if cFrom > 0 && warmup > 0 {
					cWarmup = min(warmup, cFrom)
				}
				cPath := filepath.Join(chunkDir, fmt.Sprintf("chunk_%04d%s", idx, ext))
				chunkPaths[idx] = cPath

				var pool *prefetchPool
				if len(prefetchVMs) > 0 {
					pool = startPrefetchPoolWithVMs(renderCtx, cFrom, cTo, prefetchVMs)
				}

				vm.offscreenCanvases = nil
				var audioCtx atomic.Pointer[ui.Context]
				subComp := comp
				subComp.Frames = cWarmup + cLen
				subComp.View = func(f render.Frame) {
					c := ui.Current()
					if cur := audioCtx.Load(); cur == nil {
						if audioCtx.CompareAndSwap(nil, c) {
							return
						}
					} else if cur == c {
						return
					}
					mountRetainedRootShells(func(shells *rootEffectShells) {
						fIdx := f.Index()
						realIdx := (cFrom - cWarmup) + fIdx
						isWarmup := fIdx < cWarmup
						var pf *precompFrame
						if !isWarmup && pool != nil {
							pf = pool.take(realIdx)
							if pf != nil && pf.err != nil {
								e.recordErr(pf.err)
								return
							}
						}
						e.renderChunkFrameWithVM(vm, realIdx, isWarmup, pf, shells)
					})
				}
				prevDone := 0
				chunkOpts := opts.Options
				chunkOpts.From = cWarmup
				chunkOpts.To = cWarmup + cLen
				chunkOpts.Workers = 1
				chunkOpts.ConstantFrameRate = true
				chunkOpts.Encoder = chunkEncoder
				if chunkEncoder == render.FFmpeg {
					chunkOpts.FFmpeg = selfExe
				}
				if opts.Progress != nil {
					chunkOpts.Progress = func(p render.Progress) {
						delta := p.Done - prevDone
						if delta <= 0 {
							return
						}
						prevDone = p.Done
						totalDone := int(doneFrames.Add(int64(delta)))
						progMu.Lock()
						opts.Progress(render.Progress{
							Frame:    from + totalDone - 1,
							Done:     totalDone,
							Frames:   total,
							Elapsed:  time.Since(startTime),
							Renderer: p.Renderer,
						})
						progMu.Unlock()
					}
				}
				err := render.Video(renderCtx, subComp, cPath, chunkOpts)
				if pool != nil {
					pool.close()
				}
				if err != nil {
					setChunkErr(err)
					return
				}
			}
		}()
	}
	wg.Wait()

	ares := <-audioCh
	if firstChunkErr != nil {
		return firstChunkErr
	}
	if ares.err != nil {
		return ares.err
	}
	if jsErr := e.Err(); jsErr != nil {
		return jsErr
	}

	var listBuf strings.Builder
	for _, cp := range chunkPaths {
		if cp == "" {
			continue
		}
		escaped := strings.ReplaceAll(filepath.Base(cp), "'", "'\\''")
		fmt.Fprintf(&listBuf, "file '%s'\n", escaped)
	}
	listPath := filepath.Join(chunkDir, "concat.txt")
	if err := os.WriteFile(listPath, []byte(listBuf.String()), 0o600); err != nil {
		return fmt.Errorf("anonmotion: write concat list: %w", err)
	}

	tmpFile, err := os.CreateTemp(outDir, ".anonmotion-out-*"+ext)
	if err != nil {
		return fmt.Errorf("anonmotion: create temp output: %w", err)
	}
	tmpPath := tmpFile.Name()
	_ = tmpFile.Close()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	args := []string{
		"-hide_banner", "-loglevel", "error", "-nostdin", "-y",
		"-f", "concat", "-safe", "0", "-i", listPath,
	}
	if ares.file != "" {
		audioBitrate, audioCodec := opts.AudioBitrate, "aac"
		if audioBitrate <= 0 {
			audioBitrate = 192000
		}
		if isWebM {
			audioCodec = "libopus"
		}
		args = append(args,
			"-f", "s16le", "-ar", strconv.Itoa(playerSampleRate), "-ac", "2", "-i", ares.file,
			"-map", "0:v:0", "-map", "1:a:0",
			"-c:v", "copy", "-c:a", audioCodec, "-b:a", strconv.Itoa(audioBitrate),
		)
	} else {
		args = append(args, "-c:v", "copy")
	}
	if isMP4 {
		args = append(args, "-movflags", "+faststart")
	}
	args = append(args, tmpPath)

	var stderrBuf bytes.Buffer
	cmd := exec.CommandContext(ctx, ffmpegPath, args...)
	cmd.Stderr = &stderrBuf
	if err := cmd.Run(); err != nil {
		return ffmpegErr("ffmpeg concat", &stderrBuf, err)
	}
	if err := atomicRename(tmpPath, outPath); err != nil {
		return err
	}
	cleanupTmp = false
	return nil
}

// ProbeHWEncoder probes the host machine's FFmpeg installation and GPU drivers
// to select the fastest supported encoder for the given codec and request mode.
func ProbeHWEncoder(ffmpegPath string, codec render.Codec, requested string, bitrate int, alpha bool) (string, []string, error) {
	name, _, args, err := probeHWEncoderFull(ffmpegPath, codec, requested, "", bitrate, alpha, "yuv420p")
	return name, args, err
}

func probeHWEncoderFull(ffmpegPath string, codec render.Codec, requested, preset string, bitrate int, alpha bool, rawInputPixFmt string) (string, []string, []string, error) {
	req := strings.ToLower(strings.TrimSpace(requested))
	if req == "" {
		req = "auto"
	}
	switch codec {
	case render.ProRes:
		return "prores_ks", nil, []string{"-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"}, nil
	case render.ProRes4444:
		pf := "yuv444p10le"
		if alpha {
			pf = "yuva444p10le"
		}
		return "prores_ks", nil, []string{"-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", pf}, nil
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
		return "libvpx-vp9", nil, args, nil
	}

	isHEVC := codec == render.HEVC
	if req == "none" || req == "cpu" || req == "software" || req == "sw" {
		enc, args, err := softwareEncoderArgs(ffmpegPath, isHEVC, preset, bitrate)
		return enc, nil, args, err
	}
	candidates := hwCandidates(isHEVC, req)
	if len(candidates) == 0 {
		return "", nil, nil, fmt.Errorf("anonmotion: unknown -hwenc mode %q (expected auto, nvenc, qsv, vaapi, amf, videotoolbox, or none)", requested)
	}
	for _, enc := range candidates {
		if strings.HasSuffix(enc, "_vaapi") {
			dev := findVAAPIDevice()
			if dev == "" {
				continue
			}
			if vf, ok := probeVAAPIEncoder(ffmpegPath, enc, dev, rawInputPixFmt); ok {
				pre := []string{"-init_hw_device", "vaapi=va:" + dev, "-filter_hw_device", "va"}
				return enc, pre, vaapiEncoderArgs(enc, isHEVC, bitrate, vf), nil
			}
			continue
		}
		if probeEncoderAvailable(ffmpegPath, enc) {
			return enc, nil, hwEncoderArgs(enc, isHEVC, bitrate, rawInputPixFmt), nil
		}
	}
	if req != "auto" {
		return "", nil, nil, fmt.Errorf("anonmotion: requested hardware encoder %q (%s) is not supported by this machine's GPU/FFmpeg", requested, strings.Join(candidates, ", "))
	}
	enc, args, err := softwareEncoderArgs(ffmpegPath, isHEVC, preset, bitrate)
	return enc, nil, args, err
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
		if runtime.GOOS == "linux" {
			return []string{prefix + "nvenc", prefix + "vaapi", prefix + "qsv", prefix + "amf"}
		}
		return []string{prefix + "nvenc", prefix + "qsv", prefix + "amf"}
	case "nvenc", "qsv", "vaapi", "amf":
		return []string{prefix + req}
	case "videotoolbox", "vt":
		return []string{prefix + "videotoolbox"}
	default:
		return nil
	}
}

func softwareEncoderArgs(ffmpegPath string, isHEVC bool, preset string, bitrate int) (string, []string, error) {
	if preset == "" {
		preset = "fast"
	}
	if !isHEVC && !ffmpegEncoderListed(ffmpegPath, "libx264") && ffmpegEncoderListed(ffmpegPath, "libopenh264") {
		bv := bitrate
		if bv <= 0 {
			bv = 16000000
		}
		return "libopenh264", []string{"-c:v", "libopenh264", "-pix_fmt", "yuv420p", "-b:v", strconv.Itoa(bv)}, nil
	}
	enc, crf := "libx264", "18"
	args := []string{"-c:v", "libx264", "-preset", preset, "-pix_fmt", "yuv420p"}
	if isHEVC {
		enc, crf = "libx265", "22"
		args = []string{"-c:v", "libx265", "-preset", preset, "-pix_fmt", "yuv420p", "-tag:v", "hvc1"}
	}
	if bitrate > 0 {
		args = append(args, "-b:v", strconv.Itoa(bitrate))
	} else {
		args = append(args, "-crf", crf)
	}
	return enc, args, nil
}

func findVAAPIDevice() string {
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

func vaapiEncoderArgs(enc string, isHEVC bool, bitrate int, vf string) []string {
	q := "18"
	if isHEVC {
		q = "22"
	}
	args := []string{"-vf", vf, "-c:v", enc}
	if bitrate > 0 {
		args = append(args, "-b:v", strconv.Itoa(bitrate))
	} else {
		args = append(args, "-qp", q)
	}
	if isHEVC {
		args = append(args, "-tag:v", "hvc1")
	}
	return args
}

func ffmpegEncoderListed(ffmpegPath, encName string) bool {
	encList := ffmpegEncodersCache.LoadOrCompute(ffmpegPath, func() string {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		out, _ := exec.CommandContext(ctx, ffmpegPath, "-hide_banner", "-encoders").Output()
		cancel()
		return string(out)
	})
	return strings.Contains(encList, " "+encName+" ")
}

func probeVAAPIEncoder(ffmpegPath, encName, dev, rawInputPixFmt string) (string, bool) {
	key := ffmpegPath + "|" + encName + "|" + dev + "|" + rawInputPixFmt
	vf := vaapiProbeCache.LoadOrCompute(key, func() string {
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
			candidates = []string{"format=nv12,hwupload"}
		}
		for _, vf := range candidates {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			ok := exec.CommandContext(ctx, ffmpegPath,
				"-hide_banner", "-loglevel", "error", "-nostdin",
				"-init_hw_device", "vaapi=va:"+dev, "-filter_hw_device", "va",
				"-f", "rawvideo", "-pix_fmt", pixFmt, "-s", "256x256", "-r", "30",
				"-i", "/dev/zero", "-frames:v", "1",
				"-vf", vf, "-c:v", encName, "-qp", "18", "-f", "null", "-",
			).Run() == nil
			cancel()
			if ok {
				return vf
			}
		}
		return ""
	})
	return vf, vf != ""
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
	return hwProbeCache.LoadOrCompute(ffmpegPath+"|"+encName, func() bool {
		if !ffmpegEncoderListed(ffmpegPath, encName) {
			return false
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return exec.CommandContext(ctx, ffmpegPath,
			"-hide_banner", "-loglevel", "error", "-nostdin",
			"-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.04",
			"-frames:v", "1", "-pix_fmt", "yuv420p",
			"-c:v", encName, "-f", "null", "-",
		).Run() == nil
	})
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
	encName, preArgs, videoArgs, err := probeHWEncoderFull(ffmpegPath, codec, opts.HWEncoder, opts.Preset, opts.Bitrate, alpha, "rgba")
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
	}
	args = append(args, preArgs...)
	args = append(args,
		"-f", "rawvideo", "-pix_fmt", "rgba",
		"-s", fmt.Sprintf("%dx%d", comp.Width, comp.Height),
		"-framerate", fmt.Sprintf("%d/%d", num, den),
		"-i", "pipe:0",
	)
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
