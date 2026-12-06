package engine

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/plugins/render"
)

func TestTypeScriptShaderCompilerAndEffects(t *testing.T) {
	entry := testdataPath("shaders", "ts_compiler.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	img, err := render.Still(eng.Composition(), 10, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still failed: %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error: %v", jsErr)
	}

	nonZero := 0
	for y := 0; y < img.Bounds().Dy(); y++ {
		for x := 0; x < img.Bounds().Dx(); x++ {
			c := img.RGBAAt(x, y)
			if c.R > 20 || c.G > 20 || c.B > 20 {
				nonZero++
			}
		}
	}
	if nonZero < 5000 {
		t.Fatalf("expected TS shader to paint frame pixels, got only %d bright pixels", nonZero)
	}
}

func TestDefineShaderFunctionEnforcesStrictTSTypes(t *testing.T) {
	cases := []struct {
		name    string
		src     string
		wantErr string
	}{
		{
			name: "missing parameter type",
			src: `
import { defineComposition } from "anonmotion/core";
import { defineShaderFunction, type Float } from "anonmotion/shader";
const bad = defineShaderFunction((x): Float => x * 2);
export default defineComposition({ durationInFrames: 1, render: () => null });
`,
			wantErr: "must declare an explicit TypeScript shader type",
		},
		{
			name: "missing return type",
			src: `
import { defineComposition } from "anonmotion/core";
import { defineShaderFunction, type Vec2 } from "anonmotion/shader";
const bad = defineShaderFunction((p: Vec2) => p.x);
export default defineComposition({ durationInFrames: 1, render: () => null });
`,
			wantErr: "missing explicit TypeScript return type annotation",
		},
		{
			name: "unsupported bare number type",
			src: `
import { defineComposition } from "anonmotion/core";
import { defineShaderFunction, type Float } from "anonmotion/shader";
const bad = defineShaderFunction((x: number): Float => x * 2);
export default defineComposition({ durationInFrames: 1, render: () => null });
`,
			wantErr: "unsupported shader type",
		},
		{
			name: "legacy string signature rejected",
			src: `
import { defineComposition } from "anonmotion/core";
import { defineShaderFunction, type Vec2, type Float } from "anonmotion/shader";
const bad = defineShaderFunction("float", [["p", "vec2"]], (p: Vec2): Float => p.x);
export default defineComposition({ durationInFrames: 1, render: () => null });
`,
			wantErr: "requires TypeScript type annotations directly",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := LoadSource("strict_check.tsx", tc.src, Options{})
			if err == nil {
				t.Fatalf("expected compile error containing %q, got nil", tc.wantErr)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("error = %q, want substring %q", err.Error(), tc.wantErr)
			}
		})
	}
}
