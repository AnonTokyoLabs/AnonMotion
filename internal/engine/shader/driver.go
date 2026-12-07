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
	"sync"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/build"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/capture"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/kagegen"
	mygoshader "github.com/egoist/mygo/ui/shader"
)

// Re-exported capture & IR types so callers only import internal/engine/shader.
type (
	ExtKind         = capture.ExtKind
	ExtVal          = capture.ExtVal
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
	shader      *mygoshader.Shader
	kageSrc     string
	uniformMaps []map[string]string
}

var (
	compiledASTCache sync.Map // map[string]*compiledTemplate
	irByKageCache    sync.Map // map[string]*ir.Module
	fusedEffectCache sync.Map // map[string]*fusedEffectEntry
)

// TransformJSShaders rewrites `"use gpu"` functions and `shader[.<kind>](...)` calls
// in esbuild-transpiled ES2022 JS, registering immutable ASTs in capture's registry.
func TransformJSShaders(filename, jsSrc string) (string, error) {
	return capture.TransformJS(filename, jsSrc)
}

// GetCachedDynamic compiles a Kage shader source string once and caches it.
func GetCachedDynamic(kageSrc string) (*mygoshader.Shader, error) {
	return kagegen.Compile(kageSrc)
}

// CompileAST lowers and caches a registered GPU function + captured externals into Kage + live uniforms.
func CompileAST(req CompileASTRequest) (*CompiledASTResult, error) {
	fn, ok := capture.Lookup(req.AstID)
	if !ok {
		return nil, fmt.Errorf("anonmotion/shader: unknown shader AST %q", req.AstID)
	}

	cacheKey := capture.CacheKey(fn, req.EntryKind, req.Externals)
	var tmpl *compiledTemplate
	if v, hit := compiledASTCache.Load(cacheKey); hit {
		tmpl = v.(*compiledTemplate)
	} else {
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
		actual, _ := compiledASTCache.LoadOrStore(cacheKey, tmpl)
		tmpl = actual.(*compiledTemplate)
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

// InspectEffectSource returns an effect shader's entry kind and whether it can participate in IR fusion.
func InspectEffectSource(kageSrc string) (EffectEntryKind, bool) {
	if v, ok := irByKageCache.Load(kageSrc); ok {
		return ir.CanFuse(v.(*ir.Module))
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
		v, ok := irByKageCache.Load(src)
		if !ok {
			return "", nil, fmt.Errorf("fuse: stage %d has no cached IR module", i)
		}
		mods[i] = v.(*ir.Module)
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
func FuseEffects(sources []string) (*mygoshader.Shader, []map[string]string, error) {
	if len(sources) < 2 {
		return nil, nil, fmt.Errorf("fuse: need at least 2 shaders")
	}
	cacheKey := strings.Join(sources, "\x00")
	if v, ok := fusedEffectCache.Load(cacheKey); ok {
		ent := v.(*fusedEffectEntry)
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
	ent := &fusedEffectEntry{shader: sh, kageSrc: kageSrc, uniformMaps: uniformMaps}
	actual, _ := fusedEffectCache.LoadOrStore(cacheKey, ent)
	ent = actual.(*fusedEffectEntry)
	return ent.shader, ent.uniformMaps, nil
}
