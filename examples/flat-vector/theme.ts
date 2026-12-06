import cues from "./cues.json";

export const C = {
  U: "#2B2BFF",
  UD: "#1F1FCC",
  UL: "#4D4DFF",
  UT: "#3B3BFF",
  UP: "#A3A3FF",
  CO: "#FF5A4E",
  COD: "#E0433A",
  COL: "#FF8C82",
  SU: "#FFC62B",
  SUD: "#F0A91A",
  SUE: "#D98F00",
  MI: "#2EE6A8",
  MID: "#1FC28C",
  CR: "#FFF6E9",
  CRD: "#F1E3CC",
  CRS: "#E6D3B8",
  INK: "#151433",
  INKW: "#2A2962",
  SK: "#FFB48C",
  SKD: "#F2976E",
} as const;

export const FR = cues.frames;
export const FPS = cues.fps; // 30
export const DURATION_FRAMES = 300;
export const F = (n: number): number => n / FPS;
export const T = (k: keyof typeof FR): number => FR[k] / FPS;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import { clamp, lerp } from "../shared/math";
export { clamp, lerp };
export const inv = (a: number, b: number, x: number): number => clamp((x - a) / (b - a));
export const hump = (u: number): number => 4 * u * (1 - u);

export function bezier(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (u: number) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let t = u;
    for (let i = 0; i < 10; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t = clamp(t - (sx(t) - u) / d);
    }
    return sy(t);
  };
}

export const E = {
  inQ: (u: number) => u * u,
  outQ: (u: number) => 1 - (1 - u) ** 2,
  ioQ: (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2),
  inC: (u: number) => u ** 3,
  outC: (u: number) => 1 - (1 - u) ** 3,
  ioC: (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2),
  outQt: (u: number) => 1 - (1 - u) ** 4,
  ioQt: (u: number) => (u < 0.5 ? 8 * u ** 4 : 1 - (-2 * u + 2) ** 4 / 2),
  outX: (u: number) => (u >= 1 ? 1 : 1 - 2 ** (-10 * u)),
  outB: (u: number, s = 1.70158) => 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2,
  inB: (u: number, s = 1.70158) => (s + 1) * u ** 3 - s * u ** 2,
  pop: bezier(0.34, 1.56, 0.64, 1),
};

export function spring(t: number, f = 2, z = 0.4): number {
  if (t <= 0) return 0;
  const w = 2 * Math.PI * f;
  const a = z * w;
  const b = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-a * t) * (Math.cos(b * t) + (a / b) * Math.sin(b * t));
}

export function springV(t: number, f = 2, z = 0.4): number {
  if (t <= 0) return 0;
  const w = 2 * Math.PI * f;
  const a = z * w;
  const b = w * Math.sqrt(1 - z * z);
  return Math.exp(-a * t) * ((w * w) / b) * Math.sin(b * t);
}

export function kick(t: number, t0: number, f = 3, z = 0.35): number {
  if (t <= t0) return 0;
  const w = 2 * Math.PI * f;
  const tt = t - t0;
  return Math.exp(-z * w * tt) * Math.sin(w * Math.sqrt(1 - z * z) * tt);
}

export function pop(t: number, t0: number, f = 2.4, z = 0.42, amt = 0.12, pin = 0.9): [number, number] {
  const tt = t - t0;
  let s = spring(tt, f, z);
  let k = clamp((springV(tt, f, z) / (2 * Math.PI * f)) * amt * 2, -0.3, 0.3);
  const w = E.ioQ(inv(pin * 0.7, pin, tt));
  s = lerp(s, 1, w);
  k = lerp(k, 0, w);
  return [s, k];
}

export const crisp = (t: number, k = 0.08): number => {
  const f0 = Math.round(t * 30) / 30;
  return f0 + (t - f0) * k;
};

export function mixHex(a: string, b: string, k: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a);
  const B = p(b);
  return (
    "#" +
    A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("")
  );
}

// ============================================================ Scene constants
export const GY = 820;
export const R0 = 74;
export const SCC = 1.12;
export const CYC = 454;
export const SUN = { x: 1300, y: 230, r: 124 };
export const BUB = { x: 1300, y: 470 };
export const R_D = 50;
export const CEN = { x: 960, y: 540 };

export interface BuildingDef {
  cx: number;
  w: number;
  h: number;
  c: string;
  roof: "flat" | "step" | "arch" | "antenna" | "sign" | "tri" | "dome";
  cols?: number;
  rows?: number;
  door?: number;
  hero?: boolean;
  t0: number;
  lits: { x: number; y: number; r: number; fill: string; t0: number }[];
}

export const SHADE: Record<string, string> = {
  [C.MI]: C.MID,
  [C.CR]: C.CRD,
  [C.CO]: C.COD,
  [C.SU]: C.SUD,
  [C.INK]: "#0B0A22",
};

export const WUNLIT: Record<string, string> = {
  [C.MI]: C.MID,
  [C.CR]: C.UL,
  [C.CO]: C.COD,
  [C.SU]: C.SUD,
  [C.INK]: C.INKW,
};

export interface FarBuilding {
  x: number;
  w: number;
  h: number;
  t0: number;
  wins: { x: number; y: number }[];
}

export const FAR_BUILDINGS: FarBuilding[] = (() => {
  const r = rng(7);
  const out: FarBuilding[] = [];
  let x = -140;
  while (x < 2060) {
    const w = 70 + r() * 90;
    const h = 170 + r() * 190;
    const cols = Math.max(1, Math.floor((w - 20) / 26));
    const rows = Math.floor((h - 50) / 40);
    const wins: { x: number; y: number }[] = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (r() < 0.33) {
          wins.push({ x: -w / 2 + 14 + i * 26, y: -h + 24 + j * 40 });
        }
      }
    }
    out.push({
      x: x + w / 2,
      w,
      h,
      t0: T("farRise") + (Math.abs(x + w / 2 - 960) / 960) * F(12),
      wins,
    });
    x += w + (r() * 16 - 6);
  }
  return out;
})();

export const BLD: BuildingDef[] = (() => {
  const raw: Omit<BuildingDef, "t0" | "lits">[] = [
    { cx: 215, w: 150, h: 250, c: C.MI, roof: "flat", cols: 2, rows: 3 },
    { cx: 405, w: 190, h: 400, c: C.CR, roof: "step", cols: 3, rows: 6, door: 1 },
    { cx: 600, w: 140, h: 310, c: C.CO, roof: "arch", cols: 2, rows: 4 },
    { cx: 770, w: 160, h: 470, c: C.SU, roof: "antenna", cols: 3, rows: 7, door: 1 },
    { cx: 970, w: 180, h: 540, c: C.INK, roof: "sign", hero: true },
    { cx: 1160, w: 150, h: 360, c: C.MI, roof: "tri", cols: 2, rows: 5 },
    { cx: 1345, w: 180, h: 280, c: C.SU, roof: "flat", cols: 3, rows: 4, door: 1 },
    { cx: 1530, w: 150, h: 430, c: C.CR, roof: "dome", cols: 2, rows: 6 },
    { cx: 1715, w: 170, h: 230, c: C.CO, roof: "flat", cols: 3, rows: 3 },
  ];
  const wr = rng(11);
  const allLits: { bIdx: number; lIdx: number }[] = [];
  const defs: BuildingDef[] = raw.map((b, bi) => {
    const lits: BuildingDef["lits"] = [];
    if (!b.hero) {
      const sw = Math.round(b.w * 0.14);
      const m = 16;
      const gap = 12;
      const usable = b.w - sw - 2 * m + 4;
      const cols = b.cols || 2;
      const rows = b.rows || 3;
      const ww = (usable - (cols - 1) * gap) / cols;
      const wh = 28;
      const lit = b.c === C.SU ? C.CR : C.SU;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const x = -b.w / 2 + m + i * (ww + gap);
          const y = -b.h + 36 + j * 46;
          if (wr() < 0.5) {
            allLits.push({ bIdx: bi, lIdx: lits.length });
            lits.push({
              x: x + ww / 2,
              y: y + wh / 2,
              r: Math.min(ww, wh) * 0.47,
              fill: lit,
              t0: 0,
            });
          }
        }
      }
    }
    return {
      ...b,
      t0: T("bldStart") + bi * F(FR.bldStagger),
      lits,
    };
  });
  // Exact random shuffle order from original (rng(5))
  const r5 = rng(5);
  const order = allLits.map((_, i) => i).sort(() => r5() - 0.5);
  order.forEach((li, k) => {
    const ref = allLits[li];
    defs[ref.bIdx].lits[ref.lIdx].t0 =
      T("winStart") + (k * (T("winEnd") - T("winStart"))) / order.length;
  });
  return defs;
})();

export const HB = BLD[4];
export const HW = { x: 894, y: 570, w: 64, h: 36 };
export const HL = { x: HW.x - HB.cx, y: HW.y - GY };
export const CAM_P = { x: HW.x + HW.w / 2, y: HW.y + HW.h / 2 };
export const CAM_S1 = 1920 / HW.w;

export const CLOUDS = [
  { x: 380, y: 210, s: 1.0, from: -320, t0: T("clouds") + 0 * F(5) },
  { x: 1600, y: 430, s: 0.85, from: 2260, t0: T("clouds") + 1 * F(5) },
  { x: 860, y: 150, s: 0.6, from: -260, t0: T("clouds") + 2 * F(5) },
];

export const TREES = [
  { x: 120, h: 60, r: 26 },
  { x: 300, h: 70, r: 30 },
  { x: 516, h: 84, r: 34 },
  { x: 680, h: 62, r: 26 },
  { x: 1074, h: 78, r: 32 },
  { x: 1246, h: 66, r: 28 },
  { x: 1622, h: 88, r: 36 },
  { x: 1830, h: 70, r: 30 },
].map((tr, i) => ({ ...tr, t0: T("trees") + i * F(2) }));

export const LANES: number[] = (() => {
  const out: number[] = [];
  for (let x = -40; x < 2000; x += 96) out.push(x);
  return out;
})();

export const STREAKS = (() => {
  const sr = rng(77);
  return Array.from({ length: 22 }, (_, i) => ({
    a: (i / 22) * 2 * Math.PI + (sr() - 0.5) * 0.3,
    r0: 190 + sr() * 380,
    len: 200 + sr() * 300,
    w: 16 + sr() * 8,
    f0: 102 + (i % 3),
    fill: i % 2 ? C.CR : C.SU,
  }));
})();

const qR = (q: { x0: number; y0: number }, P: { x: number; y: number }) =>
  Math.max(
    ...[
      [q.x0, q.y0],
      [q.x0 + 960, q.y0],
      [q.x0, q.y0 + 540],
      [q.x0 + 960, q.y0 + 540],
    ].map(([x, y]) => Math.hypot(x - P.x, y - P.y))
  ) + 6;

export const QD = [
  {
    k: "bar" as const,
    x0: 0,
    y0: 0,
    col: C.U,
    ink: C.CR,
    dsh: C.SU,
    n: "01",
    w: "进步",
    right: false,
    lx: 76,
    ly: 108,
    t0: T("burst1"),
    L: { x: 600, y: 388 },
    K: { x: 600, y: 118 },
    da: -24,
    dr0: 70,
  },
  {
    k: "check" as const,
    x0: 960,
    y0: 0,
    col: C.MI,
    ink: C.INK,
    dsh: C.U,
    n: "02",
    w: "搞定",
    right: true,
    lx: 1844,
    ly: 108,
    t0: T("burst2"),
    L: { x: 1280, y: 310 },
    K: { x: 1605, y: 185 },
    da: -165,
    dr0: 70,
  },
  {
    k: "heart" as const,
    x0: 960,
    y0: 540,
    col: C.SU,
    ink: C.INK,
    dsh: C.U,
    n: "03",
    w: "心动",
    right: true,
    lx: 1844,
    ly: 1006,
    t0: T("burst3"),
    L: { x: 1440, y: 810 },
    K: { x: 1440, y: 810 },
    da: -90,
    dr0: 214,
  },
  {
    k: "coin" as const,
    x0: 0,
    y0: 540,
    col: C.CO,
    ink: C.CR,
    dsh: C.SU,
    n: "04",
    w: "攒钱",
    right: false,
    lx: 76,
    ly: 1006,
    t0: T("burst4"),
    L: { x: 480, y: 810 },
    K: { x: 480, y: 810 },
    da: -90,
    dr0: 206,
  },
].map((q, i) => ({
  ...q,
  RL: qR(q, q.L),
  RK: qR(q, q.K),
  dashes: [-1, 0, 1].map((j) => ((q.da + j * 44) * Math.PI) / 180),
  ghostColor: mixHex(i % 2 ? C.CRD : C.CR, q.col, 0.3),
}));

export const HOPS = (
  [
    [171, 173, "burst1", 250],
    [185, 188, "burst2", 110],
    [200, 203, "burst3", 140],
    [215, 218, "burst4", 520],
  ] as [number, number, keyof typeof FR, number][]
).map(([a, o, l, H]) => ({ a: F(a), o: F(o), l: T(l), H }));

export const CL = {
  ca: T("collapseAntic"),
  c1: F(236),
  zd: F(3),
  x0: F(237),
  x1: F(245),
};
export const ZIP0 = [0, F(235), F(236), F(237)];

export const SIG = (
  [
    [C.CR, 0, 0],
    [C.MI, 1, 0],
    [C.SU, 1, 1],
    [C.CO, 0, 1],
  ] as [string, number, number][]
).map(([c, i, j], k) => ({
  x: 1738 + i * 26,
  y: 930 + j * 26,
  t0: T("tagEN") + F(8 + k),
  c,
}));

export const LAND_RAYS = [-168, -128, -100, -80, -52, -12].map((d, i) => ({
  a: (d * Math.PI) / 180,
  len: [76, 104, 88, 110, 92, 72][i],
}));
