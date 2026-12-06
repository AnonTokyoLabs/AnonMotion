// SVG shape generators & geometry helpers ("@anonmotion/shapes", "anonmotion/shapes", "anon:shapes").

const fmt = (n: number) => Number(n.toFixed(3)).toString();
const shapeRes = (path: string, width: number, height: number) => ({
  path, width, height, transformOrigin: `${fmt(width / 2)} ${fmt(height / 2)}`,
});

export function makeRect(opts: { width: number; height: number; cornerRadius?: number }) {
  const w = Math.max(0, opts.width), h = Math.max(0, opts.height);
  const r = Math.max(0, Math.min(opts.cornerRadius || 0, w / 2, h / 2));
  const path = r <= 0
    ? `M 0 0 L ${fmt(w)} 0 L ${fmt(w)} ${fmt(h)} L 0 ${fmt(h)} Z`
    : `M ${fmt(r)} 0 L ${fmt(w - r)} 0 Q ${fmt(w)} 0 ${fmt(w)} ${fmt(r)} L ${fmt(w)} ${fmt(h - r)} Q ${fmt(w)} ${fmt(h)} ${fmt(w - r)} ${fmt(h)} L ${fmt(r)} ${fmt(h)} Q 0 ${fmt(h)} 0 ${fmt(h - r)} L 0 ${fmt(r)} Q 0 0 ${fmt(r)} 0 Z`;
  return shapeRes(path, w, h);
}

export function makeEllipse(opts: { rx: number; ry: number }) {
  const rx = Math.max(0, opts.rx), ry = Math.max(0, opts.ry);
  const kx = rx * 0.5522847498, ky = ry * 0.5522847498;
  const path =
    `M ${fmt(rx)} 0 C ${fmt(rx + kx)} 0 ${fmt(rx * 2)} ${fmt(ry - ky)} ${fmt(rx * 2)} ${fmt(ry)} ` +
    `C ${fmt(rx * 2)} ${fmt(ry + ky)} ${fmt(rx + kx)} ${fmt(ry * 2)} ${fmt(rx)} ${fmt(ry * 2)} ` +
    `C ${fmt(rx - kx)} ${fmt(ry * 2)} 0 ${fmt(ry + ky)} 0 ${fmt(ry)} C 0 ${fmt(ry - ky)} ${fmt(rx - kx)} 0 ${fmt(rx)} 0 Z`;
  return shapeRes(path, rx * 2, ry * 2);
}

export const makeCircle = (opts: { radius: number }) => makeEllipse({ rx: opts.radius, ry: opts.radius });

export function makeTriangle(opts: { length: number; direction?: "up" | "down" | "left" | "right" }) {
  const l = Math.max(0, opts.length), h = (Math.sqrt(3) / 2) * l, dir = opts.direction || "up";
  const specs: Record<string, [[number, number][], number, number]> = {
    down: [[[0, 0], [l, 0], [l / 2, h]], l, h],
    right: [[[0, 0], [h, l / 2], [0, l]], h, l],
    left: [[[h, 0], [h, l], [0, l / 2]], h, l],
    up: [[[l / 2, 0], [l, h], [0, h]], l, h],
  };
  const [pts, w, hh] = specs[dir] || specs.up;
  return shapeRes(`M ${fmt(pts[0][0])} ${fmt(pts[0][1])} L ${fmt(pts[1][0])} ${fmt(pts[1][1])} L ${fmt(pts[2][0])} ${fmt(pts[2][1])} Z`, w, hh);
}

function radialPath(count: number, rOut: number, radiusAt: (i: number) => number) {
  const cmds: string[] = [];
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count, r = radiusAt(i);
    cmds.push(`${i === 0 ? "M" : "L"} ${fmt(rOut + Math.cos(a) * r)} ${fmt(rOut + Math.sin(a) * r)}`);
  }
  cmds.push("Z");
  return shapeRes(cmds.join(" "), rOut * 2, rOut * 2);
}

export function makePolygon(opts: { points: number; radius: number }) {
  const r = Math.max(0, opts.radius);
  return radialPath(Math.max(3, Math.round(opts.points)), r, () => r);
}

export function makeStar(opts: { points: number; innerRadius: number; outerRadius: number }) {
  const n = Math.max(2, Math.round(opts.points)), rIn = Math.max(0, opts.innerRadius), rOut = Math.max(rIn, opts.outerRadius);
  return radialPath(n * 2, rOut, (i) => (i % 2 === 0 ? rOut : rIn));
}

export function makePie(opts: { radius: number; progress: number; closePath?: boolean; counterClockwise?: boolean; rotationOffset?: number }) {
  const r = Math.max(0, opts.radius), p = Math.max(0, Math.min(1, opts.progress)), close = opts.closePath !== false;
  if (p >= 0.9999) return makeCircle({ radius: r });
  if (p <= 1e-5) return shapeRes(`M ${fmt(r)} ${fmt(r)}`, r * 2, r * 2);
  const steps = Math.max(8, Math.ceil(p * 64)), start = -Math.PI / 2 + (opts.rotationOffset || 0);
  const sweep = (opts.counterClockwise ? -1 : 1) * p * Math.PI * 2;
  const cmds: string[] = close ? [`M ${fmt(r)} ${fmt(r)}`] : [];
  for (let i = 0; i <= steps; i++) {
    const a = start + (sweep * i) / steps;
    cmds.push(`${!close && i === 0 ? "M" : "L"} ${fmt(r + Math.cos(a) * r)} ${fmt(r + Math.sin(a) * r)}`);
  }
  if (close) cmds.push("Z");
  return shapeRes(cmds.join(" "), r * 2, r * 2);
}

export const projectIso = (x: number, y: number, z: number, tileW = 64, tileH = 37): [number, number] => [
  (x - y) * (tileW * 0.5),
  (x + y) * (tileH * 0.5) - z * (tileH * 0.85),
];

function resampleClosed(poly: [number, number][], n: number): [number, number][] {
  const m = poly.length;
  if (!m) return [];
  const lens = [0];
  let total = 0;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    lens.push(total);
  }
  if (total < 1e-6) return Array.from({ length: n }, () => [poly[0][0], poly[0][1]] as [number, number]);
  const out: [number, number][] = [];
  for (let i = 0, seg = 0; i < n; i++) {
    const target = (i / n) * total;
    while (seg < m - 1 && lens[seg + 1] < target) seg++;
    const t = (target - lens[seg]) / Math.max(lens[seg + 1] - lens[seg], 1e-6);
    const a = poly[seg], b = poly[(seg + 1) % m];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

export function morphPolygon(polyA: [number, number][], polyB: [number, number][], t: number, samples = 48): [number, number][] {
  const a = resampleClosed(polyA, samples), b = resampleClosed(polyB, samples);
  let bestShift = 0, bestDist = Infinity;
  for (let shift = 0; shift < samples; shift++) {
    let d = 0;
    for (let i = 0; i < samples; i++) {
      const dx = a[i][0] - b[(i + shift) % samples][0], dy = a[i][1] - b[(i + shift) % samples][1];
      d += dx * dx + dy * dy;
    }
    if (d < bestDist) { bestDist = d; bestShift = shift; }
  }
  const u = Math.max(0, Math.min(1, t));
  return a.map((p, i) => {
    const q = b[(i + bestShift) % samples];
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u] as [number, number];
  });
}
