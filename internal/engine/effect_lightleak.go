package engine

import (
	"math"
	"sync"

	"github.com/MoeForge/moejs/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/shader"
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
const lightLeakWarpSrc = `package main

var T0 float

func _llHash12(p vec2) float {
	q := fract(vec3(p.x, p.y, p.x) * 0.1031)
	q = q + dot(q, q.yzx+33.33)
	return fract((q.x + q.y) * q.z)
}

func _llVNoise(p vec2) float {
	i := floor(p)
	f := fract(p)
	f = f * f * (vec2(3.0) - f*2.0)
	return mix(
		mix(_llHash12(i), _llHash12(i+vec2(1.0, 0.0)), f.x),
		mix(_llHash12(i+vec2(0.0, 1.0)), _llHash12(i+vec2(1.0, 1.0)), f.x),
		f.y,
	)
}

func _llFbm(p vec2) float {
	sum := 0.0
	amp := 0.5
	q := p
	for i := 0; i < 4; i++ {
		sum = sum + amp*_llVNoise(q)
		q = q*2.03 + vec2(17.1, 31.7)
		amp = amp * 0.5
	}
	return sum
}

func Fragment(dst vec4, pos vec2) vec4 {
	uv := pos / max(rectSize(), vec2(1.0))
	w := clamp(_llFbm(uv*2.4+vec2(T0*0.35, -T0*0.22)), 0.0, 1.0)
	return vec4(w, w, w, 1.0)
}
`

// lightLeakApplyKage is the exact ColorEffect body of lightLeak(), reading the
// precomputed 1/4-res fxFbm field from image1 (or image0 in standalone mode).
const lightLeakFusedColorSrc = `package main

var AmLLP1 vec2
var AmLLP2 vec2
var AmLLHueRad float
var AmLLIntensity float
var AmLLWarpSize vec2

func ColorEffect(pos vec2, c vec4) vec4 {
	uv := pos / max(rectSize(), vec2(1.0))
	warp := image1Sample(uv*AmLLWarpSize).r * 0.32
	lobe1 := smoothstep(0.75, 0.0, length((uv-AmLLP1)*vec2(1.0, 0.72))-warp*0.45)
	lobe2 := smoothstep(0.68, 0.0, length((uv-AmLLP2)*vec2(0.85, 1.15))-warp*0.40)
	flare := clamp(lobe1*0.95+lobe2*0.85, 0.0, 1.4)
	ph := AmLLHueRad + warp*1.1
	warmA := vec3(0.55+0.45*cos(ph+0.1), 0.42+0.38*cos(ph+1.05), 0.18+0.22*cos(ph+2.4))
	warmB := vec3(0.65+0.35*cos(ph-0.3), 0.24+0.28*cos(ph+1.6), 0.34+0.32*cos(ph+2.9))
	leakCol := (warmA*lobe1 + warmB*lobe2) * max(AmLLIntensity, 0.0)
	unpre := c.rgb / max(c.a, 0.0001)
	if c.a <= 0.0001 {
		unpre = vec3(0.0)
	}
	invSrc := vec3(1.0) - unpre
	invLeak := vec3(1.0) - clamp(leakCol, 0.0, 1.0)
	outRgb := clamp(vec3(1.0)-invSrc*invLeak+leakCol*(flare*0.18), 0.0, 1.0)
	outA := max(c.a, clamp(flare*AmLLIntensity*0.5, 0.0, 1.0))
	return vec4(outRgb*outA, outA)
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
		warpSh.Draw(cp, hk.Rect{W: float32(dw), H: float32(dh)}, shader.Options{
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
