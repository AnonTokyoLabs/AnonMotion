// Package shader is the top-level driver facade for AnonMotion's pure-Go GPU shader
// compiler, composing the single-responsibility subpackages:
//
//   - shader/types:   static GPU type system, sampler slots, swizzles, spans
//   - shader/capture: moejs/syntax JS rewriting, Func registry, live closure capture model
//   - shader/ir:      typed IR nodes, lexical-scope-aware Walk/Clone, portability Validate, effect Fuse
//   - shader/build:   AST -> IR lowering, type checking, helper monomorphization, table-driven builtins
//   - shader/kagegen: IR -> Kage source emission and compiled MyGo shader cache
package shader

import (
	"fmt"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/build"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/capture"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/hlslgen"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/kagegen"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/mslgen"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
	hk "github.com/AnonTokyoLabs/haruhikage"
	hkshader "github.com/AnonTokyoLabs/haruhikage/shader"
)

// Re-exported capture & IR types so callers only import internal/engine/shader.
type (
	ExtKind         = capture.ExtKind
	ExtVal          = capture.ExtVal
	ExtTexMeta      = capture.ExtTexMeta
	EffectEntryKind = ir.EffectKind
)

const (
	ExtNull     = capture.ExtNull
	ExtNumber   = capture.ExtNumber
	ExtBool     = capture.ExtBool
	ExtVec      = capture.ExtVec
	ExtMat      = capture.ExtMat
	ExtArray    = capture.ExtArray
	ExtFunc     = capture.ExtFunc
	ExtImage    = capture.ExtImage
	ExtObject   = capture.ExtObject
	ExtObjRef   = capture.ExtObjRef
	ExtComptime = capture.ExtComptime

	EffectKindUnknown    = ir.EffectUnknown
	EffectKindColor      = ir.EffectColor
	EffectKindLayer      = ir.EffectLayer
	EffectKindDistortion = ir.EffectDistortion
)

// CompileASTRequest carries a registered AST ID, entry kind, and live captured externals.
type CompileASTRequest struct {
	AstID     string
	EntryKind string            // "Fragment" | "ColorEffect" | "DistortionEffect" | "LayerEffect"
	Externals map[string]ExtVal // live captured closure values
}

// CompiledASTResult holds the generated Kage source, typed IR, live uniforms, and image slots.
type CompiledASTResult struct {
	Kage     string
	Module   *ir.Module
	Uniforms map[string]any
	ImageIDs [4]int64
}

type compiledTemplate struct {
	kage            string
	module          *ir.Module
	uniformBindings []build.UniformBinding
	imageSources    []string
}

type fusedEffectEntry struct {
	shader      *hkshader.Shader
	kageSrc     string
	uniformMaps []map[string]string
}

// FlatExtShape describes one flat captured runtime variable for monomorphic fast packing.
type FlatExtShape struct {
	Kind  ExtKind
	Lanes int
}

// UniformPackKind identifies how a uniform slot packs into the 16-byte aligned HLSL cbuffer.
type UniformPackKind uint8

const (
	PackFloat UniformPackKind = iota
	PackInt
	PackUint
	PackBool
	PackVec2
	PackVec3
	PackVec4
	PackIVec2
	PackIVec3
	PackIVec4
	PackUVec2
	PackUVec3
	PackUVec4
	PackMat2
	PackMat3
	PackMat4
)

// UniformPackSlot maps one flat captured variable directly to its cbuffer byte offset.
type UniformPackSlot struct {
	Stage      uint8 // 0 = displace ("d."), 1 = surface ("s.")
	Name       string
	ByteOffset int
	Kind       UniformPackKind
}

// ImagePackSlot maps one flat captured image/texture variable directly to its 3D shader texture slot.
type ImagePackSlot struct {
	Stage    uint8 // 0 = displace ("d."), 1 = surface ("s.")
	Name     string
	TexIndex int // 0..6
}

// Material3DTemplate is an immutable compiled 3D shader template whose captures
// are all flat runtime leaves (no comptime, TopConsts, objects, arrays, or helper closures),
// enabling direct JS->cbuffer packing without rebuilding ExtVal maps or cache keys.
type Material3DTemplate struct {
	Shader3D     *hk.Shader3D
	TotalBytes   int
	UniformSlots []UniformPackSlot
	ImageSlots   []ImagePackSlot
	MapSlot      int
	HLSL         hlslgen.EmittedMaterial3D
	MSL          mslgen.EmittedMaterial3D
	DispShapes   map[string]FlatExtShape
	SurfShapes   map[string]FlatExtShape
}

type compiledMat3DTemplate struct {
	shader3D     *hk.Shader3D
	module       *ir.Module
	layout       hlslgen.UniformLayout
	imageSources []string
	emitted      hlslgen.EmittedMaterial3D
	emittedMSL   mslgen.EmittedMaterial3D
	fastTmpl     *Material3DTemplate
}

// CompileMaterial3DRequest carries optional displace & surface AST IDs and live captured externals.
type CompileMaterial3DRequest struct {
	DisplaceAstID     string
	DisplaceExternals map[string]ExtVal
	SurfaceAstID      string
	SurfaceExternals  map[string]ExtVal
}

// CompiledMaterial3DResult holds the cached *mygo/ui.Shader3D, packed b3 uniform bytes, and 7 texture sources.
type CompiledMaterial3DResult struct {
	Shader3D     *hk.Shader3D
	Module       *ir.Module
	UniformData  []byte
	Textures     [7]ExtVal
	MapSlot      int // 0..6 if shader references ctx.map, else -1
	HLSL         hlslgen.EmittedMaterial3D
	MSL          mslgen.EmittedMaterial3D
	FastTemplate *Material3DTemplate
}

var (
	compiledASTCache   adt.SyncMap[string, *compiledTemplate]
	compiledMat3DCache adt.SyncMap[string, *compiledMat3DTemplate]
	irByKageCache      adt.SyncMap[string, *ir.Module]
	fusedEffectCache   adt.SyncMap[string, *fusedEffectEntry]
)

// TransformJSShaders rewrites `"use gpu"` functions and `shader[.<kind>](...)` calls
// in esbuild-transpiled ES2022 JS, registering immutable ASTs in capture's registry.
func TransformJSShaders(filename, jsSrc string) (string, error) {
	return capture.TransformJS(filename, jsSrc)
}

// GetCachedDynamic compiles a Kage shader source string once and caches it.
func GetCachedDynamic(kageSrc string) (*hkshader.Shader, error) {
	return kagegen.Compile(kageSrc)
}

// CompileAST lowers and caches a registered GPU function + captured externals into Kage + live uniforms.
func CompileAST(req CompileASTRequest) (*CompiledASTResult, error) {
	fn, ok := capture.Lookup(req.AstID)
	if !ok {
		return nil, fmt.Errorf("anonmotion/shader: unknown shader AST %q", req.AstID)
	}

	cacheKey := capture.CacheKey(fn, req.EntryKind, req.Externals)
	tmpl, hit := compiledASTCache.Load(cacheKey)
	if !hit {
		built, err := build.Build(fn, req.EntryKind, req.Externals)
		if err != nil {
			return nil, err
		}
		kage := kagegen.Emit(built.Module)
		tmpl = &compiledTemplate{
			kage:            kage,
			module:          built.Module,
			uniformBindings: built.UniformBindings,
			imageSources:    built.ImageSources,
		}
		irByKageCache.Store(tmpl.kage, tmpl.module)
		tmpl, _ = compiledASTCache.LoadOrStore(cacheKey, tmpl)
	}

	objByID, _ := capture.IndexObjects(req.Externals)
	uniforms := make(map[string]any, len(tmpl.uniformBindings))
	for _, ub := range tmpl.uniformBindings {
		if val, found := capture.ResolvePath(req.Externals, ub.SourcePath, objByID); found {
			uniforms[ub.KageName] = val.ToUniformGo()
		}
	}
	var imgIDs [4]int64
	for i, srcPath := range tmpl.imageSources {
		if i >= 4 {
			break
		}
		if val, found := capture.ResolvePath(req.Externals, srcPath, objByID); found && val.Kind == ExtImage {
			imgIDs[i] = val.AssetID
		}
	}
	return &CompiledASTResult{
		Kage:     tmpl.kage,
		Module:   tmpl.module,
		Uniforms: uniforms,
		ImageIDs: imgIDs,
	}, nil
}

// CompileMaterial3D compiles and caches a 3D shader material (displace + surface)
// once per AST+shape signature, packing live uniforms into a 16-byte aligned byte buffer.
func CompileMaterial3D(req CompileMaterial3DRequest) (*CompiledMaterial3DResult, error) {
	var dispFn, surfFn *capture.Func
	if req.DisplaceAstID != "" {
		fn, ok := capture.Lookup(req.DisplaceAstID)
		if !ok {
			return nil, fmt.Errorf("anonmotion/shader: unknown 3D displace AST %q", req.DisplaceAstID)
		}
		dispFn = fn
	}
	if req.SurfaceAstID != "" {
		fn, ok := capture.Lookup(req.SurfaceAstID)
		if !ok {
			return nil, fmt.Errorf("anonmotion/shader: unknown 3D surface AST %q", req.SurfaceAstID)
		}
		surfFn = fn
	}
	if dispFn == nil && surfFn == nil {
		return nil, fmt.Errorf("anonmotion/shader: 3D material requires at least a displace or surface function")
	}

	cacheKey := capture.Material3DCacheKey(dispFn, req.DisplaceExternals, surfFn, req.SurfaceExternals)
	tmpl, hit := compiledMat3DCache.Load(cacheKey)
	if !hit {
		built, err := build.BuildMaterial3D(dispFn, req.DisplaceExternals, surfFn, req.SurfaceExternals)
		if err != nil {
			return nil, err
		}
		em := hlslgen.EmitMaterial3D(built.Module, built.UniformBindings)
		emMSL := mslgen.EmitMaterial3D(built.Module, em.Layout)
		sh3d := hk.NewShader3D(hk.Shader3DSpec{
			HLSLUniforms: em.HLSLUniforms,
			HLSLDisplace: em.HLSLDisplace,
			HLSLSurface:  em.HLSLSurface,
			MSLUniforms:  emMSL.MSLUniforms,
			MSLDisplace:  emMSL.MSLDisplace,
			MSLSurface:   emMSL.MSLSurface,
			UniformSize:  em.Layout.TotalBytes,
			TexCount:     len(built.ImageSources),
			HasDisplace:  built.Module.Displace != nil,
			HasSurface:   built.Module.Surface != nil,
			UsesVSTex:    built.Module.UsesVSTex,
			UsesDiscard:  built.Module.UsesDiscard,
		})
		tmpl = &compiledMat3DTemplate{
			shader3D:     sh3d,
			module:       built.Module,
			layout:       em.Layout,
			imageSources: built.ImageSources,
			emitted:      em,
			emittedMSL:   emMSL,
		}
		tmpl.fastTmpl = buildFastMat3DTemplate(dispFn, req.DisplaceExternals, surfFn, req.SurfaceExternals, tmpl)
		tmpl, _ = compiledMat3DCache.LoadOrStore(cacheKey, tmpl)
	}

	dObjByID, _ := capture.IndexObjects(req.DisplaceExternals)
	sObjByID, _ := capture.IndexObjects(req.SurfaceExternals)
	resolve := func(sourcePath string) (capture.ExtVal, bool) {
		if strings.HasPrefix(sourcePath, "d.") {
			return capture.ResolvePath(req.DisplaceExternals, sourcePath[2:], dObjByID)
		}
		if strings.HasPrefix(sourcePath, "s.") {
			return capture.ResolvePath(req.SurfaceExternals, sourcePath[2:], sObjByID)
		}
		return capture.ExtVal{}, false
	}

	uniformData := hlslgen.PackUniforms(tmpl.layout, resolve)
	var textures [7]ExtVal
	mapSlot := -1
	for i, srcPath := range tmpl.imageSources {
		if i >= 7 {
			break
		}
		if srcPath == "__map__" {
			mapSlot = i
			continue
		}
		if val, found := resolve(srcPath); found && val.Kind == ExtImage {
			textures[i] = val
		}
	}
	return &CompiledMaterial3DResult{
		Shader3D:     tmpl.shader3D,
		Module:       tmpl.module,
		UniformData:  uniformData,
		Textures:     textures,
		MapSlot:      mapSlot,
		HLSL:         tmpl.emitted,
		MSL:          tmpl.emittedMSL,
		FastTemplate: tmpl.fastTmpl,
	}, nil
}

func typeToPackKind(t types.Type) (UniformPackKind, bool) {
	switch t.Kind {
	case types.Float:
		return PackFloat, true
	case types.Int:
		return PackInt, true
	case types.Uint:
		return PackUint, true
	case types.Bool:
		return PackBool, true
	case types.Vec2:
		return PackVec2, true
	case types.Vec3:
		return PackVec3, true
	case types.Vec4:
		return PackVec4, true
	case types.IVec2:
		return PackIVec2, true
	case types.IVec3:
		return PackIVec3, true
	case types.IVec4:
		return PackIVec4, true
	case types.UVec2:
		return PackUVec2, true
	case types.UVec3:
		return PackUVec3, true
	case types.UVec4:
		return PackUVec4, true
	case types.Mat2:
		return PackMat2, true
	case types.Mat3:
		return PackMat3, true
	case types.Mat4:
		return PackMat4, true
	default:
		return 0, false
	}
}

func collectFlatShapes(fn *capture.Func, exts map[string]ExtVal) (map[string]FlatExtShape, bool) {
	if len(exts) == 0 {
		return nil, true
	}
	shapes := make(map[string]FlatExtShape, len(exts))
	for k, v := range exts {
		if fn != nil && fn.TopConsts.Has(k) {
			return nil, false
		}
		switch v.Kind {
		case ExtNumber, ExtBool, ExtImage:
			shapes[k] = FlatExtShape{Kind: v.Kind}
		case ExtVec, ExtMat:
			if v.Lanes < 2 || v.Lanes > 4 {
				return nil, false
			}
			shapes[k] = FlatExtShape{Kind: v.Kind, Lanes: v.Lanes}
		default:
			return nil, false
		}
	}
	return shapes, true
}

func parseStageLeafPath(path string) (uint8, string, bool) {
	var stage uint8
	var rest string
	if strings.HasPrefix(path, "d.") {
		stage, rest = 0, path[2:]
	} else if strings.HasPrefix(path, "s.") {
		stage, rest = 1, path[2:]
	} else {
		return 0, "", false
	}
	if rest == "" || strings.ContainsRune(rest, '.') {
		return 0, "", false
	}
	return stage, rest, true
}

func buildFastMat3DTemplate(
	dispFn *capture.Func, dispExt map[string]ExtVal,
	surfFn *capture.Func, surfExt map[string]ExtVal,
	tmpl *compiledMat3DTemplate,
) *Material3DTemplate {
	dispShapes, ok := collectFlatShapes(dispFn, dispExt)
	if !ok {
		return nil
	}
	surfShapes, ok := collectFlatShapes(surfFn, surfExt)
	if !ok {
		return nil
	}
	uSlots := make([]UniformPackSlot, 0, len(tmpl.layout.Slots))
	for _, sl := range tmpl.layout.Slots {
		stage, name, ok := parseStageLeafPath(sl.SourcePath)
		if !ok {
			return nil
		}
		pk, ok := typeToPackKind(sl.Type)
		if !ok {
			return nil
		}
		uSlots = append(uSlots, UniformPackSlot{
			Stage:      stage,
			Name:       name,
			ByteOffset: sl.ByteOffset,
			Kind:       pk,
		})
	}
	mapSlot := -1
	var iSlots []ImagePackSlot
	for i, srcPath := range tmpl.imageSources {
		if i >= 7 {
			break
		}
		if srcPath == "__map__" {
			mapSlot = i
			continue
		}
		stage, name, ok := parseStageLeafPath(srcPath)
		if !ok {
			return nil
		}
		iSlots = append(iSlots, ImagePackSlot{Stage: stage, Name: name, TexIndex: i})
	}
	return &Material3DTemplate{
		Shader3D:     tmpl.shader3D,
		TotalBytes:   tmpl.layout.TotalBytes,
		UniformSlots: uSlots,
		ImageSlots:   iSlots,
		MapSlot:      mapSlot,
		HLSL:         tmpl.emitted,
		MSL:          tmpl.emittedMSL,
		DispShapes:   dispShapes,
		SurfShapes:   surfShapes,
	}
}

// InspectEffectSource returns an effect shader's entry kind and whether it can participate in IR fusion.
func InspectEffectSource(kageSrc string) (EffectEntryKind, bool) {
	if mod, ok := irByKageCache.Load(kageSrc); ok {
		return ir.CanFuse(mod)
	}
	return EffectKindUnknown, false
}

// BuildFusedKage fuses a base effect (Color, Layer, or Distortion) followed by one or more
// ColorEffects directly at the Typed IR level and emits a single combined Kage shader.
func BuildFusedKage(sources []string) (string, []map[string]string, error) {
	if len(sources) < 2 {
		return "", nil, fmt.Errorf("fuse: need at least 2 sources")
	}
	mods := make([]*ir.Module, len(sources))
	for i, src := range sources {
		mod, ok := irByKageCache.Load(src)
		if !ok {
			return "", nil, fmt.Errorf("fuse: stage %d has no cached IR module", i)
		}
		mods[i] = mod
	}
	fusedMod, uniformMaps, err := ir.Fuse(mods)
	if err != nil {
		return "", nil, err
	}
	kage := kagegen.Emit(fusedMod)
	irByKageCache.Store(kage, fusedMod)
	return kage, uniformMaps, nil
}

// FuseEffects compiles and caches a fused multi-stage effect chain as a single GPU shader.
func FuseEffects(sources []string) (*hkshader.Shader, []map[string]string, error) {
	if len(sources) < 2 {
		return nil, nil, fmt.Errorf("fuse: need at least 2 shaders")
	}
	cacheKey := strings.Join(sources, "\x00")
	if ent, ok := fusedEffectCache.Load(cacheKey); ok {
		return ent.shader, ent.uniformMaps, nil
	}
	kageSrc, uniformMaps, err := BuildFusedKage(sources)
	if err != nil {
		return nil, nil, err
	}
	sh, err := kagegen.Compile(kageSrc)
	if err != nil {
		return nil, nil, err
	}
	ent, _ := fusedEffectCache.LoadOrStore(cacheKey, &fusedEffectEntry{shader: sh, kageSrc: kageSrc, uniformMaps: uniformMaps})
	return ent.shader, ent.uniformMaps, nil
}
