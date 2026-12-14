package engine

import (
	"encoding/binary"
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"unsafe"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/three"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

// Pre-interned property keys for zero-overhead 3D scene decoding per frame.
var (
	keyScene3D       = engine.InternKey("__scene3d")
	keyScene3DEval   = engine.InternKey("__scene3dEval")
	keyHdr           = engine.InternKey("hdr")
	keyCam           = engine.InternKey("cam")
	keyEnvMapID      = engine.InternKey("envMapId")
	keyLights        = engine.InternKey("lights")
	keyAmbient       = engine.InternKey("ambient")
	keyHemiSky       = engine.InternKey("hemiSky")
	keyHemiGround    = engine.InternKey("hemiGround")
	keyHemiDir       = engine.InternKey("hemiDir")
	keyDirs          = engine.InternKey("dirs")
	keyPoints        = engine.InternKey("points")
	keySpots         = engine.InternKey("spots")
	keyDir           = engine.InternKey("dir")
	keyPos           = engine.InternKey("pos")
	keyColor3D       = engine.InternKey("color")
	keyDistance      = engine.InternKey("distance")
	keyDecay         = engine.InternKey("decay")
	keyCosInner      = engine.InternKey("cosInner")
	keyCosOuter      = engine.InternKey("cosOuter")
	keyShadow        = engine.InternKey("shadow")
	keyLightIndex    = engine.InternKey("lightIndex")
	keyMapSize       = engine.InternKey("mapSize")
	keyBias          = engine.InternKey("bias")
	keyNormalBias    = engine.InternKey("normalBias")
	keyLightViewProj = engine.InternKey("lightViewProj")
	keyGLDepth       = engine.InternKey("glDepth")
	keyDraws         = engine.InternKey("draws")
	keyMeshID        = engine.InternKey("meshId")
	keyModelID       = engine.InternKey("modelId")
	keyMatBuf        = engine.InternKey("matBuf")
	keyTextures      = engine.InternKey("textures")
	keyParentWorld   = engine.InternKey("parentWorld")
	keyMatrices      = engine.InternKey("matrices")
	keyColors3D      = engine.InternKey("colors")
	keyEmissives     = engine.InternKey("emissives")
	keyRenderOrder   = engine.InternKey("renderOrder")
	keyCastShadow    = engine.InternKey("castShadow")
	keyReceiveShadow = engine.InternKey("receiveShadow")
	keyRTSlot        = engine.InternKey("rtSlot")
	keyVirtualCanvas = engine.InternKey("virtualCanvas")
	keyAssetKind3D   = engine.InternKey("assetKind")
	keyAssetID3D     = engine.InternKey("assetId")
	keyWrapS         = engine.InternKey("wrapS")
	keyWrapT         = engine.InternKey("wrapT")
	keyRepeat        = engine.InternKey("repeat")
	keyCenter        = engine.InternKey("center")
	keyRotation      = engine.InternKey("rotation")
	keyFlipY         = engine.InternKey("flipY")
	keySRGB          = engine.InternKey("srgb")
	keyNearest       = engine.InternKey("nearest")
	keyBuf           = engine.InternKey("buf")
	keyLen           = engine.InternKey("len")
	keyObjs          = engine.InternKey("objs")
	keyNativeMeshID  = engine.InternKey("_meshId")
	keyNativeVCount  = engine.InternKey("_vertexCount")
	keyNativeICount  = engine.InternKey("_indexCount")
	keyToGeomData    = engine.InternKey("toGeometryData")
	keyPositions     = engine.InternKey("positions")
	keyNormals       = engine.InternKey("normals")
	keyUVs           = engine.InternKey("uvs")
	keyTangents      = engine.InternKey("tangents")
	keyIndices           = engine.InternKey("indices")
	keyShaderMat         = engine.InternKey("shaderMat")
	keyCacheKey          = engine.InternKey("cacheKey")
	keySkinIndices       = engine.InternKey("skinIndices")
	keySkinWeights       = engine.InternKey("skinWeights")
	keyBoneMatrices      = engine.InternKey("boneMatrices")
	keyBindMatrix        = engine.InternKey("bindMatrix")
	keyBindMatrixInverse = engine.InternKey("bindMatrixInverse")
	keyAnimation         = engine.InternKey("animation")
	keyTime              = engine.InternKey("time")
	keyMorphWeights      = engine.InternKey("morphWeights")
)

func (vm *workerVM) acquireCanvas3D(slot, w, h int) *hk.Canvas3D {
	for len(vm.canvases3D) <= slot {
		vm.canvases3D = append(vm.canvases3D, nil)
	}
	if cv := vm.canvases3D[slot]; cv != nil {
		cv.Resize(w, h)
		return cv
	}
	cv := hk.NewCanvas3D(w, h)
	vm.canvases3D[slot] = cv
	return cv
}

func extractFloat32Slice(r *engine.Realm, v engine.Value) ([]float32, error) {
	if v.IsNullish() || !v.IsObject() {
		return nil, nil
	}
	obj := v.AsObject()
	if raw, ok := obj.TypedArrayElements(); ok {
		if f32, ok2 := raw.([]float32); ok2 {
			return f32, nil
		}
		if f64, ok2 := raw.([]float64); ok2 {
			out := make([]float32, len(f64))
			for i, x := range f64 {
				out[i] = float32(x)
			}
			return out, nil
		}
	}
	nums, err := jsFloatSlice(r, v)
	if err != nil {
		return nil, err
	}
	out := make([]float32, len(nums))
	for i, x := range nums {
		out[i] = float32(x)
	}
	return out, nil
}

func extractUint32Slice(r *engine.Realm, v engine.Value) ([]uint32, error) {
	if v.IsNullish() || !v.IsObject() {
		return nil, nil
	}
	obj := v.AsObject()
	if raw, ok := obj.TypedArrayElements(); ok {
		switch s := raw.(type) {
		case []uint32:
			return s, nil
		case []uint16:
			out := make([]uint32, len(s))
			for i, x := range s {
				out[i] = uint32(x)
			}
			return out, nil
		case []int32:
			out := make([]uint32, len(s))
			for i, x := range s {
				out[i] = uint32(x)
			}
			return out, nil
		}
	}
	nums, err := jsFloatSlice(r, v)
	if err != nil {
		return nil, err
	}
	out := make([]uint32, len(nums))
	for i, x := range nums {
		out[i] = uint32(x)
	}
	return out, nil
}

func float32SliceToArrayBuffer(r *engine.Realm, s []float32) (engine.Value, error) {
	b := make([]byte, len(s)*4)
	if len(s) > 0 {
		copy(b, unsafe.Slice((*byte)(unsafe.Pointer(&s[0])), len(s)*4))
	}
	ab, err := r.NewArrayBuffer(b)
	if err != nil {
		return moejs.Undefined(), err
	}
	return engine.ObjectValue(ab), nil
}

func uint32SliceToArrayBuffer(r *engine.Realm, s []uint32) (engine.Value, error) {
	b := make([]byte, len(s)*4)
	if len(s) > 0 {
		copy(b, unsafe.Slice((*byte)(unsafe.Pointer(&s[0])), len(s)*4))
	}
	ab, err := r.NewArrayBuffer(b)
	if err != nil {
		return moejs.Undefined(), err
	}
	return engine.ObjectValue(ab), nil
}

func hashGeometry3D(pos, norm, uv, tan []float32, idx []uint32) uint64 {
	h := fnv.New64a()
	var hdr [20]byte
	binary.LittleEndian.PutUint32(hdr[0:], uint32(len(pos)))
	binary.LittleEndian.PutUint32(hdr[4:], uint32(len(norm)))
	binary.LittleEndian.PutUint32(hdr[8:], uint32(len(uv)))
	binary.LittleEndian.PutUint32(hdr[12:], uint32(len(tan)))
	binary.LittleEndian.PutUint32(hdr[16:], uint32(len(idx)))
	_, _ = h.Write(hdr[:])
	writeF32 := func(s []float32) {
		if len(s) > 0 {
			_, _ = h.Write(unsafe.Slice((*byte)(unsafe.Pointer(&s[0])), len(s)*4))
		}
	}
	writeF32(pos)
	writeF32(norm)
	writeF32(uv)
	writeF32(tan)
	if len(idx) > 0 {
		_, _ = h.Write(unsafe.Slice((*byte)(unsafe.Pointer(&idx[0])), len(idx)*4))
	}
	return h.Sum64()
}

func (vm *workerVM) registerGeometryData(pos, norm, uv, tan []float32, idx []uint32) (int64, int, int, error) {
	vCount := len(pos) / 3
	if vCount == 0 {
		return 0, 0, 0, errors.New("3d geometry requires non-empty positions")
	}
	if len(idx) == 0 {
		idx = make([]uint32, vCount)
		for i := range vCount {
			idx[i] = uint32(i)
		}
	}
	h := hashGeometry3D(pos, norm, uv, tan, idx)
	id := vm.eng.assets.RegisterMesh3D(h, func() *hk.Mesh3D {
		verts := make([]hk.Vertex3D, vCount)
		for i := range vCount {
			verts[i].Pos = [3]float32{pos[i*3], pos[i*3+1], pos[i*3+2]}
			if i*3+2 < len(norm) {
				verts[i].Normal = [3]float32{norm[i*3], norm[i*3+1], norm[i*3+2]}
			} else {
				verts[i].Normal = [3]float32{0, 1, 0}
			}
			if i*2+1 < len(uv) {
				verts[i].UV = [2]float32{uv[i*2], uv[i*2+1]}
			}
		}
		var tangents [][4]float32
		if len(tan) >= vCount*4 {
			tangents = make([][4]float32, vCount)
			for i := range vCount {
				tangents[i] = [4]float32{tan[i*4], tan[i*4+1], tan[i*4+2], tan[i*4+3]}
			}
		}
		idxCopy := append([]uint32(nil), idx...)
		return hk.NewMesh3D(verts, tangents, idxCopy)
	})
	return id, vCount, len(idx), nil
}

// ---------- Native Go 3D Hot-Path Bridges ----------

func (vm *workerVM) jsBuildGeometry3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	kind := int(argNum(r, args, 0, -1))
	params, err := extractFloat32Slice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), err
	}
	extra, err := extractFloat32Slice(r, moejs.Arg(args, 2))
	if err != nil {
		return moejs.Undefined(), err
	}
	hash := three.HashGeometrySpec(kind, params, extra)
	var buildErr error
	id := vm.eng.assets.RegisterMesh3D(hash, func() *hk.Mesh3D {
		m, e := three.BuildGeometry(kind, params, extra)
		if e != nil {
			buildErr = e
			return nil
		}
		return m
	})
	if buildErr != nil {
		return moejs.Undefined(), buildErr
	}
	mesh, _ := vm.eng.assets.Mesh3D(id)
	vc, ic := 0, 0
	if mesh != nil {
		vc, ic = mesh.VertexCount(), mesh.IndexCount()
	}
	return newJSObj(r, map[string]engine.Value{
		"id":          moejs.Int(id),
		"vertexCount": moejs.Int(int64(vc)),
		"indexCount":  moejs.Int(int64(ic)),
	}), nil
}

func (vm *workerVM) jsReadGeometry3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	id := int64(argNum(r, args, 0, 0))
	mesh, ok := vm.eng.assets.Mesh3D(id)
	if !ok || mesh == nil {
		return moejs.Undefined(), nil
	}
	pos, norm, uv, idx := three.MeshToArrays(mesh)
	abPos, err := float32SliceToArrayBuffer(r, pos)
	if err != nil {
		return moejs.Undefined(), err
	}
	abNorm, err := float32SliceToArrayBuffer(r, norm)
	if err != nil {
		return moejs.Undefined(), err
	}
	abUV, err := float32SliceToArrayBuffer(r, uv)
	if err != nil {
		return moejs.Undefined(), err
	}
	abIdx, err := uint32SliceToArrayBuffer(r, idx)
	if err != nil {
		return moejs.Undefined(), err
	}
	return newJSObj(r, map[string]engine.Value{
		"positions": abPos,
		"normals":   abNorm,
		"uvs":       abUV,
		"indices":   abIdx,
	}), nil
}

func (vm *workerVM) jsMergeGeometries3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	idsF, err := jsFloatSlice(r, moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	meshes := make([]*hk.Mesh3D, 0, len(idsF))
	h := fnv.New64a()
	_, _ = h.Write([]byte("AM3D_MERGE_V1"))
	var idBuf [8]byte
	for _, f := range idsF {
		id := int64(f)
		if m, ok := vm.eng.assets.Mesh3D(id); ok && m != nil {
			meshes = append(meshes, m)
			binary.LittleEndian.PutUint64(idBuf[:], uint64(id))
			_, _ = h.Write(idBuf[:])
		}
	}
	id := vm.eng.assets.RegisterMesh3D(h.Sum64(), func() *hk.Mesh3D {
		return three.MergeMeshes(meshes)
	})
	mesh, _ := vm.eng.assets.Mesh3D(id)
	vc, ic := 0, 0
	if mesh != nil {
		vc, ic = mesh.VertexCount(), mesh.IndexCount()
	}
	return newJSObj(r, map[string]engine.Value{
		"id":          moejs.Int(id),
		"vertexCount": moejs.Int(int64(vc)),
		"indexCount":  moejs.Int(int64(ic)),
	}), nil
}

func (vm *workerVM) jsComputeNormals3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pos, err := extractFloat32Slice(r, moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	idx, err := extractUint32Slice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), err
	}
	norms := three.ComputeVertexNormals(pos, idx)
	return float32SliceToArrayBuffer(r, norms)
}

func (vm *workerVM) jsComposeMatrices3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pos, err := extractFloat32Slice(r, moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	rot, err := extractFloat32Slice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), err
	}
	scl, err := extractFloat32Slice(r, moejs.Arg(args, 2))
	if err != nil {
		return moejs.Undefined(), err
	}
	count := int(argNum(r, args, 3, float64(len(pos)/3)))
	outVal := moejs.Arg(args, 4)
	if !outVal.IsObject() {
		return moejs.Undefined(), errors.New("composeMatrices3D requires output Float32Array")
	}
	rawOut, ok := outVal.AsObject().TypedArrayElements()
	outF32, ok2 := rawOut.([]float32)
	if !ok || !ok2 || len(outF32) < count*16 {
		return moejs.Undefined(), errors.New("composeMatrices3D output must be a Float32Array of length >= count*16")
	}
	three.ComposeMatrices(pos, rot, scl, count, outF32)
	return outVal, nil
}

func (vm *workerVM) jsEvalCatmullRom3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pts, err := extractFloat32Slice(r, moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	closed := moejs.Arg(args, 1).IsTrue()
	tension := float32(argNum(r, args, 2, 0.5))
	u := float32(argNum(r, args, 3, 0))
	pos, tan, totalLen := three.EvalCatmullRom3D(pts, closed, tension, u)
	arr := r.NewArrayFromSlice([]engine.Value{
		moejs.Number(float64(pos[0])), moejs.Number(float64(pos[1])), moejs.Number(float64(pos[2])),
		moejs.Number(float64(tan[0])), moejs.Number(float64(tan[1])), moejs.Number(float64(tan[2])),
		moejs.Number(float64(totalLen)),
	})
	return engine.ObjectValue(arr), nil
}

// jsRegisterGeometry3D registers a custom BufferGeometry / GeometryData on demand
// from JS and returns its deduplicated Mesh3D asset ID.
func (vm *workerVM) jsRegisterGeometry3D(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pos, err := extractFloat32Slice(r, moejs.Arg(args, 0))
	if err != nil {
		return moejs.Undefined(), err
	}
	norm, err := extractFloat32Slice(r, moejs.Arg(args, 1))
	if err != nil {
		return moejs.Undefined(), err
	}
	uv, err := extractFloat32Slice(r, moejs.Arg(args, 2))
	if err != nil {
		return moejs.Undefined(), err
	}
	tan, err := extractFloat32Slice(r, moejs.Arg(args, 3))
	if err != nil {
		return moejs.Undefined(), err
	}
	idx, err := extractUint32Slice(r, moejs.Arg(args, 4))
	if err != nil {
		return moejs.Undefined(), err
	}
	id, _, _, err := vm.registerGeometryData(pos, norm, uv, tan, idx)
	if err != nil {
		return moejs.Undefined(), err
	}
	return moejs.Int(id), nil
}

// jsAssetsGeometry handles `assets.geometry(geo)` inside setup(assets).
// Native Go-built BufferGeometry hits the O(1) fast path without hydrating JS arrays!
func (vm *workerVM) jsAssetsGeometry(r *engine.Realm, arg engine.Value) (engine.Value, error) {
	if !arg.IsObject() {
		return moejs.Undefined(), errors.New("assets.geometry expects a BufferGeometry or GeometryData object")
	}
	argObj := arg.AsObject()
	if idv, ok := propVal(r, argObj, keyNativeMeshID); ok && idv.IsNumber() {
		if existingID := int64(idv.AsNumber()); existingID > 0 {
			vc, ic := 0, 0
			if mesh, ok := vm.eng.assets.Mesh3D(existingID); ok && mesh != nil {
				vc, ic = mesh.VertexCount(), mesh.IndexCount()
			} else {
				if vcv, ok := propVal(r, argObj, keyNativeVCount); ok && vcv.IsNumber() {
					vc = int(vcv.AsNumber())
				}
				if icv, ok := propVal(r, argObj, keyNativeICount); ok && icv.IsNumber() {
					ic = int(icv.AsNumber())
				}
			}
			return newJSObj(r, map[string]engine.Value{
				"__amAsset":   moejs.String("geometry"),
				"id":          moejs.Int(existingID),
				"vertexCount": moejs.Int(int64(vc)),
				"indexCount":  moejs.Int(int64(ic)),
			}), nil
		}
	}

	dataVal := arg
	if toDataFn, err := argObj.Get(r, keyToGeomData, arg); err == nil && engine.IsCallable(toDataFn) {
		res, err := vm.rt.CallFunction(toDataFn, arg)
		if err != nil {
			return moejs.Undefined(), err
		}
		dataVal = res
	}
	if !dataVal.IsObject() {
		return moejs.Undefined(), errors.New("assets.geometry: invalid geometry data")
	}
	o := dataVal.AsObject()
	getField := func(k engine.PropertyKey) engine.Value {
		v, _ := o.Get(r, k, dataVal)
		return v
	}
	pos, err := extractFloat32Slice(r, getField(keyPositions))
	if err != nil {
		return moejs.Undefined(), err
	}
	norm, _ := extractFloat32Slice(r, getField(keyNormals))
	uv, _ := extractFloat32Slice(r, getField(keyUVs))
	tan, _ := extractFloat32Slice(r, getField(keyTangents))
	idx, _ := extractUint32Slice(r, getField(keyIndices))

	id, vCount, iCount, err := vm.registerGeometryData(pos, norm, uv, tan, idx)
	if err != nil {
		return moejs.Undefined(), err
	}
	return newJSObj(r, map[string]engine.Value{
		"__amAsset":   moejs.String("geometry"),
		"id":          moejs.Int(id),
		"vertexCount": moejs.Int(int64(vCount)),
		"indexCount":  moejs.Int(int64(iCount)),
	}), nil
}

// ---------- <RenderTexture> & <__Canvas3D> Mounting ----------

type renderTextureCaptureEffect struct {
	target **hk.Bitmap
}

func (fx *renderTextureCaptureEffect) EffectMargin() hk.Point { return hk.Point{} }
func (fx *renderTextureCaptureEffect) ExactLayerSize() bool   { return true }
func (fx *renderTextureCaptureEffect) PaintEffect(_ *hk.Painter, _ hk.Rect, content *hk.Bitmap, _ hk.Point) {
	if fx.target != nil {
		*fx.target = content
	}
}

func (vm *workerVM) buildRenderTextureElement(r *engine.Realm, propsObj *engine.Object) (*ui.Element, error) {
	slot := int(propFloatOr(r, propsObj, "slot", -1))
	w := max(1, int(math.Round(propFloatOr(r, propsObj, "width", 512))))
	h := max(1, int(math.Round(propFloatOr(r, propsObj, "height", 512))))
	el := ui.Box()
	el.Style.Absolute = true
	el.Style.Top = ui.Px(0)
	el.Style.Left = ui.Px(0)
	el.Style.Width = ui.Px(float32(w))
	el.Style.Height = ui.Px(float32(h))
	if slot >= 0 && slot < len(vm.renderTexSlots) {
		el.Style.Effect = &renderTextureCaptureEffect{target: &vm.renderTexSlots[slot]}
	}
	return el, nil
}

type rtTextureBinding struct {
	drawIdx       int
	channel       int
	rtSlot        int
	shaderTexSlot int // >=0 mirrors bitmap into Material.ShaderTextures[shaderTexSlot]
}

type vcTextureBinding struct {
	drawIdx       int
	channel       int
	w, h          int
	hash          uint64 // non-zero content hash enables static VirtualCanvas GPU bitmap caching
	cmds          []amcanvas.DrawCmd
	shaderTexSlot int
}

type vcCacheEntry struct {
	cv        *hk.Canvas
	w, h      int
	lastFrame uint64
}

var vcCmdCache = adt.NewBoundedCache[uint64, []amcanvas.DrawCmd](adt.BoundedCacheOptions{
	InitCap:    64,
	MaxEntries: 512,
	FIFO:       true,
})

const maxVCBitmapCache = 256

func (vm *workerVM) evalScene3DProp(r *engine.Realm, propsObj *engine.Object) (*engine.Object, error) {
	if propsObj == nil {
		return nil, nil
	}
	if s3Val, ok := propVal(r, propsObj, keyScene3D); ok && s3Val.IsObject() {
		return s3Val.AsObject(), nil
	}
	if evalFn, ok := propVal(r, propsObj, keyScene3DEval); ok && engine.IsCallable(evalFn) {
		res, err := vm.rt.CallFunction(evalFn, moejs.Undefined())
		if err != nil {
			return nil, err
		}
		if res.IsObject() {
			return res.AsObject(), nil
		}
	}
	return nil, nil
}

func hashVirtualCanvasBuf(r *engine.Realm, w, h int, bufVal engine.Value, nLen int, objsVal engine.Value) (uint64, bool) {
	if nLen <= 0 || !bufVal.IsObject() {
		return 0, false
	}
	rawElems, ok := bufVal.AsObject().TypedArrayElements()
	data, ok2 := rawElems.([]float32)
	if !ok || !ok2 {
		return 0, false
	}
	if nLen > len(data) {
		nLen = len(data)
	}
	hf := fnv.New64a()
	var hdr [12]byte
	binary.LittleEndian.PutUint32(hdr[0:], uint32(w))
	binary.LittleEndian.PutUint32(hdr[4:], uint32(h))
	binary.LittleEndian.PutUint32(hdr[8:], uint32(nLen))
	_, _ = hf.Write(hdr[:])
	if nLen > 0 {
		_, _ = hf.Write(unsafe.Slice((*byte)(unsafe.Pointer(&data[0])), nLen*4))
	}
	if objsVal.IsObject() {
		oo := objsVal.AsObject()
		nObj, _ := r.LengthOfArrayLike(oo)
		var tag [8]byte
		binary.LittleEndian.PutUint64(tag[:], uint64(nObj))
		_, _ = hf.Write(tag[:])
		for i := int64(0); i < nObj; i++ {
			v, _ := oo.Get(r, engine.IndexKey(uint32(i)), objsVal)
			switch {
			case v.IsNullish():
				_, _ = hf.Write([]byte{0})
			case v.IsString():
				s := v.AsString().GoString()
				binary.LittleEndian.PutUint32(tag[:4], uint32(len(s)))
				_, _ = hf.Write([]byte{1})
				_, _ = hf.Write(tag[:4])
				_, _ = hf.Write([]byte(s))
			case v.IsNumber():
				binary.LittleEndian.PutUint64(tag[:], math.Float64bits(v.AsNumber()))
				_, _ = hf.Write([]byte{2})
				_, _ = hf.Write(tag[:])
			case v.IsBool():
				if v.IsTrue() {
					_, _ = hf.Write([]byte{3, 1})
				} else {
					_, _ = hf.Write([]byte{3, 0})
				}
			case v.IsObject():
				if kind, aid, ok := extractAssetHandle(r, v); ok && kind == "image" {
					binary.LittleEndian.PutUint64(tag[:], uint64(aid))
					_, _ = hf.Write([]byte{4})
					_, _ = hf.Write([]byte(kind))
					_, _ = hf.Write(tag[:])
				} else {
					// Dynamic asset (gif/video) or unknown object (gradient/pattern) -> dynamic path.
					return 0, false
				}
			default:
				return 0, false
			}
		}
	}
	sum := hf.Sum64()
	if sum == 0 {
		sum = 1
	}
	return sum, true
}

func (vm *workerVM) acquireCachedVirtualCanvas(p *hk.Painter, vb vcTextureBinding, strokeCache *amcanvas.TextStrokeCache) (*hk.Bitmap, bool) {
	if vm.vcBitmapCache == nil {
		vm.vcBitmapCache = make(map[uint64]*vcCacheEntry, 64)
	}
	if entry, ok := vm.vcBitmapCache[vb.hash]; ok && entry.w == vb.w && entry.h == vb.h {
		entry.lastFrame = vm.vcCacheFrame
		return entry.cv.Bitmap(), false
	}
	if len(vm.vcBitmapCache) >= maxVCBitmapCache {
		var oldestKey uint64
		var oldestFrame uint64 = ^uint64(0)
		for k, e := range vm.vcBitmapCache {
			if e.lastFrame < oldestFrame {
				oldestFrame = e.lastFrame
				oldestKey = k
			}
		}
		delete(vm.vcBitmapCache, oldestKey)
	}
	cv2d := hk.NewCanvas(vb.w, vb.h)
	cv2d.Draw(p, func(cp *hk.Painter) {
		amcanvas.Replay(cp, hk.Rect{W: float32(vb.w), H: float32(vb.h)}, vb.cmds, strokeCache)
	})
	vm.vcBitmapCache[vb.hash] = &vcCacheEntry{cv: cv2d, w: vb.w, h: vb.h, lastFrame: vm.vcCacheFrame}
	return cv2d.Bitmap(), true
}

func setDrawTexBitmap(d *hk.DrawCmd3D, channel int, shaderTexSlot int, bmp *hk.Bitmap) {
	switch channel {
	case 0:
		d.Material.Map.Bitmap = bmp
	case 1:
		d.Material.NormalMap.Bitmap = bmp
	case 2:
		d.Material.RoughnessMap.Bitmap = bmp
	case 3:
		d.Material.MetalnessMap.Bitmap = bmp
	case 4:
		d.Material.EmissiveMap.Bitmap = bmp
	case 5:
		d.Material.AOMap.Bitmap = bmp
	case 6:
		d.Material.AlphaMap.Bitmap = bmp
	case 7:
		d.Material.ToonMap.Bitmap = bmp
	case 8:
		d.Material.SphereMap.Bitmap = bmp
	}
	if shaderTexSlot >= 0 && shaderTexSlot < 7 {
		d.Material.ShaderTextures[shaderTexSlot].Bitmap = bmp
	}
}

func (vm *workerVM) buildCanvas3DElement(r *engine.Realm, propsObj *engine.Object) (*ui.Element, []*hk.Bitmap, error) {
	el := ui.Box()
	if vm.audioOnly || vm.skipCanvas || propsObj == nil {
		return el, nil, nil
	}

	var (
		frame      hk.Frame3D
		rtBindings []rtTextureBinding
		vcBindings []vcTextureBinding
		maxRTSlot  int
	)
	if ps3, ok := vm.precomp.nextScene3D(); ok {
		frame = ps3.frame
		rtBindings = ps3.rtBindings
		vcBindings = ps3.vcBindings
		maxRTSlot = ps3.maxRTSlot
	} else {
		s3Obj, err := vm.evalScene3DProp(r, propsObj)
		if err != nil {
			return el, nil, err
		}
		if s3Obj == nil {
			return el, nil, nil
		}
		frame, rtBindings, vcBindings, maxRTSlot, err = vm.decodeScene3DObject(r, s3Obj)
		if err != nil {
			return el, nil, err
		}
	}

	var rtSlots []*hk.Bitmap
	if maxRTSlot >= 0 {
		rtSlots = make([]*hk.Bitmap, maxRTSlot+1)
	}

	c3dSlot := vm.canvas3DSlot
	vm.canvas3DSlot++

	vcOffSlots := make([]int, len(vcBindings))
	for i, vb := range vcBindings {
		if vb.hash == 0 {
			vcOffSlots[i] = vm.offscreenSlot
			vm.offscreenSlot++
		} else {
			vcOffSlots[i] = -1
		}
	}
	strokeCache := vm.strokeCache
	scale := vm.eng.spec.Scale
	if scale <= 0 {
		scale = 1
	}

	var prevNewlyCached []uint64
	el.DrawOver = func(p *hk.Painter, box hk.Rect) {
		pw := max(1, int(math.Round(float64(box.W*scale))))
		ph := max(1, int(math.Round(float64(box.H*scale))))

		if len(prevNewlyCached) > 0 {
			for _, h := range prevNewlyCached {
				delete(vm.vcBitmapCache, h)
			}
			prevNewlyCached = prevNewlyCached[:0]
		}
		if len(vcBindings) > 0 {
			vm.vcCacheFrame++
		}
		for i, vb := range vcBindings {
			var bmp *hk.Bitmap
			if vb.hash != 0 {
				var added bool
				bmp, added = vm.acquireCachedVirtualCanvas(p, vb, strokeCache)
				if added {
					prevNewlyCached = append(prevNewlyCached, vb.hash)
				}
			} else {
				cv2d := vm.acquireOffscreenCanvas(vcOffSlots[i], vb.w, vb.h)
				cv2d.Draw(p, func(cp *hk.Painter) {
					amcanvas.Replay(cp, hk.Rect{W: float32(vb.w), H: float32(vb.h)}, vb.cmds, strokeCache)
				})
				bmp = cv2d.Bitmap()
			}
			if vb.drawIdx < len(frame.Draws) {
				setDrawTexBitmap(&frame.Draws[vb.drawIdx], vb.channel, vb.shaderTexSlot, bmp)
			}
		}
		if p.GlyphAtlasFull() && len(prevNewlyCached) > 0 {
			for _, h := range prevNewlyCached {
				delete(vm.vcBitmapCache, h)
			}
			prevNewlyCached = prevNewlyCached[:0]
		}

		for _, rb := range rtBindings {
			if rb.rtSlot >= 0 && rb.rtSlot < len(rtSlots) && rb.drawIdx < len(frame.Draws) {
				setDrawTexBitmap(&frame.Draws[rb.drawIdx], rb.channel, rb.shaderTexSlot, rtSlots[rb.rtSlot])
			}
		}

		cv3d := vm.acquireCanvas3D(c3dSlot, pw, ph)
		cv3d.Draw3D(p, frame)
		p.Image(cv3d.Bitmap(), box, hk.FillBox)
	}
	return el, rtSlots, nil
}

// ---------- Fast Zero-Copy Flat Scene3D Packet Decoder ----------

func propF64(r *engine.Realm, o *engine.Object, k engine.PropertyKey, def float64) float64 {
	if v, ok := propVal(r, o, k); ok && v.IsNumber() {
		return v.AsNumber()
	}
	return def
}

func propBoolKey(r *engine.Realm, o *engine.Object, k engine.PropertyKey, def bool) bool {
	if v, ok := propBool(r, o, k); ok {
		return v
	}
	return def
}

func propStrKey(r *engine.Realm, o *engine.Object, k engine.PropertyKey, def string) string {
	if v, ok := propVal(r, o, k); ok && v.IsString() {
		return v.AsString().GoString()
	}
	return def
}

func (vm *workerVM) decodeScene3DObject(r *engine.Realm, o *engine.Object) (hk.Frame3D, []rtTextureBinding, []vcTextureBinding, int, error) {
	var f hk.Frame3D
	maxRTSlot := -1

	// 1. Flat 20-float header (MSAA, ClearColor, ToneMapping, Exposure, Env, Fog).
	var hdrEnvID int64
	if hv, ok := propVal(r, o, keyHdr); ok {
		if hb, err := extractFloat32Slice(r, hv); err == nil {
			three.ApplyFrameHeaderBuf(&f, hb)
			if len(hb) > 8 {
				hdrEnvID = int64(hb[8])
			}
		}
	}
	if envID := int64(propF64(r, o, keyEnvMapID, float64(hdrEnvID))); envID > 0 {
		if env, ok := vm.eng.assets.HDRI3D(envID); ok {
			f.EnvMap = env
		}
	}

	// 2. Flat 38-float Camera (View[16] + Proj[16] + Pos[3] + Near + Far + GLDepth).
	if cv, ok := propVal(r, o, keyCam); ok {
		if cb, err := extractFloat32Slice(r, cv); err == nil {
			f.Camera = three.DecodeCameraBuf(cb)
		}
	}

	// 3. Lights (small fixed count: <=4 dirs, <=8 points, <=4 spots, <=1 shadow).
	if lv, ok := propVal(r, o, keyLights); ok && lv.IsObject() {
		lo := lv.AsObject()
		if v, ok := propVal(r, lo, keyAmbient); ok {
			f.Lights.Ambient = readF32x4(r, v, [4]float32{})
		}
		if v, ok := propVal(r, lo, keyHemiSky); ok {
			f.Lights.HemiSky = readF32x4(r, v, [4]float32{})
		}
		if v, ok := propVal(r, lo, keyHemiGround); ok {
			f.Lights.HemiGround = readF32x4(r, v, [4]float32{})
		}
		if v, ok := propVal(r, lo, keyHemiDir); ok {
			f.Lights.HemiDir = readF32x3(r, v, [3]float32{0, 1, 0})
		}
		if dv, ok := propVal(r, lo, keyDirs); ok && dv.IsObject() {
			do := dv.AsObject()
			n, _ := r.LengthOfArrayLike(do)
			for i := int64(0); i < n && i < 4; i++ {
				item, _ := do.Get(r, engine.IndexKey(uint32(i)), dv)
				if !item.IsObject() {
					continue
				}
				io := item.AsObject()
				dirV, _ := propVal(r, io, keyDir)
				colV, _ := propVal(r, io, keyColor3D)
				f.Lights.DirLights[f.Lights.DirCount] = hk.DirLight3D{
					Dir:   readF32x3(r, dirV, [3]float32{0, 1, 0}),
					Color: readF32x4(r, colV, [4]float32{1, 1, 1, 1}),
				}
				f.Lights.DirCount++
			}
		}
		if pv, ok := propVal(r, lo, keyPoints); ok && pv.IsObject() {
			po := pv.AsObject()
			n, _ := r.LengthOfArrayLike(po)
			for i := int64(0); i < n && i < 8; i++ {
				item, _ := po.Get(r, engine.IndexKey(uint32(i)), pv)
				if !item.IsObject() {
					continue
				}
				io := item.AsObject()
				posV, _ := propVal(r, io, keyPos)
				colV, _ := propVal(r, io, keyColor3D)
				f.Lights.PointLights[f.Lights.PointCount] = hk.PointLight3D{
					Pos:      readF32x3(r, posV, [3]float32{}),
					Color:    readF32x4(r, colV, [4]float32{1, 1, 1, 1}),
					Distance: float32(propF64(r, io, keyDistance, 0)),
					Decay:    float32(propF64(r, io, keyDecay, 2)),
				}
				f.Lights.PointCount++
			}
		}
		if sv, ok := propVal(r, lo, keySpots); ok && sv.IsObject() {
			so := sv.AsObject()
			n, _ := r.LengthOfArrayLike(so)
			for i := int64(0); i < n && i < 4; i++ {
				item, _ := so.Get(r, engine.IndexKey(uint32(i)), sv)
				if !item.IsObject() {
					continue
				}
				io := item.AsObject()
				posV, _ := propVal(r, io, keyPos)
				dirV, _ := propVal(r, io, keyDir)
				colV, _ := propVal(r, io, keyColor3D)
				f.Lights.SpotLights[f.Lights.SpotCount] = hk.SpotLight3D{
					Pos:      readF32x3(r, posV, [3]float32{}),
					Dir:      readF32x3(r, dirV, [3]float32{0, -1, 0}),
					Color:    readF32x4(r, colV, [4]float32{1, 1, 1, 1}),
					Distance: float32(propF64(r, io, keyDistance, 0)),
					Decay:    float32(propF64(r, io, keyDecay, 2)),
					CosInner: float32(propF64(r, io, keyCosInner, 0.8)),
					CosOuter: float32(propF64(r, io, keyCosOuter, 0.5)),
				}
				f.Lights.SpotCount++
			}
		}
		if shv, ok := propVal(r, lo, keyShadow); ok && shv.IsObject() {
			sho := shv.AsObject()
			sType := hk.ShadowPCF
			if propStrKey(r, sho, keyType, "pcf") == "vsm" {
				sType = hk.ShadowVSM
			}
			lvp, _ := propVal(r, sho, keyLightViewProj)
			f.Lights.Shadow = hk.ShadowConfig3D{
				Enabled:       propBoolKey(r, sho, keyEnabled, true),
				Type:          sType,
				LightIndex:    int(propF64(r, sho, keyLightIndex, 0)),
				MapSize:       int(propF64(r, sho, keyMapSize, 1024)),
				Radius:        float32(propF64(r, sho, keyRadius, 2.5)),
				Bias:          float32(propF64(r, sho, keyBias, 0.001)),
				NormalBias:    float32(propF64(r, sho, keyNormalBias, 0.02)),
				LightViewProj: readF32x16(r, lvp),
				GLDepth:       propBoolKey(r, sho, keyGLDepth, true),
			}
		}
	}

	// 4. Zero-copy Draws (native Go PackInstances + 1-slice DecodeMaterialBuf + sparse textures).
	var rtBindings []rtTextureBinding
	var vcBindings []vcTextureBinding
	if dv, ok := propVal(r, o, keyDraws); ok && dv.IsObject() {
		do := dv.AsObject()
		n, _ := r.LengthOfArrayLike(do)
		f.Draws = make([]hk.DrawCmd3D, 0, n)
		instArena := make([]hk.Instance3D, 0, max(int(n), 16))
		for i := int64(0); i < n; i++ {
			item, _ := do.Get(r, engine.IndexKey(uint32(i)), dv)
			if !item.IsObject() {
				continue
			}
			io := item.AsObject()
			count := int(propF64(r, io, keyCount, 0))
			if count <= 0 {
				continue
			}
			matV, _ := propVal(r, io, keyMatrices)
			mats, _ := extractFloat32Slice(r, matV)
			if len(mats) < 16 {
				continue
			}
			var parentW, cols, emis []float32
			if pwv, ok := propVal(r, io, keyParentWorld); ok && pwv.IsObject() {
				parentW, _ = extractFloat32Slice(r, pwv)
			}
			if cv, ok := propVal(r, io, keyColors3D); ok && cv.IsObject() {
				cols, _ = extractFloat32Slice(r, cv)
			}
			if ev, ok := propVal(r, io, keyEmissives); ok && ev.IsObject() {
				emis, _ = extractFloat32Slice(r, ev)
			}
			insts := three.PackInstancesInto(instArena, parentW, mats, cols, emis, count)
			if len(insts) > 0 && len(instArena)+len(insts) <= cap(instArena) {
				instArena = instArena[:len(instArena)+len(insts)]
			}
			if len(insts) == 0 {
				continue
			}

			renderOrder := int32(propF64(r, io, keyRenderOrder, 0))
			castShadow := propBoolKey(r, io, keyCastShadow, false)
			recvShadow := propBoolKey(r, io, keyReceiveShadow, false)

			// glTF 2.0 / GLB model draw command (static fast path or rigged/animated/morphed).
			if modelID := int64(propF64(r, io, keyModelID, 0)); modelID > 0 {
				model, ok := vm.eng.assets.Model3D(modelID)
				if !ok || model == nil {
					continue
				}
				animName := ""
				animIdx := -1
				if av, ok := propVal(r, io, keyAnimation); ok && !av.IsNullish() {
					if av.IsString() {
						animName = av.AsString().GoString()
					} else if av.IsNumber() {
						animIdx = int(av.AsNumber())
					} else if av.IsBool() && av.IsTrue() {
						animIdx = 0
					}
				}
				timeSec := propF64(r, io, keyTime, 0)
				loopAnim := propBoolKey(r, io, keyLoop, true)
				var morphW []float32
				if mwv, ok := propVal(r, io, keyMorphWeights); ok && mwv.IsObject() {
					morphW, _ = extractFloat32Slice(r, mwv)
				}
				cacheKey := uint64(int64(propF64(r, io, keyCacheKey, float64(modelID))))
				if cacheKey != 0 {
					cacheKey = (uint64(1) << 61) | (cacheKey & ((uint64(1) << 61) - 1))
				}
				gltfDraws := three.EvaluateGLTF(
					model, animName, animIdx, timeSec, loopAnim, morphW,
					insts, cacheKey, renderOrder, castShadow, recvShadow,
				)
				f.Draws = append(f.Draws, gltfDraws...)
				continue
			}

			meshID := int64(propF64(r, io, keyMeshID, 0))
			mesh, ok := vm.eng.assets.Mesh3D(meshID)
			if !ok || mesh == nil {
				continue
			}

			// Optional Three.js SkinnedMesh pure-Go LBS deformer (reuses dynamic GPU VB via cacheKey).
			if bmv, ok := propVal(r, io, keyBoneMatrices); ok && bmv.IsObject() {
				boneMats, _ := extractFloat32Slice(r, bmv)
				siv, _ := propVal(r, io, keySkinIndices)
				swv, _ := propVal(r, io, keySkinWeights)
				skinIdxs, _ := extractUint32Slice(r, siv)
				skinWts, _ := extractFloat32Slice(r, swv)
				if len(boneMats) >= 16 && len(skinIdxs) >= 4 && len(skinWts) >= 4 {
					bmBind, _ := propVal(r, io, keyBindMatrix)
					bmBindInv, _ := propVal(r, io, keyBindMatrixInverse)
					bindM := readF32x16(r, bmBind)
					bindInvM := readF32x16(r, bmBindInv)
					cKey := uint64(int64(propF64(r, io, keyCacheKey, float64(meshID))))
					if cKey == 0 {
						cKey = uint64(meshID)
					}
					cKey = (uint64(1) << 60) | (cKey & ((uint64(1) << 60) - 1))
					mesh = three.SkinMesh(mesh, skinIdxs, skinWts, boneMats, bindM, bindInvM, cKey)
				}
			}

			drawIdx := len(f.Draws)
			var mat hk.Material3D
			if mbv, ok := propVal(r, io, keyMatBuf); ok {
				if mb, err := extractFloat32Slice(r, mbv); err == nil {
					mat = three.DecodeMaterialBuf(mb)
				}
			}
			rtStart := len(rtBindings)
			vcStart := len(vcBindings)
			// Sparse texture list: [ch0, slot0, ch1, slot1, ...], skipped completely when absent!
			if tv, ok := propVal(r, io, keyTextures); ok && tv.IsObject() {
				if err := vm.decodeSparseTextures(r, tv, &mat, drawIdx, &rtBindings, &vcBindings, &maxRTSlot); err != nil {
					return f, nil, nil, -1, err
				}
			}
			// Optional custom 3D shader material (shader.material / ShaderMaterial).
			if smv, ok := propVal(r, io, keyShaderMat); ok && smv.IsObject() {
				if cm, found := vm.lookupMaterial3D(smv); found {
					mat.Shader = cm.shader3D
					mat.ShaderUniforms = cm.uniformData
					for k := range 7 {
						if k == cm.mapSlot {
							mat.ShaderTextures[k] = mat.Map
							for j := rtStart; j < len(rtBindings); j++ {
								if rtBindings[j].channel == 0 {
									rtBindings[j].shaderTexSlot = k
								}
							}
							for j := vcStart; j < len(vcBindings); j++ {
								if vcBindings[j].channel == 0 {
									vcBindings[j].shaderTexSlot = k
								}
							}
							continue
						}
						ext := cm.textures[k]
						if ext.AssetID <= 0 {
							continue
						}
						slot := hk.TextureSlot3D{FlipY: true, SRGB: true}
						if ext.TexMeta != nil {
							slot.WrapS = hk.Wrap3D(ext.TexMeta.WrapS)
							slot.WrapT = hk.Wrap3D(ext.TexMeta.WrapT)
							slot.FlipY = ext.TexMeta.FlipY
							slot.SRGB = ext.TexMeta.SRGB
							slot.Nearest = ext.TexMeta.Nearest
						}
						slot.Bitmap = vm.resolveAssetBitmap3D(ext.AssetKind, ext.AssetID)
						mat.ShaderTextures[k] = slot
					}
				}
			}
			f.Draws = append(f.Draws, hk.DrawCmd3D{
				Mesh: mesh, Material: mat, Instances: insts,
				RenderOrder: renderOrder, CastShadow: castShadow, ReceiveShadow: recvShadow,
			})
		}
	}
	return f, rtBindings, vcBindings, maxRTSlot, nil
}

func (vm *workerVM) decodeSparseTextures(
	r *engine.Realm,
	tv engine.Value,
	m *hk.Material3D,
	drawIdx int,
	rtBindings *[]rtTextureBinding,
	vcBindings *[]vcTextureBinding,
	maxRTSlot *int,
) error {
	to := tv.AsObject()
	n, _ := r.LengthOfArrayLike(to)
	dstSlots := [9]*hk.TextureSlot3D{&m.Map, &m.NormalMap, &m.RoughnessMap, &m.MetalnessMap, &m.EmissiveMap, &m.AOMap, &m.AlphaMap, &m.ToonMap, &m.SphereMap}
	defSRGB := [9]bool{true, false, false, false, true, false, false, true, true}

	for i := int64(0); i+1 < n; i += 2 {
		chVal, _ := to.Get(r, engine.IndexKey(uint32(i)), tv)
		slotVal, _ := to.Get(r, engine.IndexKey(uint32(i+1)), tv)
		if !chVal.IsNumber() || !slotVal.IsObject() {
			continue
		}
		chIdx := int(chVal.AsNumber())
		if chIdx < 0 || chIdx >= 9 {
			continue
		}
		so := slotVal.AsObject()
		repV, _ := propVal(r, so, keyRepeat)
		offV, _ := propVal(r, so, keyOffset)
		ctrV, _ := propVal(r, so, keyCenter)
		slot := hk.TextureSlot3D{
			WrapS:    hk.Wrap3D(int(propF64(r, so, keyWrapS, 0))),
			WrapT:    hk.Wrap3D(int(propF64(r, so, keyWrapT, 0))),
			Repeat:   readF32x2(r, repV, [2]float32{1, 1}),
			Offset:   readF32x2(r, offV, [2]float32{0, 0}),
			Center:   readF32x2(r, ctrV, [2]float32{0, 0}),
			Rotation: float32(propF64(r, so, keyRotation, 0)),
			FlipY:    propBoolKey(r, so, keyFlipY, true),
			SRGB:     propBoolKey(r, so, keySRGB, defSRGB[chIdx]),
			Nearest:  propBoolKey(r, so, keyNearest, false),
		}

		if rtv, ok := propVal(r, so, keyRTSlot); ok && rtv.IsNumber() {
			rtIdx := int(rtv.AsNumber())
			if rtIdx >= 0 {
				*rtBindings = append(*rtBindings, rtTextureBinding{drawIdx: drawIdx, channel: chIdx, rtSlot: rtIdx, shaderTexSlot: -1})
				if rtIdx > *maxRTSlot {
					*maxRTSlot = rtIdx
				}
			}
		} else if vcVal, ok := propVal(r, so, keyVirtualCanvas); ok && vcVal.IsObject() {
			vco := vcVal.AsObject()
			vw := max(1, int(propF64(r, vco, keyWidth, 256)))
			vh := max(1, int(propF64(r, vco, keyHeight, 256)))
			bufVal, _ := propVal(r, vco, keyBuf)
			nLen := int(propF64(r, vco, keyLen, 0))
			objsVal, _ := propVal(r, vco, keyObjs)
			var cmds []amcanvas.DrawCmd
			var err error
			vcHash, canCache := hashVirtualCanvasBuf(r, vw, vh, bufVal, nLen, objsVal)
			if canCache {
				if cached, ok := vcCmdCache.Get(vcHash); ok {
					cmds = cached
				} else {
					cmds, err = vm.decodeCanvas2DBuffer(r, bufVal, nLen, objsVal)
					if err != nil {
						return fmt.Errorf("3d virtualCanvas texture: %w", err)
					}
					vcCmdCache.Put(vcHash, cmds)
				}
			} else {
				cmds, err = vm.decodeCanvas2DBuffer(r, bufVal, nLen, objsVal)
				if err != nil {
					return fmt.Errorf("3d virtualCanvas texture: %w", err)
				}
			}
			*vcBindings = append(*vcBindings, vcTextureBinding{
				drawIdx: drawIdx, channel: chIdx, w: vw, h: vh, hash: vcHash, cmds: cmds, shaderTexSlot: -1,
			})
		} else if kind := propStrKey(r, so, keyAssetKind3D, ""); kind != "" {
			aid := int64(propF64(r, so, keyAssetID3D, 0))
			slot.Bitmap = vm.resolveAssetBitmap3D(kind, aid)
		}
		*dstSlots[chIdx] = slot
	}
	return nil
}

func (vm *workerVM) resolveAssetBitmap3D(kind string, aid int64) *hk.Bitmap {
	switch kind {
	case "", "image":
		bmp, _ := vm.eng.assets.Image(aid)
		return bmp
	case "gif":
		if gc, ok := vm.eng.assets.Gif(aid); ok {
			sec := 0.0
			if f, ok := vm.currentFrame(); ok && f.FPS > 0 {
				sec = float64(f.Index()) / f.FPS
			}
			return gc.FrameAtSeconds(sec, true)
		}
	case "video":
		if vc, ok := vm.eng.assets.Video(aid); ok {
			reuse := vm.precompOut == nil && vm.eng.spec.MotionBlur.Samples <= 1
			bmp, _ := vc.FrameAtForRender(vm.rootFrameIdx, vm.rootFrameIdx, reuse)
			return bmp
		}
	}
	return nil
}

func readF32x2(r *engine.Realm, v engine.Value, def [2]float32) [2]float32 {
	if s, err := extractFloat32Slice(r, v); err == nil && len(s) >= 2 {
		return [2]float32{s[0], s[1]}
	}
	return def
}

func readF32x3(r *engine.Realm, v engine.Value, def [3]float32) [3]float32 {
	if s, err := extractFloat32Slice(r, v); err == nil && len(s) >= 3 {
		return [3]float32{s[0], s[1], s[2]}
	}
	return def
}

func readF32x4(r *engine.Realm, v engine.Value, def [4]float32) [4]float32 {
	if s, err := extractFloat32Slice(r, v); err == nil && len(s) >= 4 {
		return [4]float32{s[0], s[1], s[2], s[3]}
	}
	return def
}

func readF32x16(r *engine.Realm, v engine.Value) [16]float32 {
	out := [16]float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
	if s, err := extractFloat32Slice(r, v); err == nil && len(s) >= 16 {
		copy(out[:], s[:16])
	}
	return out
}
