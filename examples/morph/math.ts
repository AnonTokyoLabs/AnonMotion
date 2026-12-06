// Pure-TypeScript math, easing, Oklab color, and SVG path uniform sampler for 08-morph.

export type Pt = [number, number];

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const FR = 1 / FPS;
export const SH = 0.5 / FPS; // 0.5 shutter in seconds

export const C = {
  ink: "#16151B",
  cream: "#F4EEE3",
  mari: "#FFB627",
  verm: "#FF4F2B",
  ultra: "#2438E8",
} as const;

export const deg = Math.PI / 180;

import { clamp, lerp } from "../shared/math";
export { clamp, lerp };
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const qT = (x: number): number => Math.round(x * FPS) / FPS;
export const EXI = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : (Math.pow(2, 10 * x) - 1) / 1023);

export function bez(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 40; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

export const EM = bez(0.7, 0, 0.3, 1); // morph curve
export const EO = bez(0.16, 1, 0.3, 1); // expo-out
export const EIO = bez(0.45, 0, 0.55, 1);
export const EB = bez(0.42, 0, 0.12, 1); // field bloom

export function hexRgb(h: string): [number, number, number] {
  return [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  ];
}

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export function oklab(h: string): [number, number, number] {
  const [r, g, b] = hexRgb(h).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function fromOklab([L, a, b]: [number, number, number]): string {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return (
    "#" +
    [r, g, bb]
      .map((c) => Math.round(clamp(toSrgb(clamp(c))) * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

export const mixC = (h1: string, h2: string, t: number): string => {
  if (t <= 0) return h1;
  if (t >= 1) return h2;
  const a = oklab(h1);
  const b = oklab(h2);
  return fromOklab([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
};

export const tone = (h: string, dL: number): string => {
  const A = oklab(h);
  A[0] += dL;
  return fromOklab(A);
};

// ---- Polygon & curve geometry ----
export const NB = 240;
export const NH = 72;
export const NM = 24;
export const NS = 60;

export const area = (P: Pt[]): number => {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    const q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};

export const orient = (P: Pt[]): Pt[] => (area(P) < 0 ? P.slice().reverse() : P);

export const centroid = (P: Pt[]): Pt => {
  let x = 0;
  let y = 0;
  for (const p of P) {
    x += p[0];
    y += p[1];
  }
  return [x / P.length, y / P.length];
};

export function resamplePoly(P: Pt[], n: number): Pt[] {
  const L = [0];
  for (let i = 1; i <= P.length; i++) {
    const a = P[i - 1];
    const b = P[i % P.length];
    L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const tot = L[P.length];
  const o: Pt[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (tot * i) / n;
    while (j + 1 < L.length - 1 && L[j + 1] < s) j++;
    const a = P[j];
    const b = P[(j + 1) % P.length];
    const u = (s - L[j]) / (L[j + 1] - L[j] || 1);
    o.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
  }
  return o;
}

export function resampleOpen(P: Pt[], n: number): Pt[] {
  if (P.length === 0) return [];
  if (P.length === 1) return Array.from({ length: n }, () => [P[0][0], P[0][1]] as Pt);
  const L = [0];
  for (let i = 1; i < P.length; i++) {
    L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  }
  const tot = L[L.length - 1];
  const o: Pt[] = [];
  let j = 0;
  const den = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const s = (tot * i) / den;
    while (j + 1 < L.length - 1 && L[j + 1] < s) j++;
    const a = P[j];
    const b = P[j + 1];
    const u = (s - L[j]) / (L[j + 1] - L[j] || 1);
    o.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
  }
  return o;
}

// Pure-TS SVG path parser & uniform arc-length sampler (replaces SVGPathElement.getPointAtLength)
function sampleSvgArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number,
  out: Pt[]
) {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6 || (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)) {
    out.push([x2, y2]);
    return;
  }
  const phi = phiDeg * deg;
  const cPhi = Math.cos(phi);
  const sPhi = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cPhi * dx2 + sPhi * dy2;
  const y1p = -sPhi * dx2 + cPhi * dy2;

  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const sc = Math.sqrt(lam);
    rx *= sc;
    ry *= sc;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
  const den = rx2 * y1p2 + ry2 * x1p2 || 1e-9;
  const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(num / den);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cPhi * cxp - sPhi * cyp + (x1 + x2) / 2;
  const cy = sPhi * cxp + cPhi * cyp + (y1 + y2) / 2;

  const vecAng = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    const a = Math.acos(clamp(dot / len, -1, 1));
    return ux * vy - uy * vx < 0 ? -a : a;
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = vecAng(1, 0, ux, uy);
  let dtheta = vecAng(ux, uy, vx, vy);
  if (!sweep && dtheta > 0) dtheta -= Math.PI * 2;
  if (sweep && dtheta < 0) dtheta += Math.PI * 2;

  const steps = Math.max(32, Math.ceil((Math.abs(dtheta) / (Math.PI * 2)) * 180));
  for (let i = 1; i <= steps; i++) {
    const th = theta1 + (dtheta * i) / steps;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    out.push([cx + cPhi * rx * ct - sPhi * ry * st, cy + sPhi * rx * ct + cPhi * ry * st]);
  }
}

export function sampleD(d: string, n: number, closed = true): Pt[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  const dense: Pt[] = [];
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const num = () => parseFloat(tokens[i++]);
  const isCmd = (tok: string | undefined) => !!tok && /^[a-zA-Z]$/.test(tok);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    }
    switch (cmd) {
      case "M": {
        cx = num();
        cy = num();
        sx = cx;
        sy = cy;
        dense.push([cx, cy]);
        cmd = "L";
        break;
      }
      case "L": {
        const x = num();
        const y = num();
        const dist = Math.hypot(x - cx, y - cy);
        const steps = Math.max(2, Math.ceil(dist / 4));
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          dense.push([lerp(cx, x, u), lerp(cy, y, u)]);
        }
        cx = x;
        cy = y;
        break;
      }
      case "Q": {
        const qx = num();
        const qy = num();
        const x = num();
        const y = num();
        const steps = 28;
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          const m = 1 - u;
          dense.push([
            m * m * cx + 2 * m * u * qx + u * u * x,
            m * m * cy + 2 * m * u * qy + u * u * y,
          ]);
        }
        cx = x;
        cy = y;
        break;
      }
      case "C": {
        const c1x = num();
        const c1y = num();
        const c2x = num();
        const c2y = num();
        const x = num();
        const y = num();
        const steps = 36;
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          const m = 1 - u;
          dense.push([
            m * m * m * cx + 3 * m * m * u * c1x + 3 * m * u * u * c2x + u * u * u * x,
            m * m * m * cy + 3 * m * m * u * c1y + 3 * m * u * u * c2y + u * u * u * y,
          ]);
        }
        cx = x;
        cy = y;
        break;
      }
      case "A": {
        const rx = num();
        const ry = num();
        const rot = num();
        const largeArc = num();
        const sweep = num();
        const x = num();
        const y = num();
        sampleSvgArc(cx, cy, rx, ry, rot, largeArc, sweep, x, y, dense);
        cx = x;
        cy = y;
        break;
      }
      case "Z":
      case "z": {
        if (Math.hypot(sx - cx, sy - cy) > 1e-4) {
          const steps = Math.max(2, Math.ceil(Math.hypot(sx - cx, sy - cy) / 4));
          for (let k = 1; k <= steps; k++) {
            const u = k / steps;
            dense.push([lerp(cx, sx, u), lerp(cy, sy, u)]);
          }
        }
        cx = sx;
        cy = sy;
        cmd = "";
        break;
      }
      default:
        i++;
        break;
    }
  }

  if (closed) {
    // Drop duplicate closing point if present before cyclic resampling
    if (dense.length > 1 && Math.hypot(dense[0][0] - dense[dense.length - 1][0], dense[0][1] - dense[dense.length - 1][1]) < 1e-3) {
      dense.pop();
    }
    return resamplePoly(dense, n);
  }
  return resampleOpen(dense, n);
}

export const circ = (cx: number, cy: number, r: number, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt;
  });

export function bestShift(A: Pt[], B: Pt[]): number {
  const n = A.length;
  let best = Infinity;
  let bs = 0;
  for (let s = 0; s < n; s++) {
    let e = 0;
    for (let i = 0; i < n; i += 2) {
      const b = B[(i + s) % n];
      const dx = A[i][0] - b[0];
      const dy = A[i][1] - b[1];
      e += dx * dx + dy * dy;
      if (e >= best) break;
    }
    if (e < best) {
      best = e;
      bs = s;
    }
  }
  return bs;
}

export const shiftP = (B: Pt[], s: number): Pt[] => B.map((_, i) => B[(i + s) % B.length]);
export const alignTo = (A: Pt[], B: Pt[]): Pt[] => shiftP(B, bestShift(A, B));
export const lerpP = (A: Pt[], B: Pt[], t: number): Pt[] =>
  A.map((a, i) => [lerp(a[0], B[i][0], t), lerp(a[1], B[i][1], t)] as Pt);
export const rep = (p: Pt, n: number): Pt[] => Array.from({ length: n }, () => [p[0], p[1]] as Pt);
export const S = (d: string): Pt[] => orient(sampleD(d, NB));

export function rpoly(pts: Pt[], r: number | number[]): string {
  const n = pts.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const rr = Array.isArray(r) ? r[i] : r;
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k1 = Math.min(rr, da / 2) / da;
    const k2 = Math.min(rr, db / 2) / db;
    d +=
      (i ? "L" : "M") +
      (p[0] + (a[0] - p[0]) * k1) +
      "," +
      (p[1] + (a[1] - p[1]) * k1) +
      "Q" +
      p[0] +
      "," +
      p[1] +
      " " +
      (p[0] + (b[0] - p[0]) * k2) +
      "," +
      (p[1] + (b[1] - p[1]) * k2);
  }
  return d + "Z";
}

export const qbez = (a: Pt, c: Pt, b: Pt, t: number): Pt => [
  lerp(lerp(a[0], c[0], t), lerp(c[0], b[0], t), t),
  lerp(lerp(a[1], c[1], t), lerp(c[1], b[1], t), t),
];

export function trim(pts: Pt[], f: number): Pt[] {
  return pts.map((_, i) => {
    const u = (i / (NM - 1)) * f * (NM - 1);
    const k = Math.min(NM - 2, Math.floor(u));
    const r = u - k;
    return [lerp(pts[k][0], pts[k + 1][0], r), lerp(pts[k][1], pts[k + 1][1], r)] as Pt;
  });
}

// Helper for tracked text (Canvas 2D wrapper ignores ctx.letterSpacing)
export function measureTracked(ctx: any, str: string, track: number): number {
  const chars = [...str];
  let w = 0;
  for (let i = 0; i < chars.length; i++) {
    w += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) w += track;
  }
  return w;
}

export function fillTextTracked(ctx: any, str: string, x: number, y: number, track: number): void {
  if (Math.abs(track) < 0.05) {
    ctx.fillText(str, x, y);
    return;
  }
  const chars = [...str];
  const total = measureTracked(ctx, str, track);
  const align = ctx.textAlign || "left";
  let cx = x;
  if (align === "center") cx -= total / 2;
  else if (align === "right" || align === "end") cx -= total;
  ctx.save();
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += ctx.measureText(chars[i]).width + track;
  }
  ctx.restore();
}
