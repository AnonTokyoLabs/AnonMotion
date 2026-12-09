package engine

import (
	"fmt"
	"math"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amshader "github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/plugins/glass"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

var (
	keyShader        = engine.InternKey("shader")
	keyRadius        = engine.InternKey("radius")
	keyBackdropBlur  = engine.InternKey("backdropBlur")
	keyUniforms      = engine.InternKey("uniforms")
	keyImages        = engine.InternKey("images")
	keyEffects       = engine.InternKey("effects")
	keyGpuMeta       = engine.InternKey("__amGpuMeta")
	keyExt           = engine.InternKey("ext")
	keyShaderName    = engine.InternKey("name")
	keyEnabled       = engine.InternKey("enabled")
	keyMaxOffset     = engine.InternKey("maxOffset")
	keyAmShader      = engine.InternKey("__amShader")
	keyAmEffect      = engine.InternKey("__amEffect")
	keyAmComptime    = engine.InternKey("__amComptime")
	keyAmVec         = engine.InternKey("__amVec")
	keyAmMat         = engine.InternKey("__amMat")
	keyVecV          = engine.InternKey("v")
	keyKage          = engine.InternKey("kage")
	keyImageIds      = engine.InternKey("imageIds")
	keyShaderDescID  = engine.InternKey("__amDescId")
	keyShaderDescGen = engine.InternKey("__amDescGen")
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

// jsRegisterGPUFunc attaches compile-time AST metadata to a `"use gpu"` JS function
// as a non-enumerable property (GC'd with the function, O(1) lookup from Go).
func jsRegisterGPUFunc(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	fn := moejs.Arg(args, 0)
	meta := moejs.Arg(args, 1)
	if fn.IsObject() {
		fn.AsObject().DefineOwnDataFast(r, keyGpuMeta, meta, 0)
	}
	return fn, nil
}

type compiledShaderDesc struct {
	name      string
	kage      string
	isEffect  bool
	enabled   bool
	gen       uint64
	uniforms  map[string]any // already coerced Go uniform values for mygo shader.Options
	imageIDs  [4]int64
	maxOffset ui.Point
}

func (vm *workerVM) registerShaderDesc(cd *compiledShaderDesc) int64 {
	if len(vm.frameStack) > 0 {
		cd.gen = vm.frameShaderGen
		vm.frameShaderDescs = append(vm.frameShaderDescs, cd)
		return int64(len(vm.frameShaderDescs))
	}
	cd.gen = 0
	vm.permShaderDescs = append(vm.permShaderDescs, cd)
	return -int64(len(vm.permShaderDescs))
}

func (vm *workerVM) lookupShaderDesc(v engine.Value) (*compiledShaderDesc, bool) {
	if !v.IsObject() {
		return nil, false
	}
	o := v.AsObject()
	idVal, ok := o.GetOwnDataValue(keyShaderDescID)
	if !ok || !idVal.IsNumber() {
		return nil, false
	}
	id := int(idVal.AsNumber())
	if id > 0 && id <= len(vm.frameShaderDescs) {
		genVal, hasGen := o.GetOwnDataValue(keyShaderDescGen)
		if !hasGen || !genVal.IsNumber() || uint64(genVal.AsNumber()) != vm.frameShaderGen {
			return nil, false
		}
		cd := vm.frameShaderDescs[id-1]
		if cd.gen != vm.frameShaderGen {
			return nil, false
		}
		return cd, true
	}
	if id < 0 && -id <= len(vm.permShaderDescs) {
		return vm.permShaderDescs[-id-1], true
	}
	return nil, false
}

func (vm *workerVM) materializeShaderDesc(o *engine.Object) (*compiledShaderDesc, bool) {
	r := vm.rt.Realm()
	isSh, okSh := propVal(r, o, keyAmShader)
	isFx, okFx := propVal(r, o, keyAmEffect)
	if !(okSh && isSh.IsTrue()) && !(okFx && isFx.IsTrue()) {
		return nil, false
	}
	enabled := true
	if en, ok := propVal(r, o, keyEnabled); ok && en.IsFalse() {
		enabled = false
	}
	kageSrc, _ := propString(r, o, keyKage)
	name, _ := propString(r, o, keyShaderName)
	uniforms := map[string]any{}
	if uv, ok := propVal(r, o, keyUniforms); ok && uv.IsObject() {
		if raw, err := vm.rt.ToGo(uv); err == nil {
			mergeUniforms(uniforms, raw)
		}
	}
	var maxOffset ui.Point
	if mv, ok := propVal(r, o, keyMaxOffset); ok && mv.IsObject() {
		maxOffset = parsePoint2Val(r, mv)
	}
	var imageIDs [4]int64
	if iv, ok := propVal(r, o, keyImageIds); ok && iv.IsObject() {
		arr := iv.AsObject()
		if arr.Class() == engine.ClassArray {
			n := arr.ArrayLength()
			for i := uint32(0); i < n && i < 4; i++ {
				if el, err := arr.GetIndex(r, i); err == nil && el.IsNumber() {
					imageIDs[i] = int64(el.AsNumber())
				}
			}
		}
	}
	return &compiledShaderDesc{
		name:      name,
		kage:      kageSrc,
		isEffect:  okFx && isFx.IsTrue(),
		enabled:   enabled,
		uniforms:  uniforms,
		imageIDs:  imageIDs,
		maxOffset: maxOffset,
	}, true
}

func (vm *workerVM) resolveShaderDesc(v engine.Value) (*compiledShaderDesc, bool) {
	if cd, ok := vm.lookupShaderDesc(v); ok {
		return cd, true
	}
	if !v.IsObject() {
		return nil, false
	}
	return vm.materializeShaderDesc(v.AsObject())
}
func bindImageIDs(vm *workerVM, ids [4]int64, dst *[4]*ui.Bitmap) {
	for i := 0; i < 4; i++ {
		if ids[i] > 0 {
			if bmp, found := vm.eng.assets.Image(ids[i]); found {
				dst[i] = bmp
			}
		}
	}
}

func parsePoint2Val(r *engine.Realm, v engine.Value) ui.Point {
	if !v.IsObject() {
		return ui.Point{}
	}
	o := v.AsObject()
	if o.Class() != engine.ClassArray || o.ArrayLength() < 2 {
		return ui.Point{}
	}
	var x, y float64
	if o.IsDenseArray() {
		elems := o.Elements()
		if len(elems) >= 2 {
			if elems[0].IsNumber() {
				x = elems[0].AsNumber()
			}
			if elems[1].IsNumber() {
				y = elems[1].AsNumber()
			}
		}
	} else {
		if e0, err := o.GetIndex(r, 0); err == nil && e0.IsNumber() {
			x = e0.AsNumber()
		}
		if e1, err := o.GetIndex(r, 1); err == nil && e1.IsNumber() {
			y = e1.AsNumber()
		}
	}
	return ui.Point{X: float32(x), Y: float32(y)}
}

func (vm *workerVM) jsShaderDescPadding(r *engine.Realm, this engine.Value, args []engine.Value) (engine.Value, error) {
	if !this.IsObject() {
		return this, nil
	}
	px := math.Max(0, argNum(r, args, 0, 0))
	py := px
	if len(args) >= 2 && !args[1].IsUndefined() {
		py = math.Max(0, argNum(r, args, 1, 0))
	}
	if cd, ok := vm.lookupShaderDesc(this); ok {
		cd.maxOffset = ui.Point{X: float32(px), Y: float32(py)}
		return this, nil
	}
	if vm.audioOnly || vm.precompOut != nil {
		return this, nil
	}
	arr := r.NewArray(moejs.Number(px), moejs.Number(py))
	_ = this.AsObject().SetProp(r, keyMaxOffset, engine.ObjectValue(arr))
	return this, nil
}

func readFloatSliceProp(r *engine.Realm, o *engine.Object, key engine.PropertyKey) []float64 {
	v, ok := o.GetOwnDataValue(key)
	if !ok {
		v, ok = propVal(r, o, key)
	}
	if !ok || !v.IsObject() {
		return nil
	}
	arr := v.AsObject()
	if arr.Class() != engine.ClassArray {
		return nil
	}
	n := arr.ArrayLength()
	out := make([]float64, n)
	if arr.IsDenseArray() {
		elems := arr.Elements()
		for i := uint32(0); i < n && int(i) < len(elems); i++ {
			if elems[i].IsNumber() {
				out[i] = elems[i].AsNumber()
			}
		}
		return out
	}
	for i := uint32(0); i < n; i++ {
		if el, err := arr.GetIndex(r, i); err == nil && el.IsNumber() {
			out[i] = el.AsNumber()
		}
	}
	return out
}

func isShaderExtFieldObj(r *engine.Realm, v engine.Value) bool {
	if !v.IsObject() {
		return false
	}
	o := v.AsObject()
	if o.Class() == engine.ClassArray {
		return true
	}
	if lv, ok := o.GetOwnDataValue(keyAmVec); ok && lv.IsNumber() {
		return true
	}
	if dv, ok := o.GetOwnDataValue(keyAmMat); ok && dv.IsNumber() {
		return true
	}
	if ct, ok := o.GetOwnDataValue(keyAmComptime); ok && ct.IsTrue() {
		return true
	}
	if kind, _, ok := extractAssetHandle(r, v); ok && kind == "image" {
		return true
	}
	return false
}

func extractExtVal(
	r *engine.Realm,
	v engine.Value,
	seenFns adt.Set[*engine.Object],
	seenObjs map[*engine.Object]int,
	depth int,
) (amshader.ExtVal, bool, error) {
	if v.IsNullish() {
		return amshader.ExtVal{Kind: amshader.ExtNull}, false, nil
	}
	if v.IsNumber() {
		return amshader.ExtVal{Kind: amshader.ExtNumber, Num: v.AsNumber()}, true, nil
	}
	if v.IsBool() {
		return amshader.ExtVal{Kind: amshader.ExtBool, Bool: v.AsBool()}, true, nil
	}
	if !v.IsObject() {
		return amshader.ExtVal{Kind: amshader.ExtNull}, false, nil
	}
	o := v.AsObject()
	if o.IsCallable() {
		metaVal, ok := o.GetOwnDataValue(keyGpuMeta)
		if !ok || !metaVal.IsObject() {
			return amshader.ExtVal{Kind: amshader.ExtNull}, false, nil
		}
		metaObj := metaVal.AsObject()
		astID, _ := propString(r, metaObj, keyAssetID)
		if seenFns.Has(o) {
			return amshader.ExtVal{Kind: amshader.ExtFunc, AstID: astID}, true, nil
		}
		seenFns.Add(o)
		defer seenFns.Delete(o)
		var subExt map[string]amshader.ExtVal
		if extFn, hasExt := metaObj.GetOwnDataValue(keyExt); hasExt && extFn.IsObject() && extFn.AsObject().IsCallable() {
			rawExt, err := r.Call(extFn, moejs.Undefined(), nil)
			if err != nil {
				return amshader.ExtVal{}, false, err
			}
			if rawExt.IsObject() {
				subExt, err = extractExtMap(r, rawExt.AsObject(), seenFns, seenObjs, 0)
				if err != nil {
					return amshader.ExtVal{}, false, err
				}
			}
		}
		return amshader.ExtVal{Kind: amshader.ExtFunc, AstID: astID, Externals: subExt}, true, nil
	}
	if o.Class() == engine.ClassArray {
		n := o.ArrayLength()
		items := make([]amshader.ExtVal, n)
		if o.IsDenseArray() {
			elems := o.Elements()
			for i := uint32(0); i < n && int(i) < len(elems); i++ {
				ev, _, err := extractExtVal(r, elems[i], seenFns, seenObjs, depth+1)
				if err != nil {
					return amshader.ExtVal{}, false, err
				}
				items[i] = ev
			}
			return amshader.ExtVal{Kind: amshader.ExtArray, Items: items}, true, nil
		}
		for i := uint32(0); i < n; i++ {
			elem, err := o.GetIndex(r, i)
			if err != nil {
				return amshader.ExtVal{}, false, err
			}
			ev, _, err := extractExtVal(r, elem, seenFns, seenObjs, depth+1)
			if err != nil {
				return amshader.ExtVal{}, false, err
			}
			items[i] = ev
		}
		return amshader.ExtVal{Kind: amshader.ExtArray, Items: items}, true, nil
	}
	if lv, ok := o.GetOwnDataValue(keyAmVec); ok && lv.IsNumber() {
		lanes := int(lv.AsNumber())
		if lanes >= 2 && lanes <= 4 {
			return amshader.ExtVal{Kind: amshader.ExtVec, Lanes: lanes, Floats: readFloatSliceProp(r, o, keyVecV)}, true, nil
		}
	}
	if dv, ok := o.GetOwnDataValue(keyAmMat); ok && dv.IsNumber() {
		dim := int(dv.AsNumber())
		if dim >= 2 && dim <= 4 {
			return amshader.ExtVal{Kind: amshader.ExtMat, Lanes: dim, Floats: readFloatSliceProp(r, o, keyVecV)}, true, nil
		}
	}
	if ct, ok := o.GetOwnDataValue(keyAmComptime); ok && ct.IsTrue() {
		innerVal, _ := o.GetOwnDataValue(keyVecV)
		inner, _, err := extractExtVal(r, innerVal, seenFns, seenObjs, depth)
		if err != nil {
			return amshader.ExtVal{}, false, err
		}
		return amshader.ExtVal{Kind: amshader.ExtComptime, Inner: &inner}, true, nil
	}
	if kind, id, ok := extractAssetHandle(r, v); ok {
		if kind == "image" {
			return amshader.ExtVal{Kind: amshader.ExtImage, AssetID: id}, true, nil
		}
		return amshader.ExtVal{Kind: amshader.ExtNull}, false, nil
	}
	if depth < 2 {
		if existingID, ok := seenObjs[o]; ok {
			return amshader.ExtVal{Kind: amshader.ExtObjRef, ObjID: existingID}, true, nil
		}
		objID := len(seenObjs) + 1
		seenObjs[o] = objID
		keys := o.OwnEnumerableStringKeys()
		fields := make(map[string]amshader.ExtVal, len(keys))
		for _, k := range keys {
			fv, ok := o.GetOwnDataValue(k)
			if !ok {
				var err error
				fv, err = o.GetProp(r, k)
				if err != nil {
					return amshader.ExtVal{}, false, err
				}
			}
			allowNestedObj := depth+1 < 2 && fv.IsObject() && !fv.AsObject().IsCallable()
			if fv.IsNumber() || fv.IsBool() || isShaderExtFieldObj(r, fv) || allowNestedObj {
				ev, ok, err := extractExtVal(r, fv, seenFns, seenObjs, depth+1)
				if err != nil {
					return amshader.ExtVal{}, false, err
				}
				if ok {
					fields[k.GoString()] = ev
				}
			}
		}
		return amshader.ExtVal{Kind: amshader.ExtObject, ObjID: objID, Fields: fields}, true, nil
	}
	return amshader.ExtVal{Kind: amshader.ExtNull}, false, nil
}

func extractExtMap(
	r *engine.Realm,
	o *engine.Object,
	seenFns adt.Set[*engine.Object],
	seenObjs map[*engine.Object]int,
	depth int,
) (map[string]amshader.ExtVal, error) {
	keys := o.OwnEnumerableStringKeys()
	if len(keys) == 0 {
		return nil, nil
	}
	vals := make([]engine.Value, len(keys))
	for i, k := range keys {
		v, err := o.GetProp(r, k)
		if err != nil {
			return nil, err
		}
		vals[i] = v
	}
	out := make(map[string]amshader.ExtVal, len(keys))
	// Extract non-callable values first so shared plain objects register their canonical root path first.
	for i, k := range keys {
		v := vals[i]
		if v.IsObject() && v.AsObject().IsCallable() {
			continue
		}
		ev, ok, err := extractExtVal(r, v, seenFns, seenObjs, depth)
		if err != nil {
			return nil, err
		}
		if ok {
			out[k.GoString()] = ev
		}
	}
	for i, k := range keys {
		v := vals[i]
		if !v.IsObject() || !v.AsObject().IsCallable() {
			continue
		}
		ev, ok, err := extractExtVal(r, v, seenFns, seenObjs, depth)
		if err != nil {
			return nil, err
		}
		if ok {
			out[k.GoString()] = ev
		}
	}
	return out, nil
}

func uniformGoToJSVal(r *engine.Realm, v any) engine.Value {
	switch x := v.(type) {
	case float32:
		return moejs.Number(float64(x))
	case float64:
		return moejs.Number(x)
	case int:
		return moejs.Int(int64(x))
	case bool:
		return moejs.Bool(x)
	case [2]float32:
		return engine.ObjectValue(r.NewArray(moejs.Number(float64(x[0])), moejs.Number(float64(x[1]))))
	case [3]float32:
		return engine.ObjectValue(r.NewArray(moejs.Number(float64(x[0])), moejs.Number(float64(x[1])), moejs.Number(float64(x[2]))))
	case [4]float32:
		return engine.ObjectValue(r.NewArray(moejs.Number(float64(x[0])), moejs.Number(float64(x[1])), moejs.Number(float64(x[2])), moejs.Number(float64(x[3]))))
	case []float32:
		items := make([]engine.Value, len(x))
		for i, f := range x {
			items[i] = moejs.Number(float64(f))
		}
		return engine.ObjectValue(r.NewArrayFromSlice(items))
	}
	return moejs.Undefined()
}

func (vm *workerVM) getShaderPadFn(r *engine.Realm) *engine.Object {
	if vm.shaderPadFn == nil {
		vm.shaderPadFn = r.NewNativeFunction(moejs.String("padding").AsString(), 2, vm.jsShaderDescPadding)
	}
	return vm.shaderPadFn
}

func (vm *workerVM) jsBuildShader(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	if vm.audioOnly || vm.precompOut != nil {
		if vm.audioDummyShader == nil {
			d := r.NewObject()
			_ = d.SetProp(r, keyPadding, engine.ObjectValue(vm.getShaderPadFn(r)))
			vm.audioDummyShader = d
		}
		return engine.ObjectValue(vm.audioDummyShader), nil
	}
	entryKind := argStr(r, args, 0, "Fragment")
	target := moejs.Arg(args, 1)
	optsVal := moejs.Arg(args, 2)
	var optsObj *engine.Object
	var shaderName string
	enabled := true
	if optsVal.IsObject() {
		optsObj = optsVal.AsObject()
		if n, ok := propString(r, optsObj, keyShaderName); ok && n != "" {
			shaderName = n
		}
		if en, ok := propVal(r, optsObj, keyEnabled); ok && en.IsFalse() {
			enabled = false
		}
	}

	var metaObj *engine.Object
	if target.IsObject() {
		to := target.AsObject()
		if to.IsCallable() {
			if mv, ok := to.GetOwnDataValue(keyGpuMeta); ok && mv.IsObject() {
				metaObj = mv.AsObject()
			}
		} else {
			metaObj = to
		}
	}
	if shaderName == "" && metaObj != nil {
		if n, ok := propString(r, metaObj, keyShaderName); ok && n != "" {
			shaderName = n
		}
	}
	if shaderName == "" {
		shaderName = entryKind
	}

	if !enabled {
		cd := &compiledShaderDesc{
			name:     shaderName,
			isEffect: entryKind != "Fragment",
			enabled:  false,
		}
		descID := vm.registerShaderDesc(cd)
		desc := r.NewObject()
		desc.DefineOwnDataFast(r, keyShaderDescID, moejs.Int(descID), 0)
		if descID > 0 {
			desc.DefineOwnDataFast(r, keyShaderDescGen, moejs.Number(float64(cd.gen)), 0)
		}
		desc.DefineOwnDataFast(r, keyAmShader, moejs.Bool(true), 7)
		desc.DefineOwnDataFast(r, keyAmEffect, moejs.Bool(cd.isEffect), 7)
		desc.DefineOwnDataFast(r, keyShaderName, moejs.String(cd.name), 7)
		desc.DefineOwnDataFast(r, keyEnabled, moejs.Bool(false), 7)
		desc.DefineOwnDataFast(r, keyKage, moejs.String(""), 7)
		desc.DefineOwnDataFast(r, keyPadding, engine.ObjectValue(vm.getShaderPadFn(r)), 7)
		desc.DefineLazyProperty(r, keyUniforms, func(r *engine.Realm) engine.Value {
			return engine.ObjectValue(r.NewObject())
		})
		return engine.ObjectValue(desc), nil
	}

	astID := ""
	if metaObj != nil {
		astID, _ = propString(r, metaObj, keyAssetID)
	}
	if astID == "" {
		return moejs.Undefined(), fmt.Errorf("shader.%s: expected an inline shader function or a function marked with \"use gpu\"", entryKind)
	}

	var externals map[string]amshader.ExtVal
	if extFn, hasExt := metaObj.GetOwnDataValue(keyExt); hasExt && extFn.IsObject() && extFn.AsObject().IsCallable() {
		rawExt, err := r.Call(extFn, moejs.Undefined(), nil)
		if err != nil {
			return moejs.Undefined(), err
		}
		if rawExt.IsObject() {
			seenFns := adt.NewSet[*engine.Object]()
			seenObjs := map[*engine.Object]int{}
			externals, err = extractExtMap(r, rawExt.AsObject(), seenFns, seenObjs, 0)
			if err != nil {
				return moejs.Undefined(), err
			}
		}
	}

	res, err := amshader.CompileAST(amshader.CompileASTRequest{
		AstID:     astID,
		EntryKind: entryKind,
		Externals: externals,
	})
	if err != nil {
		return moejs.Undefined(), err
	}

	var maxOffset ui.Point
	if optsObj != nil {
		if mo, ok := propVal(r, optsObj, keyMaxOffset); ok && !mo.IsUndefined() {
			maxOffset = parsePoint2Val(r, mo)
		}
	}
	cd := &compiledShaderDesc{
		name:      shaderName,
		kage:      res.Kage,
		isEffect:  entryKind != "Fragment",
		enabled:   true,
		uniforms:  res.Uniforms,
		imageIDs:  res.ImageIDs,
		maxOffset: maxOffset,
	}

	descID := vm.registerShaderDesc(cd)
	desc := r.NewObject()
	desc.DefineOwnDataFast(r, keyShaderDescID, moejs.Int(descID), 0)
	if descID > 0 {
		desc.DefineOwnDataFast(r, keyShaderDescGen, moejs.Number(float64(cd.gen)), 0)
	}
	desc.DefineOwnDataFast(r, keyAmShader, moejs.Bool(true), 7)
	desc.DefineOwnDataFast(r, keyAmEffect, moejs.Bool(cd.isEffect), 7)
	desc.DefineOwnDataFast(r, keyShaderName, moejs.String(cd.name), 7)
	desc.DefineOwnDataFast(r, keyEnabled, moejs.Bool(true), 7)
	desc.DefineOwnDataFast(r, keyPadding, engine.ObjectValue(vm.getShaderPadFn(r)), 7)
	desc.DefineLazyProperty(r, keyKage, func(_ *engine.Realm) engine.Value {
		return moejs.String(cd.kage)
	})
	desc.DefineLazyProperty(r, keyUniforms, func(r *engine.Realm) engine.Value {
		uObj := r.NewObject()
		for k, v := range cd.uniforms {
			_ = uObj.SetProp(r, engine.InternKey(k), uniformGoToJSVal(r, v))
		}
		return engine.ObjectValue(uObj)
	})
	desc.DefineLazyProperty(r, keyMaxOffset, func(r *engine.Realm) engine.Value {
		return engine.ObjectValue(r.NewArray(moejs.Number(float64(cd.maxOffset.X)), moejs.Number(float64(cd.maxOffset.Y))))
	})
	desc.DefineLazyProperty(r, keyImageIds, func(r *engine.Realm) engine.Value {
		return engine.ObjectValue(r.NewArray(
			moejs.Int(cd.imageIDs[0]),
			moejs.Int(cd.imageIDs[1]),
			moejs.Int(cd.imageIDs[2]),
			moejs.Int(cd.imageIDs[3]),
		))
	})
	return engine.ObjectValue(desc), nil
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
func (vm *workerVM) buildShaderFillElement(r *engine.Realm, propsObj *engine.Object) (ui.Element, error) {
	el := ui.Box()
	if vm.audioOnly || propsObj == nil {
		return el, nil
	}
	var s *shader.Shader
	uniforms := initUniforms(vm)
	var imgs [4]*ui.Bitmap

	if sv, ok := propVal(r, propsObj, keyShader); ok && sv.IsObject() {
		if cd, isCD := vm.resolveShaderDesc(sv); isCD {
			if !cd.enabled {
				return el, nil
			}
			if cd.kage != "" {
				var cerr error
				if s, cerr = amshader.GetCachedDynamic(cd.kage); cerr != nil {
					return el, fmt.Errorf("<ShaderFill>: %w", cerr)
				}
				if len(cd.uniforms) > 0 {
					for k, v := range cd.uniforms {
						uniforms[k] = v
					}
				}
				bindImageIDs(vm, cd.imageIDs, &imgs)
			}
		} else if kind, id, ok := extractAssetHandle(r, sv); ok && kind == "shader" {
			var err error
			if s, err = lookupShaderAsset(vm, id, "<ShaderFill>"); err != nil {
				return el, err
			}
		}
	}
	if s == nil {
		return el, fmt.Errorf("<ShaderFill>: requires a shader prop from shader(...) or assets.shader(...)")
	}

	radius, _ := propFloat(r, propsObj, keyRadius)
	backdropBlur, _ := propFloat(r, propsObj, keyBackdropBlur)
	if uv, ok := propVal(r, propsObj, keyUniforms); ok && uv.IsObject() {
		if raw, err := vm.rt.ToGo(uv); err == nil {
			mergeUniforms(uniforms, raw)
		}
	}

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

func bindDescriptorImages(vm *workerVM, raw any, dst *[4]*ui.Bitmap) {
	arr, ok := raw.([]any)
	if !ok {
		return
	}
	for i := 0; i < len(arr) && i < 4; i++ {
		if id, ok := asInt(arr[i]); ok && id > 0 {
			if bmp, found := vm.eng.assets.Image(int64(id)); found {
				dst[i] = bmp
			}
		}
	}
}

func safeShaderEffect(sh *shader.Shader, opts shader.Options, label string) (out ui.ElementEffect, effectErr error) {
	defer func() {
		if rec := recover(); rec != nil {
			effectErr = fmt.Errorf("%s: %v", label, rec)
		}
	}()
	return sh.Effect(opts), nil
}

func buildUIEffectFromDesc(vm *workerVM, cd *compiledShaderDesc) (ui.ElementEffect, bool, error) {
	if !cd.enabled || cd.kage == "" {
		return nil, false, nil
	}
	fx, err := amshader.GetCachedDynamic(cd.kage)
	if err != nil {
		return nil, false, err
	}
	uniforms := initUniforms(vm)
	for k, v := range cd.uniforms {
		uniforms[k] = v
	}
	var imgs [4]*ui.Bitmap
	bindImageIDs(vm, cd.imageIDs, &imgs)
	out, effectErr := safeShaderEffect(fx, shader.Options{Uniforms: uniforms, Images: imgs, MaxSampleOffset: cd.maxOffset}, "effect")
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

func applyEffectProp(vm *workerVM, el ui.Element, ev engine.Value) error {
	if ev.IsNullish() || ev.IsFalse() {
		return nil
	}
	if gp, ok := extractGlowParams(vm.rt.Realm(), ev); ok {
		if fx, has, err := buildGlowUIEffect(vm, ev, gp, nil, nil); err == nil && has {
			el.Effect(fx)
			return nil
		}
	}
	if cd, ok := vm.resolveShaderDesc(ev); ok {
		if fx, has, err := buildUIEffectFromDesc(vm, cd); err != nil || !has {
			return err
		} else {
			el.Effect(fx)
			return nil
		}
	}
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

func buildUIEffect(vm *workerVM, raw any) (ui.ElementEffect, bool, error) {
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
	var imgs [4]*ui.Bitmap
	bindDescriptorImages(vm, m["imageIds"], &imgs)

	var fx *shader.Shader
	isFx, _ := m["__amEffect"].(bool)
	isSh, _ := m["__amShader"].(bool)
	if isFx || isSh {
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

	out, effectErr := safeShaderEffect(fx, shader.Options{Uniforms: uniforms, Images: imgs, MaxSampleOffset: maxOffset}, "effect")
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

func buildFusedUIEffect(stages []rawEffectStage) (ui.ElementEffect, bool, error) {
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
	out, effectErr := safeShaderEffect(sh, shader.Options{Uniforms: mergedUniforms, MaxSampleOffset: stages[0].maxOffset}, "fused effect")
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

func parseRawEffectStageVal(vm *workerVM, ev engine.Value) (rawEffectStage, bool) {
	if cd, ok := vm.resolveShaderDesc(ev); ok {
		if !cd.enabled || !cd.isEffect || cd.kage == "" {
			return rawEffectStage{}, false
		}
		kind, canFuse := amshader.InspectEffectSource(cd.kage)
		if !canFuse {
			return rawEffectStage{}, false
		}
		uniforms := initUniforms(vm)
		for k, v := range cd.uniforms {
			uniforms[k] = v
		}
		return rawEffectStage{
			kageSrc:   cd.kage,
			uniforms:  uniforms,
			maxOffset: cd.maxOffset,
			kind:      kind,
			canFuse:   true,
		}, true
	}
	return rawEffectStage{}, false
}

func collectEffectsProp(vm *workerVM, propsObj *engine.Object) ([]ui.ElementEffect, error) {
	if propsObj == nil {
		return nil, nil
	}
	r := vm.rt.Realm()
	ev, ok := propVal(r, propsObj, keyEffects)
	if !ok || ev.IsNullish() || ev.IsFalse() {
		return nil, nil
	}
	var itemVals []engine.Value
	if ev.IsObject() && ev.AsObject().Class() == engine.ClassArray {
		arr := ev.AsObject()
		n := arr.ArrayLength()
		if n == 0 {
			return nil, nil
		}
		if arr.IsDenseArray() {
			elems := arr.Elements()
			if int(n) <= len(elems) {
				itemVals = elems[:n]
			}
		}
		if itemVals == nil {
			itemVals = make([]engine.Value, n)
			for i := uint32(0); i < n; i++ {
				if el, err := arr.GetIndex(r, i); err == nil {
					itemVals[i] = el
				}
			}
		}
	} else {
		itemVals = []engine.Value{ev}
	}

	buildOne := func(v engine.Value) (ui.ElementEffect, bool, error) {
		if v.IsNullish() || v.IsFalse() {
			return nil, false, nil
		}
		if gp, ok := extractGlowParams(r, v); ok {
			if fx, has, err := buildGlowUIEffect(vm, v, gp, nil, nil); err == nil && has {
				return fx, true, nil
			}
		}
		if cd, ok := vm.resolveShaderDesc(v); ok {
			return buildUIEffectFromDesc(vm, cd)
		}
		raw, err := vm.rt.ToGo(v)
		if err != nil {
			return nil, false, err
		}
		return buildUIEffect(vm, raw)
	}

	if len(itemVals) == 1 {
		fx, has, err := buildOne(itemVals[0])
		if err != nil || !has {
			return nil, err
		}
		return []ui.ElementEffect{fx}, nil
	}

	out := make([]ui.ElementEffect, 0, len(itemVals))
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
			fx, effectErr := safeShaderEffect(sh, shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset}, "effect")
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
				singleFx, serr := safeShaderEffect(sh, shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset}, "effect")
				if serr != nil {
					return serr
				}
				out = append(out, singleFx)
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

	for i := 0; i < len(itemVals); i++ {
		item := itemVals[i]
		if item.IsNullish() || item.IsFalse() {
			continue
		}
		if gp, isGlow := extractGlowParams(r, item); isGlow {
			if err := flushPending(); err != nil {
				return nil, err
			}
			var trailing []rawEffectStage
			var singleLeak *lightLeakParams
			endIdx := i
			for j := i + 1; j < len(itemVals); j++ {
				nxt := itemVals[j]
				if nxt.IsNullish() || nxt.IsFalse() {
					endIdx = j
					continue
				}
				if _, nxtGlow := extractGlowParams(r, nxt); nxtGlow {
					break
				}
				st, fusible := parseRawEffectStageVal(vm, nxt)
				if !fusible || st.kind != amshader.EffectKindColor {
					break
				}
				if len(trailing) == 0 {
					if lp, isLL := extractLightLeakParams(r, nxt); isLL {
						lpCopy := lp
						singleLeak = &lpCopy
					}
				} else {
					singleLeak = nil
				}
				trailing = append(trailing, st)
				endIdx = j
			}
			if fx, has, err := buildGlowUIEffect(vm, item, gp, trailing, singleLeak); err == nil && has {
				out = append(out, fx)
				i = endIdx
				continue
			}
		}
		st, fusible := parseRawEffectStageVal(vm, item)
		if !fusible {
			if _, isCD := vm.resolveShaderDesc(item); !isCD {
				if raw, err := vm.rt.ToGo(item); err == nil {
					st, fusible = parseRawEffectStage(vm, raw)
				}
			}
		}
		if !fusible {
			if err := flushPending(); err != nil {
				return nil, err
			}
			fx, has, err := buildOne(item)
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
	case map[string]any:
		if _, ok := asInt(x["__amVec"]); ok {
			return coerceUniform(x["v"])
		}
		if _, ok := asInt(x["__amMat"]); ok {
			return coerceUniform(x["v"])
		}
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
