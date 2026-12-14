import cues from "./cues.json";
import {
  simulateParticles,
  createGravity,
  createDrag,
  createWiggle,
  createOpacityOverLife,
} from "@anonmotion/particles";
import {
  W, H, F, E, M, WS, STS, WFG, FLASH, bay, hash, rng, clamp,
} from "./palette";
import {
  RUN, POSE, HERO_OX, HERO_OY, hero, COIN, SLIME_A, SLIME_B, SLIME_F,
  CHEST, CHEST_TALK, CHEST_CRACK, CHEST_CRACK2, CHEST_HALF, CHEST_OPEN,
  TAIL, BUBBLE, BUBBLE_Q, BUBBLE_S, GEM, SPARK, PUFF, LOGO,
  bresLine, blitTo, tinyNum, drawHudText, hudTextW, drawBitmapText, bitmapTextW,
  type HeroPoseSpec,
} from "./sprites";

interface LayerBuf {
  w: number;
  d: Uint8Array;
}

function makeLayer(w: number, fn: (x: number, y: number) => number): LayerBuf {
  const d = new Uint8Array(w * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < w; x++) d[y * w + x] = fn(x, y) || 0;
  }
  return { w, d };
}

export const CAM_END = 260;
const X0 = 150;
export const GROUND = 150;
const BR0 = 316, BR1 = 380;

// Precomputed parallax slot bitmaps (mountains, mesas+waterfall, hills)
const MT = (() => {
  const w = 380, R = rng(7), top = new Float32Array(w), peaks: [number, number][] = [];
  let x = -10, hi = true;
  const pts: [number, number][] = [];
  while (x < w + 40) {
    const y = hi ? 64 + R() * 18 : 94 + R() * 10;
    pts.push([x, y]);
    if (hi) peaks.push([x, y]);
    x += 16 + R() * 22;
    hi = !hi;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    for (let xx = Math.ceil(ax); xx < bx; xx++) {
      if (xx >= 0 && xx < w) top[xx] = Math.round(ay + ((by - ay) * (xx - ax)) / (bx - ax) + (hash(xx, 3) < 0.25 ? 1 : 0));
    }
  }
  return makeLayer(w, (px, py) => {
    const t = top[px];
    if (py < t) return 0;
    let pk = peaks[0];
    for (const p of peaks) if (Math.abs(p[0] - px) < Math.abs(pk[0] - px)) pk = p;
    const lit = px >= pk[0] - Math.floor((py - pk[1]) * 0.35);
    if (py > 112) {
      const m = (py - 112) / 14;
      if (m > bay(px, py)) return E.mist;
    }
    if (pk[1] < 76 && py < pk[1] + 6 - Math.abs(px - pk[0]) * 0.3 + (hash(px, 9) < 0.3 ? 1 : 0)) return E.mS;
    return lit ? E.mL : E.mD;
  });
})();

const WF_X = 137, WF_W = 9;
const MID = (() => {
  const w = 420, R = rng(11);
  const ridge = (x: number) => Math.round(111 + 4 * Math.sin(x * 0.043) + 3 * Math.sin(x * 0.11 + 1.3));
  const CL0 = 118, CL1 = 166, CLT = 96;
  const canopy = new Int16Array(w), tipc = new Int16Array(w);
  for (let x = 0; x < w; ) {
    const tw = 4 + Math.floor(R() * 4), th = 3 + Math.floor(R() * 5);
    for (let i = 0; i < tw && x + i < w; i++) {
      const u = Math.abs(i - (tw - 1) / 2) / ((tw + 1) / 2);
      canopy[x + i] = Math.round(th * (1 - u));
      tipc[x + i] = x + (tw >> 1);
    }
    x += tw;
  }
  const bush = new Int16Array(w).fill(999), bushC = new Int16Array(w), R2 = rng(12);
  for (let bx = -3, k = 0; bx < w + 6; k++) {
    const r = 3 + Math.floor(R2() * 3), cy = 127 + ((k & 1) ? 3 : 0) + Math.floor(R2() * 2);
    for (let i = -r; i <= r; i++) {
      const xx = bx + i;
      if (xx < 0 || xx >= w) continue;
      const t = Math.round(cy - Math.sqrt(Math.max(0, (r + 0.4) ** 2 - i * i)) * 0.85);
      if (t < bush[xx]) { bush[xx] = t; bushC[xx] = bx; }
    }
    bx += r + 1 + Math.floor(R2() * 3);
  }
  const L = makeLayer(w, (x, y) => {
    if (x >= CL0 && x < CL1) {
      const t = CLT + (x < CL0 + 4 ? CL0 + 4 - x : 0) + (x >= CL1 - 5 ? x - (CL1 - 5) : 0);
      if (y >= t) {
        const FY = 124;
        if (y >= FY && y < FY + 3 && x >= WF_X - 2 && x < WF_X + WF_W + 2) {
          const k = y - FY;
          return k === 0 || (k === 1 && ((x + y) & 1) === 1) || (k === 2 && bay(x, y) < 0.25) ? E.w3 : WS[(x + y) & 3];
        }
        if (y >= FY + 3 && y < FY + 6 && x >= WF_X - 3 && x < WF_X + WF_W + 3) {
          return y === FY + 5 ? E.w0 : WS[Math.floor((x + (y & 1) * 2) / 3) & 3];
        }
        if (x >= WF_X && x < WF_X + WF_W && y >= CLT + 1 && y < FY) {
          if (y < CLT + 3) return E.w3;
          const g = x === WF_X || x === WF_X + WF_W - 1 ? 1 : hash(x, 41) < 0.5 ? 0 : 1;
          return WFG[g][(y + Math.floor(hash(x, 43) * 8)) & 7];
        }
        if (y < t + 2) return y === t ? E.fL : E.fM;
        if (x >= CL1 - 7 || (x > WF_X + WF_W && x < WF_X + WF_W + 2)) return E.rL;
        if (x < CL0 + 6 || (x >= WF_X - 2 && x < WF_X)) return E.rD;
        if ((y - t) % 6 === 3 && hash(x >> 2, y) < 0.65) return E.rD;
        if (y > 126 && (y - 126) / 18 > bay(x, y)) return E.rD;
        return hash(x, y) < 0.07 ? E.rL : E.rM;
      }
    }
    const top = ridge(x) - canopy[x];
    if (y < top) return 0;
    const lit = x > tipc[x] && y < ridge(x) + 2;
    if (y < ridge(x) + 1) return lit ? E.fL : x < tipc[x] ? E.fD : E.fM;
    if (y >= bush[x]) {
      const blit = x > bushC[x];
      if (y === bush[x]) return blit && hash(x, 51) < 0.7 ? E.fL : E.fM;
      if (y === bush[x] + 1 && blit && hash(x, 52) < 0.35) return E.fL;
      return (y - bush[x] - 4) / 6 > bay(x, y) ? E.fD : E.fM;
    }
    if (y > 120 && (y - 120) / 12 > bay(x, y)) return E.fD;
    const cg = Math.floor((x + 60) / 6);
    const dy = y - ridge(x) - 1 + Math.floor(hash(cg, 31) * 5);
    const row = Math.floor(dy / 5), r = dy % 5, q = (x + 60) % 6;
    if (r === 0 && q === 3 && hash(cg, row) < 0.7) return E.fL;
    if (r === 1 && (q === 2 || q === 4)) return E.fM;
    if (r === 4 && q !== 3) return E.fD;
    return E.fM;
  });
  for (let x = 6; x < w; x += 12 + Math.floor(R() * 22)) {
    if (x > WF_X - 4 && x < WF_X + WF_W + 3) continue;
    const onCliff = x >= CL0 + 4 && x < CL1 - 5;
    const base = onCliff ? CLT + 1 : ridge(x) - 1;
    const h = (onCliff ? 12 : 9) + Math.floor(R() * 10);
    const tier = Math.ceil(h / 3);
    for (let r = 0; r < h; r++) {
      const k = Math.floor(r / tier), within = r % tier;
      const half = Math.floor((within + 1) * (0.7 + k * 0.35));
      const yy = base - h + r;
      for (let dx = -half; dx <= half; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w || yy < 0) continue;
        L.d[yy * w + xx] = dx === half && dx > 0 ? E.fL : dx >= 0 ? E.fM : E.fD;
      }
    }
    if (base >= 0) L.d[base * w + x] = E.rD;
  }
  return L;
})();

const HILLS = (() => {
  const w = 480, R = rng(23), bumps: [number, number][] = [];
  for (let x = -10; x < w + 20; x += 20 + R() * 20) bumps.push([x, 12 + R() * 11]);
  return makeLayer(w, (x, y) => {
    let best: { cx: number; r: number; d: number; e: number } | null = null;
    for (const [cx, r] of bumps) {
      const cy = GROUND + r * 0.3;
      const d = Math.hypot(x - cx, (y - cy) * 1.15);
      if (d <= r && (!best || d - r < best.e)) best = { cx, r, d, e: d - r };
    }
    if (!best) return 0;
    const rim = best.r - best.d;
    if (rim < 1.5 && x > best.cx - best.r * 0.3) return E.hL;
    if (rim < 2.5 && (x + y) % 3 === 0 && x > best.cx) return E.hL;
    if (y > 138 && (y - 138) / 14 > bay(x, y)) return E.hD;
    if (hash(x >> 1, y >> 1) < 0.08) return E.hL;
    return E.hM;
  });
})();

// Closed-form world state
const SKID = [0, 2, 3, 4, 5, 6, 7, 7, 8, 8, 8, 8, 8];
const fStop = F(cues.stop), fSkid = F(cues.skid);
const hx = (f: number) => (f <= fSkid ? X0 + 2 * f : X0 + 2 * fSkid + SKID[Math.min(f - fSkid, 12)]);
const cam = (f: number) => {
  const r = hx(f) - 96;
  return r < CAM_END - 6 ? r : Math.min(CAM_END, CAM_END - 6 + Math.max(0, f - (CAM_END - 6 - (hx(0) - 96)) / 2));
};
const F_CAMSTOP = (() => { let f = 0; while (cam(f) < CAM_END) f++; return f; })();
const J1 = F(cues.jumps[0]), J2 = F(cues.jumps[1]), STOMP = F(cues.stomp), L2 = F(cues.lands[1]);
const bridgeSag = (wx: number) => (wx >= BR0 && wx < BR1 ? Math.round(2 * Math.sin((Math.PI * (wx - BR0)) / (BR1 - BR0))) : 0);

function heroH(f: number): number {
  if (f >= J1 && f < J1 + 18) { const s = (f - J1) / 18; return Math.round(112 * s * (1 - s)); }
  if (f >= J2 && f <= STOMP) { const s = (f - J2) / 13.21; return Math.round(96 * s * (1 - s)); }
  if (f > STOMP && f < L2) { const u = (f - STOMP) / (L2 - STOMP); return Math.round(8 * (1 - u) + 72 * u * (1 - u)); }
  return 0;
}

const CHEST_X = 422;
const FGET = F(cues.item_get), FCHEER = F(cues.cheer), FLINCH = F(cues.flinch);
const LH1 = F(cues.lid_hops[0]), LH2 = F(cues.lid_hops[1]), fShk = F(cues.chest_shake[0]);
const fType = F(cues.type[0]), fBoxO = F(cues.box_open), fBoxC = F(cues.box_close);
const fLogo = F(cues.logo), fShine = F(cues.shine), fSub = F(cues.subtitle[0]), fPress = F(cues.press_start);
const FRAYS = F(cues.rays_off);
const HERO_SX = hx(fStop) - CAM_END;

function heroPose(f: number): [string, HeroPoseSpec, string] {
  const h = heroH(f), hp = heroH(f - 1);
  if (f >= FGET) {
    const k = f < FGET + 24 ? Math.floor((f - FGET) / 6) : Math.floor((f - FGET) / 12);
    return (k & 1) ? ["get1", POSE.get1, "hang"] : ["get0", POSE.get0, "hang"];
  }
  if (f >= FCHEER) return ["cheer", POSE.cheer, "hang"];
  if (f >= FLASH) return ["land", POSE.land, "hang"];
  if (f >= FLINCH) return f < FLINCH + 1 ? ["flinch0", POSE.flinch0, "hang"] : ["flinch1", POSE.flinch1, "hang"];
  if (f >= fStop) return (Math.floor(f / 12) & 1) ? ["idle1", POSE.idle1, "hang"] : ["idle0", POSE.idle0, "hang"];
  if (f >= fSkid) return ["skid", POSE.skid, "run1"];
  if (h > 0) return h >= hp && f !== STOMP ? ["up", POSE.up, "up"] : ["down", POSE.down, "down"];
  if ((f >= J1 - 2 && f < J1) || (f >= J2 - 2 && f < J2)) return ["land", POSE.land, "run1"];
  if ((f >= J1 + 18 && f < J1 + 20) || (f >= L2 && f < L2 + 2)) return ["land", POSE.land, "hang"];
  const ph = Math.floor(f / 3) % 6;
  return ["run" + ph, RUN[ph], "run" + (Math.floor(f / 3) % 3)];
}

const COINS = cues.coins.map((t) => {
  const f = F(t), x = hx(f) + 8, y = GROUND - heroH(f) - 10 + bridgeSag(x);
  return { f, x, y };
});
const SLIME_X = hx(STOMP) + 8;

function scoreAt(f: number): [number, number] {
  let s = 0, c = 0;
  for (const k of COINS) if (f >= k.f) { s += 100; c++; }
  if (f >= STOMP) s += 500;
  return [s, c];
}

const FOUNT_COINS = (() => {
  const R = rng(99);
  const VX = [-3.2, 2.8, -2.4, 2.0, -1.6, 1.6, -2.0, 2.4, -2.8, 3.2];
  return VX.map((vx, i) => ({
    vx: vx + (R() - 0.5) * 0.2,
    vy: -6 - R() * 3,
    g: 0.5,
    ph: i,
    t0: 1 + i,
    sx: vx < 0 ? -7 : 7,
  }));
})();
const FOUNT_SPARK_BEHAVIORS = [createGravity({ y: 0.1 })];

function fountCoinPos(p: { vx: number; vy: number; g: number }, tau: number, x0: number, y0: number): [number, number, number] {
  let x = x0 + p.vx * tau;
  let y = y0 + p.vy * tau + 0.5 * p.g * tau * tau;
  let life = 1;
  const yg = GROUND - 6;
  const tl = (-p.vy + Math.sqrt(p.vy * p.vy + 2 * p.g * (yg - y0))) / p.g;
  if (tau > tl) {
    const t2 = tau - tl, v2 = -(p.vy + p.g * tl) * 0.4, t3 = (2 * v2) / p.g;
    x = x0 + p.vx * (tl + Math.min(t2, t3) * 0.7);
    y = t2 < t3 ? yg - (v2 * t2 - 0.5 * p.g * t2 * t2) : yg;
    life = t2 < t3 ? 1 : t2 - t3 < 10 ? 2 : 0;
  }
  return [Math.round(x), Math.round(y), life];
}

const STARS = (() => {
  const R = rng(5), a = [];
  for (let i = 0; i < 80; i++) a.push({ x: Math.floor(R() * W), y: 3 + Math.floor(R() * 96), k: Math.floor(R() * 4), big: R() < 0.08, early: R() < 0.4 });
  return a;
})();
const CLOUDS = (() => {
  const R = rng(3), a = [], ys = [34, 52, 28, 60, 44, 38];
  for (let i = 0; i < 6; i++) {
    const w = 30 + Math.floor(R() * 28), n = 3 + Math.floor(R() * 2), bumps: [number, number][] = [];
    for (let b = 0; b < n; b++) {
      const u = (b + 0.5) / n;
      bumps.push([w * (0.12 + 0.76 * u), (0.16 + 0.16 * Math.sin(Math.PI * u) + R() * 0.06) * w]);
    }
    const h = Math.ceil(Math.max(...bumps.map((b) => b[1]))) + 2;
    a.push({ x: i * 68 + Math.floor(R() * 24), y: ys[i] - h, w, h, bumps });
  }
  return a;
})();
const FG: [number, number][] = [[20, 9], [70, 12], [150, 8], [236, 11], [330, 10], [372, 13], [420, 9], [520, 12], [610, 10], [646, 13], [700, 8]];
const FIREFLY_SPAWNERS = [{
  id: "pixel-fireflies",
  rate: 0.16,
  startFrame: 60,
  max: 8,
  position: [160, 127] as const,
  shape: "rect" as const,
  area: { width: 280, height: 30 },
  lifespan: 54,
  lifespanVariance: 12,
}];
const FIREFLY_BEHAVIORS = [
  createWiggle(0.28, 0.5, 0.08, { z: false }),
  createDrag(0.9),
  createOpacityOverLife([0, 1, 1, 0]),
];

const NWR = cues.night_wave_r;
const FNW = cues.night_wave.map(F);
export const waveR = (f: number): number | null => {
  if (f < FNW[0]) return null;
  let r = NWR[0];
  for (let k = 0; k < FNW.length; k++) if (f >= FNW[k]) r = NWR[k];
  return r;
};

export function gemPos(f: number): [number, number] | null {
  const tau = f - FLASH;
  if (tau < 1) return null;
  const x0 = CHEST_X - CAM_END + 10, y0 = GROUND - 12, top = y0 - 34;
  if (tau <= 6) {
    const u = tau / 6;
    return [x0, Math.round(y0 - 34 * (1 - (1 - u) * (1 - u)))];
  }
  if (f < FCHEER) return [x0, top];
  const hold: [number, number] = [HERO_SX + 8, GROUND - 23];
  if (f < FGET) {
    const u = (f - FCHEER + 1) / (FGET - FCHEER + 1);
    return [Math.round(x0 + (hold[0] - x0) * u), Math.round(top + (hold[1] - 2 - top) * u - 12 * u * (1 - u))];
  }
  const [, p] = heroPose(f);
  return [hold[0], hold[1] + p.bob];
}

export function lightAt(f: number): [number, number, number, number] | null {
  if (f < FGET) return null;
  const g = gemPos(f);
  if (!g) return null;
  const k = Math.floor((f - FGET) / 2);
  const r = [10, 20, 30, 37, 38][Math.min(4, k)];
  const r1 = Math.min(22, Math.round(r * 0.58)) + (k >= 4 && ((f - FGET) % 12) < 2 ? 2 : k >= 4 && ((f - FGET) % 12) >= 6 && ((f - FGET) % 12) < 8 ? -2 : 0);
  return [g[0], g[1], r, r1];
}

const raysStep = (f: number) => (f < FRAYS ? -1 : Math.floor((f - FRAYS) / 3));
const RIM_DIM: Record<number, number>[] = [
  { [M(8)]: M(15), [M(15)]: M(14) },
  { [M(8)]: M(14), [M(15)]: M(13) },
  { [M(8)]: M(13), [M(15)]: M(24) },
];

export const logoShake = (f: number) => (f >= fLogo && f < fLogo + 6 ? [3, -3, 2, -1, 1, 0][f - fLogo] : 0);
export const shakeAt = (f: number) =>
  logoShake(f) ||
  (f >= FLASH && f < FLASH + 4 ? [2, -2, 1, -1][f - FLASH] : 0) ||
  ({ [LH1]: 0.5, [LH1 + 1]: -0.5, [LH2]: 1, [LH2 + 1]: -0.5 }[f] ?? 0);

const ZOOM = cues.zoom.map((t, k) => [F(t), cues.zoom_scale[k]]);
export const zoomAt = (f: number) => {
  if (f >= FLASH) return 6;
  let z = 6;
  for (const [f0, v] of ZOOM) if (f >= f0) z = v;
  return z;
};

// Draws the complete 320x180 semantic-slot frame into IB!
export function drawPixelQuestSlots(IB: Uint8Array, f: number) {
  const px = (x: number, y: number, c: number) => {
    if (x >= 0 && x < W && y >= 0 && y < H) IB[y * W + x] = c;
  };
  const rect = (x: number, y: number, w: number, h: number, c: number) => {
    for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) IB[j * W + i] = c;
    }
  };
  const blitLayer = (L: LayerBuf, off: number, y0 = 0, y1 = H) => {
    for (let y = y0; y < y1; y++) {
      const r = y * L.w + off, o = y * W;
      for (let x = 0; x < W; x++) {
        const s = L.d[r + x];
        if (s) IB[o + x] = s;
      }
    }
  };

  const cx = cam(f);

  // 1) Sky + Stars + Sun + Clouds
  const sk = [E.s0, E.s1, E.s2, E.s3, E.s4];
  for (let y = 0; y < H; y++) {
    const v = clamp(((y - 4) / 116) * 4, 0, 4);
    const b = Math.floor(v);
    const fr = v - b;
    const fr2 = clamp((fr - 0.5) * 2.2 + 0.5, 0, 1);
    for (let x = 0; x < W; x++) IB[y * W + x] = sk[Math.min(4, b + (fr2 > bay(x, y) ? 1 : 0))];
  }
  const wr = waveR(f), lp = lightAt(f);
  if (f >= FLASH + 2) {
    for (const s of STARS) {
      if (!s.early && (wr === null || !lp || Math.hypot(s.x - lp[0], s.y - lp[1]) < wr + 3)) continue;
      if (lp && Math.hypot(s.x - lp[0], s.y - lp[1]) < lp[2] + 3) continue;
      px(s.x, s.y, STS[s.k]);
      if (s.big) { px(s.x - 1, s.y, M(3)); px(s.x + 1, s.y, M(3)); px(s.x, s.y - 1, M(3)); px(s.x, s.y + 1, M(3)); }
    }
  }
  const sy = Math.round(44 + f * 0.41), sx = 236;
  if (sy < 140) {
    for (let y = sy - 22; y <= sy + 22; y++) {
      for (let x = sx - 22; x <= sx + 22; x++) {
        const d = Math.hypot(x - sx, y - sy), b = bay(x, y);
        if (d <= 10) px(x, y, E.sun);
        else if (d <= 16 && b < 0.5 - (d - 10) * 0.02) px(x, y, E.sunG);
        else if (d <= 22 && b < 0.25 - (d - 16) * 0.025) px(x, y, E.sunG);
      }
    }
  }
  const clOff = Math.floor(cx * 0.06) + Math.floor(f / 4);
  for (const c of CLOUDS) {
    const x0 = (((c.x - clOff) % 420) + 420) % 420 - 50;
    for (let j = 0; j < c.h; j++) {
      for (let i = 0; i < c.w; i++) {
        const by = c.h - 1;
        let inn = false;
        for (const [bx, r] of c.bumps) if (Math.hypot(i - bx, (j - by) * 1.25) <= r) { inn = true; break; }
        if (!inn) continue;
        const shade = j >= by - 1 || (j >= by - 3 && bay(x0 + i, j) < 0.5);
        px(x0 + i, c.y + j, shade ? E.clD : E.clL);
      }
    }
  }

  // 2) Parallax layers
  blitLayer(MT, Math.floor(cx * 0.125) + Math.floor(Math.max(0, f - F_CAMSTOP) / 16), 60, 150);
  blitLayer(MID, Math.floor(cx * 0.3), 80, 150);
  blitLayer(HILLS, Math.floor(cx * 0.55), 110, 150);

  // 3) Chest opening light rays
  const tauR = f - FLASH;
  const rs = raysStep(f);
  if (tauR >= 0 && rs < 2) {
    const rcx = CHEST_X - CAM_END + 10, rcy = GROUND - 11;
    const R = rs === 0 ? 34 : rs === 1 ? 18 : tauR < 6 ? 30 + tauR * 26 : Math.max(50, 190 - (tauR - 6) * 7) + ((Math.floor(f / 6) & 1) ? 2 : 0);
    const core = rs === 0 ? 8 : rs === 1 ? 0 : 14;
    const rot = Math.floor(f / 3) * 0.035;
    for (let y = Math.max(0, rcy - R); y < GROUND; y++) {
      for (let x = Math.max(0, rcx - R); x < Math.min(W, rcx + R); x++) {
        const dx = x - rcx, dy = y - rcy, d = Math.hypot(dx, dy);
        if (d > R || d < core) continue;
        const a = Math.atan2(dy, dx) + rot;
        const band = Math.floor((a / (2 * Math.PI) + 1) * 18) & 1;
        if (band && (1 - d / R) * 1.3 > bay(x, y)) px(x, y, d < R * 0.4 ? M(15) : M(14));
      }
    }
  }

  // 4) Ground, Suspension Bridge, River, Flowers & Brick Dirt
  for (let y = 140; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wx = x + cx;
      let s = 0;
      if (wx >= BR0 && wx < BR1) {
        const sag = bridgeSag(wx), py = y - sag;
        if (py >= 150 && py <= 153) s = (wx - BR0) % 4 === 3 ? E.dD : py === 150 ? E.dL : py === 153 ? E.dD : E.dM;
        else if (y >= 154 + sag) {
          const deep = y - 156, dash = ((y * 7 + (wx >> 2)) & 3) === 0;
          if (dash && hash(wx >> 2, y) < 0.17 && ((Math.floor(wx / 3) + (f >> 2)) & 3) === 0) s = E.rvG;
          else if (dash || (y === 154 + sag && (wx & 3) < 2)) s = WS[Math.floor((wx + (y & 1) * 2) / 3) & 3];
          else s = deep > 10 ? E.rvD : E.rvB;
        }
        const rope = 143 + Math.round(4 * Math.sin((Math.PI * (wx - BR0)) / (BR1 - BR0)));
        if (y === rope) s = E.dD;
        if ((wx - BR0) % 8 === 4 && y > rope && py < 150) s = E.dD;
        if ((wx - BR0 < 2 || BR1 - wx <= 2) && y >= 141 && y < 154) s = wx - BR0 === 0 || BR1 - wx === 1 ? E.dL : E.dD;
      } else if (y < 150) {
        if (y === 149 && hash(wx, 1) < 0.35) s = E.gM;
        else if (y === 148 && hash(wx, 1) < 0.1) s = E.gL;
        if (hash(wx, 77) < 0.035) { if (y === 147) s = E.flw; else if (y >= 148) s = E.gD; }
      } else {
        const bank = wx === BR0 - 1 || wx === BR1;
        if (y === 150) s = hash(wx, 2) < 0.15 ? E.gM : E.gL;
        else if (y <= 152) s = hash(wx, y) < 0.08 ? E.gL : E.gM;
        else if (y === 153) s = E.gD;
        else {
          const drip = Math.floor(hash(wx >> 1, 5) * 3);
          if (y < 154 + drip && y <= 155) s = E.gD;
          else {
            const ty = y - 156, row = Math.floor(ty / 12), tx = (wx + (row & 1) * 8) & 15;
            if (tx === 0 || ty % 12 === 11 || ty < 0) s = E.dD;
            else if (tx === 1 || ty % 12 === 0) s = E.dL;
            else s = hash(wx, y) < 0.05 ? E.dL : hash(wx + 1, y - 1) < 0.05 ? E.dD : E.dM;
          }
        }
        if (bank && y > 150) s = E.dD;
      }
      if (s) IB[y * W + x] = s;
    }
  }

  // 5) Entities: Coins, Slime, Dust Puffs, Chest + Fountain, Crystal Star, Hero, Gem, Bubbles
  for (const c of COINS) {
    if (f < c.f) blitTo(IB, COIN[(Math.floor(f / 3) + c.x) & 3], c.x - cx - 4, c.y - 5);
    else if (f < c.f + 9) {
      const a = f - c.f, s = SPARK[a < 3 ? 1 : a < 6 ? 2 : 0];
      blitTo(IB, s, c.x - cx - (s.w >> 1), c.y - (s.h >> 1));
    }
  }
  const slx = SLIME_X - cx;
  if (f < STOMP) {
    const A = (Math.floor(f / 5) & 1) === 0;
    blitTo(IB, A ? SLIME_A : SLIME_B, slx - 7, GROUND - (A ? 9 : 7));
  } else if (f < STOMP + 7) blitTo(IB, SLIME_F, slx - 7, GROUND - 4);
  else if (f < STOMP + 16) {
    const a = f - STOMP - 7, s = PUFF[Math.min(2, Math.floor(a / 3))];
    blitTo(IB, s, slx - (s.w >> 1), GROUND - 6 - Math.floor(a / 3));
  }
  const puffs: [number, number][] = [[J1, hx(J1) + 4], [J1 + 18, hx(J1 + 18) + 6], [J2, hx(J2) + 4], [L2, hx(L2) + 6]];
  for (let k = fSkid; k < fStop; k += 3) puffs.push([k, hx(k) + 12]);
  for (const [f0, wx] of puffs) {
    const a = f - f0;
    if (a < 0 || a >= 9) continue;
    const s = PUFF[Math.floor(a / 3)];
    blitTo(IB, s, wx - cx - (s.w >> 1) - Math.floor(a / 3), GROUND - s.h - Math.floor(a / 4));
  }
  const chx = CHEST_X - cx;
  let shake = 0;
  if (f >= fShk && f < FLASH) shake = [1, -1, 0, 1, -1, 1, 0, -1, 1, -1, 1, 0][(f - fShk) % 12];
  if (f >= FLASH) {
    const tau = f - FLASH, gp = gemPos(f);
    for (const p of FOUNT_COINS) {
      const tt = tau - p.t0;
      if (tt < 0) continue;
      const [x, y, life] = fountCoinPos(p, tt, chx + 10 + p.sx, GROUND - 12);
      if (!life || (life === 2 && (f & 1))) continue;
      blitTo(IB, COIN[(Math.floor(f / 2) + p.ph) & 3], x - 3, y - 4);
    }
    const sparks = simulateParticles({
      frame: tau,
      fps: cues.fps,
      spawners: [{
        id: "chest-sparks",
        burst: 14,
        position: [chx + 10, GROUND - 12],
        velocity: { x: 0, y: -4.0, varianceX: 1.6, varianceY: 1.5 },
        lifespan: 17,
        lifespanVariance: 5,
      }],
      behaviors: FOUNT_SPARK_BEHAVIORS,
      sortBy: "none",
    });
    let nsp = 0;
    for (const p of sparks) {
      const x = Math.round(p.position.x), y = Math.round(p.position.y);
      if (gp && Math.hypot(x - gp[0], y - gp[1]) < 20 && ++nsp > 6) continue;
      const s = SPARK[p.progress < 0.3 ? 2 : p.progress < 0.7 ? 1 : 0];
      blitTo(IB, s, x - (s.w >> 1), y - (s.h >> 1));
    }
    const cs = f === FLASH ? CHEST_HALF : CHEST_OPEN;
    blitTo(IB, cs, chx, GROUND - cs.h + 1, false, rs < 0 ? null : RIM_DIM[Math.min(2, rs)]);
  } else {
    const talking = f >= fType && f < fType + 27 && Math.floor((f - fType) / 3) % 2 === 0;
    let cs = talking ? CHEST_TALK : CHEST;
    let L = 0;
    if (f >= LH1 && f < LH1 + 2) { cs = CHEST_CRACK; shake = 0; L = 4; }
    else if (f === LH1 + 2) shake = -1;
    else if (f >= LH2 && f < FLASH) { cs = CHEST_CRACK2; shake = (f & 1) ? 1 : 0; L = 8 + (f - LH2) * 7; }
    if (L) {
      const syL = GROUND - 10;
      for (const [x0, ddx, ddy] of [[1, -1, -0.55], [5, -0.35, -1], [10, 0, -1], [14, 0.35, -1], [18, 1, -0.55]]) {
        bresLine(chx + x0, syL, chx + x0 + Math.round(ddx * L), syL + Math.round(ddy * L), (x, y) => {
          const d = Math.hypot(x - chx - x0, y - syL);
          if (d < L * 0.55 || bay(x, y) < 0.5) px(x, y, d < L * 0.55 ? M(15) : M(14));
        });
      }
    }
    blitTo(IB, cs, chx + shake, GROUND - cs.h + 1);
    if (f >= fShk) {
      for (const k of [fShk, fShk + 3, LH1, LH2]) {
        const a = f - k;
        if (a < 0 || a > 4) continue;
        for (const sd of [-1, 1]) px(chx + (sd < 0 ? 0 : 19) + sd * (1 + a + (k & 1)), GROUND - [1, 2, 2, 1, 0][a], E.dL);
      }
    }
  }

  // Crystal star + sparkles behind hero
  const gp = gemPos(f);
  if (gp) {
    const [gx, gy] = gp;
    const sl = rs < 0 ? 0 : rs < 3 ? [7, 11, 15][rs] : 12 + ([6, 4, 2, 1][(f - FGET) % 12] || 0);
    if (sl) {
      const a0 = ((Math.floor(f / 4) & 3) * Math.PI) / 8;
      for (let q = 0; q < 4; q++) {
        const ca = Math.cos(a0 + (q * Math.PI) / 2), sa = Math.sin(a0 + (q * Math.PI) / 2);
        for (let r = 5; r <= sl; r++) {
          const x = gx + Math.round(ca * r), y = gy + Math.round(sa * r), u = (r - 4) / (sl - 4);
          if (u < 0.4) px(x, y, M(8));
          else if (u < 0.72) px(x, y, M(7));
          else if (bay(x, y) < 1.5 - u) px(x, y, M(6));
        }
      }
    }
    if (f >= FGET && f < FGET + 6) {
      const a = f - FGET, s = SPARK[a < 2 ? 2 : a < 4 ? 1 : 0];
      blitTo(IB, s, gx - (s.w >> 1), gy - (s.h >> 1));
      for (const [vx, vy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) px(gx + vx * (5 + a * 2), gy + vy * (5 + a * 2), M(15));
    } else if (f >= FGET + 6 && f < FRAYS) {
      const a = (f - FGET) % 8;
      if (a < 4) { const s = SPARK[a === 0 || a === 3 ? 0 : 1]; blitTo(IB, s, gx + 4 - (s.w >> 1), gy - 4 - (s.h >> 1)); }
    } else if (f - FLASH > 6 && ((f >> 1) & 1)) px(gx + 3, gy - 3, M(8));
  }

  // Hero
  const [hkey, hp, htail] = heroPose(f);
  let hh = heroH(f);
  if (hkey === "cheer") hh = 2;
  const hsx = hx(f) - cx, hbx = hx(f) + 8, hsag = bridgeSag(hbx);
  const hblink = (f >= 150 && f < 152) || (f >= 276 && f < 278) || hkey.startsWith("flinch");
  blitTo(IB, hero(hkey, hp, htail, hblink), hsx - HERO_OX, GROUND - 20 - hh + hsag - HERO_OY + 1);

  // Gem held in hands
  if (gp) {
    const [gx, gy] = gp;
    blitTo(IB, GEM, gx - 4, gy - 4);
    if (f >= FGET) {
      for (const sd of [-1, 1]) {
        const x0 = sd < 0 ? gx - 4 : gx + 3;
        px(x0, gy, M(28)); px(x0 + 1, gy, M(28)); px(x0, gy + 1, M(25)); px(x0 + 1, gy + 1, M(25));
        px(sd < 0 ? x0 - 1 : x0 + 2, gy, M(0)); px(sd < 0 ? x0 - 1 : x0 + 2, gy + 1, M(0));
        px(x0, gy - 1, M(0)); px(x0 + 1, gy - 1, M(0));
      }
    }
  }

  // Speech/Alert Bubbles
  if (f >= F(cues.question) && f < FLASH) {
    const ex = f >= LH2, b = ex ? BUBBLE : BUBBLE_Q, pop = f < (ex ? LH2 : F(cues.question)) + 2 ? 1 : 0;
    blitTo(IB, b, hsx + 9 + (ex ? 1 : 0), GROUND - 20 - b.h - 1 - pop);
  }
  if (f >= fStop && f < fStop + 16) {
    const b = f < fStop + 2 ? BUBBLE_S : BUBBLE;
    blitTo(IB, b, hsx + 9, GROUND - 20 - b.h - 1);
  }

  // 6) Foreground grass, 500 popup, fireflies
  const fgOff = Math.floor(cx * 1.4);
  for (const [fx, hgt] of FG) {
    const x0 = fx - fgOff + 40;
    if (x0 < -12 || x0 > W + 12) continue;
    for (let b = 0; b < 5; b++) {
      const bx = x0 + b * 2 - 4, bh = hgt - Math.abs(b - 2) * 3 + (b & 1);
      for (let j = 0; j < bh; j++) {
        const lean = Math.floor((j * (b - 2)) / 6);
        px(bx + lean, H - 1 - j, j > bh - 3 ? E.hM : E.hD);
        px(bx + lean + 1, H - 1 - j, E.hD);
      }
    }
  }
  if (f >= STOMP && f < STOMP + 30 && (f < STOMP + 20 || (f & 1))) {
    tinyNum(IB, "500", SLIME_X - 6 - cx, GROUND - 19 - heroH(STOMP) - 11 - Math.floor((f - STOMP) / 2), M(8), M(0));
  }
  if (f >= fLogo + 6) {
    const fireflies = simulateParticles({
      frame: Math.floor(f / 2) * 2,
      fps: cues.fps,
      spawners: FIREFLY_SPAWNERS,
      behaviors: FIREFLY_BEHAVIORS,
      sortBy: "none",
    });
    for (const q of fireflies) {
      if (q.opacity < 0.25) continue;
      const x = Math.round(q.position.x), y = Math.round(q.position.y);
      px(x, y, M(15));
      if (q.opacity > 0.65) {
        px(x - 1, y, M(13)); px(x + 1, y, M(13)); px(x, y - 1, M(13)); px(x, y + 1, M(13));
      }
    }
  }

  // 7) HUD (SCORE + Coin counter)
  if (f < fBoxO) {
    const [sc, cn] = scoreAt(f);
    drawHudText(IB, "SCORE", 16, 10, M(8), M(0));
    drawHudText(IB, String(sc).padStart(6, "0"), 16, 19, M(14), M(0));
    blitTo(IB, COIN[Math.floor(f / 3) & 3], 262, 8);
    drawHudText(IB, "X" + String(cn).padStart(2, "0"), 273, 10, M(8), M(0));
  }

  // 8) RPG Dialogue Box with CJK pixel glyphs ("神秘宝箱: 欢迎来到像素世界！")
  let boxH = 0;
  const fullH = 30;
  if (f >= fBoxO && f < fBoxC) boxH = f < fBoxO + 2 ? 10 : f < fBoxO + 4 ? 20 : fullH;
  else if (f >= fBoxC && f < fBoxC + 3) boxH = [20, 10, 4][f - fBoxC];
  if (boxH) {
    const x0 = 72, bw = 176, y0 = 99 - (boxH >> 1);
    rect(x0, y0, bw, boxH, M(0));
    rect(x0 + 1, y0 + 1, bw - 2, boxH - 2, M(8));
    rect(x0 + 2, y0 + 2, bw - 4, boxH - 4, M(3));
    rect(x0 + 3, y0 + 3, bw - 6, boxH - 6, M(2));
    for (let y = y0 + 3; y < y0 + Math.min(boxH - 3, 9); y++) {
      for (let x = x0 + 3; x < x0 + bw - 3; x++) if (bay(x, y) < 0.5 - (y - y0 - 3) * 0.08) px(x, y, M(3));
    }
    if (boxH === fullH) {
      const tx = 165;
      blitTo(IB, TAIL, tx - 3, y0 + boxH - 6);
      rect(tx - 3, y0 + boxH - 6, 13, 3, M(2));
      rect(tx, y0 + boxH - 3, 7, 3, M(2));
      const ty = y0 - 11;
      rect(82, ty, 58, 14, M(0));
      rect(83, ty + 1, 56, 12, M(26));
      rect(83, ty + 1, 56, 1, M(27));
      drawBitmapText(IB, "神秘宝箱", 87, ty + 2, 10, M(14), M(0), 1);
      const n = f < fType ? 0 : Math.min(9, Math.floor((f - fType) / 3) + 1);
      const talk = f >= fType && f < fType + 27 && Math.floor((f - fType) / 3) % 2 === 0;
      rect(x0 + 5, y0 + 5, 24, 20, M(1));
      blitTo(IB, talk ? CHEST_TALK : CHEST, x0 + 7, y0 + (talk ? 6 : 7));
      drawBitmapText(IB, "欢迎来到像素世界！", x0 + 34, y0 + 9, 12, M(8), M(1), 1, n);
      if (f >= fType + 27 && ((f >> 2) & 1) === 0) {
        const ax = x0 + bw - 14, ay = y0 + boxH - 9;
        for (let j = 0; j < 3; j++) for (let i = j; i < 5 - j; i++) px(ax + i, ay + j, M(14));
      }
    }
  }

  // 9) Chunky Extruded PIXEL QUEST Logo + gravity drop + squash + shine sweep + dust + glints
  if (f >= fLogo - 12) {
    const X = (W - LOGO.w) >> 1, Y = 16;
    const BOUNCE: Record<number, number> = { 0: 0, 1: -5, 2: -2, 3: 0 };
    const i = f - (fLogo - 12);
    const dy = f < fLogo ? Math.round(-128 * (1 - (i / 12) ** 2)) : (BOUNCE[Math.floor((f - fLogo) / 2)] ?? 0);
    const flash = f === fLogo ? M(8) : f === fLogo + 1 ? M(15) : 0;
    const shineS = f >= fShine && f < fShine + 12 ? -30 + (f - fShine) * 18 : -999;
    const SQT: Record<number, [number, number]> = { 0: [6, 6], 1: [3, 3], 2: [-4, -2], 3: [-4, -2] };
    const [SQ, SW] = SQT[f - fLogo] || [0, 0];
    const LHs = LOGO.h - SQ, LWs = LOGO.w + 2 * SW;
    for (let jj = 0; jj < LHs; jj++) {
      const j = Math.floor((jj * LOGO.h) / LHs), y = Y + dy + SQ + jj;
      if (y < 0 || y >= H) continue;
      for (let ii = 0; ii < LWs; ii++) {
        const ix = Math.floor((ii * LOGO.w) / LWs);
        let c = LOGO.d[j * LOGO.w + ix];
        if (!c) continue;
        if (LOGO.fill[j * LOGO.w + ix]) {
          if (flash) c = flash;
          const u = ix + j * 0.7;
          if (u >= shineS && u < shineS + 6) c = M(8);
          else if (u >= shineS + 9 && u < shineS + 11) c = M(15);
        }
        px(X - SW + ii, y, c);
      }
    }
    if (f >= fLogo && f < fLogo + 10) {
      const a = f - fLogo, yb = Y + LOGO.h - 2;
      for (const [ox, sd] of [[X + 6, -1], [X + LOGO.w - 6, 1]]) {
        const pcx = ox + sd * (3 + a * 2), r = 3 + a * 0.7, dens = 0.9 - a * 0.085;
        for (let y = Math.floor(yb - r); y <= yb + r; y++) {
          for (let x = Math.floor(pcx - r * 1.4); x <= pcx + r * 1.4; x++) {
            const d = Math.hypot((x - pcx) / 1.4, y - yb);
            if (d <= r && bay(x, y) < dens * (1 - (d / (r + 1)) * 0.5)) px(x, y, d < r * 0.5 && a < 5 ? M(15) : M(31));
          }
        }
      }
    }
    if (f >= fSub + 6) {
      const G: [number, number][] = [[X + 3, Y + 2], [X + LOGO.w - 26, Y + 38], [X + 58, Y + 1], [X + LOGO.w - 4, Y + 4], [X + 30, Y + 37]];
      const g = Math.floor((f - fSub) / 9) % G.length, a = (f - fSub) % 9;
      if (a < 6) { const s = SPARK[a < 2 ? 0 : a < 4 ? 2 : 1]; blitTo(IB, s, G[g][0] - (s.w >> 1), G[g][1] - (s.h >> 1)); }
    }
    if (f >= fLogo && f < fLogo + 9) {
      const a = f - fLogo, Yl = Y + dy;
      const EM: [number, number, number, number][] = [
        [X + 12, Yl + 64, -2, 1], [X + LOGO.w - 12, Yl + 64, 2, 1],
        [X - 2, Yl + 18, -3, -1], [X + LOGO.w + 2, Yl + 18, 3, -1],
        [X + 44, Yl - 2, -1, -2], [X + LOGO.w - 44, Yl - 2, 1, -2],
        [X - 2, Yl + 46, -3, 1], [X + LOGO.w + 2, Yl + 46, 3, 1],
      ];
      for (const [ex, ey, vx, vy] of EM) {
        const s = SPARK[a < 3 ? 2 : a < 6 ? 1 : 0];
        blitTo(IB, s, ex + vx * a - (s.w >> 1), ey + vy * a - (s.h >> 1));
      }
    }
  }

  // 10) Red Subtitle Ribbon ("像素冒险") + Blinking "PRESS START"
  if (f >= fSub) {
    const k = f - fSub, full = 88, rw = k < 1 ? 16 : k < 2 ? 40 : k < 3 ? 64 : full, rcx = 160, y0 = 88, rh = 16, x0 = rcx - (rw >> 1);
    if (rw === full) {
      for (const side of [-1, 1]) {
        const ex = side < 0 ? x0 - 10 : x0 + rw;
        rect(ex, y0 + 4, 10, rh, M(0));
        rect(ex + 1, y0 + 5, 8, rh - 2, M(26));
        for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - j; i++) px(side < 0 ? ex + i : ex + 9 - i, y0 + 6 + j + 3, M(0));
      }
    }
    rect(x0, y0, rw, rh, M(0));
    rect(x0 + 1, y0 + 1, rw - 2, rh - 2, M(27));
    rect(x0 + 1, y0 + 1, rw - 2, 1, M(12));
    rect(x0 + 1, y0 + rh - 2, rw - 2, 1, M(26));
    if (rw === full) {
      const str = "像素冒险";
      const n = Math.min(4, Math.floor(k / 3) + 1);
      const tw = bitmapTextW(str, 11, 5);
      drawBitmapText(IB, str, rcx - (tw >> 1), y0 + 3, 11, M(8), M(26), 5, n);
    }
  }

  if (f >= fPress && (f - fPress) % 24 < 12) {
    const s = "PRESS START";
    const sw = hudTextW(s), x = 160 - (sw >> 1), topY = 161;
    rect(x - 4, topY - 4, sw + 8, 13, M(0));
    rect(x - 3, topY - 3, sw + 6, 11, M(1));
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawHudText(IB, s, x + ox, topY + oy, M(0), 0);
    drawHudText(IB, s, x, topY, M(8), 0);
  }
}
