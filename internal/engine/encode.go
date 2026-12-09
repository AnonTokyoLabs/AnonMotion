package engine

import (
	"context"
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
