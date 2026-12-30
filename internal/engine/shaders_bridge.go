package engine

import (
	"fmt"
	"math"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/glass"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/AnonTokyoLabs/haruhikage/scene3d"
	"github.com/AnonTokyoLabs/haruhikage/shader"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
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
	keyHlsl          = engine.InternKey("hlsl")
	keyMsl           = engine.InternKey("msl")
	keyGlsl          = engine.InternKey("glsl")
	keyImageIds      = engine.InternKey("imageIds")
	keyShaderDescID  = engine.InternKey("__amDescId")
	keyShaderDescGen = engine.InternKey("__amDescGen")
	keyShaderTmplKey = engine.InternKey("__amTmplKey")
	keyAmMaterial3D  = engine.InternKey("__amMaterial3D")
	keyMat3DId       = engine.InternKey("__amMat3DId")
	keyMat3DGen      = engine.InternKey("__amMat3DGen")
	keyDisplace      = engine.InternKey("displace")
	keySurface       = engine.InternKey("surface")
	keyIsTexture     = engine.InternKey("isTexture")
	keyTexImage      = engine.InternKey("image")
	keyTexColorSpace = engine.InternKey("colorSpace")
	keyTexMagFilter  = engine.InternKey("magFilter")
	keyTexMinFilter  = engine.InternKey("minFilter")
	keyHlslUniforms  = engine.InternKey("hlslUniforms")
	keyHlslDisplace  = engine.InternKey("hlslDisplace")
	keyHlslSurface   = engine.InternKey("hlslSurface")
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

type frameSlabEntry[T any] struct {
	val T
	gen uint64
}

// frameSlab stores per-frame (positive ID, generation-checked) and permanent
// (negative ID) Go descriptors referenced by JS wrapper objects.
type frameSlab[T any] struct {
	frame []frameSlabEntry[T]
	perm  []T
}

func (s *frameSlab[T]) resetFrame() { s.frame = s.frame[:0] }

func (s *frameSlab[T]) register(v T, inFrame bool, gen uint64) (int64, uint64) {
	if inFrame {
		s.frame = append(s.frame, frameSlabEntry[T]{val: v, gen: gen})
		return int64(len(s.frame)), gen
	}
	s.perm = append(s.perm, v)
	return -int64(len(s.perm)), 0
}

func (s *frameSlab[T]) lookup(v engine.Value, idKey, genKey engine.PropertyKey, curGen uint64) (T, bool) {
	var zero T
	if !v.IsObject() {
		return zero, false
	}
	o := v.AsObject()
	idVal, ok := o.GetOwnDataValue(idKey)
	if !ok || !idVal.IsNumber() {
		return zero, false
	}
	id := int(idVal.AsNumber())
	if id > 0 && id <= len(s.frame) {
		genVal, hasGen := o.GetOwnDataValue(genKey)
		if !hasGen || !genVal.IsNumber() || uint64(genVal.AsNumber()) != curGen {
			return zero, false
		}
		ent := s.frame[id-1]
		if ent.gen != curGen {
			return zero, false
		}
		return ent.val, true
	}
	if id < 0 && -id <= len(s.perm) {
		return s.perm[-id-1], true
	}
	return zero, false
}

type compiledShaderDesc struct {
	name      string
	shader    *shader.Shader
	tmplKey   string
	isEffect  bool
	enabled   bool
	gen       uint64
	uniforms  map[string]any // already coerced Go uniform values for shader.Options
	imageIDs  [4]int64
	maxOffset geom.Point
}

func (vm *workerVM) registerShaderDesc(cd *compiledShaderDesc) int64 {
	id, gen := vm.shaderDescSlab.register(cd, len(vm.frameStack) > 0, vm.frameShaderGen)
	cd.gen = gen
	return id
}

func (vm *workerVM) lookupShaderDesc(v engine.Value) (*compiledShaderDesc, bool) {
	return vm.shaderDescSlab.lookup(v, keyShaderDescID, keyShaderDescGen, vm.frameShaderGen)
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
	tmplKey, _ := propString(r, o, keyShaderTmplKey)
	var sh *shader.Shader
	if tmplKey != "" {
		sh, _ = shader.LookupTemplate(tmplKey)
	}
	name, _ := propString(r, o, keyShaderName)
	uniforms := map[string]any{}
	if uv, ok := propVal(r, o, keyUniforms); ok && uv.IsObject() {
		if raw, err := vm.rt.ToGo(uv); err == nil {
			mergeUniforms(uniforms, raw)
		}
	}
	var maxOffset geom.Point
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
		shader:    sh,
		tmplKey:   tmplKey,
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
func bindImageIDs(vm *workerVM, ids [4]int64, dst *[4]*hk.Bitmap) {
	for i := 0; i < 4; i++ {
		if ids[i] > 0 {
			if bmp, found := vm.eng.assets.Image(ids[i]); found {
				dst[i] = bmp
			}
		}
	}
}

func parsePoint2Val(r *engine.Realm, v engine.Value) geom.Point {
	if !v.IsObject() {
		return geom.Point{}
	}
	o := v.AsObject()
	if o.Class() != engine.ClassArray || o.ArrayLength() < 2 {
		return geom.Point{}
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
	return geom.Point{X: float32(x), Y: float32(y)}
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
		cd.maxOffset = geom.Point{X: float32(px), Y: float32(py)}
		return this, nil
	}
	if vm.audioOnly || vm.precompOut != nil {
		return this, nil
	}
	arr := r.NewArray(moejs.Number(px), moejs.Number(py))
	_ = this.AsObject().SetProp(r, keyMaxOffset, engine.ObjectValue(arr))
	return this, nil
}

func readFloatArrayInto(r *engine.Realm, arr *engine.Object, dst []float64) int {
	if arr.Class() != engine.ClassArray {
		return 0
	}
	n := min(int(arr.ArrayLength()), len(dst))
	if arr.IsDenseArray() {
		elems := arr.Elements()
		n = min(n, len(elems))
		for i := range n {
			if elems[i].IsNumber() {
				dst[i] = elems[i].AsNumber()
			} else {
				dst[i] = 0
			}
		}
		return n
	}
	for i := range n {
		if el, err := arr.GetIndex(r, uint32(i)); err == nil && el.IsNumber() {
			dst[i] = el.AsNumber()
		} else {
			dst[i] = 0
		}
	}
	return n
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
	out := make([]float64, arr.ArrayLength())
	readFloatArrayInto(r, arr, out)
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
	if kind, _, ok := extractAssetHandle(r, v); ok && (kind == "image" || kind == "gif" || kind == "video") {
		return true
	}
	if isTex, ok := o.GetOwnDataValue(keyIsTexture); ok && isTex.IsTrue() {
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
) (shader.ExtVal, bool, error) {
	if v.IsNullish() {
		return shader.ExtVal{Kind: shader.ExtNull}, false, nil
	}
	if v.IsNumber() {
		return shader.ExtVal{Kind: shader.ExtNumber, Num: v.AsNumber()}, true, nil
	}
	if v.IsBool() {
		return shader.ExtVal{Kind: shader.ExtBool, Bool: v.AsBool()}, true, nil
	}
	if !v.IsObject() {
		return shader.ExtVal{Kind: shader.ExtNull}, false, nil
	}
	o := v.AsObject()
	if o.IsCallable() {
		metaVal, ok := o.GetOwnDataValue(keyGpuMeta)
		if !ok || !metaVal.IsObject() {
			return shader.ExtVal{Kind: shader.ExtNull}, false, nil
		}
		metaObj := metaVal.AsObject()
		astID, _ := propString(r, metaObj, keyAssetID)
		if seenFns.Has(o) {
			return shader.ExtVal{Kind: shader.ExtFunc, AstID: astID}, true, nil
		}
		seenFns.Add(o)
		defer seenFns.Delete(o)
		var subExt map[string]shader.ExtVal
		if extFn, hasExt := metaObj.GetOwnDataValue(keyExt); hasExt && extFn.IsObject() && extFn.AsObject().IsCallable() {
			rawExt, err := r.Call(extFn, moejs.Undefined(), nil)
			if err != nil {
				return shader.ExtVal{}, false, err
			}
			if rawExt.IsObject() {
				subExt, err = extractExtMap(r, rawExt.AsObject(), seenFns, seenObjs, 0)
				if err != nil {
					return shader.ExtVal{}, false, err
				}
			}
		}
		return shader.ExtVal{Kind: shader.ExtFunc, AstID: astID, Externals: subExt}, true, nil
	}
	if o.Class() == engine.ClassArray {
		n := o.ArrayLength()
		items := make([]shader.ExtVal, n)
		if o.IsDenseArray() {
			elems := o.Elements()
			for i := uint32(0); i < n && int(i) < len(elems); i++ {
				ev, _, err := extractExtVal(r, elems[i], seenFns, seenObjs, depth+1)
				if err != nil {
					return shader.ExtVal{}, false, err
				}
				items[i] = ev
			}
			return shader.ExtVal{Kind: shader.ExtArray, Items: items}, true, nil
		}
		for i := uint32(0); i < n; i++ {
			elem, err := o.GetIndex(r, i)
			if err != nil {
				return shader.ExtVal{}, false, err
			}
			ev, _, err := extractExtVal(r, elem, seenFns, seenObjs, depth+1)
			if err != nil {
				return shader.ExtVal{}, false, err
			}
			items[i] = ev
		}
		return shader.ExtVal{Kind: shader.ExtArray, Items: items}, true, nil
	}
	if lv, ok := o.GetOwnDataValue(keyAmVec); ok && lv.IsNumber() {
		lanes := int(lv.AsNumber())
		if lanes >= 2 && lanes <= 4 {
			return shader.ExtVal{Kind: shader.ExtVec, Lanes: lanes, Floats: readFloatSliceProp(r, o, keyVecV)}, true, nil
		}
	}
	if dv, ok := o.GetOwnDataValue(keyAmMat); ok && dv.IsNumber() {
		dim := int(dv.AsNumber())
		if dim >= 2 && dim <= 4 {
			return shader.ExtVal{Kind: shader.ExtMat, Lanes: dim, Floats: readFloatSliceProp(r, o, keyVecV)}, true, nil
		}
	}
	if ct, ok := o.GetOwnDataValue(keyAmComptime); ok && ct.IsTrue() {
		innerVal, _ := o.GetOwnDataValue(keyVecV)
		inner, _, err := extractExtVal(r, innerVal, seenFns, seenObjs, depth)
		if err != nil {
			return shader.ExtVal{}, false, err
		}
		return shader.ExtVal{Kind: shader.ExtComptime, Inner: &inner}, true, nil
	}
	if ev, ok := readExtImageFast(r, v); ok {
		return ev, true, nil
	}
	if _, _, ok := extractAssetHandle(r, v); ok {
		return shader.ExtVal{Kind: shader.ExtNull}, false, nil
	}
	if isTex, ok := o.GetOwnDataValue(keyIsTexture); ok && isTex.IsTrue() {
		return shader.ExtVal{Kind: shader.ExtNull}, false, nil
	}
	if depth < 2 {
		if existingID, ok := seenObjs[o]; ok {
			return shader.ExtVal{Kind: shader.ExtObjRef, ObjID: existingID}, true, nil
		}
		objID := len(seenObjs) + 1
		seenObjs[o] = objID
		keys := o.OwnEnumerableStringKeys()
		fields := make(map[string]shader.ExtVal, len(keys))
		for _, k := range keys {
			fv, ok := o.GetOwnDataValue(k)
			if !ok {
				var err error
				fv, err = o.GetProp(r, k)
				if err != nil {
					return shader.ExtVal{}, false, err
				}
			}
			allowNestedObj := depth+1 < 2 && fv.IsObject() && !fv.AsObject().IsCallable()
			if fv.IsNumber() || fv.IsBool() || isShaderExtFieldObj(r, fv) || allowNestedObj {
				ev, ok, err := extractExtVal(r, fv, seenFns, seenObjs, depth+1)
				if err != nil {
					return shader.ExtVal{}, false, err
				}
				if ok {
					fields[k.GoString()] = ev
				}
			}
		}
		return shader.ExtVal{Kind: shader.ExtObject, ObjID: objID, Fields: fields}, true, nil
	}
	return shader.ExtVal{Kind: shader.ExtNull}, false, nil
}

func extractExtMap(
	r *engine.Realm,
	o *engine.Object,
	seenFns adt.Set[*engine.Object],
	seenObjs map[*engine.Object]int,
	depth int,
) (map[string]shader.ExtVal, error) {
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
	out := make(map[string]shader.ExtVal, len(keys))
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
		desc.DefineOwnDataFast(r, keyHlsl, moejs.String(""), 7)
		desc.DefineOwnDataFast(r, keyMsl, moejs.String(""), 7)
		desc.DefineOwnDataFast(r, keyGlsl, moejs.String(""), 7)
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

	var externals map[string]shader.ExtVal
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

	res, err := shader.CompileAST(shader.CompileASTRequest{
		AstID:     astID,
		EntryKind: entryKind,
		Externals: externals,
	})
	if err != nil {
		return moejs.Undefined(), err
	}

	var maxOffset geom.Point
	if optsObj != nil {
		if mo, ok := propVal(r, optsObj, keyMaxOffset); ok && !mo.IsUndefined() {
			maxOffset = parsePoint2Val(r, mo)
		}
	}
	cd := &compiledShaderDesc{
		name:      shaderName,
		shader:    res.Shader,
		tmplKey:   res.TemplateKey,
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
	desc.DefineOwnDataFast(r, keyShaderTmplKey, moejs.String(cd.tmplKey), 0)
	desc.DefineOwnDataFast(r, keyAmShader, moejs.Bool(true), 7)
	desc.DefineOwnDataFast(r, keyAmEffect, moejs.Bool(cd.isEffect), 7)
	desc.DefineOwnDataFast(r, keyShaderName, moejs.String(cd.name), 7)
	desc.DefineOwnDataFast(r, keyEnabled, moejs.Bool(true), 7)
	desc.DefineOwnDataFast(r, keyPadding, engine.ObjectValue(vm.getShaderPadFn(r)), 7)
	desc.DefineLazyProperty(r, keyHlsl, func(_ *engine.Realm) engine.Value {
		return moejs.String(cd.shader.HLSL())
	})
	desc.DefineLazyProperty(r, keyMsl, func(_ *engine.Realm) engine.Value {
		return moejs.String(cd.shader.MSL())
	})
	desc.DefineLazyProperty(r, keyGlsl, func(_ *engine.Realm) engine.Value {
		return moejs.String(cd.shader.GLSL())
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

func mapThreeWrapTo3D(v int) int {
	switch v {
	case 1000: // RepeatWrapping
		return int(scene3d.WrapRepeat)
	case 1002: // MirroredRepeatWrapping
		return int(scene3d.WrapMirror)
	default: // ClampToEdgeWrapping (1001) or 0
		return int(scene3d.WrapClamp)
	}
}

type compiledMaterial3D struct {
	shader3D     *scene3d.Shader
	uniformData  []byte
	textures     [7]shader.ExtVal
	mapSlot      int
	gen          uint64
	hlslUniforms string
	hlslDisplace string
	hlslSurface  string
}

type mat3DPairKey struct {
	disp string
	surf string
}

type fastExtCheck struct {
	key   engine.PropertyKey
	kind  shader.ExtKind
	lanes int
}

type fastUniformSlot struct {
	stage      uint8 // 0 = displace, 1 = surface
	key        engine.PropertyKey
	byteOffset int
	kind       shader.UniformPackKind
}

type fastImageSlot struct {
	stage    uint8
	key      engine.PropertyKey
	texIndex int
}

type mat3DFastPlan struct {
	tmpl           *shader.Material3DTemplate
	dispChecks     []fastExtCheck
	surfChecks     []fastExtCheck
	dispNonExtKeys []engine.PropertyKey
	surfNonExtKeys []engine.PropertyKey
	uniformSlots   []fastUniformSlot
	imageSlots     []fastImageSlot
}

var mat3DFastPlans adt.SyncMap[mat3DPairKey, *mat3DFastPlan]

func (vm *workerVM) getMat3DProto(r *engine.Realm) *engine.Object {
	if vm.mat3DProto != nil {
		return vm.mat3DProto
	}
	proto := r.NewObject()
	getUniforms := r.NewNativeFunction(r.InternGoString("get hlslUniforms"), 0, func(_ *engine.Realm, this engine.Value, _ []engine.Value) (engine.Value, error) {
		if cm, ok := vm.lookupMaterial3D(this); ok {
			return moejs.String(cm.hlslUniforms), nil
		}
		return moejs.String(""), nil
	})
	getDisplace := r.NewNativeFunction(r.InternGoString("get hlslDisplace"), 0, func(_ *engine.Realm, this engine.Value, _ []engine.Value) (engine.Value, error) {
		if cm, ok := vm.lookupMaterial3D(this); ok {
			return moejs.String(cm.hlslDisplace), nil
		}
		return moejs.String(""), nil
	})
	getSurface := r.NewNativeFunction(r.InternGoString("get hlslSurface"), 0, func(_ *engine.Realm, this engine.Value, _ []engine.Value) (engine.Value, error) {
		if cm, ok := vm.lookupMaterial3D(this); ok {
			return moejs.String(cm.hlslSurface), nil
		}
		return moejs.String(""), nil
	})
	proto.DefineOwnAccessorFast(r, keyHlslUniforms, getUniforms, nil, 7)
	proto.DefineOwnAccessorFast(r, keyHlslDisplace, getDisplace, nil, 7)
	proto.DefineOwnAccessorFast(r, keyHlslSurface, getSurface, nil, 7)
	vm.mat3DProto = proto
	return proto
}

func (vm *workerVM) buildMat3DDescObj(r *engine.Realm, copyPropsObj *engine.Object, matID int64, gen uint64) *engine.Object {
	desc := r.NewObjectWithProto(vm.getMat3DProto(r))
	if copyPropsObj != nil {
		for _, k := range copyPropsObj.OwnEnumerableStringKeys() {
			if k == keyDisplace || k == keySurface || k == keyMat3DId || k == keyMat3DGen {
				continue
			}
			pv, ok := copyPropsObj.GetOwnDataValue(k)
			if !ok {
				var err error
				pv, err = copyPropsObj.GetProp(r, k)
				if err != nil {
					continue
				}
			}
			desc.DefineOwnDataFast(r, k, pv, 7)
		}
	}
	desc.DefineOwnDataFast(r, keyAmMaterial3D, moejs.Bool(true), 7)
	desc.DefineOwnDataFast(r, keyMat3DId, moejs.Int(matID), 0)
	if matID > 0 {
		desc.DefineOwnDataFast(r, keyMat3DGen, moejs.Number(float64(gen)), 0)
	}
	return desc
}

func extractStageMetaRaw(r *engine.Realm, v engine.Value) (string, *engine.Object, error) {
	if v.IsNullish() || !v.IsObject() {
		return "", nil, nil
	}
	o := v.AsObject()
	var metaObj *engine.Object
	if o.IsCallable() {
		if mv, ok := o.GetOwnDataValue(keyGpuMeta); ok && mv.IsObject() {
			metaObj = mv.AsObject()
		}
	} else if _, hasID := o.GetOwnDataValue(keyAssetID); hasID {
		metaObj = o
	}
	if metaObj == nil {
		return "", nil, fmt.Errorf("shader.material: displace/surface must be an inline shader function or a function marked with \"use gpu\"")
	}
	astID, _ := propString(r, metaObj, keyAssetID)
	if astID == "" {
		return "", nil, fmt.Errorf("shader.material: missing GPU AST metadata (add \"use gpu\" to external shader functions)")
	}
	var rawExtObj *engine.Object
	if extFn, hasExt := metaObj.GetOwnDataValue(keyExt); hasExt && extFn.IsObject() && extFn.AsObject().IsCallable() {
		rawExt, err := r.Call(extFn, moejs.Undefined(), nil)
		if err != nil {
			return "", nil, err
		}
		if rawExt.IsObject() {
			rawExtObj = rawExt.AsObject()
		}
	}
	return astID, rawExtObj, nil
}

func readExtImageFast(r *engine.Realm, v engine.Value) (shader.ExtVal, bool) {
	if !v.IsObject() {
		return shader.ExtVal{}, false
	}
	if kind, id, ok := extractAssetHandle(r, v); ok && (kind == "image" || kind == "gif" || kind == "video") {
		return shader.ExtVal{Kind: shader.ExtImage, AssetKind: kind, AssetID: id}, true
	}
	o := v.AsObject()
	if isTex, ok := o.GetOwnDataValue(keyIsTexture); ok && isTex.IsTrue() {
		imgVal, _ := propVal(r, o, keyTexImage)
		if kind, id, ok := extractAssetHandle(r, imgVal); ok && (kind == "image" || kind == "gif" || kind == "video") {
			meta := &shader.ExtTexMeta{
				WrapS: mapThreeWrapTo3D(int(propF64(r, o, keyWrapS, 1001))),
				WrapT: mapThreeWrapTo3D(int(propF64(r, o, keyWrapT, 1001))),
				FlipY: propBoolKey(r, o, keyFlipY, true),
				SRGB:  propStrKey(r, o, keyTexColorSpace, "srgb") != "srgb-linear",
				Nearest: int(propF64(r, o, keyTexMagFilter, 1006)) == 1003 ||
					int(propF64(r, o, keyTexMinFilter, 1006)) == 1003,
			}
			return shader.ExtVal{Kind: shader.ExtImage, AssetKind: kind, AssetID: id, TexMeta: meta}, true
		}
	}
	return shader.ExtVal{}, false
}

func readVecElemsFast(r *engine.Realm, o *engine.Object, dst []float64) int {
	v, ok := o.GetOwnDataValue(keyVecV)
	if !ok || !v.IsObject() {
		return 0
	}
	return readFloatArrayInto(r, v.AsObject(), dst)
}

func checkStageFast(r *engine.Realm, rawObj *engine.Object, checks []fastExtCheck, nonExtKeys []engine.PropertyKey) bool {
	if rawObj == nil {
		return len(checks) == 0 && len(nonExtKeys) == 0
	}
	for _, c := range checks {
		v, ok := rawObj.GetOwnDataValue(c.key)
		if !ok {
			var err error
			v, err = rawObj.GetProp(r, c.key)
			if err != nil {
				return false
			}
		}
		switch c.kind {
		case shader.ExtNumber:
			if !v.IsNumber() {
				return false
			}
		case shader.ExtBool:
			if !v.IsBool() {
				return false
			}
		case shader.ExtVec:
			if !v.IsObject() {
				return false
			}
			lv, ok := v.AsObject().GetOwnDataValue(keyAmVec)
			if !ok || !lv.IsNumber() || int(lv.AsNumber()) != c.lanes {
				return false
			}
		case shader.ExtMat:
			if !v.IsObject() {
				return false
			}
			dv, ok := v.AsObject().GetOwnDataValue(keyAmMat)
			if !ok || !dv.IsNumber() || int(dv.AsNumber()) != c.lanes {
				return false
			}
		case shader.ExtImage:
			if _, ok := readExtImageFast(r, v); !ok {
				return false
			}
		default:
			return false
		}
	}
	for _, k := range nonExtKeys {
		v, ok := rawObj.GetOwnDataValue(k)
		if !ok {
			continue
		}
		if v.IsNullish() || v.IsString() {
			continue
		}
		if v.IsObject() {
			o := v.AsObject()
			if o.IsCallable() {
				if mv, hasMeta := o.GetOwnDataValue(keyGpuMeta); !hasMeta || !mv.IsObject() {
					continue
				}
			}
		}
		return false
	}
	return true
}

func packMaterial3DFast(r *engine.Realm, plan *mat3DFastPlan, dispRaw, surfRaw *engine.Object) ([]byte, [7]shader.ExtVal, bool) {
	if !checkStageFast(r, dispRaw, plan.dispChecks, plan.dispNonExtKeys) {
		return nil, [7]shader.ExtVal{}, false
	}
	if !checkStageFast(r, surfRaw, plan.surfChecks, plan.surfNonExtKeys) {
		return nil, [7]shader.ExtVal{}, false
	}

	var buf []byte
	if plan.tmpl.TotalBytes > 0 {
		buf = make([]byte, plan.tmpl.TotalBytes)
		var tmp [16]float64
		for _, sl := range plan.uniformSlots {
			srcObj := surfRaw
			if sl.stage == 0 {
				srcObj = dispRaw
			}
			if srcObj == nil {
				continue
			}
			v, ok := srcObj.GetOwnDataValue(sl.key)
			if !ok {
				var err error
				v, err = srcObj.GetProp(r, sl.key)
				if err != nil {
					return nil, [7]shader.ExtVal{}, false
				}
			}
			switch sl.kind {
			case shader.PackFloat, shader.PackInt, shader.PackUint, shader.PackBool:
				var num float64
				var b bool
				if v.IsBool() {
					b = v.AsBool()
				} else {
					num = v.AsNumber()
				}
				shader.PackUniformSlot(buf, sl.byteOffset, sl.kind, num, b, v.IsBool(), nil)
			default:
				n := readVecElemsFast(r, v.AsObject(), tmp[:])
				shader.PackUniformSlot(buf, sl.byteOffset, sl.kind, 0, false, false, tmp[:n])
			}
		}
	}

	var textures [7]shader.ExtVal
	for _, is := range plan.imageSlots {
		srcObj := surfRaw
		if is.stage == 0 {
			srcObj = dispRaw
		}
		if srcObj == nil {
			continue
		}
		v, ok := srcObj.GetOwnDataValue(is.key)
		if !ok {
			var err error
			v, err = srcObj.GetProp(r, is.key)
			if err != nil {
				return nil, [7]shader.ExtVal{}, false
			}
		}
		ev, ok := readExtImageFast(r, v)
		if !ok {
			return nil, [7]shader.ExtVal{}, false
		}
		textures[is.texIndex] = ev
	}
	return buf, textures, true
}

func buildMat3DFastPlan(tmpl *shader.Material3DTemplate, dispRaw, surfRaw *engine.Object) *mat3DFastPlan {
	buildChecks := func(raw *engine.Object, shapes map[string]shader.FlatExtShape) ([]fastExtCheck, []engine.PropertyKey) {
		var checks []fastExtCheck
		var nonExt []engine.PropertyKey
		if len(shapes) > 0 {
			checks = make([]fastExtCheck, 0, len(shapes))
			for name, sh := range shapes {
				checks = append(checks, fastExtCheck{
					key:   engine.InternKey(name),
					kind:  sh.Kind,
					lanes: sh.Lanes,
				})
			}
		}
		if raw != nil {
			for _, k := range raw.OwnEnumerableStringKeys() {
				if _, isExt := shapes[k.GoString()]; !isExt {
					nonExt = append(nonExt, k)
				}
			}
		}
		return checks, nonExt
	}
	dc, dne := buildChecks(dispRaw, tmpl.DispShapes)
	sc, sne := buildChecks(surfRaw, tmpl.SurfShapes)
	uSlots := make([]fastUniformSlot, len(tmpl.UniformSlots))
	for i, sl := range tmpl.UniformSlots {
		uSlots[i] = fastUniformSlot{
			stage:      sl.Stage,
			key:        engine.InternKey(sl.Name),
			byteOffset: sl.ByteOffset,
			kind:       sl.Kind,
		}
	}
	iSlots := make([]fastImageSlot, len(tmpl.ImageSlots))
	for i, is := range tmpl.ImageSlots {
		iSlots[i] = fastImageSlot{
			stage:    is.Stage,
			key:      engine.InternKey(is.Name),
			texIndex: is.TexIndex,
		}
	}
	return &mat3DFastPlan{
		tmpl:           tmpl,
		dispChecks:     dc,
		surfChecks:     sc,
		dispNonExtKeys: dne,
		surfNonExtKeys: sne,
		uniformSlots:   uSlots,
		imageSlots:     iSlots,
	}
}

func (vm *workerVM) registerMaterial3D(cm *compiledMaterial3D) int64 {
	id, gen := vm.mat3DSlab.register(cm, len(vm.frameStack) > 0, vm.frameShaderGen)
	cm.gen = gen
	return id
}

func (vm *workerVM) lookupMaterial3D(v engine.Value) (*compiledMaterial3D, bool) {
	return vm.mat3DSlab.lookup(v, keyMat3DId, keyMat3DGen, vm.frameShaderGen)
}

func (vm *workerVM) jsBuildMaterial3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	if vm.audioOnly {
		if vm.audioDummyMat3D == nil {
			d := r.NewObject()
			d.DefineOwnDataFast(r, keyAmMaterial3D, moejs.Bool(true), 7)
			vm.audioDummyMat3D = d
		}
		return engine.ObjectValue(vm.audioDummyMat3D), nil
	}
	target := moejs.Arg(args, 0)
	optsVal := moejs.Arg(args, 1)

	var dispAstID, surfAstID string
	var dispRawObj, surfRawObj *engine.Object
	var copyPropsObj *engine.Object

	if target.IsObject() {
		to := target.AsObject()
		isDirectMeta := to.IsCallable()
		if !isDirectMeta {
			if _, hasID := to.GetOwnDataValue(keyAssetID); hasID {
				if _, hasExt := to.GetOwnDataValue(keyExt); hasExt {
					isDirectMeta = true
				}
			}
		}
		if isDirectMeta {
			var err error
			surfAstID, surfRawObj, err = extractStageMetaRaw(r, target)
			if err != nil {
				return moejs.Undefined(), err
			}
			if optsVal.IsObject() {
				copyPropsObj = optsVal.AsObject()
			}
		} else {
			copyPropsObj = to
			if dv, ok := propVal(r, to, keyDisplace); ok && !dv.IsNullish() {
				var err error
				dispAstID, dispRawObj, err = extractStageMetaRaw(r, dv)
				if err != nil {
					return moejs.Undefined(), err
				}
			}
			if sv, ok := propVal(r, to, keySurface); ok && !sv.IsNullish() {
				var err error
				surfAstID, surfRawObj, err = extractStageMetaRaw(r, sv)
				if err != nil {
					return moejs.Undefined(), err
				}
			}
		}
	}

	if dispAstID == "" && surfAstID == "" {
		return moejs.Undefined(), fmt.Errorf("shader.material: requires at least a displace or surface GPU function")
	}

	// Monomorphic fast-path: skip extractExtMap, ExternalsSignature, sort.Strings,
	// and IndexObjects completely when all captures match the compiled flat layout.
	pairKey := mat3DPairKey{disp: dispAstID, surf: surfAstID}
	plan, hasPlan := mat3DFastPlans.Load(pairKey)
	if hasPlan {
		if uniformData, textures, ok := packMaterial3DFast(r, plan, dispRawObj, surfRawObj); ok {
			cm := &compiledMaterial3D{
				shader3D:     plan.tmpl.Shader3D,
				uniformData:  uniformData,
				textures:     textures,
				mapSlot:      plan.tmpl.MapSlot,
				hlslUniforms: plan.tmpl.HLSL.Uniforms,
				hlslDisplace: plan.tmpl.HLSL.Displace,
				hlslSurface:  plan.tmpl.HLSL.Surface,
			}
			matID := vm.registerMaterial3D(cm)
			return engine.ObjectValue(vm.buildMat3DDescObj(r, copyPropsObj, matID, cm.gen)), nil
		}
	}

	var dispExt, surfExt map[string]shader.ExtVal
	if dispRawObj != nil {
		var err error
		dispExt, err = extractExtMap(r, dispRawObj, adt.NewSet[*engine.Object](), map[*engine.Object]int{}, 0)
		if err != nil {
			return moejs.Undefined(), err
		}
	}
	if surfRawObj != nil {
		var err error
		surfExt, err = extractExtMap(r, surfRawObj, adt.NewSet[*engine.Object](), map[*engine.Object]int{}, 0)
		if err != nil {
			return moejs.Undefined(), err
		}
	}

	res, err := shader.CompileMaterial3D(shader.CompileMaterial3DRequest{
		DisplaceAstID:     dispAstID,
		DisplaceExternals: dispExt,
		SurfaceAstID:      surfAstID,
		SurfaceExternals:  surfExt,
	})
	if err != nil {
		return moejs.Undefined(), err
	}

	if !hasPlan && res.FastTemplate != nil {
		mat3DFastPlans.LoadOrStore(pairKey, buildMat3DFastPlan(res.FastTemplate, dispRawObj, surfRawObj))
	}

	cm := &compiledMaterial3D{
		shader3D:     res.Shader3D,
		uniformData:  res.UniformData,
		textures:     res.Textures,
		mapSlot:      res.MapSlot,
		hlslUniforms: res.HLSL.Uniforms,
		hlslDisplace: res.HLSL.Displace,
		hlslSurface:  res.HLSL.Surface,
	}
	matID := vm.registerMaterial3D(cm)
	return engine.ObjectValue(vm.buildMat3DDescObj(r, copyPropsObj, matID, cm.gen)), nil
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

func parsePoint2(v any) geom.Point {
	if mo, ok := v.([]any); ok && len(mo) >= 2 {
		mx, _ := asFloat(mo[0])
		my, _ := asFloat(mo[1])
		return geom.Point{X: float32(mx), Y: float32(my)}
	}
	return geom.Point{}
}

func lookupShaderAsset(vm *workerVM, id int64, ctx string) (*shader.Shader, error) {
	sh, found := vm.eng.assets.Shader(id)
	if !found {
		return nil, fmt.Errorf("%s: unknown custom shader handle #%d", ctx, id)
	}
	return sh, nil
}

func resolveShaderProp(
	vm *workerVM, r *engine.Realm, propsObj *engine.Object, sv engine.Value, label string,
	uniforms map[string]any, imgs *[4]*hk.Bitmap,
) (*shader.Shader, bool, error) {
	var sh *shader.Shader
	if cd, isCD := vm.resolveShaderDesc(sv); isCD {
		if !cd.enabled {
			return nil, false, nil
		}
		if cd.shader != nil {
			sh = cd.shader
			for k, v := range cd.uniforms {
				uniforms[k] = v
			}
			if imgs != nil {
				bindImageIDs(vm, cd.imageIDs, imgs)
			}
		}
	} else if kind, id, ok := extractAssetHandle(r, sv); ok && kind == "shader" {
		var err error
		if sh, err = lookupShaderAsset(vm, id, label); err != nil {
			return nil, true, err
		}
	}
	if sh != nil {
		if uv, ok := propVal(r, propsObj, keyUniforms); ok && uv.IsObject() {
			if raw, err := vm.rt.ToGo(uv); err == nil {
				mergeUniforms(uniforms, raw)
			}
		}
	}
	return sh, true, nil
}

// buildShaderFillElement mounts a full-GPU procedural shader box.
func (vm *workerVM) buildShaderFillElement(r *engine.Realm, propsObj *engine.Object) (*ui.Element, error) {
	el := ui.Box()
	if vm.audioOnly || propsObj == nil {
		return el, nil
	}
	var s *shader.Shader
	uniforms := initUniforms(vm)
	var imgs [4]*hk.Bitmap

	if sv, ok := propVal(r, propsObj, keyShader); ok && sv.IsObject() {
		var enabled bool
		var err error
		s, enabled, err = resolveShaderProp(vm, r, propsObj, sv, "<ShaderFill>", uniforms, &imgs)
		if err != nil {
			return el, err
		}
		if !enabled {
			return el, nil
		}
	}
	if s == nil {
		return el, fmt.Errorf("<ShaderFill>: requires a shader prop from shader(...) or assets.shader(...)")
	}

	radius, _ := propFloat(r, propsObj, keyRadius)
	backdropBlur, _ := propFloat(r, propsObj, keyBackdropBlur)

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
	el.Draw = func(p *hk.Painter, rect geom.Rect) { s.Draw(p, rect, opts) }
	return el, nil
}

func bindDescriptorImages(vm *workerVM, raw any, dst *[4]*hk.Bitmap) {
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

func safeShaderEffect(sh *shader.Shader, opts shader.Options, label string) (out hk.LayerEffect, effectErr error) {
	defer func() {
		if rec := recover(); rec != nil {
			effectErr = fmt.Errorf("%s: %v", label, rec)
		}
	}()
	return sh.Effect(opts), nil
}

func buildUIEffectFromDesc(vm *workerVM, cd *compiledShaderDesc) (hk.LayerEffect, bool, error) {
	if !cd.enabled || cd.shader == nil {
		return nil, false, nil
	}
	uniforms := initUniforms(vm)
	for k, v := range cd.uniforms {
		uniforms[k] = v
	}
	var imgs [4]*hk.Bitmap
	bindImageIDs(vm, cd.imageIDs, &imgs)
	out, effectErr := safeShaderEffect(cd.shader, shader.Options{Uniforms: uniforms, Images: imgs, MaxSampleOffset: cd.maxOffset}, "effect")
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

func applyEffectProp(vm *workerVM, el *ui.Element, ev engine.Value) error {
	if ev.IsNullish() || ev.IsFalse() {
		return nil
	}
	if gp, ok := extractGlowParams(vm.rt.Realm(), ev); ok {
		if fx, has, err := buildGlowUIEffect(vm, ev, gp, nil, nil); err == nil && has {
			el.Style.Effects = []hk.LayerEffect{fx}
			return nil
		}
	}
	if cd, ok := vm.resolveShaderDesc(ev); ok {
		if fx, has, err := buildUIEffectFromDesc(vm, cd); err != nil || !has {
			return err
		} else {
			el.Style.Effects = []hk.LayerEffect{fx}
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
		el.Style.Effects = []hk.LayerEffect{fx}
		return nil
	}
}

func buildUIEffect(vm *workerVM, raw any) (hk.LayerEffect, bool, error) {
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
	var imgs [4]*hk.Bitmap
	bindDescriptorImages(vm, m["imageIds"], &imgs)

	var fx *shader.Shader
	if shMap, ok := m["shader"].(map[string]any); ok {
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
	shader    *shader.Shader
	tmplKey   string
	uniforms  map[string]any
	maxOffset geom.Point
	kind      shader.EffectKind
	canFuse   bool
}

func buildFusedUIEffect(stages []rawEffectStage) (hk.LayerEffect, bool, error) {
	fuseStages := make([]shader.FuseStage, len(stages))
	for i, st := range stages {
		fuseStages[i] = shader.FuseStage{Key: st.tmplKey, Shader: st.shader}
	}
	fused, err := shader.FuseEffects(fuseStages)
	if err != nil {
		return nil, false, err
	}
	mergedUniforms := make(map[string]any, len(stages)*4)
	for i, st := range stages {
		uMap := fused.UniformMaps[i]
		for k, v := range st.uniforms {
			if renamed, ok := uMap[k]; ok {
				mergedUniforms[renamed] = v
			}
		}
	}
	out, effectErr := safeShaderEffect(fused.Shader, shader.Options{Uniforms: mergedUniforms, MaxSampleOffset: stages[0].maxOffset}, "fused effect")
	if effectErr != nil {
		return nil, false, effectErr
	}
	return out, true, nil
}

func parseRawEffectStageVal(vm *workerVM, ev engine.Value) (rawEffectStage, bool) {
	if cd, ok := vm.resolveShaderDesc(ev); ok {
		if !cd.enabled || !cd.isEffect || cd.shader == nil {
			return rawEffectStage{}, false
		}
		kind, canFuse := cd.shader.Inspect()
		if !canFuse {
			return rawEffectStage{}, false
		}
		uniforms := initUniforms(vm)
		for k, v := range cd.uniforms {
			uniforms[k] = v
		}
		return rawEffectStage{
			shader:    cd.shader,
			tmplKey:   cd.tmplKey,
			uniforms:  uniforms,
			maxOffset: cd.maxOffset,
			kind:      kind,
			canFuse:   true,
		}, true
	}
	return rawEffectStage{}, false
}

func collectEffectsProp(vm *workerVM, propsObj *engine.Object) ([]hk.LayerEffect, error) {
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

	buildOne := func(v engine.Value) (hk.LayerEffect, bool, error) {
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
		return []hk.LayerEffect{fx}, nil
	}

	out := make([]hk.LayerEffect, 0, len(itemVals))
	var pending []rawEffectStage
	flushPending := func() error {
		if len(pending) == 0 {
			return nil
		}
		if len(pending) == 1 {
			st := pending[0]
			fx, effectErr := safeShaderEffect(st.shader, shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset}, "effect")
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
				singleFx, serr := safeShaderEffect(st.shader, shader.Options{Uniforms: st.uniforms, MaxSampleOffset: st.maxOffset}, "effect")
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
				if !fusible || st.kind != shader.EffectColor {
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
		if len(pending) > 0 && st.kind != shader.EffectColor {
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

func applyGlassProp(vm *workerVM, el *ui.Element, gv engine.Value) error {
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
	el.Style.Glass = &g
	return nil
}

func applyBackdropBlurProp(r *engine.Realm, el *ui.Element, v engine.Value) {
	if n, err := r.ToNumber(v); err == nil && n > 0 {
		b := glass.Blur{Radius: float32(n)}
		el.Style.BackdropBlur = &b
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
