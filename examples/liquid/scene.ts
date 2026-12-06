// 07-liquid — Faithful 1:1 port of the original closed-form choreography (scene.js + engine.js uniform packing).
import cues from "./cues.json";
import wordMetrics from "./word_metrics.json";

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const FY = 872;
export const HOR = 786;
const PI = Math.PI;
const G = 5000;
const NB = 72;
const NS = 20;
const NBUB = 32;

import { clamp, lerp } from "../shared/math";
export { clamp, lerp };
export const inv = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);

export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  const Y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let s = x;
    for (let i = 0; i < 12; i++) {
      const e = X(s) - x;
      if (Math.abs(e) < 1e-7) break;
      if (e > 0) hi = s;
      else lo = s;
      const d = dX(s);
      s = Math.abs(d) > 1e-6 ? s - e / d : (lo + hi) / 2;
      if (s <= lo || s >= hi) s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

export const flung = bezier(0.22, 1, 0.36, 1);
const inOut = bezier(0.65, 0, 0.35, 1);
const easeIn = bezier(0.5, 0, 0.9, 0.4);
const outSoft = bezier(0.33, 0.9, 0.4, 1);
const frontEase = bezier(0.28, 0.55, 0.42, 1);

function springStep(t: number, f = 4, z = 0.3) {
  if (t <= 0) return 0;
  const w = 2 * PI * f;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}

function wob(t: number, f: number, decay: number) {
  return t <= 0 ? 0 : Math.exp(-t / decay) * Math.sin(2 * PI * f * t);
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAM: number[][] = [
  [-0.5, 5.4, 640, 382],
  [0.0, 5.3, 640, 398],
  [0.167, 4.9, 640, 452],
  [0.30, 3.8, 642, 690],
  [0.42, 3.3, 648, 800],
  [0.8, 2.6, 1010, 832],
  [1.2, 2.15, 745, 812],
  [1.7, 1.6, 880, 758],
  [2.4, 1.64, 925, 764],
  [3.05, 1.72, 960, 764],
  [3.6, 1.46, 960, 590],
  [4.0, 1.42, 960, 640],
  [4.6, 1.2, 960, 560],
  [5.0, 1.13, 960, 548],
  [5.9, 1.0, 960, 540],
  [8.0, 1.0, 960, 540],
  [10.0, 1.0, 960, 540],
  [10.5, 1.0, 960, 540],
];

function camAt(t: number): [number, number, number] {
  let i = 1;
  while (i < CAM.length - 2 && t > CAM[i + 1][0]) i++;
  const k0 = CAM[i - 1];
  const k1 = CAM[i];
  const k2 = CAM[i + 1];
  const k3 = CAM[i + 2];
  const u = Math.min(1, Math.max(0, (t - k1[0]) / (k2[0] - k1[0])));
  const u2 = u * u;
  const u3 = u2 * u;
  const out: [number, number, number] = [1, 960, 540];
  for (let c = 1; c < 4; c++) {
    const m1 = ((k2[c] - k0[c]) / (k2[0] - k0[0])) * (k2[0] - k1[0]);
    const m2 = ((k3[c] - k1[c]) / (k3[0] - k1[0])) * (k2[0] - k1[0]);
    out[c - 1] =
      (2 * u3 - 3 * u2 + 1) * k1[c] +
      (u3 - 2 * u2 + u) * m1 +
      (-2 * u3 + 3 * u2) * k2[c] +
      (u3 - u2) * m2;
  }
  return out;
}

export interface BallPrim {
  x: number;
  y: number;
  r: number;
  u: number;
  s?: number;
  a?: number;
  ghost?: boolean;
  amt?: number;
}
export interface SegPrim {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  ra: number;
  rb: number;
  u: number;
}
export interface LetterPrim {
  x: number;
  y: number;
  px: number;
  py: number;
  grow: number;
  u: number;
  sx: number;
  sy: number;
  a: number;
  on: boolean;
  m: number;
  wob: number;
  wph: number;
  ell: [number, number, number, number];
}
export interface SheetPrim {
  on: boolean;
  front: number;
  back: number;
  phase: number;
  amp: number;
  freq: number;
  lean: number;
  u: number;
  dx?: number;
  dy?: number;
  bump?: number;
  bumpC?: number;
  vel?: number;
  bLo?: number;
  bHi?: number;
}

export interface LiquidState {
  t: number;
  frame: number;
  k: number;
  floorY: number;
  horizon: number;
  cam: { zoom: number; px: number; py: number; ox: number; oy: number };
  balls: BallPrim[];
  segs: SegPrim[];
  letters: LetterPrim[];
  overlays: SheetPrim[];
  rip: { x: number; y: number; age: number; amp: number };
  key: { x: number; y: number; glint: number; glintAmp: number };
  bloom: number;
  flash: number;
  spot: number;
  halo: number;
  sw?: [number, number, number, number];
  ring?: [number, number, number, number];
  crown?: [number, number, number, number];
  caus?: number;
  par?: [number, number, number, number];
  lens?: number[];
  bubbles: [number, number, number, number][];
}

function baseState(t: number): LiquidState {
  const emptySheet = (): SheetPrim => ({
    on: false,
    front: 0,
    back: 0,
    phase: 0,
    amp: 0,
    freq: 0,
    lean: 0,
    u: 0,
  });
  return {
    t,
    frame: Math.round(t * FPS),
    k: 0.1,
    floorY: FY,
    horizon: HOR,
    cam: { zoom: 1, px: 960, py: 540, ox: 0, oy: 0 },
    balls: [],
    segs: [],
    letters: [],
    overlays: [emptySheet(), emptySheet(), emptySheet()],
    rip: { x: 0, y: 0, age: 0, amp: 0 },
    key: { x: -0.78, y: -0.95, glint: -9999, glintAmp: 0 },
    bloom: 0.55,
    flash: 0,
    spot: 1,
    halo: 0,
    bubbles: [],
  };
}

function ball(S: LiquidState, x: number, y: number, r: number, u: number, sv = 1, ang = PI / 2) {
  if (r > 0.3) S.balls.push({ x, y, r, u, s: sv, a: ang });
}
function seg(S: LiquidState, ax: number, ay: number, bx: number, by: number, ra: number, rb: number, u: number) {
  if (Math.max(ra, rb) > 0.35) S.segs.push({ ax, ay, bx, by, ra, rb, u });
}

interface Droplet {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  r: number;
  u: number;
  tEmit: number;
  tGrow?: number;
  fy: number;
  tHit: number;
  xHit: number;
  vHit: number;
  melt: boolean;
  owner?: number;
  absorb?: number;
  follow?: ((t: number) => number) | null;
}

function makeDroplet(o: {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  r: number;
  u: number;
  tEmit: number;
  tGrow?: number;
  fy?: number;
  owner?: number;
  melt?: (xHit: number, tHit: number) => boolean;
}): Droplet {
  const fy = o.fy ?? 0;
  const r = o.r * (1 + fy / 180);
  const dy = FY + fy - r - o.y0;
  const tf = (o.vy + Math.sqrt(Math.max(0, o.vy * o.vy + 2 * G * dy))) / G;
  const tHit = o.tEmit + tf;
  const xHit = o.x0 + o.vx * tf;
  const melt = o.melt ? o.melt(xHit, tHit) : false;
  const vHit = -o.vy + G * tf;
  return {
    x0: o.x0,
    y0: o.y0,
    vx: o.vx,
    vy: o.vy,
    r,
    u: o.u,
    tEmit: o.tEmit,
    tGrow: o.tGrow,
    fy,
    tHit,
    xHit,
    vHit,
    melt,
    owner: o.owner,
  };
}

function emitDroplet(S: LiquidState, d: Droplet, t: number) {
  const grow = d.tGrow ?? 0.066;
  if (t < d.tEmit - grow) return;
  let r = d.r;
  if (t < d.tEmit) {
    const k = inv(d.tEmit - grow, d.tEmit, t);
    r *= 0.4 + 0.6 * k;
    ball(S, d.x0, d.y0 + (1 - k) * 10, r, d.u, 1);
    return;
  }
  if (t < d.tHit) {
    const tt = t - d.tEmit;
    const x = d.x0 + d.vx * tt;
    const y = d.y0 - d.vy * tt + 0.5 * G * tt * tt;
    const vx = d.vx;
    const vy = -d.vy + G * tt;
    const sp = Math.hypot(vx, vy);
    const sv = 1 + Math.min(0.45, sp / 5200);
    const ang = Math.atan2(vy, vx);
    ball(S, x, y, r, d.u, sv, ang);
    return;
  }
  const tl = t - d.tHit;
  if (d.melt) {
    r *= 1 - smooth(inv(0, 0.12, tl));
    if (r < 0.5) return;
  }
  if (d.absorb !== undefined && t > d.absorb) {
    r *= 1 - smooth(inv(d.absorb, d.absorb + 0.12, t));
  }
  if (r < 0.5) return;
  const sv = 1.25 + (0.62 - 1.25) * springStep(tl, 7, 0.38);
  let x = d.xHit;
  if (d.follow) x += d.follow(t);
  ball(S, x, FY + d.fy - r * sv + 0.5, r, d.u, sv);
}

// Precompute immutable choreography tables once per worker VM (purely deterministic from seed 20260927)
function buildFilm() {
  const R = rng(20260927);
  const rr = (a: number, b: number) => a + (b - a) * R();

  const drops = [
    { id: "P1", x: 640, r: 56, u: 0.05, tLand: cues.landings[0].t, z: 0.5 },
    { id: "P2", x: 1250, r: 46, u: 0.62, tLand: cues.landings[1].t, z: 0.5 },
    { id: "P3", x: 405, r: 42, u: 0.95, tLand: cues.landings[2].t, z: 0.5 },
    { id: "P4", x: 960, r: 74, u: 0.36, tLand: cues.landings[3].t, z: 0.62 },
  ];
  const SV_PUD = 0.5;
  const svLand = (d: (typeof drops)[0], tl: number) => {
    const s = 1.3 + (SV_PUD - 1.3) * springStep(tl + 1.3 / 30, 6, d.z);
    return s < SV_PUD ? SV_PUD - (SV_PUD - s) * 0.45 : s;
  };

  const TEN_T = 0.27;
  const tendrils = drops.map((d) => {
    const big = d.id === "P4";
    const n = big ? 7 : 5;
    const out: { c: number; ang: number; L: number; tDet: number; rb: number }[] = [];
    for (let k = 0; k < n; k++) {
      const c = (k / (n - 1)) * 2 - 1 + rr(-0.07, 0.07);
      const ang = c * 0.95 + rr(-0.12, 0.12);
      const L = d.r * (0.9 + 0.5 * Math.abs(c)) * rr(0.72, 1.22) * (big ? 1.08 : 1);
      const tDet = 0.07 + rr(0, 1.1 / 30) + 0.02 * Math.abs(c);
      out.push({ c, ang, L, tDet, rb: d.r * rr(0.1, 0.135) * rr(0.6, 1.4) });
    }
    return out;
  });

  function tendrilState(d: (typeof drops)[0], w: (typeof tendrils)[0][0], tl: number) {
    if (tl < 0 || tl > TEN_T) return null;
    const sv = svLand(d, tl);
    const ax = d.r / sv;
    const ay = d.r * sv;
    const cy = FY - ay + 1;
    const bx = d.x + w.c * ax * 0.46;
    const by = cy - ay * Math.sqrt(Math.max(0, 1 - (w.c * 0.46) ** 2)) + ay * 0.45;
    let len = 0;
    let pinch = 0;
    let bead = 0;
    if (tl < w.tDet) {
      const k = inv(0, w.tDet, tl);
      len = w.L * flung(k);
      pinch = smooth(inv(0.45, 1, k));
      bead = 0.55 + 0.45 * k;
    } else {
      const q = 1 - springStep(tl - w.tDet, 5, 0.34);
      len = w.L * 0.62 * (q >= 0 ? q : -0.45 * q) * (1 - smooth(inv(0.17, TEN_T, tl)));
    }
    const dx = Math.sin(w.ang);
    const dy = -Math.cos(w.ang);
    const droop = 0.22 * len * Math.abs(dx);
    const mx = bx + dx * len * 0.5;
    const my = by + dy * len * 0.5 + droop * 0.25;
    const tx = bx + dx * len;
    const ty = by + dy * len + droop;
    const ra = d.r * 0.16 * (1 - 0.3 * Math.abs(w.c));
    const rm = lerp(ra * 0.55, ra * 0.42, pinch);
    const rt = lerp(rm * 0.8, d.r * 0.035, pinch);
    return { bx, by, mx, my, tx, ty, ra, rm, rt, bead: bead * w.rb, len };
  }

  const crown: Droplet[] = [];
  drops.forEach((d, di) => {
    const big = d.id === "P4";
    const melt = (xh: number) => Math.abs(xh - d.x) < (d.r / SV_PUD) * 0.85;
    tendrils[di].forEach((w) => {
      const s = tendrilState(d, w, w.tDet - 1e-4)!;
      const ang = w.ang + rr(-0.21, 0.21);
      const sp = rr(480, 760) * rr(0.75, 1.25) * (big ? 1.15 : 1);
      const x0 = s.tx + Math.sin(w.ang) * w.rb;
      const y0 = s.ty - Math.cos(w.ang) * w.rb;
      const fy = rr(-36, 30);
      const T = (rr(6, 8.5) / 30) * (big ? 1.15 : 1);
      const vy = (0.5 * G * T * T - (FY + fy - w.rb - y0)) / T;
      crown.push(
        makeDroplet({
          x0,
          y0,
          vx: Math.sin(ang) * sp * 1.1,
          vy,
          fy,
          r: w.rb,
          u: d.u + rr(-0.05, 0.05),
          tEmit: d.tLand + w.tDet,
          tGrow: 0.001,
          owner: di,
          melt,
        })
      );
    });
    for (let i = 0; i < (big ? 3 : 2); i++) {
      const side = i % 2 ? 1 : -1;
      crown.push(
        makeDroplet({
          x0: d.x + side * d.r * rr(0.9, 1.4),
          y0: FY - d.r * 0.55,
          vx: side * rr(320, big ? 820 : 640),
          vy: rr(520, big ? 1100 : 900),
          r: rr(3.5, big ? 8 : 6),
          u: d.u + rr(-0.05, 0.05),
          tEmit: d.tLand + 2 / 30 + rr(0, 1 / 30),
          tGrow: 0.03,
          owner: di,
          melt,
          fy: rr(-36, 30),
        })
      );
    }
  });
  {
    const land = crown.filter((c) => !c.melt).sort((a, b) => a.tHit - b.tHit);
    land.forEach((c, i) => {
      for (let j = 0; j < i; j++) {
        const o = land[j];
        if (!o.melt && Math.hypot(c.xHit - o.xHit, c.fy - o.fy) < 15 + c.r + o.r) {
          c.melt = true;
          break;
        }
      }
    });
  }

  // FUSE: hops
  const MX = 960;
  const GH = 5000;
  const TH = 0.34;
  interface HopSpec {
    who: number;
    tc: number;
    side: number;
    tTake: number;
    x0: number;
    x1: number;
    vy: number;
  }
  const hops: HopSpec[] = [
    { who: 0, tc: cues.merges[0], side: 0, tTake: 0, x0: 0, x1: 0, vy: 0 },
    { who: 2, tc: cues.merges[1], side: 0, tTake: 0, x0: 0, x1: 0, vy: 0 },
    { who: 1, tc: cues.merges[2], side: 0, tTake: 0, x0: 0, x1: 0, vy: 0 },
  ];
  hops.forEach((h) => {
    const d = drops[h.who];
    h.side = Math.sign(d.x - MX);
    h.tTake = h.tc - TH;
    h.x0 = d.x;
    h.x1 = MX + h.side * 42;
    h.vy = (GH * TH) / 2 + 60 / TH;
  });
  const hopOf = (i: number) => hops.find((h) => h.who === i)!;
  const mergeK = (i: number, t: number) => {
    const h = hopOf(i);
    return smooth(inv(h.tc - 0.02, h.tc + 0.16, t));
  };
  const massShift = (t: number) => {
    let s = 0;
    for (const h of hops) s += h.side * 20 * wob(t - h.tc, 2.8, 0.22);
    return s;
  };
  const massR = (t: number) => {
    let a = drops[3].r ** 2;
    for (const h of hops) a += drops[h.who].r ** 2 * mergeK(h.who, t);
    return Math.sqrt(a);
  };
  function ghosts(S: LiquidState, t: number, cx: number, cy: number, Rrad: number, sv: number, fade = 1) {
    hops.forEach((h, j) => {
      const k = smooth(inv(h.tc + 0.02, h.tc + 0.3, t)) * fade;
      if (k <= 0.01) return;
      const a = j * 2.1 + 1.5 * (t - h.tc) + h.side * 0.9;
      const rg = Math.min(drops[h.who].r * 0.9, Rrad * 0.62);
      const gx = cx + (Math.cos(a) * 0.40 * Rrad) / sv;
      const gy = cy + Math.sin(a) * 0.34 * Rrad * sv;
      S.balls.push({
        x: gx,
        y: gy,
        r: rg,
        u: drops[h.who].u,
        s: 1.7,
        a: a + PI / 2,
        ghost: true,
        amt: 0.85 * k,
      });
    });
  }
  const hLow = (h: HopSpec) => ({ ...h, vy: h.vy * 0.8 });
  function hopPos(h: HopSpec, r: number, tt: number) {
    const yb = FY - r * 0.92;
    const yl = FY - 50;
    const x = lerp(h.x0, h.x1, tt / TH);
    const y = yb - h.vy * tt + 0.5 * GH * tt * tt + (yl - yb) * (tt / TH);
    const vx = (h.x1 - h.x0) / TH;
    const vy = -h.vy + GH * tt + (yl - yb) / TH;
    return { x, y, vx, vy };
  }
  crown.forEach((c) => {
    if (c.melt) return;
    const i = c.owner!;
    const d = drops[i];
    const tA = i === 3 ? cues.leap - 0.3 : hopOf(i).tTake - 0.14;
    c.follow = (t: number) =>
      (d.x + Math.sign(c.xHit - d.x) * d.r * 1.2 - c.xHit) * flung(inv(tA, tA + 0.16, t));
    c.absorb = tA + 0.1;
    if (Math.abs(c.xHit - d.x) > 420) {
      c.follow = null;
      c.absorb = 99;
    }
  });
  const sat = { tSnap: hopOf(1).tTake + 0.13 };

  // LEAP
  const tLeap = cues.leap;
  const tApex = cues.apex;
  const tImpact = 4.0;
  const GL = 3750;
  const vLeap = GL * (tApex - tLeap);
  const massRLeap = 118;
  const heroR = 132;
  const leapY0 = FY - massRLeap;
  const sphereY = (t: number) => {
    const tt = t - tLeap;
    return leapY0 - vLeap * tt + 0.5 * GL * tt * tt;
  };
  const tThread = cues.thread_snap;
  const remR = 36;

  const spray: { x0: number; y0: number; vx: number; vy: number; r: number; u: number; t0: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    spray.push({
      x0: MX + side * rr(40, 260),
      y0: FY - rr(30, 90),
      vx: side * rr(80, 700),
      vy: rr(1500, 2700),
      r: rr(9, 26),
      u: rr(0.2, 0.9),
      t0: tImpact + rr(1, 3) / 30,
    });
  }

  // FLOOD
  const mkDir = (dx: number): [number, number] => {
    const l = Math.hypot(dx, 1);
    return [dx / l, -1 / l];
  };
  const dir = mkDir(0.42);
  const aOf = (x: number, y: number) => x * dir[0] + y * dir[1];
  function makeSheet(
    delay: number,
    rdelay: number,
    u: number,
    amp: number,
    freq: number,
    ph0: number,
    lean: number,
    dx?: number,
    dur = 0.46
  ) {
    const d = dx === undefined ? dir : mkDir(dx);
    const A = (x: number, y: number) => x * d[0] + y * d[1];
    const B = (x: number, y: number) => -d[1] * x + d[0] * y;
    const vis = [
      [220, 260],
      [1700, 260],
      [220, 1040],
      [1700, 1040],
    ];
    const all = [
      [-40, -80],
      [1960, -80],
      [-40, 1200],
      [1960, 1200],
    ];
    const aStart = Math.min(...vis.map(([x, y]) => A(x, y))) - 60;
    const aImp = A(MX, FY - 20);
    const aEnd = Math.max(...all.map(([x, y]) => A(x, y))) + 330;
    const aLow = Math.min(...all.map(([x, y]) => A(x, y))) - 400;
    const bs = all.map(([x, y]) => B(x, y));
    const bLo = Math.min(...bs) + 150;
    const bHi = Math.max(...bs) - 150;
    const bump0 = Math.max(380, aImp - aStart + 170);
    const bumpC = B(MX, FY);
    const t0 = tImpact + 0.035 + delay;
    const t1 = t0 + dur;
    const r0 = cues.reveal_start + rdelay;
    const r1 = r0 + 0.6;
    const frontAt = (t: number) =>
      lerp(aStart, aEnd, frontEase(inv(t0, t1, t))) + 700 * smooth(inv(t1, t1 + 0.3, t));
    const backAt = (t: number) => lerp(aLow, aEnd + 260, inOut(inv(r0, r1, t)));
    const bumpAt = (t: number) =>
      bump0 * smooth(inv(t0 - 0.01, t0 + 0.13, t)) * (1 - smooth(inv(t0 + 0.1, t0 + 0.45, t)));
    return (t: number): SheetPrim => {
      if (t < t0 || t > r1 + 0.02) {
        return { on: false, front: 0, back: 0, phase: 0, amp: 0, freq: 0, lean: 0, u };
      }
      const front = frontAt(t);
      const back = backAt(t);
      const bump = bumpAt(t);
      const vel =
        Math.max(
          Math.abs(frontAt(t + 1 / 60) - frontAt(t - 1 / 60)) +
            Math.abs(bumpAt(t + 1 / 60) - bumpAt(t - 1 / 60)),
          Math.abs(backAt(t + 1 / 60) - backAt(t - 1 / 60))
        ) *
          0.5 +
        6;
      return {
        on: true,
        front,
        back,
        phase: ph0 + t * 5.2,
        amp,
        freq,
        lean,
        u,
        dx: d[0],
        dy: d[1],
        bump,
        bumpC,
        vel,
        bLo,
        bHi,
      };
    };
  }
  const sheetV = makeSheet(0.0, 0.14, 0.9, 80, 0.0115, 0.3, 0.02, 0.42, 0.62);
  const sheetO = makeSheet(0.07, 0.07, 0.06, 85, 0.0102, 2.1, -0.03, -0.55);
  const sheetP = makeSheet(0.14, 0.0, 0.46, 90, 0.0125, 4.4, 0.04, 0.3);

  const lead: { delay: number; u: number; bf: number; ahead: number; r: number; ph: number }[] = [];
  (
    [
      [0.0, 0.88],
      [0.1, 0.08],
      [0.2, 0.48],
    ] as const
  ).forEach(([delay, u]) => {
    for (let i = 0; i < 7; i++) {
      lead.push({
        delay,
        u: u + rr(-0.05, 0.05),
        bf: rr(0.02, 0.98),
        ahead: rr(60, 220),
        r: rr(8, 22),
        ph: rr(0, 6),
      });
    }
  });

  // LOGO
  const L = wordMetrics.letters;
  const letterU = [0.04, 0.26, 0.5, 0.86];
  const tSnap = cues.logo_snap;

  const clusters = L.map((l, i) => {
    const w = l.bbox[2] - l.bbox[0];
    const h = l.bbox[3] - l.bbox[1];
    const cx = (l.bbox[0] + l.bbox[2]) / 2;
    const cy = i === 1 || i === 2 ? (l.bbox[1] + l.bbox[3]) / 2 : wordMetrics.baseY - 100;
    const main = [74, 52, 64, 64][i];
    return {
      i,
      cx,
      cy: i === 3 ? cy + 10 : cy,
      u: letterU[i],
      parts: [
        { dx: 0, dy: 0, r: main, sx: rr(-70, 70), sy: rr(-60, 20) },
        { dx: rr(-0.3, 0.3) * w, dy: -h * 0.28, r: main * 0.46, sx: rr(-120, 120), sy: rr(-150, -60) },
        { dx: rr(-0.3, 0.3) * w, dy: h * 0.22, r: main * 0.36, sx: rr(-120, 120), sy: rr(-40, 60) },
      ],
      tFree: 0,
    };
  });
  clusters.forEach((c) => {
    const aTop = aOf(c.cx, c.cy - c.parts[0].r) + 150;
    for (let tt = cues.reveal_start; tt < cues.reveal_start + 1.2; tt += 1 / 240) {
      const sh = sheetV(tt);
      if (sh.on && sh.back > aTop) {
        c.tFree = tt;
        break;
      }
    }
    if (!c.tFree) c.tFree = cues.reveal_start + 0.6;
  });

  const massY = wordMetrics.baseY - 100;
  const SLOT = 0.55;
  const slotX = L.map((l) => 960 + (l.sx0 - 960) * SLOT);
  const MASS = { hx: 104, vy: 60 };
  const hxP = slotX.map(
    (x, i) => 0.5 * Math.min(i > 0 ? x - slotX[i - 1] : 1e9, i < 3 ? slotX[i + 1] - x : 1e9) * 0.96
  );
  const vyP = MASS.vy * 1.18;

  const snapDrops: Droplet[] = [];
  for (let i = 0; i < 15; i++) {
    const li = i % 4;
    const side = li < 2 ? (R() < 0.8 ? -1 : 1) : R() < 0.8 ? 1 : -1;
    const x0 = lerp(L[li].bbox[0], L[li].bbox[2], rr(0.15, 0.85));
    const y0 = massY + rr(-60, 70);
    const r = rr(4, 11);
    const T = rr(8, 14) / 30;
    const dy = FY - r - y0;
    const vy = (0.5 * G * T * T - dy) / T;
    snapDrops.push(
      makeDroplet({
        x0,
        y0,
        vx: side * rr(260, 980),
        vy,
        r,
        u: letterU[li],
        tEmit: tSnap + rr(1, 2.2) / 30,
        tGrow: 0.03,
        melt: () => true,
        fy: rr(-4, 22),
      })
    );
  }

  const bridges = wordMetrics.bridges;
  const dripSpots = wordMetrics.dripSpots;
  const hero = {
    x: wordMetrics.heroSpot.x,
    y: wordMetrics.heroSpot.y,
    rMax: 25,
    tLand: cues.drip_land,
    ySnap: wordMetrics.heroSpot.y + 78,
    vSnap: 240,
    tSnap: 0,
    tStart: 0,
  };
  {
    const dy = FY - hero.rMax * 1.1 - hero.ySnap;
    const tf = (-hero.vSnap + Math.sqrt(hero.vSnap ** 2 + 2 * G * dy)) / G;
    hero.tSnap = hero.tLand - tf;
    hero.tStart = hero.tSnap - 0.85;
  }

  const splat: Droplet[] = [];
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    splat.push(
      makeDroplet({
        x0: hero.x + side * rr(10, 30),
        y0: FY - 10,
        vx: side * rr(120, 330),
        vy: rr(260, 520),
        r: rr(3, 5.5),
        u: 0.84,
        tEmit: hero.tLand + 2 / 30,
        tGrow: 0.05,
      })
    );
  }

  const floodBub: { x: number; y0: number; sp: number; r: number; t0: number; dur: number; wob: number; wf: number; ph: number }[] = [];
  for (let i = 0; i < 30; i++) {
    floodBub.push({
      x: rr(260, 1660),
      y0: rr(560, 1120),
      sp: rr(240, 520),
      r: rr(1.6, 4.6),
      t0: rr(4.14, 4.62),
      dur: rr(0.45, 0.8),
      wob: rr(3, 10),
      wf: rr(8, 16),
      ph: rr(0, 6),
    });
  }

  const bubbles: { li: number; x: number; y0: number; y1: number; sp: number; r: number; ph: number; t0: number; wob: number; wf: number }[] = [];
  wordMetrics.bubbleCols.forEach((cols, li) => {
    for (let j = 0; j < 7 && cols.length > 0; j++) {
      const c = cols[Math.floor(R() * cols.length)];
      bubbles.push({
        li,
        x: c[0],
        y0: c[1] - 4,
        y1: c[2] + 10,
        sp: rr(38, 62),
        r: rr(3.4, 7.2),
        ph: R(),
        t0: tSnap + 0.35 + rr(0, 0.9),
        wob: rr(1.5, 3.5),
        wf: rr(5, 9),
      });
    }
  });

  const KICKS = [7.2, 7.4, 8.0];
  const JELLY_HITS: [number, number, number][] = [
    [7.2, 0.07, 1],
    [7.6, 0.035, 1],
    [8.0, 0.05, 1],
    [8.4, 0.045, -1],
    [8.8, 0.03, 1],
    [9.2, 0.018, 1],
  ];

  return function film(t: number): LiquidState {
    const S = baseState(t);

    // Camera
    const cz = camAt(t);
    let punch = 0.016 * wob(t - tImpact, 3.0, 0.2);
    drops.forEach((d, i) => {
      punch += (i === 3 ? 0.022 : 0.013) * wob(t - d.tLand, 3.2, 0.16);
    });
    let zmul = 1;
    if (t >= tSnap) {
      const ts = t - tSnap;
      zmul =
        ts < 2 / 30
          ? lerp(1, 1.07, outSoft(ts * 15))
          : ts < 14 / 30
            ? lerp(1.07, 1.02, inOut(inv(2 / 30, 14 / 30, ts)))
            : 1.02;
      zmul += 0.045 * (0.5 - 0.5 * Math.cos(PI * inv(tSnap + 14 / 30, 10.0, t)));
    }
    S.cam = {
      zoom: cz[0] * (1 + punch) * zmul,
      px: cz[1],
      py: cz[2] - 60 * (zmul - 1),
      ox: 0,
      oy: 0,
    };

    // Goo sharpness
    S.k = 0.1;
    if (t > 5.2) S.k = lerp(0.062, 0.105, smooth(inv(tSnap, tSnap + 0.2, t)));
    if (t > 5.2 && t < 5.9) S.k = lerp(0.1, 0.062, smooth(inv(5.2, 5.9, t)));

    // POUR (P1)
    const P1 = drops[0];
    const tPS = cues.pour_snap;
    const pourGeo = (tt: number) => {
      const bottom = 454 + 45 * tt + 2500 * tt * tt;
      const v = 45 + 5000 * tt;
      const neckPull = tt < tPS ? Math.pow(tt / tPS, 1.6) : 0;
      const sv = 1 + 0.26 * clamp(v / 2045) + 0.16 * neckPull;
      const cy = bottom - P1.r * sv;
      const top = cy - P1.r * sv * 0.82;
      return { bottom, v, neckPull, sv, cy, top, pinchY: top - 34 - 30 * neckPull };
    };
    if (t < P1.tLand) {
      const bottom = 454 + 45 * t + 2500 * t * t;
      const v = 45 + 5000 * t;
      const neckPull = t < tPS ? Math.pow(t / tPS, 1.6) : 0;
      const sv = 1 + 0.26 * clamp(v / 2045) + 0.16 * neckPull;
      const cy = bottom - P1.r * sv;
      ball(S, P1.x, cy, P1.r, P1.u, sv);
      const wb = wordMetrics.bbox;
      const ww = wb[2] - wb[0];
      S.lens = [
        P1.x,
        cy,
        P1.r / sv,
        P1.r * sv,
        (wb[0] + wb[2]) / 2 - wordMetrics.offX,
        (wb[1] + wb[3]) / 2 - wordMetrics.offY,
        ww / 0.92,
        0.72 * (1 - smooth(inv(0.25, 0.35, t))),
      ];
      if (t < tPS) {
        const top = cy - P1.r * sv * 0.82;
        const pinchY = top - 34 - 30 * neckPull;
        seg(S, P1.x, -90, P1.x, pinchY, 25, lerp(8, 1.2, neckPull), P1.u + 0.02);
        seg(S, P1.x, pinchY, P1.x, top + 8, lerp(8, 1.2, neckPull), lerp(16, 12, neckPull), P1.u);
      } else {
        const k = springStep(t - tPS, 7, 0.45);
        const top = cy - P1.r * sv * 0.8;
        const len = 42 * (1 - k);
        if (len > 1) seg(S, P1.x, top - len, P1.x, top + 6, 3.5 * (1 - k) + 1, 13, P1.u);
        ball(S, P1.x, top - len, 5 * (1 - k * 0.8), P1.u);
      }
    }
    if (t >= tPS && t < 1.4) {
      const endSnap = pourGeo(tPS - 1e-4).pinchY;
      const k = springStep(t - tPS, 5.5, 0.32);
      const end = endSnap - 58 * k - 1500 * easeIn(inv(0.34, 1.2, t));
      if (end > -80) {
        seg(S, P1.x, -90, P1.x, end, 25 - 6 * inv(0.3, 1.2, t), 7 + 3 * k, P1.u + 0.02);
        ball(S, P1.x, end, 9 + 3 * k, P1.u + 0.02);
      }
    }

    // DROPS falling, landing, hopping
    drops.forEach((d, i) => {
      if (i === 0 && t < d.tLand) return;
      if (t < d.tLand) {
        const tau = d.tLand - t;
        const vL = 2500;
        const Gd = 4200;
        if (tau > 0.52) return;
        const bottom = FY - vL * tau + 0.5 * Gd * tau * tau;
        const v = vL - Gd * tau;
        const sv = 1 + 0.30 * clamp(v / vL);
        const cy = bottom - d.r * sv;
        ball(S, d.x, cy, d.r, d.u, sv);
        const lag = 0.03 * v;
        ball(S, d.x, cy - d.r * sv * 0.9 - lag, d.r * 0.32, d.u, 1.3);
        seg(S, d.x, cy - d.r * 0.3, d.x, cy - d.r * sv * 0.9 - lag, d.r * 0.5, d.r * 0.18, d.u);
        return;
      }
      if (t >= 4.0) return;
      const tl = t - d.tLand;
      tendrils[i].forEach((w) => {
        const a = tendrilState(d, w, tl);
        if (!a || a.len < 1) return;
        seg(S, a.bx, a.by, a.mx, a.my, a.ra, a.rm, d.u);
        seg(S, a.mx, a.my, a.tx, a.ty, a.rm, a.rt, d.u);
        if (a.bead > 0.5) {
          ball(
            S,
            a.tx + Math.sin(w.ang) * a.bead * 0.8,
            a.ty - Math.cos(w.ang) * a.bead * 0.8,
            a.bead,
            d.u,
            1.12,
            w.ang - PI / 2
          );
        }
      });
      if (i === 3) {
        if (t > tLeap - 0.25) return;
        const r = massR(t);
        let sv = svLand(d, tl);
        for (const h of hops) sv += 0.16 * wob(t - h.tc, 3.6, 0.2);
        ball(S, MX + massShift(t), FY - r * sv + 1.0, r, d.u, sv);
        ghosts(S, t, MX + massShift(t), FY - r * sv + 1.0, r, sv);
        return;
      }
      const h = hopOf(i);
      const r = d.r;
      const emitHopper = (rs: number, delay: number, uOff: number) => {
        const tt = t - delay - h.tTake;
        const rr_ = r * rs;
        if (tt < -0.1) {
          if (rs < 1) return;
          const sv = svLand(d, tl);
          ball(S, h.x0, FY - rr_ * sv + 1, rr_, d.u, sv);
          return;
        }
        if (tt < 0) {
          const k = inv(-0.1, 0, tt);
          const sv = lerp(rs < 1 ? 0.62 : SV_PUD, 0.40, smooth(k));
          const x = rs < 1 ? h.x0 - h.side * r * 1.25 : h.x0 + h.side * 8 * k;
          ball(S, x, FY - rr_ * sv + 1, rr_, d.u + uOff, sv);
          return;
        }
        if (tt < TH) {
          const P = hopPos(rs < 1 ? hLow(h) : h, rr_, tt);
          const sp = Math.hypot(P.vx, P.vy);
          let sv = 1 + 0.26 * Math.min(1, sp / 1400) + 0.35 * Math.exp(-tt / 0.05);
          sv = lerp(sv, 0.74, smooth(inv(TH - 0.06, TH, tt)));
          ball(S, P.x, P.y, rr_, d.u + uOff, sv, Math.atan2(P.vy, P.vx));
          if (tt < 0.09 && rs === 1) {
            const k = tt / 0.09;
            seg(
              S,
              h.x0,
              FY - 6,
              lerp(h.x0, P.x, 0.5),
              lerp(FY - 6, P.y, 0.5),
              lerp(rr_ * 0.5, 8, k),
              lerp(rr_ * 0.4, 0.6, k),
              d.u
            );
          }
          return;
        }
        const tm = t - delay - h.tc;
        const k = smooth(inv(0, 0.15, tm));
        const ks = smooth(inv(0, 0.05, tm));
        const kd = smooth(inv(0.0, 0.15, tm));
        const P = hopPos(rs < 1 ? hLow(h) : h, rr_, TH);
        const x = lerp(P.x, MX + massShift(t), k * 0.8);
        const y = lerp(P.y + rr_ * 0.35 * ks, FY - massR(t) * 0.42, kd);
        const rm = rr_ * Math.sqrt(Math.max(0, 1 - k));
        ball(S, x, y, rm, d.u + uOff, lerp(0.74, 0.55, ks) * (1 - 0.1 * k));
        if (rs === 1 && tm > 0.02 && tm < 0.2) {
          const kb = inv(0.02, 0.2, tm);
          ball(
            S,
            lerp(P.x, MX - h.side * 90, kb) + massShift(t),
            P.y + rr_ * 0.45 + 6 * kb,
            rr_ * 0.55 * Math.sin(PI * kb),
            d.u + uOff,
            0.7
          );
        }
      };
      emitHopper(1, 0, 0);
      emitHopper(0.27, 0.17, 0.03);
      if (i === 1) {
        const tt = t - h.tTake;
        if (tt > 0 && tt < 0.4) {
          const P = hopPos(h, r, Math.min(tt, TH));
          const bx = h.x0 - h.side * r * 1.25;
          const by = FY - r * 0.34 * 0.5;
          if (t < sat.tSnap) {
            const k = inv(h.tTake, sat.tSnap, t);
            const mx = lerp(bx, P.x, 0.5);
            const my = lerp(by, P.y, 0.5) + 10;
            const rm = lerp(6, 0.6, Math.pow(k, 0.8));
            seg(S, bx, by, mx, my, 7, rm, d.u + 0.03);
            seg(S, mx, my, P.x + h.side * r * 0.3, P.y + r * 0.3, rm, 10, d.u);
          } else {
            const k = springStep(t - sat.tSnap, 7, 0.4);
            const f = 0.45 * (1 - k);
            if (f > 0.02) {
              seg(S, bx, by, lerp(bx, P.x, f), lerp(by, P.y, f), 6, 2.5, d.u + 0.03);
              seg(S, P.x, P.y + r * 0.4, lerp(P.x, bx, f), lerp(P.y, by, f), 9, 2.5, d.u);
            }
          }
        }
      }
    });

    crown.forEach((c) => {
      if (t < 4.05) emitDroplet(S, c, t);
    });

    // LEAP
    if (t >= tLeap - 0.25 && t < tImpact + 0.3) {
      const u = 0.36;
      if (t < tLeap) {
        const k = inOut(inv(tLeap - 0.25, tLeap - 0.07, t));
        let sv = lerp(SV_PUD, 0.86, k);
        sv = lerp(sv, 0.55, smooth(inv(tLeap - 0.08, tLeap, t)));
        const r = lerp(massR(t), massRLeap, k);
        ball(S, MX, FY - r * sv + 1, r, u, sv);
        ghosts(S, t, MX, FY - r * sv + 1, r, sv);
      } else if (t < tImpact) {
        const tt = t - tLeap;
        const y = sphereY(t);
        const r = lerp(massRLeap, heroR, smooth(inv(tLeap, tApex, t)));
        let sv =
          1 +
          0.36 * Math.exp(-tt / 0.12) * Math.cos(tt * 18) +
          0.10 * wob(tt - 0.08, 3.4, 0.35) +
          0.14 * smooth(inv(tApex + 0.1, tImpact, t));
        sv +=
          0.05 *
          Math.sin(2 * PI * 3 * (t - tApex)) *
          smooth(inv(tApex - 0.35, tApex - 0.12, t)) *
          (1 - smooth(inv(tApex + 0.2, tApex + 0.32, t)));
        S.sw = [
          MX,
          y,
          r * 1.02,
          0.82 * smooth(inv(tLeap + 0.04, tLeap + 0.3, t)) * (1 - smooth(inv(tImpact - 0.03, tImpact + 0.02, t))),
        ];
        ball(S, MX, y, r, u, sv);
        ghosts(S, t, MX, y, r * 0.95, sv);
        const wa = 0.5 + 0.5 * Math.exp(-tt / 0.4);
        for (let j = 0; j < 3; j++) {
          const ang = j * 2.1 + tt * (1.6 + j * 0.4);
          ball(S, MX + Math.cos(ang) * r * 0.55, y + Math.sin(ang) * r * 0.55, r * 0.42 * wa, u + 0.04 * (j - 1), 1);
        }
        const remSv = 0.5 + 0.25 * wob(t - tThread, 6, 0.2);
        const remR2 = remR * (1 - smooth(inv(tImpact - 0.08, tImpact, t)));
        ball(S, MX, FY - remR2 * remSv + 1, remR2, u + 0.05, remSv);
        const sb = y + r * sv * 0.85;
        const rt = FY - remR2 * remSv * 1.6;
        if (t < tThread) {
          const k = inv(tLeap, tThread, t);
          const my = lerp(sb, rt, 0.55);
          const rm = lerp(14, 0.7, Math.pow(k, 0.9));
          seg(S, MX, sb - 10, MX, my, lerp(38, 16, k), rm, u);
          seg(S, MX, my, MX, rt + 6, rm, lerp(22, 12, k), u + 0.04);
        } else {
          const k = springStep(t - tThread, 6.5, 0.36);
          const up = (rt - sb) * 0.45 * (1 - k);
          if (up > 2) {
            seg(S, MX, sb - 8, MX, sb + up, 14, 3, u);
            seg(S, MX, rt - up, MX, rt + 6, 3, 12, u + 0.04);
            ball(S, MX, rt - up, 4, u + 0.04);
          }
        }
      } else {
        const tl = t - tImpact;
        const sv = 1.15 + (0.3 - 1.15) * springStep(tl, 5, 0.5);
        const drain = 1 - smooth(inv(0.05, 0.19, tl));
        if (drain > 0.02) {
          ball(S, MX, FY - heroR * sv * drain, heroR * (1 + 0.3 * smooth(inv(0, 0.2, tl))) * drain, 0.4, sv);
        }
      }
    }

    spray.forEach((d) => {
      if (t < d.t0 || t > 5.0) return;
      const tt = t - d.t0;
      const x = d.x0 + d.vx * tt;
      const y = d.y0 - d.vy * tt + 0.5 * G * tt * tt;
      const vy = -d.vy + G * tt;
      const r = d.r * smooth(inv(0, 0.05, tt));
      ball(S, x, y, r, d.u, 1 + Math.min(0.5, Math.hypot(d.vx, vy) / 5000), Math.atan2(vy, d.vx));
    });

    // FLOOD
    const shV = sheetV(t);
    const shO = sheetO(t);
    const shP = sheetP(t);
    S.overlays = [shV, shO, shP];
    lead.forEach((d) => {
      const sh = d.delay === 0 ? shV : d.delay < 0.15 ? shO : shP;
      if (!sh.on) return;
      const t0 = tImpact - 0.03 + d.delay;
      const tt = t - t0;
      if (tt < 0.05 || tt > 0.6) return;
      const b = lerp(sh.bLo!, sh.bHi!, d.bf);
      const ahead = d.ahead * Math.sin(PI * inv(0.05, 0.6, tt));
      const a = sh.front + ahead + 60;
      const x = a * sh.dx! - b * sh.dy!;
      const y = a * sh.dy! + b * sh.dx!;
      ball(S, x, y, d.r * Math.sin(PI * inv(0.05, 0.6, tt)), d.u, 1.35, Math.atan2(sh.dy!, sh.dx!));
    });

    // LOGO BLOBS
    if (t > 4.12 && t < tSnap) {
      const fk = inOut(inv(tSnap - 0.3, tSnap - 1 / 30, t));
      const squat = smooth(inv(tSnap - 0.2, tSnap - 1 / 30, t));
      clusters.forEach((c) => {
        const tFree = c.tFree;
        const gk = flung(inv(tFree - 0.05, tSnap - 0.2, t));
        const squeeze = smooth(inv(tSnap - 0.22, tSnap - 0.02, t));
        c.parts.forEach((p, j) => {
          const lagk = flung(inv(tFree - 0.05 + j * 0.08, tSnap - 0.2 + j * 0.03, t));
          const k = j === 0 ? gk : lagk;
          let x = c.cx + lerp(p.sx + p.dx, p.dx * 0.25, k);
          let y = c.cy + lerp(p.sy + p.dy, p.dy * 0.25, k);
          const tug = t < tFree ? 1 : 0;
          const reb = t >= tFree ? wob(t - tFree, 3.2, 0.22) : 0;
          y += -30 * tug * inv(tFree - 0.3, tFree, t) - 22 * reb;
          let r = p.r;
          if (t < tFree) {
            r *= shV.on ? smooth(inv(0, 220, shV.front - aOf(c.cx, c.cy))) : 0;
            const pre = 1 - smooth(inv(4.12, tFree, t));
            x += (p.sx * 1.3 + (c.i - 1.5) * 70) * pre;
            y += 190 * pre;
          }
          let sv = 1 + 0.35 * tug * inv(tFree - 0.3, tFree, t) - 0.18 * reb - 0.16 * squeeze;
          if (fk > 0) {
            const hx0 = r / sv;
            const vy0 = r * sv;
            const tx = slotX[c.i] + (j ? p.dx * 0.1 : 0);
            const ty = massY;
            x = lerp(x, tx, fk);
            y = lerp(y, ty, fk);
            let hx = j ? hx0 * (1 - fk) : lerp(hx0, MASS.hx * (1 + 0.06 * squat), fk);
            let vy = j ? vy0 * (1 - fk) : lerp(vy0, MASS.vy * (1 - 0.15 * squat), fk);
            const pn = inOut(inv(tSnap - 3.5 / 30, tSnap - 0.6 / 30, t));
            if (!j && pn > 0) {
              hx = lerp(hx, hxP[c.i], pn);
              vy = lerp(vy, vyP, pn);
            }
            if (hx < 0.5) return;
            r = Math.sqrt(hx * vy);
            sv = Math.sqrt(vy / hx);
          }
          ball(S, x, y, r, c.u, sv);
          if (j === 0 && t < tFree + 0.02 && t > tFree - 0.35 && shV.on) {
            const k2 = inv(tFree - 0.35, tFree, t);
            const topY = y - r * sv * 0.8;
            const edgeY = topY - lerp(20, 130, k2);
            const rm = lerp(18, 0.6, Math.pow(k2, 0.8));
            seg(S, x, topY + 6, x + 4, (topY + edgeY) / 2, lerp(26, 12, k2), rm, c.u);
            seg(S, x + 4, (topY + edgeY) / 2, x + 6, edgeY - 40, rm, lerp(30, 16, k2), 0.85);
          }
        });
      });
    }

    // LETTERS ("drop")
    if (t >= tSnap) {
      const ts = t - tSnap;
      const pos: { x: number; y: number; gs: number }[] = [];
      L.forEach((l, i) => {
        const tl = ts;
        const m = clamp((ts * 30 - 0.6 * i + 1.5) / 2);
        const P = tl > 0 ? springStep(tl, 4, 0.35) : 0;
        const x = 960 + (l.sx0 - 960) * lerp(SLOT, 1, P);
        const gs = lerp(SLOT, 1, P <= 1 ? P : 1 + 0.25 * (P - 1));
        const sq = m * smooth(clamp((P - 0.95) / 0.36));
        let jelly = 0;
        for (const [tk, ak, dk] of JELLY_HITS) {
          jelly += ak * wob(t - tk - (dk > 0 ? i : 3 - i) * 0.04, 3.4, 0.22);
        }
        const breathe = 0.025 * Math.sin(2 * PI * 0.7 * (t - 6.9) - (i * PI) / 2) * smooth(inv(6.9, 7.6, t));
        const sxJ = 1 + 0.12 * sq + jelly + breathe;
        const syJ = 1 - 0.08 * sq + breathe - jelly * 0.6;
        const dy = tl > 0 ? -18 * (1 - springStep(tl, 3.4, 0.45)) * m : 0;
        const gooWob = 3.2 * Math.exp(-Math.max(0, tl) / 0.35) + 0.9 + 0.5 * smooth(inv(6.9, 7.5, t));
        const yc = massY + (l.sy0 - massY) * gs + dy;
        const y = yc + (1 - syJ) * (l.bbox[3] - l.sy0) * 0.9 * gs;
        pos.push({ x, y: yc, gs });
        S.letters.push({
          x,
          y,
          px: l.px,
          py: l.py,
          grow: 3 * (1 - smooth(inv(0, 0.15, Math.max(0, tl)))),
          u: letterU[i],
          sx: gs * sxJ,
          sy: gs * syJ,
          a: tl > 0 ? 0.012 * wob(tl, 2.4, 0.4) * (i % 2 ? 1 : -1) : 0,
          on: true,
          m: Math.max(1e-3, m),
          wob: gooWob,
          wph: t * 7.0 + i * 1.7,
          ell: [x, massY + dy, hxP[i] * (1 + 0.4 * m), vyP * (1 + 0.4 * m)],
        });
      });

      bridges.forEach((br) => {
        const Pa = pos[br.i];
        const Pb = pos[br.j];
        const la = L[br.i];
        const lb = L[br.j];
        const A = [Pa.x + (br.xa - la.sx0) * Pa.gs, Pa.y + (br.y - la.sy0) * Pa.gs];
        const B = [Pb.x + (br.xb - lb.sx0) * Pb.gs, Pb.y + (br.y - lb.sy0) * Pb.gs];
        const tBr = tSnap + (br.i + 0.5) / 30;
        if (t < tBr) {
          const k = inv(tSnap, tBr, t);
          const rm = lerp(br.r * 0.85, 1.0, Math.pow(k, 0.6));
          const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 6 * k];
          const ra = br.r * 1.1 * Pa.gs;
          seg(S, A[0], A[1], M[0], M[1], ra, rm, letterU[br.i]);
          seg(S, M[0], M[1], B[0], B[1], rm, ra, letterU[br.j]);
        } else if (t < tBr + 0.3) {
          const tt = t - tBr;
          const k = springStep(tt, 7, 0.35);
          const half = [(B[0] - A[0]) / 2, (B[1] - A[1]) / 2];
          const ra = br.r * (1 - 0.5 * smooth(inv(0, 0.25, tt)));
          seg(S, A[0], A[1], A[0] + half[0] * (1 - k) * 0.8, A[1] + half[1] * (1 - k) + 6, ra, 2.5 + 3 * (1 - k), letterU[br.i]);
          seg(S, B[0], B[1], B[0] - half[0] * (1 - k) * 0.8, B[1] - half[1] * (1 - k) + 6, ra, 2.5 + 3 * (1 - k), letterU[br.j]);
        }
      });
      snapDrops.forEach((d) => emitDroplet(S, d, t));
    }

    // Hanging drips
    dripSpots.forEach((d) => {
      if (t < d.t0) return;
      const k = outSoft(inv(d.t0, 10.2, t));
      const len = d.len * k;
      const r = d.r * (0.4 + 0.6 * smooth(inv(d.t0, d.t0 + 0.6, t)));
      const sway = 1.5 * Math.sin(t * 3 + d.li);
      if (len + r < 3) return;
      seg(S, d.x, d.y - 8, d.x + sway * 0.5, d.y + len, r * 1.25, r * 0.55, letterU[d.li]);
      ball(S, d.x + sway, d.y + len + r * 0.35, r * (0.6 + 0.4 * k), letterU[d.li], 1.12);
    });

    // Hero drip from p descender
    if (t > hero.tStart) {
      const u = letterU[3];
      if (t < hero.tSnap) {
        const k = inv(hero.tStart, hero.tSnap, t);
        const kk = easeIn(k);
        const by = lerp(hero.y + 8, hero.ySnap, kk);
        const br = hero.rMax * (0.35 + 0.65 * smooth(inv(0, 0.55, k)));
        const neckY = lerp(hero.y + 6, by - br * 0.9, 0.5);
        const rn = lerp(16, 2.2, Math.pow(inv(0.35, 1, k), 1.2));
        seg(S, hero.x, hero.y - 10, hero.x, neckY, 22, rn, u);
        seg(S, hero.x, neckY, hero.x, by - br * 0.5, rn, br * 0.7, u);
        ball(S, hero.x, by, br, u, 1 + 0.18 * kk);
      } else if (t < hero.tLand) {
        const tt = t - hero.tSnap;
        const y = hero.ySnap + hero.vSnap * tt + 0.5 * G * tt * tt;
        const v = hero.vSnap + G * tt;
        const sv = 1.12 + 0.2 * clamp(v / 1400);
        ball(S, hero.x, y, hero.rMax, u, sv);
        const k = springStep(tt, 8, 0.45);
        const len = 30 * (1 - k);
        if (len > 1) seg(S, hero.x, y - hero.rMax * sv - len, hero.x, y - hero.rMax * 0.6, 2, 8, u);
      } else {
        const tl = t - hero.tLand;
        const sv = 1.3 + (0.42 - 1.3) * springStep(tl, 5.5, 0.4);
        const r = hero.rMax * (1 + 0.1 * smooth(inv(0, 0.3, tl)));
        ball(S, hero.x, FY - r * sv + 0.5, r, u, sv);
        S.rip = { x: hero.x, y: FY, age: tl, amp: 1 };
      }
      if (t >= hero.tSnap && t < hero.tSnap + 0.6) {
        const k = springStep(t - hero.tSnap, 6, 0.33);
        const len = 40 * (1 - k) + 3;
        seg(S, hero.x, hero.y - 10, hero.x, hero.y + len, 18, 4 + 3 * (1 - k), u);
      }
    }
    splat.forEach((d) => emitDroplet(S, d, t));

    // Lighting, glints, rings, crown, caustics, parallax, exposure flash
    const g2 = inv(9.0, 9.0 + 10 / 30, t);
    const glint1 = t > cues.glint - 0.1 && t < cues.glint + 0.8;
    const kd = smooth(inv(6.9, 10.0, t));
    S.key = {
      x: -0.78 + 0.06 * Math.sin(t * 0.6) + 0.30 * kd,
      y: -0.95 + 0.12 * kd,
      glint: glint1
        ? lerp(-900, 1700, inOut(inv(cues.glint - 0.1, cues.glint + 0.75, t)))
        : lerp(-300, 1900, inOut(g2)),
      glintAmp: glint1 ? 1 : g2 > 0 && g2 < 1 ? 2.2 * Math.sin(PI * g2) : 0,
    };
    {
      const f = (t - tSnap) * 30;
      if (f >= 0 && f < 2.5) {
        S.key.glint = lerp(-200, 1300, f / 2.5);
        S.key.glintAmp = 2.8 * (1 - (0.5 * f) / 2.5);
      }
    }
    const gA = inv(3.72, 3.72 + 6 / 30, t);
    if (gA > 0 && gA < 1) {
      S.key.glint = 0.8 * MX - 0.6 * sphereY(t) + lerp(-300, 300, inOut(gA));
      S.key.glintAmp = 2.4 * Math.sin(PI * gA);
    }
    S.bloom = 0.55 + 0.45 * Math.exp(-Math.max(0, t - tSnap) / 0.25) * (t > tSnap ? 1 : 0);
    const gap = smooth(inv(tSnap - 0.2, tSnap - 1 / 30, t)) * (t < tSnap ? 1 : 0);
    S.spot = 1.0 - 0.55 * gap;
    if (t >= tSnap) S.spot = 1.12 + 0.45 * Math.exp(-(t - tSnap) / 0.15);
    {
      const tr = t - tSnap;
      if (tr >= 0 && tr < 0.6) {
        const ur = inv(0, 10 / 30, tr);
        const kr = 1 - (1 - ur) * (1 - ur);
        S.ring = [960, massY + 10, 40 + 1360 * kr, 0.62 * (1 - 0.45 * kr) * (1 - smooth(inv(5 / 30, 12 / 30, tr)))];
        const kc = flung(inv(0, 3 / 30, tr));
        const fc = smooth(inv(3 / 30, 9 / 30, tr));
        if (tr < 9 / 30) {
          S.crown = [960, massY - 30, 350 * kc * (1 - 0.6 * fc), (1 - fc) * smooth(inv(0, 1 / 30, tr))];
        }
      }
      const ek = 0.5 - 0.5 * Math.cos(PI * inv(6.6, 10.0, t));
      S.caus =
        smooth(inv(6.55, 7.2, t)) *
        (1 + (t > cues.drip_land ? 1.6 * Math.exp(-(t - cues.drip_land) / 0.45) : 0));
      S.par = [
        8 * ek,
        -5 * ek,
        80 * Math.sin((2 * PI * (t - 6.6)) / 3.0) * smooth(inv(6.6, 7.4, t)),
        18 * Math.sin((2 * PI * (t - 6.6)) / 4.0) * smooth(inv(6.6, 7.4, t)),
      ];
    }
    for (const kt of KICKS) {
      S.spot += 0.14 * Math.exp(-Math.max(0, t - kt) / 0.14) * (t >= kt ? 1 : 0);
    }
    S.flash = -0.8 * gap;
    if (t >= tSnap) {
      const f = (t - tSnap) * 30;
      S.flash = f < 1 ? 0.9 : f < 2 ? 0.65 : 0.65 * (1 - smooth(inv(2, 8, f)));
    }

    // Bubbles
    S.bubbles = [];
    bubbles.forEach((b) => {
      if (t < b.t0) return;
      const len = b.y0 - b.y1;
      const per = len / b.sp + 0.25;
      const ph = ((t - b.t0) / per + b.ph) % 1;
      const k = (ph * per * b.sp) / len;
      if (k > 1) return;
      const l = S.letters[b.li];
      if (!l) return;
      const y = lerp(b.y0, b.y1, k) + (l.y - L[b.li].sy0);
      const x = b.x + b.wob * Math.sin((t - b.t0) * b.wf + b.ph * 6);
      const a = smooth(inv(0, 0.12, k)) * (1 - smooth(inv(0.88, 1, k))) * smooth(inv(b.t0, b.t0 + 0.3, t));
      S.bubbles.push([x, y, b.r * (0.8 + 0.4 * k), a]);
    });
    floodBub.forEach((b) => {
      const tt = t - b.t0;
      if (tt < 0 || tt > b.dur) return;
      const y = b.y0 - b.sp * tt - 160 * tt * tt;
      const x = b.x + b.wob * Math.sin(tt * b.wf + b.ph);
      if (S.bubbles.length < NBUB) {
        S.bubbles.push([x, y, b.r * (1 + 0.5 * tt), smooth(inv(0, 0.06, tt)) * (1 - smooth(inv(b.dur - 0.12, b.dur, tt)))]);
      }
    });
    S.halo = t >= tSnap ? smooth(inv(tSnap, tSnap + 0.08, t)) * (0.55 + 0.45 * Math.exp(-(t - tSnap) / 0.3)) : 0;
    return S;
  };
}

export const liquidFilmState = buildFilm();

export function packLiquidUniforms(S: LiquidState): Record<string, any> {
  const bufB = new Array<number>(NB * 4).fill(0);
  const bufBX = new Array<number>(NB * 4).fill(0);
  const nb = Math.min(NB, S.balls.length);
  for (let i = 0; i < nb; i++) {
    const b = S.balls[i];
    const o = i * 4;
    bufB[o] = b.x;
    bufB[o + 1] = b.y;
    bufB[o + 2] = Math.max(0.01, b.r);
    bufB[o + 3] = b.u;
    bufBX[o] = b.s || 1;
    bufBX[o + 1] = b.a || 0;
    bufBX[o + 2] = b.ghost ? 1 : 0;
    bufBX[o + 3] = b.amt ?? 1;
  }

  const bufS = new Array<number>(NS * 4).fill(0);
  const bufSX = new Array<number>(NS * 4).fill(0);
  const ns = Math.min(NS, S.segs.length);
  for (let i = 0; i < ns; i++) {
    const s = S.segs[i];
    const o = i * 4;
    bufS[o] = s.ax;
    bufS[o + 1] = s.ay;
    bufS[o + 2] = s.bx;
    bufS[o + 3] = s.by;
    bufSX[o] = s.ra;
    bufSX[o + 1] = s.rb;
    bufSX[o + 2] = s.u;
    bufSX[o + 3] = 0;
  }

  const bufL = new Array<number>(16).fill(0);
  const bufLX = new Array<number>(16).fill(0);
  const bufLM = new Array<number>(16).fill(0);
  const bufLP = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) {
    const l = S.letters[i];
    if (!l) continue;
    const o = i * 4;
    bufL[o] = l.x;
    bufL[o + 1] = l.y;
    bufL[o + 2] = l.grow;
    bufL[o + 3] = l.u;
    bufLX[o] = l.sx;
    bufLX[o + 1] = l.sy;
    bufLX[o + 2] = l.a || 0;
    bufLX[o + 3] = l.on ? l.m : 0;
    bufLM[o] = l.ell[0];
    bufLM[o + 1] = l.ell[1];
    bufLM[o + 2] = l.ell[2];
    bufLM[o + 3] = l.ell[3];
    bufLP[o] = l.px;
    bufLP[o + 1] = l.py;
    bufLP[o + 2] = l.wob || 0;
    bufLP[o + 3] = l.wph || 0;
  }

  const bufOv = new Array<number>(12).fill(0);
  const bufOvA = new Array<number>(12).fill(0);
  const bufOvB = new Array<number>(12).fill(0);
  const ovV = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const ov = S.overlays[i];
    const o = i * 4;
    bufOv[o] = ov.front;
    bufOv[o + 1] = ov.back;
    bufOv[o + 2] = ov.phase;
    bufOv[o + 3] = ov.on ? 1 : 0;
    bufOvA[o] = ov.amp;
    bufOvA[o + 1] = ov.freq;
    bufOvA[o + 2] = ov.lean;
    bufOvA[o + 3] = ov.u;
    bufOvB[o] = ov.dx ?? 1;
    bufOvB[o + 1] = ov.dy ?? 0;
    bufOvB[o + 2] = ov.bump || 0;
    bufOvB[o + 3] = ov.bumpC || 0;
    ovV[i] = ov.vel || 0;
  }

  const bufBub = new Array<number>(NBUB * 4).fill(0);
  const nbub = Math.min(NBUB, S.bubbles.length);
  for (let i = 0; i < nbub; i++) {
    const b = S.bubbles[i];
    const o = i * 4;
    bufBub[o] = b[0];
    bufBub[o + 1] = b[1];
    bufBub[o + 2] = b[2];
    bufBub[o + 3] = b[3];
  }

  const ln = S.lens || [0, 0, 1, 1, 0, 0, 1, 0];
  const sw = S.sw || [0, 0, 1, 0];
  const ring = S.ring || [0, 0, 0, 0];
  const crown = S.crown || [0, 0, 0, 0];
  const par = S.par || [0, 0, 0, 0];

  return {
    Res: [W, H],
    Time: S.t,
    Cam: [S.cam.zoom, S.cam.px, S.cam.py, 0],
    Cam2: [S.cam.ox, S.cam.oy],
    K: S.k,
    NB: nb,
    B: bufB,
    BX: bufBX,
    NS: ns,
    S: bufS,
    SX: bufSX,
    L: bufL,
    LX: bufLX,
    LM: bufLM,
    LP: bufLP,
    Ov: bufOv,
    OvA: bufOvA,
    OvB: bufOvB,
    OvV: ovV,
    FloorY: S.floorY,
    Horizon: S.horizon,
    Rip: [S.rip.x, S.rip.y, S.rip.age, S.rip.amp],
    Sw: sw,
    Key: [S.key.x, S.key.y, S.key.glint, S.key.glintAmp],
    Spot: [S.spot, S.halo],
    Ring: ring,
    Crown: crown,
    Caus: S.caus || 0,
    Par: par,
    Bub: bufBub,
    NBub: nbub,
    Mbw: 0.025,
    Lens: [ln[0], ln[1], ln[2], ln[3]],
    Lens2: [ln[4], ln[5], ln[6], ln[7]],
    Frame: S.frame,
    BloomAmt: S.bloom,
    Flash: S.flash,
    SdRange: [wordMetrics.sdMin, wordMetrics.sdSpan],
  };
}
