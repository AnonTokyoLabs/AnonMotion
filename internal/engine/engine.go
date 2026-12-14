package engine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"sync"
	"sync/atomic"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

// Spec describes the parsed composition metadata from a <Composition /> entry.
type Spec struct {
	ID          string
	Width       int
	Height      int
	FPS         float64
	Frames      int
	Scale       float32
	Dark        bool
	Background  hk.Color
	Transparent bool
	MotionBlur  hk.MotionBlur
	Locale      string
}

// Engine owns a compiled composition bundle, its shared read-only assets, and a
// per-session (per haruhikage paintRuntime key) map of isolated moejs Runtimes.
type Engine struct {
	bundle        *LoadedBundle
	compositionID string
	spec          Spec
	assets        *AssetRegistry
	defaultProps  map[string]any
	propsMu       sync.RWMutex
	propsJSON     []byte
	propsGen      atomic.Uint64
	assetsJSON    []byte

	vms        adt.SyncMap[uintptr, *workerVM]
	audioMu    sync.Mutex
	audioVM    *workerVM
	activePass atomic.Pointer[videoPassState]

	captureTexts atomic.Bool
	lastTexts    atomic.Pointer[[]string]

	errMu    sync.Mutex
	firstErr error
}

// Options configures Engine creation.
type Options struct {
	CompositionID string
	Props         map[string]any
	MemoryLimit   int64
}

const defaultWorkerMemoryLimit = 64 << 20 // 64 MiB per worker VM

// LoadFile compiles a .tsx/.ts/.js composition file and initializes an Engine.
func LoadFile(path string, opts Options) (*Engine, error) {
	bundle, err := LoadModuleFileForComposition(path, opts.CompositionID)
	if err != nil {
		return nil, err
	}
	return newEngine(bundle, opts)
}

// LoadSource compiles an in-memory TSX/TS composition and initializes an Engine.
func LoadSource(name, source string, opts Options) (*Engine, error) {
	bundle, err := LoadModuleSource(name, source)
	if err != nil {
		return nil, err
	}
	return newEngine(bundle, opts)
}

// ListCompositions inspects an entry file (export default returning <Composition /> tree
// or exported component) and returns all composition specs.
func ListCompositions(path string) ([]Spec, error) {
	bundle, err := LoadModuleFile(path)
	if err != nil {
		return nil, err
	}
	e := &Engine{bundle: bundle, assets: newAssetRegistry(bundle.RootDir)}
	bootVM, err := e.createVM(defaultWorkerMemoryLimit)
	if err != nil {
		return nil, err
	}
	comps, err := bootVM.discoverCompositions()
	if err != nil {
		return nil, err
	}
	specs := make([]Spec, 0, len(comps))
	for _, cv := range comps {
		sp, _, _, _, err := parseCompositionSpec(bootVM.rt, cv)
		if err != nil {
			return nil, err
		}
		specs = append(specs, sp)
	}
	return specs, nil
}

func mergeAndMarshalProps(base, override map[string]any) ([]byte, map[string]any, error) {
	merged := make(map[string]any, len(base)+len(override))
	maps.Copy(merged, base)
	maps.Copy(merged, override)
	raw, err := json.Marshal(merged)
	if err != nil {
		return nil, nil, fmt.Errorf("anonmotion: marshal props: %w", err)
	}
	return raw, merged, nil
}

func newEngine(bundle *LoadedBundle, opts Options) (*Engine, error) {
	e := &Engine{bundle: bundle, compositionID: opts.CompositionID, assets: newAssetRegistry(bundle.RootDir)}
	bootVM, err := e.createVM(opts.MemoryLimit)
	if err != nil {
		return nil, err
	}
	defVal, err := bootVM.selectComposition(e.compositionID)
	if err != nil {
		return nil, err
	}
	if !defVal.IsObject() {
		return nil, errors.New("anonmotion: selected composition must be a <Composition /> element")
	}

	spec, defaultProps, setupFn, calcMetaFn, err := parseCompositionSpec(bootVM.rt, defVal)
	if err != nil {
		return nil, err
	}
	// Resolve component / lazyComponent up front so lazy modules are validated
	// and update bundle metadata (Files, HasAudio, HasPrecompWork, HasStatefulUI).
	if _, err := bootVM.resolveComponent(defVal); err != nil {
		return nil, err
	}
	e.spec, e.defaultProps = spec, defaultProps

	propsBytes, mergedProps, err := mergeAndMarshalProps(defaultProps, opts.Props)
	if err != nil {
		return nil, err
	}
	e.propsJSON = propsBytes
	e.propsGen.Store(1)

	assetsAPI := e.setupAssetsAPI(bootVM)

	if !calcMetaFn.IsNullish() && engine.IsCallable(calcMetaFn) {
		propsVal, err := bootVM.rt.ParseJSON(e.propsJSON)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: parse props for calculateMetadata: %w", err)
		}
		defPropsBytes, _ := json.Marshal(defaultProps)
		if len(defPropsBytes) == 0 || string(defPropsBytes) == "null" {
			defPropsBytes = []byte("{}")
		}
		defPropsVal, err := bootVM.rt.ParseJSON(defPropsBytes)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: parse defaultProps for calculateMetadata: %w", err)
		}
		argObj := newJSObj(bootVM.rt.Realm(), map[string]engine.Value{
			"props": propsVal, "defaultProps": defPropsVal, "assets": assetsAPI,
		})
		metaVal, err := bootVM.rt.CallFunction(calcMetaFn, defVal, argObj)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: calculateMetadata() failed: %w", err)
		}
		if !metaVal.IsNullish() && metaVal.IsObject() {
			if err := applyMetadataOverrides(bootVM.rt, &e.spec, metaVal, &mergedProps); err != nil {
				return nil, fmt.Errorf("anonmotion: calculateMetadata() return value: %w", err)
			}
			if e.propsJSON, err = json.Marshal(mergedProps); err != nil {
				return nil, fmt.Errorf("anonmotion: marshal calculateMetadata props: %w", err)
			}
		}
	}

	if !setupFn.IsNullish() && engine.IsCallable(setupFn) {
		propsVal, err := bootVM.rt.ParseJSON(e.propsJSON)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: parse props for setup: %w", err)
		}
		val, err := bootVM.rt.CallFunction(setupFn, defVal, assetsAPI, propsVal)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: setup() failed: %w", err)
		}
		if !val.IsNullish() {
			if e.assetsJSON, err = bootVM.rt.AppendJSON(nil, val); err != nil {
				return nil, fmt.Errorf("anonmotion: setup() must return JSON-serializable values/handles: %w", err)
			}
		}
	}
	if len(e.assetsJSON) == 0 {
		e.assetsJSON = []byte("{}")
	}
	return e, nil
}

func (e *Engine) Spec() Spec      { return e.spec }
func (e *Engine) Files() []string { return e.bundle.Files() }
func (e *Engine) HasAudio() bool {
	if e.assets.SoundCount() > 0 {
		return true
	}
	return e.bundle.HasAudio()
}
func (e *Engine) NeedsPrefetchPool() bool {
	return e.bundle.HasPrecompWork() || e.assets.VideoCount() > 0
}
func (e *Engine) HasStatefulUI() bool {
	return e.bundle.HasStatefulUI()
}

func (e *Engine) clampFrameRange(from, to int) (int, int) {
	from = max(from, 0)
	if to <= 0 || to > e.spec.Frames {
		to = e.spec.Frames
	}
	return from, to
}

// SetProps updates the live input props passed to render(props, assets).
func (e *Engine) SetProps(props map[string]any) error {
	raw, _, err := mergeAndMarshalProps(e.defaultProps, props)
	if err != nil {
		return err
	}
	e.propsMu.Lock()
	e.propsJSON = raw
	e.propsGen.Add(1)
	e.propsMu.Unlock()
	return nil
}

func (e *Engine) currentProps() ([]byte, uint64) {
	e.propsMu.RLock()
	raw, gen := e.propsJSON, e.propsGen.Load()
	e.propsMu.RUnlock()
	return raw, gen
}

// SetCaptureTexts enables recording visible text strings on each rendered frame
// (used by embeddable preview players for accessibility/testing).
func (e *Engine) SetCaptureTexts(on bool) {
	e.captureTexts.Store(on)
}

// LastFrameTexts returns the text strings captured during the most recent frame render.
func (e *Engine) LastFrameTexts() []string {
	if p := e.lastTexts.Load(); p != nil {
		return *p
	}
	return nil
}

func collectNodeTexts(n *ui.Element, dst *[]string) {
	if n == nil || n.Style.Hidden {
		return
	}
	if n.Style.OpacitySet && n.Style.Opacity <= 0 {
		return
	}
	if n.Kind == ui.KindText && n.Text != "" {
		*dst = append(*dst, n.Text)
	}
	for _, c := range n.Children {
		collectNodeTexts(c, dst)
	}
}

func (e *Engine) Err() error {
	e.errMu.Lock()
	defer e.errMu.Unlock()
	return e.firstErr
}

func (e *Engine) ResetErr() {
	e.errMu.Lock()
	e.firstErr = nil
	e.errMu.Unlock()
}

func (e *Engine) recordErr(err error) {
	if err == nil {
		return
	}
	e.errMu.Lock()
	if e.firstErr == nil {
		e.firstErr = err
	}
	e.errMu.Unlock()
}

// zeroMarginEffect wraps a full-viewport hk.LayerEffect to clamp its offscreen
// margin to (0, 0). Pixels beyond the composition's viewport are clipped by
// the output frame anyway, so avoiding margin expansion eliminates unnecessary
// overscan offscreen surfaces (e.g. 1984x1152 instead of 1920x1080).
type zeroMarginEffect struct {
	inner hk.LayerEffect
}

func (z zeroMarginEffect) EffectMargin() hk.Point { return hk.Point{} }
func (z zeroMarginEffect) PaintEffect(p *hk.Painter, box hk.Rect, content *hk.Bitmap, inset hk.Point) {
	z.inner.PaintEffect(p, box, content, inset)
}

func (e *Engine) effectiveBackground() hk.Color {
	if e.spec.Transparent {
		return hk.Color{}
	}
	if e.spec.Background.IsSet() {
		return e.spec.Background
	}
	return ui.ThemeFor(e.spec.Dark).Background
}

// Composition builds a haruhikage.Composition backed by this Engine.
func (e *Engine) Composition() hk.Composition {
	comp := hk.Composition{
		Width:       e.spec.Width,
		Height:      e.spec.Height,
		FPS:         e.spec.FPS,
		Frames:      e.spec.Frames,
		Scale:       e.spec.Scale,
		Dark:        e.spec.Dark,
		Background:  e.effectiveBackground(),
		Transparent: e.spec.Transparent,
		Locale:      e.spec.Locale,
		MotionBlur:  e.spec.MotionBlur,
		Draw: func(p *hk.Painter, f hk.Frame) {
			e.renderFrame(p, f, false)
		},
	}
	if e.HasAudio() {
		comp.AudioTrack = func(f hk.Frame) {
			e.renderAudioFrame(f)
		}
	}
	return comp
}

func (e *Engine) withVideoPass(ctx context.Context, from, to, workers int, hasAudioPass bool, fn func() error) error {
	return e.withVideoPassMode(ctx, from, to, workers, hasAudioPass, true, fn)
}

func (e *Engine) withVideoPassMode(ctx context.Context, from, to, workers int, hasAudioPass, enablePrefetch bool, fn func() error) error {
	from, to = e.clampFrameRange(from, to)
	ps := &videoPassState{
		parentCtx: ctx, from: from, to: to, poolWorkers: workers, hasAudioPass: hasAudioPass, enablePrefetch: enablePrefetch,
	}
	defer func() {
		e.activePass.Store(nil)
		ps.close()
	}()
	// Overlap worker 0's JS VM boot and first-frame scene build with audio
	// mixing and GPU/encoder initialization.
	if enablePrefetch && e.NeedsPrefetchPool() && from < to {
		ps.ensurePool(e)
	}
	if hasAudioPass && e.HasAudio() {
		mixed, err := e.mixSoundtrackFloat32(from, to)
		if err != nil {
			return err
		}
		ps.hasPremixed = true
		if len(mixed) > 0 {
			samples := mixed
			if from > 0 {
				fps := e.spec.FPS
				if fps <= 0 {
					fps = 30
				}
				padSamples := int(math.Round(float64(from) * playerSampleRate / fps))
				if padSamples > 0 {
					padded := make([]float32, padSamples*2+len(mixed))
					copy(padded[padSamples*2:], mixed)
					samples = padded
				}
			}
			ps.premixedAudio = hk.SoundOf(playerSampleRate, 2, samples)
		}
	}
	e.activePass.Store(ps)
	return fn()
}

func (e *Engine) renderAudioFrame(f hk.Frame) {
	if e.Err() != nil || !e.HasAudio() {
		return
	}
	if ps := e.activePass.Load(); ps != nil && ps.hasPremixed {
		idx := f.Index()
		if ps.premixedAudio != nil && idx >= ps.from && idx < ps.to {
			f.Audio(ps.premixedAudio, hk.AudioOptions{Volume: 1})
		}
		return
	}
	e.audioMu.Lock()
	defer e.audioMu.Unlock()
	if e.audioVM == nil {
		vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
		if err != nil {
			e.recordErr(err)
			return
		}
		e.audioVM = vm
	}
	vm := e.audioVM
	vm.audioOnly, vm.precomp, vm.audioCollector, vm.muteAudio = true, nil, nil, false
	defer func() { vm.audioOnly = false }()
	e.recordErr(vm.render(f))
}

func (e *Engine) paintRootNode(p *hk.Painter, vm *workerVM, root *ui.Element, f hk.Frame) {
	w, h := p.Size()
	ui.Layout(root, p, vm.theme, w, h)
	bg := e.effectiveBackground()
	rootOpaque := !e.spec.Transparent && bg.A == 255
	ui.Paint(p, root, vm.theme, vm.anim, f.Time(), rootOpaque)
	if vm.anim != nil {
		vm.anim.LastFrame = f.Index()
	}
	if e.captureTexts.Load() {
		var texts []string
		collectNodeTexts(root, &texts)
		e.lastTexts.Store(&texts)
	}
	if p.GlyphAtlasFull() {
		vm.retryRoot = root
		vm.retryFrameIdx = f.Index()
		vm.retryExact = f.Exact()
		vm.retryActive = true
	} else {
		vm.retryRoot = nil
		vm.retryActive = false
	}
}

func (e *Engine) renderFrame(p *hk.Painter, f hk.Frame, muteAudio bool) {
	if e.Err() != nil {
		return
	}
	vm, err := e.vmForPainter(p)
	if err != nil {
		e.recordErr(err)
		return
	}
	if vm.retryActive && vm.retryRoot != nil && vm.retryFrameIdx == f.Index() && vm.retryExact == f.Exact() {
		vm.retryActive = false
		e.paintRootNode(p, vm, vm.retryRoot, f)
		return
	}
	vm.retryActive = false
	vm.retryRoot = nil

	if muteAudio {
		prevMute := vm.muteAudio
		vm.muteAudio = true
		defer func() { vm.muteAudio = prevMute }()
	}

	// Stateful UI preroll: if jumping ahead on a composition with transition/
	// contentTransition/pose/motion, advance frames sequentially up to f.Index()-1.
	if e.HasStatefulUI() {
		targetIdx := f.Index()
		if vm.anim != nil && targetIdx < vm.anim.LastFrame {
			vm.resetAnimState()
		}
		if targetIdx > 0 && (vm.anim == nil || vm.anim.LastFrame != targetIdx-1) {
			startIdx := 0
			if vm.anim != nil && vm.anim.LastFrame >= 0 {
				startIdx = vm.anim.LastFrame + 1
			}
			w, h := p.Size()
			prevSkip, prevMute := vm.skipCanvas, vm.muteAudio
			vm.skipCanvas, vm.muteAudio, vm.audioOnly, vm.precomp = true, true, false, nil
			for i := startIdx; i < targetIdx; i++ {
				pf := hk.FrameAt(i, f.Count, f.FPS)
				root, berr := vm.buildTree(pf)
				if berr != nil {
					vm.skipCanvas, vm.muteAudio = prevSkip, prevMute
					e.recordErr(berr)
					return
				}
				ui.Layout(root, p, vm.theme, w, h)
				ui.StepAnimations(p, root, vm.theme, vm.anim, pf.Time())
				if vm.anim != nil {
					vm.anim.LastFrame = i
				}
			}
			vm.skipCanvas, vm.muteAudio = prevSkip, prevMute
		}
	}

	if ps := e.activePass.Load(); ps != nil && ps.enablePrefetch {
		fIdx := f.Index()
		sub := f.Exact() - float64(fIdx)
		pf := ps.takePrecomp(e, fIdx, sub)
		if pf != nil && pf.err != nil {
			e.recordErr(pf.err)
			return
		}
		vm.audioOnly, vm.skipCanvas, vm.precomp = false, false, pf
		defer func() { vm.precomp = nil }()
	} else {
		vm.audioOnly, vm.skipCanvas, vm.precomp = false, false, nil
	}

	root, err := vm.buildTree(f)
	if err != nil {
		e.recordErr(err)
		return
	}
	e.paintRootNode(p, vm, root, f)
}

func (e *Engine) renderChunkFrameWithVM(p *hk.Painter, vm *workerVM, frameIdx int, skipCanvas bool, pf *precompFrame) {
	if e.Err() != nil {
		return
	}
	f := hk.FrameAt(frameIdx, e.spec.Frames, e.spec.FPS)
	if vm.retryActive && vm.retryRoot != nil && vm.retryFrameIdx == frameIdx && vm.retryExact == f.Exact() {
		vm.retryActive = false
		e.paintRootNode(p, vm, vm.retryRoot, f)
		return
	}
	vm.retryActive = false
	vm.retryRoot = nil

	vm.audioOnly, vm.skipCanvas, vm.precomp, vm.muteAudio = false, skipCanvas, pf, true
	defer func() {
		vm.skipCanvas = false
		vm.precomp = nil
		vm.muteAudio = false
	}()
	root, err := vm.buildTree(f)
	if err != nil {
		e.recordErr(err)
		return
	}
	if skipCanvas {
		w, h := p.Size()
		ui.Layout(root, p, vm.theme, w, h)
		ui.StepAnimations(p, root, vm.theme, vm.anim, f.Time())
		if vm.anim != nil {
			vm.anim.LastFrame = frameIdx
		}
		return
	}
	e.paintRootNode(p, vm, root, f)
}

func (e *Engine) newBoundVM(memLimit int64) (*workerVM, error) {
	vm, err := e.createVM(memLimit)
	if err != nil {
		return nil, err
	}
	propsRaw, propsGen := e.currentProps()
	if err := vm.bindComposition(propsRaw, e.assetsJSON); err != nil {
		return nil, err
	}
	vm.propsGen = propsGen
	return vm, nil
}

func (e *Engine) vmForPainter(p *hk.Painter) (*workerVM, error) {
	key := p.SessionKey()
	if vm, ok := e.vms.Load(key); ok {
		return vm, nil
	}
	vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
	if err != nil {
		return nil, err
	}
	actual, _ := e.vms.LoadOrStore(key, vm)
	return actual, nil
}

type contextEntry struct {
	id  int64
	val engine.Value
}

// workerVM holds one isolated moejs.Runtime and its per-frame immediate-mode stack.
type workerVM struct {
	eng *Engine
	rt  *moejs.Runtime

	defVal    moejs.Value
	renderFn  moejs.Value
	propsVal  moejs.Value
	propsGen  uint64
	assetsVal moejs.Value

	theme         *ui.Theme
	anim          *ui.AnimStore
	retryRoot     *ui.Element
	retryFrameIdx     int
	retryExact        float64
	retryActive       bool

	frameStack        adt.Stack[hk.Frame]
	stacks            adt.Stack[siblingStack]
	motionSlot        int
	motionAnims       map[string]*motionValueState
	motionColorAnims  map[string]*motionColorState
	motionStartTimes  map[string]motionStartEntry
	textStyles        adt.Stack[inheritedTextStyle]
	contextStack      adt.Stack[contextEntry]
	rootFrameIdx      int
	audioOnly         bool
	muteAudio         bool
	skipCanvas        bool
	audioCollector    *soundtrackCollector
	precomp           *precompFrame
	precompOut        *precompFrame
	strokeCache       *amcanvas.TextStrokeCache
	offscreenCanvases []*hk.Canvas
	offscreenSlot     int
	canvases3D        []*hk.Canvas3D
	canvas3DSlot      int
	vcBitmapCache     map[uint64]*vcCacheEntry
	vcCacheFrame      uint64
	renderTexSlots    []*hk.Bitmap
	shaderPadFn       *engine.Object
	audioDummyShader  *engine.Object
	frameShaderDescs  []*compiledShaderDesc
	frameShaderGen    uint64
	permShaderDescs   []*compiledShaderDesc
	frameMat3Ds       []*compiledMaterial3D
	permMat3Ds        []*compiledMaterial3D
	audioDummyMat3D   *engine.Object
	mat3DProto        *engine.Object
}

func (vm *workerVM) resetAnimState() {
	if vm.anim != nil {
		vm.anim.Reset()
	}
	clear(vm.motionAnims)
	clear(vm.motionColorAnims)
	clear(vm.motionStartTimes)
}

func (vm *workerVM) acquireOffscreenCanvas(slot, w, h int) *hk.Canvas {
	for len(vm.offscreenCanvases) <= slot {
		vm.offscreenCanvases = append(vm.offscreenCanvases, nil)
	}
	if cv := vm.offscreenCanvases[slot]; cv != nil {
		if cw, ch := cv.Size(); cw == w && ch == h {
			return cv
		}
	}
	cv := hk.NewCanvas(w, h)
	vm.offscreenCanvases[slot] = cv
	return cv
}

func (e *Engine) createVM(memLimit int64) (*workerVM, error) {
	if memLimit <= 0 {
		memLimit = defaultWorkerMemoryLimit
	}
	rt := moejs.NewRuntime(moejs.Options{MemoryLimit: memLimit, Importer: e.bundle.Importer})
	vm := &workerVM{
		eng:         e,
		rt:          rt,
		theme:       ui.ThemeFor(e.spec.Dark),
		anim:        ui.NewAnimStore(),
		strokeCache: amcanvas.NewTextStrokeCache(),
	}
	if err := rt.SetGlobal("__am", vm.hostBridge()); err != nil {
		return nil, fmt.Errorf("anonmotion: install __am bridge: %w", err)
	}
	if err := rt.SetGlobal("__gpu", moejs.NativeFunc(jsRegisterGPUFunc)); err != nil {
		return nil, fmt.Errorf("anonmotion: install __gpu helper: %w", err)
	}
	if err := rt.Load(e.bundle.Module); err != nil {
		return nil, fmt.Errorf("anonmotion: evaluate module %s: %w", e.bundle.EntryPath, err)
	}
	return vm, nil
}

func (vm *workerVM) collectJSXCompositions(v engine.Value) ([]moejs.Value, error) {
	if v.IsNullish() || v.IsBool() || !v.IsObject() {
		return nil, nil
	}
	r := vm.rt.Realm()
	obj := v.AsObject()
	if isArr, err := r.IsArray(v); err == nil && isArr {
		n, err := r.LengthOfArrayLike(obj)
		if err != nil {
			return nil, err
		}
		var out []moejs.Value
		for i := range n {
			item, err := obj.Get(r, engine.IndexKey(uint32(i)), v)
			if err != nil {
				return nil, err
			}
			sub, err := vm.collectJSXCompositions(item)
			if err != nil {
				return nil, err
			}
			out = append(out, sub...)
		}
		return out, nil
	}
	marker, err := obj.Get(r, keyAM, v)
	if err != nil || !marker.IsTrue() {
		return nil, nil
	}
	nodeType, err := obj.Get(r, keyType, v)
	if err != nil {
		return nil, err
	}
	propsVal, err := obj.Get(r, keyProps, v)
	if err != nil {
		return nil, err
	}
	if engine.IsCallable(nodeType) {
		arg := propsVal
		if arg.IsNullish() {
			arg = engine.ObjectValue(r.NewObject())
		}
		res, err := vm.rt.CallFunction(nodeType, moejs.Undefined(), arg)
		if err != nil {
			return nil, err
		}
		return vm.collectJSXCompositions(res)
	}
	if !nodeType.IsString() {
		return nil, nil
	}
	switch nodeType.AsString().GoString() {
	case "__Composition", "Composition":
		if !propsVal.IsObject() {
			return nil, errors.New("anonmotion: <Composition> requires props")
		}
		return []moejs.Value{propsVal}, nil
	case "__Fragment", "Fragment", "__Folder", "Folder":
		if !propsVal.IsObject() {
			return nil, nil
		}
		childrenVal, err := propsVal.AsObject().Get(r, keyChildren, propsVal)
		if err != nil {
			return nil, err
		}
		return vm.collectJSXCompositions(childrenVal)
	default:
		return nil, nil
	}
}

func (vm *workerVM) wrapComponentAsComposition(fn moejs.Value, exportName string) moejs.Value {
	r := vm.rt.Realm()
	obj := r.NewObject()
	if cfgVal, ok := vm.rt.Export("config"); ok && cfgVal.IsObject() {
		cfgObj := cfgVal.AsObject()
		for _, k := range cfgObj.OwnEnumerableStringKeys() {
			if v, err := cfgObj.Get(r, k, cfgVal); err == nil && !v.IsUndefined() {
				_ = obj.SetProp(r, k, v)
			}
		}
	}
	if _, hasID := propString(r, obj, keyAssetID); !hasID {
		id := exportName
		if id == "" && fn.IsObject() {
			if nameStr, ok := propString(r, fn.AsObject(), engine.InternKey("name")); ok && nameStr != "" && nameStr != "default" {
				id = nameStr
			}
		}
		if id != "" {
			_ = obj.SetProp(r, keyAssetID, moejs.String(id))
		}
	}
	_ = obj.SetProp(r, engine.InternKey("component"), fn)
	return engine.ObjectValue(obj)
}

func (vm *workerVM) probeRootFunction(fn moejs.Value) ([]moejs.Value, bool) {
	res, err := vm.rt.CallFunction(fn, moejs.Undefined())
	if err != nil {
		return nil, false
	}
	comps, err := vm.collectJSXCompositions(res)
	if err != nil || len(comps) == 0 {
		return nil, false
	}
	return comps, true
}

func (vm *workerVM) discoverCompositions() ([]moejs.Value, error) {
	// 1. Default export: () => <Composition /> tree, <Composition /> JSX, or component function
	if val, ok := vm.rt.Export("default"); ok && !val.IsUndefined() {
		if engine.IsCallable(val) {
			if comps, ok := vm.probeRootFunction(val); ok {
				return comps, nil
			}
			return []moejs.Value{vm.wrapComponentAsComposition(val, "")}, nil
		}
		if !val.IsObject() {
			return nil, errors.New("anonmotion: default export must be a function returning <Composition />, a <Composition /> element, or a component function")
		}
		if marker, err := val.AsObject().Get(vm.rt.Realm(), keyAM, val); err == nil && marker.IsTrue() {
			comps, err := vm.collectJSXCompositions(val)
			if err != nil {
				return nil, err
			}
			if len(comps) == 0 {
				return nil, errors.New("anonmotion: default JSX export must contain at least one <Composition />")
			}
			return comps, nil
		}
		return nil, errors.New("anonmotion: default export must return a <Composition /> tree or export a component function")
	}

	// 2. Named exports (e.g. `export const MyComposition = () => ...` or `export const Root = () => <Composition ... />`)
	if vm.eng.bundle != nil {
		if v, ok := vm.rt.Export("Root"); ok && engine.IsCallable(v) {
			if comps, ok := vm.probeRootFunction(v); ok {
				return comps, nil
			}
		}
		var namedComps []moejs.Value
		for _, name := range vm.eng.bundle.EntryExports {
			if name == "config" {
				continue
			}
			v, ok := vm.rt.Export(name)
			if !ok || !engine.IsCallable(v) {
				continue
			}
			if comps, ok := vm.probeRootFunction(v); ok {
				return comps, nil
			}
			namedComps = append(namedComps, vm.wrapComponentAsComposition(v, name))
		}
		if len(namedComps) > 0 {
			return namedComps, nil
		}
	}

	return nil, errors.New("anonmotion: entry module must export default a <Composition /> tree or export a component function")
}

func (vm *workerVM) selectComposition(targetID string) (moejs.Value, error) {
	comps, err := vm.discoverCompositions()
	if err != nil {
		return moejs.Undefined(), err
	}
	if len(comps) == 0 {
		return moejs.Undefined(), errors.New("anonmotion: project has no compositions")
	}
	if targetID == "" {
		return comps[0], nil
	}
	var ids []string
	for _, cv := range comps {
		if !cv.IsObject() {
			continue
		}
		idv, _ := vm.rt.Get(cv, "id")
		idStr := ""
		if idv.IsString() {
			idStr = idv.AsString().GoString()
		}
		ids = append(ids, idStr)
		if idStr == targetID {
			return cv, nil
		}
	}
	return moejs.Undefined(), fmt.Errorf("anonmotion: composition %q not found (available: %v)", targetID, ids)
}

func (vm *workerVM) resolveComponent(defVal moejs.Value) (moejs.Value, error) {
	compFn, err := vm.rt.Get(defVal, "component")
	if err != nil {
		return moejs.Undefined(), err
	}
	if engine.IsCallable(compFn) {
		return compFn, nil
	}
	lazyFn, err := vm.rt.Get(defVal, "lazyComponent")
	if err != nil {
		return moejs.Undefined(), err
	}
	if !engine.IsCallable(lazyFn) {
		return moejs.Undefined(), errors.New("anonmotion: <Composition> requires a component or lazyComponent function")
	}
	res, err := vm.rt.CallFunction(lazyFn, defVal)
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("anonmotion: lazyComponent() failed: %w", err)
	}
	if state, settled, isPromise := moejs.PromiseResult(res); isPromise {
		switch state {
		case moejs.PromiseFulfilled:
			res = settled
		case moejs.PromiseRejected:
			return moejs.Undefined(), fmt.Errorf("anonmotion: lazyComponent() rejected: %s", settled.String())
		default:
			return moejs.Undefined(), errors.New("anonmotion: lazyComponent() returned a pending Promise")
		}
	}
	if engine.IsCallable(res) {
		return res, nil
	}
	if res.IsObject() {
		if defExp, err := vm.rt.Get(res, "default"); err == nil && engine.IsCallable(defExp) {
			return defExp, nil
		}
	}
	return moejs.Undefined(), errors.New("anonmotion: lazyComponent() must resolve to a component function or a module with a default component export")
}

func (vm *workerVM) bindComposition(propsJSON, assetsJSON []byte) error {
	defVal, err := vm.selectComposition(vm.eng.compositionID)
	if err != nil {
		return err
	}
	renderFn, err := vm.resolveComponent(defVal)
	if err != nil {
		return err
	}
	propsVal, err := vm.rt.ParseJSON(propsJSON)
	if err != nil {
		return fmt.Errorf("anonmotion: parse props in worker VM: %w", err)
	}
	assetsVal, err := vm.rt.ParseJSON(assetsJSON)
	if err != nil {
		return fmt.Errorf("anonmotion: parse assets in worker VM: %w", err)
	}
	vm.defVal, vm.renderFn, vm.propsVal, vm.assetsVal = defVal, renderFn, propsVal, assetsVal
	return nil
}

func (vm *workerVM) render(f hk.Frame) error {
	_, err := vm.buildTree(f)
	return err
}

func (vm *workerVM) buildTree(f hk.Frame) (*ui.Element, error) {
	if latestGen := vm.eng.propsGen.Load(); latestGen != vm.propsGen {
		raw, gen := vm.eng.currentProps()
		pv, err := vm.rt.ParseJSON(raw)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: parse updated props: %w", err)
		}
		vm.propsVal, vm.propsGen = pv, gen
	}

	fIdx := f.Index()
	vm.rootFrameIdx, vm.offscreenSlot, vm.canvas3DSlot = fIdx, 0, 0
	vm.renderTexSlots = nil
	vm.frameShaderGen++
	vm.frameShaderDescs = vm.frameShaderDescs[:0]
	vm.frameMat3Ds = vm.frameMat3Ds[:0]
	vm.motionSlot = 0
	vm.frameStack.Reset()
	vm.frameStack.Push(f)
	vm.stacks.Reset()
	vm.stacks.Push(siblingStack{layerStage: true, fullViewport: true})
	vm.textStyles.Reset()
	vm.contextStack.Reset()
	defer func() {
		vm.frameStack.Reset()
		vm.stacks.Reset()
		vm.textStyles.Reset()
		vm.contextStack.Reset()
	}()

	rootVal, err := vm.rt.CallFunction(vm.renderFn, vm.defVal, vm.propsVal, vm.assetsVal)
	if err != nil {
		return nil, fmt.Errorf("frame %d: %w", fIdx, err)
	}
	var root *ui.Element
	if !vm.audioOnly && vm.precompOut == nil {
		root = ui.Box()
		root.Key = "root"
		root.Style.Width = ui.Fill()
		root.Style.Height = ui.Fill()
	}
	if err := vm.mountValue(root, rootVal); err != nil {
		return nil, fmt.Errorf("frame %d: %w", fIdx, err)
	}
	return root, nil
}

func (vm *workerVM) currentFrame() (hk.Frame, bool) { return vm.frameStack.Peek() }
func (vm *workerVM) pushFrame(f hk.Frame)           { vm.frameStack.Push(f) }
func (vm *workerVM) popFrame()                      { vm.frameStack.Pop() }

func (e *Engine) setupAssetsAPI(vm *workerVM) moejs.Value {
	strArgFn := func(fn func(*engine.Realm, string, []engine.Value) (engine.Value, error)) any {
		return moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			s, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			return fn(r, s.GoString(), args)
		})
	}
	apiMap := map[string]any{
		"sound": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, err := e.assets.LoadSound(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			return e.makeSoundHandle(r, id)
		}),
		"pluck": moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			freq, dur, gain := 440.0, 0.5, 0.28
			if a0 := moejs.Arg(args, 0); a0.IsObject() {
				o := a0.AsObject()
				freq = propFloatOr(r, o, "freq", freq)
				dur = propFloatOr(r, o, "duration", dur)
				gain = propFloatOr(r, o, "gain", gain)
			} else if !a0.IsNullish() {
				freq = argNum(r, args, 0, freq)
			}
			return e.makeSoundHandle(r, e.assets.SynthesizePluck(freq, dur, gain))
		}),
		"image": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, err := e.assets.LoadImage(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			hVal, _ := makeAssetHandle(r, "image", id)
			if w, h, ok := e.assets.ImageSize(id); ok {
				o := hVal.AsObject()
				_ = o.SetProp(r, keyWidth, moejs.Int(int64(w)))
				_ = o.SetProp(r, keyHeight, moejs.Int(int64(h)))
			}
			return hVal, nil
		}),
		"video": strArgFn(func(r *engine.Realm, p string, args []engine.Value) (engine.Value, error) {
			opts := VideoOptions{FPS: e.spec.FPS}
			if a1 := moejs.Arg(args, 1); a1.IsObject() {
				o := a1.AsObject()
				if v := propFloatOr(r, o, "fps", 0); v > 0 {
					opts.FPS = v
				}
				opts.Width = max(0, int(propFloatOr(r, o, "width", 0)))
				opts.Height = max(0, int(propFloatOr(r, o, "height", 0)))
				opts.MaxWidth = max(0, int(propFloatOr(r, o, "maxWidth", 0)))
				opts.MaxHeight = max(0, int(propFloatOr(r, o, "maxHeight", 0)))
				opts.NoAudio = propBoolOr(r, o, "muted", false) || propBoolOr(r, o, "noAudio", false)
				if cv, ok := propVal(r, o, engine.InternKey("crop")); ok {
					if nums, err := jsFloatSlice(r, cv); err == nil && len(nums) >= 4 {
						opts.Crop = [4]float64{nums[0], nums[1], nums[2], nums[3]}
					}
				}
			}
			id, vc, err := e.assets.LoadVideo(p, opts)
			if err != nil {
				return moejs.Undefined(), err
			}
			w, h := vc.Size()
			fields := map[string]engine.Value{
				"__amAsset": moejs.String("video"), "id": moejs.Int(id),
				"width": moejs.Int(int64(w)), "height": moejs.Int(int64(h)),
				"fps": moejs.Number(vc.FPS()), "duration": moejs.Number(vc.Duration()),
				"durationInSeconds": moejs.Number(vc.Duration()),
				"hasAudio":          moejs.Bool(vc.AudioSoundID() > 0),
			}
			if vc.AudioSoundID() > 0 {
				if ah, aerr := e.makeSoundHandle(r, vc.AudioSoundID()); aerr == nil {
					fields["audio"] = ah
				}
			}
			return newJSObj(r, fields), nil
		}),
		"gif": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, gc, err := e.assets.LoadGif(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			return newJSObj(r, map[string]engine.Value{
				"__amAsset": moejs.String("gif"), "id": moejs.Int(id),
				"width": moejs.Int(int64(gc.Width)), "height": moejs.Int(int64(gc.Height)),
				"frameCount":        moejs.Int(int64(len(gc.Frames))),
				"durationInSeconds": moejs.Number(gc.DurationMs / 1000.0),
				"loopCount":         moejs.Int(int64(gc.LoopCount)),
			}), nil
		}),
		"googleFont": strArgFn(func(r *engine.Realm, famName string, args []engine.Value) (engine.Value, error) {
			weight, italic := 400, false
			if a1 := moejs.Arg(args, 1); a1.IsObject() {
				o := a1.AsObject()
				if w := int(propFloatOr(r, o, "weight", 400)); w > 0 {
					weight = w
				}
				italic = propBoolOr(r, o, "italic", false)
			} else if a1.IsNumber() {
				if w := int(argNum(r, args, 1, 400)); w > 0 {
					weight = w
				}
			}
			fam, err := e.assets.LoadGoogleFont(famName, weight, italic)
			if err != nil {
				return moejs.Undefined(), err
			}
			return moejs.String(fam), nil
		}),
		"track": moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			dur, err := r.ToNumber(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			fn := moejs.Arg(args, 1)
			if !engine.IsCallable(fn) {
				return moejs.Undefined(), errors.New("assets.track(durationSec, fn) requires a builder function")
			}
			id, err := e.assets.SynthesizeTrack(vm, dur, fn)
			if err != nil {
				return moejs.Undefined(), err
			}
			return e.makeSoundHandle(r, id)
		}),
		"duck": moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			resolveSound := func(argIdx int, label string) (int64, error) {
				v := moejs.Arg(args, argIdx)
				if id, ok := extractAssetID(r, v, "sound"); ok {
					return id, nil
				}
				if v.IsString() {
					return e.assets.LoadSound(v.AsString().GoString())
				}
				return 0, fmt.Errorf("assets.duck: %s must be a SoundHandle or audio path/URL", label)
			}
			targetID, err := resolveSound(0, "target")
			if err != nil {
				return moejs.Undefined(), err
			}
			sidechainID, err := resolveSound(1, "sidechain")
			if err != nil {
				return moejs.Undefined(), err
			}
			var cfg amaudio.DuckConfig
			if a2 := moejs.Arg(args, 2); a2.IsObject() {
				cfg = parseDuckConfigObj(r, a2.AsObject())
			}
			id, err := e.assets.DuckSound(targetID, sidechainID, cfg)
			if err != nil {
				return moejs.Undefined(), err
			}
			return e.makeSoundHandle(r, id)
		}),
		"shader": moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			a0 := moejs.Arg(args, 0)
			var src string
			if a0.IsObject() {
				if k, ok := propString(r, a0.AsObject(), engine.InternKey("kage")); ok && k != "" {
					src = k
				}
			}
			if src == "" {
				s, err := r.ToString(a0)
				if err != nil {
					return moejs.Undefined(), err
				}
				src = s.GoString()
			}
			id, err := e.assets.CompileShader(src)
			if err != nil {
				return moejs.Undefined(), err
			}
			return makeAssetHandle(r, "shader", id)
		}),
		"shaderFile": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, err := e.assets.LoadShaderFile(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			return makeAssetHandle(r, "shader", id)
		}),
		"font": strArgFn(func(r *engine.Realm, p string, args []engine.Value) (engine.Value, error) {
			name, err := e.assets.LoadFont(p, argStr(r, args, 1, ""))
			if err != nil {
				return moejs.Undefined(), err
			}
			return moejs.String(name), nil
		}),
		"geometry": moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
			return vm.jsAssetsGeometry(r, moejs.Arg(args, 0))
		}),
		"gltf": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, model, err := e.assets.LoadGLTF(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			minArr, _ := vm.rt.FromGo([]float64{float64(model.BoundsMin[0]), float64(model.BoundsMin[1]), float64(model.BoundsMin[2])})
			maxArr, _ := vm.rt.FromGo([]float64{float64(model.BoundsMax[0]), float64(model.BoundsMax[1]), float64(model.BoundsMax[2])})
			bounds := newJSObj(r, map[string]engine.Value{"min": minArr, "max": maxArr})
			animNames := make([]string, len(model.Animations))
			for i, an := range model.Animations {
				animNames[i] = an.Name
			}
			animArr, _ := vm.rt.FromGo(animNames)
			return newJSObj(r, map[string]engine.Value{
				"__amAsset":  moejs.String("gltf"),
				"id":         moejs.Int(id),
				"meshCount":  moejs.Int(int64(len(model.Parts))),
				"bounds":     bounds,
				"animations": animArr,
				"isRigged":   moejs.Bool(model.IsRigged),
			}), nil
		}),
		"hdri": strArgFn(func(r *engine.Realm, p string, _ []engine.Value) (engine.Value, error) {
			id, w, h, err := e.assets.LoadHDRI(p)
			if err != nil {
				return moejs.Undefined(), err
			}
			return newJSObj(r, map[string]engine.Value{
				"__amAsset": moejs.String("hdri"),
				"id":        moejs.Int(id),
				"width":     moejs.Int(int64(w)),
				"height":    moejs.Int(int64(h)),
			}), nil
		}),
	}
	val, err := vm.rt.FromGo(apiMap)
	if err != nil {
		return moejs.Undefined()
	}
	return val
}

func (e *Engine) makeSoundHandle(r *engine.Realm, id int64) (engine.Value, error) {
	hVal, err := makeAssetHandle(r, "sound", id)
	if err != nil {
		return hVal, err
	}
	if meta, ok := e.assets.SoundMeta(id); ok && meta.Rate > 0 && meta.Channels > 0 {
		o := hVal.AsObject()
		_ = o.SetProp(r, engine.InternKey("sampleRate"), moejs.Int(int64(meta.Rate)))
		_ = o.SetProp(r, engine.InternKey("channelCount"), moejs.Int(int64(meta.Channels)))
		_ = o.SetProp(r, engine.InternKey("durationInSeconds"), moejs.Number(meta.DurationSeconds))
	}
	return hVal, nil
}

func makeAssetHandle(r *engine.Realm, kind string, id int64) (engine.Value, error) {
	obj := r.NewObject()
	_ = obj.SetProp(r, keyAssetKind, moejs.String(kind))
	_ = obj.SetProp(r, keyAssetID, moejs.Int(id))
	return engine.ObjectValue(obj), nil
}

func applySpecMap(spec *Spec, m map[string]any) error {
	if v, ok := asInt(m["width"]); ok && v > 0 {
		spec.Width = v
	}
	if v, ok := asInt(m["height"]); ok && v > 0 {
		spec.Height = v
	}
	if v, ok := asFloat(m["fps"]); ok && v > 0 {
		spec.FPS = v
	}
	if v, ok := asInt(m["durationInFrames"]); ok && v > 0 {
		spec.Frames = v
	} else if v, ok := asInt(m["frames"]); ok && v > 0 {
		spec.Frames = v
	}
	if v, ok := asFloat(m["scale"]); ok && v > 0 {
		spec.Scale = float32(v)
	}
	if v, ok := m["dark"].(bool); ok {
		spec.Dark = v
	}
	if v, ok := m["transparent"].(bool); ok {
		spec.Transparent = v
	}
	if v, ok := asString(m["locale"]); ok && v != "" {
		spec.Locale = v
	}
	if bgStr, ok := asString(m["background"]); ok && bgStr != "" {
		c, err := parseColor(bgStr)
		if err != nil {
			return fmt.Errorf("invalid background color %q: %w", bgStr, err)
		}
		spec.Background = c
	}
	return nil
}

func applyMetadataOverrides(rt *moejs.Runtime, spec *Spec, metaVal moejs.Value, mergedProps *map[string]any) error {
	raw, err := rt.ToGo(metaVal)
	if err != nil {
		return err
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return nil
	}
	if err := applySpecMap(spec, m); err != nil {
		return err
	}
	if pMap, ok := m["props"].(map[string]any); ok {
		next := make(map[string]any, len(*mergedProps)+len(pMap))
		maps.Copy(next, *mergedProps)
		maps.Copy(next, pMap)
		*mergedProps = next
	}
	return nil
}

func parseCompositionSpec(rt *moejs.Runtime, defVal moejs.Value) (Spec, map[string]any, moejs.Value, moejs.Value, error) {
	spec := Spec{ID: "composition", Width: 1920, Height: 1080, FPS: 30, Frames: 90, Scale: 1}
	raw, err := rt.ToGo(defVal)
	if err != nil {
		return spec, nil, moejs.Undefined(), moejs.Undefined(), fmt.Errorf("anonmotion: read composition spec: %w", err)
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return spec, nil, moejs.Undefined(), moejs.Undefined(), errors.New("anonmotion: composition must be an object")
	}
	if v, ok := asString(m["id"]); ok && v != "" {
		spec.ID = v
	}
	if err := applySpecMap(&spec, m); err != nil {
		return spec, nil, moejs.Undefined(), moejs.Undefined(), fmt.Errorf("anonmotion: %w", err)
	}
	if mb, ok := m["motionBlur"].(map[string]any); ok {
		if s, ok := asInt(mb["samples"]); ok {
			spec.MotionBlur.Samples = s
		}
		if sh, ok := asFloat(mb["shutter"]); ok {
			spec.MotionBlur.Shutter = sh
		}
	}
	defaultProps, _ := m["defaultProps"].(map[string]any)
	setupFn, err := rt.Get(defVal, "setup")
	if err != nil {
		return spec, nil, moejs.Undefined(), moejs.Undefined(), err
	}
	calcMetaFn, err := rt.Get(defVal, "calculateMetadata")
	if err != nil {
		return spec, nil, moejs.Undefined(), moejs.Undefined(), err
	}
	return spec, defaultProps, setupFn, calcMetaFn, nil
}
