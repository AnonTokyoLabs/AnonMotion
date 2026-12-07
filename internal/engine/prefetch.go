package engine

import (
	"context"
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"

	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/egoist/mygo/plugins/render"
	"github.com/egoist/mygo/ui"
)

// precompFrame holds pure-JS heavy visual outputs (recorded Canvas draw lists
// and PixelCanvas bitmaps) pre-evaluated on a background worker goroutine so
// the single GPU/encoder thread never blocks on JS computation.
type precompFrame struct {
	canvases     [][]amcanvas.DrawCmd
	canvasCursor int
	bitmaps      []*ui.Bitmap
	bitmapCursor int
	err          error
}

func (pf *precompFrame) nextCanvas() ([]amcanvas.DrawCmd, bool) {
	if pf == nil || pf.canvasCursor >= len(pf.canvases) {
		return nil, false
	}
	cmds := pf.canvases[pf.canvasCursor]
	pf.canvasCursor++
	return cmds, true
}

func (pf *precompFrame) nextBitmap() (*ui.Bitmap, bool) {
	if pf == nil || pf.bitmapCursor >= len(pf.bitmaps) {
		return nil, false
	}
	bmp := pf.bitmaps[pf.bitmapCursor]
	pf.bitmapCursor++
	return bmp, true
}

// videoPassState coordinates Pass 1 (soundtrack audio-only skip) and Pass 2
// (multi-core bounded lookahead JS precomputation feeding 1 GPU thread) inside
// Engine.RenderVideo.
type videoPassState struct {
	parentCtx     context.Context
	from, to      int
	poolWorkers   int
	hasAudioPass  bool
	hasPremixed   bool
	premixedAudio *render.Sound

	audioCtx atomic.Pointer[ui.Context]
	poolOnce sync.Once
	poolMu   sync.Mutex
	pool     *prefetchPool
}

func (ps *videoPassState) isAudioPass(c *ui.Context) bool {
	if ps == nil || !ps.hasAudioPass {
		return false
	}
	if cur := ps.audioCtx.Load(); cur != nil {
		return cur == c
	}
	if ps.audioCtx.CompareAndSwap(nil, c) {
		return true
	}
	return ps.audioCtx.Load() == c
}

func (ps *videoPassState) takePrecomp(e *Engine, frameIdx int) *precompFrame {
	if ps == nil || frameIdx < ps.from || frameIdx >= ps.to || !e.NeedsPrefetchPool() {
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
	if p == nil {
		return nil
	}
	return p.take(frameIdx)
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

// prefetchPool evaluates frames [from, to) across N isolated moejs.Runtime
// goroutines with a bounded lookahead window so memory stays small even for
// long videos while saturating CPU cores for JS-heavy scenes.
type prefetchPool struct {
	from, to int
	cancel   context.CancelFunc
	slots    []chan *precompFrame
	sem      chan struct{}
	wg       sync.WaitGroup
}

func startPrefetchPool(parent context.Context, e *Engine, from, to, workers int) *prefetchPool {
	total := to - from
	if total <= 0 {
		return nil
	}
	if workers <= 0 {
		workers = min(runtime.GOMAXPROCS(0), 6)
	}
	workers = max(1, min(workers, total))
	window := min(max(workers*2, 4), total)

	ctx, cancel := context.WithCancel(parent)
	p := &prefetchPool{
		from: from, to: to, cancel: cancel,
		slots: make([]chan *precompFrame, total),
		sem:   make(chan struct{}, window),
	}
	for i := range total {
		p.slots[i] = make(chan *precompFrame, 1)
	}

	jobs := make(chan int, window)
	for range workers {
		p.wg.Add(1)
		go func() {
			defer p.wg.Done()
			vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
			for frameIdx := range jobs {
				if ctx.Err() != nil {
					continue
				}
				if err != nil {
					p.slots[frameIdx-from] <- &precompFrame{err: err}
				} else {
					p.slots[frameIdx-from] <- vm.precomputeFrame(frameIdx)
				}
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
		from: from, to: to, cancel: cancel,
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

func (p *prefetchPool) take(frameIdx int) *precompFrame {
	idx := frameIdx - p.from
	if idx < 0 || idx >= len(p.slots) || p.slots[idx] == nil {
		return nil
	}
	pf := <-p.slots[idx]
	p.slots[idx] = nil
	select {
	case <-p.sem:
	default:
	}
	return pf
}

func (p *prefetchPool) close() {
	p.cancel()
	p.wg.Wait()
}

// precomputeFrame evaluates the JS tree for frameIdx without touching *ui.Context,
// recording Canvas draw command lists and PixelCanvas bitmaps in exact depth-first
// mount order by reusing mountValue with vm.precompOut set.
func (vm *workerVM) precomputeFrame(frameIdx int) *precompFrame {
	pf := &precompFrame{}
	f := render.Frame{Index: frameIdx, Count: vm.eng.spec.Frames, FPS: vm.eng.spec.FPS}
	vm.ctx = nil
	vm.audioOnly = false
	vm.precomp = nil
	vm.precompOut = pf
	vm.frameStack = append(vm.frameStack[:0], f)
	defer func() {
		vm.precompOut = nil
		vm.frameStack = vm.frameStack[:0]
	}()

	rootVal, err := vm.rt.CallFunction(vm.renderFn, vm.defVal, vm.propsVal, vm.assetsVal)
	if err != nil {
		pf.err = fmt.Errorf("frame %d: %w", frameIdx, err)
		return pf
	}
	if err := vm.mountValue(rootVal); err != nil {
		pf.err = fmt.Errorf("frame %d: %w", frameIdx, err)
	}
	return pf
}
