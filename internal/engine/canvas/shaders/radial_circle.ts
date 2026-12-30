function Fragment(pos) {
	const dx = pos.x - instanceData(8);
	const dy = pos.y - instanceData(9);
	const r = instanceData(10);
	const distSq = dx * dx + dy * dy;
	const rPad = r + 0.5;
	if (distSq >= rPad * rPad) {
		return vec4(0.0);
	}
	const d = sqrt(distSq);
	const cov = clamp(r - d + 0.5, 0.0, 1.0);
	const t = clamp((d * instanceData(11) - instanceData(12)) * instanceData(13), 0.0, 1.0);
	const c0 = vec4(instanceData(0), instanceData(1), instanceData(2), instanceData(3));
	const c1 = vec4(instanceData(4), instanceData(5), instanceData(6), instanceData(7));
	return mix(c0, c1, t) * cov;
}
