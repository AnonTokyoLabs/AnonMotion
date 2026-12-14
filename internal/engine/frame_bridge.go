package engine

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/curve"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

// Pre-interned property keys shared across all moejs realms.
var (
	keyAM               = engine.InternKey("$$am")
	keyNoAudio          = engine.InternKey("__amNoAudio")
	keyType             = engine.InternKey("type")
	keyProps            = engine.InternKey("props")
	keyKey              = engine.InternKey("key")
	keyChildren         = engine.InternKey("children")
	keyAssetKind        = engine.InternKey("__amAsset")
	keyAssetID          = engine.InternKey("id")
	keyFreq             = engine.InternKey("freq")
	keyDuration         = engine.InternKey("duration")
	keyDurationMs       = engine.InternKey("durationMs")
	keyGain             = engine.InternKey("gain")
	keyFrom             = engine.InternKey("from")
	keyTo               = engine.InternKey("to")
	keyOffset           = engine.InternKey("offset")
	keyIndex            = engine.InternKey("index")
	keyExact            = engine.InternKey("exact")
	keyCount            = engine.InternKey("count")
	keyFPS              = engine.InternKey("fps")
	keySeconds          = engine.InternKey("seconds")
	keyProgress         = engine.InternKey("progress")
	keyTimeMs           = engine.InternKey("timeMs")
	keyWidth            = engine.InternKey("width")
	keyHeight           = engine.InternKey("height")
	keyScale            = engine.InternKey("scale")
	keyDurationInFrames = engine.InternKey("durationInFrames")
	keyVolume           = engine.InternKey("volume")
	keyBus              = engine.InternKey("bus")
	keyDuck             = engine.InternKey("duck")
	keyStartMs          = engine.InternKey("startMs")
	keyStartSec         = engine.InternKey("startSeconds")
	keyLoop             = engine.InternKey("loop")
	keyEasing           = engine.InternKey("easing")
	keyEase             = engine.InternKey("ease")
	keyExtrapolate      = engine.InternKey("extrapolate")
	keyExtrapolateLeft  = engine.InternKey("extrapolateLeft")
	keyExtrapolateRight = engine.InternKey("extrapolateRight")
	keyOklab            = engine.InternKey("oklab")
	keyFrame            = engine.InternKey("frame")
	keyPreset           = engine.InternKey("preset")
	keyBounce           = engine.InternKey("bounce")
	keyMass             = engine.InternKey("mass")
	keyStiffness        = engine.InternKey("stiffness")
	keyDamping          = engine.InternKey("damping")
	keyMotion           = engine.InternKey("motion")
	keyTransition       = engine.InternKey("transition")
	keyContentTrans     = engine.InternKey("contentTransition")
	keyPose             = engine.InternKey("pose")
	keyChecked          = engine.InternKey("checked")
	keyValue            = engine.InternKey("value")
	keyMin              = engine.InternKey("min")
	keyMax              = engine.InternKey("max")
	keySrc              = engine.InternKey("src")
	keyD                = engine.InternKey("d")
	keyTrim             = engine.InternKey("trim")
	keyStroke           = engine.InternKey("stroke")
	keyStrokeWidth      = engine.InternKey("strokeWidth")
	keyFillColor        = engine.InternKey("fillColor")
	keyPathScale        = engine.InternKey("pathScale")
	keyStyle            = engine.InternKey("style")
)

func (vm *workerVM) hostBridge() map[string]any {
	return map[string]any{
		"useFrame":               moejs.NativeFunc(vm.jsUseFrame),
		"useVideoConfig":         moejs.NativeFunc(vm.jsUseVideoConfig),
		"useAssets":              moejs.NativeFunc(vm.jsUseAssets),
		"useContext":             moejs.NativeFunc(vm.jsUseContext),
		"getInputProps":          moejs.NativeFunc(vm.jsGetInputProps),
		"getStaticFiles":         moejs.NativeFunc(vm.jsGetStaticFiles),
		"cancelRender":           moejs.NativeFunc(vm.jsCancelRender),
		"prefetch":               moejs.NativeFunc(vm.jsPrefetch),
		"interpolate":            moejs.NativeFunc(vm.jsInterpolate),
		"interpolateColor":       moejs.NativeFunc(vm.jsInterpolateColor),
		"spring":                 moejs.NativeFunc(vm.jsSpring),
		"springIn":               moejs.NativeFunc(vm.jsSpringIn),
		"audio":                  moejs.NativeFunc(vm.jsAudio),
		"random":                 moejs.NativeFunc(vm.jsRandom),
		"rasterizeGlyph":         moejs.NativeFunc(vm.jsRasterizeGlyph),
		"measureText":            moejs.NativeFunc(vm.jsMeasureText),
		"buildShader":            moejs.NativeFunc(vm.jsBuildShader),
		"buildMaterial3D":        moejs.NativeFunc(vm.jsBuildMaterial3D),
		"getAudioData":           moejs.NativeFunc(vm.jsGetAudioData),
		"getVideoMetadata":       moejs.NativeFunc(vm.jsGetVideoMetadata),
		"visualizeAudio":         moejs.NativeFunc(vm.jsVisualizeAudio),
		"visualizeAudioWaveform": moejs.NativeFunc(vm.jsVisualizeAudioWaveform),
		"registerGeometry3D":     moejs.NativeFunc(vm.jsRegisterGeometry3D),
		"buildGeometry3D":        moejs.NativeFunc(vm.jsBuildGeometry3D),
		"readGeometry3D":         moejs.NativeFunc(vm.jsReadGeometry3D),
		"mergeGeometries3D":      moejs.NativeFunc(vm.jsMergeGeometries3D),
		"computeNormals3D":       moejs.NativeFunc(vm.jsComputeNormals3D),
		"composeMatrices3D":      moejs.NativeFunc(vm.jsComposeMatrices3D),
		"evalCatmullRom3D":       moejs.NativeFunc(vm.jsEvalCatmullRom3D),
	}
}

func (vm *workerVM) jsUseAssets(r *engine.Realm, _ engine.Value, _ []engine.Value) (engine.Value, error) {
	if vm.assetsVal.IsNullish() {
		return engine.ObjectValue(r.NewObject()), nil
	}
	return vm.assetsVal, nil
}

func (vm *workerVM) jsUseContext(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	id := int64(argNum(r, args, 0, 0))
	for i := len(vm.contextStack) - 1; i >= 0; i-- {
		if vm.contextStack[i].id == id {
			return vm.contextStack[i].val, nil
		}
	}
	return moejs.Arg(args, 1), nil
}

func (vm *workerVM) jsGetInputProps(r *engine.Realm, _ engine.Value, _ []engine.Value) (engine.Value, error) {
	if !vm.propsVal.IsNullish() {
		return vm.propsVal, nil
	}
	if raw, _ := vm.eng.currentProps(); len(raw) > 0 {
		if pv, err := vm.rt.ParseJSON(raw); err == nil {
			return pv, nil
		}
	}
	return engine.ObjectValue(r.NewObject()), nil
}

func (vm *workerVM) jsGetStaticFiles(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	absRoot, err := filepath.Abs(vm.eng.assets.rootDir)
	if err != nil {
		return moejs.Undefined(), err
	}
	scanRoot := absRoot
	if subDir := strings.TrimSpace(argStr(r, args, 0, "")); subDir != "" {
		scanRoot = filepath.Clean(filepath.Join(absRoot, filepath.FromSlash(subDir)))
		rel, err := filepath.Rel(absRoot, scanRoot)
		if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return moejs.Undefined(), fmt.Errorf("getStaticFiles(%q): path escapes project root", subDir)
		}
	} else if info, err := os.Stat(filepath.Join(absRoot, "public")); err == nil && info.IsDir() {
		scanRoot = filepath.Join(absRoot, "public")
	}

	var out []map[string]any
	_ = filepath.WalkDir(scanRoot, func(p string, d fs.DirEntry, werr error) error {
		if werr != nil || p == scanRoot {
			return nil
		}
		if name := d.Name(); strings.HasPrefix(name, ".") || (d.IsDir() && name == "node_modules") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		relScan, e1 := filepath.Rel(scanRoot, p)
		relRoot, e2 := filepath.Rel(absRoot, p)
		if e1 != nil || e2 != nil {
			return nil
		}
		var sz int64
		if fi, err := d.Info(); !d.IsDir() && err == nil {
			sz = fi.Size()
		}
		out = append(out, map[string]any{
			"name":        filepath.ToSlash(relScan),
			"src":         "./" + filepath.ToSlash(relRoot),
			"size":        sz,
			"isFile":      !d.IsDir(),
			"isDirectory": d.IsDir(),
		})
		return nil
	})
	slices.SortFunc(out, func(a, b map[string]any) int {
		return cmp.Compare(a["name"].(string), b["name"].(string))
	})
	return vm.rt.FromGo(out)
}

func (vm *workerVM) jsCancelRender(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	msg := "cancelled"
	if a0 := moejs.Arg(args, 0); !a0.IsNullish() {
		if a0.IsObject() {
			if m, ok := propString(r, a0.AsObject(), engine.InternKey("message")); ok && m != "" {
				msg = m
			}
		} else if s, err := r.ToString(a0); err == nil && s.GoString() != "" {
			msg = s.GoString()
		}
	}
	err := fmt.Errorf("render cancelled: %s", msg)
	vm.eng.recordErr(err)
	return moejs.Undefined(), err
}

var prefetchExtKind = map[string]string{
	".gif": "gif",
	".wav": "audio", ".mp3": "audio", ".ogg": "audio", ".flac": "audio", ".m4a": "audio", ".aac": "audio",
	".mp4": "video", ".mov": "video", ".webm": "video", ".mkv": "video", ".avi": "video", ".m4v": "video",
}

func (vm *workerVM) jsPrefetch(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	src := argStr(r, args, 0, "")
	if src == "" {
		return moejs.Undefined(), errors.New("prefetch() requires a non-empty src path or URL")
	}
	kind := ""
	muted := false
	if a1 := moejs.Arg(args, 1); a1.IsObject() {
		o := a1.AsObject()
		kind = strings.ToLower(strings.TrimSpace(propStrOr(r, o, "kind", "")))
		muted = propBoolOr(r, o, "muted", false)
	}
	if kind != "image" && kind != "audio" && kind != "video" && kind != "gif" {
		cleanPath, _, _ := strings.Cut(src, "?")
		if kind = prefetchExtKind[strings.ToLower(filepath.Ext(cleanPath))]; kind == "" {
			kind = "image"
		}
	}

	id, loadErr := vm.eng.assets.LoadCached(kind, src, VideoOptions{FPS: vm.eng.spec.FPS, NoAudio: muted})
	if loadErr == nil && kind == "video" {
		if vc, ok := vm.eng.assets.Video(id); ok {
			vc.StartPrewarm()
		}
	}

	fields := map[string]engine.Value{
		"src":   moejs.String(src),
		"kind":  moejs.String(kind),
		"ready": moejs.Bool(loadErr == nil),
	}
	if loadErr != nil {
		fields["error"] = moejs.String(loadErr.Error())
	}
	return newJSObj(r, fields), nil
}

func (vm *workerVM) jsMeasureText(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	strVal, err := r.ToString(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	size := argF32(r, args, 1, 16)
	if size <= 0 {
		size = 16
	}
	weight := int(argNum(r, args, 2, 400))
	if weight <= 0 {
		weight = 400
	}
	w, h := amcanvas.MeasureTextCached(strVal.GoString(), argStr(r, args, 4, ""), size, weight, moejs.Arg(args, 3).IsTrue())
	obj := r.NewObject()
	_ = obj.SetProp(r, keyWidth, moejs.Number(float64(w)))
	_ = obj.SetProp(r, keyHeight, moejs.Number(float64(h)))
	return engine.ObjectValue(obj), nil
}

func (vm *workerVM) jsUseFrame(r *engine.Realm, _ engine.Value, _ []engine.Value) (engine.Value, error) {
	f, ok := vm.currentFrame()
	if !ok {
		return moejs.Undefined(), errors.New("useFrame() can only be called inside render()")
	}
	obj := r.NewObject()
	_ = obj.SetProp(r, keyIndex, moejs.Int(int64(f.Index())))
	_ = obj.SetProp(r, keyExact, moejs.Number(f.Exact()))
	_ = obj.SetProp(r, keyCount, moejs.Int(int64(f.Count)))
	_ = obj.SetProp(r, keyFPS, moejs.Number(f.FPS))
	_ = obj.SetProp(r, keySeconds, moejs.Number(f.Seconds()))
	_ = obj.SetProp(r, keyProgress, moejs.Number(f.Progress()))
	_ = obj.SetProp(r, keyTimeMs, moejs.Number(float64(f.Time())/float64(time.Millisecond)))
	return engine.ObjectValue(obj), nil
}

func (vm *workerVM) jsUseVideoConfig(r *engine.Realm, _ engine.Value, _ []engine.Value) (engine.Value, error) {
	s := vm.eng.spec
	obj := r.NewObject()
	_ = obj.SetProp(r, keyAssetID, moejs.String(s.ID))
	_ = obj.SetProp(r, keyWidth, moejs.Int(int64(s.Width)))
	_ = obj.SetProp(r, keyHeight, moejs.Int(int64(s.Height)))
	_ = obj.SetProp(r, keyFPS, moejs.Number(s.FPS))
	_ = obj.SetProp(r, keyDurationInFrames, moejs.Int(int64(s.Frames)))
	_ = obj.SetProp(r, keyScale, moejs.Number(float64(s.Scale)))
	return engine.ObjectValue(obj), nil
}

func parseInterpEase(r *engine.Realm, o *engine.Object) hk.Easing {
	if ev, ok := propVal(r, o, keyEasing); ok {
		e, _ := parseEasingVal(r, ev)
		return e
	}
	if ev, ok := propVal(r, o, keyEase); ok {
		e, _ := parseEasingVal(r, ev)
		return e
	}
	return nil
}

func (vm *workerVM) jsInterpolate(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	x, err := r.ToNumber(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	inRange, err := jsFloatSlice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("interpolate inputRange: %w", err)
	}
	outRange, err := jsFloatSlice(r, moejs.Arg(args, 2))
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("interpolate outputRange: %w", err)
	}
	if len(inRange) < 2 || len(inRange) != len(outRange) {
		return moejs.Undefined(), errors.New("interpolate requires inputRange and outputRange of equal length >= 2")
	}

	var opt hk.Interpolation
	if oVal := moejs.Arg(args, 3); oVal.IsObject() {
		oObj := oVal.AsObject()
		opt.Easing = parseInterpEase(r, oObj)
		if s, ok := propString(r, oObj, keyExtrapolate); ok {
			ex := parseExtrapolate(s)
			opt.Left, opt.Right = ex, ex
		}
		if s, ok := propString(r, oObj, keyExtrapolateLeft); ok {
			opt.Left = parseExtrapolate(s)
		}
		if s, ok := propString(r, oObj, keyExtrapolateRight); ok {
			opt.Right = parseExtrapolate(s)
		}
	}
	return moejs.Number(hk.Interpolate(x, inRange, outRange, opt)), nil
}

func (vm *workerVM) jsInterpolateColor(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	x, err := r.ToNumber(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	inRange, err := jsFloatSlice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("interpolateColor inputRange: %w", err)
	}
	colorStrs, err := jsStringSlice(r, moejs.Arg(args, 2))
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("interpolateColor outputColors: %w", err)
	}
	if len(inRange) < 2 || len(inRange) != len(colorStrs) {
		return moejs.Undefined(), errors.New("interpolateColor requires inputRange and outputColors of equal length >= 2")
	}
	colors := make([]hk.Color, len(colorStrs))
	for i, s := range colorStrs {
		c, err := parseColor(s)
		if err != nil {
			return moejs.Undefined(), fmt.Errorf("interpolateColor[%d]: %w", i, err)
		}
		colors[i] = c
	}

	var ease hk.Easing
	useOklab := false
	if oVal := moejs.Arg(args, 3); oVal.IsObject() {
		oObj := oVal.AsObject()
		ease = parseInterpEase(r, oObj)
		useOklab, _ = propBool(r, oObj, keyOklab)
	}

	var out hk.Color
	if !useOklab {
		out = hk.InterpolateColor(x, inRange, colors, hk.Interpolation{Easing: ease})
	} else {
		idx := make([]float64, len(inRange))
		for i := range idx {
			idx[i] = float64(i)
		}
		p := hk.Interpolate(x, inRange, idx, hk.Interpolation{Easing: ease})
		i := max(0, min(int(p), len(colors)-2))
		out = colors[i].MixOklab(colors[i+1], float32(p-float64(i)))
	}
	return moejs.String(formatColor(out)), nil
}

func (vm *workerVM) jsSpring(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	frameVal, fps := 0.0, vm.eng.spec.FPS
	if fps <= 0 {
		fps = 30
	}
	if f, ok := vm.currentFrame(); ok {
		frameVal = f.Exact()
		if f.FPS > 0 {
			fps = f.FPS
		}
	}
	sp, from, to := hk.Snappy, 0.0, 1.0
	if oVal := moejs.Arg(args, 0); oVal.IsObject() {
		o := oVal.AsObject()
		if v, ok := propFloat(r, o, keyFrame); ok {
			frameVal = v
		}
		if v, ok := propFloat(r, o, keyFPS); ok && v > 0 {
			fps = v
		}
		sp = parseSpringObj(r, o, sp)
		if v, ok := propFloat(r, o, keyFrom); ok {
			from = v
		}
		if v, ok := propFloat(r, o, keyTo); ok {
			to = v
		}
	} else if oVal.IsString() {
		sp = presetSpring(oVal.AsString().GoString())
	}
	if frameVal <= 0 {
		return moejs.Number(from), nil
	}
	p := sp.Progress(time.Duration(math.Round(frameVal * float64(time.Second) / fps)))
	return moejs.Number(from + (to-from)*p), nil
}

func (vm *workerVM) jsSpringIn(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	f, ok := vm.currentFrame()
	if !ok {
		return moejs.Undefined(), errors.New("springIn() can only be called inside render()")
	}
	frames, err := r.ToNumber(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	sp := hk.Snappy
	if oVal := moejs.Arg(args, 1); oVal.IsObject() {
		sp = parseSpringObj(r, oVal.AsObject(), sp)
	} else if oVal.IsString() {
		sp = presetSpring(oVal.AsString().GoString())
	}
	return moejs.Number(f.SpringIn(sp, int(math.Round(frames)))), nil
}

func (vm *workerVM) jsAudio(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	soundArg := moejs.Arg(args, 0)
	if soundArg.IsNullish() {
		return moejs.Undefined(), nil
	}
	var id int64
	if soundArg.IsString() {
		pathStr := soundArg.AsString().GoString()
		if pathStr == "" {
			return moejs.Undefined(), nil
		}
		var err error
		if id, err = vm.eng.assets.LoadSoundCached(pathStr); err != nil {
			return moejs.Undefined(), err
		}
	} else {
		var ok bool
		id, ok = extractAssetID(r, soundArg, "sound")
		if !ok {
			return moejs.Undefined(), errors.New("audio() expects a sound handle or file path/URL")
		}
	}
	var optsObj *engine.Object
	var optsVal engine.Value
	if oVal := moejs.Arg(args, 1); oVal.IsObject() {
		optsObj, optsVal = oVal.AsObject(), oVal
	}
	if err := vm.emitAudioCue(r, id, optsObj, optsVal); err != nil {
		return moejs.Undefined(), err
	}
	return moejs.Undefined(), nil
}

func (vm *workerVM) emitAudioCue(r *engine.Realm, id int64, o *engine.Object, oVal engine.Value) error {
	if vm.muteAudio {
		return nil
	}
	f, ok := vm.currentFrame()
	if !ok {
		return errors.New("audio() can only be called inside render()")
	}
	s, ok := vm.eng.assets.Sound(id)
	if !ok {
		return fmt.Errorf("audio(): unknown sound handle %d", id)
	}

	fps := f.FPS
	if fps <= 0 {
		fps = 30
	}
	vol, startSec, endSec, playbackRate, loop := 1.0, 0.0, 0.0, 1.0, false
	var bus string
	var duck *audioDuckSpec

	if o != nil {
		if propBoolOr(r, o, "muted", false) {
			return nil
		}
		if vVal, ok := propVal(r, o, keyVolume); ok {
			if engine.IsCallable(vVal) {
				res, err := vm.rt.CallFunction(vVal, oVal, moejs.Int(int64(f.Index())))
				if err != nil {
					return fmt.Errorf("audio() volume callback: %w", err)
				}
				vVal = res
			}
			if vf, err := r.ToNumber(vVal); err == nil && !math.IsNaN(vf) {
				vol = max(0, vf)
			}
		}
		for _, opt := range [...]struct {
			k   string
			div float64
		}{{"trimBefore", fps}, {"startFrom", fps}, {"startMs", 1000}, {"startSeconds", 1}} {
			if v := propFloatOr(r, o, opt.k, 0); v > 0 {
				startSec = v / opt.div
				break
			}
		}
		for _, opt := range [...]struct {
			k   string
			div float64
		}{{"trimAfter", fps}, {"endAt", fps}, {"endSeconds", 1}} {
			if v := propFloatOr(r, o, opt.k, 0); v > 0 {
				endSec = v / opt.div
				break
			}
		}
		if v := propFloatOr(r, o, "playbackRate", 0); v > 0 {
			playbackRate = v
		}
		loop, _ = propBool(r, o, keyLoop)
		if b, ok := propString(r, o, keyBus); ok {
			bus = strings.TrimSpace(b)
		}
		if dVal, ok := propVal(r, o, keyDuck); ok {
			parsed, err := parseAudioDuckSpec(r, dVal)
			if err != nil {
				return err
			}
			duck = parsed
		}
	}
	if vm.audioCollector != nil {
		vm.audioCollector.record(audioCue{
			soundID: id, origin: vm.rootFrameIdx - f.Index(),
			startSec: startSec, endSec: endSec, playbackRate: playbackRate, volume: vol, loop: loop,
			bus: bus, duck: duck,
		})
		return nil
	}
	f.Audio(s, hk.AudioOptions{
		Volume: vol, Start: time.Duration(startSec * float64(time.Second)), Loop: loop,
	})
	return nil
}

func parseAudioDuckSpec(r *engine.Realm, v engine.Value) (*audioDuckSpec, error) {
	if v.IsNullish() || (v.IsBool() && !v.IsTrue()) {
		return nil, nil
	}
	if v.IsString() {
		name := strings.TrimSpace(v.AsString().GoString())
		if name == "" {
			return nil, nil
		}
		return &audioDuckSpec{By: []string{name}}, nil
	}
	if !v.IsObject() {
		return nil, fmt.Errorf("audio() duck option must be a bus name, string array, or options object")
	}
	o := v.AsObject()
	// Array shorthand: duck={["voice", "sfx"]}
	if _, hasBy := propVal(r, o, engine.InternKey("by")); !hasBy {
		if _, hasLen := propVal(r, o, engine.InternKey("length")); hasLen {
			list, err := jsStringSlice(r, v)
			if err != nil {
				return nil, fmt.Errorf("audio() duck bus list: %w", err)
			}
			by := cleanBusList(list)
			if len(by) == 0 {
				return nil, nil
			}
			return &audioDuckSpec{By: by}, nil
		}
		return nil, fmt.Errorf("audio() duck options require `by` (bus name or string[])")
	}

	byVal, _ := propVal(r, o, engine.InternKey("by"))
	var by []string
	if byVal.IsString() {
		by = cleanBusList([]string{byVal.AsString().GoString()})
	} else if byVal.IsObject() {
		list, err := jsStringSlice(r, byVal)
		if err != nil {
			return nil, fmt.Errorf("audio() duck.by: %w", err)
		}
		by = cleanBusList(list)
	}
	if len(by) == 0 {
		return nil, nil
	}
	cfg := parseDuckConfigObj(r, o)
	return &audioDuckSpec{By: by, Config: cfg}, nil
}

func cleanBusList(raw []string) []string {
	out := make([]string, 0, len(raw))
	for _, s := range raw {
		s = strings.TrimSpace(s)
		if s != "" && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

func parseDuckConfigObj(r *engine.Realm, o *engine.Object) amaudio.DuckConfig {
	var cfg amaudio.DuckConfig
	if o == nil {
		return cfg
	}
	if v, ok := propFloat(r, o, keyGain); ok {
		cfg.Gain, cfg.HasGain = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("gainDb")); ok {
		cfg.GainDb, cfg.HasGainDb = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("thresholdDb")); ok {
		cfg.ThresholdDb, cfg.HasThresholdDb = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("kneeDb")); ok {
		cfg.KneeDb, cfg.HasKneeDb = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("attackMs")); ok {
		cfg.AttackMs, cfg.HasAttackMs = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("holdMs")); ok {
		cfg.HoldMs, cfg.HasHoldMs = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("releaseMs")); ok {
		cfg.ReleaseMs, cfg.HasReleaseMs = v, true
	}
	if v, ok := propFloat(r, o, engine.InternKey("lookaheadMs")); ok {
		cfg.LookaheadMs, cfg.HasLookaheadMs = v, true
	}
	if cVal, ok := propVal(r, o, engine.InternKey("carve")); ok {
		if cVal.IsBool() {
			cfg.Carve = cVal.IsTrue()
		} else if cVal.IsObject() {
			co := cVal.AsObject()
			cfg.Carve = true
			if v, ok := propFloat(r, co, engine.InternKey("freqHz")); ok {
				cfg.CarveFreqHz = v
			}
			if v, ok := propFloat(r, co, engine.InternKey("q")); ok {
				cfg.CarveQ = v
			}
			if v, ok := propFloat(r, co, engine.InternKey("gainDb")); ok {
				cfg.CarveGainDb, cfg.HasCarveGain = v, true
			}
		}
	}
	return cfg
}

// jsRandom implements a deterministic seeded PRNG (FNV-1a -> SplitMix64) in [0, 1),
// ensuring parallel workers stay identical.
func (vm *workerVM) jsRandom(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	seed := "default"
	if seedArg := moejs.Arg(args, 0); !seedArg.IsUndefined() {
		s, err := r.ToString(seedArg)
		if err != nil {
			return moejs.Undefined(), err
		}
		seed = s.GoString()
	}
	return moejs.Number(curve.HashFloat64(seed)), nil
}

func extractAssetID(r *engine.Realm, v engine.Value, wantKind string) (int64, bool) {
	kind, id, ok := extractAssetHandle(r, v)
	return id, ok && kind == wantKind
}

func parseExtrapolate(s string) hk.Extrapolate {
	switch s {
	case "extend":
		return hk.Extend
	case "identity":
		return hk.IdentityExtrapolate
	default:
		return hk.Clamp
	}
}

func (vm *workerVM) jsRasterizeGlyph(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	chStr, err := r.ToString(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	size := int(argNum(r, args, 1, 12) + 0.5)
	if size <= 0 {
		size = 12
	}
	thresh := uint8(105)
	if n := argNum(r, args, 3, 105); n > 0 && n <= 255 {
		thresh = uint8(n)
	}
	gm := amcanvas.RasterizeGlyph(chStr.GoString(), size, argStr(r, args, 2, ""), thresh)
	ab, err := r.NewArrayBuffer(append([]byte(nil), gm.Mask...))
	if err != nil {
		return moejs.Undefined(), err
	}
	return newJSObj(r, map[string]engine.Value{
		"w": moejs.Int(int64(gm.W)), "h": moejs.Int(int64(gm.H)),
		"adv": moejs.Int(int64(gm.Adv)), "minY": moejs.Int(int64(gm.MinY)), "maxY": moejs.Int(int64(gm.MaxY)),
		"maskBuffer": engine.ObjectValue(ab),
	}), nil
}
