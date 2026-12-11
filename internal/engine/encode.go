package engine

import (
	"context"
	"fmt"
	"image"
	"sync/atomic"

	amencoder "github.com/AnonTokyoLabs/AnonMotion/internal/encoder"
	"github.com/egoist/mygo/plugins/render"
	"github.com/egoist/mygo/ui"
)

// VideoEncodeOptions is an alias for encoder.Options.
type VideoEncodeOptions = amencoder.Options

func (e *Engine) RenderVideo(ctx context.Context, path string, opts render.Options) error {
	return e.RenderVideoWithOptions(ctx, path, VideoEncodeOptions{Options: opts, HWEncoder: "auto"})
}

// RenderVideoWithOptions renders the composition to a video/animated-image/audio file.
func (e *Engine) RenderVideoWithOptions(ctx context.Context, path string, opts VideoEncodeOptions) error {
	comp := e.Composition()
	return amencoder.Render(ctx, amencoder.Source{
		Composition:     comp,
		SampleRate:      playerSampleRate,
		CanChunk:        e.spec.MotionBlur.Samples <= 1 && e.assets.VideoCount() == 0,
		SinglePassOnly:  e.spec.MotionBlur.Samples <= 1,
		HasStatefulUI:   e.HasStatefulUI(),
		HasAudio:        e.HasAudio(),
		PrefetchCapable: e.NeedsPrefetchPool(),
		WarmImages:      e.assets.WarmImages,
		WarmVideos:      e.assets.WarmVideos,
		MixAudio:        e.MixSoundtrackPCM,
		WithPass:        e.withVideoPass,
		NewChunkWorker:  func(prefetchCount int) (amencoder.ChunkFunc, error) { return e.newChunkWorker(comp, prefetchCount) },
		Err:             e.Err,
	}, path, opts)
}

// RenderStills renders one or more specific frame indices in a single engine
// and GPU/CPU session, invoking fn(frameIndex, img) for each frame in the
// requested order. For stateless compositions (the default), it jumps directly
// to the requested frames without building intermediate frames.
func (e *Engine) RenderStills(
	ctx context.Context,
	frames []int,
	opts render.Options,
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
	if e.HasStatefulUI() {
		comp := e.Composition()
		ro := opts
		ro.Workers = 1
		for _, idx := range frames {
			if err := ctx.Err(); err != nil {
				return err
			}
			img, err := render.Still(comp, idx, ro)
			if err != nil {
				return err
			}
			if jsErr := e.Err(); jsErr != nil {
				return fmt.Errorf("JS error during still render: %w", jsErr)
			}
			if err := fn(idx, img); err != nil {
				return err
			}
		}
		return nil
	}

	vcomp := e.Composition()
	vcomp.Frames = len(frames)
	vcomp.View = func(f render.Frame) {
		mountRetainedRootShells(func(shells *rootEffectShells) {
			_ = f.Exact()
			slot := f.Index()
			if slot < 0 || slot >= len(frames) {
				return
			}
			realIdx := frames[slot]
			mapped := f.Shift(slot-realIdx, e.spec.Frames)
			e.renderFrameWithShells(mapped, shells, true)
		})
	}
	ro := opts
	ro.From = 0
	ro.To = len(frames)
	if ro.Progress != nil {
		origProg := ro.Progress
		ro.Progress = func(p render.Progress) {
			if p.Frame >= 0 && p.Frame < len(frames) {
				p.Frame = frames[p.Frame]
			}
			origProg(p)
		}
	}
	if ro.Workers <= 0 && ro.Renderer != render.CPU {
		// Reuse a single GPU device + VM across all stills instead of paying
		// multi-device initialization cost for a small batch of frames.
		ro.Workers = 1
	}
	err := render.Frames(ctx, vcomp, ro, func(slot int, img *image.RGBA) error {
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

func (e *Engine) newChunkWorker(base render.Composition, prefetchCount int) (amencoder.ChunkFunc, error) {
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
	return func(ctx context.Context, cFrom, cTo, cWarmup int) (render.Composition, func()) {
		var pool *prefetchPool
		if len(prefetchVMs) > 0 {
			pool = startPrefetchPoolWithVMs(ctx, cFrom, cTo, prefetchVMs)
		}
		vm.offscreenCanvases = nil
		var audioCtx atomic.Pointer[ui.Context]
		subComp := base
		subComp.Frames = cWarmup + (cTo - cFrom)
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
		return subComp, func() {
			if pool != nil {
				pool.close()
			}
		}
	}, nil
}
