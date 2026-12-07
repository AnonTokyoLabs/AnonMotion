package shader

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
	mygoshader "github.com/egoist/mygo/ui/shader"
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
	if _, err := mygoshader.Compile(res1.Kage); err != nil {
		t.Fatalf("mygoshader.Compile: %v\n%s", err, res1.Kage)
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
	if _, err := mygoshader.Compile(res.Kage); err != nil {
		t.Fatalf("mygoshader.Compile: %v\n%s", err, res.Kage)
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
	if _, err := mygoshader.Compile(res.Kage); err != nil {
		t.Fatalf("mygoshader.Compile: %v\n%s", err, res.Kage)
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
	if _, err := mygoshader.Compile(res.Kage); err != nil {
		t.Fatalf("mygoshader.Compile: %v\n%s", err, res.Kage)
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
