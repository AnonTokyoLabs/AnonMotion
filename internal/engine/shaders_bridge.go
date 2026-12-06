package engine

import (
	"fmt"
	"strings"

	amshader "github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/plugins/glass"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

var (
	keyShader       = engine.InternKey("shader")
	keyRadius       = engine.InternKey("radius")
	keyBackdropBlur = engine.InternKey("backdropBlur")
	keyUniforms     = engine.InternKey("uniforms")
	keyImages       = engine.InternKey("images")
	keyEffects      = engine.InternKey("effects")
)

func extractAssetHandle(r *engine.Realm, v engine.Value) (string, int64, bool) {
	if !v.IsObject() {
		return "", 0, false
	}
	o := v.AsObject()
	kind, ok1 := propString(r, o, keyAssetKind)
	id, ok2 := propInt(r, o, keyAssetID)
	if !ok1 || !ok2 {
		return "", 0, false
	}
	return kind, int64(id), true
}

func iterOrderedMap(m map[string]any, mapKey, orderKey string, fn func(k string, v any)) {
	sub, ok := m[mapKey].(map[string]any)
	if !ok {
		return
	}
	if order, ok := m[orderKey].([]any); ok && len(order) > 0 {
		for _, kAny := range order {
			if k, ok := asString(kAny); ok {
				fn(k, sub[k])
			}
		}
		return
	}
	for k, v := range sub {
		fn(k, v)
	}
}

func (vm *workerVM) jsCompileTSShader(_ *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	raw, err := vm.rt.ToGo(moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), fmt.Errorf("compileTSShader: %w", err)
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return moejs.Undefined(), fmt.Errorf("compileTSShader: expected definition object")
	}
	spec := amshader.Spec{}
	spec.EntryKind, _ = asString(m["entryKind"])
	spec.EntrySource, _ = asString(m["entrySource"])
	iterOrderedMap(m, "uniforms", "uniformOrder", func(k string, v any) {
		if s, ok := asString(v); ok {
			spec.Uniforms = append(spec.Uniforms, amshader.NamedType{Name: k, Type: s})
		}
	})
	iterOrderedMap(m, "consts", "constOrder", func(k string, v any) {
		spec.Consts = append(spec.Consts, amshader.ConstDef{Name: k, Value: v})
	})
	if hList, ok := m["helpers"].([]any); ok {
		for _, item := range hList {
			hm, ok := item.(map[string]any)
			if !ok {
				continue
			}
			hd := amshader.HelperDef{}
			hd.Name, _ = asString(hm["name"])
			hd.Returns, _ = asString(hm["returns"])
			hd.Source, _ = asString(hm["source"])
			if ps, ok := hm["params"].([]any); ok {
				for _, pAny := range ps {
					if pair, ok := pAny.([]any); ok && len(pair) >= 2 {
						pn, _ := asString(pair[0])
						pt, _ := asString(pair[1])
						hd.Params = append(hd.Params, amshader.NamedType{Name: pn, Type: pt})
					}
				}
			}
			spec.Helpers = append(spec.Helpers, hd)
		}
	}
	kage, err := amshader.CompileToKage(spec)
	if err != nil {
		return moejs.Undefined(), err
	}
	return moejs.String(kage), nil
}

func initUniforms(vm *workerVM) map[string]any {
	u := map[string]any{}
	if f, ok := vm.currentFrame(); ok {
		u["Time"] = float32(f.Seconds())
	}
	return u
}

func mergeUniforms(dst map[string]any, src any) {
	if m, ok := src.(map[string]any); ok {
		for k, v := range m {
			dst[k] = coerceUniform(v)
		}
	}
}

func parsePoint2(v any) ui.Point {
	if mo, ok := v.([]any); ok && len(mo) >= 2 {
		mx, _ := asFloat(mo[0])
		my, _ := asFloat(mo[1])
		return ui.Point{X: float32(mx), Y: float32(my)}
	}
	return ui.Point{}
}

func lookupShaderAsset(vm *workerVM, id int64, ctx string) (*shader.Shader, error) {
	sh, found := vm.eng.assets.Shader(id)
	if !found {
		return nil, fmt.Errorf("%s: unknown custom shader handle #%d", ctx, id)
	}
	return sh, nil
}

// buildShaderFillElement mounts a full-GPU procedural shader box.
func (vm *workerVM) buildShaderFillElement(r *engine.Realm, c *ui.Context, propsObj *engine.Object) (ui.Element, error) {
	el := ui.Box(c)
	if vm.audioOnly || propsObj == nil {
		return el, nil
	}
	var s *shader.Shader
	if sv, ok := propVal(r, propsObj, keyShader); ok && sv.IsObject() {
		if kind, id, ok := extractAssetHandle(r, sv); ok && kind == "shader" {
			var err error
			if s, err = lookupShaderAsset(vm, id, "<ShaderFill>"); err != nil {
				return el, err
			}
		}
	}
	if s == nil {
		return el, fmt.Errorf("<ShaderFill>: requires a shader prop from assets.shader(...)")
	}

	uniforms := initUniforms(vm)
	radius, _ := propFloat(r, propsObj, keyRadius)
	backdropBlur, _ := propFloat(r, propsObj, keyBackdropBlur)
	if uv, ok := propVal(r, propsObj, keyUniforms); ok && uv.IsObject() {
		if raw, err := vm.rt.ToGo(uv); err == nil {
			mergeUniforms(uniforms, raw)
		}
	}

	var imgs [4]*ui.Bitmap
	if iv, ok := propVal(r, propsObj, keyImages); ok && iv.IsObject() {
		arrObj := iv.AsObject()
		n, _ := r.LengthOfArrayLike(arrObj)
		for i := int64(0); i < n && i < 4; i++ {
			if elem, err := arrObj.Get(r, engine.IndexKey(uint32(i)), iv); err == nil {
				if kind, id, ok := extractAssetHandle(r, elem); ok && kind == "image" {
					if bmp, found := vm.eng.assets.Image(id); found {
						imgs[i] = bmp
					}
				}
			}
		}
	}
	opts := shader.Options{Uniforms: uniforms, Images: imgs, Radius: float32(radius), BackdropBlur: float32(backdropBlur)}
	el.Draw(func(p *ui.Painter, rect ui.Rect) { s.Draw(p, rect, opts) })
	return el, nil
}

func applyEffectProp(vm *workerVM, el ui.Element, ev engine.Value) error {
	raw, err := vm.rt.ToGo(ev)
	if err != nil {
		return err
	}
	if fx, ok, err := buildUIEffect(vm, raw); err != nil || !ok {
		return err
	} else {
		el.Effect(fx)
		return nil
	}
}

func buildUIEffect(vm *workerVM, raw any) (ui.Effect, bool, error) {
	m, ok := raw.(map[string]any)
	if !ok {
		return nil, false, nil
	}
	if en, ok := m["enabled"].(bool); ok && !en {
		return nil, false, nil
	}
	uniforms := initUniforms(vm)
	maxOffset := parsePoint2(m["maxOffset"])
	mergeUniforms(uniforms, m["uniforms"])

	var fx *shader.Shader
	if isFx, _ := m["__amEffect"].(bool); isFx {
		kageSrc, _ := asString(m["kage"])
		if kageSrc == "" {
			return nil, false, nil
		}
		var err error
		if fx, err = amshader.GetCachedDynamic(kageSrc); err != nil {
			return nil, false, err
		}
	} else if shMap, ok := m["shader"].(map[string]any); ok {
		if kind, _ := asString(shMap["__amAsset"]); kind == "shader" {
			if id, ok := asInt(shMap["id"]); ok {
				var err error
				if fx, err = lookupShaderAsset(vm, int64(id), "effect"); err != nil {
					return nil, false, err
				}
			}
		}
		for k, v := range m {
			if k != "shader" && k != "uniforms" && k != "maxOffset" && k != "enabled" {
				uniforms[k] = coerceUniform(v)
			}
		}
	}
	if fx == nil {
		return nil, false, nil
	}

	var out ui.Effect
	var effectErr error
	func() {
		defer func() {
			if rec := recover(); rec != nil {
				effectErr = fmt.Errorf("effect: %v", rec)
			}
		}()
		out = fx.Effect(shader.Options{Uniforms: uniforms, MaxSampleOffset: maxOffset})
	}()
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

type rawEffectStage struct {
	kageSrc   string
	uniforms  map[string]any
	maxOffset ui.Point
	kind      amshader.EffectEntryKind
	canFuse   bool
}

func parseRawEffectStage(vm *workerVM, raw any) (rawEffectStage, bool) {
	m, ok := raw.(map[string]any)
	if !ok {
		return rawEffectStage{}, false
	}
	if en, ok := m["enabled"].(bool); ok && !en {
		return rawEffectStage{}, false
	}
	isFx, _ := m["__amEffect"].(bool)
	if !isFx {
		return rawEffectStage{}, false
	}
	kageSrc, _ := asString(m["kage"])
	if kageSrc == "" {
		return rawEffectStage{}, false
	}
	kind, canFuse := amshader.InspectEffectSource(kageSrc)
	if !canFuse {
		return rawEffectStage{}, false
	}
	uniforms := initUniforms(vm)
	mergeUniforms(uniforms, m["uniforms"])
	return rawEffectStage{
		kageSrc:   kageSrc,
		uniforms:  uniforms,
		maxOffset: parsePoint2(m["maxOffset"]),
		kind:      kind,
		canFuse:   true,
	}, true
}

func buildFusedUIEffect(stages []rawEffectStage) (ui.Effect, bool, error) {
	sources := make([]string, len(stages))
	for i, st := range stages {
		sources[i] = st.kageSrc
	}
	sh, uniformMaps, err := amshader.FuseEffects(sources)
	if err != nil {
		return nil, false, err
	}
	mergedUniforms := make(map[string]any, len(stages)*4)
	for i, st := range stages {
		uMap := uniformMaps[i]
		for k, v := range st.uniforms {
			if renamed, ok := uMap[k]; ok {
				mergedUniforms[renamed] = v
			}
		}
	}
	var out ui.Effect
	var effectErr error
	func() {
		defer func() {
			if rec := recover(); rec != nil {
				effectErr = fmt.Errorf("fused effect: %v", rec)
			}
		}()
		out = sh.Effect(shader.Options{Uniforms: mergedUniforms, MaxSampleOffset: stages[0].maxOffset})
	}()
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

func collectEffectsProp(vm *workerVM, propsObj *engine.Object) ([]ui.Effect, error) {
	if propsObj == nil {
		return nil, nil
	}
	ev, ok := propVal(vm.rt.Realm(), propsObj, keyEffects)
	if !ok || ev.IsNullish() {
		return nil, nil
	}
	raw, err := vm.rt.ToGo(ev)
	if err != nil {
		return nil, err
	}
	items, ok := raw.([]any)
	if !ok {
		items = []any{raw}
	}
	if len(items) == 0 {
		return nil, nil
	}
	if len(items) == 1 {
		fx, has, err := buildUIEffect(vm, items[0])
		if err != nil || !has {
			return nil, err
		}
		return []ui.Effect{fx}, nil
	}

	out := make([]ui.Effect, 0, len(items))
	var pending []rawEffectStage
	flushPending := func() error {
		if len(pending) == 0 {
			return nil
		}
		if len(pending) == 1 {
			st := pending[0]
			sh, err := amshader.GetCachedDynamic(st.kageSrc)
			if err != nil {
				return err
			}
			var fx ui.Effect
			var effectErr error
			func() {
				defer func() {
					if rec := recover(); rec != nil {
						effectErr = fmt.Errorf("effect: %v", rec)
					}
				}()
				fx = sh.Effect(shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset})
			}()
			if effectErr != nil {
				return effectErr
			}
			out = append(out, fx)
			pending = pending[:0]
			return nil
		}
		fx, has, err := buildFusedUIEffect(pending)
		if err != nil {
			for _, st := range pending {
				sh, gerr := amshader.GetCachedDynamic(st.kageSrc)
				if gerr != nil {
					return gerr
				}
				out = append(out, sh.Effect(shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset}))
			}
			pending = pending[:0]
			return nil
		}
		if has {
			out = append(out, fx)
		}
		pending = pending[:0]
		return nil
	}

	for _, item := range items {
		st, fusible := parseRawEffectStage(vm, item)
		if !fusible {
			if err := flushPending(); err != nil {
				return nil, err
			}
			fx, has, err := buildUIEffect(vm, item)
			if err != nil {
				return nil, err
			}
			if has {
				out = append(out, fx)
			}
			continue
		}
		if len(pending) > 0 && st.kind != amshader.EffectKindColor {
			if err := flushPending(); err != nil {
				return nil, err
			}
		}
		pending = append(pending, st)
	}
	if err := flushPending(); err != nil {
		return nil, err
	}
	return out, nil
}

func applyGlassProp(vm *workerVM, el ui.Element, gv engine.Value) error {
	if gv.IsFalse() || gv.IsNullish() {
		return nil
	}
	g := glass.Glass{}
	if gv.IsString() {
		if strings.EqualFold(gv.AsString().GoString(), "clear") {
			g.Style = glass.Clear
		}
	} else if gv.IsObject() {
		raw, err := vm.rt.ToGo(gv)
		if err != nil {
			return err
		}
		if m, ok := raw.(map[string]any); ok {
			if st, ok := asString(m["style"]); ok && strings.EqualFold(st, "clear") {
				g.Style = glass.Clear
			}
			if cs, ok := asString(m["tint"]); ok && cs != "" {
				if col, err := parseColor(cs); err == nil {
					g.Tint = col
				}
			}
			if cl, ok := asFloat(m["clarity"]); ok {
				g.Clarity = float32(cl)
			}
		}
	}
	el.Material(g)
	return nil
}

func applyBackdropBlurProp(r *engine.Realm, el ui.Element, v engine.Value) {
	if n, err := r.ToNumber(v); err == nil && n > 0 {
		el.Material(glass.Blur{Radius: float32(n)})
	}
}

func coerceUniform(v any) any {
	if f, ok := asFloat(v); ok {
		return float32(f)
	}
	switch x := v.(type) {
	case bool:
		if x {
			return float32(1)
		}
		return float32(0)
	case []any:
		fs := make([]float32, len(x))
		for i, elem := range x {
			f, _ := asFloat(elem)
			fs[i] = float32(f)
		}
		switch len(fs) {
		case 2:
			return [2]float32{fs[0], fs[1]}
		case 3:
			return [3]float32{fs[0], fs[1], fs[2]}
		case 4:
			return [4]float32{fs[0], fs[1], fs[2], fs[3]}
		default:
			return fs
		}
	}
	return v
}
