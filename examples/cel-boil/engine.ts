// 05-cel-boil — hand-inked cel drawing engine (Canvas2D, 1:1 port of engine.js).
// Every primitive is a pure function of its inputs + a seed. "Boil" = re-rolling the seed per drawing.
import { createVirtualCanvas } from "@anonmotion/canvas";
import { noise3D } from "@anonmotion/noise";
import {
  clamp,
  lerp,
  inv,
  sstep,
  mulberry32,
  hs,
  hr,
  easeInQuad,
  easeOutQuad,
  easeInCubic,
  easeOutCubic,
  easeOutQuart,
  easeInOutQuad,
  easeInOutCubic,
  easeOutBack,
  easeInBack,
  easeOutElastic,
} from "../shared/math";

export { clamp, lerp, inv, sstep, mulberry32, hs, hr };

export const PAL = {
  ink: "#1c1613",
  red: "#e5402b",
  yel: "#ffc425",
  cream: "#f4e9d0",
  hi: "#fff6e2",     // paper-white highlight (tint of the cream)
  pencil: "#d9573f", // red col-erase pencil (tint of tomato)
} as const;

// Deterministic seeded 3D Simplex noise from @anonmotion/noise
export const N3 = (x: number, y: number, z: number): number => noise3D("05-cel-boil", x, y, z);

// Global drawing-scale compensation (reset every frame inside drawFrame)
export const GLOBAL = { ink: 1, amp: 1 };

export type Pt = [number, number] | [number, number, number | undefined];

export const E: Record<string, (t: number, s?: number) => number> = {
  lin: (t) => t,
  in2: easeInQuad,
  out2: easeOutQuad,
  in3: easeInCubic,
  out3: easeOutCubic,
  out4: easeOutQuart,
  io2: easeInOutQuad,
  io3: easeInOutCubic,
  outBack: (t, s = 1.9) => easeOutBack(t, s),
  inBack: (t, s = 1.7) => easeInBack(t, s),
  outElastic: easeOutElastic,
};

export type KeyEntry = [number, number] | [number, number, string | ((t: number) => number)];

export function K(t: number, keys: KeyEntry[]): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const t1 = keys[i][0];
    const v1 = keys[i][1];
    const e = keys[i][2];
    if (t <= t1) {
      const t0 = keys[i - 1][0];
      const v0 = keys[i - 1][1];
      const u = (t - t0) / Math.max(1e-9, t1 - t0);
      const f = typeof e === "function" ? e : E[(e as string) || "io2"];
      return v0 + (v1 - v0) * f(u);
    }
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- geometry
function crp(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): [number, number] {
  const d = (p: Pt, q: Pt) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])) + 1e-4;
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const L = (a: Pt, b: Pt, ta: number, tb: number): [number, number] => {
    const w = (tt - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const A1 = L(p0, p1, t0, t1);
  const A2 = L(p1, p2, t1, t2);
  const A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2);
  const B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

export function spline(P: Pt[], closed = false, step = 10): [number, number][] {
  const n = P.length;
  const out: [number, number][] = [];
  if (n < 2) return P.map((p) => [p[0], p[1]]);
  const segN = closed ? n : n - 1;
  const effStep = Math.max(step, 8);
  for (let i = 0; i < segN; i++) {
    const p1 = P[i], p2 = P[(i + 1) % n];
    let p0 = closed ? P[(i - 1 + n) % n] : i - 1 < 0 ? p1 : P[i - 1];
    let p3 = closed ? P[(i + 2) % n] : i + 2 >= n ? p2 : P[i + 2];
    if (p1[2]) p0 = p1;
    if (p2[2]) p3 = p2;
    const dd = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const m = Math.max(1, Math.min(24, Math.ceil(dd / effStep)));
    for (let k = 0; k < m; k++) out.push(crp(p0, p1, p2, p3, k / m));
  }
  if (!closed) out.push([P[n - 1][0], P[n - 1][1]]);
  return out;
}

export function arclen(pts: Pt[], closed = false): number[] {
  const L = [0];
  for (let i = 1; i < pts.length; i++) {
    L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  if (closed && pts.length > 1) {
    L.push(
      L[L.length - 1] +
        Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1])
    );
  }
  return L;
}

export function resample(pts: Pt[], step = 8, closed = false): [number, number][] {
  const src = closed ? [...pts, pts[0]] : pts;
  const L = arclen(src);
  const tot = L[L.length - 1];
  if (tot < 1e-6) return [[src[0][0], src[0][1]]];
  const effStep = Math.max(step, 7);
  const n = Math.max(2, Math.min(120, Math.round(tot / effStep)));
  const out: [number, number][] = [];
  let j = 1;
  const N = closed ? n : n + 1;
  for (let i = 0; i < N; i++) {
    const s = (tot * i) / n;
    while (j < L.length - 1 && L[j] < s) j++;
    const a = src[j - 1], b = src[j];
    const u = (s - L[j - 1]) / Math.max(1e-9, L[j] - L[j - 1]);
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}

export function prefix(pts: [number, number][], frac: number): [number, number][] {
  if (frac >= 1) return pts;
  const L = arclen(pts);
  const tot = L[L.length - 1];
  const s = tot * Math.max(0, frac);
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (L[i] <= s) {
      out.push(pts[i]);
      continue;
    }
    const u = (s - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1]);
    out.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]);
    break;
  }
  return out;
}

export function xf(
  P: Pt[],
  o: { x?: number; y?: number; r?: number; sx?: number; sy?: number; kx?: number }
): Pt[] {
  const { x = 0, y = 0, r = 0, sx = 1, sy = 1, kx = 0 } = o;
  const c = Math.cos(r), s = Math.sin(r);
  return P.map((p) => {
    let px = p[0] * sx;
    const py = p[1] * sy;
    px += kx * -py;
    return [x + px * c - py * s, y + px * s + py * c, p[2]];
  });
}

export function circlePts(
  cx: number,
  cy: number,
  r: number,
  n = 0,
  rx: number | null = null
): [number, number][] {
  n = n ? Math.min(n, 36) : Math.max(10, Math.min(32, Math.round((2 * Math.PI * r) / 14)));
  const out: [number, number][] = [];
  const radX = rx ?? r;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + radX * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

// ---------------------------------------------------------------- boil
export function boil(pts: Pt[], seed: number, amp = 2.4, scale = 70): [number, number][] {
  amp *= GLOBAL.amp;
  if (!amp) return pts.map((p) => [p[0], p[1]]);
  const z = seed * 2.371 + 0.5;
  return pts.map(([x, y]) => [
    x + amp * N3(x / scale, y / scale, z),
    y + amp * N3(x / scale + 41.3, y / scale - 17.9, z),
  ]);
}

// ---------------------------------------------------------------- brush (variable-width stroke)
export type WidthFn = (u: number, s: number, i: number, tx: number, ty: number) => number;

export function outline(pts: [number, number][], wfn: WidthFn, caps = true): [number, number][] {
  const n = pts.length;
  if (n < 2) return [];
  const L = arclen(pts);
  const tot = L[n - 1] || 1;
  const Lp: [number, number][] = [];
  const Rp: [number, number][] = [];
  let w0 = 0, wN = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const w = Math.max(0, wfn(L[i] / tot, L[i], i, tx, ty)) / 2;
    if (i === 0) w0 = w;
    if (i === n - 1) wN = w;
    Lp.push([pts[i][0] - ty * w, pts[i][1] + tx * w]);
    Rp.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  const poly: [number, number][] = [...Lp];
  const cap = (c: [number, number], a0: number, w: number, into: [number, number][]) => {
    if (w < 0.6 || !caps) return;
    for (let k = 1; k < 8; k++) {
      const a = a0 - (Math.PI * k) / 8;
      into.push([c[0] + Math.cos(a) * w, c[1] + Math.sin(a) * w]);
    }
  };
  {
    const a = pts[n - 2], b = pts[n - 1];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    cap(b, ang + Math.PI / 2, wN, poly);
  }
  for (let i = n - 1; i >= 0; i--) poly.push(Rp[i]);
  {
    const a = pts[0], b = pts[1];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    cap(a, ang - Math.PI / 2, w0, poly);
  }
  return poly;
}

export function polyPath(ctx: any, poly: Pt[], close = true): void {
  if (!poly.length) return;
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  if (close) ctx.closePath();
}

export function fillPoly(ctx: any, poly: Pt[], color: string, rule = "nonzero"): void {
  if (!poly.length) return;
  ctx.beginPath();
  polyPath(ctx, poly);
  ctx.fillStyle = color;
  ctx.fill(rule);
}

export interface InkOpts {
  w?: number;
  seed?: number;
  t0?: number;
  t1?: number;
  jit?: number;
  min?: number;
  heavy?: number;
  lx?: number;
  ly?: number;
  tot?: number | null;
  taper?: boolean;
  amp?: number;
  scale?: number;
  step?: number;
  color?: string;
  dense?: boolean;
  wfn?: (tot: number) => WidthFn;
  caps?: boolean;
  splits?: number;
  overlap?: number;
  overshoot?: number;
}

export function inkW(o: InkOpts): WidthFn {
  const {
    w = 6,
    seed = 1,
    t0 = 14,
    t1 = 26,
    jit = 0.35,
    min = 0.25,
    heavy = 0.35,
    lx = 0.55,
    ly = 0.83,
    tot = null,
    taper = true,
  } = o;
  return (_u, s, _i, tx, ty) => {
    let k = 1 + jit * N3(s / 60, seed * 1.37, 3.1);
    const nx = ty, ny = -tx;
    k *= 1 + heavy * Math.max(0, nx * lx + ny * ly);
    if (taper && tot) {
      const a = sstep(0, t0, s);
      const b = sstep(0, t1, tot - s);
      k *= min + (1 - min) * Math.min(a, b);
    }
    return w * k * GLOBAL.ink;
  };
}

// Emit a variable-width stroke as individual convex ribbon quads + round caps so
// every segment hits the O(1) GPU instanced-quad fast path with zero self-intersection.
export function fillRibbon(
  ctx: any,
  pts: [number, number][],
  wfn: WidthFn,
  color: string,
  caps = true
): void {
  const n = pts.length;
  if (n < 2) return;
  const L = arclen(pts);
  const tot = L[n - 1] || 1;
  const lx = new Float32Array(n);
  const ly = new Float32Array(n);
  const rx = new Float32Array(n);
  const ry = new Float32Array(n);
  let w0 = 0, wN = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const w = Math.max(0, wfn(L[i] / tot, L[i], i, tx, ty)) * 0.5;
    if (i === 0) w0 = w;
    if (i === n - 1) wN = w;
    lx[i] = pts[i][0] - ty * w;
    ly[i] = pts[i][1] + tx * w;
    rx[i] = pts[i][0] + ty * w;
    ry[i] = pts[i][1] - tx * w;
  }
  ctx.fillStyle = color;
  for (let i = 0; i < n - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(lx[i], ly[i]);
    ctx.lineTo(lx[i + 1], ly[i + 1]);
    ctx.lineTo(rx[i + 1], ry[i + 1]);
    ctx.lineTo(rx[i], ry[i]);
    ctx.closePath();
    ctx.fill();
  }
  if (caps) {
    if (w0 >= 0.6) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], w0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (wN >= 0.6) {
      ctx.beginPath();
      ctx.arc(pts[n - 1][0], pts[n - 1][1], wN, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function inkStroke(ctx: any, P: Pt[], o: InkOpts = {}): [number, number][] {
  const { seed = 1, amp = 2.2, scale = 70, step = 10, color = PAL.ink, dense = false } = o;
  let pts: [number, number][] = dense ? P.map((p) => [p[0], p[1]]) : spline(P, false, step);
  pts = resample(pts, 8);
  pts = boil(pts, seed, amp, scale);
  const L = arclen(pts);
  const tot = L[L.length - 1];
  const wf = o.wfn ? o.wfn(tot) : inkW({ ...o, tot });
  fillRibbon(ctx, pts, wf, color, o.caps ?? true);
  return pts;
}

export function inkLoop(ctx: any, dense: Pt[], o: InkOpts = {}): [number, number][] | undefined {
  const {
    seed = 1,
    amp = 2.2,
    scale = 70,
    color = PAL.ink,
    splits = 1,
    overlap = 0.05,
    overshoot = 2.5,
  } = o;
  const pts = boil(resample(dense, 8, true), seed, amp, scale);
  const n = pts.length;
  if (n < 6) return;
  let A = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    A += p[0] * q[1] - q[0] * p[1];
  }
  const sgn = A > 0 ? 1 : -1;
  const s0 = Math.floor(hs(seed, 7) * n);
  const cuts: number[] = [];
  for (let k = 0; k < splits; k++) {
    cuts.push(Math.floor(s0 + (n * k) / splits + (hs(seed, 9, k) - 0.5) * n * 0.15));
  }
  for (let k = 0; k < splits; k++) {
    const a = cuts[k];
    const b = k + 1 < splits ? cuts[k + 1] : cuts[0] + n;
    const ext = Math.max(2, Math.floor(n * overlap));
    const seg: [number, number][] = [];
    for (let j = a; j <= b + ext; j++) {
      const p = pts[((j % n) + n) % n];
      if (j > b) {
        const q = pts[(((j + 1) % n) + n) % n];
        const r0 = pts[(((j - 1) % n) + n) % n];
        let tx = q[0] - r0[0], ty = q[1] - r0[1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl;
        ty /= tl;
        const off = ((j - b) / ext) * overshoot * sgn;
        seg.push([p[0] - ty * off, p[1] + tx * off]);
      } else {
        seg.push(p);
      }
    }
    const segL = arclen(seg);
    const tot = segL[segL.length - 1];
    const wf = inkW({ ...o, seed: seed + k * 13, tot, t0: o.t0 ?? 10, t1: o.t1 ?? 22 });
    const wf2: WidthFn = sgn > 0 ? wf : (u, s, i, tx, ty) => wf(u, s, i, -tx, -ty);
    fillRibbon(ctx, seg, wf2, color, true);
  }
  return pts;
}

export function fillShape(
  ctx: any,
  dense: Pt[],
  color: string,
  o: { seed?: number; amp?: number; scale?: number; dx?: number; dy?: number } = {}
): [number, number][] {
  const { seed = 1, amp = 2.2, scale = 70, dx = 0, dy = 0 } = o;
  let pts = boil(dense, seed + 0.5, amp, scale);
  if (dx || dy) pts = pts.map((p) => [p[0] + dx, p[1] + dy]);
  fillPoly(ctx, pts, color);
  return pts;
}

// Analytic ray-polygon intersection clip (eliminates arbitrary polygon ctx.clip() mask atlas usage).
function clipLineToPoly(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  poly: Pt[]
): [number, number][] {
  const dx = bx - ax, dy = by - ay;
  const ts: number[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    const ex = q[0] - p[0], ey = q[1] - p[1];
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const rx = p[0] - ax, ry = p[1] - ay;
    const t = (rx * ey - ry * ex) / denom;
    const u = (rx * dy - ry * dx) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u < 1) ts.push(t);
  }
  if (ts.length < 2) return [];
  ts.sort((a, b) => a - b);
  const segs: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) {
    if (ts[i + 1] - ts[i] > 1e-4) segs.push([ts[i], ts[i + 1]]);
  }
  return segs;
}

export function hatch(
  ctx: any,
  clipPoly: Pt[],
  o: { seed?: number; gap?: number; ang?: number; w?: number; color?: string; amp?: number; jitter?: number } = {}
): void {
  if (clipPoly.length < 3) return;
  const { seed = 1, gap = 14, ang = -0.9, w = 2.2, color = PAL.ink, amp = 1.6, jitter = 0.35 } = o;
  const c = Math.cos(ang), s = Math.sin(ang);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const p of clipPoly) {
    if (p[0] < bx0) bx0 = p[0];
    if (p[1] < by0) by0 = p[1];
    if (p[0] > bx1) bx1 = p[0];
    if (p[1] > by1) by1 = p[1];
  }
  const R = Math.hypot(bx1 - bx0, by1 - by0) / 2 + 10;
  const mx = (bx0 + bx1) / 2;
  const my = (by0 + by1) / 2;
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = w * GLOBAL.ink;
  ctx.lineCap = "round";
  let k = 0;
  const a2 = amp * GLOBAL.amp;
  for (let d = -R; d <= R; d += gap, k++) {
    const off = d + (hs(seed, k) - 0.5) * gap * jitter;
    const px = mx - s * off;
    const py = my + c * off;
    const ax = px - c * R * 1.1, ay = py - s * R * 1.1;
    const bx = px + c * R * 1.1, by = py + s * R * 1.1;
    const spans = clipLineToPoly(ax, ay, bx, by, clipPoly);
    if (!spans.length) continue;
    const z = (seed * 31 + k) * 2.371 + 0.5;
    for (const [t0, t1] of spans) {
      const segs = 4;
      for (let j = 0; j <= segs; j++) {
        const u = t0 + (t1 - t0) * (j / segs);
        const x = ax + (bx - ax) * u;
        const y = ay + (by - ay) * u;
        const qx = x + a2 * N3(x / 70, y / 70, z);
        const qy = y + a2 * N3(x / 70 + 41.3, y / 70 - 17.9, z);
        if (j === 0) ctx.moveTo(qx, qy);
        else ctx.lineTo(qx, qy);
      }
    }
  }
  ctx.stroke();
}

export function makeOffscreen(W: number, H: number) {
  const cv = createVirtualCanvas(W, H);
  const ctx = cv.getContext("2d");
  return { cv, ctx };
}
