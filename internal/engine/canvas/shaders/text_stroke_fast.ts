const StrokeColor = uniform.vec4();
const FillColor = uniform.vec4();

function Fragment(pos) {
	const s = image0Sample(pos * pixelScale());
	let out = vec4(0.0);
	if (StrokeColor.a > 0.0 && s.g > 0.0) {
		const sa = StrokeColor.a * s.g;
		out = vec4(StrokeColor.rgb * sa, sa);
	}
	if (FillColor.a > 0.0 && s.r > 0.0) {
		const fa = FillColor.a * s.r;
		out = vec4(FillColor.rgb * fa, fa) + out * (1.0 - fa);
	}
	return out;
}
