import type { ImageHandle } from "@anonmotion/core";
import {
  clamp,
  lerp,
  easeOutCubic,
  easeInCubic,
  easeOutQuart,
  easeInOutCubic,
  easeInOutSine,
  easeInSine,
  easeOutExpo,
  easeOutBack,
  easeInQuad,
  easeOutQuad,
} from "../shared/math";
import cues from "./cues.json";

export { clamp, lerp };

export const W = 1080;
export const H = 1920;
export const FPS = 30;
export const FR = 1 / 30;
export const PI = Math.PI;
export const DEG = PI / 180;

export const FONT_CJK = "Microsoft YaHei";
export const FONT_LATIN = "Impact";

export interface HanaziImages {
  i1: ImageHandle;
  e6: ImageHandle;
  e11: ImageHandle;
  e16: ImageHandle;
  i2: ImageHandle;
  i3: ImageHandle;
  hL06: ImageHandle;
  hL12: ImageHandle;
  hB0: ImageHandle;
  hB1: ImageHandle;
  hB2: ImageHandle;
  hL135: ImageHandle;
}

export const E = {
  outCubic: easeOutCubic,
  inCubic: easeInCubic,
  outQuart: easeOutQuart,
  inOutCubic: easeInOutCubic,
  inOutSine: easeInOutSine,
  inSine: easeInSine,
  outExpo: easeOutExpo,
  outBack: (u: number) => easeOutBack(u),
  inQuad: easeInQuad,
  outQuad: easeOutQuad,
};

// Damped spring step: zeta 0.517 / omega 22 -> peak 1.15 at frame 5, ~1.01 at frame 8
export function springDamped(t: number, z = 0.517, w = 22): number {
  if (t <= 0) return 0;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}

export function h1(i: number): number {
  let x = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function vn(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(h1(i * 7919 + seed * 104729), h1((i + 1) * 7919 + seed * 104729), u) * 2 - 1;
}

export interface ShakeVec {
  x: number;
  y: number;
  r: number;
}

export function hand(t: number, seed: number, a = 1): ShakeVec {
  return {
    x: a * (7 * vn(t * 0.9, seed) + 2.5 * vn(t * 2.3, seed + 11)),
    y: a * (6 * vn(t * 0.8, seed + 23) + 2 * vn(t * 2.6, seed + 37)),
    r: a * 0.32 * vn(t * 0.7, seed + 51),
  };
}

export function kick(t: number, t0: number, A: number, k = 8, f = 12): ShakeVec {
  const u = t - t0;
  if (u < 0 || u > 1.5) return { x: 0, y: 0, r: 0 };
  const e = A * Math.exp(-k * u);
  return {
    x: e * Math.sin(2 * PI * f * u),
    y: e * 0.8 * Math.cos(2 * PI * f * 0.83 * u + 0.7),
    r: e * 0.03 * Math.sin(2 * PI * f * 0.6 * u),
  };
}

export function addK(...ks: ShakeVec[]): ShakeVec {
  return ks.reduce((a, k) => ({ x: a.x + k.x, y: a.y + k.y, r: a.r + k.r }), { x: 0, y: 0, r: 0 });
}

export function popOut(t: number, t1: number): number {
  if (t < t1) return 1;
  const k = (t - t1) / 0.17;
  return k >= 1 ? 0 : k < 0.3 ? 1 + 0.12 * E.outQuad(k / 0.3) : 1.12 * (1 - E.inCubic((k - 0.3) / 0.7));
}

export interface PlateDef {
  iw: number;
  ih: number;
  fx: number;
  fy: number;
}

export const PL = {
  i1: { iw: 1536, ih: 2048, fx: 0.775, fy: 0.44 },
  i2: { iw: 3300, ih: 2200, fx: 0.565, fy: 0.6 },
  i3: { iw: 2400, ih: 2400, fx: 0.585, fy: 0.4 },
  hero: { iw: 1800, ih: 1800, fx: 0.53, fy: 0.51 },
};

export function geom(
  P: PlateDef,
  Z: number,
  sx: number,
  sy: number,
  sh: ShakeVec,
  fx = P.fx,
  fy = P.fy,
  free = false
): { x: number; y: number; S: number } {
  const S = Math.max(W / P.iw, H / P.ih) * 1.05 * Z;
  const iw = P.iw * S;
  const ih = P.ih * S;
  const m = 14;
  let x = sx - fx * iw;
  let y = sy - fy * ih;
  if (!free) {
    x = clamp(x, W - iw + m, -m);
    y = clamp(y, H - ih + m, -m);
  }
  return { x: x + sh.x, y: y + sh.y, S };
}

export function drawPlacedImage(
  c: any,
  img: ImageHandle,
  P: PlateDef,
  Z: number,
  sx: number,
  sy: number,
  sh: ShakeVec,
  fx = P.fx,
  fy = P.fy,
  free = false
): void {
  const g = geom(P, Z, sx, sy, sh, fx, fy, free);
  c.drawImage(img, g.x, g.y, P.iw * g.S, P.ih * g.S);
}

// Shot-3 pre-drop plate transform: creep + 三连推 triple snap push onto the eyes + ramping shake
export function plate3(tt: number): { g: { x: number; y: number; S: number }; h: ShakeVec } {
  let h = hand(tt, 3, 1);
  let Z = lerp(1.0, 1.08, E.inSine(clamp((tt - cues.wipe) / 1.25)));
  let fe = 0;
  cues.push.forEach((p, k) => {
    if (tt >= p) {
      const u = tt - p;
      const e = E.outExpo(clamp(u / (2 * FR)));
      const last = k === cues.push.length - 1;
      const creep = last ? 1 + 0.16 * u : 1 + 0.03 * u;
      const os = 1 + 0.03 * Math.exp(-Math.pow((u - 1.6 * FR) / (0.9 * FR), 2));
      Z = lerp(k ? cues.pushZ[k - 1] : Z, cues.pushZ[k], e) * creep * os;
      fe = lerp(k / 3, (k + 1) / 3, e);
      h = addK(h, kick(tt, p, 9 + 4 * k, 14, 13));
    }
  });
  const p3 = cues.push[cues.push.length - 1];
  if (tt >= p3 + 2 * FR) {
    const a = lerp(2, 8, clamp((tt - p3 - 2 * FR) / (cues.drop - p3 - 2 * FR)));
    const q = Math.floor(tt * 30);
    h = addK(h, {
      x: (h1(q * 3 + 1) - 0.5) * 2 * a,
      y: (h1(q * 3 + 2) - 0.5) * 2 * a,
      r: (((h1(q * 3 + 3) - 0.5) * 0.5 * a) / 8),
    });
  }
  const zi = 1 + 0.09 * (1 - E.outCubic(clamp((tt - cues.wipe) / 0.5)));
  return {
    g: geom(
      PL.i3,
      Z * zi,
      540,
      lerp(760, 800, fe),
      h,
      lerp(PL.i3.fx, 0.578, fe),
      lerp(PL.i3.fy, 0.371, fe)
    ),
    h,
  };
}
