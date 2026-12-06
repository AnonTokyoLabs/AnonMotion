import { useFrame } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { Path2D } from "@anonmotion/canvas";
import type { ImageHandle } from "@anonmotion/core";
import cues from "./cues.json";
import metaData from "./assets/stickers/meta.json";
import { MAP_BOUNDS, drawWorldMap, projGeo } from "./map";

export const PC_PALETTE = {
  bg: "#1D2731",
  ink: "#25313D",
  mid: "#8C9AA8",
  orange: "#FF5A36",
  card: "#F7F9FB",
  screen: "#E9EEF2",
};

export interface PaperClipAssets {
  phone: ImageHandle;
  battery: ImageHandle;
  pcb: ImageHandle;
  cobalt: ImageHandle;
  lithium: ImageHandle;
  tin: ImageHandle;
  rareearth: ImageHandle;
}

const EV = cues.ev;
const WW = cues.world.w;
const WH = cues.world.h;
const META = metaData as Record<string, { w: number; h: number }>;

const INK = "25313D";
const MID = "8C9AA8";
const OR = "FF5A36";
const CARD = "F7F9FB";
const FONT_ZH = '"Microsoft YaHei"';
const FONT_EN = "Inter";

import {
  clamp,
  lerp,
  prog as P,
  easeOutCubic as oC,
  easeOutQuart as oQ,
  easeOutExpo as oX,
  easeInQuad as iQ,
  easeInOutCubic as ioC,
  easeInOutSine as ioS,
  easeOutBack,
} from "../shared/math";
const oB = (u: number, s = 1.7) => easeOutBack(u, s);

function bez(x1: number, y1: number, x2: number, y2: number): (u: number) => number {
  return (u: number) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let t = u;
    for (let i = 0; i < 8; i++) {
      const mt = 1 - t;
      const cx = 3 * x1 * t * mt * mt + 3 * x2 * t * t * mt + t * t * t - u;
      const d = 3 * x1 * mt * mt + 6 * (x2 - x1) * t * mt + 3 * (1 - x2) * t * t;
      if (Math.abs(d) < 1e-6) break;
      t = clamp(t - cx / d);
    }
    const mt = 1 - t;
    return 3 * y1 * t * mt * mt + 3 * y2 * t * t * mt + t * t * t;
  };
}

const eFly = bez(0.62, 0, 0.22, 1);
const ePull = bez(0.5, 0, 0.08, 1);
const ePullA = bez(0.3, 0, 0.1, 1);
const ePullB = bez(0.42, 0, 0.22, 1);
const eBd = bez(0.55, 0, 0.3, 1);
const eHero = bez(0.2, 0.8, 0.2, 1);
const eIO = ioC;

const wob = (dt: number, f = 5, k = 11) =>
  dt < 0 ? 0 : Math.exp(-k * dt) * Math.cos(2 * Math.PI * f * dt);

function makeRng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHex6(h: string): [number, number, number] {
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixc(a: string, b: string, u: number): string {
  const A = parseHex6(a);
  const B = parseHex6(b);
  const r = Math.round(lerp(A[0], B[0], u));
  const g = Math.round(lerp(A[1], B[1], u));
  const bl = Math.round(lerp(A[2], B[2], u));
  return `rgb(${r},${g},${bl})`;
}

function slap(t: number, land: number, dur = 0.2, amp = 0.3) {
  const p = (t - (land - dur)) / dur;
  if (p < 0) return { o: 0, s: 1 + amp, r: 6, lift: 1 };
  if (p < 1) {
    const L = 1 - iQ(p);
    return { o: clamp(p * 5), s: 1 + amp * L, r: 6 * L, lift: L };
  }
  const w = wob(t - land, 4.5, 10);
  return { o: 1, s: 1 - 0.035 * w, r: -0.8 * w, lift: 0 };
}

// ---------- Exact d3.interpolateZoom.rho ----------
function interpolateZoomRho(
  rho: number,
  p0: [number, number, number],
  p1: [number, number, number]
): (t: number) => [number, number, number] {
  const [ux0, uy0, w0] = p0;
  const [ux1, uy1, w1] = p1;
  const dx = ux1 - ux0;
  const dy = uy1 - uy0;
  const d2 = dx * dx + dy * dy;
  const rho2 = rho * rho;
  const rho4 = rho2 * rho2;

  if (d2 < 1e-12) {
    const S = Math.abs(Math.log(w1 / w0)) / rho;
    return (t: number) => [
      ux0 + t * dx,
      uy0 + t * dy,
      w0 * Math.exp(rho * t * S * (w1 < w0 ? -1 : 1)),
    ];
  }
  const d1 = Math.sqrt(d2);
  const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
  const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const S = (r1 - r0) / rho;
  const coshR0 = Math.cosh(r0);
  const sinhR0 = Math.sinh(r0);
  return (t: number) => {
    const s = t * S;
    const u = (w0 / (rho2 * d1)) * (coshR0 * Math.tanh(rho * s + r0) - sinhR0);
    const w = (w0 * coshR0) / Math.cosh(rho * s + r0);
    return [ux0 + u * dx, uy0 + u * dy, w];
  };
}

// ---------- Periodic Table & Category Data ----------
const SYM =
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og".split(
    " "
  );

const RE = new Set([
  "Sc", "Y", "La", "Ce", "Pr", "Nd", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu",
]);

const ZH: Record<string, string> = {
  In: "铟", Li: "锂", Co: "钴", Si: "硅", Ga: "镓", Cu: "铜", Sn: "锡", Au: "金", Nd: "钕", Pr: "镨",
};

function rc(Z: number): [number, number] {
  if (Z === 1) return [0, 0];
  if (Z === 2) return [0, 17];
  if (Z <= 4) return [1, Z - 3];
  if (Z <= 10) return [1, Z + 7];
  if (Z <= 12) return [2, Z - 11];
  if (Z <= 18) return [2, Z - 1];
  if (Z <= 36) return [3, Z - 19];
  if (Z <= 54) return [4, Z - 37];
  if (Z <= 56) return [5, Z - 55];
  if (Z <= 71) return [7, Z - 55];
  if (Z <= 86) return [5, Z - 69];
  if (Z <= 88) return [6, Z - 87];
  if (Z <= 103) return [8, Z - 87];
  return [6, Z - 101];
}

interface CategorySpec {
  k: string;
  zh: string;
  en: string;
  els: string;
  list: number[];
  slotY: number;
}

const DX = 300;
const DY = 3860;
const RP = 150;
const CW = 60;
const CH = 72;
const CPX = 66;
const rowY = (i: number) => DY + 30 + i * RP;

const CATS: CategorySpec[] = [
  {
    k: "tm",
    zh: "过渡金属",
    en: "TRANSITION METALS",
    els: "Ti V Cr Mn Fe Co Ni Cu Zn Zr Nb Mo Ru Rh Pd Ag Cd Hf Ta W Ir Pt Au",
    list: [],
    slotY: 0,
  },
  {
    k: "re",
    zh: "稀土元素",
    en: "RARE EARTHS",
    els: "Sc Y La Ce Pr Nd Sm Eu Gd Tb Dy Ho Er Tm Yb Lu",
    list: [],
    slotY: 0,
  },
  {
    k: "pm",
    zh: "主族金属与类金属",
    en: "POST-TRANSITION METALS & METALLOIDS",
    els: "Al Ga In Sn Pb Bi B Si Ge As Sb Te",
    list: [],
    slotY: 0,
  },
  {
    k: "nm",
    zh: "非金属",
    en: "NON-METALS",
    els: "H C N O F P S Cl Se Br I",
    list: [],
    slotY: 0,
  },
  {
    k: "am",
    zh: "碱金属与碱土金属",
    en: "ALKALI & ALKALINE-EARTH METALS",
    els: "Li Na K Be Mg Ca Sr Ba",
    list: [],
    slotY: 0,
  },
];

const USED = new Map<number, { ci: number; j: number }>();
CATS.forEach((c, ci) => {
  c.list = c.els
    .split(" ")
    .map((s) => SYM.indexOf(s) + 1)
    .sort((a, b) => a - b);
  c.slotY = rowY(ci) + 46;
  c.list.forEach((Z, j) => USED.set(Z, { ci, j }));
});

const TP = 112;
const TS = 104;
const TX = 196;
const TY = 2620;
const FG = 36;
const tXY = (Z: number): [number, number] => {
  const [r, c] = rc(Z);
  return [TX + c * TP, r < 7 ? TY + r * TP : TY + 7 * TP + FG + (r - 7) * TP];
};

const FIRST = ["In", "Li", "Co", "Si", "Ga", "Cu", "Sn", "Au", "Nd", "Pr"].map(
  (s) => SYM.indexOf(s) + 1
);
const R1 = makeRng(19);
const rest = Array.from(USED.keys())
  .filter((Z) => !FIRST.includes(Z))
  .map((Z) => {
    const [r, c] = rc(Z);
    return { Z, k: c + 0.45 * r + R1() * 2.2 };
  })
  .sort((a, b) => a.k - b.k)
  .map((o) => o.Z);

const litT = new Map<number, number>();
FIRST.forEach((Z) => litT.set(Z, EV.first_lit));
rest.forEach((Z, i) =>
  litT.set(Z, lerp(EV.cascade[0], EV.cascade[1], 1 - Math.cbrt(1 - (i + 1) / rest.length)))
);
const LT = Array.from(litT.values()).sort((a, b) => a - b);

interface TileSpec {
  Z: number;
  label?: string;
  x: number;
  y: number;
  delay: number;
  lt?: number;
  re: boolean;
  hole?: number;
}

const TILES: TileSpec[] = [];
for (let Z = 1; Z <= 118; Z++) {
  const [x, y] = tXY(Z);
  const [r, c] = rc(Z);
  TILES.push({
    Z,
    x,
    y,
    delay: (c + r * 1.4) * 0.018,
    lt: litT.get(Z),
    re: RE.has(SYM[Z - 1]),
  });
}
([
  ["57–71", 5],
  ["89–103", 6],
] as [string, number][]).forEach(([label, r]) => {
  TILES.push({
    Z: 0,
    label,
    x: TX + 2 * TP,
    y: TY + r * TP,
    delay: (2 + r * 1.4) * 0.018,
    re: false,
  });
});

interface ChipSpec {
  Z: number;
  sym: string;
  ci: number;
  j: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  tl: number;
  t0: number;
  col: string;
}

const CHIPS: ChipSpec[] = [];
const ROWO = EV.chip_rows;
CATS.forEach((c, ci) => {
  const sorted = [...c.list].sort((a, b) => {
    const A_ = tXY(a);
    const B_ = tXY(b);
    return A_[0] - B_[0] || A_[1] - B_[1];
  });
  sorted.forEach((Z, j) => {
    const [x, y] = tXY(Z);
    const tl = EV.chip_lift + ci * 0.01 + (j % 4) * 0.008;
    TILES[Z - 1].hole = tl;
    CHIPS.push({
      Z,
      sym: SYM[Z - 1],
      ci,
      j,
      fx: x,
      fy: y,
      tx: DX + j * CPX,
      ty: c.slotY,
      tl,
      t0: EV.chips[0] + j * EV.chip_stagger[0] + ROWO.indexOf(ci) * EV.chip_stagger[1],
      col: c.k === "re" ? OR : INK,
    });
  });
});

function chipPos(o: ChipSpec, t: number) {
  const u = P(t, o.t0, EV.chip_flight);
  const e = ioS(u);
  const arc = Math.sin(Math.PI * e);
  return {
    u,
    e,
    arc,
    x: lerp(o.fx, o.tx, e) + arc * (o.ci - 2) * 40,
    y: lerp(o.fy, o.ty, e) - arc * 30,
  };
}

// ---------- Camera Rig (exact 1:1 with 19-paperclip/index.html) ----------
interface CamKeyframe {
  t: number;
  x: number;
  y: number;
  z: number;
  r?: number;
  move?: string;
  anchor?: number[];
  swing?: number;
}

interface CamState {
  x: number;
  y: number;
  z: number;
  r: number;
}

const CAM: CamKeyframe[] = cues.cam.map((c: any) => ({
  ...c,
  anchor: c.anchor ? [...c.anchor] : undefined,
}));

const rotv = (x: number, y: number, r: number): [number, number] => {
  const a = (r * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};

const projC = (C: CamState, wx: number, wy: number): [number, number] => {
  const [a, b] = rotv((wx - C.x) * C.z, (wy - C.y) * C.z, C.r || 0);
  return [960 + a, 540 + b];
};

const camFrom = (ax: number, ay: number, px: number, py: number, z: number, r: number): CamState => {
  const [a, b] = rotv((px - 960) / z, (py - 540) / z, -r);
  return { x: ax - a, y: ay - b, z, r };
};

// Chip-centroid tracking segment
let TRK: ((t: number) => CamState) | null = null;
{
  const cen = (t: number) => {
    let s = 0;
    for (let i = 0; i < CHIPS.length; i++) s += chipPos(CHIPS[i], t).y;
    return s / CHIPS.length;
  };
  const k = CAM.findIndex((c) => c.move === "track");
  if (k > 0) {
    const A_ = CAM[k - 1];
    const B_ = CAM[k];
    const c0 = cen(0);
    const c1 = cen(99);
    B_.y = A_.y + (c1 - c0);
    TRK = (t: number) => {
      const c = cen(t);
      const p = (c - c0) / (c1 - c0);
      return {
        x: A_.x,
        y: A_.y + (c - c0),
        z: Math.exp(lerp(Math.log(A_.z), Math.log(B_.z), p)),
        r: 0,
      };
    };
  }
}

const EASE_MAP: Record<string, (u: number) => number> = {
  fly: eFly,
  pull: ePull,
  pullA: ePullA,
  pullB: ePullB,
  hold: (u) => (u * u * (3 - u)) / 2,
};

const CAM_SEGS = CAM.slice(1).map((b, idx) => {
  const a = CAM[idx];
  const I =
    b.move === "fly" || b.move === "pull"
      ? interpolateZoomRho(
          b.move === "pull" ? 1.25 : 0.85,
          [a.x, a.y, 1920 / a.z],
          [b.x, b.y, 1920 / b.z]
        )
      : null;
  return { a, b, I };
});

function camAt(t: number): CamState {
  if (t <= CAM[0].t) return { x: CAM[0].x, y: CAM[0].y, z: CAM[0].z, r: 0 };
  for (let i = 0; i < CAM_SEGS.length; i++) {
    const s = CAM_SEGS[i];
    if (t <= s.b.t) {
      if (s.b.move === "track" && TRK) return TRK(t);
      const u = (t - s.a.t) / (s.b.t - s.a.t);
      const ra = s.a.r || 0;
      const rb = s.b.r || 0;
      if (s.b.anchor) {
        const e = (EASE_MAP[s.b.move || "hold"] || ioS)(u);
        const [ax, ay] = s.b.anchor;
        const A = projC({ x: s.a.x, y: s.a.y, z: s.a.z, r: ra }, ax, ay);
        const B = projC({ x: s.b.x, y: s.b.y, z: s.b.z, r: rb }, ax, ay);
        const z = Math.exp(lerp(Math.log(s.a.z), Math.log(s.b.z), e));
        const r = lerp(ra, rb, e) + (s.b.swing || 0) * Math.sin(Math.PI * e);
        return camFrom(ax, ay, lerp(A[0], B[0], e), lerp(A[1], B[1], e), z, r);
      }
      if (!s.I) {
        const e = ioS(u);
        return {
          x: lerp(s.a.x, s.b.x, e),
          y: lerp(s.a.y, s.b.y, e),
          z: Math.exp(lerp(Math.log(s.a.z), Math.log(s.b.z), e)),
          r: lerp(ra, rb, e),
        };
      }
      const v = s.I((EASE_MAP[s.b.move || "fly"] || eFly)(u));
      return { x: v[0], y: v[1], z: 1920 / v[2], r: 0 };
    }
  }
  const l = CAM[CAM.length - 1];
  return { x: l.x, y: l.y, z: l.z, r: l.r || 0 };
}

function liftAt(t: number): number {
  const [a, b] = EV.lift;
  if (t < a || t >= b) return 0;
  return t < b - 0.07 ? oC(P(t, a, 0.1)) : 1 - iQ(P(t, b - 0.07, 0.07));
}

function joltAt(t: number): number {
  return (
    8 * wob(t - EV.phone_land, 4, 16) +
    3 * wob(t - EV.first_lit, 4, 18) +
    6 * wob(t - EV.lift[1], 4, 16) +
    4 * wob(t - EV.slam, 4, 16)
  );
}

interface WorldTransform {
  m: [number, number, number, number, number, number];
  ls: number;
  L: number;
  J: number;
  Pc: [number, number];
}

function worldM(t: number, C: CamState): WorldTransform {
  const L = liftAt(t);
  const ls = 1 + 0.04 * L - 0.012 * wob(t - EV.lift[1], 5, 14);
  const J = joltAt(t);
  const Pc = projC(C, 1200, 2950);
  const k = ls * C.z;
  const a = ((C.r || 0) * Math.PI) / 180;
  const [bx, by] = rotv(-C.x * C.z, -C.y * C.z, C.r || 0);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  return {
    m: [
      k * ca,
      k * sa,
      -k * sa,
      k * ca,
      ls * (960 + bx) + (1 - ls) * Pc[0],
      ls * (540 + by) + (1 - ls) * Pc[1] + J,
    ],
    ls,
    L,
    J,
    Pc,
  };
}

const mapW = (M: [number, number, number, number, number, number], x: number, y: number): [number, number] => [
  M[0] * x + M[2] * y + M[4],
  M[1] * x + M[3] * y + M[5],
];

// ---------- Section B Parts & Graphic Match #1 Flying Badges ----------
const PH0 = { x: 1690, y: 660, s: 0.92, r: -3 };
const PH1 = { x: 1200, y: 1835, s: 0.8, r: 1.5 };

function phoneAt(t: number) {
  const [a, b] = EV.phone_fly;
  const u = eFly(P(t, a, b - a));
  const arc = Math.sin(Math.PI * u);
  return {
    x: lerp(PH0.x, PH1.x, u) + arc * 120,
    y: lerp(PH0.y, PH1.y, u),
    s: lerp(PH0.s, PH1.s, u),
    r: lerp(PH0.r, PH1.r, u) + arc * -4,
    lift: arc,
  };
}

interface PartSpec {
  k: "battery" | "pcb" | "soc" | "magnet" | "phone";
  x: number;
  y: number;
  s: number;
  r: number;
  w: number;
  h: number;
  an: [number, number];
  end: [number, number];
  side: "L" | "R";
  zh: string;
  en: string;
  els: string[];
  land: number;
  lt: number;
  labX: number;
  labY: number;
  badgeOffsets: number[];
  badgeDet: number[];
}

const PARTS: PartSpec[] = [
  {
    k: "battery",
    x: 785,
    y: 1625,
    s: 0.86,
    r: -4,
    w: META.battery.w,
    h: META.battery.h,
    an: [700, 1650],
    end: [560, 1650],
    side: "L",
    zh: "电池",
    en: "BATTERY",
    els: ["Li", "Co"],
    land: EV.parts[0],
    lt: EV.leaders[0],
    labX: 0,
    labY: 0,
    badgeOffsets: [],
    badgeDet: [],
  },
  {
    k: "pcb",
    x: 1640,
    y: 1615,
    s: 0.86,
    r: 3,
    w: META.pcb.w,
    h: META.pcb.h,
    an: [1700, 1640],
    end: [1852, 1640],
    side: "R",
    zh: "主板",
    en: "MAINBOARD",
    els: ["Cu", "Sn", "Au"],
    land: EV.parts[1],
    lt: EV.leaders[1],
    labX: 0,
    labY: 0,
    badgeOffsets: [],
    badgeDet: [],
  },
  {
    k: "soc",
    x: 775,
    y: 2130,
    s: 0.96,
    r: -6,
    w: 250,
    h: 250,
    an: [728, 2186],
    end: [560, 2186],
    side: "L",
    zh: "芯片",
    en: "CHIP",
    els: ["Si", "Ga"],
    land: EV.parts[2],
    lt: EV.leaders[2],
    labX: 0,
    labY: 0,
    badgeOffsets: [],
    badgeDet: [],
  },
  {
    k: "magnet",
    x: 1650,
    y: 2135,
    s: 1.08,
    r: -3,
    w: 240,
    h: 250,
    an: [1660, 2140],
    end: [1852, 2140],
    side: "R",
    zh: "磁铁",
    en: "SPEAKER MAGNET",
    els: ["Nd", "Pr"],
    land: EV.parts[3],
    lt: EV.leaders[3],
    labX: 0,
    labY: 0,
    badgeOffsets: [],
    badgeDet: [],
  },
  {
    k: "phone",
    x: 1200,
    y: 1885,
    s: 1,
    r: 0,
    w: META.phone.w,
    h: META.phone.h,
    an: [1364, 1885],
    end: [1852, 1885],
    side: "R",
    zh: "屏幕",
    en: "DISPLAY",
    els: ["In"],
    land: EV.parts[4],
    lt: EV.leaders[4],
    labX: 0,
    labY: 0,
    badgeOffsets: [],
    badgeDet: [],
  },
];

interface FlyingBadge {
  sym: string;
  zh: string;
  Z: number;
  col: string;
  S: [number, number];
  T: [number, number];
  pk: number;
  ts: number;
  ld: number;
  sg: number;
  amp: number;
  rr: number;
}

const FLY_BADGES: FlyingBadge[] = [];
{
  let k = 0;
  PARTS.forEach((p) => {
    const nb = p.els.length;
    const bw = nb * 62 + (nb - 1) * 12;
    p.labX = p.side === "L" ? p.end[0] - 20 : p.end[0] + 20;
    p.labY = p.end[1] - 80;
    p.els.forEach((s, j) => {
      const bx = p.side === "L" ? -bw + j * 74 : j * 74;
      p.badgeOffsets.push(bx);
      const sx = p.labX + bx + 31;
      const sy = p.labY + 94 + 31;
      const Z = SYM.indexOf(s) + 1;
      const [tx, ty] = tXY(Z);
      const pk = EV.badge_peel + 0.012 * k;
      p.badgeDet.push(pk);
      FLY_BADGES.push({
        sym: s,
        zh: ZH[s],
        Z,
        col: RE.has(s) ? "#FF5A36" : "#25313D",
        S: [sx, sy],
        T: [tx + TS / 2, ty + TS / 2],
        pk,
        ts: EV.badge_peel + 0.083 + 0.011 * k,
        ld: EV.badge_land[k],
        sg: k % 2 ? 1 : -1,
        amp: 60 + ((k * 37) % 70),
        rr: (k % 2 ? -1 : 1) * (5 + ((k * 13) % 5)),
      });
      k++;
    });
  });
}

// ---------- Section E Origins & Quadratic Curve LUT ----------
interface PolyLUT {
  pts: [number, number][];
  lens: number[];
  total: number;
}

function buildQuadLUT(
  p0: [number, number],
  c: [number, number],
  p1: [number, number],
  steps = 48
): PolyLUT {
  const pts: [number, number][] = [];
  const lens: number[] = [0];
  let total = 0;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const mt = 1 - u;
    const x = mt * mt * p0[0] + 2 * mt * u * c[0] + u * u * p1[0];
    const y = mt * mt * p0[1] + 2 * mt * u * c[1] + u * u * p1[1];
    pts.push([x, y]);
    if (i > 0) {
      total += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      lens.push(total);
    }
  }
  return { pts, lens, total };
}

function buildDualQuadLUT(
  p0: [number, number],
  c1: [number, number],
  p1: [number, number],
  c2: [number, number],
  p2: [number, number],
  stepsPerSeg = 40
): PolyLUT {
  const pts: [number, number][] = [];
  const lens: number[] = [0];
  let total = 0;
  const pushPt = (x: number, y: number) => {
    if (pts.length > 0) {
      total += Math.hypot(x - pts[pts.length - 1][0], y - pts[pts.length - 1][1]);
      lens.push(total);
    }
    pts.push([x, y]);
  };
  for (let i = 0; i <= stepsPerSeg; i++) {
    const u = i / stepsPerSeg;
    const mt = 1 - u;
    pushPt(
      mt * mt * p0[0] + 2 * mt * u * c1[0] + u * u * p1[0],
      mt * mt * p0[1] + 2 * mt * u * c1[1] + u * u * p1[1]
    );
  }
  for (let i = 1; i <= stepsPerSeg; i++) {
    const u = i / stepsPerSeg;
    const mt = 1 - u;
    pushPt(
      mt * mt * p1[0] + 2 * mt * u * c2[0] + u * u * p2[0],
      mt * mt * p1[1] + 2 * mt * u * c2[1] + u * u * p2[1]
    );
  }
  return { pts, lens, total };
}

function pointAtLength(lut: PolyLUT, dist: number): [number, number] {
  const d = clamp(dist, 0, lut.total);
  const { pts, lens } = lut;
  let lo = 0;
  let hi = lens.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (lens[mid] <= d) lo = mid;
    else hi = mid;
  }
  const segL = Math.max(1e-6, lens[hi] - lens[lo]);
  const f = (d - lens[lo]) / segL;
  return [lerp(pts[lo][0], pts[hi][0], f), lerp(pts[lo][1], pts[hi][1], f)];
}

function strokePartialLUT(ctx: any, lut: PolyLUT, startDist: number, endDist: number) {
  const s0 = clamp(startDist, 0, lut.total);
  const s1 = clamp(endDist, 0, lut.total);
  if (s1 <= s0 + 0.5) return;
  const pStart = pointAtLength(lut, s0);
  ctx.beginPath();
  ctx.moveTo(pStart[0], pStart[1]);
  for (let i = 0; i < lut.lens.length; i++) {
    const d = lut.lens[i];
    if (d > s0 && d < s1) {
      ctx.lineTo(lut.pts[i][0], lut.pts[i][1]);
    }
  }
  const pEnd = pointAtLength(lut, s1);
  ctx.lineTo(pEnd[0], pEnd[1]);
  ctx.stroke();
}

const DEST = projGeo([114.06, 22.54]);

interface OriginSpec {
  k: "cobalt" | "lithium" | "tin" | "rareearth";
  ll: [number, number];
  off: [number, number];
  zhMain: string;
  zhNum?: string;
  pl: string;
  col: string;
  lp?: "r";
  p: [number, number];
  sc: number;
  s: [number, number];
  lut: PolyLUT;
  ap: [number, number];
  aa: number;
  st: number;
  rt: number;
  labX: number;
  labY: number;
}

const ORIG: OriginSpec[] = ([
  { k: "cobalt", ll: [27.5, -11.7], off: [-223, 69], zhMain: "钴 Co", pl: "刚果（金）", col: INK },
  { k: "lithium", ll: [116.1, -33.8], off: [-35, 129], zhMain: "锂 Li", pl: "澳大利亚", col: INK, lp: "r" },
  { k: "tin", ll: [106.1, -2.1], off: [-196, 63], zhMain: "锡 Sn", pl: "印度尼西亚", col: INK },
  { k: "rareearth", ll: [109.9, 41.8], off: [-201, -80], zhMain: "稀土", zhNum: "16", pl: "中国·内蒙古", col: OR },
] as const).map((raw, i) => {
  const p = projGeo([raw.ll[0], raw.ll[1]]);
  const sc = raw.k === "rareearth" ? 0.62 : raw.k === "tin" ? 0.7 : 0.78;
  const dx = DEST[0] - p[0];
  const dy = DEST[1] - p[1];
  const L = Math.hypot(dx, dy);
  const bend = Math.min(260, L * 0.35) * (i === 0 ? -1 : 1);
  const cx = (p[0] + DEST[0]) / 2 - (dy / L) * bend;
  const cy = (p[1] + DEST[1]) / 2 + (dx / L) * bend;
  const lut = buildQuadLUT(p, [cx, cy], DEST, 48);
  const q1 = pointAtLength(lut, Math.max(0, lut.total - 46));
  const q0 = pointAtLength(lut, Math.max(0, lut.total - 60));
  const aa = Math.atan2(q1[1] - q0[1], q1[0] - q0[0]);
  const sx = p[0] + raw.off[0];
  const sy = p[1] + raw.off[1];
  const m = META[raw.k];
  const labX = (raw as any).lp ? sx + (m.w * sc) / 2 + 10 : sx;
  const labY = (raw as any).lp ? sy - 28 : sy + (m.h * sc) / 2 + 6;
  return {
    k: raw.k,
    ll: [raw.ll[0], raw.ll[1]],
    off: [raw.off[0], raw.off[1]],
    zhMain: raw.zhMain,
    zhNum: (raw as any).zhNum,
    pl: raw.pl,
    col: raw.col,
    lp: (raw as any).lp,
    p,
    sc,
    s: [sx, sy],
    lut,
    ap: q1,
    aa,
    st: EV.stickers[i],
    rt: EV.routes[i],
    labX,
    labY,
  };
});

// ---------- Vector Sticker Drawings (Magnet & NEXA N9 PRO SoC) ----------
function drawMagnetSticker(ctx: any, lift = 0) {
  // Exact port of magnetSVG (viewBox -130 -140 260 270 -> drawn centered at 0,0)
  const uPath = new Path2D();
  uPath.moveTo(-92, -90);
  uPath.lineTo(-28, -90);
  uPath.lineTo(-28, 10);
  uPath.arc(0, 10, 28, Math.PI, 0, true);
  uPath.lineTo(28, -90);
  uPath.lineTo(92, -90);
  uPath.lineTo(92, 10);
  uPath.arc(0, 10, 92, 0, Math.PI, false);
  uPath.closePath();

  // White die-cut sticker outline
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#F7F9FB";
  ctx.lineWidth = 26;
  ctx.stroke(uPath);

  ctx.fillStyle = "#25313D";
  ctx.fill(uPath);

  // Orange N/S poles
  ctx.fillStyle = "#FF5A36";
  ctx.fillRect(-92, -90, 64, 44);
  ctx.fillRect(28, -90, 64, 44);

  // N / S labels
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 26px ${FONT_EN}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("N", -60, -58);
  ctx.fillText("S", 60, -58);

  // Subtle curved highlight
  ctx.beginPath();
  ctx.arc(0, 10, 70, Math.PI, Math.PI * 0.65, true);
  ctx.strokeStyle = "#8C9AA8";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.stroke();
}

function drawSocSticker(ctx: any) {
  // Exact port of socSVG (viewBox -125 -125 250 250 -> drawn centered at 0,0)
  // White die-cut sticker border
  ctx.beginPath();
  ctx.roundRect(-108, -108, 216, 226, 16);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#F7F9FB";
  ctx.lineWidth = 24;
  ctx.stroke();
  ctx.fillStyle = "#123A25";
  ctx.fill();

  // Green PCB substrate
  const subGrad = ctx.createLinearGradient(-108, -108, 108, 108);
  subGrad.addColorStop(0, "#358A58");
  subGrad.addColorStop(1, "#1F5F3B");
  ctx.beginPath();
  ctx.roundRect(-108, -108, 216, 216, 16);
  ctx.fillStyle = subGrad;
  ctx.fill();

  // PCB traces
  ctx.save();
  ctx.globalAlpha *= 0.55;
  ctx.strokeStyle = "#4FA776";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-96, -40); ctx.lineTo(-84, -40); ctx.lineTo(-78, -46);
  ctx.moveTo(-96, -20); ctx.lineTo(-80, -20);
  ctx.moveTo(-96, 0); ctx.lineTo(-84, 0); ctx.lineTo(-78, 6);
  ctx.moveTo(-96, 20); ctx.lineTo(-80, 20);
  ctx.moveTo(-96, 40); ctx.lineTo(-84, 40); ctx.lineTo(-78, 34);
  ctx.moveTo(-40, -96); ctx.lineTo(-40, -84); ctx.lineTo(-46, -78);
  ctx.moveTo(-20, -96); ctx.lineTo(-20, -80);
  ctx.moveTo(0, -96); ctx.lineTo(0, -84); ctx.lineTo(6, -78);
  ctx.moveTo(20, -96); ctx.lineTo(20, -80);
  ctx.moveTo(40, -96); ctx.lineTo(40, -84); ctx.lineTo(34, -78);
  ctx.stroke();
  ctx.restore();

  // Corner gold pads
  ctx.fillStyle = "#D7B25A";
  for (const [cx, cy] of [[-94, -94], [94, -94], [-94, 94], [94, 94]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bottom SMD capacitors
  for (const x of [-60, -40, -20, 0, 20, 40, 60]) {
    ctx.fillStyle = "#B98C5F";
    ctx.fillRect(x - 7, 84, 14, 8);
    ctx.fillStyle = "#D9DEE3";
    ctx.fillRect(x - 7, 84, 3.5, 8);
    ctx.fillRect(x + 3.5, 84, 3.5, 8);
  }
  // Right SMD resistors
  for (const y of [-50, -30, -10, 10, 30, 50]) {
    ctx.fillStyle = "#2A2F35";
    ctx.fillRect(84, y - 7, 8, 14);
    ctx.fillStyle = "#D9DEE3";
    ctx.fillRect(84, y - 7, 8, 3.5);
    ctx.fillRect(84, y + 3.5, 8, 3.5);
  }

  // Silicon die drop shadow
  ctx.beginPath();
  ctx.roundRect(-74, -70, 148, 148, 9);
  ctx.fillStyle = "#0A0D10";
  ctx.fill();

  // Silicon die body
  const dieGrad = ctx.createLinearGradient(-74, -74, 74, 74);
  dieGrad.addColorStop(0, "#303740");
  dieGrad.addColorStop(0.5, "#171B20");
  dieGrad.addColorStop(1, "#0B0E11");
  ctx.beginPath();
  ctx.roundRect(-74, -74, 148, 148, 9);
  ctx.fillStyle = dieGrad;
  ctx.fill();
  ctx.strokeStyle = "#434C56";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Pin-1 mark
  ctx.beginPath();
  ctx.arc(-56, -56, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#262C33";
  ctx.fill();
  ctx.strokeStyle = "#4A535D";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Laser-etched markings
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#8A96A2";
  ctx.font = `900 34px ${FONT_EN}`;
  ctx.letterSpacing = "3px";
  ctx.fillText("NEXA", 0, -12);
  ctx.font = `700 19px ${FONT_EN}`;
  ctx.letterSpacing = "1.5px";
  ctx.fillText("N9 PRO", 0, 16);
  ctx.font = `600 13px ${FONT_EN}`;
  ctx.letterSpacing = "1.2px";
  ctx.fillText("2437 · 3nm", 0, 40);
  ctx.fillStyle = "#6D7884";
  ctx.font = `600 11px ${FONT_EN}`;
  ctx.fillText("TWN 0K8F2A", 0, 58);
  ctx.letterSpacing = "0px";

  // Diagonal glass sheen
  const shGrad = ctx.createLinearGradient(-74, -74, 74, 74);
  shGrad.addColorStop(0.28, "rgba(255,255,255,0)");
  shGrad.addColorStop(0.46, "rgba(255,255,255,0.18)");
  shGrad.addColorStop(0.6, "rgba(255,255,255,0)");
  ctx.beginPath();
  ctx.roundRect(-74, -74, 148, 148, 9);
  ctx.fillStyle = shGrad;
  ctx.fill();
}

// Helper to draw sticker PNG cleanly (with shape-safe shadow for rectangular phone/pcb only)
function drawStickerPNG(
  ctx: any,
  img: ImageHandle,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotDeg: number,
  sx: number,
  sy: number,
  lift: number,
  alpha: number,
  rectShadow = false
) {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(sx, sy);

  if (rectShadow) {
    const shAlpha = Math.max(0.08, 0.24 - 0.08 * lift);
    ctx.save();
    ctx.shadowColor = `rgba(22,34,46,${shAlpha.toFixed(3)})`;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6 + 30 * lift;
    ctx.shadowBlur = 12 + 30 * lift;
    ctx.fillStyle = "rgba(22,34,46,0.01)";
    ctx.beginPath();
    ctx.roundRect(-w * 0.44, -h * 0.44, w * 0.88, h * 0.88, Math.min(w, h) * 0.12);
    ctx.fill();
    ctx.restore();
  }

  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
}

// Helper: draw kicker label (orange square + Chinese text + English tag)
function drawKicker(
  ctx: any,
  x: number,
  y: number,
  sqSize: number,
  zhText: string,
  zhSize: number,
  zhColor: string,
  enText: string,
  enSize: number,
  enColor: string,
  enGap: number,
  enSpacing = 0.18
) {
  ctx.fillStyle = "#FF5A36";
  ctx.fillRect(x, y + (zhSize - sqSize) * 0.45, sqSize, sqSize);

  const tx = x + sqSize + 14;
  ctx.font = `700 ${zhSize}px ${FONT_ZH}`;
  ctx.fillStyle = zhColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.letterSpacing = `${(zhSize * 0.04).toFixed(1)}px`;
  ctx.fillText(zhText, tx, y);
  const zhW = ctx.measureText(zhText).width;

  ctx.font = `600 ${enSize}px ${FONT_EN}`;
  ctx.fillStyle = enColor;
  ctx.letterSpacing = `${(enSize * enSpacing).toFixed(1)}px`;
  ctx.fillText(enText, tx + zhW + enGap, y + (zhSize - enSize) * 0.55);
  ctx.letterSpacing = "0px";
}

// ---------- Main Frame Renderer ----------
function renderPaperClipFrame(ctx: any, t: number, imgs: PaperClipAssets) {
  const C = camAt(t);
  const W = worldM(t, C);
  const M = W.m;

  // 1. Stage radial gradient background (1920x1080 screen space)
  const bgGrad = ctx.createRadialGradient(1920 * 0.35, 1080 * 0.5, 0, 1920 * 0.35, 1080 * 0.5, 1550);
  bgGrad.addColorStop(0, "#27333F");
  bgGrad.addColorStop(0.55, "#1D2731");
  bgGrad.addColorStop(1, "#161E26");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1920, 1080);

  // =========================================================================
  // 2. WORLD SPACE (2400 x 5900 giant smartphone canvas)
  // =========================================================================
  ctx.save();
  ctx.transform(M[0], M[1], M[2], M[3], M[4], M[5]);

  // 2a. Bezel + white sticker outline + drop shadow + side hardware buttons
  {
    const z = C.z * W.ls;
    const L = W.L;
    const bw = Math.max(46, 14 / z) * (1 + 0.45 * L);

    // Outer white die-cut bezel border with drop shadow
    ctx.save();
    ctx.shadowColor = `rgba(4,8,12,${lerp(0.5, 0.34, L).toFixed(3)})`;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = lerp(8, 30, L) / z;
    ctx.shadowBlur = lerp(14, 56, L) / z;
    ctx.fillStyle = "#F7F9FB";
    ctx.beginPath();
    ctx.roundRect(-130 - bw, -130 - bw, 2660 + 2 * bw, 6160 + 2 * bw, 330 + bw);
    ctx.fill();
    ctx.restore();

    // Hardware side buttons
    ctx.fillStyle = "#F7F9FB";
    ctx.beginPath();
    ctx.roundRect(2556, 1180, 44, 420, 26);
    ctx.roundRect(-200, 1000, 44, 300, 26);
    ctx.roundRect(-200, 1380, 44, 300, 26);
    ctx.fill();

    // Dark phone bezel body
    ctx.fillStyle = "#0E141A";
    ctx.beginPath();
    ctx.roundRect(-130, -130, 2660, 6160, 330);
    ctx.fill();
  }

  // 2b. Clipped Screen Interior (0, 0, 2400, 5900, r=210)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, WW, WH, 210);
  ctx.clip();

  // Screen paper background
  ctx.fillStyle = "#E9EEF2";
  ctx.fillRect(0, 0, WW, WH);

  // Viewport-culled 48px dot grid
  const dotsAlpha = clamp((C.z - 0.3) / 0.35);
  if (dotsAlpha > 0.01) {
    // Compute visible world AABB via inverse of M
    const det = M[0] * M[3] - M[1] * M[2];
    if (Math.abs(det) > 1e-6) {
      const inv = (sx: number, sy: number): [number, number] => {
        const dx = sx - M[4];
        const dy = sy - M[5];
        return [(M[3] * dx - M[2] * dy) / det, (-M[1] * dx + M[0] * dy) / det];
      };
      const corners = [inv(0, 0), inv(1920, 0), inv(1920, 1080), inv(0, 1080)];
      const minX = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[0])) / 48) * 48);
      const maxX = Math.min(WW, Math.ceil(Math.max(...corners.map((c) => c[0])) / 48) * 48);
      const minY = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[1])) / 48) * 48);
      const maxY = Math.min(WH, Math.ceil(Math.max(...corners.map((c) => c[1])) / 48) * 48);

      ctx.save();
      ctx.globalAlpha *= dotsAlpha;
      ctx.fillStyle = "#C5CFD8";
      ctx.beginPath();
      for (let gy = minY; gy <= maxY; gy += 48) {
        for (let gx = minX; gx <= maxX; gx += 48) {
          ctx.moveTo(gx + 2.3, gy);
          ctx.arc(gx, gy, 2.3, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      ctx.restore();
    }
  }

  // Phone status bar & bottom home indicator
  {
    // Punch-hole camera
    ctx.fillStyle = "#0E141A";
    ctx.beginPath();
    ctx.arc(1200, 74, 34, 0, Math.PI * 2);
    ctx.fill();

    // Time "10:00"
    ctx.fillStyle = "#25313D";
    ctx.font = `700 52px ${FONT_EN}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("10:00", 150, 44);

    // Signal bars
    const bars = [14, 24, 34, 46];
    for (let i = 0; i < bars.length; i++) {
      ctx.beginPath();
      ctx.roundRect(1880 + i * 22, 48 + (50 - bars[i]), 14, bars[i], 3);
      ctx.fill();
    }

    // Battery icon
    ctx.strokeStyle = "#25313D";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(2022.5, 54.5, 83, 37, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(2029, 61, 56, 24, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(2112, 66, 8, 14, [0, 4, 4, 0]);
    ctx.fill();
  }

  // ---------- SECTION A: Title & Hook (y ~ 372..1050) ----------
  {
    const AX = 340;
    const k = oC(P(t, EV.kicker, 0.35));
    if (k > 0.005) {
      ctx.save();
      ctx.globalAlpha *= k;
      ctx.translate(0, (1 - k) * 18);
      drawKicker(ctx, AX, 372, 20, "硬核拆解", 30, "#25313D", "EXPLAINER · NO.001", 26, "#8C9AA8", 14, 0.16);
      ctx.restore();
    }

    // Masked Line 1: 一部手机里，
    const u1 = oX(P(t, EV.title1, 0.5));
    if (u1 > 0.002) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(AX - 10, 440, 1000, 150);
      ctx.clip();
      ctx.font = `900 124px ${FONT_ZH}`;
      ctx.fillStyle = "#25313D";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.letterSpacing = "-1.2px";
      ctx.fillText("一部手机里，", AX, 444 + (1 - u1) * 150);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }

    // Masked Line 2: 藏着多少种元素？ + orange highlight marker
    const u2 = oX(P(t, EV.title2, 0.5));
    const mk = ioC(P(t, EV.marker[0], EV.marker[1] - EV.marker[0]));
    if (u2 > 0.002 || mk > 0.002) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(AX - 10, 596, 1120, 160);
      ctx.clip();
      if (mk > 0.002) {
        ctx.fillStyle = "#FF5A36";
        ctx.fillRect(AX + 124 * 2, 596 + 112, 124 * 5 * mk, 30);
      }
      if (u2 > 0.002) {
        ctx.font = `900 124px ${FONT_ZH}`;
        ctx.fillStyle = "#25313D";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.letterSpacing = "-1.2px";
        ctx.fillText("藏着多少种元素？", AX, 600 + (1 - u2) * 160);
        ctx.letterSpacing = "0px";
      }
      ctx.restore();
    }

    // Subtitle EN
    const subA = oC(P(t, EV.sub_en, 0.4));
    if (subA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= subA;
      ctx.font = `600 30px ${FONT_EN}`;
      ctx.fillStyle = "#8C9AA8";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.letterSpacing = "4.2px";
      ctx.fillText("HOW MANY ELEMENTS HIDE INSIDE ONE PHONE?", AX + (1 - subA) * -30, 800);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }

    // Horizontal rule
    const ruleU = oQ(P(t, EV.sub_en + 0.08, 0.5));
    if (ruleU > 0.005) {
      ctx.fillStyle = "#25313D";
      ctx.fillRect(AX, 870, 600 * ruleU, 3);
    }

    // Note ZH
    const noteA = oC(P(t, EV.sub_en + 0.16, 0.4));
    if (noteA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= noteA;
      ctx.font = `500 28px ${FONT_ZH}`;
      ctx.fillStyle = "#5E6D7B";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("拆开一部智能手机，逐一对照元素周期表", AX, 900 + (1 - noteA) * 14);
      ctx.restore();
    }

    // 10 dashed element placeholder slots
    for (let i = 0; i < 10; i++) {
      const su = P(t, EV.slots[0] + i * 0.028, 0.22);
      if (su <= 0) continue;
      const sa = 0.85 * clamp(su * 3);
      const sc = oB(su, 1.6);
      const cx = AX + i * 58 + 23;
      const cy = 986 + 23;
      ctx.save();
      ctx.globalAlpha *= sa;
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.strokeStyle = "#AEBAC5";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.roundRect(-23, -23, 46, 46, 9);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // ---------- SECTION E (Map Base Layer, z=4) ----------
  {
    const mi = P(t, EV.map_in[0], EV.map_in[1] - EV.map_in[0]);
    if (mi > 0.002) {
      drawWorldMap(ctx, oC(mi), (1 - oC(mi)) * 40);
    }
    const etA = oC(P(t, EV.map_in[0] + 0.1, 0.4));
    if (etA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= etA;
      drawKicker(
        ctx,
        MAP_BOUNDS[0][0],
        MAP_BOUNDS[0][1] - 66,
        20,
        "04 它们从哪里来",
        30,
        "#25313D",
        "SUPPLY ROUTES · 主要产地示意",
        20,
        "#8C9AA8",
        18,
        0.18
      );
      ctx.restore();
    }
  }

  // ---------- SECTION D (Axis & Title, z=7..9) ----------
  const reS = EV.re_pill[0];
  const reF = oC(P(t, reS, 0.1));
  {
    const dtA = oC(P(t, EV.chips[0] + 0.1, 0.4));
    if (dtA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= dtA;
      drawKicker(ctx, DX, DY - 40, 20, "03 按类别统计", 30, "#25313D", "BY CATEGORY · 共 70 种", 20, "#8C9AA8", 18, 0.18);
      ctx.restore();
    }

    const axA = oC(P(t, EV.axis_in, 0.5));
    if (axA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= axA;
      const yTop = rowY(0) + 30;
      const yBot = rowY(4) + 46 + CH + 14;
      ctx.strokeStyle = "#25313D";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(DX - 14, yTop);
      ctx.lineTo(DX - 14, yBot);
      ctx.stroke();

      ctx.strokeStyle = "#AEBAC5";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 8]);
      ctx.fillStyle = "#8C9AA8";
      ctx.font = `600 24px ${FONT_EN}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (const n of [5, 10, 15, 20]) {
        const gx = DX + n * CPX - 3;
        ctx.beginPath();
        ctx.moveTo(gx, yTop);
        ctx.lineTo(gx, yBot);
        ctx.stroke();
        ctx.fillText(String(n), gx, rowY(4) + 46 + CH + 52);
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // ---------- SECTION C (Periodic Table Tiles + Counter, z=8..9) ----------
  const CB = { x: TX + 2 * TP + 18, y: TY };
  {
    for (let idx = 0; idx < TILES.length; idx++) {
      const o = TILES[idx];
      const u = P(t, EV.table_in[0] + o.delay, 0.34);
      const alpha = clamp(u * 3);
      if (alpha <= 0.005) continue;

      const e = oB(u, 1.4);
      let s = lerp(0.55, 1, e);
      let bg = "#" + CARD;
      let fg = "#" + MID;
      let nm = "#" + MID;
      let borderCol = "#CDD6DE";
      let isHole = false;

      if (o.lt != null && t >= o.lt) {
        const q = P(t, o.lt, 0.16);
        const w = wob(t - o.lt, 5, 12);
        s *=
          1 +
          0.16 * (1 - q) * (o.lt === EV.first_lit ? 0.94 : 1) +
          0.02 * w * (o.lt === EV.first_lit ? 2 : 1);
        const col = o.re ? OR : INK;
        const cq = o.lt === EV.first_lit ? 1 : oC(q);
        bg = mixc(CARD, col, cq);
        fg = mixc(MID, "FFFFFF", cq);
        nm = mixc(MID, "D9E0E6", cq);
        borderCol = mixc("CDD6DE", col, cq);
      }
      if (o.hole != null && t >= o.hole) {
        isHole = true;
        s = 1;
      }

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(o.x + TS / 2, o.y + TS / 2);
      ctx.scale(s, s);
      ctx.translate(-TS / 2, -TS / 2);

      if (isHole) {
        ctx.strokeStyle = "#AEBAC5";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.roundRect(6, 6, TS - 12, TS - 12, 10);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (o.Z === 0) {
        ctx.strokeStyle = "#CDD6DE";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(1, 1, TS - 2, TS - 2, 12);
        ctx.stroke();
        ctx.fillStyle = "#8C9AA8";
        ctx.font = `600 19px ${FONT_EN}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(o.label || "", TS / 2, 43);
      } else {
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(0, 0, TS, TS, 12);
        ctx.fill();
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = nm;
        ctx.font = `500 15px ${FONT_EN}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(String(o.Z), 11, 9);

        ctx.fillStyle = fg;
        ctx.font = `700 40px ${FONT_EN}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(SYM[o.Z - 1], TS / 2, 34);
      }
      ctx.restore();
    }

    // Counter block (02 对照元素周期表 + live count 0..70 / 118)
    const tf = Math.round(t * 30) / 30;
    const BLd = EV.badge_land.filter((v) => v <= tf + 1e-4);
    const lit = tf < EV.first_lit - 1e-4 ? BLd.length : LT.filter((v) => v <= tf).length;
    const lk = P(t, EV.cascade[1], 0.25);
    const numCol =
      lk > 0 && lk < 1 ? mixc(OR, INK, lk) : lk >= 1 ? "#25313D" : lit > 0 ? "#25313D" : "#8C9AA8";
    const td = lit >= 10 && lit < 70 ? LT[Math.floor(lit / 10) * 10 - 1] : -9;
    const numScale =
      1 +
      0.06 * wob(t - EV.cascade[1], 4, 9) * (t >= EV.cascade[1] ? 1 : 0) +
      0.05 * (1 - oC(P(t, td, 0.2))) * (td > 0 ? 1 : 0) +
      (tf < EV.first_lit && BLd.length ? 0.07 * (1 - oC(P(t, BLd[BLd.length - 1], 0.12))) : 0);

    const q0 = oC(P(t, EV.counter_in, 0.4));
    if (q0 > 0.005) {
      ctx.save();
      ctx.globalAlpha *= q0;
      drawKicker(ctx, CB.x, CB.y + 6 + (1 - q0) * 24, 20, "02 对照元素周期表", 30, "#25313D", "PERIODIC TABLE", 20, "#8C9AA8", 18, 0.18);
      ctx.restore();
    }

    const q1 = oC(P(t, EV.counter_in + 0.06, 0.4));
    const numAlpha = t >= EV.peel ? (1 - 0.75 * oC(P(t, EV.peel, 0.1))) * q1 : q1;
    if (numAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha *= numAlpha;
      const ny = CB.y + 44 + (1 - q1) * 24;
      ctx.translate(CB.x - 8, ny + 165);
      ctx.scale(numScale, numScale);
      ctx.font = `900 236px ${FONT_EN}`;
      ctx.fillStyle = numCol;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.letterSpacing = "-10px";
      ctx.fillText(String(lit), 0, -165);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }

    const q2 = oC(P(t, EV.counter_in + 0.12, 0.4));
    if (q2 > 0.005) {
      ctx.save();
      ctx.globalAlpha *= q2;
      ctx.font = `800 84px ${FONT_EN}`;
      ctx.fillStyle = "#8C9AA8";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.letterSpacing = "-1.6px";
      ctx.fillText("/ 118", CB.x + 330, CB.y + 148 + (1 - q2) * 24);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }

    const q3 = oC(P(t, EV.counter_in + 0.18, 0.4));
    if (q3 > 0.005) {
      ctx.save();
      ctx.globalAlpha *= q3;
      ctx.font = `700 30px ${FONT_ZH}`;
      ctx.fillStyle = "#25313D";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("种元素，出现在一部手机里", CB.x + 338, CB.y + 248 + (1 - q3) * 24);
      ctx.restore();
    }
  }

  // ---------- SECTION D (70 Flying/Landed Chips + Category Labels & Counters, z=12..16) ----------
  {
    const cnt = [0, 0, 0, 0, 0];
    const lastL = [-9, -9, -9, -9, -9];

    for (let idx = 0; idx < CHIPS.length; idx++) {
      const o = CHIPS[idx];
      if (t < o.tl) continue;
      const lq = oC(P(t, o.tl, 0.1));
      const q = chipPos(o, t);
      const { u, e, arc, x, y } = q;
      const w = lerp(TS, CW, e);
      const h = lerp(TS, CH, e);
      if (u >= 1) {
        cnt[o.ci] = Math.max(cnt[o.ci], o.j + 1);
        lastL[o.ci] = Math.max(lastL[o.ci], o.t0 + EV.chip_flight);
      }
      const alpha = o.ci === 1 ? 1 - reF : 1;
      if (alpha <= 0.005) continue;

      const land = wob(t - o.t0 - EV.chip_flight, 5, 12) * (u >= 1 ? 1 : 0);
      const sc = (1 + 0.08 * lq * (1 - e)) * (1 + 0.06 * arc) - 0.05 * land;
      const rot = (arc * ((o.j % 3) - 1) * 7 * Math.PI) / 180;
      const sh = Math.max(arc, lq * (1 - e) * 0.6);

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      ctx.translate(-w / 2, -h / 2);

      if (sh > 0.02) {
        ctx.shadowColor = `rgba(22,34,46,${(0.22 * sh).toFixed(3)})`;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 14 * sh;
        ctx.shadowBlur = 24 * sh;
      }
      ctx.fillStyle = "#" + o.col;
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, 10);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 ${lerp(40, 27, e).toFixed(1)}px ${FONT_EN}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(o.sym, w / 2, lerp(34, 23, e));
      ctx.restore();
    }

    // Category labels + live bar-end totals
    CATS.forEach((c, i) => {
      const y = rowY(i);
      const lq = oC(P(t, EV.chips[0] + ROWO.indexOf(i) * EV.chip_stagger[1] + EV.chip_flight * 0.8, 0.3));
      const labA = lq * (i === 1 ? 1 - reF : 1);
      if (labA > 0.005) {
        ctx.save();
        ctx.globalAlpha *= labA;
        const ty = y + (1 - lq) * 16;
        ctx.font = `700 34px ${FONT_ZH}`;
        ctx.fillStyle = "#25313D";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(c.zh, DX, ty);
        const zhW = ctx.measureText(c.zh).width;

        ctx.font = `600 16px ${FONT_EN}`;
        ctx.fillStyle = "#8C9AA8";
        ctx.letterSpacing = "2.8px";
        ctx.fillText(c.en, DX + zhW + 16, ty + 14);
        ctx.letterSpacing = "0px";
        ctx.restore();
      }

      const n = cnt[i];
      const numA = n > 0 ? (i === 1 ? 1 - reF : 1) : 0;
      if (numA > 0.005) {
        const sc = 1 + 0.16 * (1 - oC(P(t, lastL[i], 0.16)));
        ctx.save();
        ctx.globalAlpha *= numA;
        ctx.translate(DX + n * CPX + 18, y + 46 + 43);
        ctx.scale(sc, sc);
        ctx.font = `900 64px ${FONT_EN}`;
        ctx.fillStyle = c.k === "re" ? "#FF5A36" : "#25313D";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.letterSpacing = "-1.9px";
        ctx.fillText(String(n), 0, -40);
        ctx.letterSpacing = "0px";
        ctx.restore();
      }
    });
  }

  // ---------- SECTION B (4 Parts + Hero Phone + Leaders + Labels + Badges, z=6..31) ----------
  {
    // 4 Teardown Part Stickers (z=6)
    for (let i = 0; i < 4; i++) {
      const p = PARTS[i];
      const t0 = p.land - 0.44;
      if (t < t0) continue;
      const u = P(t, t0, 0.44);
      const src = phoneAt(t0);
      const e = oC(u);
      const arc = Math.sin(Math.PI * u);
      const x = lerp(src.x, p.x, e);
      const y = lerp(src.y, p.y, e) - arc * 60;
      const w = wob(t - p.land, 4, 9);
      const s = lerp(0.45, p.s, oB(u, 1.2)) * (1 - 0.03 * w);
      const r = lerp(i % 2 ? -18 : 16, p.r, e) + w * -1.2;
      const alpha = clamp(u * 6);
      const lift = u < 1 ? 0.8 * (1 - e) + 0.2 * arc : 0;

      if (p.k === "battery") {
        drawStickerPNG(ctx, imgs.battery, x, y, p.w, p.h, r, s, s, lift, alpha, false);
      } else if (p.k === "pcb") {
        drawStickerPNG(ctx, imgs.pcb, x, y, p.w, p.h, r, s, s, lift, alpha, true);
      } else {
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.translate(x, y);
        ctx.rotate((r * Math.PI) / 180);
        ctx.scale(s, s);
        if (p.k === "soc") {
          ctx.save();
          ctx.shadowColor = `rgba(22,34,46,${(0.24 - 0.08 * lift).toFixed(3)})`;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 6 + 30 * lift;
          ctx.shadowBlur = 10 + 30 * lift;
          ctx.fillStyle = "rgba(22,34,46,0.01)";
          ctx.beginPath();
          ctx.roundRect(-104, -104, 208, 214, 16);
          ctx.fill();
          ctx.restore();
          drawSocSticker(ctx);
        } else {
          drawMagnetSticker(ctx, lift);
        }
        ctx.restore();
      }
    }

    // Hero Phone Sticker (z=20)
    {
      const ph = phoneAt(t);
      const land = EV.phone_land;
      const pre = t < land;
      const he = iQ(P(t, 0, land));
      const sq = pre ? 0 : wob(t - land, 4, 12);
      const slY = pre ? -420 * (1 - he) : 0;
      const slR = pre ? -14 * (1 - he) : -0.8 * sq;
      const slS = pre ? 1 + 0.18 * (1 - he) : 1;
      const slSx = 1 + 0.04 * sq;
      const slSy = 1 - 0.05 * sq;
      const slLift = pre ? 1 - he : 0;
      const fl = (1 - oC(P(t, EV.phone_fly[0] - 0.05, 0.3))) * oC(P(t, 0.3, 0.5));
      const fy = Math.sin((t - 0.3) * 2.6) * 9 * fl;
      const fr = Math.sin((t - 0.3) * 2.0 + 0.4) * 1.3 * fl;
      const lift = Math.min(1, Math.max(ph.lift * 0.6, slLift) + 0.14 * fl * (0.5 + 0.5 * Math.sin((t - 0.3) * 2.6)));

      drawStickerPNG(
        ctx,
        imgs.phone,
        ph.x,
        ph.y - fy + slY,
        META.phone.w,
        META.phone.h,
        ph.r + slR + fr,
        ph.s * slS * slSx,
        ph.s * slS * slSy,
        lift,
        1,
        true
      );
    }

    // 5 Leader Lines + Anchor Dots + Labels + 10 Element Badges (z=30..31)
    PARTS.forEach((p) => {
      const lu = oC(P(t, p.lt, 0.28));
      if (lu > 0.005) {
        ctx.strokeStyle = "#25313D";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.an[0], p.an[1]);
        ctx.lineTo(lerp(p.an[0], p.end[0], lu), lerp(p.an[1], p.end[1], lu));
        ctx.stroke();
      }
      const du = P(t, p.lt - 0.04, 0.22);
      if (du > 0.005) {
        const dr = 11 * oB(du, 2.2);
        if (dr > 0.2) {
          ctx.beginPath();
          ctx.arc(p.an[0], p.an[1], dr, 0, Math.PI * 2);
          ctx.fillStyle = "#25313D";
          ctx.fill();
          ctx.strokeStyle = "#F7F9FB";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }

      const tu = oC(P(t, p.lt + 0.06, 0.24));
      const dir = p.side === "L" ? 1 : -1;
      if (tu > 0.005) {
        ctx.save();
        ctx.globalAlpha *= tu;
        const tx = p.labX + dir * (1 - tu) * 24;
        ctx.textAlign = p.side === "L" ? "right" : "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#25313D";
        ctx.font = `900 50px ${FONT_ZH}`;
        ctx.fillText(p.zh, tx, p.labY);

        ctx.fillStyle = "#8C9AA8";
        ctx.font = `600 17px ${FONT_EN}`;
        ctx.letterSpacing = "3.4px";
        ctx.fillText(p.en, tx, p.labY + 60);
        ctx.letterSpacing = "0px";
        ctx.restore();
      }

      // Element Badges (disappear when peeled off for Graphic Match #1)
      p.els.forEach((sym, j) => {
        const bu = P(t, p.lt + 0.1 + j * 0.04, 0.22);
        if (bu <= 0 || t >= p.badgeDet[j]) return;
        const sc = oB(bu, 2);
        if (sc <= 0.01) return;
        const bx = p.labX + p.badgeOffsets[j];
        const by = p.labY + 94;
        ctx.save();
        ctx.translate(bx + 31, by + 31);
        ctx.scale(sc, sc);
        ctx.translate(-31, -31);
        ctx.fillStyle = RE.has(sym) ? "#FF5A36" : "#25313D";
        ctx.beginPath();
        ctx.roundRect(0, 0, 62, 62, 11);
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.font = `800 30px ${FONT_EN}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(sym, 31, 15);

        ctx.fillStyle = "#5E6D7B";
        ctx.font = `700 24px ${FONT_ZH}`;
        ctx.fillText(ZH[sym], 31, 72);
        ctx.restore();
      });
    });
  }

  // ---------- SECTION E (Supply Routes, Stickers, Labels, Shenzhen Pin, z=25..28) ----------
  {
    const pk = Math.max(1, 0.4 / C.z);
    const rePillEnd = EV.re_pill[2];

    ORIG.forEach((o) => {
      // Dotted leader from sticker to map origin dot
      const leadA = oC(P(t, o.st, 0.2));
      if (leadA > 0.005) {
        ctx.save();
        ctx.globalAlpha *= leadA;
        ctx.strokeStyle = "#25313D";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.setLineDash([2, 9]);
        ctx.beginPath();
        ctx.moveTo(o.s[0], o.s[1]);
        ctx.lineTo(o.p[0], o.p[1]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Quadratic supply route draw-on
      const ru = P(t, o.rt, EV.route_dur);
      if (ru > 0.002) {
        ctx.save();
        ctx.strokeStyle = "#" + o.col;
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        strokePartialLUT(ctx, o.lut, 0, o.lut.total * ioC(ru));
        ctx.restore();
      }

      // Arrowhead at destination end
      const ar = oB(P(t, o.rt + EV.route_dur - 0.08, 0.24), 2);
      if (ar > 0.01) {
        const asc = ar * Math.min(pk, 1.8);
        ctx.save();
        ctx.translate(o.ap[0], o.ap[1]);
        ctx.rotate(o.aa);
        ctx.scale(asc, asc);
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-12, -13);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-12, 13);
        ctx.closePath();
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#F7F9FB";
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = "#" + o.col;
        ctx.fill();
        ctx.restore();
      }

      // Origin dot
      const du = P(t, o.st - 0.06, 0.2);
      if (du > 0.005) {
        const dr = 12 * oB(du, 2);
        if (dr > 0.2) {
          ctx.beginPath();
          ctx.arc(o.p[0], o.p[1], dr, 0, Math.PI * 2);
          ctx.fillStyle = "#" + o.col;
          ctx.fill();
          ctx.strokeStyle = "#F7F9FB";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }

      // Traveling packet dots along route
      for (let k = 0; k < 3; k++) {
        let pAlpha = 0;
        let qPt: [number, number] | null = null;
        if (ru < 1) {
          if (k === 0 && ru > 0) {
            pAlpha = 1;
            qPt = pointAtLength(o.lut, o.lut.total * ioC(ru));
          }
        } else {
          const f = (((t - o.rt - EV.route_dur) * 0.55 + k / 3) % 1 + 1) % 1;
          pAlpha = clamp(f * 8) * clamp((1 - f) * 8);
          qPt = pointAtLength(o.lut, o.lut.total * f);
        }
        if (pAlpha > 0.01 && qPt) {
          ctx.save();
          ctx.globalAlpha *= pAlpha;
          ctx.beginPath();
          ctx.arc(qPt[0], qPt[1], 9 * pk, 0, Math.PI * 2);
          ctx.fillStyle = "#" + o.col;
          ctx.fill();
          ctx.strokeStyle = "#F7F9FB";
          ctx.lineWidth = 4 * pk;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Origin mineral cutout sticker PNG
      const sl = slap(t, o.st, 0.2);
      if (sl.o > 0.005) {
        const m = META[o.k];
        drawStickerPNG(
          ctx,
          imgs[o.k],
          o.s[0],
          o.s[1],
          m.w,
          m.h,
          sl.r + (o.k === "tin" ? -3 : 2),
          o.sc * sl.s,
          o.sc * sl.s,
          sl.lift,
          sl.o
        );
      }

      // Origin pill label (rareearth reveals after Graphic Match #3 pill lands at EV.re_pill[2])
      let labVisible = false;
      let labScale = 1;
      let reClipFrac = 1;
      if (o.k === "rareearth") {
        if (t >= rePillEnd) {
          labVisible = true;
          labScale = 1 + 0.12 * wob(t - rePillEnd, 4, 10);
          reClipFrac = oC(P(t, rePillEnd + 0.03, 0.22));
        }
      } else {
        const lb = oB(P(t, o.st + 0.08, 0.3), 1.8);
        if (lb > 0.01) {
          labVisible = true;
          labScale = lb;
        }
      }

      if (labVisible) {
        ctx.save();
        ctx.font = `900 34px ${FONT_ZH}`;
        const mainW = ctx.measureText(o.zhMain).width;
        let numW = 0;
        if (o.zhNum) {
          ctx.font = `900 34px ${FONT_EN}`;
          numW = 10 + ctx.measureText(o.zhNum).width;
        }
        ctx.font = `500 26px ${FONT_ZH}`;
        const plW = ctx.measureText(o.pl).width;
        const padX = 18;
        const Wa = padX * 2 + mainW + numW;
        const Wf = Wa + 12 + plW;
        const Hh = 56;
        const leftX = o.lp ? o.labX : o.labX - Wf / 2;

        if (o.k === "rareearth") {
          const pivX = leftX + Wa / 2;
          const pivY = o.labY + Hh / 2;
          ctx.translate(pivX, pivY);
          ctx.scale(labScale, labScale);
          ctx.translate(-pivX, -pivY);
          const visW = lerp(Wa, Wf, reClipFrac);
          ctx.beginPath();
          ctx.roundRect(leftX, o.labY, visW, Hh, 10);
          ctx.clip();
        } else {
          ctx.translate(o.labX, o.labY);
          ctx.scale(labScale, labScale);
          ctx.translate(-o.labX, -o.labY);
        }

        ctx.fillStyle = o.col === OR ? "#FF5A36" : "#25313D";
        ctx.beginPath();
        ctx.roundRect(leftX, o.labY, Wf, Hh, 10);
        ctx.fill();

        let curX = leftX + padX;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.font = `900 34px ${FONT_ZH}`;
        ctx.fillText(o.zhMain, curX, o.labY + Hh / 2);
        curX += mainW;
        if (o.zhNum) {
          curX += 10;
          ctx.font = `900 34px ${FONT_EN}`;
          ctx.fillText(o.zhNum, curX, o.labY + Hh / 2 + 1);
          curX += numW - 10;
        }
        curX += 12;
        ctx.save();
        ctx.globalAlpha *= 0.85;
        ctx.font = `500 26px ${FONT_ZH}`;
        ctx.fillText(o.pl, curX, o.labY + Hh / 2 + 1);
        ctx.restore();

        ctx.restore();
      }
    });

    // Shenzhen Assembly Destination Pin + Pulse Ring
    const pu = P(t, EV.pin, 0.3);
    if (pu > 0.005) {
      if (t > EV.pin) {
        const rp = ((t - EV.pin) % 1.1) / 1.1;
        ctx.save();
        ctx.globalAlpha *= (1 - rp) * 0.8;
        ctx.strokeStyle = "#FF5A36";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(DEST[0], DEST[1], 26 * (1 + rp * 1.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const psc = oB(pu, 2);
      if (psc > 0.01) {
        ctx.save();
        ctx.translate(DEST[0], DEST[1]);
        ctx.scale(psc, psc);
        ctx.shadowColor = "rgba(22,34,46,0.3)";
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 8;
        ctx.shadowBlur = 18;
        ctx.fillStyle = "#F7F9FB";
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        ctx.fillStyle = "#FF5A36";
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const pl = oC(P(t, EV.pin + 0.05, 0.2));
    if (pl > 0.005) {
      ctx.save();
      ctx.globalAlpha *= clamp(pl * 1.6);
      const px = DEST[0] + 46 + (1 - pl) * -44;
      const py = DEST[1] - 30;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#25313D";
      ctx.font = `900 50px ${FONT_ZH}`;
      ctx.fillText("深圳", px, py);
      const szW = ctx.measureText("深圳").width;
      ctx.fillStyle = "#5E6D7B";
      ctx.font = `700 30px ${FONT_ZH}`;
      ctx.fillText("组装 ASSEMBLY", px + szW + 12, py + 15);
      ctx.restore();
    }
  }

  // ---------- GRAPHIC MATCH #1: 10 Flying Teardown Badges -> First 10 Tiles (z=36) ----------
  if (t < EV.first_lit) {
    const S0 = 62 / 104;
    for (let i = 0; i < FLY_BADGES.length; i++) {
      const o = FLY_BADGES[i];
      if (t < o.pk) continue;
      const pu = oC(P(t, o.pk, 0.12));
      const g = eBd(P(t, o.ts, o.ld - 0.08 - o.ts));
      const du = P(t, o.ld - 0.08, 0.08);
      const dr = iQ(du);
      const sw = t >= o.ld ? wob(t - o.ld, 4.5, 13) : 0;
      const [sx, sy] = o.S;
      const [tx, ty] = o.T;
      const dx = tx - sx;
      const dy = ty - sy;
      const L = Math.hypot(dx, dy) || 1;
      const arc = Math.sin(Math.PI * g) * o.amp * o.sg;
      const x = sx + dx * g - (dy / L) * arc;
      const y = sy + dy * g + (dx / L) * arc;
      let sc = g <= 0 ? S0 * (1 + 0.15 * pu) : lerp(S0 * 1.15, 1.36, oC(Math.min(1, g * 1.25)));
      sc = t >= o.ld ? 1 + 0.15 * sw : lerp(sc, 1.15, dr);
      const r = o.rr * pu * (1 - g) + Math.sin(Math.PI * g) * o.rr * 0.9;
      const lift = (1 - dr) * Math.max(pu * 0.55, g > 0 ? 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, g * 1.15)) : 0);
      const rad = lerp(18.4, 12, oC(g));
      const ringW = (6 * Math.min(1, Math.max(pu, lift) * 2.2)) / Math.max(0.2, sc);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((r * Math.PI) / 180);
      ctx.scale(sc, sc);
      ctx.translate(-52, -52);

      // White die-cut ring + drop shadow
      ctx.save();
      ctx.shadowColor = `rgba(22,34,46,${(0.14 + 0.2 * lift).toFixed(3)})`;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = (3 + 20 * lift) / Math.max(0.2, sc);
      ctx.shadowBlur = (5 + 28 * lift) / Math.max(0.2, sc);
      ctx.fillStyle = "#F7F9FB";
      ctx.beginPath();
      ctx.roundRect(-ringW, -ringW, 104 + 2 * ringW, 104 + 2 * ringW, rad + ringW);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = o.col;
      ctx.beginPath();
      ctx.roundRect(0, 0, 104, 104, rad);
      ctx.fill();

      const xf = P(g, 0.3, 0.4);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      if (1 - xf > 0.01) {
        ctx.save();
        ctx.globalAlpha *= 1 - xf;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `800 50.3px ${FONT_EN}`;
        ctx.fillText(o.sym, 52, 25.2);
        ctx.restore();
      }
      if (xf > 0.01) {
        ctx.save();
        ctx.globalAlpha *= xf;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 40px ${FONT_EN}`;
        ctx.fillText(o.sym, 52, 34);
        ctx.restore();
      }
      if (1 - pu > 0.01) {
        ctx.save();
        ctx.globalAlpha *= 1 - pu;
        ctx.fillStyle = "#5E6D7B";
        ctx.font = `700 40.3px ${FONT_ZH}`;
        ctx.fillText(o.zh, 52, 120.8);
        ctx.restore();
      }
      const znA = P(g, 0.65, 0.35);
      if (znA > 0.01) {
        ctx.save();
        ctx.globalAlpha *= znA;
        ctx.fillStyle = "#D9E0E6";
        ctx.font = `500 15px ${FONT_EN}`;
        ctx.textAlign = "left";
        ctx.fillText(String(o.Z), 11, 9);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  // Bottom home bar (z=40)
  ctx.fillStyle = "#25313D";
  ctx.beginPath();
  ctx.roundRect(950, 5842, 500, 18, 9);
  ctx.fill();

  // Aha glass sheen sweep across the phone screen (z=95)
  {
    const u = P(t, EV.aha - 0.06, 0.38);
    if (u > 0 && u < 1) {
      ctx.save();
      ctx.translate(lerp(-1400, 3000, ioS(u)) + 500, 700 + 4500);
      ctx.rotate((24 * Math.PI) / 180);
      const sg = ctx.createLinearGradient(-500, 0, 500, 0);
      sg.addColorStop(0, "rgba(255,255,255,0)");
      sg.addColorStop(0.5, "rgba(255,255,255,0.7)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(-500, -4500, 1000, 9000);
      ctx.restore();
    }
  }

  ctx.restore(); // end screen clip
  ctx.restore(); // end world transform

  // =========================================================================
  // 3. SCREEN-SPACE FX: GRAPHIC MATCH #3 (Orange Rare-Earth Bar -> "稀土 16" Pill)
  // =========================================================================
  {
    const [s0, s1, s2] = EV.re_pill;
    if (t >= s0 && t < s2) {
      const RO = ORIG[3];
      const BW = 15 * CPX + CW;
      const BH = CH;
      const BC: [number, number] = [DX + BW / 2, rowY(1) + 46 + CH / 2];

      // Measure label metrics to match Section E pill
      ctx.font = `900 34px ${FONT_ZH}`;
      const mainW = ctx.measureText(RO.zhMain).width;
      ctx.font = `900 34px ${FONT_EN}`;
      const numW = 10 + ctx.measureText(RO.zhNum || "16").width;
      ctx.font = `500 26px ${FONT_ZH}`;
      const plW = ctx.measureText(RO.pl).width;
      const Wa = 36 + mainW + numW;
      const Wf = Wa + 12 + plW;
      const Hh = 56;
      const LC: [number, number] = [RO.labX - Wf / 2 + Wa / 2, RO.labY + Hh / 2];

      const lag = 0.12 * oC(P(t, s0, s1 - s0));
      const CL = camAt(t - lag);
      const WL = worldM(t - lag, CL);
      const A = mapW(WL.m, BC[0], BC[1]);
      const kA = CL.z * WL.ls;
      const c = eIO(P(t, s0, s1 - s0));
      const e = ioC(P(t, s1, s2 - s1));
      const B = mapW(M, LC[0], LC[1]);
      const kB = C.z * W.ls;

      const dx = B[0] - A[0];
      const dy = B[1] - A[1];
      const L = Math.hypot(dx, dy) || 1;
      let nx = -dy / L;
      let ny = dx / L;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const arc = Math.sin(Math.PI * e);
      const X = lerp(A[0], B[0], e) + nx * arc * 110;
      const Y = lerp(A[1], B[1], e) + ny * arc * 110;
      const k = Math.exp(lerp(Math.log(kA), Math.log(kB), e)) * (1 + 0.12 * oC(e));
      const w = lerp(BW, Wa, c);
      const h = lerp(BH, Hh, c);
      const lift = Math.max(c * 0.5, arc);
      const pAlpha = clamp(P(t, s0, 0.07));
      const ringW = 5 * Math.min(1, c * 2) * (1 - P(e, 0.7, 0.3));

      ctx.save();
      ctx.globalAlpha *= pAlpha;
      ctx.translate(X, Y);
      ctx.scale(k, k);
      ctx.translate(-w / 2, -h / 2);

      // White ring + drop shadow
      ctx.save();
      ctx.shadowColor = `rgba(22,34,46,${(0.12 + 0.2 * lift).toFixed(3)})`;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = (4 + 18 * lift) / Math.max(0.2, k);
      ctx.shadowBlur = (8 + 26 * lift) / Math.max(0.2, k);
      ctx.fillStyle = "#F7F9FB";
      ctx.beginPath();
      ctx.roundRect(-ringW, -ringW, w + 2 * ringW, h + 2 * ringW, 10 + ringW);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#FF5A36";
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, 10);
      ctx.fill();

      const txA = P(c, 0.35, 0.5);
      if (txA > 0.01) {
        ctx.save();
        ctx.globalAlpha *= txA;
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const contentW = mainW + numW;
        const startX = (w - contentW) / 2;
        ctx.font = `900 34px ${FONT_ZH}`;
        ctx.fillText("稀土", startX, h / 2);
        ctx.font = `900 34px ${FONT_EN}`;
        ctx.fillText("16", startX + mainW + 10, h / 2 + 1);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // 4. SCREEN-SPACE END CARD (Contrail + Hero '70' Sticker + Copy)
  // =========================================================================
  if (t >= EV.peel - 0.05) {
    const EX = 860;
    const EB = 626;
    const eS = 1 + 0.02 * ((u) => (u * u * (3 - u)) / 2)(P(t, 8.5, 1.5));

    // Measure '70' width cleanly
    ctx.font = `900 400px ${FONT_EN}`;
    const w7 = ctx.measureText("7").width;
    const w0 = ctx.measureText("0").width;
    const eW = w7 + w0 - 20;

    ctx.save();
    ctx.translate(EX, EB + W.J);
    ctx.scale(eS, eS);
    ctx.translate(-EX, -EB);

    const toE = (p: [number, number]): [number, number] => [
      EX + (p[0] - EX) / eS,
      EB + (p[1] - W.J - EB) / eS,
    ];
    const S = toE(mapW(M, CB.x + 146, CB.y + 166));
    const G: [number, number] = [EX + eW / 2, EB - 146];
    const a0 = mapW(M, 2640, 0);
    const a1 = mapW(M, 2640, 5900);
    const kq = (680 - a0[1]) / (a1[1] - a0[1]);
    const Ep = toE([lerp(a0[0], a1[0], kq), 680]);
    const q1: [number, number] = [lerp(S[0], Ep[0], 0.55), Ep[1] + 30];
    const kk = (lerp(Ep[0], G[0], 0.42) - Ep[0]) / Math.max(1, Ep[0] - q1[0]);
    const q2: [number, number] = [
      Ep[0] + (Ep[0] - q1[0]) * kk,
      Ep[1] + (Ep[1] - q1[1]) * kk,
    ];
    const trailLUT = buildDualQuadLUT(S, q1, Ep, q2, G, 36);
    const Lt = trailLUT.total;
    const Ld = Math.min(58, Lt * 0.1);
    const Lv = Math.max(80, Lt - Ld - 250);
    const Dp = pointAtLength(trailLUT, Ld);

    const pk = EV.peel;
    const f0 = EV.endline[0];
    const land = EV.slam;
    const u = P(t, f0, land - f0);
    const ep = eHero(u);

    // Dotted orange contrail arc
    if (t >= f0 && ep > 0.01) {
      ctx.save();
      ctx.strokeStyle = "#FF5A36";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.setLineDash([0.1, Lv / 12]);
      ctx.lineDashOffset = -Ld;
      strokePartialLUT(ctx, trailLUT, Ld, Lt * ep);
      ctx.setLineDash([]);
      ctx.restore();

      // Origin pulsing ring + dot
      if (t > land) {
        const rp = (Math.max(0, t - land) % 1.15) / 1.15;
        ctx.save();
        ctx.globalAlpha *= 0.7 * (1 - rp);
        ctx.strokeStyle = "#FF5A36";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(Dp[0], Dp[1], 7 + 15 * oC(rp), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const dr = 7 * oB(P(t, f0, 0.25), 2);
      if (dr > 0.2) {
        ctx.beginPath();
        ctx.arc(Dp[0], Dp[1], dr, 0, Math.PI * 2);
        ctx.fillStyle = "#FF5A36";
        ctx.fill();
        ctx.strokeStyle = "#F7F9FB";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    // Impact flash ring at G
    const qf = P(t, land, 0.16);
    if (t >= land && qf < 1) {
      ctx.save();
      ctx.globalAlpha *= 1 - qf;
      ctx.strokeStyle = "#FF5A36";
      ctx.lineWidth = 16 * (1 - qf);
      ctx.beginPath();
      ctx.arc(G[0], G[1], 200 + 230 * oC(qf), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // "/118" secondary number
    const ofU = oX(P(t, EV.slash, 0.4));
    const ofA = clamp(P(t, EV.slash, 0.1));
    if (ofA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= ofA;
      ctx.font = `800 132px ${FONT_EN}`;
      ctx.fillStyle = "#8C9AA8";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.letterSpacing = "-3px";
      ctx.fillText("/118", EX + eW + 30 + (1 - ofU) * -50, EB);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }

    // Hero '70' die-cut sticker
    if (t >= pk) {
      const s0 = (236 * W.ls * C.z) / 400;
      const l0 = Math.log(s0 * 1.35);
      const l1 = Math.log(1.1);
      let x: number;
      let y: number;
      let sc: number;
      let r: number;
      let sh: number;
      let fillCol = "#FF5A36";

      if (t < f0) {
        const p = oC(P(t, pk, f0 - pk));
        x = S[0];
        y = S[1] - 8 * p;
        sc = s0 * (1 + 0.35 * p);
        r = (C.r || 0) + 2 * p;
        sh = p;
        fillCol = mixc(INK, OR, p);
      } else if (t < land) {
        const qPt = pointAtLength(trailLUT, Lt * ep);
        x = qPt[0];
        y = qPt[1];
        sc = Math.exp(lerp(l0, l1, ep));
        r = lerp((C.r || 0) + 2, -2, ep) + 8 * Math.sin(Math.PI * ep);
        sh = 1;
      } else {
        const dt = t - land;
        const fl = oC(P(dt, 0.35, 0.8));
        x = G[0];
        y = G[1] - 4 * Math.sin(dt * 2.4) * fl;
        sc = 1 + 0.1 * wob(dt, 4.2, 7.7) + 0.006 * Math.sin(dt * 2.4) * fl;
        r = -2 + 1.4 * wob(dt, 3, 7) + 0.35 * Math.sin(dt * 1.8) * fl;
        sh = 0.12 + 0.08 * fl * (0.5 + 0.5 * Math.sin(dt * 2.4));
      }

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((r * Math.PI) / 180);
      ctx.scale(sc, sc);
      ctx.font = `900 400px ${FONT_EN}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";

      const x7 = -eW / 2;
      const x0 = x7 + w7 - 20;

      // Thick white die-cut sticker outline (16-tap crisp offset ring) + drop shadow
      ctx.save();
      ctx.shadowColor = `rgba(4,8,12,${(0.5 - 0.15 * sh).toFixed(3)})`;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 8 + 34 * sh;
      ctx.shadowBlur = 12 + 40 * sh;
      ctx.fillStyle = "#F7F9FB";
      ctx.fillText("7", x7, 146);
      ctx.fillText("0", x0, 146);
      ctx.restore();

      const outR = 15;
      ctx.fillStyle = "#F7F9FB";
      for (let oi = 0; oi < 16; oi++) {
        const ang = (oi * Math.PI * 2) / 16;
        const ox = Math.cos(ang) * outR;
        const oy = Math.sin(ang) * outR;
        ctx.fillText("7", x7 + ox, 146 + oy);
        ctx.fillText("0", x0 + ox, 146 + oy);
      }

      // Solid fill on top
      ctx.fillStyle = fillCol;
      ctx.fillText("7", x7, 146);
      ctx.fillText("0", x0, 146);
      ctx.restore();
    }

    // End card kicker
    const kA = oC(P(t, land - 0.1, 0.4));
    if (kA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= kA;
      drawKicker(
        ctx,
        EX,
        236 + (1 - kA) * 16,
        18,
        "一部智能手机的元素清单",
        28,
        "#E9EEF2",
        "EXPLAINER · NO.001",
        20,
        "#8C9AA8",
        16,
        0.2
      );
      ctx.restore();
    }

    // End card headline: 一部手机，装下[大半张]元素周期表
    const hU = oX(P(t, EV.headline, 0.45));
    const hA = clamp(P(t, EV.headline, 0.15));
    if (hA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= hA;
      const hy = EB + 78 + (1 - hU) * 30;
      ctx.font = `900 62px ${FONT_ZH}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const sPre = "一部手机，装下";
      const sHi = "大半张";
      const sPost = "元素周期表";
      const wPre = ctx.measureText(sPre).width;
      const wHi = ctx.measureText(sHi).width;

      // Animated orange highlight bar under 大半张
      const mkE = ioC(P(t, EV.marker_end[0], EV.marker_end[1] - EV.marker_end[0]));
      if (mkE > 0.005) {
        ctx.fillStyle = "#FF5A36";
        ctx.fillRect(EX + wPre - 2, hy + 46, (wHi + 2) * mkE, 24);
      }

      ctx.fillStyle = "#F7F9FB";
      ctx.fillText(sPre + sHi + sPost, EX, hy);
      ctx.restore();
    }

    // End card caption
    const cA = oC(P(t, EV.caption, 0.45));
    if (cA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= cA;
      ctx.font = `500 28px ${FONT_ZH}`;
      ctx.fillStyle = "#9AA8B5";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("已知 118 种元素中，一部智能手机用到约 70 种，其中稀土就有 16 种。", EX, EB + 176 + (1 - cA) * 16);
      ctx.restore();
    }

    // End card footnote
    const srcA = 0.9 * oC(P(t, EV.caption + 0.2, 0.5));
    if (srcA > 0.005) {
      ctx.save();
      ctx.globalAlpha *= srcA;
      ctx.font = `500 20px ${FONT_ZH}`;
      ctx.fillStyle = "#5F6E7C";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("* 元素归类为示意统计；产地为主要来源示意", EX, 962);
      ctx.restore();
    }

    ctx.restore(); // end end-card scale/jolt
  }

  // =========================================================================
  // 5. BOTTOM HUD RAIL (Screen space)
  // =========================================================================
  {
    const dark = oC(P(t, 7.1, 0.5));
    const hudCol = mixc(INK, "E9EEF2", dark);
    const fade = (1 - oC(P(t, 7.0, 0.3))) * oC(P(t, 0.35, 0.4));
    if (fade > 0.005) {
      ctx.save();
      ctx.globalAlpha *= fade;

      // Left logo: 格物 GEWU LAB
      ctx.fillStyle = "#FF5A36";
      ctx.fillRect(96, 1010, 15, 15);
      ctx.fillStyle = hudCol;
      ctx.font = `900 24px ${FONT_ZH}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.letterSpacing = "1.4px";
      ctx.fillText("格物", 123, 1004);
      const gwW = ctx.measureText("格物").width;
      ctx.save();
      ctx.globalAlpha *= 0.6;
      ctx.font = `700 16px ${FONT_EN}`;
      ctx.letterSpacing = "3.8px";
      ctx.fillText("GEWU LAB", 123 + gwW + 12, 1010);
      ctx.letterSpacing = "0px";
      ctx.restore();

      // Right 4 chapter progress segments
      const CHP: [string, string][] = [
        ["01", "拆解"],
        ["02", "周期表"],
        ["03", "分类"],
        ["04", "产地"],
      ];
      const CHT = cues.chapters;
      const RX = 1184;
      const RW = 640;
      const SGW = (RW - 3 * 10) / 4;
      for (let i = 0; i < CHP.length; i++) {
        const sx = RX + i * (SGW + 10);
        const on = t >= CHT[i] && t < CHT[i + 1];
        const prog = clamp((t - CHT[i]) / (CHT[i + 1] - CHT[i]));

        ctx.save();
        ctx.globalAlpha *= on ? 1 : 0.4;
        ctx.fillStyle = hudCol;
        ctx.font = `700 15px ${FONT_EN}`;
        ctx.fillText(CHP[i][0], sx, 1006);
        const nW = ctx.measureText(CHP[i][0]).width;
        ctx.font = `700 19px ${FONT_ZH}`;
        ctx.fillText(CHP[i][1], sx + nW + 8, 1003);
        ctx.restore();

        // Progress track
        ctx.fillStyle = "rgba(37,49,61,0.15)";
        ctx.beginPath();
        ctx.roundRect(sx, 1034, SGW, 4, 2);
        ctx.fill();
        if (prog > 0.005) {
          ctx.fillStyle = "#FF5A36";
          ctx.beginPath();
          ctx.roundRect(sx, 1034, SGW * prog, 4, 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }
}

export function PaperClipBoard({ imgs }: { imgs: PaperClipAssets }) {
  const f = useFrame();
  return <Canvas fill mode="2d" draw={(ctx) => renderPaperClipFrame(ctx, f.seconds, imgs)} />;
}
