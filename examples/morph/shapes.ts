// Icon geometry, Outfit wordmark outlines (from glyphs.json), morph table, flight path, and pure hero state(t).
import cues from "./cues.json";
import GL from "./glyphs.json";
import {
  Pt,
  C,
  H,
  FR,
  deg,
  clamp,
  lerp,
  smooth,
  qT,
  bez,
  EM,
  EO,
  EIO,
  mixC,
  NB,
  NH,
  NM,
  NS,
  area,
  orient,
  centroid,
  resamplePoly,
  sampleD,
  circ,
  bestShift,
  shiftP,
  alignTo,
  lerpP,
  rep,
  S,
  rpoly,
  qbez,
  trim,
} from "./math";

export interface StrokeSlot {
  pts: Pt[];
  w: number;
  steam?: number;
  saucer?: boolean;
}

export interface HoleSlot {
  pts: Pt[];
  on: boolean;
}

export interface ShadeSlot {
  pts: Pt[];
  on: boolean;
}

export interface IconDef {
  body: Pt[];
  down?: Pt[];
  holes: HoleSlot[];
  strokes: StrokeSlot[];
  shade: ShadeSlot;
  shadeC?: string;
  fill: string;
  pos: Pt;
  scale: number;
  rot0?: number;
  piv: Pt;
}

export interface AffineM {
  A: [number, number, number, number];
  b: Pt;
}

export interface HeroState {
  body: Pt[];
  holes: HoleSlot[];
  strokes: StrokeSlot[];
  shade: ShadeSlot;
  fill: string;
  strokeC: string;
  shadeC?: string;
  clipY?: number | null;
  sweep?: { to: string; p: number; dir?: number | null } | null;
  M: AffineM;
}

const strokeD = (d: string, w: number): StrokeSlot => ({ pts: sampleD(d, NM, false), w });
const ray = (a: number, r1: number, r2: number, w: number, cx = 0, cy = 0): StrokeSlot => {
  const c = Math.cos(a * deg);
  const s = Math.sin(a * deg);
  return strokeD(`M${cx + r1 * c},${cy + r1 * s}L${cx + r2 * c},${cy + r2 * s}`, w);
};
const dotS = (p: Pt): StrokeSlot => ({ pts: rep(p, NM), w: 0 });
const hole = (pts: Pt[], on = true): HoleSlot => ({ pts, on });
const noHole = (p: Pt): HoleSlot => hole(rep(p, NH), false);
const noShade = (p: Pt): ShadeSlot => ({ pts: rep(p, NS), on: false });

export const I: Record<string, IconDef> = {};

// CUP — one-radius mug (14 px corners) + ring handle; hole r 22 px
{
  const HR = 22 / 0.95;
  const HC: Pt = [138, 30];
  const HO = HR + 30;
  const yj = Math.sqrt(HO * HO - (HC[0] - 105) ** 2);
  const q = 14 / 0.95;
  const body = S(
    `M ${-130 + q},-70 L ${105 - q},-70 Q 105,-70 105,${-70 + q} L 105,${HC[1] - yj} A ${HO},${HO} 0 1 1 105,${HC[1] + yj} L 105,${135 - q} Q 105,135 ${105 - q},135 L ${-130 + q},135 Q -130,135 -130,${135 - q} L -130,${-70 + q} Q -130,-70 ${-130 + q},-70 Z`
  );
  const st = Array.from({ length: 8 }, () => dotS([-12, 30]));
  st[7] = strokeD("M -75,-98 C -97,-128 -53,-150 -75,-182", 19);
  st[7].steam = 0;
  st[0] = strokeD("M -12,-98 C -34,-133 10,-160 -12,-202", 19);
  st[0].steam = 1;
  st[1] = strokeD("M 51,-98 C 29,-128 73,-150 51,-182", 19);
  st[1].steam = 2;
  st[4] = strokeD("M -178,170 L 150,170", 19);
  st[4].saucer = true;
  I.cup = {
    body,
    holes: [hole(circ(HC[0], HC[1], HR, NH))],
    strokes: st,
    shade: {
      pts: orient(sampleD(rpoly([[105, -70], [105, 135], [-8, 135]], [3, 3, 3]), NS)),
      on: true,
    },
    shadeC: mixC(C.ink, C.cream, 0.1),
    fill: C.ink,
    pos: [942, 548],
    scale: 0.95,
    piv: [0, 170],
  };
}

// SUN
{
  const st = Array.from({ length: 8 }, (_, k) => ray(-90 + 45 * k, 165, 214, 18));
  I.sun = {
    body: circ(0, 0, 125, NB),
    holes: [noHole([0, 0])],
    strokes: st,
    shade: noShade([0, 0]),
    fill: C.verm,
    pos: [960, 468],
    scale: 1,
    piv: [0, 0],
  };
}

// SUNSET
{
  const st: StrokeSlot[] = [];
  const up: Record<number, number> = { 6: -168, 7: -129, 0: -90, 1: -51, 2: -12 };
  for (const k in up) st[Number(k)] = ray(up[Number(k)], 192, 234, 18, 0, 40);
  st[3] = strokeD("M -150,100 L 150,100", 18);
  st[4] = strokeD("M -100,140 L 100,140", 18);
  st[5] = strokeD("M -52,180 L 52,180", 18);
  I.sunset = {
    body: circ(0, 40, 150, NB),
    holes: [noHole([0, 40])],
    strokes: st,
    shade: noShade([0, 40]),
    fill: C.mari,
    pos: [960, 520],
    scale: 1,
    piv: [0, 40],
  };
}

// GULL
{
  const arcP = (a: Pt, b: Pt, R: number, n: number): Pt[] => {
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    const h = Math.sqrt(Math.max(0, R * R - (L * L) / 4));
    let nx = -dy / L;
    let ny = dx / L;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const c: Pt = [mx + nx * h, my + ny * h];
    const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let da = Math.atan2(b[1] - c[1], b[0] - c[0]) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    return Array.from({ length: n }, (_, i) => [
      c[0] + R * Math.cos(a0 + (da * i) / (n - 1)),
      c[1] + R * Math.sin(a0 + (da * i) / (n - 1)),
    ] as Pt);
  };
  const gp = (ty: number): Pt[] => {
    const TL: Pt = [-205, ty];
    const TR: Pt = [205, ty];
    return [
      ...arcP(TL, [-13, 12], 125, 48),
      [0, 18] as Pt,
      ...arcP([13, 12], TR, 125, 48),
      ...arcP(TR, [21, 40], 250, 48).slice(1),
      ...Array.from({ length: 13 }, (_, i) => [
        21 * Math.cos((Math.PI * (i + 1)) / 14),
        40 + 21 * Math.sin((Math.PI * (i + 1)) / 14),
      ] as Pt),
      ...arcP([-21, 40], TL, 250, 48).slice(0, -1),
    ];
  };
  const up = orient(resamplePoly(gp(-62), NB));
  const dn = alignTo(up, orient(resamplePoly(gp(40), NB)));
  I.gull = {
    body: up,
    down: dn,
    holes: [noHole([0, 20])],
    strokes: Array.from({ length: 8 }, () => dotS([0, 22])),
    shade: noShade([0, 20]),
    fill: C.cream,
    pos: [960, 424],
    scale: 1.02,
    piv: [0, 0],
  };
}

// PAPER PLANE
{
  const N: Pt = [205, -125];
  const L: Pt = [-205, 5];
  const F: Pt = [-40, 45];
  const K: Pt = [-5, 160];
  const Q: Pt = [F[0] + 0.32 * (N[0] - F[0]), F[1] + 0.32 * (N[1] - F[1])];
  const body = S(rpoly([N, L, F, K], [19, 19, 19, 19]));
  const shade = orient(sampleD(rpoly([F, K, Q], [8, 19, 8]), NS));
  I.plane = {
    body,
    holes: [noHole([0, 0])],
    strokes: Array.from({ length: 8 }, () => dotS([0, 10])),
    shade: { pts: shade, on: true },
    fill: C.cream,
    shadeC: mixC(C.cream, C.ultra, 0.3),
    pos: [690, 642],
    scale: 0.74,
    rot0: 35 * deg,
    piv: [0, 0],
  };
}

// PIN
{
  const R = 140;
  const cy = -3;
  const v = cy + R * Math.SQRT2;
  const t = R / Math.SQRT2;
  const q = 14 / 0.85 / Math.SQRT2;
  const body = S(
    `M ${-q},${v - q} L ${-t},${cy + t} A ${R},${R} 0 1 1 ${t},${cy + t} L ${q},${v - q} Q 0,${v} ${-q},${v - q} Z`
  );
  const shade = orient(sampleD(rpoly([[0, v + 4], [t + 2, cy + t], [0, cy]], [2, 2, 2]), NS));
  I.pin = {
    body,
    holes: [hole(circ(0, cy, 22 / 0.85, NH))],
    strokes: Array.from({ length: 8 }, () => dotS([0, cy])),
    shade: { pts: shade, on: true },
    shadeC: "#D93A1C",
    fill: C.verm,
    pos: [960, 480],
    scale: 0.85,
    piv: [0, 190],
  };
}

// HEART
{
  const a = 234;
  const h = a / Math.SQRT2;
  const rc = a / 2;
  const yc = 6;
  const q = 14 / 0.86 / Math.SQRT2;
  const body = S(
    `M ${-q},${yc + h - q} L ${-h},${yc} A ${rc},${rc} 0 0 1 0,${yc - h} A ${rc},${rc} 0 0 1 ${h},${yc} L ${q},${yc + h - q} Q 0,${yc + h} ${-q},${yc + h - q} Z`
  );
  I.heart = {
    body,
    holes: [noHole([0, 0])],
    strokes: Array.from({ length: 8 }, () => dotS([0, 0])),
    shade: {
      pts: orient(sampleD(rpoly([[0, yc + h + 4], [h + 2, yc], [0, yc]], [2, 2, 2]), NS)),
      on: true,
    },
    shadeC: mixC(C.cream, C.verm, 0.15),
    fill: C.cream,
    pos: [960, 522],
    scale: 0.86,
    piv: [0, 0],
  };
}

// WORDMARK ("morphe." from real Outfit SemiBold outlines in glyphs.json)
export interface WordmarkLetter {
  ch: string;
  outer: Pt[];
  holes: Pt[][];
  cen: Pt;
  r: number;
  right: number;
}

export const WM = (() => {
  const FS = 250;
  const s = FS / GL.upm;
  const track = -5;
  const yB = 566;
  const word = "morphe";
  const glyphsMap = GL.glyphs as Record<string, { adv: number; contours: number[][][]; areas: number[] }>;
  const advs = [...word].map((ch) => glyphsMap[ch].adv * s);
  const dotR = 22;
  const dotGap = 9;
  const total = advs.reduce((a, b) => a + b, 0) + track * (word.length - 1) + dotGap + 2 * dotR;
  let x = 960 - total / 2;
  const letters: WordmarkLetter[] = [];
  [...word].forEach((ch, k) => {
    const g = glyphsMap[ch];
    const cs = g.contours.map((c) => c.map(([gx, gy]) => [x + gx * s, yB - gy * s] as Pt));
    let oi = 0;
    g.areas.forEach((a, i) => {
      if (Math.abs(a) > Math.abs(g.areas[oi])) oi = i;
    });
    const outer = orient(resamplePoly(cs[oi], k === 0 ? NB : 200));
    const holes = cs.filter((_, i) => i !== oi).map((c) => orient(resamplePoly(c, NH)));
    const cen = centroid(outer);
    const ar = Math.abs(area(outer));
    letters.push({ ch, outer, holes, cen, r: Math.sqrt(ar / Math.PI) * 0.82, right: x + advs[k] });
    x += advs[k] + track;
  });
  const e = letters[letters.length - 1];
  const dot = { cen: [e.right + dotGap + dotR - track, yB - dotR] as Pt, r: dotR };
  return { letters, dot, yB, FS };
})();

{
  const m = WM.letters[0];
  I.m = {
    body: m.outer.map((p) => [p[0] - m.cen[0], p[1] - m.cen[1]] as Pt),
    holes: [noHole([0, 0])],
    strokes: Array.from({ length: 8 }, () => dotS([0, 0])),
    shade: noShade([0, 0]),
    fill: C.cream,
    pos: m.cen,
    scale: 1,
    piv: [0, WM.yB - m.cen[1]],
  };
}

// ---- Icon life (pure in t) ----
export function state(name: string, t: number): IconDef {
  const ic = I[name];
  if (name === "cup") {
    const strokes = ic.strokes.map((s) => {
      if (s.steam !== undefined) {
        const j = s.steam;
        const ph = j * 1.9;
        const ta = 0.4 + [0.02, 0, 0.04][j];
        const tb = ta + 0.2;
        const base = s.pts[0];
        if (t < tb) {
          if (t < ta) return { pts: rep(base, NM), w: 0 };
          const e = EIO((t - ta) / (tb - ta));
          const S0: Pt = ([[-150, 118], [128, 110], [160, 124]] as Pt[])[j];
          const Cc: Pt = ([[-205, -330], [70, -420], [175, -300]] as Pt[])[j];
          const hd = lerp(0.05, 1, e);
          return {
            pts: Array.from({ length: NM }, (_, i) =>
              qbez(S0, Cc, base, Math.max(0, hd - 0.05 * (1 - i / (NM - 1))))
            ),
            w: lerp(26, 17, e),
          };
        }
        const f = smooth(tb, tb + 0.42, t);
        const pts = trim(s.pts, Math.max(0.001, f)).map((p, i) => {
          const u = (i / (NM - 1)) * f;
          return [
            p[0] + 10 * u * Math.sin(u * 5 - t * 16 + ph),
            p[1] - 7 * u * Math.sin(t * 6.8 + ph),
          ] as Pt;
        });
        return { pts, w: lerp(17, s.w, clamp(f * 3)) };
      }
      if (s.saucer) {
        const f = EO(clamp((t - 0.37) / 0.3));
        return { pts: s.pts.map((p) => [lerp(-12, p[0], f), p[1]] as Pt), w: s.w * clamp(f * 3) };
      }
      return s;
    });
    const hf = smooth(0.5, 0.66, t);
    const hc: Pt = [138, 30];
    return { ...ic, strokes, holes: [hole(lerpP(rep(hc, NH), ic.holes[0].pts, hf))] };
  }
  if (name === "sun") {
    const nb = clamp((t - 1.98) / 0.4, 0, 2.2);
    const a = 12 * (Math.floor(nb) + EO(clamp((nb % 1) / 0.45))) * deg;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const push = 1 + 0.075 * Math.sin(Math.PI * clamp((t - 1.97) / 0.34));
    return {
      ...ic,
      strokes: ic.strokes.map((st) => ({
        w: st.w,
        pts: st.pts.map((p) => [(p[0] * c - p[1] * s) * push, (p[0] * s + p[1] * c) * push] as Pt),
      })),
    };
  }
  if (name === "sunset") {
    return {
      ...ic,
      strokes: ic.strokes.map((st, k) =>
        k >= 3 && k <= 5
          ? {
              w: st.w,
              pts: st.pts.map((p) => [
                p[0] * (1 + 0.05 * Math.sin(t * 6.3 + k * 2.1)) +
                  (k % 2 ? 9 : -9) * Math.cos((Math.PI * (t - 3.2)) / 0.4),
                p[1],
              ] as Pt),
            }
          : st
      ),
    };
  }
  if (name === "gull") {
    const f = 0.5 - 0.5 * Math.cos((2 * Math.PI * (t - 4.2)) / 0.2);
    return { ...ic, body: lerpP(ic.body, ic.down!, f) };
  }
  return ic;
}

// ---- Morph table ----
interface MorphParams {
  via?: [number, number, number];
  rot?: number;
  ctrl?: Pt;
  sq?: number;
  sw?: [number, number];
  Ca?: Pt[];
  Cb?: Pt[];
  sAB?: number;
}

interface MorphEntry {
  a: string;
  b: string;
  t0: number;
  t1: number;
  key?: string;
  P?: MorphParams;
  Ca?: Pt[];
}

const MP: Record<string, MorphParams> = {
  "cup>sun": { via: [0, 18, 116], rot: 24, ctrl: [70, -10], sq: 0.13 },
  "sun>sunset": { rot: 0, ctrl: [0, 0], sq: 0.05 },
  "sunset>gull": { via: [0, 30, 118], rot: -18, ctrl: [-60, 10], sq: 0.12 },
  "gull>plane": { via: [0, 10, 98], rot: -26, ctrl: [110, -70], sq: 0.14 },
  "plane>pin": { via: [0, 5, 100] },
  "pin>heart": { via: [0, -12, 120], rot: 18, ctrl: [0, -190], sq: 0.13, sw: [0.49, 0.51] },
  "heart>m": { via: [0, -6, 112], rot: -20, ctrl: [40, -70], sq: 0.12 },
};

export const MORPHS: MorphEntry[] = cues.morphs.map((m) => ({ ...m }));
for (const m of MORPHS) {
  const key = m.a + ">" + m.b;
  const P = MP[key];
  if (!P) continue;
  m.key = key;
  m.P = P;
  const A = I[m.a].body;
  const B = I[m.b].body;
  if (P.via) {
    const c = circ(P.via[0], P.via[1], P.via[2], NB);
    P.Ca = alignTo(A, c);
    P.Cb = alignTo(B, c);
  } else {
    P.sAB = bestShift(A, B);
  }
}
export const dropMorph = MORPHS[0];
dropMorph.Ca = alignTo(I.cup.body, circ(-12, 30, 105, NB));

// ---- Flight path ----
export const LP = cues.loop;
export const FL = cues.flight;

export const FP = (() => {
  const { cx, cy, r, ground: g } = LP;
  const x0 = I.plane.pos[0];
  const d = `M ${x0},${g} L ${cx},${g} A ${r},${r} 0 0 0 ${cx + r},${cy} A ${r},${r} 0 0 0 ${cx},${cy - r} A ${r},${r} 0 0 0 ${cx - r},${cy} L ${I.pin.pos[0]},${I.pin.pos[1]}`;
  const n = 1200;
  const pts = sampleD(d, n, false);
  const len = cx - x0 + 1.5 * Math.PI * r + (I.pin.pos[1] - cy);
  return { pts, n, len, uTop: (cx - x0 + Math.PI * r) / len };
})();

export function pathAt(u: number): { p: Pt; ang: number } {
  const x = clamp(u) * (FP.n - 1);
  const k = Math.min(FP.n - 2, Math.floor(x));
  const r = x - k;
  const a = FP.pts[k];
  const b = FP.pts[k + 1];
  const k0 = Math.max(0, k - 2);
  const k1 = Math.min(FP.n - 1, k + 3);
  const ang = Math.atan2(FP.pts[k1][1] - FP.pts[k0][1], FP.pts[k1][0] - FP.pts[k0][0]);
  return { p: [lerp(a[0], b[0], r), lerp(a[1], b[1], r)], ang };
}

const ECL = bez(0.32, 0, 0.1, 1);
export function flightU(t: number): number {
  if (t <= FL.launch) return 0;
  const u0 = FP.uTop - 6 / FP.len;
  if (t < FL.apex + 0.03) return u0 * ECL((t - FL.launch) / (FL.apex + 0.03 - FL.launch));
  if (t < FL.dive) return u0 + (8 / FP.len) * smooth(FL.apex + 0.03, FL.dive + 0.05, t);
  const ud = u0 + (8 / FP.len) * smooth(FL.apex + 0.03, FL.dive + 0.05, FL.dive);
  return Math.min(1, ud + (1 - ud) * Math.pow(clamp((t - FL.dive) / (FL.t1 - FL.dive)), 1.65));
}

// ---- Impacts / squash ----
const IMP = [
  { t: 0.4, A: 0.26, who: "cup", uni: false },
  { t: 2.0, A: 0.07, who: "sun", uni: true },
  { t: 3.2, A: 0.07, who: "sunset", uni: false },
  { t: 6.4, A: 0.24, who: "pin", uni: false },
  { t: 7.6, A: 0.14, who: "heart", uni: false },
  { t: 8.6, A: 0.1, who: "m", uni: false },
];
const ANT: Record<string, number> = { cup: 0.17, sunset: 0.1, gull: 0.12, heart: 0.12 };

export function impact(t: number, who: string): { q: number; uni: number } {
  let q = 0;
  let uni = 0;
  for (const im of IMP) {
    if (im.who !== who) continue;
    const tau = t - (im.t - 2 * FR);
    if (tau < 0 || tau > 1.2) continue;
    const v = im.A * Math.sin((2 * Math.PI * tau) / 0.28) * Math.exp(-tau * 7.5);
    if (im.uni) uni += v;
    else q += v;
  }
  for (const m of MORPHS) {
    const an = ANT[m.a];
    if (!an || m.a !== who) continue;
    const tau = t - (m.t0 - 0.3);
    if (tau > 0 && tau < 0.3) q += an * EIO(clamp(tau / 0.2));
    else if (tau >= 0.3 && tau < 0.42)
      q += an * (1 - EO((tau - 0.3) / 0.12)) - 0.35 * an * Math.sin((Math.PI * (tau - 0.3)) / 0.12);
  }
  if (who === "pin") {
    const tau = t - 6.86;
    if (tau > 0 && tau < 0.2) q += 0.12 * Math.sin((Math.PI * tau) / 0.2);
  }
  if (who === "heart") {
    for (const [tb, a] of [
      [cues.heartbeat[0], 0.09],
      [cues.heartbeat[1], 0.06],
    ] as [number, number][]) {
      const tau = t - tb + FR;
      if (tau > 0 && tau < 0.16) uni += a * Math.sin((Math.PI * tau) / 0.16);
    }
  }
  return { q, uni };
}

export function makeM(pos: Pt, rot: number, sc: number, phi: number, k: number, q: number, piv: Pt): AffineM {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const R: [number, number, number, number] = [c * sc, -s * sc, s * sc, c * sc];
  const D: [number, number, number, number] = [1 + q, 0, 0, 1 - q];
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const ik = 1 / k;
  const Q: [number, number, number, number] = [
    cp * cp * k + sp * sp * ik,
    cp * sp * (k - ik),
    cp * sp * (k - ik),
    sp * sp * k + cp * cp * ik,
  ];
  const mul = (
    a: [number, number, number, number],
    b: [number, number, number, number]
  ): [number, number, number, number] => [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
  ];
  const QR = mul(Q, R);
  const A = mul(QR, D);
  const dp: Pt = [piv[0] - D[0] * piv[0], piv[1] - D[3] * piv[1]];
  return { A, b: [pos[0] + QR[0] * dp[0] + QR[1] * dp[1], pos[1] + QR[2] * dp[0] + QR[3] * dp[1]] };
}

export function seaSurface(t: number): number {
  if (t < cues.wipes.sea) return H + 10;
  return lerp(H + 10, 560, EO(clamp((t - cues.wipes.sea) / 0.5)));
}

export function heroClip(t: number): number | null {
  if (t <= 2.3 || t >= 4.45) return null;
  return seaSurface(t) + 300 * EIO(clamp((t - 3.84) / 0.13));
}

function blendParts(A: IconDef, B: IconDef, u: number, P?: MorphParams) {
  const via = P && P.Ca;
  const gA = EM(clamp(u / 0.5));
  const gB = EM(clamp((u - 0.5) / 0.5));
  const g = EM(u);
  const body = via ? (u < 0.5 ? lerpP(A.body, P!.Ca!, gA) : lerpP(P!.Cb!, B.body, gB)) : lerpP(A.body, shiftP(B.body, P?.sAB || 0), g);
  const hA = A.holes[0];
  const hB = B.holes[0];
  const holes =
    hA.on && hB.on && !via
      ? [hole(lerpP(hA.pts, hB.pts, g))]
      : [
          u < 0.5
            ? hole(lerpP(hA.pts, rep(centroid(hA.pts), NH), clamp(gA / 0.6)))
            : hole(lerpP(rep(centroid(hB.pts), NH), hB.pts, clamp((gB - 0.4) / 0.6))),
        ];
  const strokes = A.strokes.map((sa, k) => {
    const sb = B.strokes[k];
    const o = [7, 0, 1, 2, 6, 3, 5, 4].indexOf(k) * 0.03;
    const gk = EIO(clamp((u - 0.06 - o) / 0.7));
    const dies = sb.w === 0 && sa.w > 0;
    const wk = dies ? 1 - smooth(0.2, 0.48, u) : 1;
    let pts = dies
      ? (() => {
          const md = sa.pts[NM >> 1];
          const f = 1 - 0.7 * smooth(0.05, 0.48, u);
          return sa.pts.map((p) => [lerp(md[0], p[0], f), lerp(md[1], p[1], f)] as Pt);
        })()
      : lerpP(sa.pts, sb.pts, gk);
    if (via && P?.via && !dies) {
      const s = Math.sin(Math.PI * clamp(u));
      const cx = P.via[0];
      const cy = P.via[1];
      const Rm = (P.via[2] + lerp(sa.w, sb.w, gk) / 2 + 18) * Math.min(1, 1.6 * s);
      const mid = pts[NM >> 1];
      const sh = 1 - 0.55 * s;
      pts = pts.map((p) => {
        const q: Pt = [lerp(mid[0], p[0], sh), lerp(mid[1], p[1], sh)];
        const dx = q[0] - cx;
        const dy = q[1] - cy;
        const d = Math.hypot(dx, dy) || 1;
        return d < Rm ? ([cx + (dx / d) * Rm, cy + (dy / d) * Rm] as Pt) : q;
      });
    }
    return { pts, w: lerp(sa.w, sb.w, gk) * wk };
  });
  const sA = A.shade;
  const sB = B.shade;
  const shade =
    u < 0.5
      ? { pts: lerpP(sA.pts, rep(centroid(sA.pts), NS), clamp(gA / 0.5)), on: sA.on }
      : { pts: lerpP(rep(centroid(sB.pts), NS), sB.pts, clamp((gB - 0.5) / 0.5)), on: sB.on };
  return { body, holes, strokes, shade };
}

export function heroAt(t: number): HeroState {
  const L = cues.land as Record<string, number>;
  // ---- intro: falling drop -> mug
  if (t < dropMorph.t1) {
    const ic = I.cup;
    const st = state("cup", t);
    const tl = L.cup;
    const body = t < 0.36 ? dropMorph.Ca! : lerpP(dropMorph.Ca!, st.body, EM((t - 0.36) / 0.26));
    const tt = Math.min(t, tl);
    const y = ic.pos[1] - 700 * tl - 1600 * tl * tl + 700 * tt + 1600 * tt * tt;
    const k = 1 + 0.35 * (1 - smooth(tl - 2 * FR, tl + FR, t));
    const im = impact(t, "cup");
    return {
      ...st,
      body,
      fill: C.ink,
      strokeC: C.ink,
      shadeC: ic.shadeC,
      shade: {
        pts: lerpP(rep(centroid(st.shade.pts), NS), st.shade.pts, EM(clamp((t - 0.36) / 0.26))),
        on: t > 0.4,
      },
      M: makeM([ic.pos[0], y], 0, ic.scale, Math.PI / 2, k, im.q, [0, 135]),
    };
  }
  // ---- flight 5.4 -> 6.4
  if (t >= FL.t0 && t < FL.t1) {
    const u = flightU(t);
    const pa = pathAt(u);
    const u2 = flightU(t + 0.004);
    const pb = pathAt(u2);
    const speed = Math.hypot(pb.p[0] - pa.p[0], pb.p[1] - pa.p[1]) / 0.004;
    const m = MORPHS.find((x) => x.key === "plane>pin")!;
    const mu = clamp((t - m.t0) / (m.t1 - m.t0));
    const g = EM(mu);
    const A = state("plane", t);
    const B = state("pin", t);
    const parts = t < m.t0 ? A : blendParts(A, B, mu, m.P);
    const rot = mu < 0.5 ? pa.ang + 35 * deg : pa.ang - 90 * deg;
    const ant = t < FL.launch ? EIO(clamp((t - FL.t0 - 0.02) / 0.2)) : 1 - EO(clamp((t - FL.launch) / 0.1));
    const hang = Math.sin(Math.PI * clamp((t - FL.apex + 0.01) / 0.15));
    const k = 1 - 0.16 * ant + 0.13 * clamp(speed / 2600) - 0.1 * hang + 0.08 * Math.sin(Math.PI * g);
    const pos: Pt = [pa.p[0] - 34 * ant * (t < FL.launch ? 1 : 0.6), pa.p[1]];
    const im = impact(t, "pin");
    return {
      ...parts,
      fill: C.cream,
      sweep: { to: C.verm, p: clamp(clamp((qT(t) - m.t0) / (m.t1 - m.t0)) / 0.45), dir: pa.ang },
      strokeC: C.cream,
      shadeC: mu < 0.5 ? I.plane.shadeC : I.pin.shadeC,
      M: makeM(pos, rot, lerp(I.plane.scale, I.pin.scale, g), pa.ang, k, mu > 0.5 ? im.q : 0, [0, 190]),
    };
  }
  // ---- morphs
  const m = MORPHS.find((x) => x.P && x.key !== "plane>pin" && t >= x.t0 && t < x.t1);
  if (m && m.P) {
    const u = clamp((t - m.t0) / (m.t1 - m.t0));
    const g = EM(u);
    const A = state(m.a, t);
    const B = state(m.b, t);
    const IA = I[m.a];
    const IB = I[m.b];
    const P = m.P;
    const parts = blendParts(A, B, u, P);
    const pc = P.ctrl || [0, 0];
    const ctrl: Pt = [(IA.pos[0] + IB.pos[0]) / 2 + pc[0], (IA.pos[1] + IB.pos[1]) / 2 + pc[1]];
    const pos = qbez(IA.pos, ctrl, IB.pos, g);
    const p2 = qbez(IA.pos, ctrl, IB.pos, Math.min(1, g + 0.02));
    const p1 = qbez(IA.pos, ctrl, IB.pos, Math.max(0, g - 0.02));
    const phi = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) > 0.5 ? Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) : Math.PI / 2;
    const k = 1 + (P.sq || 0) * Math.sin(Math.PI * g);
    const imB = impact(t, m.b);
    const imA = impact(t, m.a);
    const im = u > 0.5 ? imB : imA;
    const piv = u > 0.5 ? IB.piv : IA.piv;
    const swp =
      IA.fill !== IB.fill
        ? clamp((clamp((qT(t) - m.t0) / (m.t1 - m.t0)) - (P.sw ? P.sw[0] : 0.08)) / (P.sw ? P.sw[1] - P.sw[0] : 0.37))
        : 0;
    return {
      ...parts,
      fill: IA.fill,
      sweep: IA.fill !== IB.fill ? { to: IB.fill, p: swp, dir: phi } : null,
      strokeC: mixC(IA.fill, IB.fill, smooth(0.47, 0.53, u)),
      shadeC: u < 0.5 ? IA.shadeC || IB.shadeC : IB.shadeC || IA.shadeC,
      clipY: heroClip(t),
      M: makeM(
        pos,
        lerp(IA.rot0 || 0, IB.rot0 || 0, g) + (P.rot || 0) * deg * Math.sin(Math.PI * g),
        lerp(IA.scale, IB.scale, g) * (1 + im.uni),
        phi,
        k,
        im.q,
        piv
      ),
    };
  }
  // ---- holds
  const order = ["cup", "sun", "sunset", "gull", "plane", "pin", "heart", "m"];
  let cur = "cup";
  for (const n of order) if (t >= L[n]) cur = n;
  const ic = I[cur];
  const st = state(cur, t);
  const im = impact(t, cur);
  let pos: Pt = ic.pos;
  if (cur === "gull") pos = [pos[0], pos[1] - 10 * Math.sin((2 * Math.PI * (t - 4.2)) / 0.4)];
  let rot = 0;
  if (cur === "pin") {
    const tau = t - L.pin;
    rot = 6 * deg * Math.sin((2 * Math.PI * tau) / 0.42) * Math.exp(-tau * 3.2) * smooth(0, 0.06, tau);
    const pv = ic.piv;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    pos = [
      pos[0] + ic.scale * (pv[0] - (c * pv[0] - s * pv[1])),
      pos[1] + ic.scale * (pv[1] - (s * pv[0] + c * pv[1])),
    ];
  }
  const bq = ((t % 0.4) + 0.4) % 0.4;
  const pulse = t < 8.0 ? 0.02 * Math.exp(-bq * 11) * (1 - Math.exp(-bq * 60)) * 1.25 : 0;
  return {
    ...st,
    fill: ic.fill,
    strokeC: ic.fill,
    shadeC: ic.shadeC,
    clipY: heroClip(t),
    M: makeM(pos, rot, ic.scale * (1 + im.uni + pulse), Math.PI / 2, 1, im.q, ic.piv),
  };
}
