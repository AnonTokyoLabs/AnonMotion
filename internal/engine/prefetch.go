package engine

import (
	"context"
	"fmt"
	"math"
	"runtime"
	"sync"
	"sync/atomic"

	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

func motionBlurParams(mb hk.MotionBlur) (samples int, shutter float64) {
	if mb.Samples <= 1 {
		return 1, 0
	}
	angle := mb.Shutter
	if angle == 0 {
		angle = 180
	}
	return mb.Samples, angle / 360
}

type precompScene3D struct {
	frame      hk.Frame3D
	rtBindings []rtTextureBinding
	vcBindings []vcTextureBinding
	maxRTSlot  int
}

// precompFrame holds pure-JS heavy visual outputs (recorded Canvas draw lists,
// PixelCanvas bitmaps, and decoded 3D Frame3D scenes) pre-evaluated on
// background worker goroutines so the GPU/encoder thread never blocks on JS.
type precompFrame struct {
	canvases      [][]amcanvas.DrawCmd
	canvasCursor  int
	bitmaps       []*hk.Bitmap
	bitmapCursor  int
	scenes3D      []*precompScene3D
	scene3DCursor int
	err           error
}

func (pf *precompFrame) nextScene3D() (*precompScene3D, bool) {
	if pf == nil || pf.scene3DCursor >= len(pf.scenes3D) {
		return nil, false
	}
	s := pf.scenes3D[pf.scene3DCursor]
	pf.scene3DCursor++
	return s, true
}

func (pf *precompFrame) nextCanvas() ([]amcanvas.DrawCmd, bool) {
	if pf == nil || pf.canvasCursor >= len(pf.canvases) {
		return nil, false
	}
	cmds := pf.canvases[pf.canvasCursor]
	pf.canvasCursor++
	return cmds, true
}

func (pf *precompFrame) nextBitmap() (*hk.Bitmap, bool) {
	if pf == nil || pf.bitmapCursor >= len(pf.bitmaps) {
		return nil, false
	}
	bmp := pf.bitmaps[pf.bitmapCursor]
	pf.bitmapCursor++
	return bmp, true
}

// videoPassState coordinates premixed soundtrack audio and multi-core bounded
// lookahead JS precomputation feeding the GPU render thread inside RenderVideo.
type videoPassState struct {
	parentCtx      context.Context
	from, to       int
	poolWorkers    int
	hasAudioPass   bool
	enablePrefetch bool
	hasPremixed    bool
	premixedAudio  *hk.Sound

	poolOnce sync.Once
	poolMu   sync.Mutex
	pool     *prefetchPool
}

func (ps *videoPassState) ensurePool(e *Engine) *prefetchPool {
	if ps == nil || !ps.enablePrefetch || ps.from >= ps.to || !e.NeedsPrefetchPool() {
		return nil
	}
	ps.poolOnce.Do(func() {
		p := startPrefetchPool(ps.parentCtx, e, ps.from, ps.to, ps.poolWorkers)
		ps.poolMu.Lock()
		ps.pool = p
		ps.poolMu.Unlock()
	})
	ps.poolMu.Lock()
	p := ps.pool
	ps.poolMu.Unlock()
	return p
}

func (ps *videoPassState) takePrecomp(e *Engine, frameIdx int, sub float64) *precompFrame {
	if ps == nil || !ps.enablePrefetch || frameIdx < ps.from || frameIdx >= ps.to || !e.NeedsPrefetchPool() {
		return nil
	}
	p := ps.ensurePool(e)
	if p == nil {
		return nil
	}
	return p.take(frameIdx, sub)
}

func (ps *videoPassState) close() {
	if ps == nil {
		return
	}
	ps.poolMu.Lock()
	p := ps.pool
	ps.pool = nil
	ps.poolMu.Unlock()
	if p != nil {
		p.close()
	}
}

// prefetchPool evaluates frames [from, to) across isolated moejs.Runtime
// goroutines with a bounded lookahead window so memory stays small even for
// long videos while saturating CPU cores for JS-heavy scenes.
//
// In auto mode (workers <= 0), it starts with 1 worker immediately to avoid a
// multi-VM cold-start thundering herd on GPU-bound 3D scenes, then scales up
// on demand up to maxWorkers whenever the GPU consumer actually blocks waiting
// for JS precomputation.
type prefetchPool struct {
	from, to int
	samples  int
	shutter  float64
	eng      *Engine
	ctx      context.Context
	cancel   context.CancelFunc
	slots    []chan *precompFrame
	jobs     chan int
	sem      chan struct{}
	wg       sync.WaitGroup

	adaptive      bool
	maxWorkers    int
	activeWorkers atomic.Int32
	spawnMu       sync.Mutex
	closed        bool
}

func (p *prefetchPool) jobFrame(jobIdx int) (frameIdx int, sub float64) {
	if p.samples <= 1 {
		return p.from + jobIdx, 0
	}
	frameIdx = p.from + jobIdx/p.samples
	step := jobIdx % p.samples
	k := p.samples - 1 - step
	return frameIdx, -p.shutter * float64(k) / float64(p.samples)
}

func (p *prefetchPool) spawnWorkerLocked() {
	if p.closed || p.eng == nil || int(p.activeWorkers.Load()) >= p.maxWorkers {
		return
	}
	p.activeWorkers.Add(1)
	p.wg.Add(1)
	go func() {
		defer p.wg.Done()
		vm, err := p.eng.newBoundVM(defaultWorkerMemoryLimit)
		for jobIdx := range p.jobs {
			if p.ctx.Err() != nil {
				continue
			}
			if err != nil {
				p.slots[jobIdx] <- &precompFrame{err: err}
			} else {
				frameIdx, sub := p.jobFrame(jobIdx)
				p.slots[jobIdx] <- vm.precomputeFrameAt(frameIdx, sub)
			}
		}
	}()
}

func (p *prefetchPool) trySpawnWorker() {
	p.spawnMu.Lock()
	p.spawnWorkerLocked()
	p.spawnMu.Unlock()
}

func startPrefetchPool(parent context.Context, e *Engine, from, to, workers int) *prefetchPool {
	frames := to - from
	if frames <= 0 {
		return nil
	}
	samples, shutter := motionBlurParams(e.spec.MotionBlur)
	total := frames * samples
	adaptive := workers <= 0
	var initialWorkers, maxWorkers int
	if adaptive {
		maxWorkers = max(1, min(min(runtime.GOMAXPROCS(0), 8), total))
		initialWorkers = 1
		adaptive = maxWorkers > 1
	} else {
		maxWorkers = max(1, min(workers, total))
		initialWorkers = maxWorkers
	}
	window := min(max(maxWorkers*2, 4), total)

	ctx, cancel := context.WithCancel(parent)
	p := &prefetchPool{
		from: from, to: to, samples: samples, shutter: shutter, eng: e, ctx: ctx, cancel: cancel,
		slots:      make([]chan *precompFrame, total),
		jobs:       make(chan int, window),
		sem:        make(chan struct{}, window),
		adaptive:   adaptive,
		maxWorkers: maxWorkers,
	}
	for i := range total {
		p.slots[i] = make(chan *precompFrame, 1)
	}

	p.spawnMu.Lock()
	for range initialWorkers {
		p.spawnWorkerLocked()
	}
	p.spawnMu.Unlock()

	p.wg.Add(1)
	go func() {
		defer p.wg.Done()
		defer close(p.jobs)
		for i := range total {
			select {
			case p.sem <- struct{}{}:
			case <-ctx.Done():
				return
			}
			select {
			case p.jobs <- i:
			case <-ctx.Done():
				return
			}
		}
	}()
	return p
}

// startPrefetchPoolWithVMs evaluates frames [from, to) using caller-owned
// pre-bound workerVMs so chunked encoders can reuse VMs across chunks without
// paying repeated JS runtime initialization cost.
func startPrefetchPoolWithVMs(parent context.Context, from, to int, vms []*workerVM) *prefetchPool {
	total := to - from
	if total <= 0 || len(vms) == 0 {
		return nil
	}
	workers := min(len(vms), total)
	window := min(max(workers*2, 4), total)

	ctx, cancel := context.WithCancel(parent)
	p := &prefetchPool{
		from: from, to: to, samples: 1, cancel: cancel,
		slots: make([]chan *precompFrame, total),
		sem:   make(chan struct{}, window),
	}
	for i := range total {
		p.slots[i] = make(chan *precompFrame, 1)
	}

	jobs := make(chan int, window)
	for i := range workers {
		vm := vms[i]
		p.wg.Add(1)
		go func() {
			defer p.wg.Done()
			for frameIdx := range jobs {
				if ctx.Err() != nil {
					continue
				}
				p.slots[frameIdx-from] <- vm.precomputeFrame(frameIdx)
			}
		}()
	}

	p.wg.Add(1)
	go func() {
		defer p.wg.Done()
		defer close(jobs)
		for i := from; i < to; i++ {
			select {
			case p.sem <- struct{}{}:
			case <-ctx.Done():
				return
			}
			select {
			case jobs <- i:
			case <-ctx.Done():
				return
			}
		}
	}()
	return p
}

func (p *prefetchPool) take(frameIdx int, sub float64) *precompFrame {
	relFrame := frameIdx - p.from
	if relFrame < 0 {
		return nil
	}
	sampleStep := 0
	if p.samples > 1 && p.shutter > 0 {
		k := int(math.Round(-sub * float64(p.samples) / p.shutter))
		if k < 0 || k >= p.samples {
			return nil
		}
		sampleStep = p.samples - 1 - k
	}
	idx := relFrame*max(p.samples, 1) + sampleStep
	if idx < 0 || idx >= len(p.slots) || p.slots[idx] == nil {
		return nil
	}
	ch := p.slots[idx]
	var pf *precompFrame
	select {
	case pf = <-ch:
	default:
		// Consumer blocked waiting for JS: after the first job's one-time scene
		// init finishes, ramp up another worker if remaining jobs justify it.
		if p.adaptive && idx > 0 {
			active := int(p.activeWorkers.Load())
			if active < p.maxWorkers && (len(p.slots)-idx) > active*2 {
				p.trySpawnWorker()
			}
		}
		pf = <-ch
	}
	p.slots[idx] = nil
	select {
	case <-p.sem:
	default:
	}
	return pf
}

func (p *prefetchPool) close() {
	p.spawnMu.Lock()
	p.closed = true
	p.spawnMu.Unlock()
	p.cancel()
	p.wg.Wait()
}

func (vm *workerVM) precomputeFrame(frameIdx int) *precompFrame {
	return vm.precomputeFrameAt(frameIdx, 0)
}

// precomputeFrameAt evaluates the JS tree for frameIdx at sub-frame offset sub
// without painting, recording Canvas draw command lists, PixelCanvas bitmaps,
// and 3D scenes in exact depth-first mount order.
func (vm *workerVM) precomputeFrameAt(frameIdx int, sub float64) *precompFrame {
	pf := &precompFrame{}
	f := hk.FrameAtExact(frameIdx, sub, vm.eng.spec.Frames, vm.eng.spec.FPS)
	vm.rootFrameIdx = frameIdx
	vm.audioOnly = false
	vm.precomp = nil
	vm.precompOut = pf
	vm.frameShaderGen++
	vm.frameShaderDescs = vm.frameShaderDescs[:0]
	vm.frameMat3Ds = vm.frameMat3Ds[:0]
	vm.frameStack.Reset()
	vm.frameStack.Push(f)
	defer func() {
		vm.precompOut = nil
		vm.frameStack.Reset()
	}()

	rootVal, err := vm.rt.CallFunction(vm.renderFn, vm.defVal, vm.propsVal, vm.assetsVal)
	if err != nil {
		pf.err = fmt.Errorf("frame %d: %w", frameIdx, err)
		return pf
	}
	if err := vm.mountValue(nil, rootVal); err != nil {
		pf.err = fmt.Errorf("frame %d: %w", frameIdx, err)
	}
	return pf
}
