const GradMode = uniform.float();
const G0 = uniform.vec2();
const G1 = uniform.vec2();
const GParams = uniform.vec4();
const StopCount = uniform.float();
const StopAt0 = uniform.vec4();
const StopAt1 = uniform.vec4();
const C0 = uniform.vec4();
const C1 = uniform.vec4();
const C2 = uniform.vec4();
const C3 = uniform.vec4();
const C4 = uniform.vec4();
const C5 = uniform.vec4();
const C6 = uniform.vec4();
const C7 = uniform.vec4();

function edgeCovD(d, mode) {
	if (mode > 0.5) {
		return clamp(d + 0.5, 0.0, 1.0);
	}
	if (mode > -0.5) {
		return step(-0.03, d);
	}
	if (mode > -1.5) {
		return step(0.0, d);
	}
	return 1.0 - step(0.0, -d);
}

function evalGrad(t) {
	if (StopCount <= 1.5 || t <= StopAt0.x) {
		return C0;
	}
	if (StopCount <= 2.5 || t <= StopAt0.y) {
		return mix(C0, C1, clamp((t - StopAt0.x) / max(StopAt0.y - StopAt0.x, 1e-5), 0.0, 1.0));
	}
	if (StopCount <= 3.5 || t <= StopAt0.z) {
		return mix(C1, C2, clamp((t - StopAt0.y) / max(StopAt0.z - StopAt0.y, 1e-5), 0.0, 1.0));
	}
	if (StopCount <= 4.5 || t <= StopAt0.w) {
		return mix(C2, C3, clamp((t - StopAt0.z) / max(StopAt0.w - StopAt0.z, 1e-5), 0.0, 1.0));
	}
	if (StopCount <= 5.5 || t <= StopAt1.x) {
		return mix(C3, C4, clamp((t - StopAt0.w) / max(StopAt1.x - StopAt0.w, 1e-5), 0.0, 1.0));
	}
	if (StopCount <= 6.5 || t <= StopAt1.y) {
		return mix(C4, C5, clamp((t - StopAt1.x) / max(StopAt1.y - StopAt1.x, 1e-5), 0.0, 1.0));
	}
	if (StopCount <= 7.5 || t <= StopAt1.z) {
		return mix(C5, C6, clamp((t - StopAt1.y) / max(StopAt1.z - StopAt1.y, 1e-5), 0.0, 1.0));
	}
	return mix(C6, C7, clamp((t - StopAt1.z) / max(StopAt1.w - StopAt1.z, 1e-5), 0.0, 1.0));
}

function ignDither(p) {
	return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}

function Fragment(pos) {
	const m0 = instanceData(13);
	const d0 = instanceData(0) * pos.x + instanceData(1) * pos.y + instanceData(2);
	let cov = 0.0;
	if (m0 > 1.5) {
		const hw = m0 - 2.0;
		const d1 = instanceData(3) * pos.x + instanceData(4) * pos.y + instanceData(5);
		const d2 = instanceData(6) * pos.x + instanceData(7) * pos.y + instanceData(8);
		const m1 = instanceData(14);
		const m2 = instanceData(15);
		let ax = 0.0;
		cov = 1.0;
		if (m1 > 1.5) {
			ax = min(ax, d1);
		} else {
			cov = min(cov, edgeCovD(d1, m1));
		}
		if (m2 > 1.5) {
			ax = min(ax, d2);
		} else {
			cov = min(cov, edgeCovD(d2, m2));
		}
		if (cov <= 0.0) {
			return vec4(0.0);
		}
		cov = min(cov, clamp(hw - length(vec2(ax, d0)) + 0.5, 0.0, 1.0));
	} else {
		const c0 = edgeCovD(d0, m0);
		if (c0 <= 0.0) {
			return vec4(0.0);
		}
		const c1 = edgeCovD(instanceData(3) * pos.x + instanceData(4) * pos.y + instanceData(5), instanceData(14));
		if (c1 <= 0.0) {
			return vec4(0.0);
		}
		const c2 = edgeCovD(instanceData(6) * pos.x + instanceData(7) * pos.y + instanceData(8), instanceData(15));
		cov = min(c0, min(c1, c2));
	}
	if (cov <= 0.0) {
		return vec4(0.0);
	}
	const worldPos = vec2(instanceData(9), instanceData(10)) + pos;
	let t = 0.0;
	if (GradMode < 0.5) {
		t = clamp(dot(worldPos - G0, G1) / max(GParams.x, 1e-5), 0.0, 1.0);
	} else if (GradMode < 1.5) {
		const r0 = GParams.x;
		const r1 = GParams.y;
		const c = G1 - G0;
		const dr = r1 - r0;
		const d = worldPos - G0;
		const cc = dot(c, c);
		if (cc < 1e-5) {
			t = clamp((length(d) - r0) / max(abs(dr), 1e-5), 0.0, 1.0);
		} else {
			const A = cc - dr * dr;
			const hb = dot(d, c) + r0 * dr;
			const C = dot(d, d) - r0 * r0;
			if (abs(A) < 1e-5) {
				if (abs(hb) < 1e-5) {
					return vec4(0.0);
				}
				t = C / (2.0 * hb);
				if (r0 + t * dr < 0.0) {
					return vec4(0.0);
				}
			} else {
				const disc = hb * hb - A * C;
				if (disc < 0.0) {
					return vec4(0.0);
				}
				const sd = sqrt(disc);
				const tPos = (hb + sd) / A;
				const tNeg = (hb - sd) / A;
				if (r0 + tPos * dr >= 0.0 && (r0 + tNeg * dr < 0.0 || tPos >= tNeg)) {
					t = tPos;
				} else if (r0 + tNeg * dr >= 0.0) {
					t = tNeg;
				} else {
					return vec4(0.0);
				}
			}
			t = clamp(t, 0.0, 1.0);
		}
	} else {
		t = fract((atan2(worldPos.y - G0.y, worldPos.x - G0.x) - G1.x) / 6.28318530718);
	}
	const col = evalGrad(t);
	const rgb = clamp(col.rgb + vec3(ignDither(worldPos) / 255.0), vec3(0.0), vec3(1.0));
	const a = col.a * cov;
	return vec4(rgb * a, a);
}
