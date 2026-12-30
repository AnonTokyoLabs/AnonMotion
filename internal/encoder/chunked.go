package encoder

import (
	"cmp"
	"context"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

type chunkPlan struct {
	from, to       int
	encWorkers     int
	totalJSWorkers int
	enc            hk.Encoder
	ffmpegPath     string
	preArgs        []string
	videoArgs      []string
	isWebM, isMP4  bool
}

const autoChunkMinFrames = 150

var hardwareEncoderEngines = hk.HardwareEncoderEngines

// tryRenderVideoChunkedSystem runs multiple concurrent haruhikage.System sessions
// with decoupled JS prefetch workers and concatenates chunks via ffmpeg -c:v copy.
func tryRenderVideoChunkedSystem(ctx context.Context, src Source, outPath string, opts Options) (bool, error) {
	if opts.Encoder != hk.System || !src.CanChunk {
		return false, nil
	}
	ext := strings.ToLower(filepath.Ext(outPath))
	isMP4 := ext == ".mp4" || ext == ".m4v"
	if !isMP4 && ext != ".mov" {
		return false, nil
	}
	comp := src.Composition
	from, to := clampRange(opts.From, opts.To, comp.Frames)
	var autoCap func() int
	if opts.Renderer != hk.CPU {
		codec, _, _ := resolveContainerAndCodec(outPath, opts.Codec, comp.Transparent)
		if codec == hk.H264 || codec == hk.HEVC {
			autoCap = hardwareEncoderEngines
		}
	}
	encWorkers := chooseEncWorkers(opts.EncWorkers, to-from, 90, autoChunkMinFrames, autoCap)
	if encWorkers <= 1 {
		return false, nil
	}
	ffmpegPath, err := ResolveFFmpegBin(opts.FFmpeg)
	if err != nil {
		return false, nil
	}
	return true, renderVideoChunked(ctx, src, outPath, opts, chunkPlan{
		from: from, to: to, encWorkers: encWorkers, totalJSWorkers: defaultWorkers(opts.Workers),
		enc: hk.System, ffmpegPath: ffmpegPath, isMP4: isMP4,
	})
}

// chooseEncWorkers returns how many concurrent encoder sessions to run.
// requested == 0 auto-detects via autoCap once totalFrames is long enough to
// amortize chunking (at least 2*autoMinFrames); requested == 1 forces
// single-pass; requested > 1 forces up to requested chunked sessions.
func chooseEncWorkers(requested, totalFrames, minFrames, autoMinFrames int, autoCap func() int) int {
	if requested < 0 || requested == 1 {
		return 1
	}
	if requested == 0 {
		if autoCap == nil || autoMinFrames <= 0 || totalFrames < autoMinFrames*2 {
			return 1
		}
		cap := autoCap()
		if cap <= 1 {
			return 1
		}
		return max(1, min(cap, totalFrames/autoMinFrames))
	}
	return max(1, min(requested, totalFrames/minFrames))
}

func renderVideoChunked(ctx context.Context, src Source, outPath string, opts Options, p chunkPlan) error {
	comp := src.Composition
	total := p.to - p.from
	if src.WarmImages != nil {
		src.WarmImages()
	}
	chunkDir, err := os.MkdirTemp(filepath.Dir(outPath), ".anonmotion-chunks-*")
	if err != nil {
		return fmt.Errorf("anonmotion: create chunk temp dir: %w", err)
	}
	defer os.RemoveAll(chunkDir)

	ext := cmp.Or(filepath.Ext(outPath), ".mp4")
	renderCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	type audioRes struct {
		file string
		err  error
	}
	audioCh := make(chan audioRes, 1)
	go func() {
		if !src.HasAudio {
			audioCh <- audioRes{}
			return
		}
		pcm, err := src.MixAudio(p.from, p.to)
		if err != nil || len(pcm) == 0 {
			audioCh <- audioRes{err: err}
			return
		}
		sf, err := writeTempSoundPCM(chunkDir, pcm)
		audioCh <- audioRes{file: sf, err: err}
	}()

	warmup := 0
	if src.HasStatefulUI {
		warmup = min(int(math.Ceil(max(comp.FPS, 1))), 30)
	}

	numChunks := planChunkCount(total, p.encWorkers, warmup, p.enc)
	needsPrefetch := src.PrefetchCapable && p.totalJSWorkers > p.encWorkers

	chunkPaths := make([]string, numChunks)
	var nextChunk, doneFrames atomic.Int64
	var progMu, errMu sync.Mutex
	var firstErr error
	startTime := time.Now()
	setErr := func(err error) {
		if err == nil {
			return
		}
		errMu.Lock()
		if firstErr == nil {
			firstErr = err
			cancel()
		}
		errMu.Unlock()
	}

	var wg sync.WaitGroup
	for workerID := range p.encWorkers {
		prefetchCount := 0
		if needsPrefetch {
			prefetchCount = max(1, (p.totalJSWorkers+workerID)/p.encWorkers)
		}
		wg.Go(func() {
			prepareChunk, err := src.NewChunkWorker(prefetchCount)
			if err != nil {
				setErr(err)
				return
			}
			for {
				idx := int(nextChunk.Add(1) - 1)
				if idx >= numChunks || renderCtx.Err() != nil {
					return
				}
				cFrom := p.from + (total*idx)/numChunks
				cTo := p.from + (total*(idx+1))/numChunks
				cWarmup := min(warmup, cFrom)
				cPath := filepath.Join(chunkDir, fmt.Sprintf("chunk_%04d%s", idx, ext))
				chunkPaths[idx] = cPath

				subComp, cleanup := prepareChunk(renderCtx, cFrom, cTo, cWarmup)
				chunkOpts := opts.Options
				chunkOpts.From, chunkOpts.To = cWarmup, cWarmup+(cTo-cFrom)
				chunkOpts.Workers, chunkOpts.ConstantFrameRate, chunkOpts.Encoder = 1, true, p.enc
				if p.enc == hk.FFmpeg {
					chunkOpts.FFmpeg = p.ffmpegPath
					chunkOpts.FFmpegPreArgs = p.preArgs
					chunkOpts.FFmpegVideoArgs = p.videoArgs
					chunkOpts.NoFaststart = true
				}
				if opts.Progress != nil {
					prevDone := 0
					chunkOpts.Progress = func(pr hk.Progress) {
						if delta := pr.Done - prevDone; delta > 0 {
							prevDone = pr.Done
							totalDone := int(doneFrames.Add(int64(delta)))
							progMu.Lock()
							opts.Progress(hk.Progress{
								Frame: p.from + totalDone - 1, Done: totalDone, Frames: total,
								Elapsed: time.Since(startTime), Renderer: pr.Renderer,
							})
							progMu.Unlock()
						}
					}
				}
				err := hk.Video(renderCtx, subComp, cPath, chunkOpts)
				if cleanup != nil {
					cleanup()
				}
				if err != nil {
					setErr(err)
					return
				}
			}
		})
	}
	wg.Wait()

	ares := <-audioCh
	if err := cmp.Or(firstErr, ares.err, src.Err()); err != nil {
		return err
	}
	return concatChunks(ctx, p, chunkDir, chunkPaths, ares.file, src.SampleRate, opts.AudioBitrate, outPath)
}

func planChunkCount(total, encWorkers, warmup int, enc hk.Encoder) int {
	chunksPerWorker, minChunkFrames := 2, 120
	if enc == hk.System {
		minChunkFrames = 150
	}
	if warmup > 0 {
		minChunkFrames = max(warmup*4, 150)
	} else if enc == hk.FFmpeg && total >= encWorkers*360 {
		chunksPerWorker = 3
	}
	return max(1, min(encWorkers*chunksPerWorker, max(encWorkers, total/minChunkFrames), total))
}

func concatChunks(ctx context.Context, p chunkPlan, chunkDir string, chunkPaths []string, audioFile string, sampleRate, audioBitrate int, outPath string) error {
	var listBuf strings.Builder
	for _, cp := range chunkPaths {
		if cp != "" {
			fmt.Fprintf(&listBuf, "file '%s'\n", strings.ReplaceAll(filepath.Base(cp), "'", "'\\''"))
		}
	}
	listPath := filepath.Join(chunkDir, "concat.txt")
	if err := os.WriteFile(listPath, []byte(listBuf.String()), 0o600); err != nil {
		return fmt.Errorf("anonmotion: write concat list: %w", err)
	}

	tmpPath, cleanup, commit, err := createTempOut(outPath)
	if err != nil {
		return err
	}
	defer cleanup()

	args := []string{
		"-hide_banner", "-loglevel", "error", "-nostdin", "-y",
		"-f", "concat", "-safe", "0", "-i", listPath,
	}
	if audioFile != "" {
		args = append(args, audioMuxArgs(audioFile, sampleRate, audioBitrate, p.isWebM, true)...)
	} else {
		args = append(args, "-c:v", "copy")
	}
	if p.isMP4 {
		args = append(args, "-movflags", "+faststart")
	}
	if err := runFFmpeg(ctx, p.ffmpegPath, "ffmpeg concat", append(args, tmpPath), nil); err != nil {
		return err
	}
	return commit()
}
