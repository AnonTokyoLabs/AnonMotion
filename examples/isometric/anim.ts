// Pure closed-form animation helpers for isometric.
import {
  clamp,
  lerp,
  inv,
  smooth,
  smoother,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
  easeOutQuart,
  easeInOutQuart,
  easeOutExpo,
  easeInOutExpo,
  easeInOutSine,
  easeOutBack,
} from "../shared/math";

export {
  clamp,
  lerp,
  inv,
  smooth,
  smoother,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
  easeOutQuart,
  easeInOutQuart,
  easeOutExpo,
  easeInOutExpo,
  easeInOutSine,
  easeOutBack,
};

export function spring(tau: number, w = 20, z = 0.55, v0 = 0): number {
  if (tau <= 0) return 0;
  const wd = w * Math.sqrt(1 - z * z);
  const B = (v0 - z * w) / wd;
  return 1 + Math.exp(-z * w * tau) * (-Math.cos(wd * tau) + B * Math.sin(wd * tau));
}

export interface DropResult {
  y: number;
  rot: number;
  sy: number;
  sxz: number;
  vis: number;
}

export function drop(tau: number, fall = 0.3, h0 = 1.6, rot0 = 1.7, bounce = 0.07): DropResult {
  if (tau < -fall) return { y: h0, rot: rot0, sy: 1, sxz: 1, vis: 0 };
  if (tau < 0) {
    const u = (tau + fall) / fall;
    const y = h0 * (1 - u * u);
    const rot = rot0 * Math.pow(1 - u, 2.2);
    const st = 1 + 0.06 * u * u;
    return { y, rot, sy: st, sxz: 1 / Math.sqrt(st), vis: 1 };
  }
  const b1 = 0.16;
  const b2 = 0.1;
  let y = 0;
  if (tau < b1) y = bounce * Math.sin((Math.PI * tau) / b1);
  else if (tau < b1 + b2) y = bounce * 0.3 * Math.sin((Math.PI * (tau - b1)) / b2);
  const sq = Math.exp(-tau / 0.05);
  const sy = 1 - 0.3 * sq * Math.cos(tau * 40);
  return { y, rot: 0, sy, sxz: 1 + 0.12 * sq * Math.cos(tau * 40), vis: 1 };
}

export function pop(tau: number, _dur = 0.35, over = 1.9): number {
  if (tau <= 0) return 0;
  return spring(tau, 22, 0.42, over * 10);
}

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

export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export type HermiteKey = [number, number] | [number, number, "e"];

export function hermite(keys: HermiteKey[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  const n = keys.length;
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const slope = (k: number) => {
    if (keys[k][2] === "e" || k === 0 || k === n - 1) return 0;
    return (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]);
  };
  const t0 = keys[i][0], v0 = keys[i][1];
  const t1 = keys[i + 1][0], v1 = keys[i + 1][1];
  const h = t1 - t0;
  const u = (t - t0) / h;
  const m0 = slope(i) * h;
  const m1 = slope(i + 1) * h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
}
