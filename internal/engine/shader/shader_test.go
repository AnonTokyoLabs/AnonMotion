package shader

import (
	"encoding/binary"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
	hkshader "github.com/AnonTokyoLabs/haruhikage/shader"
)

func transformFixture(t *testing.T, relPath string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata", filepath.FromSlash(relPath)))
	if err != nil {
		t.Fatalf("read %s: %v", relPath, err)
	}
	out, err := TransformJSShaders(relPath, string(raw))
	if err != nil {
		t.Fatalf("TransformJSShaders(%s): %v", relPath, err)
	}
	return out
}

func extractAstID(t *testing.T, transformed, marker string) string {
	t.Helper()
	idx := strings.Index(transformed, marker)
	if idx < 0 {
		t.Fatalf("missing marker %q in:\n%s", marker, transformed)
	}
	rest := transformed[idx:]
	p := strings.Index(rest, `id:"`)
	if p < 0 {
		t.Fatalf("missing id after %q", marker)
	}
	rest = rest[p+4:]
	return rest[:strings.IndexByte(rest, '"')]
}

func TestTransformCompileAndCache(t *testing.T) {
	out := transformFixture(t, "compile_outline.js")
	for _, want := range []string{"__gpu(ringTap,", "shader.layer.__ast(", ").padding(w + 2)"} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected %q in transformed output:\n%s", want, out)
		}
	}

	ringID := extractAstID(t, out, "__gpu(ringTap,")
	outlineID := extractAstID(t, out, "shader.layer.__ast(")
	dirsVal := ExtVal{
		Kind: ExtArray,
		Items: []ExtVal{
			{Kind: ExtVec, Lanes: 2, Floats: []float64{1, 0}},
			{Kind: ExtVec, Lanes: 2, Floats: []float64{0, 1}},
			{Kind: ExtVec, Lanes: 2, Floats: []float64{-1, 0}},
			{Kind: ExtVec, Lanes: 2, Floats: []float64{0, -1}},
		},
	}
	makeExts := func(w float64) map[string]ExtVal {
		return map[string]ExtVal{
			"w":     {Kind: ExtNumber, Num: w},
			"color": {Kind: ExtVec, Lanes: 4, Floats: []float64{1, 0.5, 0.2, 1}},
			"ringTap": {
				Kind:  ExtFunc,
				AstID: ringID,
				Externals: map[string]ExtVal{
					"TAPS": {Kind: ExtNumber, Num: 4},
					"DIRS": dirsVal,
				},
			},
		}
	}

	res1, err := CompileAST(CompileASTRequest{AstID: outlineID, EntryKind: "LayerEffect", Externals: makeExts(4)})
	if err != nil {
		t.Fatalf("CompileAST: %v", err)
	}
	for _, want := range []string{"var U_w float", "var U_color vec4", "layerSample("} {
		if !strings.Contains(res1.Kage, want) {
			t.Fatalf("expected %q in Kage:\n%s", want, res1.Kage)
		}
	}
	if _, err := hkshader.Compile(res1.Kage); err != nil {
		t.Fatalf("hkshader.Compile: %v\n%s", err, res1.Kage)
	}

	// Cache hit must reuse identical Kage while refreshing live uniform values.
	res2, err := CompileAST(CompileASTRequest{AstID: outlineID, EntryKind: "LayerEffect", Externals: makeExts(9)})
	if err != nil {
		t.Fatalf("CompileAST (cache hit): %v", err)
	}
	if res2.Kage != res1.Kage || res2.Uniforms["U_w"] != float32(9) {
		t.Fatalf("cache hit mismatch: sameKage=%v U_w=%#v", res2.Kage == res1.Kage, res2.Uniforms["U_w"])
	}
}

func TestFuseEffectsAndDeduplicateHelpers(t *testing.T) {
	out := transformFixture(t, "fuse_effects.js")
	uID := extractAstID(t, out, "__gpu(unpremul,")
	pID := extractAstID(t, out, "__gpu(premul,")
	shared := func(key string, val float64) map[string]ExtVal {
		return map[string]ExtVal{
			key:        {Kind: ExtNumber, Num: val},
			"unpremul": {Kind: ExtFunc, AstID: uID},
			"premul":   {Kind: ExtFunc, AstID: pID},
		}
	}
	compile := func(marker, kind, key string, val float64) string {
		res, err := CompileAST(CompileASTRequest{
			AstID:     extractAstID(t, out, marker),
			EntryKind: kind,
			Externals: shared(key, val),
		})
		if err != nil {
			t.Fatalf("compile %s: %v", marker, err)
		}
		return res.Kage
	}

	layerK := compile("function layerStage", "LayerEffect", "intensity", 1.0)
	brightK := compile("function colorBright", "ColorEffect", "amt", 1.2)
	contrastK := compile("function colorContrast", "ColorEffect", "amt", 1.3)
	distortK := compile("function distortStage", "DistortionEffect", "amp", 4.0)

	cases := []struct {
		name      string
		stages    []string
		wantEntry string
		wantDedup bool
	}{
		{"layer+2color", []string{layerK, brightK, contrastK}, "func LayerEffect(", true},
		{"2color", []string{brightK, contrastK}, "func ColorEffect(", true},
		{"distort+color", []string{distortK, contrastK}, "func LayerEffect(", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			kage, uMaps, err := BuildFusedKage(tc.stages)
			if err != nil {
				t.Fatalf("BuildFusedKage: %v", err)
			}
			if !strings.Contains(kage, tc.wantEntry) {
				t.Fatalf("expected %q in fused Kage:\n%s", tc.wantEntry, kage)
			}
			if tc.wantDedup {
				if c := strings.Count(kage, "func unpremul("); c != 1 {
					t.Fatalf("expected 1 deduplicated unpremul helper, got %d:\n%s", c, kage)
				}
				if c := strings.Count(kage, "func premul("); c != 1 {
					t.Fatalf("expected 1 deduplicated premul helper, got %d:\n%s", c, kage)
				}
			}
			if len(uMaps) != len(tc.stages) {
				t.Fatalf("uniformMaps len = %d, want %d", len(uMaps), len(tc.stages))
			}
			if _, _, err := FuseEffects(tc.stages); err != nil {
				t.Fatalf("FuseEffects compile failed: %v\n%s", err, kage)
			}
		})
	}
}

func TestCompileDiagnostics(t *testing.T) {
	entries, err := os.ReadDir(filepath.Join("testdata", "errors"))
	if err != nil {
		t.Fatalf("ReadDir(testdata/errors): %v", err)
	}
	for _, de := range entries {
		if de.IsDir() || !strings.HasSuffix(de.Name(), ".js") {
			continue
		}
		t.Run(strings.TrimSuffix(de.Name(), ".js"), func(t *testing.T) {
			rel := "errors/" + de.Name()
			raw, err := os.ReadFile(filepath.Join("testdata", "errors", de.Name()))
			if err != nil {
				t.Fatalf("read %s: %v", rel, err)
			}
			firstLine, _, _ := strings.Cut(string(raw), "\n")
			wantErr := strings.TrimSpace(strings.TrimPrefix(firstLine, "// want-err:"))
			if wantErr == "" {
				t.Fatalf("%s missing leading `// want-err: ...` directive", rel)
			}
			out, err := TransformJSShaders(rel, string(raw))
			if err != nil {
				t.Fatalf("TransformJSShaders: %v", err)
			}
			entryKind := "Fragment"
			marker := "shader.__ast("
			switch {
			case strings.Contains(out, "shader.color.__ast("):
				entryKind, marker = "ColorEffect", "shader.color.__ast("
			case strings.Contains(out, "shader.layer.__ast("):
				entryKind, marker = "LayerEffect", "shader.layer.__ast("
			case strings.Contains(out, "shader.distort.__ast("):
				entryKind, marker = "DistortionEffect", "shader.distort.__ast("
			}
			exts := map[string]ExtVal{
				"n": {Kind: ExtNumber, Num: 4},
				"params": {
					Kind:   ExtObject,
					ObjID:  1,
					Fields: map[string]ExtVal{"steps": {Kind: ExtNumber, Num: 4}},
				},
			}
			// Auto-bind any registered `"use gpu"` helper declarations in the fixture.
			scan := out
			for {
				idx := strings.Index(scan, "__gpu(")
				if idx < 0 {
					break
				}
				scan = scan[idx+len("__gpu("):]
				comma := strings.IndexByte(scan, ',')
				if comma <= 0 {
					break
				}
				hName := strings.TrimSpace(scan[:comma])
				if hName != "" && !strings.ContainsAny(hName, " (){") {
					exts[hName] = ExtVal{Kind: ExtFunc, AstID: extractAstID(t, out, "__gpu("+hName+",")}
				}
			}

			astID := extractAstID(t, out, marker)
			_, err = CompileAST(CompileASTRequest{
				AstID:     astID,
				EntryKind: entryKind,
				Externals: exts,
			})
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", wantErr)
			}
			if !strings.Contains(err.Error(), wantErr) {
				t.Fatalf("error = %q, want substring %q", err.Error(), wantErr)
			}
		})
	}
}

func TestHelperClosureDistinctSpecializations(t *testing.T) {
	out := transformFixture(t, "closure_spec.js")
	helperID := extractAstID(t, out, "__gpu(")
	entryID := extractAstID(t, out, "shader.__ast(")

	res, err := CompileAST(CompileASTRequest{
		AstID:     entryID,
		EntryKind: "Fragment",
		Externals: map[string]ExtVal{
			"tintA": {
				Kind:  ExtFunc,
				AstID: helperID,
				Externals: map[string]ExtVal{
					"c": {Kind: ExtVec, Lanes: 3, Floats: []float64{1, 0, 0}},
				},
			},
			"tintB": {
				Kind:  ExtFunc,
				AstID: helperID,
				Externals: map[string]ExtVal{
					"c": {Kind: ExtVec, Lanes: 3, Floats: []float64{0, 0, 1}},
				},
			},
		},
	})
	if err != nil {
		t.Fatalf("CompileAST: %v", err)
	}
	for _, want := range []string{"U_tintA_c", "U_tintB_c"} {
		if !strings.Contains(res.Kage, want) {
			t.Fatalf("expected %q in Kage:\n%s", want, res.Kage)
		}
		if _, ok := res.Uniforms[want]; !ok {
			t.Fatalf("missing uniform %q in %#v", want, res.Uniforms)
		}
	}
	if _, err := hkshader.Compile(res.Kage); err != nil {
		t.Fatalf("hkshader.Compile: %v\n%s", err, res.Kage)
	}
}

func TestFuseTransitiveUniformAndComptimeHelpers(t *testing.T) {
	out := transformFixture(t, "fuse_transitive.js")
	innerID := extractAstID(t, out, "__gpu(inner,")
	outerID := extractAstID(t, out, "__gpu(outer,")
	ctID := extractAstID(t, out, "__gpu(comptimeScale,")
	s0ID := extractAstID(t, out, "export const s0 = shader.color.__ast(")
	s1ID := extractAstID(t, out, "export const s1 = shader.color.__ast(")

	compileStage := func(astID string, gain, factor float64) string {
		res, err := CompileAST(CompileASTRequest{
			AstID:     astID,
			EntryKind: "ColorEffect",
			Externals: map[string]ExtVal{
				"outer": {
					Kind:  ExtFunc,
					AstID: outerID,
					Externals: map[string]ExtVal{
						"inner": {
							Kind:  ExtFunc,
							AstID: innerID,
							Externals: map[string]ExtVal{
								"gain": {Kind: ExtNumber, Num: gain},
							},
						},
					},
				},
				"comptimeScale": {
					Kind:  ExtFunc,
					AstID: ctID,
					Externals: map[string]ExtVal{
						"factor": {Kind: ExtComptime, Inner: &ExtVal{Kind: ExtNumber, Num: factor}},
					},
				},
			},
		})
		if err != nil {
			t.Fatalf("CompileAST: %v", err)
		}
		return res.Kage
	}

	k0 := compileStage(s0ID, 1.2, 2.0)
	k1 := compileStage(s1ID, 0.8, 3.0)
	fused, _, err := BuildFusedKage([]string{k0, k1})
	if err != nil {
		t.Fatalf("BuildFusedKage: %v", err)
	}
	for _, want := range []string{"func _s0_outer(", "func _s1_outer(", "func _s0_inner(", "func _s1_inner(", "2.0", "3.0"} {
		if !strings.Contains(fused, want) {
			t.Fatalf("expected %q in fused Kage:\n%s", want, fused)
		}
	}
	if _, _, err := FuseEffects([]string{k0, k1}); err != nil {
		t.Fatalf("FuseEffects: %v\n%s", err, fused)
	}
}

func TestHelperCapturedImageAutoSlot(t *testing.T) {
	out := transformFixture(t, "helper_img.js")
	helperID := extractAstID(t, out, "__gpu(sampleTex,")
	entryID := extractAstID(t, out, "shader.__ast(")

	res, err := CompileAST(CompileASTRequest{
		AstID:     entryID,
		EntryKind: "Fragment",
		Externals: map[string]ExtVal{
			"sampleTex": {
				Kind:  ExtFunc,
				AstID: helperID,
				Externals: map[string]ExtVal{
					"tex": {Kind: ExtImage, AssetID: 42},
				},
			},
		},
	})
	if err != nil {
		t.Fatalf("CompileAST: %v", err)
	}
	if res.ImageIDs[0] != 42 {
		t.Fatalf("expected ImageIDs[0] = 42, got %v (Kage:\n%s)", res.ImageIDs, res.Kage)
	}
	if !strings.Contains(res.Kage, "image0Sample(") {
		t.Fatalf("expected image0Sample in Kage:\n%s", res.Kage)
	}
}

func TestTernaryIfElseAndContextDestructuring(t *testing.T) {
	out := transformFixture(t, "ternary_ctx.js")
	fragID := extractAstID(t, out, "export const frag = shader.__ast(")

	res, err := CompileAST(CompileASTRequest{AstID: fragID, EntryKind: "Fragment"})
	if err != nil {
		t.Fatalf("CompileAST(frag): %v", err)
	}
	if !strings.Contains(res.Kage, "} else {") {
		t.Fatalf("expected non-trivial ternary to emit if/else branch:\n%s", res.Kage)
	}
	if !strings.Contains(res.Kage, "customDst.a") {
		t.Fatalf("expected customDst parameter name in Kage:\n%s", res.Kage)
	}
	if _, err := hkshader.Compile(res.Kage); err != nil {
		t.Fatalf("hkshader.Compile: %v\n%s", err, res.Kage)
	}
}

func TestTransformDoesNotRewriteShadowedShaderIdent(t *testing.T) {
	out := transformFixture(t, "shadowed_shader.js")
	if strings.Contains(out, ".__ast(") {
		t.Fatalf("shadowed local parameter `shader` should not be rewritten:\n%s", out)
	}
}

func TestSplatHoistingCompoundIntAndLanesBounds(t *testing.T) {
	out := transformFixture(t, "splat_and_compound.js")
	expID := extractAstID(t, out, "__gpu(expensive,")
	entryID := extractAstID(t, out, "export const s = shader.__ast(")

	res, err := CompileAST(CompileASTRequest{
		AstID:     entryID,
		EntryKind: "Fragment",
		Externals: map[string]ExtVal{
			"expensive": {Kind: ExtFunc, AstID: expID},
		},
	})
	if err != nil {
		t.Fatalf("CompileAST: %v", err)
	}
	_, fragBody, found := strings.Cut(res.Kage, "func Fragment(")
	if !found {
		t.Fatalf("missing Fragment in Kage:\n%s", res.Kage)
	}
	if calls := strings.Count(fragBody, "expensive("); calls != 1 {
		t.Fatalf("expected vec4(expensive(...)) to hoist call once, got %d calls:\n%s", calls, res.Kage)
	}
	if _, err := hkshader.Compile(res.Kage); err != nil {
		t.Fatalf("hkshader.Compile: %v\n%s", err, res.Kage)
	}

	for _, bad := range []int{-1, 0, 1, 5} {
		if got := types.MatOf(bad); got.Kind != types.Unknown {
			t.Fatalf("MatOf(%d) = %v, want Unknown", bad, got)
		}
		if bad != 1 {
			if got := types.VecOf(types.TypeInt, bad); got.Kind != types.Unknown {
				t.Fatalf("VecOf(int, %d) = %v, want Unknown", bad, got)
			}
			if got := types.VecOf(types.TypeUint, bad); got.Kind != types.Unknown {
				t.Fatalf("VecOf(uint, %d) = %v, want Unknown", bad, got)
			}
		}
		if got := (ExtVal{Kind: ExtMat, Lanes: bad}).TypeOf(); got.Kind != types.Unknown {
			t.Fatalf("ExtMat(Lanes=%d).TypeOf() = %v, want Unknown", bad, got)
		}
	}
}

func TestMaterial3DTransformHLSLAndLayout(t *testing.T) {
	out := transformFixture(t, "material3d_hologram.js")
	for _, want := range []string{
		"__gpu(hash12,",
		"displace: __gpu((v) =>",
		"surface: __gpu((ctx) =>",
		"surface:__gpu(function(){},",
		"shader.material.__ast(",
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("expected %q in transformed 3D shader output:\n%s", want, out)
		}
	}

	hashID := extractAstID(t, out, "__gpu(hash12,")
	dispID := extractAstID(t, out, "displace: __gpu((v) =>")
	surfID := extractAstID(t, out, "surface: __gpu((ctx) =>")
	mat2SurfID := extractAstID(t, out, "surface:__gpu(function(){},")
	mat3DispID := extractAstID(t, out, "displace: __gpu(({ worldPos")
	mat3SurfID := extractAstID(t, out, "surface: __gpu(({ worldNormal")

	makeExts := func(sec, spd float64) (map[string]ExtVal, map[string]ExtVal) {
		fObj := ExtVal{Kind: ExtObject, ObjID: 1, Fields: map[string]ExtVal{
			"seconds": {Kind: ExtNumber, Num: sec},
		}}
		dispExt := map[string]ExtVal{
			"f":     fObj,
			"speed": {Kind: ExtNumber, Num: spd},
		}
		surfExt := map[string]ExtVal{
			"tint":   {Kind: ExtVec, Lanes: 3, Floats: []float64{0.95, 0.45, 0.72}},
			"albedo": {Kind: ExtImage, AssetKind: "image", AssetID: 42},
			"hash12": {Kind: ExtFunc, AstID: hashID},
			"xform":  {Kind: ExtMat, Lanes: 4, Floats: []float64{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 3, 4, 1}},
		}
		return dispExt, surfExt
	}

	dExt1, sExt1 := makeExts(1.25, 6.0)
	res1, err := CompileMaterial3D(CompileMaterial3DRequest{
		DisplaceAstID:     dispID,
		DisplaceExternals: dExt1,
		SurfaceAstID:      surfID,
		SurfaceExternals:  sExt1,
	})
	if err != nil {
		t.Fatalf("CompileMaterial3D: %v", err)
	}
	for _, want := range []string{
		"cbuffer UserUniforms : register(b3)",
		"column_major float4x4",
		"packoffset(c",
	} {
		if !strings.Contains(res1.HLSL.HLSLUniforms, want) {
			t.Fatalf("expected %q in HLSLUniforms:\n%s", want, res1.HLSL.HLSLUniforms)
		}
	}
	if !strings.Contains(res1.HLSL.HLSLDisplace, "float3 _user_displace(VertCtx3D v)") {
		t.Fatalf("unexpected HLSLDisplace:\n%s", res1.HLSL.HLSLDisplace)
	}
	for _, want := range []string{
		"float hash12(float2 p)",
		"float4 _user_surface(SurfCtx3D ctx)",
		"_amSampleTexPS_0(ctx.uv)",
		"saturate(dot(ctx.worldNormal, ctx.viewDir))",
		"_amEvalPBR(ctx,",
		"mul(",
	} {
		if !strings.Contains(res1.HLSL.HLSLSurface, want) {
			t.Fatalf("expected %q in HLSLSurface:\n%s", want, res1.HLSL.HLSLSurface)
		}
	}
	if res1.Textures[0].AssetID != 42 || res1.MapSlot != -1 {
		t.Fatalf("unexpected texture slots: tex0=%+v mapSlot=%d", res1.Textures[0], res1.MapSlot)
	}
	if len(res1.UniformData) == 0 || len(res1.UniformData)%16 != 0 {
		t.Fatalf("uniform buffer length %d must be non-empty multiple of 16", len(res1.UniformData))
	}

	// Cache hit must reuse identical *ui.Shader3D pointer while updating live uniform bytes.
	dExt2, sExt2 := makeExts(3.5, 9.0)
	res2, err := CompileMaterial3D(CompileMaterial3DRequest{
		DisplaceAstID:     dispID,
		DisplaceExternals: dExt2,
		SurfaceAstID:      surfID,
		SurfaceExternals:  sExt2,
	})
	if err != nil {
		t.Fatalf("CompileMaterial3D (cache hit): %v", err)
	}
	if res2.Shader3D != res1.Shader3D {
		t.Fatalf("expected cache hit to reuse identical *ui.Shader3D")
	}
	// Verify first float uniform in UniformData updated from 1.25 to 3.5!
	gotSec := math.Float32frombits(binary.LittleEndian.Uint32(res2.UniformData[0:4]))
	if math.Abs(float64(gotSec)-3.5) > 1e-5 {
		t.Fatalf("expected updated f.seconds=3.5 at offset 0, got %v", gotSec)
	}

	// Verify ctx.map binding (method shorthand syntax mat2) + destructured params (mat3).
	resMap, err := CompileMaterial3D(CompileMaterial3DRequest{SurfaceAstID: mat2SurfID})
	if err != nil {
		t.Fatalf("CompileMaterial3D (mat2 ctx.map): %v", err)
	}
	if resMap.MapSlot != 0 || !strings.Contains(resMap.HLSL.HLSLSurface, "_amSampleTexPS_0(ctx.uv)") {
		t.Fatalf("expected MapSlot=0 and _amSampleTexPS_0, got slot=%d\n%s", resMap.MapSlot, resMap.HLSL.HLSLSurface)
	}

	resDestr, err := CompileMaterial3D(CompileMaterial3DRequest{DisplaceAstID: mat3DispID, SurfaceAstID: mat3SurfID})
	if err != nil {
		t.Fatalf("CompileMaterial3D (mat3 destructured): %v", err)
	}
	if !strings.Contains(resDestr.HLSL.HLSLDisplace, "_v.worldPos") ||
		!strings.Contains(resDestr.HLSL.HLSLSurface, "_ctx.worldNormal") ||
		!strings.Contains(resDestr.HLSL.HLSLSurface, "_ctx.keyLightDir") ||
		!strings.Contains(resDestr.HLSL.HLSLSurface, "_ctx.keyLightColor") ||
		!strings.Contains(resDestr.HLSL.HLSLSurface, "_ctx.ambientColor") {
		t.Fatalf("destructured 3D contexts failed:\nVS:\n%s\nPS:\n%s", resDestr.HLSL.HLSLDisplace, resDestr.HLSL.HLSLSurface)
	}

	// Verify Metal Shading Language (MSL) output shares the same packed uniform layout and shell ABI.
	for _, want := range []string{
		"struct _AmUserU {",
		"float4x4 ",
		"inline _AmUserU _amLoadUserU(constant float4* _amURegs)",
		"_amURegs[",
	} {
		if !strings.Contains(res1.MSL.MSLUniforms, want) {
			t.Fatalf("expected %q in MSLUniforms:\n%s", want, res1.MSL.MSLUniforms)
		}
	}
	for _, want := range []string{
		"inline float3 _user_displace(_AM_VS_PARAMS, VertCtx3D v)",
		"_u.",
	} {
		if !strings.Contains(res1.MSL.MSLDisplace, want) {
			t.Fatalf("expected %q in MSLDisplace:\n%s", want, res1.MSL.MSLDisplace)
		}
	}
	for _, want := range []string{
		"inline float hash12(_AM_PS_PARAMS, float2 p)",
		"inline float4 _user_surface(_AM_PS_PARAMS, SurfCtx3D ctx)",
		"_amSampleTexPS_0(ctx.uv)",
		"saturate(dot(ctx.worldNormal, ctx.viewDir))",
		"_amEvalPBR(ctx,",
		"hash12(_AM_PS_ARGS,",
	} {
		if !strings.Contains(res1.MSL.MSLSurface, want) {
			t.Fatalf("expected %q in MSLSurface:\n%s", want, res1.MSL.MSLSurface)
		}
	}
	allMSL := res1.MSL.MSLUniforms + "\n" + res1.MSL.MSLDisplace + "\n" + res1.MSL.MSLSurface
	for _, forbidden := range []string{"cbuffer ", "packoffset(", "mul(", "lerp(", "frac(", "ddx(", "ddy("} {
		if strings.Contains(allMSL, forbidden) {
			t.Fatalf("MSL output contains stray HLSL token %q:\n%s", forbidden, allMSL)
		}
	}
	if res1.Shader3D == nil {
		t.Fatalf("CompileMaterial3D returned nil Shader3D handle")
	}
	if !strings.Contains(resMap.MSL.MSLSurface, "_amSampleTexPS_0(ctx.uv)") {
		t.Fatalf("mat2 ctx.map missing _amSampleTexPS_0 in MSL:\n%s", resMap.MSL.MSLSurface)
	}
	if !strings.Contains(resDestr.MSL.MSLDisplace, "_v.worldPos") ||
		!strings.Contains(resDestr.MSL.MSLSurface, "_ctx.worldNormal") ||
		!strings.Contains(resDestr.MSL.MSLSurface, "_ctx.keyLightDir") ||
		!strings.Contains(resDestr.MSL.MSLSurface, "_ctx.keyLightColor") ||
		!strings.Contains(resDestr.MSL.MSLSurface, "_ctx.ambientColor") {
		t.Fatalf("destructured 3D contexts failed in MSL:\nVS:\n%s\nPS:\n%s", resDestr.MSL.MSLDisplace, resDestr.MSL.MSLSurface)
	}
}

func TestMaterial3DVertexStageValidation(t *testing.T) {
	cases := []struct {
		file    string
		wantErr string
	}{
		{"material3d_displace_discard.js", "discard() cannot be used inside a 3D displace"},
		{"material3d_displace_dfdx.js", "dfdx() cannot be used inside a 3D displace"},
	}
	for _, tc := range cases {
		t.Run(tc.file, func(t *testing.T) {
			out := transformFixture(t, tc.file)
			dispID := extractAstID(t, out, "displace: __gpu((v) =>")
			_, err := CompileMaterial3D(CompileMaterial3DRequest{DisplaceAstID: dispID})
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("CompileMaterial3D(%s) err = %v, want substring %q", tc.file, err, tc.wantErr)
			}
		})
	}
}
