// Shared pure-TS math, easing, PRNG, and deterministic hash helpers for examples.

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const inv = (a: number, b: number, x: number): number => clamp((x - a) / (b - a));
export const prog = (t: number, t0: number, d: number): number => clamp((t - t0) / d);

export const smooth = (t: number): number => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

export const smoother = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};

export const sstep = (a: number, b: number, x: number): number => smooth(inv(a, b, x));

export const easeInQuad = (t: number): number => {
  const c = clamp(t);
  return c * c;
};
export const easeOutQuad = (t: number): number => {
  const c = clamp(t);
  return 1 - (1 - c) * (1 - c);
};
export const easeInOutQuad = (t: number): number => {
  const c = clamp(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
};
export const easeInCubic = (t: number): number => {
  const c = clamp(t);
  return c * c * c;
};
export const easeOutCubic = (t: number): number => {
  const c = clamp(t);
  return 1 - Math.pow(1 - c, 3);
};
export const easeInOutCubic = (t: number): number => {
  const c = clamp(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
export const easeInQuart = (t: number): number => {
  const c = clamp(t);
  return c * c * c * c;
};
export const easeOutQuart = (t: number): number => {
  const c = clamp(t);
  return 1 - Math.pow(1 - c, 4);
};
export const easeInOutQuart = (t: number): number => {
  const c = clamp(t);
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
};
export const easeOutExpo = (t: number): number => {
  const c = clamp(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
};
export const easeInOutExpo = (t: number): number => {
  const c = clamp(t);
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  return c < 0.5 ? Math.pow(2, 20 * c - 10) / 2 : (2 - Math.pow(2, -20 * c + 10)) / 2;
};
export const easeInSine = (t: number): number => 1 - Math.cos((clamp(t) * Math.PI) / 2);
export const easeInOutSine = (t: number): number => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;
export const easeOutBack = (t: number, s = 1.70158): number => {
  const c = clamp(t);
  return 1 + (s + 1) * Math.pow(c - 1, 3) + s * Math.pow(c - 1, 2);
};
export const easeInBack = (t: number, s = 1.7): number => {
  const c = clamp(t);
  return (s + 1) * c * c * c - s * c * c;
};
export const easeOutElastic = (t: number): number =>
  t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3.2)) + 1;

export function hermite(s: number, p0: number, p1: number, m0: number, m1: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * p0 +
    (s3 - 2 * s2 + s) * m0 +
    (-2 * s3 + 3 * s2) * p1 +
    (s3 - s2) * m1
  );
}

/** Deterministic mulberry32 PRNG returning values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash of numbers -> [0, 1). */
export function hs(...a: number[]): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < a.length; i++) {
    h = Math.imul(h ^ ((Math.round(a[i] * 997) | 0) >>> 0), 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

export const hr = (a: number, b: number, ...s: number[]): number => a + (b - a) * hs(...s);
