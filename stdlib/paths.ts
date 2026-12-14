// SVG path component, measurement & manipulation in pure JS ("@anonmotion/paths").
export const Path = "Path";
interface Segment { x0: number; y0: number; x1: number; y1: number; len: number; cumLen: number; }
const TOKEN_RE = /[MmLlHhVvQqCcZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;

function samplePathSegments(d: string) {
  const tokens = d.match(TOKEN_RE) || [];
  const pts: [number, number][] = [], segs: Segment[] = [];
  let i = 0, cmd = "", cx = 0, cy = 0, sx = 0, sy = 0, total = 0;
  const nextNum = () => (i < tokens.length ? parseFloat(tokens[i++]) : 0);
  const pushSeg = (nx: number, ny: number) => {
    const len = Math.hypot(nx - cx, ny - cy);
    if (len > 1e-7) { segs.push({ x0: cx, y0: cy, x1: nx, y1: ny, len, cumLen: total }); total += len; }
    cx = nx; cy = ny; pts.push([cx, cy]);
  };
  while (i < tokens.length) {
    if (/^[MmLlHhVvQqCcZz]$/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd >= "a";
    const rx = (v: number) => (rel ? cx + v : v), ry = (v: number) => (rel ? cy + v : v);
    switch (cmd.toUpperCase()) {
      case "M":
        cx = rx(nextNum()); cy = ry(nextNum()); sx = cx; sy = cy; pts.push([cx, cy]);
        cmd = rel ? "l" : "L";
        break;
      case "L": pushSeg(rx(nextNum()), ry(nextNum())); break;
      case "H": pushSeg(rx(nextNum()), cy); break;
      case "V": pushSeg(cx, ry(nextNum())); break;
      case "Q": {
        const ax1 = rx(nextNum()), ay1 = ry(nextNum()), ax = rx(nextNum()), ay = ry(nextNum()), x0 = cx, y0 = cy;
        for (let k = 1; k <= 16; k++) {
          const t = k / 16, mt = 1 - t;
          pushSeg(mt * mt * x0 + 2 * mt * t * ax1 + t * t * ax, mt * mt * y0 + 2 * mt * t * ay1 + t * t * ay);
        }
        break;
      }
      case "C": {
        const ax1 = rx(nextNum()), ay1 = ry(nextNum()), ax2 = rx(nextNum()), ay2 = ry(nextNum()), ax = rx(nextNum()), ay = ry(nextNum()), x0 = cx, y0 = cy;
        for (let k = 1; k <= 20; k++) {
          const t = k / 20, mt = 1 - t;
          pushSeg(
            mt * mt * mt * x0 + 3 * mt * mt * t * ax1 + 3 * mt * t * t * ax2 + t * t * t * ax,
            mt * mt * mt * y0 + 3 * mt * mt * t * ay1 + 3 * mt * t * t * ay2 + t * t * t * ay,
          );
        }
        break;
      }
      case "Z": pushSeg(sx, sy); cmd = ""; break;
      default: i++; break;
    }
  }
  return { segs, total, pts };
}

function findSegAt(segs: Segment[], total: number, length: number): [Segment, number] {
  const target = Math.max(0, Math.min(total, length));
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (target <= s.cumLen + s.len || i === segs.length - 1) {
      return [s, s.len > 0 ? Math.max(0, Math.min(1, (target - s.cumLen) / s.len)) : 0];
    }
  }
  return [segs[segs.length - 1], 1];
}

function pointOnSampled(sampled: ReturnType<typeof samplePathSegments>, length: number) {
  if (!sampled.segs.length) return sampled.pts.length ? { x: sampled.pts[0][0], y: sampled.pts[0][1] } : { x: 0, y: 0 };
  const [s, t] = findSegAt(sampled.segs, sampled.total, length);
  return { x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t };
}

export const getLength = (d: string): number => samplePathSegments(d).total;
export const getPointAtLength = (d: string, length: number) => pointOnSampled(samplePathSegments(d), length);

export function getTangentAtLength(d: string, length: number) {
  const { segs, total } = samplePathSegments(d);
  if (!segs.length) return { x: 1, y: 0 };
  const [s] = findSegAt(segs, total, length);
  return s.len > 0 ? { x: (s.x1 - s.x0) / s.len, y: (s.y1 - s.y0) / s.len } : { x: 1, y: 0 };
}

export function evolvePath(progress: number, d: string) {
  const len = getLength(d), p = Math.max(0, Math.min(1, progress));
  return { strokeDasharray: `${len} ${len}`, strokeDashoffset: len * (1 - p), length: len };
}

export function getBoundingBox(d: string) {
  const { pts } = samplePathSegments(d);
  if (!pts.length) return { x1: 0, y1: 0, x2: 0, y2: 0, width: 0, height: 0 };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x1) x1 = x; if (y < y1) y1 = y;
    if (x > x2) x2 = x; if (y > y2) y2 = y;
  }
  return { x1, y1, x2, y2, width: x2 - x1, height: y2 - y1 };
}

function ptsToPath(pts: [number, number][], close = false): string {
  if (!pts.length) return "";
  const parts = pts.map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${Number(x.toFixed(3))} ${Number(y.toFixed(3))}`);
  if (close) parts.push("Z");
  return parts.join(" ");
}

const transformPath = (d: string, mapPt: (pt: [number, number]) => [number, number]) =>
  ptsToPath(samplePathSegments(d).pts.map(mapPt), /[Zz]\s*$/.test(d.trim()));

export const reversePath = (d: string) => ptsToPath([...samplePathSegments(d).pts].reverse());
export const translatePath = (d: string, dx: number, dy: number) => transformPath(d, ([x, y]) => [x + dx, y + dy]);
export const scalePath = (d: string, sx: number, sy = sx) => transformPath(d, ([x, y]) => [x * sx, y * sy]);

export function interpolatePath(t: number, pathA: string, pathB: string, samples = 64): string {
  const sA = samplePathSegments(pathA), sB = samplePathSegments(pathB);
  const u = Math.max(0, Math.min(1, t));
  const out: [number, number][] = [];
  for (let i = 0; i <= samples; i++) {
    const f = i / samples, pa = pointOnSampled(sA, f * sA.total), pb = pointOnSampled(sB, f * sB.total);
    out.push([pa.x + (pb.x - pa.x) * u, pa.y + (pb.y - pa.y) * u]);
  }
  return ptsToPath(out, /[Zz]\s*$/.test(pathA.trim()) && /[Zz]\s*$/.test(pathB.trim()));
}
