// 05-cel-boil — 「手作」 a matchstick, a flame spirit, and a title written by sparks.
// 1:1 faithful port of demos/05-cel-boil/js/scene.js to AnonMotion Canvas2D.
import type { ImageHandle } from "@anonmotion/core";
import { simulateParticles, createDrag, createGravity, type Particle } from "@anonmotion/particles";
import CUES from "./cues.json";
import * as G from "./engine";

const {
  PAL, K, E, hs, lerp, clamp, inv, sstep, spline, resample, xf, circlePts, boil,
  outline, fillPoly, inkStroke, inkLoop, fillShape, hatch, prefix, arclen, polyPath,
  makeOffscreen,
} = G;

export const W = 1920;
export const H = 1080;
export const FPS = 24;

export interface CelImages {
  paper: ImageHandle;
  tooth: ImageHandle;
  dust: ImageHandle[];
}

interface DrawingInfo {
  fq: number;
  id: number;
  step: number;
}

interface ShotSpec {
  s: number;
  px: number;
  py: number;
  X: number;
  Y: number;
}

const REG = { dx: -5, dy: 4 }; // colour-to-line registration offset (hand colouring)

// ------------------------------------------------------------------ exposure sheet (frames)
const SCHED: [number, number, number][] = [
  [0, 8, 2], [8, 24, 1], [24, 48, 2], [48, 60, 1], [60, 108, 2], [108, 120, 3],
  [120, 132, 2], [132, 168, 1], [168, 224, 2], [224, 230, 1], [230, 240, 3],
];

export function drawing(f: number): DrawingInfo {
  let id = 0;
  for (const [a, b, s] of SCHED) {
    if (f >= b) {
      id += Math.ceil((b - a) / s);
      continue;
    }
    const k = Math.floor((f - a) / s);
    return { fq: a + k * s, id: id + k, step: s };
  }
  return { fq: 239, id, step: 3 };
}

const RIFFLE = [150, 121, 108, 61, 30, 13];
const TOTAL = drawing(239).id + 1 - RIFFLE.length; // 146 unique drawings
const bv = (D: DrawingInfo) => (D.step === 3 ? D.id % 3 : D.id % 4);

// ------------------------------------------------------------------ helpers
const dens = (poly: G.Pt[], step = 4) => resample(poly, step, true);

function affineTo(
  c: any,
  O: G.Pt,
  X: G.Pt,
  Y: G.Pt,
  w: number,
  h: number
): void {
  c.transform(
    (X[0] - O[0]) / w,
    (X[1] - O[1]) / w,
    (Y[0] - O[0]) / h,
    (Y[1] - O[1]) / h,
    O[0],
    O[1]
  );
}

function camApply(c: any, cam: { x: number; y: number }): void {
  c.translate(cam.x, cam.y);
}

const STAGE: ShotSpec = { s: 1.4, px: 930, py: 880, X: 960, Y: 1002 };
const CLOSE: ShotSpec = { s: 2.6, px: 872, py: 790, X: 960, Y: 600 };
const MED: ShotSpec = { s: 2.05, px: 845, py: 650, X: 960, Y: 560 };
const WAKE: ShotSpec = { s: 1.75, px: 1150, py: 520, X: 1270, Y: 500 };
const LOW: ShotSpec = { s: 1.5, px: 830, py: 700, X: 800, Y: 848 };
const JT = [0, 25, 50, 68, 78, 80, 76, 64, 48, 30, 14, 4];

const mixShot = (A: ShotSpec, B: ShotSpec, u: number): ShotSpec => ({
  s: lerp(A.s, B.s, u),
  px: lerp(A.px, B.px, u),
  py: lerp(A.py, B.py, u),
  X: lerp(A.X, B.X, u),
  Y: lerp(A.Y, B.Y, u),
});

function shotFor(f: number): ShotSpec {
  if (f < 12) return CLOSE;
  if (f >= 30 && f < 48) return f < 32 ? mixShot(STAGE, WAKE, 0.6) : WAKE;
  if (f >= 48 && f < 60) return { ...STAGE, Y: STAGE.Y + JT[f - 48] };
  if (f >= 60 && f < 108) return LOW;
  if (f >= 108 && f < 132) return MED;
  return STAGE;
}

function stageApply(c: any, shot: ShotSpec): void {
  c.translate(shot.X, shot.Y);
  c.scale(shot.s, shot.s);
  c.translate(-shot.px, -shot.py);
}

function edge(
  c: any,
  a: G.Pt,
  b: G.Pt,
  seed: number,
  o: { over?: number; w?: number; amp?: number } = {}
): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / L;
  const uy = (b[1] - a[1]) / L;
  const e0 = o.over ?? 7;
  const e1 = o.over ?? 7;
  const s0 = e0 * (0.4 + hs(seed, 1));
  const s1 = e1 * (0.4 + hs(seed, 2));
  const A: [number, number] = [a[0] - ux * s0, a[1] - uy * s0];
  const B: [number, number] = [b[0] + ux * s1, b[1] + uy * s1];
  const M: [number, number] = [
    lerp(A[0], B[0], 0.5) + (hs(seed, 3) - 0.5) * 2.5 * -uy * (L / 300),
    lerp(A[1], B[1], 0.5) + (hs(seed, 3) - 0.5) * 2.5 * ux * (L / 300),
  ];
  inkStroke(c, [A, M, B], {
    seed,
    w: o.w ?? 6,
    t0: 12,
    t1: 16,
    jit: 0.3,
    heavy: 0,
    amp: o.amp ?? 1.8,
    min: 0.2,
  });
}

// ------------------------------------------------------------------ shapes
function starPts(n: number, rOut: number, rIn: number, seed: number, rot = 0, jit = 0.25): G.Pt[] {
  const P: G.Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2 + (hs(seed, i, 1) - 0.5) * (Math.PI / n) * 0.6;
    const ro = rOut * (1 - jit + jit * 2 * hs(seed, i, 2));
    P.push([Math.cos(a) * ro, Math.sin(a) * ro, 1]);
    const b = a + Math.PI / n + (hs(seed, i, 3) - 0.5) * (Math.PI / n) * 0.3;
    const ri = rIn * (0.85 + 0.3 * hs(seed, i, 4));
    P.push([Math.cos(b) * ri, Math.sin(b) * ri]);
  }
  return P;
}

function twinklePts(R: number, seed: number, rot = 0): G.Pt[] {
  const P: G.Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2;
    const r = R * (i % 2 ? 0.78 : 1) * (0.92 + 0.16 * hs(seed, i));
    P.push([Math.cos(a) * r, Math.sin(a) * r, 1]);
    const b = a + Math.PI / 4;
    P.push([Math.cos(b) * R * 0.2, Math.sin(b) * R * 0.2]);
  }
  return P;
}

function drawTwinkle(
  c: any,
  x: number,
  y: number,
  R: number,
  seed: number,
  o: { rot?: number; fill?: string; w?: number } = {}
): void {
  if (R < 2) return;
  const P = xf(twinklePts(R, seed, o.rot ?? 0), { x, y });
  const d = spline(P, true, 3);
  fillShape(c, d, o.fill ?? PAL.yel, { seed, amp: 1.2, dx: REG.dx * 0.6, dy: REG.dy * 0.6 });
  inkLoop(c, d, { seed, w: o.w ?? Math.max(2.5, R * 0.09), amp: 1.2, t0: 4, t1: 8, heavy: 0.2 });
}

function drawSpark(
  c: any,
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  seed: number,
  o: { inkOnly?: boolean; fill?: string } = {}
): void {
  const sp = Math.hypot(vx, vy) || 1;
  const ux = vx / sp;
  const uy = vy / sp;
  const len = size * (1.4 + Math.min(5, sp / 450));
  const r = size * 0.55;
  const ang = Math.atan2(uy, ux);
  const P: G.Pt[] = [
    [r, 0], [r * 0.7, r * 0.72], [0, r], [-len, 0, 1], [0, -r], [r * 0.7, -r * 0.72],
  ];
  const d = spline(xf(P, { x, y, r: ang }), true, 3);
  if (o.inkOnly) {
    fillShape(c, d, PAL.ink, { seed, amp: 1 });
    return;
  }
  fillShape(c, d, o.fill ?? PAL.yel, { seed, amp: 1.2, dx: REG.dx * 0.5, dy: REG.dy * 0.5 });
  inkLoop(c, d, { seed, w: Math.max(2.2, size * 0.16), amp: 1, t0: 3, t1: 10, heavy: 0.2 });
}

// ------------------------------------------------------------------ paper + dust
function drawPaper(c: any, cam: { x: number; y: number }, imgs: CelImages): void {
  c.save();
  const s = 1.045;
  c.drawImage(imgs.paper, cam.x + (W - W * s) / 2, cam.y + (H - H * s) / 2, W * s, H * s);
  c.restore();
}

function drawDust(c: any, D: DrawingInfo, imgs: CelImages): void {
  // Paper tooth multiply is provided by <Canvas effect={{ type: "paper" }} />.
  // Scanner dust / graphite specks (transparent PNG) change with every drawing.
  const v = bv(D);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 0.28;
  const dm = imgs.dust[v % imgs.dust.length];
  c.translate(W / 2, H / 2);
  c.scale(v % 2 ? -1 : 1, v % 3 ? 1 : -1);
  c.drawImage(dm, -W / 2, -H / 2, W, H);
  c.restore();
}

// ------------------------------------------------------------------ MATCHBOX
const BOXP = { px: 930, py: 880 };

interface BoxState {
  x: number;
  y: number;
  r: number;
  sy: number;
  sx: number;
  vis: boolean;
  blown: number;
}

function boxState(t: number): BoxState {
  let sq = 0;
  for (const tl of [1.0, 2.5, 3.0, 3.5, 4.0, 5.0, 5.25]) {
    const d = t - tl;
    if (d >= 0 && d < 0.3) {
      sq += (tl === 2.5 ? 0.06 : 0.035) * Math.exp(-d * 12) * Math.cos(d * 28);
    }
  }
  const st: BoxState = { x: 0, y: 0, r: 0, sy: 1 - sq, sx: 1 + sq * 0.4, vis: true, blown: 0 };
  if (t >= 6.54) {
    const u = t - 6.54;
    st.x = -1500 * u - 1400 * u * u;
    st.y = 380 * u + 2600 * u * u;
    st.r = -4.2 * u - 3 * u * u;
    st.blown = u;
    if (u > 0.5) st.vis = false;
  }
  return st;
}

function drawBox(c: any, t: number, D: DrawingInfo, st: BoxState, shot: ShotSpec): void {
  if (!st.vis) return;
  const sd = 100 + bv(D);
  const T = (P: G.Pt[]) =>
    xf(P, { x: BOXP.px + st.x, y: BOXP.py + st.y, r: st.r, sx: st.sx, sy: st.sy });
  const low = shot === LOW;
  const x0 = -370, x1 = 370, y1 = low ? -112 : -90, y2 = 0, dx = low ? 40 : 46, dy = low ? -64 : -104;
  const a: G.Pt = [x0, y1];
  const b: G.Pt = [x1, y1];
  const cc: G.Pt = [x1 + dx, y1 + dy];
  const d: G.Pt = [x0 + dx, y1 + dy];
  const e: G.Pt = [x0, y2];
  const g: G.Pt = [x1, y2];
  const h: G.Pt = [x1 + dx, y2 + dy];
  const top = T([a, b, cc, d]);
  const front = T([a, b, g, e]);
  const right = T([b, cc, h, g]);

  if (!st.blown) {
    const S: G.Pt = [x0 + 30, y2];
    const S2: G.Pt = [x1, y2];
    const S3: G.Pt = [x1 + dx, y2 + dy];
    const S4: G.Pt = [x1 + dx + (low ? 34 : 70), y2 + dy + 40];
    const S5: G.Pt = [x1 + 60, y2 + 34];
    const S6: G.Pt = [x0 + 60, y2 + 30];
    const sh = T([S, S2, S3, S4, S5, S6]);
    hatch(c, dens(sh, 6), { seed: sd * 3, gap: 13, ang: -0.95, w: 2.6, amp: 1.2 });
  }
  const o = (k: number) => ({ seed: sd * 10 + k, amp: 1.8, dx: REG.dx, dy: REG.dy });
  fillShape(c, dens(top), PAL.red, o(1));
  fillShape(c, dens(front), PAL.yel, o(2));
  fillShape(c, dens(right), PAL.red, o(3));
  hatch(c, dens(right, 6), { seed: sd * 5, gap: 11, ang: 1.15, w: 2.2, amp: 1.0 });

  // striker band
  const band = T([[x0 + 22, y1 + 20], [x1 - 22, y1 + 20], [x1 - 22, y2 - 20], [x0 + 22, y2 - 20]]);
  fillShape(c, dens(band), PAL.ink, { seed: sd * 10 + 4, amp: 1.4 });
  c.fillStyle = PAL.cream;
  for (let i = 0; i < 90; i++) {
    const px = lerp(x0 + 30, x1 - 30, hs(i, 3));
    const py = lerp(y1 + 26, y2 - 26, hs(i, 4));
    const [q] = boil(T([[px, py]]), sd, 1.0, 40);
    c.beginPath();
    c.arc(q[0], q[1], 0.9 + 1.4 * hs(i, 5), 0, Math.PI * 2);
    c.fill();
  }
  const sp = matchStrikeProgress(t);
  if (sp > 0) {
    const L = T([
      [x0 + 40, (y1 + y2) / 2 + 2],
      [lerp(x0 + 40, x1 - 30, sp * 0.5), (y1 + y2) / 2 - 3],
      [lerp(x0 + 40, x1 - 30, sp), (y1 + y2) / 2 + 1],
    ]);
    inkStroke(c, L, { seed: sd + 7, w: 4.5, t0: 30, t1: 60, amp: 1.0, color: PAL.cream, heavy: 0 });
  }

  // label on top face (星火牌 安全火柴)
  const LP = (u: number, v: number): G.Pt => [x0 + u * (x1 - x0) + v * dx, y1 + v * dy];
  const u0 = 0.25, u1 = 0.78, v0 = 0.2, v1 = 0.82;
  const lab = T([LP(u0, v0), LP(u1, v0), LP(u1, v1), LP(u0, v1)]);
  fillShape(c, dens(lab), PAL.hi, { seed: sd * 10 + 5, amp: 1.4, dx: REG.dx * 0.6, dy: REG.dy * 0.6 });
  const [O] = T([LP(u0, v1)]);
  const [X] = T([LP(u1, v1)]);
  const [Y] = T([LP(u0, v0)]);
  c.save();
  affineTo(c, O, X, Y, 540, 120);
  const jx = (hs(bv(D), 61) - 0.5) * 1.6;
  const jy = (hs(bv(D), 62) - 0.5) * 1.6;
  c.translate(jx, jy);
  const fl = spline(xf(flameUnit(4, 0.1), { x: 62, y: 104, sx: 72, sy: 90 }), true, 3);
  fillShape(c, fl, PAL.red, { seed: 3, amp: 0.8 });
  c.fillStyle = PAL.ink;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.font = '700 62px "Microsoft YaHei"';
  c.fillText("星火牌", 118, 84);
  c.font = '700 28px "Microsoft YaHei"';
  c.fillText("安 全 火 柴", 330, 82);
  c.fillRect(118, 98, 400, 5);
  c.restore();

  inkLoop(c, dens(lab), { seed: sd * 10 + 6, w: 3.4, amp: 1.2, heavy: 0.2 });
  const E9: [G.Pt, G.Pt][] = [
    [a, b], [b, cc], [cc, d], [d, a], [a, e], [e, g], [g, b], [g, h], [h, cc],
  ];
  E9.forEach(([p, q], i) => {
    const [P2, Q2] = T([p, q]);
    edge(c, P2, Q2, sd * 20 + i, { w: 5.2 });
  });
}

// ------------------------------------------------------------------ MATCH
function matchStrikeProgress(t: number): number {
  return clamp(
    K(t, [[0.333, 0], [0.375, 0.3, "lin"], [0.417, 0.64, "lin"], [0.458, 0.9, "lin"], [0.5, 1.0, "out2"]])
  );
}

const STICK = 262;
const BUTT: [number, number] = [1150, 742];

interface MatchState {
  hx: number;
  hy: number;
  r: number;
  bend: number;
  burnt: boolean;
  vis: boolean;
  smear: number;
  sy?: number;
  toss?: boolean;
}

function matchState(t: number): MatchState {
  const s: MatchState = { hx: 0, hy: 0, r: 0, bend: 0, burnt: t >= 2.0, vis: true, smear: 0 };
  if (t < 0.333) {
    const u = t / 0.333;
    s.hx = K(t, [[0, 660], [0.25, 590, "out2"], [0.333, 586]]);
    s.hy = K(t, [[0, 800], [0.25, 752, "out2"], [0.333, 760]]);
    s.r = K(t, [[0, 2.3], [0.25, 2.62, "out2"], [0.333, 2.56]]);
    s.bend = K(t, [[0, -4], [0.25, -20], [0.333, -24]]);
    s.hx += Math.sin(u * 40) * 1.5;
  } else if (t < 0.5) {
    const p = matchStrikeProgress(t);
    s.hx = lerp(612, 1284, p);
    s.hy = 836 - 4 * Math.sin(p * Math.PI);
    s.r = lerp(2.2, 2.05, p);
    s.bend = 22;
    s.smear = t < 0.44 ? 1 : 0;
  } else if (t < 1.0) {
    const rE = -0.12;
    const endX = BUTT[0] + Math.sin(rE) * STICK;
    const endY = BUTT[1] - Math.cos(rE) * STICK;
    const fi = clamp(t * FPS - 12, 0, 12);
    const H2 = STICK / 2;
    const c0x = 1290 - Math.sin(2.05) * H2;
    const c0y = 832 + Math.cos(2.05) * H2;
    const c1x = endX - Math.sin(rE) * H2;
    const c1y = endY + Math.cos(rE) * H2;
    const CY = [0, 110, 200, 270, 315, 340, 350, 351, 359, 375, 399, 434, 481].map((d) => c0y - d);
    const CYF = CY.map((y, i) =>
      i <= 6 ? y : lerp(CY[6], c1y, [0, 0.004, 0.03, 0.11, 0.27, 0.55, 1][i - 6])
    );
    const i0 = Math.floor(fi);
    const i1 = Math.min(12, i0 + 1);
    const fr = fi - i0;
    const cy = lerp(CYF[i0], CYF[i1], fr);
    const cx = lerp(c0x, c1x, fi / 12);
    const RT = [0, 0.115, 0.23, 0.34, 0.45, 0.555, 0.655, 0.745, 0.83, 0.9, 0.955, 0.99, 1];
    s.r = lerp(2.05, rE + Math.PI * 4, lerp(RT[i0], RT[i1], fr));
    if (i0 === 11) s.sy = 1.05;
    s.hx = cx + Math.sin(s.r) * H2;
    s.hy = cy - Math.cos(s.r) * H2;
    s.bend = lerp(10, -6, fi / 12);
    s.toss = true;
  } else {
    const d = t - 1.0;
    const k = Math.round(d * 12);
    s.r = k < 3 ? [0.14, -0.07, 0.025][k] : 0;
    s.bend = k < 3 ? [7, -4, 1.5][k] : 0;
    if (k === 0) s.sy = 0.96;
    s.hx = BUTT[0] + Math.sin(s.r) * STICK;
    s.hy = BUTT[1] - Math.cos(s.r) * STICK;
  }
  if (t >= 6.54) {
    const u = t - 6.54;
    s.hx += 1700 * u + 600 * u * u;
    s.hy += -900 * u + 1800 * u * u;
    s.r += 13 * u;
    s.bend = 10;
    if (u > 0.45) s.vis = false;
  }
  return s;
}

function matchLocal(bend: number): [number, number][] {
  const cl: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    cl.push([bend * Math.sin(Math.PI * u), 18 + (STICK - 18) * u]);
  }
  return cl;
}

function drawMatchStick(c: any, s: MatchState, D: DrawingInfo, seedBase: number): void {
  if (!s.vis) return;
  const sd = seedBase + bv(D);
  const cl = matchLocal(s.bend);
  const T = (P: G.Pt[]) => xf(P, { x: s.hx, y: s.hy, r: s.r, sy: s.sy ?? 1 });
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  cl.forEach(([x, y], i) => {
    const w = 10 + (i / 8) * 1.8;
    L.push([x - w, y]);
    R.push([x + w, y]);
  });
  const poly = T([...L, ...R.reverse()]);
  const d = dens(poly, 4);
  fillShape(c, d, PAL.hi, { seed: sd * 3, amp: 1.4, dx: REG.dx * 0.7, dy: REG.dy * 0.7 });
  inkStroke(c, T(cl.slice(2, 7).map(([x, y]) => [x + 3, y])), {
    seed: sd * 3 + 1,
    w: 2.2,
    t0: 20,
    t1: 30,
    amp: 1.2,
    heavy: 0,
  });
  inkLoop(c, d, { seed: sd * 3 + 2, w: 4.4, amp: 1.5, t0: 8, t1: 16, heavy: 0.3 });
}

function stickEnds(s: MatchState): [[number, number], [number, number]] {
  return [
    [s.hx, s.hy],
    [s.hx - Math.sin(s.r) * STICK, s.hy + Math.cos(s.r) * STICK],
  ];
}

function headPts(s: MatchState, stretch = 1): G.Pt[] {
  const P: G.Pt[] = circlePts(0, -2, 30, 28, 22).map(([x, y]) => [x, y < 0 ? y * stretch : y]);
  return xf(P, { x: s.hx, y: s.hy, r: s.r });
}

function drawStrikeSmear(c: any, s: MatchState, D: DrawingInfo, t: number): void {
  const f = Math.round(t * FPS);
  const pv = matchState(t - 1 / FPS);
  const [H1, B1] = stickEnds(s);
  const [H0, B0] = stickEnds(pv);
  const sd = 330 + f;
  if (f === 9) {
    const quad: G.Pt[] = [B0, H0, H1, B1];
    fillShape(c, dens(quad, 5), PAL.hi, { seed: sd, amp: 1.5, dx: REG.dx, dy: REG.dy });
    for (let k = 0; k < 6; k++) {
      const u = 0.12 + k * 0.15 + hs(sd, k) * 0.05;
      const a: [number, number] = [lerp(H0[0], B0[0], u), lerp(H0[1], B0[1], u)];
      const b: [number, number] = [lerp(H1[0], B1[0], u), lerp(H1[1], B1[1], u)];
      inkStroke(c, [a, b], { seed: sd * 3 + k, w: 3, t0: 60, t1: 12, min: 0.05, amp: 1.2, heavy: 0 });
    }
    drawMatchStick(c, { ...s, smear: 0 }, D, 200);
    const dx = H1[0] - H0[0], dy = H1[1] - H0[1], L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const back = L * 1.1, r = 27;
    const P: G.Pt[] = [
      [r, 0], [r * 0.6, r * 0.85], [-back * 0.45, r * 0.55],
      [-back, 0, 1], [-back * 0.45, -r * 0.55], [r * 0.6, -r * 0.85],
    ];
    const d = spline(xf(P, { x: H1[0], y: H1[1], r: Math.atan2(uy, ux) }), true, 4);
    fillShape(c, d, PAL.red, { seed: sd + 1, amp: 1.5, dx: REG.dx, dy: REG.dy });
    inkLoop(c, d, { seed: sd + 2, w: 5.5, amp: 1.5 });
  } else {
    for (let k = 0; k < 3; k++) {
      const u = 0.25 + k * 0.25;
      const e: MatchState = {
        ...s,
        hx: lerp(pv.hx, s.hx, u),
        hy: lerp(pv.hy, s.hy, u),
        r: lerp(pv.r, s.r, u),
        bend: s.bend,
        smear: 0,
      };
      const [He, Be] = stickEnds(e);
      inkStroke(c, [Be, He], { seed: sd + 10 + k, w: 3.2, t0: 40, t1: 10, min: 0.1, amp: 1.2, heavy: 0 });
      const hd = headPts(e);
      fillShape(c, hd, PAL.red, { seed: sd + 20 + k, amp: 1.2, dx: REG.dx, dy: REG.dy });
      inkLoop(c, hd, { seed: sd + 30 + k, w: 3.6, amp: 1.2 });
    }
    drawMatchStick(c, { ...s, smear: 0 }, D, 200);
    const hd = headPts(s);
    fillShape(c, hd, PAL.red, { seed: sd + 40, amp: 1.4, dx: REG.dx, dy: REG.dy });
    inkLoop(c, hd, { seed: sd + 41, w: 5.5, amp: 1.4, heavy: 0.4 });
  }
  for (let k = 0; k < 4; k++) {
    const yy = s.hy - 26 + k * 17 + hs(sd, k) * 5;
    const x1 = Math.min(H0[0], H1[0]) - 30 - hs(sd, k, 2) * 50;
    inkStroke(c, [[x1 - 200 - hs(sd, k, 3) * 160, yy], [x1, yy]], {
      seed: sd + 50 + k,
      w: 4.2,
      t0: 120,
      t1: 8,
      min: 0.05,
      amp: 1.2,
      heavy: 0,
      color: PAL.hi,
    });
  }
}

function drawMatchHead(c: any, s: MatchState, D: DrawingInfo, seedBase: number, t: number): void {
  if (!s.vis) return;
  const sd = seedBase + bv(D);
  if (s.smear && t >= 0.36) {
    drawStrikeSmear(c, s, D, t);
    return;
  }
  if (t >= 0.44 && t < 0.5) {
    const sd2 = 340 + Math.round(t * FPS);
    for (let k = 0; k < 4; k++) {
      const yy = s.hy - 26 + k * 17 + hs(sd2, k) * 5;
      const x1 = s.hx - 60 - hs(sd2, k, 2) * 40;
      inkStroke(c, [[x1 - 260 - hs(sd2, k, 3) * 160, yy], [x1, yy]], {
        seed: sd2 + 50 + k,
        w: 4.2,
        t0: 120,
        t1: 8,
        min: 0.05,
        amp: 1.2,
        heavy: 0,
        color: PAL.hi,
      });
    }
    for (let k = 0; k < 5; k++) {
      const a = Math.PI + (k - 2) * 0.35;
      const dd = 40 + 25 * hs(sd2, k, 4);
      drawSpark(
        c,
        s.hx + Math.cos(a) * dd,
        s.hy + Math.sin(a) * dd - 10,
        Math.cos(a) * 700,
        Math.sin(a) * 700,
        6,
        sd2 * 3 + k
      );
    }
  }
  const d = headPts(s);
  fillShape(c, d, s.burnt ? PAL.ink : PAL.red, { seed: sd * 7, amp: 1.4, dx: REG.dx * 0.8, dy: REG.dy * 0.8 });
  inkLoop(c, d, { seed: sd * 7 + 1, w: 5.5, amp: 1.4, heavy: 0.4 });
  const hl = xf([[-11, -14], [-5, -20]], { x: s.hx, y: s.hy, r: s.r });
  inkStroke(c, hl, { seed: sd + 5, w: 5, t0: 3, t1: 5, color: PAL.hi, amp: 0.8, heavy: 0 });
  if (s.burnt) {
    const em = xf([[6, -16]], { x: s.hx, y: s.hy, r: s.r })[0];
    c.fillStyle = PAL.red;
    c.beginPath();
    c.arc(em[0], em[1], 4.5, 0, Math.PI * 2);
    c.fill();
  }
}

// ------------------------------------------------------------------ FLAME SPIRIT
function flameUnit(seed: number, wild = 0.15, lick = 1): G.Pt[] {
  const j = (k: number, a: number) => (hs(seed, k) - 0.5) * 2 * a;
  const hr_ = 0.66 + j(1, 0.06 + wild * 0.3) * lick;
  const hl_ = 0.76 + j(2, 0.06 + wild * 0.3) * lick;
  const tipx = j(3, 0.04 + wild * 0.2);
  const tipy = -1.0 + j(4, 0.03 + wild * 0.12);
  return [
    [0, 0.0],
    [0.3, -0.035],
    [0.43, -0.2],
    [0.415, -0.4],
    [0.3 + j(5, 0.03 + wild * 0.1), -hr_, 1],
    [0.17, -0.55 + j(6, 0.04)],
    [tipx, tipy, 1],
    [-0.15, -0.6 + j(7, 0.04)],
    [-0.34 + j(8, 0.03 + wild * 0.1), -hl_, 1],
    [-0.44, -0.46],
    [-0.44, -0.24],
    [-0.31, -0.04],
  ];
}

function innerUnit(seed: number, wild: number): G.Pt[] {
  const j = (k: number, a: number) => (hs(seed, k + 20) - 0.5) * 2 * a;
  return [
    [0, 0.0], [0.24, -0.04], [0.33, -0.18], [0.3, -0.36],
    [0.02 + j(1, 0.04 + wild * 0.1), -0.66 + j(2, 0.04), 1],
    [-0.3, -0.38], [-0.34, -0.18], [-0.24, -0.04],
  ];
}

interface FaceSpec {
  eyes?: string;
  mouth?: string;
  look?: number;
  lookY?: number;
  wide?: number;
  fy?: number;
  pop?: number;
  cheeks?: boolean;
}

interface ArmSpec {
  ang: number;
  bend?: number;
  len?: number;
  big?: number;
}

interface SpiritState {
  x: number;
  y: number;
  H: number;
  sx: number;
  sy: number;
  kx: number;
  curl: number;
  r: number;
  wild: number;
  face: FaceSpec | null;
  arms: { L: ArmSpec | null; R: ArmSpec | null } | null;
  spinW?: number;
  smearUp?: boolean;
  drops?: boolean;
  seed?: number;
  lick?: number;
  spinU?: number;
  spinPh?: number;
}

function spiritXf(P: G.Pt[], s: SpiritState): G.Pt[] {
  const Hh = s.H;
  const c = Math.cos(s.r || 0);
  const sn = Math.sin(s.r || 0);
  return P.map(([x, y, cr]) => {
    const up = -y;
    let X = x * Hh * s.sx;
    const Y = y * Hh * s.sy;
    X += (s.kx * up + s.curl * up * up) * Hh;
    if (s.spinW !== undefined) X *= s.spinW;
    return [s.x + X * c - Y * sn, s.y + X * sn + Y * c, cr];
  });
}

function spiritPt(s: SpiritState, x: number, y: number): G.Pt {
  return spiritXf([[x, y]], s)[0];
}

function drawSpirit(c: any, s: SpiritState | null, D: DrawingInfo, inkOnlyColor?: string): void {
  if (!s || s.H < 3) return;
  const sd = s.seed ?? 500 + D.id;
  const wild = s.wild ?? 0.12;
  const lineCol = inkOnlyColor ?? PAL.ink;

  if (s.smearUp && !inkOnlyColor) {
    for (let k = 0; k < 5; k++) {
      const x = s.x + (k - 2) * s.H * 0.11 + (hs(sd, k) - 0.5) * 10;
      const y0 = s.y + 10 + hs(sd, k, 2) * 30;
      const L = s.H * (0.45 + 0.5 * hs(sd, k, 3));
      inkStroke(c, [[x, y0 + L], [x, y0]], { seed: sd + 200 + k, w: 4.5, t0: 60, t1: 8, min: 0.05, amp: 1, heavy: 0 });
    }
  }
  const outer = spline(spiritXf(flameUnit(sd, wild, s.lick ?? 1), s), true, 4);
  const inner = spline(spiritXf(innerUnit(sd, wild).map(([x, y, k]) => [x, y * 0.98 - 0.02, k]), s), true, 4);

  if (!inkOnlyColor) {
    const dph = Math.abs(Math.round(sd)) % 3;
    if (s.drops !== false && s.H > 120 && dph !== 2) {
      const k = dph * 0.8;
      const hx = (dph ? 0.1 : -0.12) + (hs(sd, 92) - 0.5) * 0.08;
      const up = 1.08 + k * 0.28;
      const sz = 0.07 * (1 - k * 0.6);
      const P: G.Pt[] = ([[0, 0.06], [0.05, 0.0], [0, -0.13, 1], [-0.05, 0.0]] as G.Pt[]).map(
        ([x, y, cr]) => [hx + (x * sz) / 0.07, -up + (y * sz) / 0.07, cr]
      );
      const dd = spline(spiritXf(P, s), true, 3);
      fillShape(c, dd, PAL.red, { seed: sd + 3, amp: 1, dx: REG.dx * 0.5, dy: REG.dy * 0.5 });
      inkLoop(c, dd, { seed: sd + 4, w: Math.min(3.4, s.H * 0.016), amp: 1, t0: 3, t1: 6 });
    }
    fillShape(c, outer, PAL.red, { seed: sd * 2, amp: 1.8, dx: REG.dx, dy: REG.dy });
    fillShape(c, inner, PAL.yel, { seed: sd * 2 + 1, amp: 1.6, dx: REG.dx, dy: REG.dy });
    if (s.H > 60) {
      const g = spiritXf([[-0.2, -0.16], [-0.23, -0.28], [-0.19, -0.4]], s);
      inkStroke(c, g, { seed: sd + 8, w: Math.max(3, s.H * 0.035), t0: 6, t1: 12, color: PAL.hi, amp: 1, heavy: 0 });
    }
  }
  const lw = Math.max(3.0, Math.min(7, s.H * 0.024));
  inkLoop(c, outer, { seed: sd * 2 + 2, w: lw, amp: 1.8, splits: 2, heavy: 0.45, t0: 10, t1: 20, color: lineCol });
  if (s.face) drawFace(c, s, sd, lw, inkOnlyColor);
  if (s.arms) drawArms(c, s, sd, lw, inkOnlyColor);
}

function drawFace(c: any, s: SpiritState, sd: number, lw: number, inkOnlyColor?: string): void {
  const f = s.face!;
  const Hh = s.H;
  const lineCol = inkOnlyColor ?? PAL.ink;
  const lx = (f.look ?? 0) * 0.045;
  const ly = (f.lookY ?? 0) * 0.03;
  const ex = 0.1 * (f.wide ?? 1);
  const ey = -0.37 + (f.fy ?? 0);
  const eyeRX = 0.047;
  const eyeRY = 0.078 * (f.pop ?? 1);
  for (const side of [-1, 1]) {
    const cx = side * ex + lx;
    const cy = ey + ly;
    const mode = f.eyes ?? "open";
    if (mode === "open" || mode === "fierce" || (mode === "wink" && side < 0)) {
      if (mode === "fierce") {
        inkStroke(c, spiritXf([[cx + side * eyeRX * 1.5, cy - 0.12], [cx - side * eyeRX * 1.1, cy - 0.065]], s), {
          seed: sd + 46 + side, w: lw * 1.0, t0: 3, t1: 3, amp: 0.6, heavy: 0, color: lineCol,
        });
      }
      const P = circlePts(cx, cy, eyeRY, 18, eyeRX * (f.pop ?? 1));
      const d = spline(spiritXf(P, s), true, 3);
      fillShape(c, d, lineCol, { seed: sd + 30 + side, amp: 0.9 });
      if (!inkOnlyColor) {
        const g = spiritPt(s, cx - eyeRX * 0.35, cy - eyeRY * 0.45);
        c.fillStyle = PAL.hi;
        c.beginPath();
        c.arc(g[0], g[1], Math.max(1.6, Hh * 0.013), 0, Math.PI * 2);
        c.fill();
      }
    } else if (mode === "closed" || mode === "wink") {
      inkStroke(c, spiritXf([[cx - eyeRX * 1.1, cy + 0.01], [cx, cy + 0.02], [cx + eyeRX * 1.1, cy + 0.01]], s), {
        seed: sd + 40 + side, w: lw * 0.9, t0: 4, t1: 4, amp: 0.8, heavy: 0, color: lineCol,
      });
    } else if (mode === "happy") {
      inkStroke(c, spiritXf([[cx - eyeRX * 1.2, cy + 0.02], [cx, cy - 0.04], [cx + eyeRX * 1.2, cy + 0.02]], s), {
        seed: sd + 40 + side, w: lw * 0.95, t0: 4, t1: 4, amp: 0.8, heavy: 0, color: lineCol,
      });
    } else if (mode === "squeeze") {
      const k = side < 0 ? 1 : -1;
      inkStroke(c, spiritXf([[cx - eyeRX * k, cy - 0.035], [cx + eyeRX * k * 0.9, cy], [cx - eyeRX * k, cy + 0.035]], s), {
        seed: sd + 40 + side, w: lw * 0.9, t0: 4, t1: 4, amp: 0.8, heavy: 0, color: lineCol,
      });
    } else if (mode === "squint") {
      const P = circlePts(cx, cy + 0.015, eyeRY * 0.55, 14, eyeRX);
      fillShape(c, spline(spiritXf(P, s), true, 3), lineCol, { seed: sd + 30 + side, amp: 0.9 });
      inkStroke(c, spiritXf([[cx - eyeRX * 1.3, cy - 0.06 - side * 0.012], [cx + eyeRX * 1.3, cy - 0.06 + side * 0.012]], s), {
        seed: sd + 44 + side, w: lw * 0.8, t0: 3, t1: 3, amp: 0.6, heavy: 0, color: lineCol,
      });
    }
  }
  const m = f.mouth ?? "smile";
  const my = -0.245 + (f.fy ?? 0) + ly * 0.6;
  const mx = lx * 0.8;
  if (m === "smile") {
    inkStroke(c, spiritXf([[mx - 0.06, my - 0.01], [mx, my + 0.025], [mx + 0.06, my - 0.01]], s), {
      seed: sd + 50, w: lw * 0.85, t0: 3, t1: 3, amp: 0.7, heavy: 0, color: lineCol,
    });
  } else if (m === "o" || m === "grin" || m === "open") {
    const P: G.Pt[] =
      m === "o"
        ? circlePts(mx, my + 0.005, 0.03, 14, 0.024)
        : [[mx - 0.075, my - 0.02], [mx + 0.075, my - 0.02], [mx + 0.05, my + 0.04], [mx, my + 0.06], [mx - 0.05, my + 0.04]];
    const d = spline(spiritXf(P, s), true, 3);
    fillShape(c, d, lineCol, { seed: sd + 52, amp: 0.8 });
    if (m !== "o" && !inkOnlyColor) {
      const tg = spline(spiritXf(circlePts(mx + 0.01, my + 0.04, 0.02, 12, 0.03), s), true, 3);
      c.save();
      c.beginPath();
      polyPath(c, d);
      c.clip();
      fillShape(c, tg, PAL.red, { seed: sd + 53, amp: 0.6 });
      c.restore();
    }
  } else if (m === "grit") {
    inkStroke(c, spiritXf([[mx - 0.055, my], [mx + 0.055, my]], s), {
      seed: sd + 54, w: lw * 0.9, t0: 3, t1: 3, amp: 0.6, heavy: 0, color: lineCol,
    });
  } else if (m === "puff") {
    const d = spline(spiritXf(circlePts(mx, my, 0.02, 12, 0.045), s), true, 3);
    fillShape(c, d, lineCol, { seed: sd + 55, amp: 0.6 });
  }
  if (f.cheeks && !inkOnlyColor) {
    for (const side of [-1, 1]) {
      const d = spline(spiritXf(circlePts(side * 0.2 + lx, -0.27 + (f.fy ?? 0), 0.025, 12, 0.04), s), true, 3);
      fillShape(c, d, PAL.red, { seed: sd + 60 + side, amp: 0.6 });
    }
  }
}

function drawArms(c: any, s: SpiritState, sd: number, lw: number, inkOnlyColor?: string): void {
  const A = s.arms!;
  const lineCol = inkOnlyColor ?? PAL.ink;
  for (const side of [-1, 1]) {
    const a = side < 0 ? A.L : A.R;
    if (!a) continue;
    const sh: [number, number] = [side * 0.4, -0.36];
    const ang = a.ang;
    const len = a.len ?? 0.42;
    const dx = side * Math.cos(ang);
    const dy = -Math.sin(ang);
    const bx = -dy * (a.bend ?? 0.3) * side;
    const by = dx * (a.bend ?? 0.3) * side;
    const mid: [number, number] = [sh[0] + dx * len * 0.5 + bx * len * 0.35, sh[1] + dy * len * 0.5 + by * len * 0.35];
    const hand: [number, number] = [sh[0] + dx * len, sh[1] + dy * len];
    const s2: SpiritState = { ...s, sx: (s.sx + 1) / 2, sy: (s.sy + 1) / 2 };
    const P = spiritXf([sh, mid, hand], s2);
    inkStroke(c, P, { seed: sd + 70 + side, w: lw * 1.05, t0: 4, t1: 2, min: 0.6, jit: 0.2, amp: 1.2, heavy: 0, color: lineCol });
    const hp = P[2];
    const R = s.H * 0.082 * (a.big ?? 1);
    const g = circlePts(hp[0], hp[1], R, 16, R * 1.08);
    if (!inkOnlyColor) {
      fillShape(c, g, PAL.hi, { seed: sd + 80 + side, amp: 1, dx: REG.dx * 0.5, dy: REG.dy * 0.5 });
    }
    inkLoop(c, g, { seed: sd + 82 + side, w: lw * 0.9, amp: 1, t0: 4, t1: 8, color: lineCol });
    const fa = Math.atan2(P[2][1] - P[1][1], P[2][0] - P[1][0]);
    for (const k of [-1, 1]) {
      const a0 = fa + k * 0.35;
      inkStroke(
        c,
        [[hp[0] + Math.cos(a0) * R * 0.2, hp[1] + Math.sin(a0) * R * 0.2], [hp[0] + Math.cos(a0) * R * 0.8, hp[1] + Math.sin(a0) * R * 0.8]],
        { seed: sd + 90 + k + side * 3, w: lw * 0.55, t0: 2, t1: 3, amp: 0.5, heavy: 0, color: lineCol }
      );
    }
  }
}

// ------------------------------------------------------------------ choreography of the spirit
const GROUND = 745;
const HOPS = [
  { t0: 2.833, t1: 3.0, h: 120, spin: false },
  { t0: 3.333, t1: 3.5, h: 115, spin: false },
  { t0: 3.75, t1: 4.0, h: 175, spin: true },
];

function hopEnv(t: number, hops: typeof HOPS) {
  let y = 0, sq = 1, spin = 0;
  for (const h of hops) {
    const { t0, t1, h: hh } = h;
    if (t > t0 && t < t1) {
      const p = inv(t0, t1, t);
      y -= hh * 4 * p * (1 - p);
      if (h.spin) spin = p;
    }
    if (t > t0 - 0.13 && t < t1 + 0.2) {
      sq *=
        1 +
        K(t, [
          [t0 - 0.125, 0], [t0 - 0.02, -0.2, "out2"], [t0 + 0.04, 0.22, "out2"],
          [lerp(t0, t1, 0.5), 0.0], [t1 - 0.04, 0.14], [t1, -0.3, "in2"],
          [t1 + 0.085, 0.1, "out2"], [t1 + 0.18, 0],
        ]);
    }
  }
  return { y, sq, spin };
}

function spiritState(t: number, D: DrawingInfo, m: MatchState | null): SpiritState | null {
  if (t < 0.5 || t >= 6.5) return null;
  const s: SpiritState = { x: 0, y: 0, H: 100, sx: 1, sy: 1, kx: 0, curl: 0, r: 0, wild: 0.12, face: null, arms: null };
  if (t < 2.0) {
    const mm = m ?? matchState(t);
    const pm = matchState(Math.max(0, t - 1 / FPS));
    s.x = mm.hx;
    s.y = mm.hy + 18;
    s.H = K(t, [[0.5, 40], [0.542, 180, "out3"], [0.625, 225, "out2"], [0.792, 168], [1.0, 172], [1.25, 188, "out2"], [1.75, 190]]);
    s.wild = K(t, [[0.5, 1.2], [0.8, 0.5], [1.1, 0.15]]);
    const vx = (mm.hx - pm.hx) * FPS;
    const vy = (mm.hy - pm.hy) * FPS;
    s.kx = clamp(-vx * 0.00035, -0.7, 0.7);
    const sp = Math.hypot(vx, vy);
    s.sy = 1 + Math.min(0.45, sp * 0.00012);
    s.sx = 1 / Math.sqrt(s.sy);
    if (t >= 1.25) {
      const pop = K(t, [[1.25, 1.35], [1.333, 1.0, "out2"]]);
      const blink = t >= CUES.blink - 0.01 && t < CUES.blink + 0.07;
      const look = K(t, [[1.458, 0], [1.5, -1, "out3"], [1.625, -1], [1.667, 1, "out3"], [1.75, 1], [1.833, 0, "out2"]]);
      s.face = { eyes: blink ? "closed" : "open", look, pop, mouth: t < 1.5 ? "o" : "smile", fy: -0.1 };
      s.kx += look * 0.06;
      if (t >= 1.75) {
        const q = K(t, [[1.75, 1], [1.917, 0.64, "out2"], [2.0, 0.6]]);
        s.sy *= q;
        s.sx *= 1 / Math.pow(q, 0.8);
        s.face.eyes = "fierce";
        s.face.mouth = "grit";
        s.x += (hs(D.id, 3) - 0.5) * 4;
      }
    }
    return s;
  }
  if (t < 2.5) {
    const fi = clamp(Math.round(t * FPS) - 48, 0, 11);
    s.x = lerp(1150, 840, fi / 12);
    s.y = [478, 403, 348, 316, 301, 300, 314, 351, 412, 493, 590, 697][fi];
    s.H = K(t, [[2.0, 190], [2.4, 228, "out2"]]);
    s.sy = [2.6, 1.3, 1.18, 1.06, 1.0, 0.95, 1.0, 1.06, 1.12, 1.18, 1.24, 1.26][fi];
    if (fi === 0) s.smearUp = true;
    s.sx = 1 / Math.pow(s.sy, 0.8);
    s.kx = K(t, [[2.0, 0.25], [2.25, 0.05], [2.458, -0.15]]);
    s.r = K(t, [[2.0, -0.25], [2.25, 0.1], [2.458, 0.05]]);
    s.wild = 0.35;
    s.face = { eyes: t < 2.2 ? "squeeze" : "open", mouth: t < 2.2 ? "grin" : "o", pop: 1.1 };
    return s;
  }

  s.H = 250;
  s.y = GROUND;
  const xk: G.KeyEntry[] = [
    [2.5, 840], [2.833, 840], [3.0, 690, "io2"], [3.333, 690], [3.5, 965, "io2"],
    [3.75, 965], [4.0, 810, "io2"], [5.5, 820], [6.0, 860, "io2"],
  ];
  s.x = K(t, xk);
  const vx = (K(t + 0.02, xk) - K(t - 0.02, xk)) / 0.04;
  const he = hopEnv(t, HOPS);
  s.y += he.y;
  let sq = he.sq * (1 + K(t, [[2.5, -0.44], [2.583, 0.14, "out2"], [2.667, -0.05], [2.75, 0]]));
  if (t >= 4.0 && t < 4.5) sq *= 1 + 0.06 * Math.cos((t - 4.0) * Math.PI * 8);
  sq = Math.max(0.62, sq);
  s.sy = sq;
  s.sx = 1 / Math.pow(sq, 0.75);
  s.kx = clamp(-vx * 0.0006, -0.35, 0.35);
  s.curl = clamp(-vx * 0.0004, -0.3, 0.3);
  s.wild = 0.14;

  const armOn = t >= 2.583;
  const beatPh = (t - 2.5) * 2;
  const swing = Math.sin(beatPh * Math.PI);
  let AL: ArmSpec | null = { ang: 0.2 + 0.9 * swing, bend: 0.5 };
  let AR: ArmSpec | null = { ang: 0.2 - 0.9 * swing, bend: 0.5 };
  let face: FaceSpec | null = { eyes: "open", mouth: "smile" };
  if (t < 2.75) {
    face = { eyes: t < 2.583 ? "squeeze" : "open", mouth: t < 2.583 ? "grin" : "open", pop: t < 2.667 ? 1.2 : 1 };
  }
  if (t >= 2.5 && t < 2.83) {
    AL = { ang: K(t, [[2.583, 1.3], [2.75, 0.5]]), bend: 0.3 };
    AR = { ang: K(t, [[2.583, 1.3], [2.75, 0.5]]), bend: 0.3 };
  }
  face.look = clamp(vx * 0.004, -1, 1);
  if (he.spin > 0 && he.spin < 1) {
    s.spinW = Math.cos(he.spin * Math.PI * 2);
    if (Math.abs(s.spinW) < 0.35) s.spinW = Math.sign(s.spinW || 1) * 0.35;
    face = s.spinW > 0 ? { eyes: "happy", mouth: "open" } : null;
    AL = { ang: 1.4, bend: 0.2 };
    AR = { ang: 1.4, bend: 0.2 };
  }
  if (t >= 4.0 && t < 4.5) {
    const k = Math.round((t - 4.0) * 12) % 2 ? 1 : -1;
    s.kx += k * 0.14;
    s.curl += k * 0.08;
    AL = { ang: 1.0 + k * 0.35, bend: -0.4 * k };
    AR = { ang: 1.0 - k * 0.35, bend: 0.4 * k };
    face = { eyes: "happy", mouth: "open", look: k * 0.5 };
  }
  if (t >= 4.5 && t < 5.0) {
    const q = K(t, [[4.5, 1.18], [4.625, 1.08, "out2"]]);
    s.sy = q;
    s.sx = 1 / Math.pow(q, 0.8);
    s.kx = 0;
    s.curl = 0;
    AL = { ang: 0.85, bend: -0.15, len: 0.48, big: 1.15 };
    AR = { ang: 0.85, bend: -0.15, len: 0.48, big: 1.15 };
    face = { eyes: "happy", mouth: "grin", cheeks: true };
  }
  if (t >= 5.0 && t < 5.5) {
    const q = 1 + K(t, [[5.0, -0.2], [5.083, 0.05, "out2"], [5.25, -0.24, "in2"], [5.333, 0.08, "out2"], [5.5, 0]]);
    s.sy = q;
    s.sx = 1 / Math.pow(q, 0.8);
    AL = { ang: K(t, [[5.0, 0.4], [5.4, -0.9]]), bend: 0.8 };
    AR = { ang: K(t, [[5.0, 0.4], [5.4, -0.9]]), bend: 0.8 };
    face = { eyes: "fierce", mouth: "smile" };
  }
  if (t >= 5.5 && t < 6.25) {
    const u = inv(5.5, 6.25, t);
    const ph = 1.3 * u + 3.2 * u * u;
    s.spinW = Math.cos(ph * Math.PI * 2);
    const back = s.spinW < 0;
    if (Math.abs(s.spinW) < 0.22) s.spinW = (s.spinW < 0 ? -1 : 1) * 0.22;
    s.y -= 70 * E.out2(u);
    s.H = lerp(250, 330, E.io2(u));
    s.wild = lerp(0.2, 0.7, u);
    s.kx = 0.12 * Math.sin(ph * Math.PI * 2);
    s.curl = 0.25 * Math.sin(ph * Math.PI * 2 + 1);
    s.sy = 1 + 0.08 * Math.sin(ph * 12);
    s.sx = 1;
    face = back ? null : { eyes: "fierce", mouth: "grit" };
    AL = null;
    AR = null;
    s.spinU = u;
    s.spinPh = ph;
  }
  if (t >= 6.25) {
    const u = inv(6.25, 6.5, t);
    s.y -= 70;
    s.H = 330 * (1 + 0.1 * u);
    const q = lerp(0.78, 0.6, E.out2(u));
    s.sy = q;
    s.sx = 1 / Math.pow(q, 0.7);
    s.x += (hs(D.id, 5) - 0.5) * 10 * (0.5 + u);
    s.y += (hs(D.id, 6) - 0.5) * 6;
    s.wild = 0.9;
    face = { eyes: "squeeze", mouth: "puff", cheeks: true };
    AL = null;
    AR = null;
  }
  s.face = face;
  s.arms = armOn && (AL || AR) ? { L: AL, R: AR } : null;
  return s;
}

// ------------------------------------------------------------------ union-of-circles cloud & smoke (no destination-out needed)
interface CircleItem {
  x: number;
  y: number;
  r: number;
  rx?: number;
}

function cloud(
  c: any,
  cs: CircleItem[],
  o: { seed?: number; fill?: string; w?: number; amp?: number }
): void {
  const { seed = 1, fill = PAL.hi, w = 6, amp = 1.8 } = o;
  // Pass 1: off-register color spill underneath
  for (let k = 0; k < cs.length; k++) {
    const q = cs[k];
    if (q.r < 1) continue;
    const n = Math.max(12, Math.round(Math.max(q.r, q.rx ?? q.r) / 3));
    fillShape(c, circlePts(q.x, q.y, q.r, n, q.rx ?? null), fill, {
      seed: seed + k * 7 + 3, amp, dx: REG.dx, dy: REG.dy,
    });
  }
  // Pass 2: union outer ink silhouette (variable shadow-side weight)
  c.fillStyle = PAL.ink;
  for (let k = 0; k < cs.length; k++) {
    const q = cs[k];
    if (q.r < 1) continue;
    const qrx = q.rx ?? q.r;
    const n = Math.max(12, Math.round(Math.max(q.r, qrx) / 3));
    const P: [number, number][] = circlePts(0, 0, 1, n).map(([ca, sa]) => {
      const a = Math.atan2(sa, ca);
      const ww = w * (0.75 + 0.55 * Math.max(0, Math.cos(a - 0.9)) + 0.25 * G.N3(ca * 2, sa * 2, seed + k));
      return [q.x + ca * (qrx + ww * 0.5), q.y + sa * (q.r + ww * 0.5)];
    });
    c.beginPath();
    polyPath(c, boil(P, seed + k * 7, amp, 60));
    c.fill();
  }
  // Pass 3: inner fill punch-out removes all internal ink seams cleanly!
  c.fillStyle = fill;
  for (let k = 0; k < cs.length; k++) {
    const q = cs[k];
    const ir = q.r - w * 0.5;
    const irx = (q.rx ?? q.r) - w * 0.5;
    if (ir < 1 || irx < 1) continue;
    const n = Math.max(12, Math.round(Math.max(ir, irx) / 3));
    c.beginPath();
    polyPath(c, boil(circlePts(q.x, q.y, ir, n, irx), seed + k * 7, amp, 60));
    c.fill();
  }
}

function drawPuff(
  c: any,
  x: number,
  y: number,
  r: number,
  seed: number,
  o: { n?: number; wide?: number; flat?: number; fill?: string; w?: number } = {}
): void {
  const n = o.n ?? 4;
  const cs: CircleItem[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hs(seed, i) * 1.2;
    const d = i === 0 ? 0 : r * 0.55;
    cs.push({
      x: x + Math.cos(a) * d * (o.wide ?? 1),
      y: y + Math.sin(a) * d * 0.7 * (o.flat ?? 1),
      r: r * (i === 0 ? 0.8 : 0.5 + 0.25 * hs(seed, i, 2)),
    });
  }
  cloud(c, cs, { seed, fill: o.fill ?? PAL.hi, w: o.w ?? Math.max(3, r * 0.08) });
}

interface SmokePuff {
  x: number;
  y: number;
  r: number;
  cs?: CircleItem[];
  holes?: { x: number; y: number; r: number }[];
}

function smokeGroup(
  c: any,
  puffs: SmokePuff[],
  o: { seed?: number; w?: number; fill?: string },
  cam: { x: number; y: number },
  imgs: CelImages
): void {
  const { seed = 1, w = 6, fill = PAL.hi } = o;
  // Pass 1: off-register fill
  puffs.forEach((p, k) => {
    if (p.r < 2) return;
    const cs = p.cs || [{ x: p.x, y: p.y, r: p.r }];
    cs.forEach((q, j) => {
      if (q.r < 1.5) return;
      const n = Math.max(12, Math.round(q.r / 3));
      fillShape(c, circlePts(q.x, q.y, q.r, n), fill, {
        seed: seed + k * 31 + j * 5, amp: 1.6, dx: REG.dx, dy: REG.dy,
      });
    });
  });
  // Pass 2: union outer ink
  c.fillStyle = PAL.ink;
  puffs.forEach((p, k) => {
    if (p.r < 2) return;
    const cs = p.cs || [{ x: p.x, y: p.y, r: p.r }];
    cs.forEach((q, j) => {
      if (q.r < 1.5) return;
      const n = Math.max(12, Math.round(q.r / 3));
      const P: [number, number][] = circlePts(q.x, q.y, q.r, n).map(([x, y]) => {
        const a = Math.atan2(y - q.y, x - q.x);
        const ww = w * (0.7 + 0.6 * Math.max(0, Math.cos(a - 0.9)));
        return [q.x + Math.cos(a) * (q.r + ww * 0.5), q.y + Math.sin(a) * (q.r + ww * 0.5)];
      });
      c.beginPath();
      polyPath(c, boil(P, seed + k * 31 + j * 5, 1.6, 60));
      c.fill();
    });
  });
  // Pass 3: union inner fill punch-out
  c.fillStyle = fill;
  puffs.forEach((p, k) => {
    if (p.r < 2) return;
    const cs = p.cs || [{ x: p.x, y: p.y, r: p.r }];
    cs.forEach((q, j) => {
      const ir = q.r - w * 0.5;
      if (ir < 1.5) return;
      const n = Math.max(12, Math.round(ir / 3));
      c.beginPath();
      polyPath(c, boil(circlePts(q.x, q.y, ir, n), seed + k * 31 + j * 5 + 1, 1.6, 60));
      c.fill();
    });
  });
  // Pass 4: inner hand-drawn shading arc
  puffs.forEach((p, k) => {
    if (p.r < 20) return;
    const q = (p.cs || [p])[0];
    const P: [number, number][] = [];
    const a0 = 0.15 + hs(seed, k, 5) * 0.3;
    const a1 = a0 + 1.1 + hs(seed, k, 6) * 0.5;
    for (let i = 0; i <= 10; i++) {
      const a = lerp(a0, a1, i / 10);
      P.push([q.x + Math.cos(a) * q.r * 0.66, q.y + Math.sin(a) * q.r * 0.62]);
    }
    inkStroke(c, P, { seed: seed + 40 + k, w: w * 0.75, t0: 14, t1: 20, min: 0.1, amp: 1.2, heavy: 0 });
  });
  // Pass 5: dissipation holes (ink rim + paper background clipped inside hole)
  puffs.forEach((p, k) => {
    (p.holes || []).forEach((hq, j) => {
      if (hq.r < 1) return;
      const n = Math.max(10, Math.round(hq.r / 3));
      c.fillStyle = PAL.ink;
      c.beginPath();
      polyPath(c, boil(circlePts(hq.x, hq.y, hq.r + w * 0.7, n), seed + 900 + k * 17 + j, 1.4, 60));
      c.fill();
      c.fillStyle = PAL.cream;
      c.beginPath();
      polyPath(c, boil(circlePts(hq.x, hq.y, hq.r, n), seed + 950 + k * 17 + j, 1.4, 60));
      c.fill();
    });
  });
}

// ------------------------------------------------------------------ smoke wisp from burnt match
function drawWisp(c: any, x: number, y: number, D: DrawingInfo, amt = 1, big = 0): void {
  if (amt <= 0) return;
  const ph = (D.fq / FPS) * 5;
  const Hh = 170 * (1 + 0.22 * big);
  const dr = 250 * big;
  const strand = (sd: number, off: number, w: number, k: number) => {
    const P: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const v = u * (off ? 0.72 : 1);
      P.push([
        x + off * v + Math.sin(v * 5 + ph + k) * (6 + (26 + 24 * big) * v) * amt + dr * v * v * amt,
        y - v * Hh * amt - off * 0.3 * v,
      ]);
    }
    inkStroke(c, P, { seed: sd + D.id, w, t0: 20, t1: 40, amp: 1.2, heavy: 0 });
    return P;
  };
  const P = strand(700, 0, 5, 0);
  if (big > 0) strand(710, 34 * big, 3.6, 1.7);
  const tp = P[P.length - 1];
  const r = (16 + 24 * big) * amt;
  const cp: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const a = -Math.PI / 2 + i * 0.55 + ph;
    const rr = r * (1 - i / 16);
    cp.push([tp[0] + Math.cos(a) * rr, tp[1] - r + Math.sin(a) * rr]);
  }
  inkStroke(c, cp, { seed: 720 + D.id, w: 4 + big, t0: 6, t1: 20, amp: 1, heavy: 0 });
}

// ------------------------------------------------------------------ TITLE 手作
interface StrokeDef {
  k: string;
  P: G.Pt[];
  ci: number;
  si: number;
}

const CHAR_SHOU = [
  { k: "p", P: [[0.76, 0.055], [0.56, 0.13], [0.27, 0.185]] as G.Pt[] },
  { k: "h", P: [[0.17, 0.385], [0.5, 0.36], [0.83, 0.335]] as G.Pt[] },
  { k: "h", P: [[0.05, 0.61], [0.5, 0.58], [0.95, 0.545]] as G.Pt[] },
  { k: "g", P: [[0.52, 0.15], [0.527, 0.55], [0.515, 0.875, 1], [0.32, 0.765]] as G.Pt[] },
];
const CHAR_ZUO = [
  { k: "p", P: [[0.34, 0.04], [0.25, 0.26], [0.05, 0.48]] as G.Pt[] },
  { k: "v", P: [[0.215, 0.31], [0.22, 0.62], [0.215, 0.95]] as G.Pt[] },
  { k: "p", P: [[0.6, 0.05], [0.53, 0.2], [0.41, 0.35]] as G.Pt[] },
  { k: "h", P: [[0.5, 0.235], [0.72, 0.225], [0.94, 0.215]] as G.Pt[] },
  { k: "v", P: [[0.575, 0.25], [0.58, 0.6], [0.575, 0.95]] as G.Pt[] },
  { k: "h", P: [[0.585, 0.47], [0.74, 0.465], [0.88, 0.46]] as G.Pt[] },
  { k: "h", P: [[0.585, 0.7], [0.75, 0.695], [0.9, 0.69]] as G.Pt[] },
];

const TITLE = { cx: 960, cy: 440, S: 352, gap: 18 };
const STROKES: StrokeDef[] = (() => {
  const L: StrokeDef[] = [];
  [CHAR_SHOU, CHAR_ZUO].forEach((ch, ci) => ch.forEach((st, si) => L.push({ ...st, ci, si })));
  return L;
})();

function charXf(i: number) {
  const S = TITLE.S;
  return i === 0
    ? { x: TITLE.cx - S / 2 - TITLE.gap / 2 - 8, y: TITLE.cy - 6, r: -0.045, S }
    : { x: TITLE.cx + S / 2 + TITLE.gap / 2 + 8, y: TITLE.cy + 8, r: 0.035, S };
}

function strokeWorld(st: StrokeDef): G.Pt[] {
  const X = charXf(st.ci);
  return xf(
    st.P.map(([x, y, cr]) => [(x - 0.5) * X.S, (y - 0.5) * X.S, cr]),
    { x: X.x, y: X.y, r: X.r }
  );
}

function strokeWidth(k: string, u: number, W0: number): number {
  if (k === "p") return W0 * (1.12 - 0.62 * Math.pow(u, 1.4));
  if (k === "g") return W0 * (u < 0.8 ? 1.0 + 0.08 * Math.sin(u * Math.PI) : lerp(1.0, 0.5, (u - 0.8) / 0.2));
  return W0 * (0.94 + 0.16 * Math.pow(Math.abs(u - 0.5) * 2, 2));
}

function titleDense(st: StrokeDef, seed: number, amp: number): [number, number][] {
  const pts = resample(spline(strokeWorld(st), false, 5), 3.5);
  return boil(pts, seed, amp, 80);
}

function drawTitle(
  c: any,
  prog: number[],
  D: DrawingInfo,
  o: { shadow: number; shine: number }
): void {
  const W0 = TITLE.S * 0.165;
  const ink = 6.8;
  const sv = bv(D);

  const polys = (grow: (s: number, i: number) => number, seedOff: number, amp: number) =>
    STROKES.map((st, i) => {
      const p = prog[i];
      if (p <= 0) return null;
      const full = titleDense(st, 3000 + i * 11 + seedOff + sv * 101, amp);
      const part = prefix(full, E.out2(p) * 0.999 + 0.001 * p);
      if (part.length < 2) return null;
      const L = arclen(full);
      const tot = L[L.length - 1];
      return outline(part, (_u, s) => strokeWidth(st.k, s / tot, W0) + grow(s, i), true);
    }).filter((x): x is [number, number][] => Boolean(x));

  // 1. Block drop shadow
  if (o.shadow > 0) {
    const sx = 9 * o.shadow;
    const sy = 12 * o.shadow;
    c.save();
    c.translate(sx, sy);
    for (const p of polys(() => ink * 2, 0, 1.6)) fillPoly(c, p, PAL.ink);
    c.restore();
  }
  // 2. Off-register yellow fill spill underneath
  c.save();
  c.translate(REG.dx * 0.9, REG.dy * 0.9);
  for (const p of polys(() => 1.5, 55, 1.8)) fillPoly(c, p, PAL.yel);
  c.restore();
  // 3. Union outer ink silhouette
  for (const p of polys((s, i) => ink * 2 * (0.8 + 0.35 * G.N3(s / 50, i, sv * 3.3)), 0, 1.6)) {
    fillPoly(c, p, PAL.ink);
  }
  // 4. Inner yellow punch-out (removes internal stroke overlap lines cleanly!)
  for (const p of polys(() => 0, 0, 1.6)) {
    fillPoly(c, p, PAL.yel);
  }
  // 5. Paper-white upper-left highlights
  if (o.shine > 0) {
    STROKES.forEach((st, i) => {
      if (prog[i] < 0.6) return;
      const full = titleDense(st, 5000 + i * 7 + sv * 13, 1.2);
      const n = full.length;
      const a = Math.floor(n * 0.14);
      const b = Math.floor(n * (st.k === "p" ? 0.4 : 0.36));
      const seg: [number, number][] = full.slice(a, b).map((q, j, arr) => {
        const q0 = arr[Math.max(0, j - 1)];
        const q1 = arr[Math.min(arr.length - 1, j + 1)];
        let tx = q1[0] - q0[0], ty = q1[1] - q0[1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl;
        ty /= tl;
        let nx = -ty, ny = tx;
        if (nx + ny > 0) { nx = -nx; ny = -ny; }
        return [q[0] + nx * W0 * 0.24, q[1] + ny * W0 * 0.24];
      });
      if (seg.length > 2) {
        inkStroke(c, seg, {
          seed: 5100 + i + sv,
          w: W0 * 0.16 * o.shine,
          t0: 10,
          t1: 18,
          color: PAL.hi,
          amp: 0.6,
          heavy: 0,
          dense: true,
        });
      }
    });
  }
}

// ------------------------------------------------------------------ hand-lettered HAND MADE
const LET: Record<string, { w: number; s: G.Pt[][] }> = {
  H: { w: 0.62, s: [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.5], [0.62, 0.48]]] },
  A: { w: 0.7, s: [[[0, 1], [0.35, 0, 1], [0.7, 1]], [[0.15, 0.64], [0.55, 0.62]]] },
  N: { w: 0.62, s: [[[0, 1], [0, 0, 1], [0.62, 1, 1], [0.62, 0]]] },
  D: { w: 0.62, s: [[[0, 0], [0, 1]], [[0, 0, 1], [0.34, 0.02], [0.6, 0.28], [0.62, 0.52], [0.56, 0.8], [0.32, 0.99], [0, 1, 1]]] },
  M: { w: 0.8, s: [[[0, 1], [0.03, 0, 1], [0.4, 0.68, 1], [0.77, 0, 1], [0.8, 1]]] },
  E: { w: 0.54, s: [[[0.54, 0], [0, 0, 1], [0, 1, 1], [0.56, 1]], [[0, 0.5], [0.44, 0.49]]] },
};

function drawWord(
  c: any,
  word: string,
  x0: number,
  y0: number,
  h: number,
  D: DrawingInfo,
  o: {
    track?: number;
    center?: boolean;
    pop?: (i: number) => number;
    wk?: number;
    outline?: number;
    shadow?: number;
    color?: string;
  } = {}
): void {
  const tr = o.track ?? 0.36;
  let x = x0;
  const out: { ch: string; x: number; L: { w: number; s: G.Pt[][] }; i: number }[] = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch === " ") {
      x += h * 0.55;
      continue;
    }
    const L = LET[ch];
    if (!L) continue;
    out.push({ ch, x, L, i });
    x += (L.w + tr) * h;
  }
  const total = x - x0 - tr * h;
  const shift = o.center ? -total / 2 : 0;
  const SL: { P: G.Pt[]; st: G.InkOpts }[] = [];
  for (const g of out) {
    const pop = o.pop ? o.pop(g.i) : 1;
    if (pop <= 0) continue;
    const bounce = Math.sin(g.i * 2.1) * h * 0.06;
    const rot = (hs(g.i, 77) - 0.5) * 0.12;
    g.L.s.forEach((S, k) => {
      const P = xf(
        S.map(([u, v, cr]) => [(u - g.L.w / 2) * h, (v - 0.5) * h, cr]),
        { x: g.x + shift + (g.L.w * h) / 2, y: y0 + bounce, r: rot, sx: pop, sy: pop }
      );
      SL.push({
        P,
        st: {
          seed: 8000 + g.i * 13 + k + bv(D) * 101,
          w: h * (o.wk ?? 0.15),
          t0: 6,
          t1: 6,
          min: 0.75,
          jit: 0.15,
          heavy: 0,
          amp: 1.3,
          step: 3,
        },
      });
    });
  }
  if (o.outline) {
    const ow = o.outline * 2;
    const sh = o.shadow ?? 0;
    if (sh) {
      SL.forEach(({ P, st }) =>
        inkStroke(c, P.map(([px, py, cr]) => [px + sh, py + sh, cr]), { ...st, w: (st.w ?? 10) + ow, color: PAL.ink })
      );
    }
    SL.forEach(({ P, st }) => inkStroke(c, P, { ...st, w: (st.w ?? 10) + ow, color: PAL.ink }));
  }
  SL.forEach(({ P, st }) => inkStroke(c, P, { ...st, color: o.color ?? PAL.ink }));
}

// ------------------------------------------------------------------ tagline (一帧一帧 ✦ 亲手点亮)
function drawTagline(c: any, D: DrawingInfo, reveal: number, x: number, y: number): void {
  if (reveal <= 0) return;
  const sv = bv(D);
  const segA = "一帧一帧";
  const segB = "亲手点亮";
  const charStep = 73;
  const wA = segA.length * charStep - 13;
  const wB = segB.length * charStep - 13;
  const gap = 92;
  const total = wA + gap + wB;
  const x0 = x - total / 2;

  c.save();
  c.beginPath();
  c.rect(x0 - 20, y - 90, (total + 40) * reveal, 160);
  c.clip();
  c.fillStyle = PAL.ink;
  c.font = '700 58px "Microsoft YaHei"';
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  const drawRun = (str: string, ox: number, seedBase: number) => {
    for (let i = 0; i < str.length; i++) {
      const jx = (hs(seedBase + i, sv, 1) - 0.5) * 2.2;
      const jy = (hs(seedBase + i, sv, 2) - 0.5) * 2.2;
      c.fillText(str[i], ox + i * charStep + jx, y + jy);
    }
  };
  drawRun(segA, x0, 6000);
  drawRun(segB, x0 + wA + gap, 6020);
  c.restore();

  const tx = x0 + wA + gap / 2;
  if (reveal > (tx - x0 + 10) / (total + 40)) {
    drawTwinkle(c, tx, y - 21, 20 + 3 * (sv % 2), 6100 + sv, { w: 3 });
  }
}

// ------------------------------------------------------------------ BURST / BADGE choreography
const C0: [number, number] = [862, 614];
const BADGE = { x: 960, y: 464, rx: 520, ry: 262 };
const BADGE_PERIM: [number, number][] = (() => {
  const N = 22;
  const dense = circlePts(0, 0, BADGE.ry, 600, BADGE.rx);
  const L = arclen(dense, true);
  const per = L[L.length - 1];
  return resample(dense, per / N, true).slice(0, N);
})();

function morphP(t: number): number {
  return t < 6.99 ? 0 : t < 7.07 ? 0.32 : t < 7.15 ? 0.6 : t < 7.24 ? 0.82 : 1;
}

function holeFillers(cs: CircleItem[]): CircleItem[] {
  const S = 24;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of cs) {
    if (q.r < 1) continue;
    const rx = q.rx ?? q.r;
    if (q.x - rx < x0) x0 = q.x - rx;
    if (q.x + rx > x1) x1 = q.x + rx;
    if (q.y - q.r < y0) y0 = q.y - q.r;
    if (q.y + q.r > y1) y1 = q.y + q.r;
  }
  if (x1 <= x0) return [];
  x0 -= 2 * S;
  y0 -= 2 * S;
  const gW = Math.ceil((x1 - x0) / S) + 4;
  const gH = Math.ceil((y1 - y0) / S) + 4;
  const g = new Uint8Array(gW * gH);
  for (let j = 0; j < gH; j++) {
    for (let i = 0; i < gW; i++) {
      const px = x0 + (i + 0.5) * S;
      const py = y0 + (j + 0.5) * S;
      for (const q of cs) {
        if (q.r < 1) continue;
        const rx = q.rx ?? q.r;
        const u = (px - q.x) / rx;
        const v = (py - q.y) / q.r;
        if (u * u + v * v <= 1) {
          g[j * gW + i] = 1;
          break;
        }
      }
    }
  }
  const st = [0];
  g[0] = 2;
  while (st.length) {
    const p = st.pop()!;
    const i = p % gW;
    const j = (p - i) / gW;
    const nbrs = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]];
    for (let m = 0; m < 4; m++) {
      const a = nbrs[m][0], b = nbrs[m][1];
      if (a < 0 || b < 0 || a >= gW || b >= gH) continue;
      const n = b * gW + a;
      if (g[n] === 0) {
        g[n] = 2;
        st.push(n);
      }
    }
  }
  const f: CircleItem[] = [];
  for (let j = 0; j < gH; j++) {
    for (let i = 0; i < gW; i++) {
      if (g[j * gW + i] === 0) {
        f.push({ x: x0 + (i + 0.5) * S, y: y0 + (j + 0.5) * S, r: S * 1.3 + 6 });
      }
    }
  }
  return f;
}

function badgeCircles(t: number): CircleItem[] {
  const N = 22;
  const out: (CircleItem & { mu: number })[] = [];
  const tb = t - 6.583;
  for (let k = 0; k < N; k++) {
    const [px, py] = BADGE_PERIM[k];
    const a0 = Math.atan2(py / BADGE.ry, px / BADGE.rx);
    const rr = 200 + 240 * hs(k, 2);
    const e = E.out3(clamp(tb / 0.4));
    const ex = C0[0] + Math.cos(a0 + 0.25) * rr * e;
    const ey = C0[1] + Math.sin(a0 + 0.25) * rr * 0.8 * e;
    const er = (58 + 70 * hs(k, 3)) * E.outBack(clamp(tb / 0.25), 1.4);
    const bx = BADGE.x + px;
    const by = BADGE.y + py;
    const br = (k % 2 ? 84 : 100) + 14 * hs(k, 6);
    const sk = 0.14 * hs(k, 7);
    const mu = clamp((morphP(t) - sk) / (1 - sk));
    out.push({ x: lerp(ex, bx, mu), y: lerp(ey, by, mu), r: Math.max(0, lerp(er, br, mu)), mu });
  }
  const coreU = E.out3(inv(6.62, 6.9, t));
  const mv = morphP(t);
  const cx = lerp(C0[0], BADGE.x, mv);
  const cy = lerp(C0[1], BADGE.y, mv);
  const core: CircleItem[] = [
    {
      x: cx,
      y: cy,
      r: lerp(260, BADGE.ry, mv) * coreU * (1 + 0.06 * Math.sin(Math.PI * mv)),
      rx: lerp(260, BADGE.rx, mv) * coreU,
    },
  ];
  const erx = core[0].rx ?? core[0].r;
  const ery = core[0].r;
  if (erx > 1 && ery > 1) {
    for (const s of out) {
      const w = clamp(s.mu / 0.3);
      if (w <= 0) continue;
      const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy);
      if (d < 1) continue;
      const ca = dx / d, sa = dy / d;
      const Re = 1 / Math.hypot(ca / erx, sa / ery);
      const dt = Re + 0.5 * s.r;
      if (d > dt) {
        const dn = lerp(d, dt, w);
        s.x = cx + ca * dn;
        s.y = cy + sa * dn;
      }
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + 0.4;
    const d = lerp(170, 120, mv);
    core.push({ x: cx + Math.cos(a) * d * lerp(1, 2.2, mv), y: cy + Math.sin(a) * d * lerp(1, 0.9, mv), r: 150 * coreU });
  }
  const brg: CircleItem[] = [];
  for (let k = 0; k < N; k++) {
    const a = out[k], b = out[(k + 1) % N];
    const w = clamp((Math.min(a.mu, b.mu) - 0.2) / 0.3);
    if (w <= 0) continue;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    brg.push({ x: lerp(mx, cx, 0.3), y: lerp(my, cy, 0.3), r: (a.r + b.r) * 0.5 * w });
  }
  const all: CircleItem[] = [...core, ...out, ...brg];
  if (t > 6.6 && t < 7.45) all.push(...holeFillers(all));
  return all;
}

function drawBadge(c: any, t: number, D: DrawingInfo): void {
  if (t < 6.583) return;
  const sv = bv(D);
  const cs = badgeCircles(t);
  const sc = 1 + K(t, [[8.5, 0], [8.54, 0.045, "out2"], [8.625, -0.02], [8.75, 0.008], [8.875, 0]]);
  const ox = t >= 7.24 && t < 7.32 ? 1.03 : 1;
  const oy = t >= 7.24 && t < 7.32 ? 0.99 : 1;
  const cs2 = cs.map((q) => ({
    x: BADGE.x + (q.x - BADGE.x) * sc * ox,
    y: BADGE.y + (q.y - BADGE.y) * sc * oy,
    r: q.r * sc * oy,
    rx: (q.rx ?? q.r) * sc * ox,
  }));
  cloud(c, cs2, { seed: 1200 + sv * 57 + (t < 7.0 ? D.id : 0), fill: PAL.red, w: 8.5, amp: 2.0 });
  const q = cs[0];

  if (t >= 6.7 && t < 7.3 && q.r > 20) {
    const lu = morphP(t);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + 0.5 + hs(k, 81) * 0.4;
      const d0 = 0.34 + 0.2 * hs(k, 82);
      const rim = BADGE_PERIM[(k * 4 + 1) % BADGE_PERIM.length];
      const x = lerp(q.x + Math.cos(a) * (q.rx ?? q.r) * d0, BADGE.x + rim[0] * 0.9, lu);
      const y = lerp(q.y + Math.sin(a) * q.r * d0, BADGE.y + rim[1] * 0.9, lu);
      const r = (46 + 24 * hs(k, 83)) * (1 - 0.3 * lu) * E.outBack(clamp((t - 6.7) / 0.1), 1.5);
      fillShape(c, circlePts(x, y, r, 30), "#c9311f", { seed: 1340 + k + D.id, amp: 2.5 });
      fillShape(c, circlePts(x - r * 0.26, y - r * 0.28, r * 0.5, 20), PAL.yel, { seed: 1345 + k + D.id, amp: 1.5 });
      const P: [number, number][] = [];
      const c0 = hs(k, 84) * 6.28 + D.id * 0.3;
      for (let i = 0; i <= 14; i++) {
        const aa = c0 + (i / 14) * 3.9;
        const rr = r * (0.95 - (0.4 * i) / 14);
        P.push([x + Math.cos(aa) * rr, y + Math.sin(aa) * rr * 0.85]);
      }
      inkStroke(c, P, { seed: 1350 + k * 3 + D.id, w: 6, t0: 6, t1: 22, min: 0.2, amp: 1.2, heavy: 0 });
    }
  }
  if (t >= 7.2 && t < 8.5) {
    ([
      [540, 470, 50], [1378, 410, 44], [1380, 548, 34],
    ] as [number, number, number][]).forEach(([x, y, r0], k) => {
      const rr = r0 * E.outBack(clamp((t - 7.2) / 0.1), 1.4) * (1 + 0.08 * Math.sin(D.id * 1.9 + k * 2.1));
      fillShape(
        c,
        circlePts(x + 5 * Math.sin(D.id * 0.7 + k), y + 4 * Math.cos(D.id * 0.9 + k), rr, 26),
        "#d8392a",
        { seed: 1370 + k * 5 + bv(D), amp: 3 }
      );
    });
  }
  if (t < 7.3 && q.r > 20) {
    const p0 = strokeWorld(STROKES[0])[0];
    const stp = t < 7.12 ? 0 : t < 7.2 ? 1 : 2;
    const e = [0, 0.55, 1][stp];
    const R = Math.min(q.r * 0.8, 240) * [1, 0.45, 0.2][stp];
    const ax = q.x + 6, ay = q.y + 4;
    const mx = (ax + p0[0]) / 2 - (p0[1] - ay) * 0.35;
    const my = (ay + p0[1]) / 2 + (p0[0] - ax) * 0.35;
    const at = (u: number): [number, number] => [
      (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * mx + u * u * p0[0],
      (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * my + u * u * p0[1],
    ];
    const [gx, gy] = at(e);
    const gs = stp === 0 ? (q.rx ?? q.r) / q.r : 1;
    if (stp > 0) {
      for (let j = 1; j <= 3; j++) {
        const [tx, ty] = at(Math.max(0, e - 0.13 * j));
        const tr = R * [0.62, 0.45, 0.3][j - 1];
        const T = circlePts(tx, ty, tr, 16);
        fillShape(c, T, PAL.yel, { seed: 1360 + j + D.id, amp: 1 });
        inkLoop(c, T, { seed: 1364 + j + D.id, w: 3, amp: 1, t0: 3, t1: 6 });
      }
    }
    const P = spline(xf(starPts(9, R, R * 0.62, 1300 + D.id, D.id * 0.5, 0.3), { x: gx, y: gy, sx: gs }), true, 5);
    fillShape(c, P, PAL.yel, { seed: 1310 + D.id, amp: 2 });
    if (stp > 0) inkLoop(c, P, { seed: 1315 + D.id, w: 4, amp: 1.5, t0: 3, t1: 6 });
    const Q = spline(xf(starPts(7, R * 0.45, R * 0.28, 1320 + D.id, D.id * 0.9, 0.3), { x: gx, y: gy }), true, 4);
    fillShape(c, Q, PAL.hi, { seed: 1330 + D.id, amp: 2 });
    if (stp === 2) drawTwinkle(c, p0[0], p0[1], 58, 1335 + D.id, { rot: 0.3, fill: PAL.hi });
  }
}

function drawStarburst(c: any, t: number, D: DrawingInfo): void {
  if (t < 6.583 || t > 6.88) return;
  const R = K(t, [[6.583, 1320], [6.625, 1240], [6.875, 250, "in2"]]);
  const sd = 1400 + D.id;
  const rot = D.id * 0.37;
  const ri = lerp(0.52, 0.3, inv(6.708, 6.875, t));
  const outer = spline(xf(starPts(15, R, R * ri, sd, rot, 0.28), { x: C0[0], y: C0[1] }), true, 6);
  fillShape(c, outer, PAL.yel, { seed: sd, amp: 2.5, dx: REG.dx, dy: REG.dy });
  const mid = spline(xf(starPts(11, R * 0.66, R * 0.36, sd + 1, rot + 0.2, 0.3), { x: C0[0], y: C0[1] }), true, 5);
  fillShape(c, mid, PAL.red, { seed: sd + 2, amp: 2.5, dx: REG.dx, dy: REG.dy });
  const core = spline(xf(starPts(9, R * 0.34, R * 0.2, sd + 3, rot + 0.5, 0.3), { x: C0[0], y: C0[1] }), true, 4);
  fillShape(c, core, PAL.hi, { seed: sd + 4, amp: 2 });
  inkLoop(c, outer, { seed: sd + 5, w: 9, amp: 2.5, heavy: 0.3, splits: 2 });
}

function speedLinesRadial(
  c: any,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  n: number,
  seed: number,
  w = 7,
  dir = 1
): void {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + hs(seed, k) * 0.5;
    const a0 = r0 * (0.9 + 0.3 * hs(seed, k, 2));
    const a1 = r1 * (0.8 + 0.4 * hs(seed, k, 3));
    const P: [number, number][] = [
      [cx + Math.cos(a) * a0, cy + Math.sin(a) * a0],
      [cx + Math.cos(a) * a1, cy + Math.sin(a) * a1],
    ];
    inkStroke(c, dir > 0 ? P : P.reverse(), {
      seed: seed * 7 + k,
      w: w * (0.6 + 0.8 * hs(seed, k, 4)),
      t0: 12,
      t1: 90,
      min: 0.05,
      amp: 1.5,
      heavy: 0,
    });
  }
}

const NSPARK = 30;
const SMOKE = (() => {
  const cl: [number, number][] = [
    [-2.62, 1], [-1.72, 2], [-0.86, 0], [0.12, 2], [0.8, 1], [1.62, 0], [2.4, 2],
  ];
  const out: { k: number; lead: boolean; a: number; dist: number; R: number; td: number }[] = [];
  cl.forEach(([a, c0], i) => {
    const n = 2 + (i % 2);
    for (let j = 0; j < n; j++) {
      const cls = j === 0 ? c0 : (c0 + 1 + j) % 3;
      out.push({
        k: out.length,
        lead: j === 0,
        a: a + (j ? (j === 1 ? 0.2 : -0.24) : 0) + (hs(i, j, 42) - 0.5) * 0.12,
        dist: j ? 0.78 + 0.25 * hs(i, j, 43) : 1,
        R: [60, 120, 240][cls] * (0.85 + 0.3 * hs(i, j, 41)) * (j ? 0.8 : 1),
        td: 7.25 + (2 / 24) * ((i * 2 + j * 3) % 5),
      });
    }
  });
  return out;
})();

const BURST_SPARK_SPAWNERS = [{
  id: "cel-burst-sparks",
  burst: NSPARK,
  position: [C0[0], C0[1]] as const,
  shape: "ring" as const,
  area: { width: 290, height: 246 },
  velocity: { radial: 102, radialVariance: 31 },
  lifespan: 60,
  scale: 16,
  scaleVariance: 7,
}];
const BURST_SPARK_BEHAVIORS = [
  createDrag(0.84),
  createGravity({ y: 0.9 }),
];

function burstSparksAt(t: number): Particle[] {
  return simulateParticles({
    frame: Math.max(0, (t - 6.583) * FPS),
    fps: FPS,
    spawners: BURST_SPARK_SPAWNERS,
    behaviors: BURST_SPARK_BEHAVIORS,
    sortBy: "none",
  });
}

// ------------------------------------------------------------------ light pool & hop trails
function drawLightPool(c: any, tq: number, D: DrawingInfo, ss: SpiritState | null): void {
  if (tq < 0.5 || tq >= 6.5 || !ss) return;
  let R = K(tq, [
    [0.5, 60], [0.542, 330, "out3"], [0.625, 380], [1.0, 310],
    [2.0, 315], [2.5, 345], [5.5, 350], [6.25, 430, "io2"], [6.5, 470],
  ]);
  const fv = bv(D) % 3;
  R *= 1 + 0.03 * (fv - 1);
  const cx = ss.x;
  const cy = ss.y - ss.H * 0.42 * ss.sy;
  const scal = (r: number, n: number, ph: number): [number, number][] => {
    const P: [number, number][] = [];
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const q = Math.abs(Math.sin((a * n) / 2 + ph));
      P.push([cx + Math.cos(a) * r * (0.975 + 0.035 * Math.sqrt(q)), cy + Math.sin(a) * r * (0.975 + 0.035 * Math.sqrt(q))]);
    }
    return P;
  };
  // Reproduce the warm golden multiplied glow pool over #f4e9d0 cream paper using translucent warm amber steps
  c.save();
  fillShape(c, scal(R * 1.25, 22, fv * 0.7), "rgba(255, 206, 72, 0.14)", { seed: 8100 + bv(D), amp: 4, scale: 90 });
  fillShape(c, scal(R, 18, 1 + fv * 0.9), "rgba(255, 194, 48, 0.22)", { seed: 8200 + bv(D), amp: 4, scale: 90 });
  c.restore();
}

function hopTrails(c: any, tq: number, D: DrawingInfo, shot: ShotSpec): void {
  for (const h of HOPS) {
    if (tq < h.t0 - 0.25 || tq > h.t1 + 0.2) continue;
    const src: [number, number][] = [];
    for (let i = 0; i <= 48; i++) {
      const st = spiritState(lerp(h.t0, h.t1, i / 48), D, null);
      if (st) src.push([st.x, st.y - st.H * 0.42 * st.sy]);
    }
    const step = 22 / shot.s;
    const grow = clamp((Math.floor((tq - h.t0 + 0.25) * 12) + 1) / 3);
    let acc = 0, k = 0, tot = 0;
    for (let i = 1; i < src.length; i++) tot += Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]);
    let run = 0;
    for (let i = 1; i < src.length; i++) {
      const L = Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]);
      acc += L;
      run += L;
      while (acc >= step) {
        acc -= step;
        k++;
        if (run - acc > tot * grow) break;
        const f2 = 1 - acc / L;
        const x = lerp(src[i - 1][0], src[i][0], f2) + (hs(k, D.id, 5) - 0.5) * 1.5;
        const y = lerp(src[i - 1][1], src[i][1], f2) + (hs(k, D.id, 6) - 0.5) * 1.5;
        c.save();
        c.globalAlpha = 0.8;
        fillShape(c, circlePts(x, y, ((1.9 + 0.5 * hs(k, 7)) * 1.6) / shot.s * 1.1, 8), PAL.pencil, {
          seed: 8400 + k * 3 + bv(D),
          amp: 0.35,
        });
        c.restore();
      }
    }
  }
  for (const h of HOPS) {
    if (tq <= (h.t0 + h.t1) / 2 || tq > h.t1 + 0.05) continue;
    const b = Math.min(tq, h.t1) - 0.03;
    const a = b - 0.16;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const tt = lerp(a, b, i / 6);
      const st = spiritState(tt, D, null);
      if (st) pts.push([st.x, st.y - st.H * 0.4 * st.sy]);
    }
    const cur = spiritState(tq, D, null);
    if (!cur) continue;
    const back = pts.filter(([x, y]) => Math.hypot(x - cur.x, y - (cur.y - cur.H * 0.4 * cur.sy)) > cur.H * 0.42);
    if (back.length < 3) continue;
    [-0.22, 0.05, 0.3].forEach((off, j) => {
      const P: [number, number][] = back.map(([x, y], i, arr) => {
        const q = arr[Math.min(arr.length - 1, i + 1)];
        const r = arr[Math.max(0, i - 1)];
        const tx = q[0] - r[0], ty = q[1] - r[1];
        const tl = Math.hypot(tx, ty) || 1;
        return [x - (ty / tl) * off * cur.H, y + (tx / tl) * off * cur.H];
      });
      inkStroke(c, P, { seed: 8300 + D.id * 3 + j, w: 4.2, t0: 50, t1: 12, min: 0.05, amp: 1.2, heavy: 0 });
    });
  }
}

// ------------------------------------------------------------------ camera shake, night pass, flash, impact, pencil
function camera(f: number): { x: number; y: number } {
  const t = f / FPS;
  let x = 0, y = 0;
  if (t >= 6.583 && t < 7.2) {
    const a = 18 * Math.pow(1 - (t - 6.583) / 0.62, 2);
    x = (hs(f, 1) - 0.5) * 2 * a;
    y = (hs(f, 2) - 0.5) * 2 * a;
  }
  if (t >= 0.5 && t < 0.62) {
    const a = 5;
    x = (hs(f, 3) - 0.5) * 2 * a;
    y = (hs(f, 4) - 0.5) * 2 * a;
  }
  if (t >= 2.5 && t < 2.6) {
    y = 5 * (1 - (t - 2.5) / 0.1);
  }
  return { x, y };
}

function shakeMarks(c: any, ms: MatchState, D: DrawingInfo, color: string, w: number): void {
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const a = (side < 0 ? Math.PI : 0) + (k - 1) * 0.5 + (hs(D.id, k, side) - 0.5) * 0.2;
      const r0 = 48 + (D.id % 2) * 5;
      const r1 = r0 + 24;
      inkStroke(
        c,
        [[ms.hx + Math.cos(a) * r0, ms.hy + Math.sin(a) * r0], [ms.hx + Math.cos(a) * r1, ms.hy + Math.sin(a) * r1]],
        { seed: 60 + D.id * 7 + k + side, w, t0: 6, t1: 6, amp: 0.8, heavy: 0, color }
      );
    }
  }
}

function nightPass(c: any, D: DrawingInfo, f: number, ms: MatchState, cam: { x: number; y: number }): void {
  const dark = f <= 8 ? 0.68 : [0.60, 0.52, 0.42][f - 9];
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Warm dark charcoal night wash
  c.fillStyle = `rgba(32, 22, 18, ${dark})`;
  c.fillRect(0, 0, W, H);
  // Hand-cut boiling vignette outside the spotlight oval
  c.fillStyle = "rgba(20, 14, 12, 0.62)";
  c.beginPath();
  c.rect(0, 0, W, H);
  polyPath(c, boil(circlePts(1010, 610, 470, 90, 860), 9400 + bv(D), 7, 140));
  c.fill("evenodd");
  // Subtle warm red rim glow near the match head
  const gx = cam.x + CLOSE.X + (ms.hx - CLOSE.px) * CLOSE.s;
  const gy = cam.y + CLOSE.Y + (ms.hy - CLOSE.py) * CLOSE.s;
  const rg = c.createRadialGradient(gx, gy, 20, gx, gy, 360);
  rg.addColorStop(0, f <= 8 ? "rgba(229, 64, 43, 0.22)" : "rgba(255, 140, 50, 0.34)");
  rg.addColorStop(1, "rgba(229, 64, 43, 0)");
  c.fillStyle = rg;
  c.fillRect(0, 0, W, H);
  if (f < 8) {
    camApply(c, cam);
    stageApply(c, CLOSE);
    shakeMarks(c, ms, D, PAL.hi, 5.5);
  }
  c.restore();
}

function flashFrame(c: any, ms: MatchState): void {
  const hx = lerp(1296, ms.hx, 0.6);
  const hy = lerp(828, ms.hy, 0.6);
  const X = lerp(STAGE.X + (hx - STAGE.px) * STAGE.s, 960, 0.35);
  const Y = lerp(STAGE.Y + (hy - STAGE.py) * STAGE.s, 540, 0.35);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = PAL.hi;
  c.fillRect(0, 0, W, H);
  fillShape(c, spline(xf(starPts(12, 760, 330, 4401, 0.2, 0.3), { x: X, y: Y }), true, 6), PAL.yel, { seed: 4402, amp: 2 });
  fillShape(c, spline(xf(starPts(9, 330, 170, 4403, 0.5, 0.3), { x: X, y: Y }), true, 5), PAL.hi, { seed: 4404, amp: 2 });
  speedLinesRadial(c, X, Y, 800, 1500, 16, 4405, 8, 1);
  c.restore();
}

function impactFrame(c: any, f: number): void {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = f === 156 ? PAL.ink : PAL.red;
  c.fillRect(0, 0, W, H);
  const P = spline(xf(starPts(14, f === 156 ? 520 : 700, f === 156 ? 250 : 330, 77 + f, f * 0.3, 0.3), { x: C0[0], y: C0[1] }), true, 6);
  if (f === 156) {
    fillShape(c, P, PAL.hi, { seed: f, amp: 2 });
    const Q = spline(xf(starPts(10, 260, 130, 99, 0.4, 0.3), { x: C0[0], y: C0[1] }), true, 5);
    fillShape(c, Q, PAL.yel, { seed: f + 1, amp: 2 });
  } else {
    speedLinesRadial(c, C0[0], C0[1], 380, 1300, 30, 2400, 16, 1);
    fillShape(c, P, PAL.yel, { seed: f, amp: 2 });
    inkLoop(c, P, { seed: f + 3, w: 12, amp: 2 });
    const Q = spline(xf(starPts(10, 360, 190, 98, 0.7, 0.3), { x: C0[0], y: C0[1] }), true, 5);
    fillShape(c, Q, PAL.hi, { seed: f + 1, amp: 2 });
  }
  c.restore();
}

const rectPts = (x: number, y: number, w: number, h: number): G.Pt[] => [
  [x, y], [x + w, y], [x + w, y + h], [x, y + h],
];

function drawPencil(c: any, D: DrawingInfo, f: number): void {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  const jx = (hs(D.id, 71) - 0.5) * 1.2;
  const jy = (hs(D.id, 72) - 0.5) * 1.2;
  const ex = D.step === 1 ? "on 1s" : D.step === 2 ? "on 2s" : "on 3s";
  c.textBaseline = "alphabetic";

  if (D.fq < 218) {
    if (f > 12) {
      fillShape(c, dens(rectPts(W - 290, H - 156, 226, 126), 8), PAL.cream, { seed: 9500 + bv(D), amp: 2.5 });
    }
    c.globalAlpha = 0.85;
    c.fillStyle = PAL.pencil;
    c.textAlign = "right";
    c.font = '700 40px "Microsoft YaHei"';
    c.fillText("No. " + String(D.id + 1).padStart(3, "0"), W - 88 + jx, H - 56 + jy);
    c.font = '400 28px "Microsoft YaHei"';
    c.fillText(ex, W - 88 + jx, H - 98 + jy);
  } else {
    const x1 = W - 128 + jx;
    const yb = H - 70 + jy;
    c.globalAlpha = 0.94;
    c.fillStyle = PAL.pencil;
    c.textAlign = "right";
    c.font = '700 72px "Microsoft YaHei"';
    c.fillText("张", x1, yb + 2);
    const zw = c.measureText("张").width || 72;
    c.font = '700 84px "Microsoft YaHei"';
    const txt = String(TOTAL);
    c.fillText(txt, x1 - zw - 14, yb);
    const nw = c.measureText(txt).width || 130;
    c.font = '700 72px "Microsoft YaHei"';
    c.fillText("第", x1 - zw - 14 - nw - 16, yb + 2);
    const dw = c.measureText("第").width || 72;
    const tw = dw + 16 + nw + 14 + zw;
    const cx = x1 - tw / 2 - 4;
    const cy = yb - 27;
    const rx = tw / 2 + 40;
    const ry = 68;
    const p = D.fq >= 220 ? 1 : 0.5;
    c.globalAlpha = 1;
    if (p > 0) {
      const P: [number, number][] = [];
      const n = 44;
      const m = Math.round(n * 1.16 * p);
      for (let i = 0; i <= m; i++) {
        const a = -2.7 + (i / n) * Math.PI * 2;
        const g = 1 + 0.07 * (i / n);
        P.push([cx + Math.cos(a) * rx * g, cy + Math.sin(a) * ry * g - 5 * (i / n)]);
      }
      inkStroke(c, xf(P.map(([px, py]) => [px - cx, py - cy]), { x: cx, y: cy, r: -0.05 }), {
        seed: 9300 + (p < 1 ? 0 : bv(D)), w: 5.5, t0: 10, t1: 26, min: 0.35, amp: 1.2, heavy: 0, color: PAL.pencil,
      });
    }
    if (D.fq >= 222) {
      const A: [number, number] = [cx - rx - 8, cy - 22];
      const B: [number, number] = [1318, 918];
      const M: [number, number] = [(A[0] + B[0]) / 2 + 6, Math.min(A[1], B[1]) - 46];
      inkStroke(c, [A, M, B], { seed: 9320 + bv(D), w: 5, t0: 8, t1: 6, min: 0.4, amp: 1.2, heavy: 0, color: PAL.pencil });
      const d = Math.atan2(B[1] - M[1], B[0] - M[0]);
      for (const sg of [-1, 1]) {
        const a = d + Math.PI + sg * 0.55;
        inkStroke(c, [B, [B[0] + Math.cos(a) * 30, B[1] + Math.sin(a) * 30]], {
          seed: 9330 + sg + bv(D), w: 5, t0: 4, t1: 8, min: 0.4, amp: 1, heavy: 0, color: PAL.pencil,
        });
      }
    }
    c.globalAlpha = 0.8;
    c.font = '400 30px "Microsoft YaHei"';
    c.fillText(ex, W - 96 + jx, H - 174 + jy);
  }

  c.textAlign = "left";
  c.font = '700 34px "Microsoft YaHei"';
  if (f > 12 && D.fq < 218) {
    c.globalAlpha = 1;
    fillShape(c, dens(rectPts(80, 72, 150, 58), 8), PAL.cream, { seed: 9510 + bv(D), amp: 2 });
  }
  c.globalAlpha = 0.82;
  c.fillStyle = PAL.pencil;
  c.fillText("SC. 05", 100 + jx, 114 + jy);
  c.restore();
}

function tinySpirit(tq: number, D: DrawingInfo): SpiritState {
  const SP = CUES.spirit_pop;
  const WK = CUES.wink;
  const u = tq - SP;
  const sq = 1 + K(tq, [[SP, -0.45], [SP + 0.125, 0.22, "out2"], [SP + 0.25, -0.06], [SP + 0.375, 0]]);
  return {
    x: 1430,
    y: 262 - K(tq, [[SP, 0], [SP + 0.125, 24, "out2"], [SP + 0.25, 0]]),
    H: 178 * E.outBack(clamp((u + 0.04) / 0.16), 2),
    sx: 1 / Math.pow(sq, 0.8),
    sy: sq,
    kx: 0,
    curl: 0,
    r: 0.08,
    wild: 0.15,
    drops: false,
    face: {
      eyes: tq >= WK - 0.001 && tq < WK + 0.2 ? "wink" : "open",
      mouth: tq >= WK - 0.001 ? "grin" : "smile",
      look: -0.6,
    },
    seed: 3000 + D.id,
    arms:
      u > 0.1
        ? {
            L: { ang: -0.5, bend: 0.4 },
            R: { ang: tq >= WK - 0.13 ? 1.25 + 0.35 * Math.sin(tq * 26) : 0.2, bend: -0.3 },
          }
        : null,
  };
}

// ------------------------------------------------------------------ DRAW SINGLE SHEET FRAME
function drawFrame(c: any, f: number, imgs: CelImages): void {
  const D = drawing(f);
  const tq = D.fq / FPS;
  const t1 = f / FPS;
  const cam = camera(f);
  G.GLOBAL.ink = 1;
  G.GLOBAL.amp = 1;

  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  drawPaper(c, cam, imgs);
  c.save();
  camApply(c, cam);

  const bs = boxState(tq);
  const ms = matchState(tq);
  const ss = spiritState(tq, D, ms);

  let shot = shotFor(f);
  const zr = Math.min(1, STAGE.s / shot.s);
  G.GLOBAL.ink = shot === CLOSE ? 0.58 : shot === MED ? 0.7 : 0.2 + 0.8 * zr;
  G.GLOBAL.amp = shot === CLOSE ? 0.55 : shot === MED ? 0.66 : 0.2 + 0.8 * zr;
  if (f >= 132) {
    const u = E.in2(inv(5.5, 6.5, t1));
    const sc = lerp(STAGE.s, 2.05, u);
    shot = { s: sc, px: 860, py: 606, X: 862, Y: 618 };
    G.GLOBAL.ink = lerp(1, 0.8, u);
    G.GLOBAL.amp = lerp(1, 0.75, u);
  }

  c.save();
  stageApply(c, shot);
  drawLightPool(c, tq, D, ss);
  drawBox(c, tq, D, bs, shot);

  if (ms.vis) {
    if (!(ms.smear && tq >= 0.36)) drawMatchStick(c, ms, D, 200);
    drawMatchHead(c, ms, D, 300, tq);
    if (f >= 24 && f < 28) {
      const k = f < 26 ? 0 : 1;
      for (const sg of [-1, 1]) {
        drawPuff(c, BUTT[0] + sg * (30 + 18 * k), BUTT[1] - 8 - 5 * k, (15 + 4 * k) * (k ? 0.75 : 1), 7700 + (sg + 1) * 3 + k, { w: 3.5 });
        inkStroke(
          c,
          [[BUTT[0] + sg * 20, BUTT[1] - 20], [BUTT[0] + sg * (40 + 12 * k), BUTT[1] - 40 - 10 * k]],
          { seed: 7710 + sg + k * 5, w: 4, t0: 4, t1: 8, min: 0.3, amp: 0.8, heavy: 0 }
        );
      }
    }
    if (ms.toss && f > 12 && f < 24) {
      for (let k = 1; k <= 4; k++) {
        const pm = matchState((f - k * 0.7) / FPS);
        const ends = stickEnds(pm);
        ends.forEach(([x, y], e) =>
          fillShape(c, circlePts(x, y, (6.5 - k * 1.1) * (e ? 0.8 : 1), 10), PAL.ink, {
            seed: 4500 + f * 9 + k * 2 + e,
            amp: 0.6,
          })
        );
      }
    }
    if (ss && tq < 2.0) drawSpirit(c, ss, D);
    if (ms.burnt && tq < 6.5) drawWisp(c, ms.hx + 4, ms.hy - 30, D, sstep(2.0, 2.4, tq), shot === LOW ? 1 : 0);
  }

  // ignition burst on match head (on 1s)
  if (t1 >= 0.5 && t1 < 0.625) {
    const u = inv(0.5, 0.625, t1);
    const R = lerp(150, 215, E.out2(u)) * (u > 0.7 ? 0.75 : 1);
    const hx = lerp(1296, ms.hx, 0.6);
    const hy = lerp(828, ms.hy, 0.6);
    const P = spline(xf(starPts(10, R, R * 0.45, 40 + f, f * 0.4, 0.35), { x: hx, y: hy }), true, 4);
    if (f <= 13) speedLinesRadial(c, hx, hy, R * 1.12, R * (f === 12 ? 2.1 : 2.5), 13, 300 + f, 5);
    if (u < 0.75) {
      fillShape(c, P, PAL.yel, { seed: 41 + f, amp: 1.5, dx: REG.dx, dy: REG.dy });
      if (f <= 13) {
        const Q = spline(xf(starPts(8, R * 0.5, R * 0.26, 45 + f, f * 0.4 + 0.3, 0.35), { x: hx, y: hy }), true, 4);
        fillShape(c, Q, f === 12 ? PAL.hi : PAL.red, { seed: 46 + f, amp: 1.5, dx: REG.dx, dy: REG.dy });
      }
      inkLoop(c, P, { seed: 42 + f, w: 6, amp: 1.5 });
    }
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI * 0.95 + k * 0.33 + hs(f, k) * 0.2;
      const d = R * (0.9 + u * 1.6) + hs(k, 3) * 60;
      drawSpark(c, hx + Math.cos(a) * d, hy + Math.sin(a) * d, Math.cos(a) * 900, Math.sin(a) * 900, 7 + 5 * hs(k, 4), 60 + f * 13 + k);
    }
  }

  // spirit on stage
  if (ss && tq >= 2.0) {
    interface SpinRing { y: number; rx: number; ry: number; a0: number; len: number; k: number }
    const spinRings: SpinRing[] = [];
    const arcOf = (R: SpinRing, front: boolean) => {
      const P: [number, number][] = [];
      for (let i = 0; i <= 24; i++) {
        const a = R.a0 + (i / 24) * R.len;
        const sn = Math.sin(a);
        if (sn > 0 === front) P.push([ss.x + Math.cos(a) * R.rx, R.y + sn * R.ry]);
        else if (P.length) break;
      }
      return P;
    };
    if (tq >= 5.5 && tq < 6.25) {
      const u = inv(5.5, 6.25, t1);
      const n = 2 + Math.floor(u * 5);
      for (let k = 0; k < n; k++) {
        const hk = 0.1 + 0.8 * ((k + 0.5) / n) + (hs(f, k) - 0.5) * 0.08;
        const y = ss.y - ss.H * hk * ss.sy;
        const rx = ss.H * (0.5 + 0.12 * Math.sin(hk * 3)) * (1 + 0.25 * u);
        spinRings.push({ y, rx, ry: rx * 0.16, a0: hs(f, k, 2) * 6.28, len: 2.2 + 2.5 * hs(f, k, 3), k });
      }
      spinRings.forEach((R) => {
        const P = arcOf(R, false);
        if (P.length > 3) inkStroke(c, P, { seed: 900 + f * 5 + R.k, w: 5, t0: 10, t1: 40, min: 0.1, amp: 1.0, heavy: 0 });
      });
    }
    hopTrails(c, tq, D, shot);
    if (tq >= 2.5 && bs.vis) {
      const lift = clamp((GROUND - ss.y) / 220);
      const rx = ss.H * 0.46 * (1 - 0.55 * lift) * Math.sqrt(ss.sx);
      const ry = rx * 0.2;
      if (rx > 8) hatch(c, circlePts(ss.x + 14, GROUND + 3, ry, 40, rx), { seed: 7700 + bv(D), gap: 9, ang: -0.95, w: 2.4, amp: 0.9 });
    }
    drawSpirit(c, ss, D);
    if (spinRings.length) {
      spinRings.forEach((R) => {
        const P = arcOf(R, true);
        if (P.length > 3) inkStroke(c, P, { seed: 950 + f * 5 + R.k, w: 5.5, t0: 10, t1: 40, min: 0.1, amp: 1.0, heavy: 0 });
      });
    }
    // dust puffs on landings
    for (const tl of [2.5, 3.0, 3.5, 4.0]) {
      const u = inv(tl, tl + 0.33, tq);
      if (tq > tl + 0.01 && u < 1) {
        const big = tl === 2.5 ? 1 : 0.6;
        if (tl === 2.5 && u >= 0.75) continue;
        for (const side of [-1, 1]) {
          for (let j = 0; j < 3; j++) {
            const uu = tl === 2.5 ? inv(2.5, 2.75, tq) : u;
            const d = ss.H * 0.36 + [40, 105, 190][j] * big * E.out2(Math.min(1, uu + 0.25));
            const x = ss.x + side * d;
            const y = GROUND - 8 - [8, 24, 44][j] * big * (0.4 + uu);
            const r = [22, 36, 54][j] * big * (1 - uu * 0.55);
            const sd = 1000 + Math.round(tl * 10) * 7 + side * 3 + j * 11 + D.id;
            drawPuff(c, x, y, r, sd, { n: 4, w: 3.8, fill: PAL.cream, flat: 0.7, wide: 1.2 });
            const P: [number, number][] = [];
            const c0 = side > 0 ? 3.6 : -0.5;
            for (let i = 0; i <= 10; i++) {
              const a = c0 + side * (i / 10) * 3.4;
              const rr = r * 0.5 * (1 - (0.5 * i) / 10);
              P.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8]);
            }
            inkStroke(c, P, { seed: sd + 5, w: 3.2, t0: 4, t1: 10, min: 0.2, amp: 0.8, heavy: 0 });
          }
        }
      }
    }
    // ta-da sparkles
    if (tq >= 4.5 && tq < 5.1) {
      const sp: [number, number, number][] = [
        [-0.95, -1.1, 0.0], [0.98, -1.18, 0.083], [-1.2, -0.55, 0.208], [1.18, -0.62, 0.333], [0.1, -1.45, 0.167],
      ];
      sp.forEach(([ux, uy, dt], k) => {
        const u = inv(4.5 + dt, 4.5 + dt + 0.4, tq);
        if (tq < 4.5 + dt || u >= 1) return;
        const R = 34 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (k === 4 ? 1.3 : 1);
        drawTwinkle(c, ss.x + ux * ss.H * 0.55, ss.y + uy * ss.H * 0.55, R, 1100 + k * 3 + D.id);
      });
    }
    // converging speed lines before burst
    if (t1 >= 6.25 && t1 < 6.5) {
      const u = inv(6.25, 6.5, t1);
      speedLinesRadial(c, ss.x, ss.y - ss.H * 0.3, lerp(560, 330, u), lerp(900, 620, u), 18, 1500 + f, 6, -1);
    }
  }
  c.restore(); // stage
  G.GLOBAL.ink = 1;
  G.GLOBAL.amp = 1;

  // ---------------- BURST (hero)
  if (t1 >= 6.583) {
    const puffs: SmokePuff[] = [];
    const tails: { px: number; py: number; r: number; k: number }[] = [];
    const u = tq - 6.583;
    for (const P of SMOKE) {
      const st = tq < P.td ? 0 : Math.floor((tq - P.td) / (2 / FPS)) + 1;
      if (st >= 4) continue;
      const dist = (330 + 600 * (1 - Math.exp(-3.2 * u)) * (0.8 + 0.4 * hs(P.k, 22))) * P.dist;
      const px = C0[0] + Math.cos(P.a) * dist * 1.25;
      const py = C0[1] + Math.sin(P.a) * dist * 0.8 - 60 * u;
      const r = P.R * E.outBack(clamp(u / 0.3), 1.5) * (1 + 0.3 * u) * (1 - 0.08 * st);
      const cs = [0, 1, 2, 3, 4].map((j) => {
        const aa = j * 1.35 + P.k * 2.1 + hs(P.k, j, 31) * 0.8;
        return {
          x: px + Math.cos(aa) * r * (j ? 0.5 + 0.25 * hs(P.k, j, 32) : 0),
          y: py + Math.sin(aa) * r * (j ? 0.38 : 0),
          r: r * (j ? 0.38 + 0.3 * hs(P.k, j, 33) : 0.8),
        };
      });
      const ha = hs(P.k, 26) * 6.28;
      const holes =
        st === 0
          ? []
          : st === 1
            ? [{ x: px + Math.cos(ha) * r * 0.25, y: py + Math.sin(ha) * r * 0.2, r: r * 0.3 }]
            : st === 2
              ? [{ x: px + Math.cos(ha) * r * 0.15, y: py + Math.sin(ha) * r * 0.12, r: r * 0.62 }]
              : [
                  { x: px, y: py, r: r * 0.92 },
                  { x: px + Math.cos(ha + 2.6) * r * 0.9, y: py + Math.sin(ha + 2.6) * r * 0.6, r: r * 0.45 },
                  { x: px + Math.cos(ha - 0.6) * r * 0.95, y: py + Math.sin(ha - 0.6) * r * 0.5, r: r * 0.32 },
                ];
      puffs.push({ x: px, y: py, r, cs, holes });
      if (P.lead && st <= 1 && r > 40) tails.push({ px, py, r, k: P.k });
    }

    // dry-brush soot strokes
    if (t1 >= 6.625 && tq < 7.25) {
      const fade = t1 < 7.0 ? 1 : [0.85, 0.55, 0.28][Math.min(2, Math.round((tq - 7.0) * 12))];
      const sv = t1 < 7 ? f : bv(D);
      c.save();
      c.globalAlpha = 0.7 * fade;
      ([
        [-0.42, 36], [2.45, 40], [4.05, 26],
      ] as [number, number][]).forEach(([a0, BW], i) => {
        const g = E.out2(clamp((t1 - 6.625) / 0.2));
        const nb = 6 + Math.floor(hs(i, 50) * 5);
        const r0 = 340 + 40 * hs(i, 52);
        const L = (320 + 170 * hs(i, 53)) * g;
        const bend = (hs(i, 55) - 0.5) * 0.35;
        const at = (v: number, off: number): [number, number] => {
          const ang = a0 + bend * v * v;
          const rr = r0 + L * v;
          const nx = -Math.sin(ang), ny = Math.cos(ang);
          const o2 = off * (1 + 0.2 * v);
          return [C0[0] + Math.cos(ang) * rr * 1.1 + nx * o2, C0[1] + Math.sin(ang) * rr * 0.85 + ny * o2];
        };
        for (let j = 0; j < nb; j++) {
          const off = (j / (nb - 1) - 0.5) * BW + (hs(i, j, 51) - 0.5) * 4;
          const edgeK = Math.abs(off) / (BW * 0.5);
          const vs = 0.05 * hs(i, j, 56);
          const ve = 1 - (0.08 + 0.3 * edgeK) * hs(i, j, 57);
          const cuts = [vs];
          const ng = 1 + (hs(i, j, 58) > 0.55 ? 1 : 0);
          for (let q = 0; q < ng; q++) {
            const m = lerp(vs, ve, (q + 1) / (ng + 1) + (hs(i, j, q, 59) - 0.5) * 0.2);
            const gw = 0.03 + 0.05 * hs(i, j, q, 60);
            cuts.push(m - gw / 2, m + gw / 2);
          }
          cuts.push(ve);
          for (let q = 0; q + 1 < cuts.length; q += 2) {
            const va = cuts[q], vb = cuts[q + 1], last = q + 2 >= cuts.length;
            if (vb - va < 0.02) continue;
            const P = [0, 0.25, 0.5, 0.75, 1].map((uu) => at(lerp(va, vb, uu), off));
            inkStroke(c, P, {
              seed: 1900 + i * 97 + j * 7 + q + sv * 3,
              w: 2 + 3 * hs(i, j, 54),
              t0: 3,
              t1: last ? 45 : 5,
              min: last ? 0.05 : 0.4,
              amp: 1.2,
              heavy: 0,
            });
          }
        }
      });
      c.restore();
    }

    if (t1 < 6.92) speedLinesRadial(c, C0[0], C0[1], lerp(560, 760, inv(6.583, 6.92, t1)), 1350, 26, 1700 + f, 9, 1);
    drawBadge(c, t1 < 7.0 ? t1 : tq, D);
    drawStarburst(c, t1, D);
    smokeGroup(c, puffs, { seed: 1600 + (t1 < 7.0 ? f : bv(D)) * 7, w: 6 }, cam, imgs);

    for (const T of tails) {
      const bx = C0[0] - T.px, by = C0[1] - T.py;
      const bl = Math.hypot(bx, by) || 1;
      const ux = bx / bl, uy = by / bl;
      const P: [number, number][] = [];
      for (let i = 0; i <= 16; i++) {
        const v = i / 16;
        const d = T.r * (0.85 + 0.75 * v);
        const cr = T.r * 0.28 * v * v;
        const ca = 5.2 * v * v;
        P.push([
          T.px + ux * d + (-uy * Math.sin(ca) + ux * (Math.cos(ca) - 1)) * cr,
          T.py + uy * d + (ux * Math.sin(ca) + uy * (Math.cos(ca) - 1)) * cr,
        ]);
      }
      inkStroke(c, P, { seed: 1650 + T.k * 7 + (t1 < 7.0 ? f : bv(D)), w: 5.5, t0: 6, t1: 30, min: 0.15, amp: 1.3, heavy: 0 });
    }

    if (t1 < 7.35) {
      const fade = 1 - inv(7.0, 7.35, t1);
      if (fade > 0) {
        const sparks = burstSparksAt(t1);
        for (let i = 0; i < sparks.length; i++) {
          const s = sparks[i], k = s.index;
          if (k % 4 === 3) drawTwinkle(c, s.position.x, s.position.y, s.scale * 1.6 * fade, 1800 + k * 7 + f, { rot: f * 0.3 + k });
          else {
            const j = (hs(k, 15) - 0.5) * 0.87;
            const cj = Math.cos(j), sj = Math.sin(j);
            const vx = s.velocity.x * FPS, vy = s.velocity.y * FPS;
            drawSpark(c, s.position.x, s.position.y, vx * cj - vy * sj, vx * sj + vy * cj, s.scale * fade, 1800 + k * 7 + f, { inkOnly: k % 4 === 1 });
          }
        }
      }
    }
  }

  // ---------------- TITLE 手作
  if (t1 >= 7.2) {
    const st = CUES.strokes;
    const prog = STROKES.map((S, i) => inv(st[i] - 0.04, st[i] + (S.k === "p" ? 0.1 : 0.14), t1));
    const settle = K(t1, [[8.5, 0], [8.583, 1.25, "out2"], [8.667, 0.9], [8.75, 1.0]]);
    const sc = 1 + K(t1, [[8.5, 0], [8.54, 0.05, "out2"], [8.625, -0.02], [8.75, 0.008], [8.875, 0]]);
    c.save();
    c.translate(BADGE.x, BADGE.y);
    c.scale(sc, sc);
    c.translate(-BADGE.x, -BADGE.y);
    drawTitle(c, prog, t1 < 8.5 ? { fq: f, id: f, step: 1 } : D, { shadow: settle, shine: inv(8.5, 8.6, t1) });
    STROKES.forEach((S, i) => {
      const p = prog[i];
      if (p <= 0 || p >= 1) return;
      const full = titleDense(S, 3000 + i * 11, 1.5);
      const part = prefix(full, E.out2(p));
      const tip = part[part.length - 1];
      const sb = spline(xf(starPts(8, 34 + 8 * hs(f, i), 16, 1990 + f + i, f * 0.7, 0.35), { x: tip[0], y: tip[1] }), true, 3);
      fillShape(c, sb, PAL.yel, { seed: 1995 + f + i, amp: 1 });
      inkLoop(c, sb, { seed: 1996 + f + i, w: 3.2, amp: 1, t0: 3, t1: 6 });
      drawTwinkle(c, tip[0], tip[1], 26 + 6 * hs(f, i), 2000 + f * 3 + i, { rot: f * 0.5, fill: PAL.hi });
      for (let k = 0; k < 3; k++) {
        const a = hs(f, i, k) * 6.28;
        const d = 20 + 30 * hs(f, i, k, 2);
        drawSpark(c, tip[0] + Math.cos(a) * d, tip[1] + Math.sin(a) * d, Math.cos(a) * 600, Math.sin(a) * 600, 5, 2100 + f * 5 + k + i);
      }
    });
    c.restore();

    STROKES.forEach((S, i) => {
      const tS = st[i] - 0.04;
      const tA = Math.max(7.0, tS - 0.3);
      if (i === 0 || t1 < tA || t1 >= tS) return;
      const k = (i * 3 + 1) % NSPARK;
      const sparksAtA = burstSparksAt(tA);
      const p0 = (sparksAtA.find((p) => p.index === k) ?? sparksAtA[0]).position;
      const p1 = strokeWorld(S)[0];
      const u = E.io2(inv(tA, tS, t1));
      const mx = (p0.x + p1[0]) / 2 + (p1[1] - p0.y) * 0.3;
      const my = (p0.y + p1[1]) / 2 - (p1[0] - p0.x) * 0.3;
      const x = (1 - u) * (1 - u) * p0.x + 2 * u * (1 - u) * mx + u * u * p1[0];
      const y = (1 - u) * (1 - u) * p0.y + 2 * u * (1 - u) * my + u * u * p1[1];
      const dx = 2 * (1 - u) * (mx - p0.x) + 2 * u * (p1[0] - mx);
      const dy = 2 * (1 - u) * (my - p0.y) + 2 * u * (p1[1] - my);
      drawSpark(c, x, y, dx * 2, dy * 2, 11, 2200 + f * 7 + i);
    });
  }

  // ---------------- HAND MADE + tagline + tiny spirit
  if (t1 >= 8.5) {
    const pop = (i: number) => {
      const t0 = CUES.letters[Math.min(3, Math.floor(i / 2))] - 0.001;
      return tq < t0 ? 0 : K(tq, [[t0, 1.35], [t0 + 0.083, 0.92], [t0 + 0.167, 1.0]]);
    };
    drawWord(c, "HAND MADE", BADGE.x, 716, 78, D, {
      center: true, pop, color: PAL.hi, track: 0.37, wk: 0.155, outline: 3.2, shadow: 5,
    });
    drawTagline(c, D, inv(CUES.tagline[0], CUES.tagline[1], tq), 960, 930);
    const TW: [number, number, number, number][] = [
      [392, 250, 8.583, 30], [1640, 190, 8.75, 34], [1560, 748, 8.917, 26],
      [372, 712, 9.0, 24], [690, 140, 9.25, 20], [1640, 532, 9.375, 18],
    ];
    TW.forEach(([x, y, t0, R], k) => {
      if (tq < t0) return;
      const cyc = [1.0, 0.55, 0.8][Math.floor((tq - t0) * 8) % 3];
      const p = E.outBack(clamp((tq - t0) / 0.12), 2.2);
      drawTwinkle(c, x, y, R * p * cyc, 6200 + k * 13 + bv(D), { rot: 0.1 * k });
    });
    if (tq >= CUES.spirit_pop - 0.001) {
      drawSpirit(c, tinySpirit(tq, D), D);
    }
  }
  c.restore(); // cam

  if (f < 12) nightPass(c, D, f, ms, cam);
  else if (f === 12) flashFrame(c, ms);

  drawPencil(c, D, f);
  drawDust(c, D, imgs);
  if (f === 156 || f === 157) impactFrame(c, f);
}

// ------------------------------------------------------------------ END: Animator's Light Table, Peg Bar & Riffle
const PIV: [number, number] = [960, 540];

function pullScale(fq: number): number {
  return fq < 218 ? 1 : fq < 220 ? 0.9 : fq < 222 ? 0.86 : 0.84;
}

function drawThumb(c: any, D: DrawingInfo, f: number, cx: number, cy: number, rif: number): void {
  const v = bv(D);
  const enter = f === 222 ? 1 : f === 223 ? 0.25 : f >= 230 ? [0.35, 0.8, 1.4][f - 230] : 0;
  const bob = rif >= 0 ? (rif % 2 ? -10 : 4) : 0;
  const tx = cx - 34 + enter * 190;
  const ty = cy - 16 + bob + enter * 140;
  const ang = rif >= 0 ? -2.95 : -2.45;
  c.save();
  c.translate(tx, ty);
  c.scale(1.4, 1.4);
  c.translate(-tx, -ty);
  const thumb = dens(xf(circlePts(0, 0, 44, 60, 118), { x: tx - Math.cos(ang) * 96, y: ty - Math.sin(ang) * 96, r: ang }), 3);
  fillShape(c, thumb, PAL.hi, { seed: 9250 + v, amp: 1.2, dx: REG.dx, dy: REG.dy });
  inkLoop(c, thumb, { seed: 9255 + v, w: 6, amp: 1.2, heavy: 0.4 });
  const nx = tx - Math.cos(ang) * 38;
  const ny = ty - Math.sin(ang) * 38;
  const nail = dens(xf(circlePts(0, 0, 20, 24, 30), { x: nx, y: ny, r: ang }), 3);
  inkLoop(c, nail, { seed: 9260 + v, w: 3, amp: 1, t0: 3, t1: 6 });
  const kx = tx - Math.cos(ang) * 120;
  const ky = ty - Math.sin(ang) * 120;
  inkStroke(
    c,
    [[kx - Math.sin(ang) * 26, ky + Math.cos(ang) * 26], [kx + Math.cos(ang) * 8, ky + Math.sin(ang) * 8], [kx + Math.sin(ang) * 26, ky - Math.cos(ang) * 26]],
    { seed: 9265 + v, w: 3.5, t0: 8, t1: 8, amp: 1, heavy: 0 }
  );
  c.restore();
}

function drawDesk(
  c: any,
  D: DrawingInfo,
  f: number,
  s: number,
  rif: number,
  part: boolean,
  imgs: CelImages
): void {
  const v = bv(D);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  drawPaper(c, { x: 0, y: 0 }, imgs);
  c.fillStyle = "rgba(28, 22, 19, 0.86)";
  c.fillRect(0, 0, W, H);

  const x0 = PIV[0] - PIV[0] * s;
  const y0 = PIV[1] - PIV[1] * s;
  const w = W * s;
  const h = H * s;

  // Warm underlight glowing around stack in 3 hard cel steps
  ([
    [124, 0.14], [80, 0.24], [44, 0.38],
  ] as [number, number][]).forEach(([m, a], k) => {
    fillShape(c, dens(rectPts(x0 - m, y0 - m * 0.7, w + 2 * m + 18, h + 1.5 * m + 13), 24), `rgba(255,240,180,${a})`, {
      seed: 9170 + k * 3 + v,
      amp: 3,
    });
  });

  // Peg bar taped to the desk
  const by = y0 - 30;
  const bar = dens(rectPts(PIV[0] - 700, by, 1400, 70), 6);
  fillShape(c, bar, "#4a3f38", { seed: 9100 + v, amp: 1 });
  inkLoop(c, bar, { seed: 9110 + v, w: 3.5, amp: 1 });
  inkStroke(c, [[PIV[0] - 680, by + 10], [PIV[0] + 680, by + 10]], {
    seed: 9120 + v, w: 3, t0: 40, t1: 40, min: 0.1, amp: 1, heavy: 0, color: PAL.hi,
  });
  for (const sx of [-1, 1]) {
    const T = dens(xf(rectPts(-46, -24, 92, 48), { x: PIV[0] + sx * 700, y: by + 12, r: sx * 0.12 }), 6);
    fillShape(c, T, "#e9dcc0", { seed: 9125 + v + sx, amp: 1.2 });
    inkLoop(c, T, { seed: 9127 + v + sx, w: 2.5, amp: 1 });
  }

  // Hard cel shadow + 3 stacked sheets beneath
  fillShape(c, dens(rectPts(x0 + 30, y0 + 24, w, h), 20), "rgba(0,0,0,0.42)", { seed: 9130 + v, amp: 1.5 });
  ([
    [18, 13, 0.09], [12, 9, 0.06], [6, 4, 0.03],
  ] as [number, number, number][]).forEach(([dx, dy, dk], k) => {
    c.save();
    c.beginPath();
    c.rect(x0 + dx, y0 + dy, w, h);
    c.clip();
    c.drawImage(imgs.paper, x0 + dx, y0 + dy, w, h);
    c.fillStyle = `rgba(28,22,19,${0.02 + dk})`;
    c.fillRect(x0 + dx, y0 + dy, w, h);
    c.restore();
    c.globalAlpha = 0.55;
    inkLoop(c, dens(rectPts(x0 + dx, y0 + dy, w, h), 10), { seed: 9140 + k * 11 + v, w: 2, amp: 0.8 });
    c.globalAlpha = 1;
  });

  // Render the top sheet into a virtual canvas
  const sheet = makeOffscreen(W, H);
  drawFrame(sheet.ctx, rif >= 0 && !part ? RIFFLE[rif] : f, imgs);

  const ox = rif >= 0 ? (hs(f, 1) - 0.5) * 12 : 0;
  const oy = rif >= 0 ? -6 - 8 * hs(f, 2) : 0;
  const rot = rif >= 0 ? (hs(f, 3) - 0.5) * 0.014 : 0;

  c.save();
  c.translate(PIV[0] + ox, PIV[1] + oy);
  c.rotate(rot);
  c.translate(-PIV[0], -PIV[1]);
  c.drawImage(sheet.cv, 0, 0, W, H, x0, y0, w, h);

  // Subtle light-table warmth + blue col-erase pencil onion skin of two earlier spirit poses
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = "rgba(255, 240, 180, 0.09)";
  c.fillRect(x0, y0, w, h);
  if (!(rif >= 0 && !part)) {
    ([
      [9.135, 8, -4, 0.14],
      [9.25, -5, 7, 0.18],
    ] as [number, number, number, number][]).forEach(([tq, dx, dy, al]) => {
      const Do = drawing(Math.round(tq * FPS));
      c.save();
      c.translate(x0 + dx * s, y0 + dy * s);
      c.scale(s, s);
      c.globalAlpha = al;
      drawSpirit(c, tinySpirit(tq, Do), Do, "#5a7bb5");
      c.restore();
    });
  }
  c.restore();

  c.globalAlpha = 0.6;
  inkLoop(c, dens(rectPts(x0, y0, w, h), 10), { seed: 9150 + v, w: 2.2, amp: 0.8 });
  c.globalAlpha = 1;

  // Acme peg holes
  const hy = y0 + 40 * s;
  const holes: G.Pt[][] = [
    circlePts(PIV[0], hy, 15 * s, 24),
    ...[-1, 1].map((sx) => {
      const cx = PIV[0] + sx * 600 * s;
      const hw = 62 * s;
      const hr = 14 * s;
      const P: [number, number][] = [];
      for (let i = 0; i <= 12; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI;
        P.push([cx + hw + Math.cos(a) * hr, hy + Math.sin(a) * hr]);
      }
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI / 2 + (i / 12) * Math.PI;
        P.push([cx - hw + Math.cos(a) * hr, hy + Math.sin(a) * hr]);
      }
      return P;
    }),
  ];
  holes.forEach((P, k) => {
    const Q = dens(P, 3);
    fillShape(c, Q, "#4a3f38", { seed: 9160 + k + v, amp: 0.6 });
    inkLoop(c, Q, { seed: 9165 + k + v, w: 2.6, amp: 0.6, t0: 3, t1: 6 });
  });

  // Riffle flap
  let tip: [number, number] = [x0 + w, y0 + h];
  if (rif >= 0) {
    const cx = x0 + w, cy = y0 + h;
    const a = [350, 530, 475, 560, 495, 300][rif] * s;
    const b = [250, 380, 340, 405, 358, 214][rif] * s;
    const P1: [number, number] = [cx - a, cy];
    const P2: [number, number] = [cx, cy - b];
    const dx = P2[0] - P1[0], dy = P2[1] - P1[1], L2 = dx * dx + dy * dy;
    const tt = ((cx - P1[0]) * dx + (cy - P1[1]) * dy) / L2;
    const fx = P1[0] + dx * tt, fy = P1[1] + dy * tt;
    const Cf: [number, number] = [lerp(fx, 2 * fx - cx, 0.8), lerp(fy, 2 * fy - cy, 0.8)];
    const Q1: [number, number] = [lerp(P1[0], Cf[0], 0.74) - 10, lerp(P1[1], Cf[1], 0.74) + 6];
    const Q2: [number, number] = [lerp(P2[0], Cf[0], 0.74) + 6, lerp(P2[1], Cf[1], 0.74) - 10];
    tip = [Q2[0] + 8, Q2[1] + 4];
    const bow = (A: [number, number], B: [number, number], k: number): [number, number] => {
      const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      const nx = A[1] - B[1], ny = B[0] - A[0], l = Math.hypot(nx, ny) || 1;
      return [mx + (nx / l) * k, my + (ny / l) * k];
    };
    c.save();
    c.beginPath();
    c.moveTo(P1[0], P1[1]);
    c.lineTo(cx, cy);
    c.lineTo(P2[0], P2[1]);
    c.closePath();
    c.clip();
    if (part) {
      const under = makeOffscreen(W, H);
      drawFrame(under.ctx, RIFFLE[rif], imgs);
      c.drawImage(under.cv, 0, 0, W, H, x0, y0, w, h);
    } else {
      c.drawImage(imgs.paper, x0, y0, w, h);
      c.fillStyle = "rgba(28,22,19,0.06)";
      c.fillRect(x0, y0, w, h);
    }
    c.restore();

    const F = dens([P1, bow(P1, Q1, 16), Q1, bow(Q1, Q2, 12), Q2, bow(Q2, P2, 16), P2], 4);
    c.save();
    c.beginPath();
    c.rect(x0, y0, w, h);
    c.clip();
    fillShape(c, xf(F, { x: 22 * s, y: 18 * s }), "rgba(28,22,19,0.18)", { seed: 9180 + f, amp: 1.2 });
    c.restore();

    fillShape(c, F, "#eadfc6", { seed: 9182 + f, amp: 1.2 });
    fillShape(
      c,
      dens([P1, P2, [lerp(P2[0], Cf[0], 0.18), lerp(P2[1], Cf[1], 0.18)], [lerp(P1[0], Cf[0], 0.18), lerp(P1[1], Cf[1], 0.18)]], 4),
      "rgba(28,22,19,0.1)",
      { seed: 9184 + f, amp: 1 }
    );
    inkLoop(c, F, { seed: 9186 + f, w: 4, amp: 1.2 });
    inkStroke(c, [Q1, bow(Q1, Q2, 12), Q2], { seed: 9188 + f, w: 12, t0: 16, t1: 16, min: 0.3, amp: 1, heavy: 0 });
    c.globalAlpha = 0.45;
    for (let k = 0; k < 3; k++) {
      const u = 0.22 + 0.28 * k;
      const E0: [number, number] = [lerp(Q1[0], Q2[0], u), lerp(Q1[1], Q2[1], u)];
      const l = (60 + 50 * hs(f, k, 7)) * s;
      inkStroke(c, [[E0[0] + 14, E0[1] + 12], [E0[0] + 14 + l * 0.78, E0[1] + 12 + l * 0.62]], {
        seed: 9190 + f * 5 + k, w: 5, t0: 3, t1: 24, min: 0.1, amp: 1, heavy: 0,
      });
    }
    c.globalAlpha = 1;
  }
  c.restore();

  if (f >= 222 && f <= 232) drawThumb(c, D, f, tip[0], tip[1], rif);
}

// ------------------------------------------------------------------ PUBLIC ENTRY
export function renderCelFrame(ctx: any, frameIndex: number, imgs: CelImages): void {
  const f = Math.min(239, Math.max(0, Math.round(frameIndex)));
  const D = drawing(f);
  const sc = pullScale(D.fq);
  if (sc >= 1) {
    drawFrame(ctx, f, imgs);
    return;
  }
  const rif = f >= 224 && f <= 229 ? f - 224 : -1;
  const part = rif === 0 || rif === 5;
  drawDesk(ctx, D, f, sc, rif, part, imgs);
}
