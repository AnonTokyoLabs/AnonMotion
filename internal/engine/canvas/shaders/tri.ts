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
	const a = instanceData(12) * cov;
	return vec4(instanceData(9) * a, instanceData(10) * a, instanceData(11) * a, a);
}
