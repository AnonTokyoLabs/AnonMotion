// 12-aurora-glass — Faithful 1:1 choreography & math (camera, aurora blobs, 3D cards, Liquid Glass lens, wordmark).
import { vec2, vec3, vec4, type Vec2, type Vec3, type Vec4 } from "@anonmotion/shader";
import cues from "./cues.json";
import envData from "./out/env.json";

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const F = 2000;
export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;

import { clamp, lerp } from "../shared/math";
export { clamp, lerp };
export const inv = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
export const eSine = (t: number) => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;
export const eOutSine = (t: number) => Math.sin((clamp(t) * Math.PI) / 2);
export const eOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const eOutQuint = (t: number) => 1 - Math.pow(1 - clamp(t), 5);
export const eInOutCubic = (t: number) => {
  const c = clamp(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
export const seg = (t: number, a: number, b: number, e = eSine) => e(inv(a, b, t));
export const riseA = (t: number, t0: number, dur = 0.75) => {
  const k = inv(t0, t0 + dur, t);
  return { a: eSine(k), dy: 8 * (1 - eOutCubic(k)) };
};

interface HermiteKey {
  t: number;
  v: number[];
  m?: number[];
  s?: number;
}

function hermite(rawKeys: HermiteKey[]) {
  const keys = rawKeys.map((k) => ({ ...k, v: k.v.slice(), m: k.m ? k.m.slice() : undefined }));
  const n = keys.length;
  keys.forEach((k, i) => {
    if (k.m) return;
    if (i === 0 || i === n - 1) {
      k.m = k.v.map(() => 0);
      return;
    }
    const a = keys[i - 1];
    const b = keys[i + 1];
    const s = k.s ?? 1;
    k.m = k.v.map((_, j) => (s * (b.v[j] - a.v[j])) / (b.t - a.t));
  });
  return (t: number) => {
    if (t <= keys[0].t) return keys[0].v.slice();
    if (t >= keys[n - 1].t) return keys[n - 1].v.slice();
    let i = 0;
    while (t > keys[i + 1].t) i++;
    const a = keys[i];
    const b = keys[i + 1];
    const h = b.t - a.t;
    const s = (t - a.t) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    return a.v.map((_, j) => h00 * a.v[j] + h10 * h * a.m![j] + h01 * b.v[j] + h11 * h * b.m![j]);
  };
}

function keysS(list: [number, number][], ease = eSine) {
  return (t: number) => {
    if (t <= list[0][0]) return list[0][1];
    for (let i = 0; i < list.length - 1; i++) {
      const [t0, v0] = list[i];
      const [t1, v1] = list[i + 1];
      if (t <= t1) return lerp(v0, v1, ease(inv(t0, t1, t)));
    }
    return list[list.length - 1][1];
  };
}

function rotM(rx: number, ry: number, rz: number) {
  const a = rx * D2R;
  const b = ry * D2R;
  const c = rz * D2R;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const cc = Math.cos(c);
  const sc = Math.sin(c);
  const Rx = [
    [1, 0, 0],
    [0, ca, -sa],
    [0, sa, ca],
  ];
  const Ry = [
    [cb, 0, sb],
    [0, 1, 0],
    [-sb, 0, cb],
  ];
  const Rz = [
    [cc, -sc, 0],
    [sc, cc, 0],
    [0, 0, 1],
  ];
  const mul = (A: number[][], B: number[][]) =>
    A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const M = mul(Rz, mul(Ry, Rx));
  return {
    U: [M[0][0], M[1][0], M[2][0]] as [number, number, number],
    V: [M[0][1], M[1][1], M[2][1]] as [number, number, number],
    N: [M[0][2], M[1][2], M[2][2]] as [number, number, number],
  };
}

// Camera dolly (exact match to main.js)
const HOOK = { p0: [200, -120, 900], drift: [-20, 8, -24], t1: 0.5, t2: 2.8 };
const LAYOUT = [10, 40, 300];
const camK = hermite([
  { t: HOOK.t2, v: LAYOUT, m: [0, 0, 0] },
  { t: 3.4, v: [-16, 36, 350] },
  { t: 5.05, v: [-50, 170, 690], m: [0, 0, 0] },
  { t: 5.95, v: [10, 30, 560], m: [0, 0, 40] },
  { t: 6.6, v: [6, 26, 612], m: [0, 0, 15] },
  { t: 7.3, v: [20, 12, 607] },
  { t: 8.6, v: [18, 0, 602] },
  { t: 10.6, v: [6, -8, 617] },
]);

export function camera(t: number) {
  if (t < HOOK.t2) {
    const d = HOOK.drift;
    const a = HOOK.p0;
    const pa = a.map((v, j) => v + d[j] * Math.min(t, HOOK.t1));
    if (t <= HOOK.t1) return { x: pa[0], y: pa[1], z: pa[2] };
    const e = eSine(inv(HOOK.t1, HOOK.t2, t));
    const Db = F - pa[2];
    const DL = F - LAYOUT[2];
    const D = Math.exp(lerp(Math.log(Db), Math.log(DL), e));
    const w = (D - Db) / (DL - Db);
    const k = (t - HOOK.t1) * (1 - e);
    return {
      x: lerp(pa[0], LAYOUT[0], w) + d[0] * k,
      y: lerp(pa[1], LAYOUT[1], w) + d[1] * k,
      z: F - D + d[2] * k,
    };
  }
  const v = camK(t);
  return { x: v[0], y: v[1], z: v[2] };
}

export function camO(cam: { x: number; y: number; z: number }): [number, number, number] {
  return [960 + cam.x, 540 + cam.y, -F + cam.z];
}

export function project(P: number[], O: number[]): [number, number, number] {
  const dz = P[2] - O[2];
  return [960 + (F * (P[0] - O[0])) / dz, 540 + (F * (P[1] - O[1])) / dz, F / dz];
}

// Palette & Aurora blobs
const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];
export const PAL = {
  base: "#040312",
  violet: "#7050FF",
  blue: "#2F46F2",
  cyan: "#34CFF0",
  magenta: "#B653F0",
  indigo: "#3320A8",
  periwinkle: "#8C8CFF",
};

function loopBezier(pts: [number, number][], period: number, phase: number) {
  const n = pts.length;
  return (t: number): [number, number] => {
    const u = ((((t / period + phase) % 1) + 1) % 1) * n;
    const i = Math.floor(u);
    const s = u - i;
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    const a = 1 - s;
    return [
      a * a * a * p1[0] + 3 * a * a * s * c1[0] + 3 * a * s * s * c2[0] + s * s * s * p2[0],
      a * a * a * p1[1] + 3 * a * a * s * c1[1] + 3 * a * s * s * c2[1] + s * s * s * p2[1],
    ];
  };
}

export const BLOBS = [
  { col: hex(PAL.violet), rx: 470, ry: 300, ang: 18, i: 1.15, path: loopBezier([[600, 300], [780, 240], [840, 420], [560, 460]], 30, 0.05) },
  { col: hex(PAL.magenta), rx: 400, ry: 230, ang: -28, i: 0.9, path: loopBezier([[1560, 170], [1720, 330], [1380, 360], [1300, 130]], 34, 0.6) },
  { col: hex(PAL.cyan), rx: 360, ry: 260, ang: 32, i: 1.0, path: loopBezier([[1500, 860], [1320, 700], [1160, 660], [1420, 980]], 26, 0.12) },
  { col: hex(PAL.blue), rx: 500, ry: 250, ang: -8, i: 0.95, path: loopBezier([[820, 880], [560, 800], [700, 980], [1060, 920]], 36, 0.5) },
  { col: hex(PAL.indigo), rx: 560, ry: 380, ang: 0, i: 0.32, path: loopBezier([[1020, 540], [1160, 470], [1080, 640], [880, 600]], 40, 0.3) },
  { col: hex(PAL.periwinkle), rx: 240, ry: 170, ang: 10, i: 0.45, path: loopBezier([[1180, 420], [1060, 520], [900, 560], [1120, 360]], 24, 0.1) },
  { col: hex("#3036D8"), rx: 460, ry: 210, ang: -6, i: 0.55, path: loopBezier([[1180, 1090], [1320, 1040], [1060, 1010], [980, 1080]], 32, 0.2) },
];

// Loudness envelope from out/env.json (100 Hz)
export function envAt(t: number): number {
  const v = envData.v;
  const rate = envData.rate || 100;
  const idx = t * rate;
  const a = Math.floor(idx);
  const f = idx - a;
  const x0 = v[clamp(a, 0, v.length - 1)];
  const x1 = v[clamp(a + 1, 0, v.length - 1)];
  return lerp(x0, x1, f);
}

// Card definitions & kinematics
export const TOG = { x: 440 - 32 - 80, y: 92 - 22.5, w: 80, h: 45 };
export const KNOB_R = 18.75;

export function toggleP(t: number) {
  return eInOutCubic(inv(cues.toggle_on, cues.toggle_on + 0.42, t));
}

export function knobLocal(t: number): [number, number] {
  const p = toggleP(t);
  const x = TOG.x + TOG.h / 2 + p * (TOG.w - TOG.h);
  return [x - 220, TOG.y + TOG.h / 2 - 125];
}

export function knobVis(t: number) {
  const press = seg(t, cues.knob_press - 0.12, cues.knob_press + 0.1);
  const glass = seg(t, cues.knob_glass - 0.07, cues.knob_glass + 0.08);
  const back = seg(t, 5.5, 5.85);
  return { a: 1 - glass + glass * back, s: 1 + 0.14 * press * (1 - back) };
}

const exitA = hermite([
  { t: 6.92, v: [0], m: [0] },
  { t: cues.a_hold[0], v: [0.22], m: [0.08] },
  { t: cues.a_hold[1], v: [0.27], m: [0.25] },
  { t: 7.98, v: [0.52], m: [2.0] },
  { t: 8.4, v: [1.0], m: [0] },
]);

export interface CardDef {
  id: "A" | "B" | "C";
  w: number;
  h: number;
  r: number;
  base: [number, number, number];
  rot: [number, number, number];
  tin: number;
  tout: number;
  pdur: number;
  exitFn?: (t: number) => number;
  fade?: [number, number];
  dfT?: [number, number];
  cA?: [number, number, number];
  drift: [number, number, number];
  prot: [number, number];
  gd: number;
  ph: number;
}

export const CARDS: CardDef[] = [
  {
    id: "A",
    w: 660,
    h: 470,
    r: 42,
    base: [1090, 500, 0],
    rot: [2, 6.5, 0],
    tin: cues.cardA_in,
    tout: 6.92,
    pdur: 1.5,
    exitFn: (t) => exitA(t)[0],
    fade: [cues.a_clear - 0.03, cues.a_clear + 0.45],
    dfT: [7.8, 8.2],
    cA: [6.9, 7.35, 1.0],
    drift: [920, -30, -560],
    prot: [2, -16],
    gd: 0.0,
    ph: 0.0,
  },
  {
    id: "B",
    w: 400,
    h: 200,
    r: 38,
    base: [752, 292, 230],
    rot: [4, -10, 0],
    tin: cues.cardB_in,
    tout: cues.part[0],
    pdur: 1.65,
    drift: [-640, -400, -520],
    prot: [-8, 14],
    gd: 0.22,
    ph: 1.7,
  },
  {
    id: "C",
    w: 440,
    h: 250,
    r: 40,
    base: [652, 800, -120],
    rot: [-4, -9, 0],
    tin: cues.cardC_in,
    tout: cues.part[1],
    pdur: 1.65,
    drift: [-440, 330, -460],
    prot: [10, 14],
    gd: 0.14,
    ph: 3.1,
  },
];

export interface CardState {
  C: [number, number, number];
  U: [number, number, number];
  V: [number, number, number];
  N: [number, number, number];
  op: number;
  contentA: number;
  frost: number;
  defocus: number;
  part: number;
  glint: [number, number];
  edge: number;
  catchL: [number, number];
  sheen: number;
  thin: number;
}

export function cardState(c: CardDef, t: number, lens: LensState | null): CardState {
  const k = inv(c.tin, c.tin + 1.9, t);
  const e = eOutQuint(k);
  const kp = inv(c.tout, c.tout + c.pdur, t);
  const eo = c.exitFn ? c.exitFn(t) : eInOutCubic(kp);
  const tau = Math.max(0, t - c.tin);
  const tilt = 20 * Math.exp(-3.2 * tau) * Math.cos(3.6 * tau);
  const fl = [
    Math.sin((TAU * t) / 5.4 + c.ph) * 5,
    Math.sin((TAU * t) / 6.3 + c.ph * 1.3) * 0.9,
    Math.sin((TAU * t) / 7.7 + c.ph * 0.7) * 1.1,
  ];
  let x = c.base[0] + c.drift[0] * eo;
  let y = c.base[1] + 70 * (1 - e) + fl[0] + c.drift[1] * eo;
  let z = c.base[2] + 560 * (1 - e) + c.drift[2] * eo;
  let rx = c.rot[0] + (k > 0 ? tilt : 20) + fl[1] + c.prot[0] * eo;
  let ry = c.rot[1] + fl[2] + c.prot[1] * eo;

  const yaw = lerp(8, 0, eOutCubic(inv(-0.8, 5.6, t))) - 2.5 * eSine(inv(5.6, 10.5, t));
  const pitch = lerp(-4, 0, eOutCubic(inv(-0.8, 5.6, t)));
  {
    const cy = Math.cos(yaw * D2R);
    const sy = Math.sin(yaw * D2R);
    const cp = Math.cos(pitch * D2R);
    const sp = Math.sin(pitch * D2R);
    const dx = x - 960;
    const dy = y - 540;
    const dz = z - 80;
    const nx = cy * dx + sy * dz;
    let nz = -sy * dx + cy * dz;
    const ny = cp * dy - sp * nz;
    nz = sp * dy + cp * nz;
    x = 960 + nx;
    y = 540 + ny;
    z = 80 + nz;
    ry += yaw;
    rx -= pitch;
  }

  if (lens && lens.on > 0) {
    const dx = (lens.c[0] - x) / (c.w * 0.5);
    const dy = (lens.c[1] - y) / (c.h * 0.5);
    const infl = Math.exp(-(dx * dx + dy * dy) * 0.5) * lens.on * seg(t, 5.5, 6.0);
    ry += -2.2 * dx * infl;
    rx += 2.2 * dy * infl;
  }

  const fd = c.fade || [c.tout + c.pdur * 0.82, c.tout + c.pdur];
  const op = eSine(inv(c.tin, c.tin + 0.8, t)) * (1 - seg(t, fd[0], fd[1]));
  const ca = c.cA || [c.tout - 0.05, c.tout + 0.7, 0.75];
  const contentA = 1 - ca[2] * eSine(inv(ca[0], ca[1], t));
  const dfk = c.dfT ? eSine(inv(c.dfT[0], c.dfT[1], t)) : eSine(inv(c.tout, c.tout + c.pdur * 0.7, t));

  let glint: [number, number] = [0, 0];
  const g1 = inv(c.tin + 0.3, c.tin + 1.7, t);
  const g2 = inv(cues.drop + 0.05 + c.gd, cues.drop + 1.05 + c.gd, t);
  if (g1 > 0 && g1 < 1) glint = [lerp(-1.9, 1.9, eSine(g1)), 0.11 * Math.sin(Math.PI * g1)];
  else if (g2 > 0 && g2 < 1) glint = [lerp(-1.9, 1.9, eSine(g2)), 0.085 * Math.sin(Math.PI * g2)];

  const defocus = 0.5 + 16 * dfk;
  const R = rotM(rx, ry, 0);
  const edge = c.id === "A" ? 1 + 0.25 * seg(t, 0.0, 0.4) * (1 - seg(t, 1.3, 2.1)) : 1;
  const kc = inv(0.05, 0.5, t);
  const catchL: [number, number] =
    c.id === "A" && kc > 0 && kc < 1
      ? [lerp(-90, c.r * 1.5708 + 80, eSine(kc)), Math.sin(Math.PI * kc)]
      : [0, 0];
  const thin = c.id === "A" ? seg(t, 6.95, 7.4) * (1 - seg(t, 7.9, 8.2)) : 0;

  return {
    C: [x, y, z],
    ...R,
    op,
    contentA,
    frost: 1,
    defocus,
    part: eo,
    glint,
    edge,
    catchL,
    sheen: -0.7 + 1.2 * inv(-1, 10, t) + (rx - c.rot[0]) * 0.07 + (ry - c.rot[1]) * 0.05,
    thin,
  };
}

export function cardLocalScreen(ci: number, t: number, lx: number, ly: number): [number, number, number] {
  const st = cardState(CARDS[ci], t, null);
  const Pw = [0, 1, 2].map((i) => st.C[i] + st.U[i] * lx + st.V[i] * ly);
  return project(Pw, camO(camera(t)));
}

export function knobScreen(t: number): [number, number, number] {
  const [lx, ly] = knobLocal(t);
  return cardLocalScreen(2, t, lx, ly);
}

// Wordmark layout ("Aurora", light 178px; glass ring replaces the "o")
export const WORD = "Aurora";
export const WORD_SIZE = 178;
export const WORD_BASE = 596;
export const WC_Y = 590;

// Exact precomputed optical glyph positions for "Aurora" (178px light sans, centred on x=960)
// Matches Sora 200 178px tracking 4px + optical kerning around the glass "o"
export const LETTER_ADV = [118, 102, 64, 100, 66, 100];
const WORD_TOTAL = LETTER_ADV.reduce((a, b) => a + b, 0) + 4 * 5;
const WX0 = 960 - WORD_TOTAL / 2;
const KERN = [8, 0, 0, 0, 4, 4];
export const LETTER_X: number[] = (() => {
  const xs: number[] = [];
  let acc = 0;
  for (let i = 0; i < WORD.length; i++) {
    xs.push(WX0 + acc + KERN[i] - (KERN[0] + KERN[5]) / 2);
    acc += LETTER_ADV[i] + 4;
  }
  return xs;
})();

// Centre & radius of the glass "o" (optically seated on x-height & baseline of 178px light sans)
export const O_CX = LETTER_X[3] + LETTER_ADV[3] * 0.48;
export const O_CY = WORD_BASE - 42;
export const O_R = 45.5;

export const LETTER_T: (number | null)[] = [0.3, 0.15, 0.0, null, 0.02, 0.17].map((d) =>
  d === null ? null : cues.word + d
);
export const LETTER_CATCH = [...WORD].map((_, i) => {
  const d = Math.hypot(LETTER_X[i] + LETTER_ADV[i] / 2 - O_CX, WORD_BASE - 60 - O_CY);
  return cues.wave + ((0.9 * Math.asin(Math.min(1, d / 700))) * 2) / Math.PI;
});

export function wordScale(t: number) {
  return 1 + 0.022 * eSine(inv(7.2, 10.4, t));
}

// Liquid Glass lens choreography (exact match to main.js)
const KN_T = cues.bead;
const SETTLE = cues.orb_settle;
const beadRise = hermite([
  { t: KN_T, v: [0, 0], m: [150, -6] },
  { t: 5.1, v: [42, -5] },
  { t: cues.snap, v: [100, -12] },
  { t: 6.0, v: [170, -190] },
]);
const G0 = [-150, 36];
const G1 = [-40, 40];
const glideA = hermite([
  { t: 5.3, v: [G0[0] - 70, G0[1] + 40] },
  { t: 5.95, v: G0 },
  { t: cues.lens_free, v: G1 },
]);

function lensOnUI(t: number): [number, number] {
  if (t <= KN_T) {
    const k = knobScreen(t);
    return [k[0], k[1]];
  }
  const [kx, ky] = knobLocal(t);
  const r = beadRise(t);
  const pc = cardLocalScreen(2, t, kx + r[0], ky + r[1]);
  const g = glideA(t);
  const pa = cardLocalScreen(0, t, g[0], g[1]);
  const w = eSine(inv(5.3, 5.95, t));
  return [lerp(pc[0], pa[0], w), lerp(pc[1], pa[1], w)];
}

const T_FREE = cues.lens_free;
const P_FREE = lensOnUI(T_FREE);
const V_FREE = (() => {
  const a = lensOnUI(T_FREE - 0.01);
  return [(P_FREE[0] - a[0]) / 0.01, (P_FREE[1] - a[1]) / 0.01];
})();
const lensFree = hermite([
  { t: T_FREE, v: P_FREE, m: V_FREE },
  { t: SETTLE, v: [O_CX, O_CY], m: [0, 0] },
]);
const lensHX = keysS(
  [
    [5.95, 200],
    [6.45, 224],
    [T_FREE, 190],
    [7.7, 112],
    [SETTLE, O_R],
  ],
  eSine
);
const lensHY = keysS(
  [
    [5.95, 110],
    [6.45, 122],
    [T_FREE, 106],
    [7.7, 88],
    [SETTLE, O_R],
  ],
  eSine
);
const lensMag = keysS(
  [
    [4.62, 1.0],
    [5.1, 1.14],
    [6.0, 1.36],
    [7.0, 1.32],
    [7.6, 1.26],
    [SETTLE, 1.2],
  ],
  eSine
);

export function lensCentreRaw(t: number): [number, number] {
  const r = t < T_FREE ? lensOnUI(t) : lensFree(t);
  return [r[0], r[1]];
}

function lensStretch(t: number): [number, number] {
  const t0 = 4.9;
  const dt = 1 / 120;
  let sx = 0;
  let sy = 0;
  let vx = 0;
  let vy = 0;
  const w = TAU * 2.0;
  const z = 0.3;
  const n = Math.max(0, Math.floor((t - t0) / dt));
  let prev = lensCentreRaw(t0);
  for (let i = 1; i <= n; i++) {
    const tt = t0 + i * dt;
    const cur = lensCentreRaw(tt);
    const tvx = ((cur[0] - prev[0]) / dt) * 0.00016;
    const tvy = ((cur[1] - prev[1]) / dt) * 0.00016;
    prev = cur;
    const ax = -w * w * (sx - tvx) - 2 * z * w * vx;
    const ay = -w * w * (sy - tvy) - 2 * z * w * vy;
    vx += ax * dt;
    vy += ay * dt;
    sx += vx * dt;
    sy += vy * dt;
  }
  return [sx, sy];
}

export interface LensState {
  on: number;
  c: [number, number];
  hx: number;
  hy: number;
  r: number;
  M: [number, number, number, number];
  bead: [number, number, number];
  beadK: number;
  beadA: number;
  lift: number;
  mag: number;
  bezel: number;
  ringW: number;
  warm: number;
  cw: number;
  rgl: [number, number];
  wave: [number, number, number];
  flash: number;
}

export function lensState(t: number): LensState {
  const on = seg(t, cues.knob_glass - 0.08, cues.knob_glass + 0.08);
  if (on <= 0) {
    return {
      on: 0,
      c: [960, 540],
      hx: 10,
      hy: 10,
      r: 10,
      M: [1, 0, 0, 1],
      bead: [0, 0, 0],
      beadK: 0,
      beadA: 0,
      lift: 0,
      mag: 1,
      bezel: 10,
      ringW: 0,
      warm: 0,
      cw: 0,
      rgl: [0, 0],
      wave: [0, 0, 0],
      flash: 0,
    };
  }
  const kn = knobScreen(t);
  const kr = KNOB_R * kn[2];
  const c0 = lensCentreRaw(t);
  const ws = wordScale(t);
  const c: [number, number] = [960 + (c0[0] - 960) * ws, WC_Y + (c0[1] - WC_Y) * ws];
  const ant = seg(t, cues.bead - 0.2, cues.bead) * (1 - seg(t, cues.bead, cues.bead + 0.25));
  c[1] += 4 * kn[2] * ant;
  const press = 1.14 * (1 + 0.08 * seg(t, cues.bead - 0.2, cues.bead));
  let hx = 10;
  let hy = 10;
  if (t < KN_T) {
    const wob = Math.sin(TAU * 3.0 * (t - cues.knob_glass)) * Math.exp(-4 * Math.max(0, t - cues.knob_glass)) * 0.07;
    hx = kr * press * (1 + wob);
    hy = kr * press * (1 - wob);
  } else if (t < cues.snap) {
    const k = eSine(inv(KN_T, cues.snap, t));
    hx = hy = kr * press * lerp(1, 2.0, k);
  } else if (t < 5.95) {
    const k = eSine(inv(cues.snap, 5.95, t));
    const r0 = kr * press * 2.0;
    const dt = t - cues.snap;
    const wob = Math.sin(TAU * 7.5 * dt) * Math.exp(-14 * dt) * 0.12;
    hx = lerp(r0, 200, k) * (1 - wob);
    hy = lerp(r0, 110, k) * (1 + wob);
  } else {
    hx = lensHX(t);
    hy = lensHY(t);
  }
  const [sx, sy] = lensStretch(t);
  const amt = clamp(Math.hypot(sx, sy) * 0.75, 0, 0.1);
  const ang = Math.atan2(sy, sx);
  const a = 1 + amt;
  const b = 1 / Math.sqrt(1 + amt * 1.4);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const i11 = (ca * ca) / a + (sa * sa) / b;
  const i12 = ca * sa * (1 / a - 1 / b);
  const i22 = (sa * sa) / a + (ca * ca) / b;

  const br = 1 + 0.018 * Math.sin((TAU * (t - SETTLE - 0.35)) / 2.2) * seg(t, SETTLE + 0.2, SETTLE + 0.9);
  hx *= br * ws;
  hy *= br * ws;

  const sep = seg(t, KN_T, cues.snap);
  const beadR = t < 5.9 ? kr * lerp(1.14, 1.0, sep) : 0;
  const beadA = 1 - seg(t, 5.5, 5.85);
  const beadK = t < 5.9 ? 40 * kn[2] * (1 - seg(t, cues.snap - 0.16, cues.snap + 0.01)) + 0.6 : 0;
  const lift = seg(t, KN_T, 5.6) * (1 - 0.9 * seg(t, 7.6, SETTLE));
  const mag = lensMag(t);
  let bezel = Math.min(Math.min(hx, hy) * 0.55, 60);

  const rk = eSine(inv(cues.ring_open[0], cues.ring_open[1], t));
  const RW_END = 13 * ws;
  const ringW = rk > 0 ? lerp(Math.min(hx, hy) * 1.1, RW_END, rk) : 0;
  if (ringW > 0) bezel = Math.min(bezel, ringW * 0.5);

  const warm =
    Math.max(0.5 * seg(t, cues.gold[0] - 0.01, cues.gold[0] + 0.09, eOutCubic), seg(t, cues.gold[0], cues.gold[1])) *
    (1 - 0.88 * seg(t, cues.gold[1], 7.0));
  const cw = 0.12 * seg(t, 7.9, 8.5) + 0.06 * Math.sin(Math.PI * inv(cues.final_note, cues.final_note + 0.8, t));
  const kg = inv(cues.ring_glint[0], cues.ring_glint[1], t);
  let rgl: [number, number] = [lerp(-2.5, 0.9, eOutSine(kg)), kg > 0 && kg < 1 ? Math.sin(Math.PI * kg) : 0];
  const kd = inv(cues.drop - 0.015, cues.drop + 0.2, t);
  if (kd > 0 && kd < 1) {
    rgl = [lerp(-2.3, 2.9, eOutCubic(kd)), 1.1 * Math.pow(Math.sin(Math.PI * Math.pow(kd, 0.55)), 1.5)];
  }
  const flash = seg(t, cues.drop - 0.02, cues.drop + 0.04, eOutSine) * (1 - seg(t, cues.drop + 0.05, cues.drop + 0.32));
  const kw = inv(cues.wave, cues.wave + 0.9, t);
  const wk = kw > 0 && kw < 1 ? seg(kw, 0, 0.06) : 0;
  const wave: [number, number, number] = [
    700 * eOutSine(kw),
    0.11 * Math.pow(1 - kw, 0.8) * wk,
    6.5 * Math.pow(1 - kw, 0.45) * wk,
  ];
  return {
    on,
    c,
    hx,
    hy,
    r: Math.min(hx, hy),
    M: [i11, i12, i12, i22],
    bead: [kn[0], kn[1], beadR],
    beadK,
    beadA,
    lift,
    mag,
    bezel,
    ringW,
    warm,
    cw,
    rgl,
    wave,
    flash,
  };
}

// Global light & drop ripple
const gainK0 = keysS(
  [
    [0, 0.78],
    [1.3, 1.0],
    [5.8, 1.0],
    [5.985, 1.0],
    [6.055, 1.085],
    [6.3, 1.17],
    [7.4, 1.0],
    [8.3, 1.04],
    [8.95, 1.03],
    [9.3, 1.08],
    [10, 1.06],
  ],
  eSine
);
export const gainK = (t: number) => gainK0(t) + 0.08 * eInOutCubic(inv(cues.slider[0], cues.slider[1], t));

const RIP_C = lensCentreRaw(cues.drop);
export function ripple(t: number): [number, number, number, number] {
  const k = inv(cues.drop - 0.05, cues.drop + 1.9, t);
  return [
    RIP_C[0],
    RIP_C[1],
    60 + 1500 * eOutSine(k),
    k > 0 ? 1.6 * Math.pow(1 - k, 1.5) * seg(k, 0, 0.035) : 0,
  ];
}

export interface AuroraUniforms {
  Res: Vec2;
  Time: number;
  Blob: Vec4[];
  BlobE: Vec4[];
  BlobC: Vec4[];
  Base: Vec3;
  Gain: number;
  Warp: number;
  Ripple: Vec4;
  CamO: Vec3;
  Focal: number;
  SC: Vec4[];
  SU: Vec4[];
  SV: Vec4[];
  SN: Vec4[];
  SH: Vec4[];
  Motes: number;
}

export interface CardUniforms {
  Res: Vec2;
  CamO: Vec3;
  Focal: number;
  C: Vec3;
  U: Vec3;
  V: Vec3;
  N: Vec3;
  Half: Vec2;
  Rad: number;
  Opacity: number;
  Frost: number;
  Defocus: number;
  Light: Vec2;
  Sheen: number;
  Glint: Vec2;
  Edge: number;
  Catch: Vec2;
  ProjScale: number;
  BlurPx: number;
}

export interface LensUniforms {
  Res: Vec2;
  LC: Vec2;
  LH: Vec2;
  LR: number;
  LM: Vec4;
  Bead: Vec4;
  BeadKA: Vec2;
  On: number;
  Bezel: number;
  Depth: number;
  Ior: number;
  Disp: number;
  Mag: number;
  RefrSign: number;
  MaxDisp: number;
  Lift: number;
  Glint: number;
  Light3: Vec3;
  FrostRim: number;
  RimGlow: number;
  Ring: number;
  Caustic: number;
  Fres: number;
  BzExp: number;
  RingW: number;
  Warm: number;
  CW: number;
  RGl: Vec2;
  Wave: Vec4;
}

const RES = vec2(W, H);
const BASE_RGB = vec3(hex(PAL.base));
const CARD_LIGHT = vec2(-0.55, -0.83);
const LENS_LIGHT3 = vec3(-0.5, -0.78, 0.62);

export function packAuroraUniforms(
  t: number,
  cam: { x: number; y: number; z: number },
  O: [number, number, number],
  states: { c: CardDef; s: CardState }[],
): AuroraUniforms {
  return {
    Res: RES,
    Time: t,
    Blob: BLOBS.map((b) => {
      const p = b.path(t);
      return vec4(p[0] - cam.x * 0.35, p[1] - cam.y * 0.35, b.rx, b.i);
    }),
    BlobE: BLOBS.map((b, i) => vec4(b.ry, b.ang * D2R + 0.08 * Math.sin(t * 0.3 + i), 0, 0)),
    BlobC: BLOBS.map((b) => vec4(b.col[0], b.col[1], b.col[2], 1)),
    Base: BASE_RGB,
    Gain: gainK(t),
    Warp: 150,
    Ripple: vec4(ripple(t)),
    CamO: vec3(O),
    Focal: F,
    SC: states.map(({ s }) => vec4(s.C[0], s.C[1], s.C[2], 0)),
    SU: states.map(({ s }) => vec4(s.U[0], s.U[1], s.U[2], 0)),
    SV: states.map(({ s }) => vec4(s.V[0], s.V[1], s.V[2], 0)),
    SN: states.map(({ s }) => vec4(s.N[0], s.N[1], s.N[2], 0)),
    SH: states.map(({ c, s }) => vec4(c.w / 2, c.h / 2, c.r, s.op * (1 - s.part))),
    Motes: 1,
  };
}

export function packCardUniforms(c: CardDef, s: CardState, O: [number, number, number]): CardUniforms {
  return {
    Res: RES,
    CamO: vec3(O),
    Focal: F,
    C: vec3(s.C),
    U: vec3(s.U),
    V: vec3(s.V),
    N: vec3(s.N),
    Half: vec2(c.w / 2, c.h / 2),
    Rad: c.r,
    Opacity: s.op,
    Frost: s.frost,
    Defocus: s.defocus,
    Light: CARD_LIGHT,
    Sheen: s.sheen,
    Glint: vec2(s.glint),
    Edge: s.edge,
    Catch: vec2(s.catchL),
    ProjScale: project(s.C, O)[2],
    BlurPx: s.thin > 0 ? lerp(24, 8, s.thin) : 24,
  };
}

export function packLensUniforms(t: number, lens: LensState): LensUniforms {
  return {
    Res: RES,
    LC: vec2(lens.c),
    LH: vec2(lens.hx, lens.hy),
    LR: lens.r,
    LM: vec4(lens.M),
    Bead: vec4(lens.bead[0], lens.bead[1], lens.bead[2], 0),
    BeadKA: vec2(lens.beadK, lens.beadA),
    On: lens.on,
    Bezel: lens.bezel,
    Depth: lens.bezel * 0.9,
    Ior: 1.5,
    Disp: 0.25,
    Mag: lens.mag,
    RefrSign: -1,
    MaxDisp: lens.bezel * 0.85,
    Lift: lens.lift,
    Glint: t < 8 ? lerp(-1.8, 1.8, inv(5.5, 6.7, t)) : lerp(-1.8, 1.8, inv(8.7, 9.9, t)),
    Light3: LENS_LIGHT3,
    FrostRim: 0.1,
    RimGlow: lerp(1, 1.6, seg(t, 7.6, SETTLE)),
    Ring: 0.2 * seg(t, 7.8, SETTLE + 0.2) + 0.9 * lens.flash,
    Caustic: 0.22 * lens.lift,
    Fres: 0.25,
    BzExp: 2.5,
    RingW: lens.ringW,
    Warm: lens.warm,
    CW: lens.cw,
    RGl: vec2(lens.rgl),
    Wave: vec4(lens.wave[0], lens.wave[1], lens.wave[2], 0),
  };
}
