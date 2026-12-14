package engine

import (
	"context"
	"fmt"
	"image"

	amencoder "github.com/AnonTokyoLabs/AnonMotion/internal/encoder"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

// VideoEncodeOptions is an alias for encoder.Options.
type VideoEncodeOptions = amencoder.Options

func (e *Engine) RenderVideo(ctx context.Context, path string, opts hk.Options) error {
	return e.RenderVideoWithOptions(ctx, path, VideoEncodeOptions{Options: opts, HWEncoder: "auto"})
}

// RenderVideoWithOptions renders the composition to a video/animated-image/audio file.
func (e *Engine) RenderVideoWithOptions(ctx context.Context, path string, opts VideoEncodeOptions) error {
	comp := e.Composition()
	singlePass := opts.Renderer != hk.CPU || e.spec.MotionBlur.Samples <= 1
	return amencoder.Render(ctx, amencoder.Source{
		Composition:     comp,
		SampleRate:      playerSampleRate,
		CanChunk:        e.spec.MotionBlur.Samples <= 1 && e.assets.VideoCount() == 0,
		SinglePassOnly:  singlePass,
		HasStatefulUI:   e.HasStatefulUI(),
		HasAudio:        e.HasAudio(),
		PrefetchCapable: e.NeedsPrefetchPool(),
		WarmImages:      e.assets.WarmImages,
		WarmVideos:      e.assets.WarmVideos,
		MixAudio:        e.MixSoundtrackPCM,
		WithPass: func(pctx context.Context, from, to, workers int, hasAudioPass bool, fn func() error) error {
			return e.withVideoPassMode(pctx, from, to, workers, hasAudioPass, singlePass, fn)
		},
		NewChunkWorker: func(prefetchCount int) (amencoder.ChunkFunc, error) { return e.newChunkWorker(comp, prefetchCount) },
		Err:            e.Err,
	}, path, opts)
}

// RenderStills renders one or more specific frame indices in a single engine
// and GPU/CPU session, invoking fn(frameIndex, img) for each frame in the
// requested order. For stateless compositions (the default), it jumps directly
// to the requested frames without building intermediate frames.
func (e *Engine) RenderStills(
	ctx context.Context,
	frames []int,
	opts hk.Options,
	fn func(frame int, img *image.RGBA) error,
) error {
	if len(frames) == 0 {
		return nil
	}
	for _, idx := range frames {
		if idx < 0 || idx >= e.spec.Frames {
			return fmt.Errorf("anonmotion: frame %d out of range [0, %d)", idx, e.spec.Frames)
		}
	}
	e.assets.WarmImages()

	vcomp := e.Composition()
	vcomp.Frames = len(frames)
	vcomp.Audio = nil
	vcomp.AudioTrack = nil
	vcomp.Draw = func(p *hk.Painter, f hk.Frame) {
		slot := f.Index()
		if slot < 0 || slot >= len(frames) {
			return
		}
		realIdx := frames[slot]
		mapped := f.Shift(slot-realIdx, e.spec.Frames)
		e.renderFrame(p, mapped, true)
	}
	ro := opts
	ro.From = 0
	ro.To = len(frames)
	if ro.Progress != nil {
		origProg := ro.Progress
		ro.Progress = func(p hk.Progress) {
			if p.Frame >= 0 && p.Frame < len(frames) {
				p.Frame = frames[p.Frame]
			}
			origProg(p)
		}
	}
	if e.HasStatefulUI() {
		ro.Workers = 1
	} else if ro.Workers <= 0 && ro.Renderer != hk.CPU {
		// Reuse a single GPU device + VM across all stills instead of paying
		// multi-device initialization cost for a small batch of frames.
		ro.Workers = 1
	}
	err := hk.Frames(ctx, vcomp, ro, func(slot int, img *image.RGBA) error {
		if jsErr := e.Err(); jsErr != nil {
			return fmt.Errorf("JS error during still render: %w", jsErr)
		}
		return fn(frames[slot], img)
	})
	if err != nil {
		return err
	}
	if jsErr := e.Err(); jsErr != nil {
		return fmt.Errorf("JS error during still render: %w", jsErr)
	}
	return nil
}

func (e *Engine) newChunkWorker(base hk.Composition, prefetchCount int) (amencoder.ChunkFunc, error) {
	vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
	if err != nil {
		return nil, err
	}
	var prefetchVMs []*workerVM
	if prefetchCount > 0 {
		prefetchVMs = make([]*workerVM, prefetchCount)
		for k := range prefetchCount {
			pvm, err := e.newBoundVM(defaultWorkerMemoryLimit)
			if err != nil {
				return nil, err
			}
			prefetchVMs[k] = pvm
		}
	}
	return func(ctx context.Context, cFrom, cTo, cWarmup int) (hk.Composition, func()) {
		var pool *prefetchPool
		if len(prefetchVMs) > 0 {
			pool = startPrefetchPoolWithVMs(ctx, cFrom, cTo, prefetchVMs)
		}
		vm.offscreenCanvases = nil
		vm.canvases3D = nil
		vm.vcBitmapCache = nil
		vm.resetAnimState()
		subComp := base
		subComp.Frames = cWarmup + (cTo - cFrom)
		subComp.Audio = nil
		subComp.AudioTrack = nil
		subComp.Draw = func(p *hk.Painter, f hk.Frame) {
			fIdx := f.Index()
			realIdx := (cFrom - cWarmup) + fIdx
			isWarmup := fIdx < cWarmup
			var pf *precompFrame
			if !isWarmup && pool != nil {
				pf = pool.take(realIdx, 0)
				if pf != nil && pf.err != nil {
					e.recordErr(pf.err)
					return
				}
			}
			e.renderChunkFrameWithVM(p, vm, realIdx, isWarmup, pf)
		}
		return subComp, func() {
			if pool != nil {
				pool.close()
			}
		}
	}, nil
}
