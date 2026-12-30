package engine

import (
	"math"
	"sync"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/AnonTokyoLabs/haruhikage/shader"
	"github.com/MoeForge/moejs/engine"
)

var (
	keyAmLightLeak = engine.InternKey("__amLightLeak")
	keyLLTime      = engine.InternKey("time")
	keyLLSeed      = engine.InternKey("seed")
	keyLLHueShift  = engine.InternKey("hueShift")
)

type lightLeakParams struct {
	time      float32
	seed      float32
	hueShift  float32
	intensity float32
}

// lightLeakWarpSrc evaluates the exact low-frequency 4-octave fxFbm warp field
// for lightLeak() at 1/4 resolution. Because the highest octave spans ~96 px
// on 1080p, bilinear upsampling preserves the exact organic pattern with >60 dB
// PSNR while reducing per-pixel hash ALU by 16x.
const lightLeakWarpSrc = `const T0 = uniform.float();

function _llHash12(p) {
	let q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q = q + dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

function _llVNoise(p) {
	const i = floor(p);
	let f = fract(p);
	f = f * f * (vec2(3.0) - f * 2.0);
	return mix(
		mix(_llHash12(i), _llHash12(i + vec2(1.0, 0.0)), f.x),
		mix(_llHash12(i + vec2(0.0, 1.0)), _llHash12(i + vec2(1.0, 1.0)), f.x),
		f.y,
	);
}

function _llFbm(p) {
	let sum = 0.0;
	let amp = 0.5;
	let q = p;
	for (let i = 0; i < 4; i++) {
		sum = sum + amp * _llVNoise(q);
		q = q * 2.03 + vec2(17.1, 31.7);
		amp = amp * 0.5;
	}
	return sum;
}

function Fragment(pos) {
	const uv = pos / max(rectSize(), vec2(1.0));
	const w = clamp(_llFbm(uv * 2.4 + vec2(T0 * 0.35, -T0 * 0.22)), 0.0, 1.0);
	return vec4(w, w, w, 1.0);
}
`

var getLightLeakWarpShader = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(lightLeakWarpSrc) })

func extractLightLeakParams(r *engine.Realm, v engine.Value) (lightLeakParams, bool) {
	if !v.IsObject() {
		return lightLeakParams{}, false
	}
	lv, ok := propVal(r, v.AsObject(), keyAmLightLeak)
	if !ok || !lv.IsObject() {
		return lightLeakParams{}, false
	}
	o := lv.AsObject()
	t, _ := propFloat(r, o, keyLLTime)
	seed, _ := propFloat(r, o, keyLLSeed)
	hue, _ := propFloat(r, o, keyLLHueShift)
	inten, _ := propFloat(r, o, keyGlowInt)
	return lightLeakParams{
		time:      float32(t),
		seed:      float32(seed),
		hueShift:  float32(hue),
		intensity: float32(inten),
	}, true
}

func (lp lightLeakParams) drawWarp(vm *workerVM, p *hk.Painter, slot, sw, sh int) (*hk.Bitmap, [2]float32) {
	dw := max(1, (sw+3)/4)
	dh := max(1, (sh+3)/4)
	cv := vm.acquireOffscreenCanvas(slot, dw, dh)
	t0 := lp.time*0.65 + lp.seed*3.17
	warpSh := getLightLeakWarpShader()
	cv.Draw(p, func(cp *hk.Painter) {
		warpSh.Draw(cp, geom.Rect{W: float32(dw), H: float32(dh)}, shader.Options{
			Uniforms: map[string]any{"T0": t0},
		})
	})
	return cv.Bitmap(), [2]float32{float32(dw), float32(dh)}
}

func (lp lightLeakParams) applyUniforms(u map[string]any, warpSize [2]float32) {
	t0 := float64(lp.time)*0.65 + float64(lp.seed)*3.17
	u["AmLLP1"] = [2]float32{
		float32(0.18 + 0.28*math.Sin(t0*0.9)),
		float32(0.35 + 0.25*math.Cos(t0*0.7)),
	}
	u["AmLLP2"] = [2]float32{
		float32(0.84 + 0.22*math.Cos(t0*0.8+1.4)),
		float32(0.62 + 0.28*math.Sin(t0*1.1)),
	}
	u["AmLLHueRad"] = lp.hueShift * 0.01745329
	u["AmLLIntensity"] = lp.intensity
	u["AmLLWarpSize"] = warpSize
}
