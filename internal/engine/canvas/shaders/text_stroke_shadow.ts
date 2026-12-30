const StrokeColor = uniform.vec4();
const FillColor = uniform.vec4();
const ShadowOffset = uniform.vec2();
const ShadowBlur = uniform.float();
const ShadowColor = uniform.vec4();

function sampleShadowAlpha(sp, blur) {
	if (blur <= 0.5) {
		return image0Sample(sp).g;
	}
	let sum = image0Sample(sp).g * 0.20;
	const rad1 = blur * 0.45;
	const rad2 = blur * 0.90;
	const step6 = 1.0471975512;
	for (let i = 0; i < 6; i++) {
		const a1 = float(i) * step6;
		sum += image0Sample(sp + vec2(cos(a1), sin(a1)) * rad1).g * 0.08;
		const a2 = a1 + 0.5235987756;
		sum += image0Sample(sp + vec2(cos(a2), sin(a2)) * rad2).g * 0.0533333;
	}
	return clamp(sum, 0.0, 1.0);
}

function Fragment(pos) {
	const sc = pixelScale();
	const p = pos * sc;
	let out = vec4(0.0);

	if (ShadowColor.a > 0.0) {
		const shA = ShadowColor.a * sampleShadowAlpha(p - ShadowOffset * sc, max(ShadowBlur * sc, 0.0));
		if (shA > 0.0) {
			out = vec4(ShadowColor.rgb * shA, shA);
		}
	}
	const s = image0Sample(p);
	if (StrokeColor.a > 0.0 && s.g > 0.0) {
		const sa = StrokeColor.a * s.g;
		out = vec4(StrokeColor.rgb * sa, sa) + out * (1.0 - sa);
	}
	if (FillColor.a > 0.0 && s.r > 0.0) {
		const fa = FillColor.a * s.r;
		out = vec4(FillColor.rgb * fa, fa) + out * (1.0 - fa);
	}
	return out;
}
