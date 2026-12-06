// Deterministic seeded Simplex noise ("@anonmotion/noise", "anonmotion/noise", "anon:noise").
interface PermEntry {
  perm: Uint8Array;
  perm12: Uint8Array;
}

const permCache = new Map<string, PermEntry>();
let lastSeed: string | number | undefined = undefined;
let lastEntry: PermEntry | null = null;

function buildPerm(seed: string | number): PermEntry {
  if (seed === lastSeed && lastEntry !== null) return lastEntry;
  const key = String(seed);
  let entry = permCache.get(key);
  if (!entry) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    if (h === 0) h = 0x9e3779b9;
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
      const j = (h >>> 0) % (i + 1), tmp = p[i];
      p[i] = p[j]; p[j] = tmp;
    }
    const perm = new Uint8Array(512);
    const perm12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      const v = p[i & 255];
      perm[i] = v;
      perm12[i] = v % 12;
    }
    entry = { perm, perm12 };
    permCache.set(key, entry);
  }
  lastSeed = seed;
  lastEntry = entry;
  return entry;
}

const GRAD3X = new Int8Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]);
const GRAD3Y = new Int8Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]);
const GRAD3Z = new Int8Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1]);
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6, G2_2 = 2 * G2, F3 = 1 / 3, G3 = 1 / 6;

export function noise2D(seed: string | number, x: number, y: number): number {
  const entry = buildPerm(seed);
  const perm = entry.perm, perm12 = entry.perm12;
  const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
  const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1, ii = i & 255, jj = j & 255;

  let n0 = 0, n1 = 0, n2 = 0;
  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 >= 0) {
    t0 *= t0;
    const g0 = perm12[ii + perm[jj]];
    n0 = t0 * t0 * (GRAD3X[g0] * x0 + GRAD3Y[g0] * y0);
  }
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 >= 0) {
    t1 *= t1;
    const g1 = perm12[ii + i1 + perm[jj + j1]];
    n1 = t1 * t1 * (GRAD3X[g1] * x1 + GRAD3Y[g1] * y1);
  }
  const x2 = x0 - 1 + G2_2, y2 = y0 - 1 + G2_2;
  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 >= 0) {
    t2 *= t2;
    const g2 = perm12[ii + 1 + perm[jj + 1]];
    n2 = t2 * t2 * (GRAD3X[g2] * x2 + GRAD3Y[g2] * y2);
  }
  return 70 * (n0 + n1 + n2);
}

export function noise3D(seed: string | number, x: number, y: number, z: number): number {
  const entry = buildPerm(seed);
  const perm = entry.perm, perm12 = entry.perm12;
  const s = (x + y + z) * F3;
  const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s), t = (i + j + k) * G3;
  const x0 = x - (i - t), y0 = y - (j - t), z0 = z - (k - t);
  let i1 = 0, j1 = 0, k1 = 0, i2 = 0, j2 = 0, k2 = 0;
  if (x0 >= y0) {
    if (y0 >= z0) { i1 = 1; i2 = 1; j2 = 1; }
    else if (x0 >= z0) { i1 = 1; i2 = 1; k2 = 1; }
    else { k1 = 1; i2 = 1; k2 = 1; }
  } else {
    if (y0 < z0) { k1 = 1; j2 = 1; k2 = 1; }
    else if (x0 < z0) { j1 = 1; j2 = 1; k2 = 1; }
    else { j1 = 1; i2 = 1; j2 = 1; }
  }
  const ii = i & 255, jj = j & 255, kk = k & 255;

  let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
  let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
  if (t0 >= 0) {
    t0 *= t0;
    const g0 = perm12[ii + perm[jj + perm[kk]]];
    n0 = t0 * t0 * (GRAD3X[g0] * x0 + GRAD3Y[g0] * y0 + GRAD3Z[g0] * z0);
  }
  const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
  let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
  if (t1 >= 0) {
    t1 *= t1;
    const g1 = perm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]];
    n1 = t1 * t1 * (GRAD3X[g1] * x1 + GRAD3Y[g1] * y1 + GRAD3Z[g1] * z1);
  }
  const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
  let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
  if (t2 >= 0) {
    t2 *= t2;
    const g2 = perm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]];
    n2 = t2 * t2 * (GRAD3X[g2] * x2 + GRAD3Y[g2] * y2 + GRAD3Z[g2] * z2);
  }
  const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
  let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
  if (t3 >= 0) {
    t3 *= t3;
    const g3 = perm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]];
    n3 = t3 * t3 * (GRAD3X[g3] * x3 + GRAD3Y[g3] * y3 + GRAD3Z[g3] * z3);
  }
  return 32 * (n0 + n1 + n2 + n3);
}

export function noise4D(seed: string | number, x: number, y: number, z: number, w: number): number {
  const a = noise3D(seed, x + w * 0.7071, y - w * 0.7071, z);
  const b = noise3D(String(seed) + "_w", x, y + w * 0.7071, z - w * 0.7071);
  return Math.max(-1, Math.min(1, (a + b) * 0.7071));
}
