import cues from "./cues.json";

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const DUR = 10;
export const DURATION_FRAMES = 300;
export const LW = 3;
export const CHUNK = 12;
export const MCX = 925;
export const MCY = 330;
export const MR = 135;
export const FY = 454.58;

export const GOLD: [number, number, number] = [233, 215, 165];
export const AGED: [number, number, number] = [150, 125, 80];
export const HOT: [number, number, number] = [255, 246, 220];
export const NAVY: [number, number, number] = [11, 19, 32];

export const CUES = cues;
export const CAM = cues.camera;
export const FILL = cues.fill;
export const WM = cues.wordmark;
export const PULSE = cues.pulse;
export const SEC = cues.sections;

// ============================================================ Utils
import { clamp, lerp } from "../shared/math";
export { clamp, lerp };
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number): (x: number) => number {
  const bx = (t: number) => 3 * p1x * t * (1 - t) ** 2 + 3 * p2x * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * p1y * t * (1 - t) ** 2 + 3 * p2y * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 28; i++) {
      const m = (lo + hi) / 2;
      if (bx(m) < x) lo = m;
      else hi = m;
    }
    return by((lo + hi) / 2);
  };
}

export const easeIO = cubicBezier(0.65, 0, 0.35, 1);
export const easeOut = cubicBezier(0.16, 1, 0.3, 1);
export const easeSwell = cubicBezier(0.24, 0.3, 0.2, 1);
export const easePulse = cubicBezier(0.45, 0, 0.2, 1);

export function mulberry(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rngN = mulberry(20260927);
const LAT = Array.from({ length: 4096 }, () => rngN() * 2 - 1);
export const vnoise = (x: number): number => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(LAT[i & 4095], LAT[(i + 1) & 4095], u);
};

export function monotone(
  xs: number[],
  ys: number[],
  m0scale = 1,
  mEnd: number | null = null
): (x: number) => number {
  const n = xs.length;
  const d: number[] = [];
  const m = new Array<number>(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0] * m0scale;
  m[n - 1] = mEnd == null ? d[n - 2] : mEnd;
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const h0 = xs[i] - xs[i - 1];
      const h1 = xs[i + 1] - xs[i];
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0;
    while (x > xs[k + 1]) k++;
    const h = xs[k + 1] - xs[k];
    const s = (x - xs[k]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * ys[k] +
      (s3 - 2 * s2 + s) * h * m[k] +
      (-2 * s3 + 3 * s2) * ys[k + 1] +
      (s3 - s2) * h * m[k + 1]
    );
  };
}

// ============================================================ Pure-TS SVG Path Sampler (M, L, C, A)
interface PolySegment {
  pts: [number, number][];
  cum: number[];
  total: number;
}

function sampleSvgArc(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xRotDeg: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number
): [number, number][] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6) return [[x2, y2]];
  const phi = (xRotDeg * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosP * dx2 + sinP * dy2;
  const y1p = -sinP * dx2 + cosP * dy2;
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
  const den = rx2 * y1p2 + ry2 * x1p2;
  const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(den > 1e-12 ? num / den : 0);
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2;
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2;

  const vecAng = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = clamp((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1), -1, 1);
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    return sign * Math.acos(dot);
  };
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = vecAng(1, 0, ux, uy);
  let dTheta = vecAng(ux, uy, vx, vy);
  if (sweep === 0 && dTheta > 0) dTheta -= 2 * Math.PI;
  else if (sweep === 1 && dTheta < 0) dTheta += 2 * Math.PI;

  const arcLenEst = Math.abs(dTheta) * Math.max(rx, ry);
  const steps = Math.max(16, Math.ceil(arcLenEst / 1.5));
  const out: [number, number][] = [];
  for (let i = 1; i <= steps; i++) {
    const th = theta1 + (dTheta * i) / steps;
    const lx = rx * Math.cos(th);
    const ly = ry * Math.sin(th);
    out.push([cx + cosP * lx - sinP * ly, cy + sinP * lx + cosP * ly]);
  }
  return out;
}

function flattenSvgPath(d: string): PolySegment {
  const tokens = d.match(/[MLCA]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
  const pts: [number, number][] = [];
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;

  const num = () => parseFloat(tokens[i++]);

  while (i < tokens.length) {
    if (/^[MLCA]$/i.test(tokens[i])) {
      cmd = tokens[i++];
    }
    if (cmd === "M") {
      cx = num();
      cy = num();
      pts.push([cx, cy]);
      cmd = "L";
    } else if (cmd === "L") {
      cx = num();
      cy = num();
      pts.push([cx, cy]);
    } else if (cmd === "C") {
      const x1 = num();
      const y1 = num();
      const x2 = num();
      const y2 = num();
      const x3 = num();
      const y3 = num();
      const x0 = cx;
      const y0 = cy;
      const chord =
        Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2);
      const steps = Math.max(24, Math.ceil(chord / 1.0));
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const mt = 1 - t;
        const px = mt ** 3 * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t ** 3 * x3;
        const py = mt ** 3 * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t ** 3 * y3;
        pts.push([px, py]);
      }
      cx = x3;
      cy = y3;
    } else if (cmd === "A") {
      const rx = num();
      const ry = num();
      const rot = num();
      const la = num();
      const sw = num();
      const x2 = num();
      const y2 = num();
      const arcPts = sampleSvgArc(cx, cy, rx, ry, rot, la, sw, x2, y2);
      for (const p of arcPts) pts.push(p);
      cx = x2;
      cy = y2;
    } else {
      i++;
    }
  }

  const cum = [0];
  let total = 0;
  for (let k = 1; k < pts.length; k++) {
    total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    cum.push(total);
  }
  return { pts, cum, total };
}

function samplePolyAt(seg: PolySegment, s: number): [number, number] {
  if (s <= 0 || seg.pts.length <= 1) return seg.pts[0] || [0, 0];
  if (s >= seg.total) return seg.pts[seg.pts.length - 1];
  let lo = 0;
  let hi = seg.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (seg.cum[m] <= s) lo = m;
    else hi = m;
  }
  const span = seg.cum[hi] - seg.cum[lo];
  const f = span > 1e-9 ? (s - seg.cum[lo]) / span : 0;
  return [lerp(seg.pts[lo][0], seg.pts[hi][0], f), lerp(seg.pts[lo][1], seg.pts[hi][1], f)];
}

// ============================================================ The One Continuous Line (World Coords)
const WV = { cx: 1400, cy: 600, r0: 64, r1: 22, th0: 0, th1: -2 * Math.PI };
const wvPt = (u: number): [number, number] => {
  const th = WV.th0 + u * (WV.th1 - WV.th0);
  const r = WV.r0 * (WV.r1 / WV.r0) ** u;
  return [WV.cx + r * Math.cos(th), WV.cy + r * Math.sin(th)];
};
const wvDir = (u0: number, u1: number): [number, number] => {
  const a = wvPt(u0);
  const b = wvPt(u1);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
const f3 = (v: number) => v.toFixed(3);
function curlD(): string {
  let d = "";
  for (let k = 1; k <= 220; k++) {
    const [x, y] = wvPt(k / 220);
    d += `L${f3(x)},${f3(y)} `;
  }
  return d;
}
function waveD(): string {
  const J = wvPt(0);
  const dj = wvDir(0, 0.004);
  const b0 = [1606, 721];
  const l = Math.hypot(26, 3);
  const bd = [-26 / l, -3 / l];
  return `C1628,740 1632,724 1606,721 C${f3(b0[0] + 75 * bd[0])},${f3(b0[1] + 75 * bd[1])} ${f3(
    J[0] - 55 * dj[0]
  )},${f3(J[1] - 55 * dj[1])} ${f3(J[0])},${f3(J[1])}`;
}
function liftD(): string {
  const E = wvPt(1);
  const de = wvDir(0.996, 1);
  return `C${f3(E[0] + 110 * de[0])},${f3(E[1] + 110 * de[1])} 1150,440 925,465`;
}

let L_TENDRIL = 60;
export interface PieceDef {
  n: string;
  a: number;
  d: string | (() => string);
}

export const PIECES: PieceDef[] = [
  { n: "ground0", a: 0.22, d: "M-160,740 L272,740" },
  {
    n: "seed",
    a: 0.3,
    d: "C284,740 287,726 291,719 C294,713 298,709 302,706 C306,713 313,724 312,732 C311,739 302,742 296,740 C293,734 296,722 302,706",
  },
  { n: "stem1", a: 0.4, d: "C301,700 297,696 297,690" },
  { n: "leaf1", a: 0.4, d: "C288,694 267,691 253,674 C268,667 287,672 298,683" },
  { n: "stem2", a: 0.4, d: "C301,672 305,660 304,648" },
  { n: "leaf2", a: 0.4, d: "C314,650 335,646 349,628 C334,623 315,630 305,640" },
  { n: "stem3", a: 0.4, d: "C303,628 300,616 301,606" },
  { n: "leaf3", a: 0.4, d: "C293,607 279,603 270,589 C281,585 294,591 302,599" },
  { n: "shoot", a: 0.3, d: "C305,588 310,572 322,564 C334,558 346,560 358,560" },
  { n: "tendril", a: 0.3, d: "C372,560 384,552 386,540 C388,528 378,522 372,528" },
  { n: "roof", a: 0.08, d: () => `M${(358 + L_TENDRIL).toFixed(3)},560 L660,560` },
  {
    n: "pavilion",
    a: 0.06,
    d: "L660,569 L462,569 L462,740 L529,740 L529,696 A22,22 0 0 1 573,696 L573,740 L660,740",
  },
  { n: "tower", a: 0.05, d: "L660,500 L742,470" },
  { n: "tower2", a: 0.05, d: "L742,740" },
  {
    n: "sky",
    a: 0.05,
    d: "L770,740 L770,600 L808,600 L808,562 L852,562 L852,740 L874,740 L874,668 A37,37 0 0 1 948,668 L948,740 L972,740 L972,590 L990,590 L996,528",
  },
  { n: "sky2", a: 0.05, d: "L1002,590 L1020,590 L1020,740" },
  { n: "horizon", a: 0.14, d: "L1600,740" },
  { n: "wave", a: 0.3, d: waveD },
  { n: "curl", a: 0.22, d: curlD() },
  { n: "lift", a: 0.14, d: liftD },
  { n: "ring", a: 0, d: "A135,135 0 1 1 925,195 A135,135 0 1 1 925,465" },
  { n: "foot", a: 0, d: "A135,135 0 0 1 873,454.58" },
  { n: "arch", a: 0, d: "L873,318 A52,52 0 0 1 977,318 L977,454.58" },
];

export const LOGO = new Set(["ring", "foot", "arch"]);
export const STEP = 0.5;

export const X: number[] = [];
export const Y: number[] = [];
export const S: number[] = [];
export const P: number[] = [];
export const pieceStart: Record<string, number> = {};
export const pieceEnd: Record<string, number> = {};

{
  let s0 = 0;
  let last: [number, number] | null = null;
  PIECES.forEach((pc, pi) => {
    const dd = typeof pc.d === "function" ? pc.d() : pc.d;
    const d = dd.startsWith("M") ? dd : `M${last![0]},${last![1]} ${dd}`;
    const seg = flattenSvgPath(d);
    const L = seg.total;
    const n = Math.max(2, Math.ceil(L / STEP));
    pieceStart[pc.n] = s0;
    for (let k = pi === 0 ? 0 : 1; k <= n; k++) {
      const pt = samplePolyAt(seg, (L * k) / n);
      X.push(pt[0]);
      Y.push(pt[1]);
      S.push(s0 + (L * k) / n);
      P.push(pi);
    }
    s0 += L;
    pieceEnd[pc.n] = s0;
    last = [X[X.length - 1], Y[Y.length - 1]];
    if (pc.n === "tendril") L_TENDRIL = L;
  });
}

export const N = X.length;
export const TOTAL = S[N - 1];

// Hand-drawn organic wobble
const AMP = new Float32Array(N);
for (let i = 0; i < N; i++) AMP[i] = PIECES[P[i]].a;
{
  const tmp = Float32Array.from(AMP);
  const R = 40;
  for (let i = 0; i < N; i++) {
    let acc = 0;
    let c = 0;
    for (let k = -R; k <= R; k += 4) {
      const j = clamp(i + k, 0, N - 1);
      acc += tmp[j];
      c++;
    }
    AMP[i] = acc / c;
  }
}

export const WX = new Float32Array(N);
export const WY = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const a = Math.max(0, i - 2);
  const b = Math.min(N - 1, i + 2);
  let tx = X[b] - X[a];
  let ty = Y[b] - Y[a];
  const l = Math.hypot(tx, ty) || 1;
  tx /= l;
  ty /= l;
  const w = AMP[i] * (0.75 * vnoise(S[i] / 17) + 0.45 * vnoise(S[i] / 5.5 + 300));
  WX[i] = X[i] - ty * w;
  WY[i] = Y[i] + tx * w;
}

// Corner density -> slow the pen into corners
const ANG = new Float32Array(N);
const TURN = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const a = Math.max(0, i - 1);
  const b = Math.min(N - 1, i + 1);
  ANG[i] = Math.atan2(Y[b] - Y[a], X[b] - X[a]);
}
for (let i = 1; i < N; i++) {
  let d = ANG[i] - ANG[i - 1];
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  TURN[i] = Math.abs(d);
}
export const CORN = new Float32Array(N);
{
  const sig = 7 / STEP;
  const R = Math.ceil(sig * 3);
  const ker: number[] = [];
  for (let k = -R; k <= R; k++) ker.push(Math.exp((-k * k) / (2 * sig * sig)));
  const ks = ker.reduce((a, b) => a + b, 0);
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k;
      if (j >= 0 && j < N) acc += TURN[j] * ker[k + R];
    }
    CORN[i] = acc / ks / STEP;
  }
}

const KCORN = 9;
const TAU = new Float64Array(N);
for (let i = 1; i < N; i++) {
  TAU[i] = TAU[i - 1] + (S[i] - S[i - 1]) * (1 + KCORN * Math.min(CORN[i], 0.3));
}

export function idxAtS(s: number): number {
  let lo = 0;
  let hi = N - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m] <= s) lo = m;
    else hi = m;
  }
  return lo;
}

export function tauAtS(s: number): number {
  const i = idxAtS(s);
  const j = Math.min(N - 1, i + 1);
  const f = S[j] > S[i] ? (s - S[i]) / (S[j] - S[i]) : 0;
  return lerp(TAU[i], TAU[j], f);
}

export function sAtTau(tau: number): number {
  let lo = 0;
  let hi = N - 1;
  if (tau <= 0) return 0;
  if (tau >= TAU[N - 1]) return TOTAL;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (TAU[m] <= tau) lo = m;
    else hi = m;
  }
  const f = (tau - TAU[lo]) / (TAU[hi] - TAU[lo] || 1);
  return lerp(S[lo], S[hi], f);
}

const markerTau = (m: string): number => {
  let name = m;
  let f = 0;
  if (m.endsWith(">")) {
    name = m.slice(0, -1);
    f = 1;
  } else if (m.includes("@")) {
    const parts = m.split("@");
    name = parts[0];
    f = +parts[1];
  }
  return tauAtS(lerp(pieceStart[name], pieceEnd[name], f));
};

const DK = cues.draw as [number, string][];
const tauOfT = monotone(
  DK.map((k) => k[0]),
  DK.map((k) => markerTau(k[1])),
  1.3,
  0
);
export const T_END = DK[DK.length - 1][0];
export const headS = (t: number): number => sAtTau(tauOfT(t));

export const TD = new Float32Array(N);
{
  let j = 0;
  const dt = 1 / 600;
  for (let t = 0; t <= T_END + dt; t += dt) {
    const s = headS(t);
    while (j < N && S[j] <= s) {
      TD[j] = t;
      j++;
    }
  }
  for (; j < N; j++) TD[j] = T_END;
}

// Tendril -> Straight Beam Morph
export const iT0 = idxAtS(pieceStart.tendril);
export const iT1 = idxAtS(pieceEnd.tendril);
export const MX = new Float32Array(N);
for (let i = iT0; i <= iT1; i++) MX[i] = 358 + (S[i] - pieceStart.tendril);
const MORPH = cues.morph;
export const morphAt = (t: number): number => easeIO(clamp((t - MORPH[0]) / (MORPH[1] - MORPH[0])));
export const PX = (i: number, m: number): number =>
  m > 0 && i >= iT0 && i <= iT1 ? lerp(WX[i], MX[i], m) : WX[i];
export const PY = (i: number, m: number): number =>
  m > 0 && i >= iT0 && i <= iT1 ? lerp(WY[i], 560, m) : WY[i];

export function pointAtS(s: number, t: number): [number, number] {
  const m = morphAt(t);
  const i = idxAtS(s);
  const j = Math.min(N - 1, i + 1);
  const f = S[j] > S[i] ? clamp((s - S[i]) / (S[j] - S[i])) : 0;
  return [lerp(PX(i, m), PX(j, m), f), lerp(PY(i, m), PY(j, m), f)];
}

export const tipAt = (t: number): [number, number] =>
  pointAtS(headS(clamp(t, 0, T_END)), clamp(t, 0, T_END));

// Brightness floor per point
export const FLOOR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const nm = PIECES[P[i]].n;
  if (LOGO.has(nm)) FLOOR[i] = 0.96;
  else if (nm === "lift") {
    FLOOR[i] = lerp(
      0.4,
      0.96,
      smoother(0.1, 1, (S[i] - pieceStart.lift) / (pieceEnd.lift - pieceStart.lift))
    );
  } else FLOOR[i] = 0.4;
}

// ============================================================ Camera & Clock
const ZK = cues.zoom as [number, number][];
const logZ = monotone(
  ZK.map((k) => k[0]),
  ZK.map((k) => Math.log(k[1]))
);

const CT_DT = 1 / 600;
const CT = new Float64Array(Math.ceil(DUR / CT_DT) + 2);
{
  const HA = 0.133;
  const HR = 0.5;
  const holds = cues.holds as [number, number, string][];
  const vel = (t: number) => {
    let v = 1;
    for (const [h0, h1] of holds) {
      const D = h1 - h0;
      const c = (2 * D + HA + HR) / HR;
      if (t >= h0 - HA && t < h0) v = Math.min(v, 1 - easeIO((t - h0 + HA) / HA));
      else if (t >= h0 && t < h1) v = 0;
      else if (t >= h1 && t < h1 + HR) {
        const q = (t - h1) / HR;
        v = easeIO(q) + c * Math.sin(Math.PI * q) ** 2;
      }
    }
    return v;
  };
  for (let i = 1; i < CT.length; i++) {
    CT[i] = CT[i - 1] + CT_DT * 0.5 * (vel((i - 1) * CT_DT) + vel(i * CT_DT));
  }
}

const camClock = (t: number): number => {
  const x = clamp(t / CT_DT, 0, CT.length - 2);
  const i = Math.floor(x);
  return lerp(CT[i], CT[i + 1], x - i);
};

export interface CamState {
  cx: number;
  cy: number;
  z: number;
  roll: number;
}

export function camera(t: number): CamState {
  let cx = 0;
  let cy = 0;
  let ws = 0;
  const tc = camClock(t);
  for (let k = -16; k <= 16; k++) {
    const dt = k * 0.05;
    const w = Math.exp((-dt * dt) / (2 * CAM.sigma * CAM.sigma));
    const p = tipAt(tc + CAM.lead + dt);
    cx += p[0] * w;
    cy += p[1] * w;
    ws += w;
  }
  cx /= ws;
  cy /= ws;
  const hw = 1 - smooth(0.1, 0.5, t);
  if (hw > 0) {
    const q = tipAt(t - cues.hook.lag);
    cx = lerp(cx, q[0] + cues.hook.lead_px / 5.8, hw);
    cy = lerp(cy, q[1], hw);
  }
  const e1 = easeIO(clamp((t - CAM.logo_from) / (CAM.logo_to - CAM.logo_from)));
  const e2 = easeIO(clamp((t - CAM.poster_from) / (CAM.poster_to - CAM.poster_from)));
  cx = lerp(cx, CAM.logo_center[0], e1);
  cy = lerp(cy, CAM.logo_center[1], e1);
  const hold = smooth(CAM.poster_to - 0.4, 10, t);
  cx = lerp(cx, CAM.poster_center[0] + hold * 4, e2);
  cy = lerp(cy, CAM.poster_center[1] - hold * 2, e2);
  let z = Math.exp(logZ(tc));
  const kt = t - FILL.start;
  if (kt > 0) z *= 1 + 0.03 * (1 - Math.exp(-kt / 0.012)) * Math.exp(-kt / 0.1);
  const pz = clamp(t - cues.end_push.from, 0, 1);
  if (pz > 0) {
    z *= 1 + (cues.end_push.amount * (pz < 0.25 ? (pz * pz) / 0.5 : pz - 0.125)) / 0.875;
  }
  const roll = -0.016 * Math.sin(Math.PI * smooth(SEC.horizon - 0.2, SEC.ring + 0.9, t)) ** 2;
  return { cx, cy, z, roll };
}

export function toScreen(c: CamState, x: number, y: number): [number, number] {
  const dx = (x - c.cx) * c.z;
  const dy = (y - c.cy) * c.z;
  const cs = Math.cos(c.roll);
  const sn = Math.sin(c.roll);
  return [W / 2 + dx * cs - dy * sn, H / 2 + dx * sn + dy * cs];
}

// ============================================================ Motes & Path-Derived Audio Timing
export const MOTES = Array.from({ length: 44 }, (_, i) => {
  const r = mulberry(4000 + i * 17);
  return {
    x: r() * 2300 - 230,
    y: r() * 1250 - 80,
    d: 0.3 + r() * 1.3,
    s: 0.7 + r() * 1.6,
    a: 0.05 + r() * 0.11,
    ph: r() * 6.283,
    sp: 3 + r() * 9,
  };
});

export interface PathTiming {
  pieces: Record<string, [number, number]>;
  corners: { t: number; piece: string; k: number; x: number }[];
  pulse_home: number;
}

export function computeTiming(): PathTiming {
  const pieces: Record<string, [number, number]> = {};
  for (const pc of PIECES) {
    pieces[pc.n] = [
      TD[idxAtS(pieceStart[pc.n])],
      TD[Math.min(N - 1, idxAtS(pieceEnd[pc.n]))],
    ];
  }
  const target = 1 - (pieceStart.seed + 30) / TOTAL;
  let tt = PULSE.start;
  while (tt < PULSE.end && easePulse((tt - PULSE.start) / (PULSE.end - PULSE.start)) < target) {
    tt += 1 / 600;
  }
  const corners: PathTiming["corners"] = [];
  let lastT = -1;
  for (let i = 1; i < N - 1; i++) {
    if (CORN[i] > 0.05 && CORN[i] >= CORN[i - 1] && CORN[i] >= CORN[i + 1] && TD[i] - lastT > 0.05) {
      corners.push({ t: TD[i], piece: PIECES[P[i]].n, k: CORN[i], x: X[i] });
      lastT = TD[i];
    }
  }
  return { pieces, corners, pulse_home: tt };
}
