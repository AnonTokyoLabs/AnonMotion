// Deterministic helpers for hud (KESTREL-9 · TARGET ACQUIRED)
import {
  clamp,
  lerp,
  prog,
  hermite,
  easeInQuad,
  easeOutCubic,
  easeOutQuart,
  easeOutExpo,
  easeInOutCubic,
  easeInOutQuart,
  easeOutBack,
} from "../shared/math";

export { clamp, lerp, prog, hermite };

export const E = {
  lin: (x: number) => x,
  inQ: easeInQuad,
  outC: easeOutCubic,
  outQ: easeOutQuart,
  outE: easeOutExpo,
  inOutC: easeInOutCubic,
  inOutQ: easeInOutQuart,
  outBack: easeOutBack,
};

// Deterministic integer hash -> [0, 1)
export function hash(...a: number[]): number {
  let h = 2166136261 >>> 0;
  for (const v of a) {
    h ^= Math.imul(v | 0, 2654435761) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

export const FPS = 30;
export const frameOf = (t: number) => Math.floor(t * FPS + 0.5);

const DIG = "0123456789";
export function roll(
  t: number,
  t0: number,
  finalStr: string,
  id = 0,
  nFrames = 4
): string | null {
  if (t < t0) return null;
  const f = frameOf(t) - frameOf(t0);
  if (f >= nFrames) return finalStr;
  let s = "";
  for (let i = 0; i < finalStr.length; i++) {
    const c = finalStr[i];
    s += c >= "0" && c <= "9" ? DIG[Math.floor(hash(id, i, f + 7) * 10)] : c;
  }
  return s;
}

export function typed(t: number, t0: number, str: string, cps = 90): string {
  if (t < t0) return "";
  return str.slice(0, Math.floor((t - t0) * cps + 1e-6));
}

export const DEG = Math.PI / 180;
export const W = 1920;
export const H = 1080;
export const CX = 960;
export const CY = 540;
export const HUB = { x: CX, y: CY };
export const LOCK = 6.4;

export const TARGET = { lat: 31 + 14 / 60, lon: 121 + 29 / 60 }; // Shanghai N31°14' E121°29'
export const CND_GEO = [
  { lat: 13.75, lon: 100.5 }, // BKK
  { lat: 43.8, lon: 87.6 }, // URC
];
