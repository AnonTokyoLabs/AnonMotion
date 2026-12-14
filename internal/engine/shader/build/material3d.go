package build

import (
	"fmt"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/capture"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
	"github.com/MoeForge/moejs/syntax"
)

func (sc *funcScope) safeIdent(name string) string {
	if sc.stage != stage2D {
		return types.HLSLSafeIdent(types.KageSafeIdent(name))
	}
	return types.KageSafeIdent(name)
}

// BuildMaterial3D lowers an optional vertex displacement function and/or fragment
// surface function into a single shared Material3D ir.Module (sharing b3 uniforms,
// t0..t6 texture slots, and stage-specialized `"use gpu"` helpers).
func BuildMaterial3D(
	displaceFn *capture.Func, displaceExt map[string]capture.ExtVal,
	surfaceFn *capture.Func, surfaceExt map[string]capture.ExtVal,
) (*Result, error) {
	if displaceFn == nil && surfaceFn == nil {
		return nil, fmt.Errorf("anonmotion/shader: 3D material requires at least a displace or surface function")
	}

	b := &builder{
		mod:             &ir.Module{EntryKind: "Material3D"},
		uniformBySource: make(map[string]UniformBinding),
		uniformNames:    adt.NewSet[string](),
		imageBySource:   make(map[string]types.SamplerSlot),
		compiledHelpers: make(map[helperKey]string),
		inProgress:      adt.NewSet[helperKey](),
		helperNames:     adt.NewSet("_user_displace", "_user_surface", "vs3d_custom", "ps3d_custom"),
	}

	var diagFile string
	if surfaceFn != nil {
		diagFile = surfaceFn.File
	} else {
		diagFile = displaceFn.File
	}

	if displaceFn != nil {
		dObjByID, dObjPathByID := capture.IndexObjects(displaceExt)
		b.objByID = dObjByID
		b.objPathByID = prefixObjPaths(dObjPathByID, "d.")

		sc := b.newScope(displaceFn, displaceExt)
		sc.extPrefix = "d."
		sc.stage = stage3DVert
		sc.expectedRet = types.TypeVec3
		ctxName := "_v"
		if len(displaceFn.Params) > 0 && displaceFn.Params[0].Name != "" {
			ctxName = sc.safeIdent(displaceFn.Params[0].Name)
		}
		sc.ctxParamName = ctxName
		if err := bind3DContextParam(sc, displaceFn, ctxName, stage3DVert); err != nil {
			return nil, err
		}
		body, err := sc.compileFuncBody(displaceFn)
		if err != nil {
			return nil, err
		}
		b.mod.Displace = &ir.Func{
			Name:   "_user_displace",
			Params: []ir.Param{{Name: ctxName, Type: types.TypeContext}},
			Return: types.TypeVec3,
			Body:   body,
		}
	}

	if surfaceFn != nil {
		sObjByID, sObjPathByID := capture.IndexObjects(surfaceExt)
		b.objByID = sObjByID
		b.objPathByID = prefixObjPaths(sObjPathByID, "s.")

		sc := b.newScope(surfaceFn, surfaceExt)
		sc.extPrefix = "s."
		sc.stage = stage3DSurf
		sc.expectedRet = types.TypeVec4
		ctxName := "_ctx"
		if len(surfaceFn.Params) > 0 && surfaceFn.Params[0].Name != "" {
			ctxName = sc.safeIdent(surfaceFn.Params[0].Name)
		}
		sc.ctxParamName = ctxName
		if err := bind3DContextParam(sc, surfaceFn, ctxName, stage3DSurf); err != nil {
			return nil, err
		}
		body, err := sc.compileFuncBody(surfaceFn)
		if err != nil {
			return nil, err
		}
		b.mod.Surface = &ir.Func{
			Name:   "_user_surface",
			Params: []ir.Param{{Name: ctxName, Type: types.TypeContext}},
			Return: types.TypeVec4,
			Body:   body,
		}
	}

	if err := ir.Validate(b.mod, diagFile); err != nil {
		return nil, err
	}
	return &Result{
		Module:          b.mod,
		UniformBindings: b.uniformOrder,
		ImageSources:    b.imageSources,
	}, nil
}

func prefixObjPaths(paths map[int]string, prefix string) map[int]string {
	if len(paths) == 0 {
		return nil
	}
	out := make(map[int]string, len(paths))
	for id, p := range paths {
		out[id] = prefix + p
	}
	return out
}

func bind3DContextParam(sc *funcScope, fn *capture.Func, ctxName string, stage uint8) error {
	if len(fn.Params) == 0 {
		return nil
	}
	p := fn.Params[0]
	span := types.Span{File: fn.File, Line: fn.Line}
	if len(p.Destructured) > 0 {
		for _, pb := range p.Destructured {
			safeLocal := sc.safeIdent(pb.Local)
			if stage == stage3DVert {
				switch pb.Key {
				case "localPos", "worldPos", "localNormal", "worldNormal", "uv",
					"instanceIndex", "instanceColor", "instanceEmissive":
					sc.declare(pb.Local, localSym{name: safeLocal, ctxProp: pb.Key})
				default:
					return span.Errorf("unknown 3D vertex context property %q in destructured parameter", pb.Key)
				}
			} else {
				switch pb.Key {
				case "map":
					slot, err := sc.b.bindImageSlot("__map__", span)
					if err != nil {
						return err
					}
					sc.declare(pb.Local, localSym{name: safeLocal, typ: types.TypeSampler, sampler: slot})
				case "localPos", "worldPos", "localNormal", "worldNormal", "worldTangent",
					"uv", "viewDir", "cameraPos", "fragCoord", "frontFacing",
					"instanceIndex", "instanceColor", "instanceEmissive",
					"keyLightDir", "keyLightColor", "ambientColor",
					"shadow", "pbr", "envDiffuse", "envSpecular":
					sc.declare(pb.Local, localSym{name: safeLocal, ctxProp: pb.Key})
				default:
					return span.Errorf("unknown 3D surface context property %q in destructured parameter", pb.Key)
				}
			}
		}
		return nil
	}
	if p.Name != "" {
		sc.declare(p.Name, localSym{name: ctxName, typ: types.TypeContext, isContext: true})
	}
	return nil
}

func (sc *funcScope) compile3DCtxMethod(method string, rawArgs []syntax.Expr, span types.Span) (ir.Expr, bool, error) {
	ctxIdent := &ir.Ident{Name: sc.ctxParamName, Typ: types.TypeContext}
	switch method {
	case "pbr":
		if sc.stage != stage3DSurf {
			return nil, true, span.Errorf("ctx.pbr() is only available inside 3D surface shaders")
		}
		if len(rawArgs) < 3 || len(rawArgs) > 4 {
			return nil, true, span.Errorf("ctx.pbr(albedo, roughness, metalness[, normal]) expects 3 or 4 arguments")
		}
		args, err := sc.compileArgList(rawArgs)
		if err != nil {
			return nil, true, err
		}
		albedo, err := sc.coerceExpr(args[0], types.TypeVec3, span)
		if err != nil {
			return nil, true, span.Errorf("ctx.pbr() albedo must be Vec3: %v", err)
		}
		rough := promoteIntToFloat(args[1])
		if rough.Type().Kind != types.Float {
			return nil, true, span.Errorf("ctx.pbr() roughness must be Float, got %s", rough.Type())
		}
		metal := promoteIntToFloat(args[2])
		if metal.Type().Kind != types.Float {
			return nil, true, span.Errorf("ctx.pbr() metalness must be Float, got %s", metal.Type())
		}
		var normal ir.Expr = &ir.Swizzle{X: ctxIdent, Fields: "worldNormal", Typ: types.TypeVec3}
		if len(args) == 4 {
			normal, err = sc.coerceExpr(args[3], types.TypeVec3, span)
			if err != nil {
				return nil, true, span.Errorf("ctx.pbr() normal must be Vec3: %v", err)
			}
		}
		sc.b.mod.UsesPBR = true
		return &ir.Call{
			Callee: "_amEvalPBR",
			Args:   []ir.Expr{ctxIdent, albedo, rough, metal, normal},
			Typ:    types.TypeVec3,
		}, true, nil

	case "envDiffuse":
		if sc.stage != stage3DSurf {
			return nil, true, span.Errorf("ctx.envDiffuse() is only available inside 3D surface shaders")
		}
		if len(rawArgs) != 1 {
			return nil, true, span.Errorf("ctx.envDiffuse(dir) expects 1 Vec3 argument")
		}
		args, err := sc.compileArgList(rawArgs)
		if err != nil {
			return nil, true, err
		}
		dir, err := sc.coerceExpr(args[0], types.TypeVec3, span)
		if err != nil {
			return nil, true, err
		}
		return &ir.Call{Callee: "evalEnvDiffuse", Args: []ir.Expr{dir}, Typ: types.TypeVec3}, true, nil

	case "envSpecular":
		if sc.stage != stage3DSurf {
			return nil, true, span.Errorf("ctx.envSpecular() is only available inside 3D surface shaders")
		}
		if len(rawArgs) != 2 {
			return nil, true, span.Errorf("ctx.envSpecular(dir, roughness) expects 2 arguments")
		}
		args, err := sc.compileArgList(rawArgs)
		if err != nil {
			return nil, true, err
		}
		dir, err := sc.coerceExpr(args[0], types.TypeVec3, span)
		if err != nil {
			return nil, true, err
		}
		rough := promoteIntToFloat(args[1])
		if rough.Type().Kind != types.Float {
			return nil, true, span.Errorf("ctx.envSpecular() roughness must be Float, got %s", rough.Type())
		}
		return &ir.Call{Callee: "evalEnvSpecular", Args: []ir.Expr{dir, rough}, Typ: types.TypeVec3}, true, nil
	}
	return nil, false, nil
}
