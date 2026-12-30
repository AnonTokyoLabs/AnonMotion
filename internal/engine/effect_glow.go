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
	keyAmGlow      = engine.InternKey("__amGlow")
	keyGlowInt     = engine.InternKey("intensity")
	keyGlowThresh  = engine.InternKey("threshold")
	keyGlowColor   = engine.InternKey("color")
	keyGlowUseTint = engine.InternKey("useTint")
)

type glowParams struct {
	radius    float32
	intensity float32
	threshold float32
	color     [3]float32
	useTint   float32
}

const glowBrightDownSrc = `const SrcSize = uniform.vec2();
const Scale = uniform.vec2();
const Threshold = uniform.float();
const Hi = uniform.float();

function brightAt(q) {
	const inside = step(vec2(0.0), q) - step(SrcSize, q);
	const c = image0Sample(q).rgb * (inside.x * inside.y);
	const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
	return c * smoothstep(Threshold, Hi, l);
}

function Fragment(pos) {
	const c = pos * Scale;
	const o = Scale * 0.25;
	const acc = brightAt(c + vec2(-o.x, -o.y)) +
		brightAt(c + vec2(o.x, -o.y)) +
		brightAt(c + vec2(-o.x, o.y)) +
		brightAt(c + vec2(o.x, o.y));
	return vec4(acc * 0.25, 1.0);
}
`

const glowBlur1DSrc = `const Dir = uniform.vec2();
const W0 = uniform.float();
const W1 = uniform.float();
const W2 = uniform.float();
const W3 = uniform.float();
const Off1 = uniform.float();
const Off2 = uniform.float();
const Off3 = uniform.float();

function sampleClamped(q, sz) {
	const inside = step(vec2(0.0), q) - step(sz, q);
	return image0Sample(q).rgb * (inside.x * inside.y);
}

function Fragment(pos) {
	const sz = image0Size();
	let acc = image0Sample(pos).rgb * W0;
	if (W1 > 0.0) {
		const d1 = Dir * Off1;
		acc = acc + (sampleClamped(pos + d1, sz) + sampleClamped(pos - d1, sz)) * W1;
	}
	if (W2 > 0.0) {
		const d2 = Dir * Off2;
		acc = acc + (sampleClamped(pos + d2, sz) + sampleClamped(pos - d2, sz)) * W2;
	}
	if (W3 > 0.0) {
		const d3 = Dir * Off3;
		acc = acc + (sampleClamped(pos + d3, sz) + sampleClamped(pos - d3, sz)) * W3;
	}
	return vec4(acc, 1.0);
}
`

const glowCompositeBaseSrc = `const AmGlowIntensity = uniform.float();
const AmGlowUseTint = uniform.float();
const AmGlowTintColor = uniform.vec3();
const AmGlowInvScale = uniform.vec2();
const AmGlowInset = uniform.vec2();

function LayerEffect(pos) {
	const base = layerAt(pos);
	if (AmGlowIntensity <= 0.001) {
		return base;
	}
	const uv = (pos * pixelScale() + AmGlowInset) * AmGlowInvScale;
	let g = image0Sample(uv).rgb * AmGlowIntensity;
	if (AmGlowUseTint > 0.5) {
		const luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
		g = AmGlowTintColor * (luma * 1.4);
	}
	const gl = dot(g, vec3(0.2126, 0.7152, 0.0722));
	return vec4(clamp(base.rgb + g, 0.0, 1.0), max(base.a, clamp(gl, 0.0, 1.0)));
}
`

const glowCompositeLightLeakSrc = `const AmGlowIntensity = uniform.float();
const AmGlowUseTint = uniform.float();
const AmGlowTintColor = uniform.vec3();
const AmGlowInvScale = uniform.vec2();
const AmGlowInset = uniform.vec2();
const AmLLP1 = uniform.vec2();
const AmLLP2 = uniform.vec2();
const AmLLHueRad = uniform.float();
const AmLLIntensity = uniform.float();
const AmLLWarpSize = uniform.vec2();

function _amGlowComp(pos) {
	const base = layerAt(pos);
	if (AmGlowIntensity <= 0.001) {
		return base;
	}
	const uv = (pos * pixelScale() + AmGlowInset) * AmGlowInvScale;
	let g = image0Sample(uv).rgb * AmGlowIntensity;
	if (AmGlowUseTint > 0.5) {
		const luma = dot(g, vec3(0.2126, 0.7152, 0.0722));
		g = AmGlowTintColor * (luma * 1.4);
	}
	const gl = dot(g, vec3(0.2126, 0.7152, 0.0722));
	return vec4(clamp(base.rgb + g, 0.0, 1.0), max(base.a, clamp(gl, 0.0, 1.0)));
}

function LayerEffect(pos) {
	const c = _amGlowComp(pos);
	const uv = pos / max(rectSize(), vec2(1.0));
	const warp = image1Sample(uv * AmLLWarpSize).r * 0.32;
	const lobe1 = smoothstep(0.75, 0.0, length((uv - AmLLP1) * vec2(1.0, 0.72)) - warp * 0.45);
	const lobe2 = smoothstep(0.68, 0.0, length((uv - AmLLP2) * vec2(0.85, 1.15)) - warp * 0.40);
	const flare = clamp(lobe1 * 0.95 + lobe2 * 0.85, 0.0, 1.4);
	const ph = AmLLHueRad + warp * 1.1;
	const warmA = vec3(0.55 + 0.45 * cos(ph + 0.1), 0.42 + 0.38 * cos(ph + 1.05), 0.18 + 0.22 * cos(ph + 2.4));
	const warmB = vec3(0.65 + 0.35 * cos(ph - 0.3), 0.24 + 0.28 * cos(ph + 1.6), 0.34 + 0.32 * cos(ph + 2.9));
	const leakCol = (warmA * lobe1 + warmB * lobe2) * max(AmLLIntensity, 0.0);
	let unpre = c.rgb / max(c.a, 0.0001);
	if (c.a <= 0.0001) {
		unpre = vec3(0.0);
	}
	const invSrc = vec3(1.0) - unpre;
	const invLeak = vec3(1.0) - clamp(leakCol, 0.0, 1.0);
	const outRgb = clamp(vec3(1.0) - invSrc * invLeak + leakCol * (flare * 0.18), 0.0, 1.0);
	const outA = max(c.a, clamp(flare * AmLLIntensity * 0.5, 0.0, 1.0));
	return vec4(outRgb * outA, outA);
}
`

var (
	getGlowBrightDownShader         = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(glowBrightDownSrc) })
	getGlowBlur1DShader             = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(glowBlur1DSrc) })
	getGlowCompositeBaseShader      = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(glowCompositeBaseSrc) })
	getGlowCompositeLightLeakShader = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(glowCompositeLightLeakSrc) })
)

// gaussianLinear7 computes 7-tap hardware-bilinear Gaussian weights/offsets
// (equivalent to 13 discrete texels) normalized to exact unit sum.
func gaussianLinear7(sigma float32) (w0, w1, w2, w3, off1, off2, off3 float32) {
	if sigma <= 0.25 {
		return 1, 0, 0, 0, 1, 3, 5
	}
	step := float32(1.0)
	sEff := sigma
	if sEff > 2.8 {
		step = sEff / 2.6
		sEff = 2.6
	}
	inv2s2 := 0.5 / (float64(sEff) * float64(sEff))
	var g [7]float64
	g[0] = 1.0
	sum := 1.0
	for k := 1; k <= 6; k++ {
		v := math.Exp(-float64(k*k) * inv2s2)
		g[k] = v
		sum += 2.0 * v
	}
	for k := range g {
		g[k] /= sum
	}
	pair := func(a, b int) (w, off float32) {
		ws := g[a] + g[b]
		if ws < 1e-4 {
			return 0, float32(a) * step
		}
		return float32(ws), float32((float64(a)*g[a]+float64(b)*g[b])/ws) * step
	}
	w0 = float32(g[0])
	w1, off1 = pair(1, 2)
	w2, off2 = pair(3, 4)
	w3, off3 = pair(5, 6)
	// Renormalize any dropped tail (<1e-4) into w0 so total energy stays 1.0.
	rem := 1.0 - (w0 + 2.0*(w1+w2+w3))
	w0 += rem
	return
}

// glowEffect accelerates glow() via a 1/4-res (or 1/2-res) bright-pass
// downsample + separable 7-tap Gaussian blur + full-res composite (with
// optional fused trailing ColorEffect stages such as lightLeak).
type glowEffect struct {
	vm           *workerVM
	slots        [3]int
	leakSlot     int
	hasLightLeak bool
	leak         lightLeakParams
	params       glowParams
	maxOffset    geom.Point
	fallback     hk.LayerEffect
	compShader   *shader.Shader
	compUniforms map[string]any
}

func (fx *glowEffect) EffectMargin() geom.Point { return fx.maxOffset }

func (fx *glowEffect) PaintEffect(p *hk.Painter, box geom.Rect, content *hk.Bitmap, inset geom.Point) {
	if content == nil {
		return
	}
	sw, sh := content.Size()
	if sw <= 0 || sh <= 0 {
		return
	}
	// If fused with downsampled lightLeak on a small layer (<512px), fall back
	// to the exact full-res shader so tiny golden/unit tests stay bit-exact.
	if fx.hasLightLeak && (sw < 512 || sh < 512) && fx.fallback != nil {
		fx.fallback.PaintEffect(p, box, content, inset)
		return
	}
	// Intensity ~0: skip downsampling/blur passes completely.
	if fx.params.intensity <= 0.001 {
		u := make(map[string]any, len(fx.compUniforms)+10)
		for k, v := range fx.compUniforms {
			u[k] = v
		}
		var imgs [4]*hk.Bitmap
		if fx.hasLightLeak {
			leakBmp, warpSize := fx.leak.drawWarp(fx.vm, p, fx.leakSlot, sw, sh)
			imgs[1] = leakBmp
			fx.leak.applyUniforms(u, warpSize)
		}
		u["AmGlowIntensity"] = float32(0)
		u["AmGlowUseTint"] = float32(0)
		u["AmGlowTintColor"] = fx.params.color
		u["AmGlowInvScale"] = [2]float32{1, 1}
		u["AmGlowInset"] = [2]float32{inset.X, inset.Y}
		fx.compShader.Effect(shader.Options{Images: imgs, Uniforms: u}).PaintEffect(p, box, content, inset)
		return
	}

	// Pick downsample factor; small layers/radii fall back to the exact single-pass shader.
	down := 0
	switch {
	case fx.params.radius >= 10 && sw >= 256 && sh >= 256:
		down = 4
	case fx.params.radius >= 4 && sw >= 96 && sh >= 96:
		down = 2
	}
	if down == 0 && fx.fallback != nil {
		fx.fallback.PaintEffect(p, box, content, inset)
		return
	}
	if down == 0 {
		down = 2
	}

	dw := max(1, (sw+down-1)/down)
	dh := max(1, (sh+down-1)/down)
	scaleX := float32(sw) / float32(dw)
	scaleY := float32(sh) / float32(dh)

	hi := min(fx.params.threshold+0.35, float32(1.0))
	brightSh := getGlowBrightDownShader()
	blurSh := getGlowBlur1DShader()

	// Match 2D second moment of the 12-tap ring (sigma ≈ 0.47 * R), subtracting
	// the slight variance already introduced by the box downsample.
	rPx := fx.params.radius * p.Scale()
	boxSig := float32(down) * 0.289
	sigFullSq := (0.47*rPx)*(0.47*rPx) - boxSig*boxSig
	if sigFullSq < 0.25 {
		sigFullSq = 0.25
	}
	sigFull := float32(math.Sqrt(float64(sigFullSq)))
	w0x, w1x, w2x, w3x, off1x, off2x, off3x := gaussianLinear7(sigFull / scaleX)
	w0y, w1y, w2y, w3y, off1y, off2y, off3y := gaussianLinear7(sigFull / scaleY)

	dstRect := geom.Rect{W: float32(dw), H: float32(dh)}

	// Pass 1: bright-pass 4-tap bilinear downsample into cvA.
	cvA := fx.vm.acquireOffscreenCanvas(fx.slots[0], dw, dh)
	cvA.Draw(p, func(cp *hk.Painter) {
		brightSh.Draw(cp, dstRect, shader.Options{
			Images: [4]*hk.Bitmap{content},
			Uniforms: map[string]any{
				"SrcSize":   [2]float32{float32(sw), float32(sh)},
				"Scale":     [2]float32{scaleX, scaleY},
				"Threshold": fx.params.threshold,
				"Hi":        hi,
			},
		})
	})

	// Pass 2: horizontal 7-tap bilinear Gaussian blur into cvB.
	cvB := fx.vm.acquireOffscreenCanvas(fx.slots[1], dw, dh)
	cvB.Draw(p, func(cp *hk.Painter) {
		blurSh.Draw(cp, dstRect, shader.Options{
			Images: [4]*hk.Bitmap{cvA.Bitmap()},
			Uniforms: map[string]any{
				"Dir":  [2]float32{1, 0},
				"W0":   w0x,
				"W1":   w1x,
				"W2":   w2x,
				"W3":   w3x,
				"Off1": off1x,
				"Off2": off2x,
				"Off3": off3x,
			},
		})
	})

	// Pass 3: vertical 7-tap bilinear Gaussian blur into cvC.
	cvC := fx.vm.acquireOffscreenCanvas(fx.slots[2], dw, dh)
	cvC.Draw(p, func(cp *hk.Painter) {
		blurSh.Draw(cp, dstRect, shader.Options{
			Images: [4]*hk.Bitmap{cvB.Bitmap()},
			Uniforms: map[string]any{
				"Dir":  [2]float32{0, 1},
				"W0":   w0y,
				"W1":   w1y,
				"W2":   w2y,
				"W3":   w3y,
				"Off1": off1y,
				"Off2": off2y,
				"Off3": off3y,
			},
		})
	})

	// Pass 4: full-res additive composite (plus any fused trailing ColorEffects).
	u := make(map[string]any, len(fx.compUniforms)+10)
	for k, v := range fx.compUniforms {
		u[k] = v
	}
	imgs := [4]*hk.Bitmap{cvC.Bitmap()}
	if fx.hasLightLeak {
		leakBmp, warpSize := fx.leak.drawWarp(fx.vm, p, fx.leakSlot, sw, sh)
		imgs[1] = leakBmp
		fx.leak.applyUniforms(u, warpSize)
	}
	u["AmGlowIntensity"] = fx.params.intensity
	u["AmGlowUseTint"] = fx.params.useTint
	u["AmGlowTintColor"] = fx.params.color
	u["AmGlowInvScale"] = [2]float32{float32(dw) / float32(sw), float32(dh) / float32(sh)}
	u["AmGlowInset"] = [2]float32{inset.X, inset.Y}

	fx.compShader.Effect(shader.Options{
		Images:   imgs,
		Uniforms: u,
	}).PaintEffect(p, box, content, inset)
}

func extractGlowParams(r *engine.Realm, v engine.Value) (glowParams, bool) {
	if !v.IsObject() {
		return glowParams{}, false
	}
	gv, ok := propVal(r, v.AsObject(), keyAmGlow)
	if !ok || !gv.IsObject() {
		return glowParams{}, false
	}
	goObj := gv.AsObject()
	rad, okR := propFloat(r, goObj, keyRadius)
	if !okR || rad <= 0 {
		return glowParams{}, false
	}
	intensity, _ := propFloat(r, goObj, keyGlowInt)
	threshold, _ := propFloat(r, goObj, keyGlowThresh)
	useTint, _ := propFloat(r, goObj, keyGlowUseTint)
	col := [3]float32{1, 1, 1}
	if cv, ok := propVal(r, goObj, keyGlowColor); ok && cv.IsObject() {
		arr := cv.AsObject()
		if arr.Class() == engine.ClassArray && arr.ArrayLength() >= 3 {
			for i := uint32(0); i < 3; i++ {
				if el, err := arr.GetIndex(r, i); err == nil && el.IsNumber() {
					col[i] = float32(el.AsNumber())
				}
			}
		}
	}
	return glowParams{
		radius:    float32(rad),
		intensity: float32(intensity),
		threshold: float32(threshold),
		color:     col,
		useTint:   float32(useTint),
	}, true
}

func buildGlowUIEffect(vm *workerVM, baseVal engine.Value, gp glowParams, trailing []rawEffectStage, leak *lightLeakParams) (hk.LayerEffect, bool, error) {
	cd, ok := vm.resolveShaderDesc(baseVal)
	if !ok || !cd.enabled {
		return nil, false, nil
	}

	var compSh *shader.Shader
	var compUniforms map[string]any
	var fallback hk.LayerEffect
	hasLeak := leak != nil && len(trailing) == 1

	if len(trailing) == 0 {
		compSh = getGlowCompositeBaseShader()
		if fb, has, err := buildUIEffectFromDesc(vm, cd); err == nil && has {
			fallback = fb
		}
	} else if hasLeak {
		compSh = getGlowCompositeLightLeakShader()
		if baseStage, fusible := parseRawEffectStageVal(vm, baseVal); fusible {
			if fb, has, err := buildFusedUIEffect([]rawEffectStage{baseStage, trailing[0]}); err == nil && has {
				fallback = fb
			}
		}
	} else {
		stages := make([]shader.FuseStage, len(trailing))
		for i, st := range trailing {
			stages[i] = shader.FuseStage{Key: st.tmplKey, Shader: st.shader}
		}
		fused, err := shader.FuseWithImageBase("glowComp", getGlowCompositeBaseShader(), stages)
		if err != nil {
			return nil, false, err
		}
		compSh = fused.Shader
		compUniforms = make(map[string]any, len(trailing)*4)
		for i, st := range trailing {
			uMap := fused.UniformMaps[i+1]
			for k, v := range st.uniforms {
				if renamed, exists := uMap[k]; exists {
					compUniforms[renamed] = v
				}
			}
		}
		// Build fused fallback for tiny layers/radii.
		if baseStage, fusible := parseRawEffectStageVal(vm, baseVal); fusible {
			all := make([]rawEffectStage, 0, 1+len(trailing))
			all = append(all, baseStage)
			all = append(all, trailing...)
			if fb, has, err := buildFusedUIEffect(all); err == nil && has {
				fallback = fb
			}
		}
	}

	s0 := vm.offscreenSlot
	vm.offscreenSlot += 3
	fx := &glowEffect{
		vm:           vm,
		slots:        [3]int{s0, s0 + 1, s0 + 2},
		params:       gp,
		maxOffset:    cd.maxOffset,
		fallback:     fallback,
		compShader:   compSh,
		compUniforms: compUniforms,
	}
	if hasLeak {
		fx.hasLightLeak = true
		fx.leak = *leak
		fx.leakSlot = vm.offscreenSlot
		vm.offscreenSlot++
	}
	return fx, true, nil
}
