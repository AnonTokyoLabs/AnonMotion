// Deterministic seeded Simplex noise ("@anonmotion/noise", "anonmotion/noise", "anon:noise").
const permCache = new Map<string, Uint8Array>();

function buildPerm(seed: string | number): Uint8Array {
  const key = String(seed);
  const cached = permCache.get(key);
  if (cached) return cached;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  if (h === 0) h = 0x9e3779b9;
  const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return h >>> 0; };
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = next() % (i + 1), tmp = p[i]; p[i] = p[j]; p[j] = tmp; }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  permCache.set(key, perm);
  return perm;
}

const GRAD3 = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6, F3 = 1 / 3, G3 = 1 / 6;

export function noise2D(seed: string | number, x: number, y: number): number {
  const perm = buildPerm(seed), s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
  const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1, ii = i & 255, jj = j & 255;
  const c2 = (dx: number, dy: number, gi: number) => {
    let tt = 0.5 - dx * dx - dy * dy;
    if (tt < 0) return 0;
    tt *= tt;
    const g = GRAD3[gi % 12];
    return tt * tt * (g[0] * dx + g[1] * dy);
  };
  return 70 * (
    c2(x0, y0, perm[ii + perm[jj]]) +
    c2(x0 - i1 + G2, y0 - j1 + G2, perm[ii + i1 + perm[jj + j1]]) +
    c2(x0 - 1 + 2 * G2, y0 - 1 + 2 * G2, perm[ii + 1 + perm[jj + 1]])
  );
}

export function noise3D(seed: string | number, x: number, y: number, z: number): number {
  const perm = buildPerm(seed), s = (x + y + z) * F3;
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
  const c3 = (dx: number, dy: number, dz: number, gi: number) => {
    let tt = 0.6 - dx * dx - dy * dy - dz * dz;
    if (tt < 0) return 0;
    tt *= tt;
    const g = GRAD3[gi % 12];
    return tt * tt * (g[0] * dx + g[1] * dy + g[2] * dz);
  };
  return 32 * (
    c3(x0, y0, z0, perm[ii + perm[jj + perm[kk]]]) +
    c3(x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3, perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]]) +
    c3(x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3, perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]]) +
    c3(x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3, perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]])
  );
}

export function noise4D(seed: string | number, x: number, y: number, z: number, w: number): number {
  const a = noise3D(seed, x + w * 0.7071, y - w * 0.7071, z);
  const b = noise3D(String(seed) + "_w", x, y + w * 0.7071, z - w * 0.7071);
  return Math.max(-1, Math.min(1, (a + b) * 0.7071));
}
