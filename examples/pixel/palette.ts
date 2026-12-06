import cues from "./cues.json";

export const W = 320;
export const H = 180;
export const FPS = 30;
export const F = (t: number) => Math.round(t * FPS);

// QUEST-32 Master Palette
export const HEX = [
  "0d0b1a", "1b1a33", "2a2f5a", "3d4a8a", "4f6fc0", "5b9bea", "8cc8f5", "c8ecff",
  "ffffff", "3b1f47", "6b2d5c", "b0415f", "e8665a", "f59a4a", "ffd166", "fff3b0",
  "0f2a2a", "1d4a3a", "2e7a45", "4fae4a", "93d65a", "2b1a1f", "5a3326", "8a5236",
  "c07a45", "e8b27c", "7a1f2e", "d23c3c", "ffc9a0", "4a5270", "7d88a8", "b8c2d9",
];

export const MP: [number, number, number][] = HEX.map((h) => [
  parseInt(h.slice(0, 2), 16),
  parseInt(h.slice(2, 4), 16),
  parseInt(h.slice(4, 6), 16),
]);

export const NSLOT = 128;
export const SM: number[][] = Array.from({ length: NSLOT }, () => [0, 0, 0, 0, 0, 0]);
export const M = (i: number) => 64 + i;
for (let i = 0; i < 32; i++) SM[64 + i] = [i, i, i, i, i, i];

export const E: Record<string, number> = {};
let nS = 1;
const env = (n: string, a: number[]) => {
  E[n] = nS;
  SM[nS] = a;
  nS++;
};

//             DAY AFT GOLD SUNS DUSK NIGHT
env("s0",   [ 4,  4,  3,  3,  2,  1]);
env("s1",   [ 5,  5,  4, 10,  3,  2]);
env("s2",   [ 6,  6, 25, 11, 10,  3]);
env("s3",   [ 7, 15, 14, 12, 11,  9]);
env("s4",   [ 7, 14, 13, 13, 12, 10]);
env("sun",  [15, 15, 15, 14, 13, 13]);
env("sunG", [ 8, 15, 14, 13, 12, 11]);
env("clL",  [ 8,  8, 15, 13, 11,  3]);
env("clD",  [31, 25, 24, 11, 10,  2]);
env("mD",   [ 5,  5, 29, 10,  9,  1]);
env("mL",   [ 6, 25, 24, 11, 10,  2]);
env("mS",   [ 8, 15, 15, 12, 11,  3]);
env("mist", [ 6, 15, 14, 12, 10,  2]);
env("rD",   [29, 22, 22,  9,  9,  1]);
env("rM",   [30, 23, 24, 10, 10,  2]);
env("rL",   [31, 25, 28, 11, 11,  3]);
env("fD",   [17, 17, 17,  9,  9,  0]);
env("fM",   [18, 18, 18, 17, 16, 16]);
env("fL",   [19, 20, 20, 24, 17, 17]);
env("hD",   [17, 17, 17,  9, 16,  0]);
env("hM",   [18, 18, 18, 17, 17, 16]);
env("hL",   [19, 20, 20, 24, 18, 17]);
env("gD",   [18, 18, 18, 17, 16, 16]);
env("gM",   [19, 19, 19, 18, 17, 17]);
env("gL",   [20, 20, 20, 24, 18,  3]);
env("dD",   [22, 22, 22, 21, 21,  0]);
env("dM",   [23, 23, 23, 22, 22, 21]);
env("dL",   [24, 24, 24, 23, 23, 22]);
env("flw",  [ 8,  8, 15, 14, 11,  3]);
env("rvB",  [ 5,  5,  5, 10,  2,  1]);
env("rvD",  [ 4,  4,  4,  9,  1,  0]);
env("rvG",  [ 8,  8, 15, 15, 11,  6]);

export const WAT = [
  [4, 4, 4, 10, 2, 1],
  [5, 5, 5, 11, 3, 2],
  [6, 6, 15, 10, 10, 2],
  [8, 8, 8, 12, 11, 30],
];
WAT.forEach((a, k) => env("w" + k, a));
export const WS = [E.w0, E.w1, E.w2, E.w3];
for (let k = 0; k < 4; k++) env("st" + k, [8, 8, 8, 8, 8, 8]);
export const WFSEQ = [
  [0, 1, 1, 2, 3, 3, 2, 1],
  [1, 0, 0, 1, 1, 2, 3, 1],
];
export const WFG = WFSEQ.map((q, g) =>
  q.map((_, k) => {
    env("wf" + g + k, [0, 0, 0, 0, 0, 0]);
    return nS - 1;
  })
);
export const STS = [E.st0, E.st1, E.st2, E.st3];
const STAR_SEQ = [8, 31, 29, 31];

function nearest(r: number, g: number, b: number): number {
  let bi = 0;
  let bd = 1e18;
  for (let i = 0; i < 32; i++) {
    const p = MP[i];
    const d = 0.3 * (p[0] - r) ** 2 + 0.59 * (p[1] - g) ** 2 + 0.11 * (p[2] - b) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  return bi;
}

const mixIdx = (a: number, b: number, t: number) => {
  const A = MP[a];
  const B = MP[b];
  return nearest(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
};

export const FLASH = F(cues.chest_open);
const TRANS: [number, number, number][] = [
  [F(cues.palette.afternoon), 0, 1],
  [F(cues.palette.golden), 1, 2],
  [F(cues.palette.sunset), 2, 3],
];

export function stageOf(f: number): [number, number, number] {
  for (const [T, a, b] of TRANS) {
    if (f >= T && f < T + 4) return [a, b, f < T + 2 ? 1 / 3 : 2 / 3];
  }
  const s = f < TRANS[0][0] ? 0 : f < TRANS[1][0] ? 1 : f < TRANS[2][0] ? 2 : f < FLASH ? 3 : 4;
  return [s, s, 0];
}

export function makeLUT(f: number, st: [number, number, number] | null = null, out: Uint8Array | null = null): Uint8Array {
  const lut = out || new Uint8Array(NSLOT);
  const [a, b, t] = st === null ? stageOf(f) : st;
  for (let s = 0; s < NSLOT; s++) lut[s] = t ? mixIdx(SM[s][a], SM[s][b], t) : SM[s][a];
  const ph = Math.floor(f / 3); // 10fps water cycling
  for (let k = 0; k < 4; k++) {
    lut[WS[k]] = t
      ? mixIdx(SM[WS[(k - ph) & 3]][a], SM[WS[(k - ph) & 3]][b], t)
      : SM[WS[(k - ph) & 3]][a];
  }
  const sp = Math.floor(f / 4);
  for (let k = 0; k < 4; k++) lut[STS[k]] = STAR_SEQ[(k + sp) & 3];
  for (let g = 0; g < 2; g++) {
    for (let k = 0; k < 8; k++) {
      const w = WAT[WFSEQ[g][(k - f) & 7]];
      lut[WFG[g][k]] = t ? mixIdx(w[a], w[b], t) : w[a];
    }
  }
  if (f === FLASH) {
    for (let s = 0; s < NSLOT; s++) lut[s] = s === M(0) ? 0 : 8;
  }
  if (f === FLASH + 1) {
    for (let s = 0; s < 64; s++) lut[s] = 15;
  }
  return lut;
}

// Crystal light pool blue-white re-lighting LUT helpers
const lum = (c: number) => 0.3 * MP[c][0] + 0.59 * MP[c][1] + 0.11 * MP[c][2];
const BLUE = [0, 1, 2, 3, 4, 5, 6, 7];
const bRank = (c: number) => {
  let bi = 0;
  for (let k = 0; k < 8; k++) {
    if (Math.abs(lum(BLUE[k]) - lum(c)) < Math.abs(lum(BLUE[bi]) - lum(c))) bi = k;
  }
  return bi;
};

const MAT: Record<string, [number, number]> = {
  fD: [3, 2], fM: [4, 3], fL: [5, 3],
  hD: [3, 2], hM: [4, 3], hL: [6, 3],
  gD: [3, 2], gM: [4, 3], gL: [18, 3],
  dD: [2, 1], dM: [29, 2], dL: [30, 3],
  rD: [3, 2], rM: [29, 3], rL: [30, 29],
  flw: [7, 5],
};
const SKYN = ["s0", "s1", "s2", "s3", "s4", "sun", "sunG", "clL", "clD", "mD", "mL", "mS", "mist", "st0", "st1", "st2", "st3"];

export const PL1 = new Int16Array(64).fill(-1);
export const PL2 = new Int16Array(64).fill(-1);
export const SKYF = new Uint8Array(NSLOT);
for (const [n, v] of Object.entries(MAT)) {
  PL1[E[n]] = v[0];
  PL2[E[n]] = v[1];
}
for (const n of SKYN) {
  const r = bRank(SM[E[n]][5]);
  PL1[E[n]] = Math.min(3, r + 1);
  PL2[E[n]] = Math.min(3, r + 1);
  SKYF[E[n]] = 1;
}
export const CB1 = (c: number) => {
  const l = lum(c);
  return l < 45 ? 3 : l < 90 ? 4 : l < 150 ? 5 : 6;
};
export const CB2 = (c: number) => (lum(c) < 60 ? 2 : lum(c) < 120 ? 3 : 4);

// Bayer 4x4 matrix, integer hash, deterministic Mulberry32 rng
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bay = (x: number, y: number) => (BAY[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function rng(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
