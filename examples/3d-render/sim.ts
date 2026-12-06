import { clamp, sstep as smooth } from "../shared/math";
import cues from "./cues.json";
export { smooth };
import events from "./out/events.json";

export const FPS = cues.fps; // 24
export const DURATION_FRAMES = Math.round(cues.duration * FPS); // 240
export const PILL_R = 0.094;
export const PILL_L = 0.4;
export const PITCH = 0.228;
export const BALL_R = 0.375;
export const G = 16.0;

// Exact word layout from common.py + glyphs.json (centred on x=0)
export const LETTER_CX = {
  s: -1.844216,
  o: -0.855622,
  f: 0.11542,
  t: 0.969156,
};
export const LETTER_H = {
  s: 1.007,
  o: 1.011,
  f: 1.426,
  t: 1.307,
};
export const LETTER_W = {
  s: 0.8164,
  o: 1.0107,
  f: 0.7813,
  t: 0.7764,
};
export const BALL_X = 1.87742;

export function expoOut(u: number, k = 7.2, soft = 0): number {
  let x = clamp(u, 0, 1);
  if (soft > 0) {
    x = (x < soft ? (x * x) / (2 * soft) : x - soft / 2) / (1 - soft / 2);
  }
  return 1 - Math.pow(1 - x, k);
}

export function expoOut2(u: number): number {
  const x = clamp(u, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function quartOut(u: number): number {
  const x = clamp(u, 0, 1);
  return 1 - Math.pow(1 - x, 4);
}

// ---------- Field Clock R(t): r2 crown hang (0.35x hold 6.48..6.70, catch-up by 7.8) ----------
const R_DT = 1 / 480;
const R_T0 = -1.0;
const R_N = Math.round((12.0 - R_T0) / R_DT) + 1;
const R_TABLE = new Float64Array(R_N);

{
  const wArr = new Float64Array(R_N);
  const hannArr = new Float64Array(R_N);
  let sumDeficit = 0;
  let sumHann = 0;
  for (let i = 0; i < R_N; i++) {
    const tt = R_T0 + i * R_DT;
    const plat = smooth(6.42, 6.48, tt) * (1 - smooth(6.7, 6.76, tt));
    const w = 1 - 0.65 * plat;
    wArr[i] = w;
    sumDeficit += 1 - w;
    if (tt > 6.76 && tt < 7.8) {
      const s = Math.sin(Math.PI * clamp((tt - 6.76) / 1.04, 0, 1));
      const h = s * s;
      hannArr[i] = h;
      sumHann += h;
    }
  }
  const scale = sumHann > 0 ? sumDeficit / sumHann : 0;
  for (let i = 0; i < R_N; i++) {
    wArr[i] += hannArr[i] * scale;
  }
  R_TABLE[0] = R_T0;
  for (let i = 1; i < R_N; i++) {
    R_TABLE[i] = R_TABLE[i - 1] + 0.5 * (wArr[i] + wArr[i - 1]) * R_DT;
  }
}

export function fieldClock(t: number): number {
  const idx = (t - R_T0) / R_DT;
  if (idx <= 0) return t;
  if (idx >= R_N - 1) return t;
  const i0 = Math.floor(idx);
  const f = idx - i0;
  return R_TABLE[i0] * (1 - f) + R_TABLE[i0 + 1] * f;
}

// ---------- 1-D Contact ODE (exact port of sim.py) ----------
function bedForce(z: number, v: number, A = 1.43, lam = 0.02, Cd = 85.0): number {
  const pen = -z;
  if (pen <= 0) return 0;
  const f = A * (Math.exp(Math.min(pen / lam, 30)) - 1) - Cd * v;
  return f > 0 ? f : 0;
}

function hermite(t: number, t0: number, t1: number, z0: number, z1: number, v0: number, v1: number): number {
  const u = clamp((t - t0) / (t1 - t0), 0, 1);
  const d = t1 - t0;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * z0 +
    (u3 - 2 * u2 + u) * d * v0 +
    (-2 * u3 + 3 * u2) * z1 +
    (u3 - u2) * d * v1
  );
}

type LetterKey = "s" | "o" | "f" | "t";
const LETTER_KEYS: LetterKey[] = ["s", "o", "f", "t"];

export interface LetterPose {
  z: number;
  squash: number;
  rot: [number, number, number];
  bend: [number, number];
}

export interface SimFrameState {
  t: number;
  fieldTime: number;
  camPos: [number, number, number];
  camRight: [number, number, number];
  camUp: [number, number, number];
  camFwd: [number, number, number];
  camFocal: number;
  ballPos: [number, number, number];
  ballZb: number;
  ballRoll: number;
  ballShadow: number;
  letters: Record<LetterKey, LetterPose>;
  plateScale: number;
  plateShakeY: number;
  plateOrigin: [number, number];
  openGrade: number;
}

interface PrecompLetter {
  z: Float64Array;
  s: Float64Array;
  rotX: Float64Array;
  rotY: Float64Array;
  rotZ: Float64Array;
  bendX: Float64Array;
  bendY: Float64Array;
}

const SIM_STEPS = 481; // 48 Hz table over 0..10s for smooth subframe interpolation
const SIM_DT = 10.0 / (SIM_STEPS - 1);

const preLetters: Record<LetterKey, PrecompLetter> = {} as any;
const preBallZb = new Float64Array(SIM_STEPS);

function initPhysicsTables() {
  const FALL_Z: Record<LetterKey, number> = { s: 1.8, o: 2.9, f: 2.9, t: 2.9 };
  const DROP_ROT: Record<LetterKey, [number, number, number]> = {
    s: [0, 0, 0],
    o: [-2 * Math.PI, 0, 0],
    f: [0, 0, Math.PI],
    t: [0, 0.55, 0],
  };

  const evHops = events.hops as Record<LetterKey, number>;
  const evLift = events.lift as Record<LetterKey, number[]>;
  const evContacts = events.letter_contacts as Record<LetterKey, [number, number][]>;
  const vh = (G * cues.hop_air) / 2;
  const vLift = 1.55;
  const ws = 2 * Math.PI * 3.3;
  const zs = 0.14;
  const beta = 0.56;

  for (let li = 0; li < LETTER_KEYS.length; li++) {
    const ch = LETTER_KEYS[li];
    const tLand = (cues.drops as Record<LetterKey, number>)[ch];
    const z0 = FALL_Z[ch];
    const t0 = tLand - Math.sqrt((2 * z0) / G);
    const hops: [number, number][] = [
      [evLift[ch][0], vLift],
      [evHops[ch], vh],
    ];

    const dt = 1 / 1200;
    const zArr = new Float64Array(SIM_STEPS);
    const sArr = new Float64Array(SIM_STEPS);
    const rX = new Float64Array(SIM_STEPS);
    const rY = new Float64Array(SIM_STEPS);
    const rZ = new Float64Array(SIM_STEPS);
    const bX = new Float64Array(SIM_STEPS);
    const bY = new Float64Array(SIM_STEPS);

    let z = z0;
    let v = 0;
    let s = 0;
    let sv = 0;
    let hopI = 0;
    let tCur = t0;
    let outIdx = 0;

    // Fill before release
    while (outIdx < SIM_STEPS && outIdx * SIM_DT < t0) {
      zArr[outIdx] = z0;
      sArr[outIdx] = 0;
      outIdx++;
    }

    while (outIdx < SIM_STEPS) {
      const targetT = outIdx * SIM_DT;
      while (tCur < targetT) {
        if (hopI < hops.length && tCur >= hops[hopI][0]) {
          v = hops[hopI][1];
          hopI++;
        }
        const f = bedForce(z, v, 1.43, 0.02, 47.0);
        const sa = -ws * ws * s - 2 * zs * ws * sv - beta * (z < 0 ? f - G : 0);
        v += (-G + f) * dt;
        z += v * dt;
        sv += sa * dt;
        s += sv * dt;
        tCur += dt;
      }
      zArr[outIdx] = z;
      sArr[outIdx] = s;
      outIdx++;
    }

    const cts = evContacts[ch];
    const c0t = cts[0][0];
    const dirXRaw = ch === "f" || ch === "t" ? 0.45 : -0.35;
    const dirYRaw = 0.9;
    const dirLen = Math.hypot(dirXRaw, dirYRaw);
    const dirX = dirXRaw / dirLen;
    const dirY = dirYRaw / dirLen;
    const drot = DROP_ROT[ch];

    for (let k = 0; k < SIM_STEPS; k++) {
      const tt = k * SIM_DT;
      // 1-frame pre-contact stretch
      let sq = sArr[k];
      if (tt < c0t) {
        const dtStr = (tt - (c0t - 1 / 24)) / 0.022;
        sq += 0.2 * Math.exp(-(dtStr * dtStr));
      }
      sArr[k] = clamp(sq, -0.42, 0.35);

      const u = clamp((tt - t0) / (tLand - t0), 0, 1);
      const decay = Math.pow(1 - u, 2.2);
      rX[k] = decay * drot[0];
      rY[k] = decay * drot[1];
      rZ[k] = decay * drot[2];

      let bx = 0;
      let by = 0;
      for (let ci = 0; ci < cts.length; ci++) {
        const tau = tt - cts[ci][0];
        if (tau > 0) {
          const amp = 0.045 * Math.min(cts[ci][1] / 8.0, 1.6);
          const osc = amp * Math.exp(-tau / 0.42) * Math.sin(2 * Math.PI * 2.7 * tau);
          bx += osc * dirX;
          by += osc * dirY;
        }
      }
      const idle = 0.012 * Math.sin(2 * Math.PI * 0.55 * tt + 1.3 * li) * smooth(7.6, 8.6, tt);
      by += idle;
      bX[k] = bx;
      bY[k] = by;
    }

    preLetters[ch] = { z: zArr, s: sArr, rotX: rX, rotY: rY, rotZ: rZ, bendX: bX, bendY: bY };
  }

  // Chrome ball track (exact port of sim.py lines 229-251)
  const TC = cues.ball_contact;
  const [HA, HB] = cues.hang;
  const TIN = cues.ball_enter;
  const dt = 1 / 1200;
  let z = 0;
  let v = -17.0;
  let tCur = TC;
  for (let k = 0; k < SIM_STEPS; k++) {
    const tt = k * SIM_DT;
    if (tt < TIN - 0.3) {
      preBallZb[k] = 20.0;
    } else if (tt < TIN) {
      preBallZb[k] = 3.6 - 9.5 * (tt - TIN);
    } else if (tt < HA) {
      preBallZb[k] = hermite(tt, TIN, HA, 3.6, 0.95, -9.5, -1.0);
    } else if (tt < HB) {
      preBallZb[k] = hermite(tt, HA, HB, 0.95, 0.8, -1.0, -1.4);
    } else if (tt < TC) {
      preBallZb[k] = hermite(tt, HB, TC, 0.8, 0.0, -1.4, -30.0);
    } else {
      while (tCur < tt) {
        const f = bedForce(z, v, 1.0, 0.033, 62.0);
        v += (-G + f) * dt;
        z += v * dt;
        tCur += dt;
      }
      preBallZb[k] = z;
    }
  }
}

initPhysicsTables();

function sampleArr(arr: Float64Array, t: number): number {
  const idx = clamp(t / SIM_DT, 0, SIM_STEPS - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(SIM_STEPS - 1, i0 + 1);
  const f = idx - i0;
  return arr[i0] * (1 - f) + arr[i1] * f;
}

// ---------- Exact 4-Pose Camera Choreography (sim.py lines 462-495) ----------
// [posX, posY, posZ, tgtX, tgtY, tgtZ, lens, roll]
const POSE0 = [-0.72, -2.75, 1.2, -1.72, 0.1, 0.42, 40, 0.03];
const POSE0b = [-0.78, -2.62, 1.14, -1.74, 0.1, 0.4, 40, 0.03];
const POSE1 = [-2.1, -7.2, 3.3, 0.0, 0.1, 0.45, 45, 0.0];
const POSE2 = [4.1, -4.3, 2.05, 0.4, 0.2, 0.42, 32, -0.035];
const POSE3 = [0.0, -9.9, 3.6, 0.0, 0.0, 0.3, 55, 0.0];

const CAM_MOVES: [number, number, number[], number, number][] = [
  [-0.1, cues.ping + 0.1, POSE0b, 1.6, 0.0],
  [cues.camA[0], cues.camA[1] + 0.9, POSE1, 5.2, 0.09],
  [cues.camB[0], cues.camB[1] + 0.35, POSE2, 3.2, 0.3],
  [cues.camC[0], cues.camC[1] + 0.5, POSE3, 4.2, 0.12],
];

function shadowStrength(t: number): number {
  if (t < 5.3) return 0;
  if (t < 5.5) return 0.22 * smooth(5.3, 5.5, t);
  if (t < 5.96) return 0.22 + 0.78 * smooth(5.5, 5.96, t);
  if (t < 6.1) return 1.0;
  if (t < 7.0) return 1.0 - 0.45 * smooth(6.1, 7.0, t);
  return 0.55;
}

export function evalSimFrame(t: number, frameIdx: number): SimFrameState {
  const v = POSE0.slice();
  for (let m = 0; m < CAM_MOVES.length; m++) {
    const [a, b, target, kk, sft] = CAM_MOVES[m];
    if (t >= a) {
      const e = expoOut((t - a) / (b - a), kk, sft);
      for (let j = 0; j < v.length; j++) {
        v[j] += (target[j] - v[j]) * e;
      }
    }
  }

  // Hero kick camera shake at t = 6.0
  const tau = t - cues.hero;
  if (tau > 0) {
    const kick = Math.exp(-tau / 0.16);
    v[2] += 0.025 * kick * Math.sin(2 * Math.PI * 7.5 * tau + 0.3);
    v[0] += 0.01 * kick * Math.sin(2 * Math.PI * 5.3 * tau + 1.1);
  }

  // Orthonormal camera basis (X right, Y forward, Z up)
  const fx = v[3] - v[0];
  const fy = v[4] - v[1];
  const fz = v[5] - v[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  const fwd: [number, number, number] = [fx / fl, fy / fl, fz / fl];
  // r = normalize(cross(fwd, up=(0,0,1))) = normalize(fy, -fx, 0)
  const rl = Math.hypot(fwd[1], -fwd[0]) || 1;
  let rx = fwd[1] / rl;
  let ry = -fwd[0] / rl;
  let rz = 0;
  // u = cross(r, fwd)
  let ux = ry * fwd[2] - rz * fwd[1];
  let uy = rz * fwd[0] - rx * fwd[2];
  let uz = rx * fwd[1] - ry * fwd[0];

  const roll = v[7];
  if (Math.abs(roll) > 1e-6) {
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const nrx = cr * rx + sr * ux;
    const nry = cr * ry + sr * uy;
    const nrz = cr * rz + sr * uz;
    const nux = -sr * rx + cr * ux;
    const nuy = -sr * ry + cr * uy;
    const nuz = -sr * rz + cr * uz;
    rx = nrx;
    ry = nry;
    rz = nrz;
    ux = nux;
    uy = nuy;
    uz = nuz;
  }

  // Horizontal-fit 36mm sensor -> vertical half-uv = 1 corresponds to 10.125 mm on 16:9
  const camFocal = v[6] / 10.125;

  const ballZb = sampleArr(preBallZb, t);
  const ballZ = ballZb + BALL_R;
  const ballRoll = -0.35 * smooth(cues.hero, cues.hero + 1.2, t);

  const letters = {} as Record<LetterKey, LetterPose>;
  for (const ch of LETTER_KEYS) {
    const pl = preLetters[ch];
    letters[ch] = {
      z: sampleArr(pl.z, t),
      squash: sampleArr(pl.s, t),
      rot: [sampleArr(pl.rotX, t), sampleArr(pl.rotY, t), sampleArr(pl.rotZ, t)],
      bend: [sampleArr(pl.bendX, t), sampleArr(pl.bendY, t)],
    };
  }

  // index.html plate transform: hero punch (frame 144) + end-hold creep (t > 8.4)
  const fh = Math.round(cues.hero * FPS);
  const df = frameIdx - fh;
  const pun = df >= 0 ? 0.035 * (1 - expoOut2(df / 6)) : 0;
  const shkArr = [2, -1.5, 1, -0.5];
  const plateShakeY = df >= 0 && df < shkArr.length ? shkArr[df] : 0;
  const tc = t - 8.4;
  const crp = tc <= 0 ? 0 : 0.0092 * (tc < 0.6 ? (tc * tc) / 1.2 : tc - 0.3);
  const plateScale = 1 + pun + crp;
  const plateOrigin: [number, number] = t >= 8.0 ? [960, 560] : [1280, 640];
  const openGrade = 1 - smooth(0.6, 0.9, t);

  return {
    t,
    fieldTime: fieldClock(t),
    camPos: [v[0], v[1], v[2]],
    camRight: [rx, ry, rz],
    camUp: [ux, uy, uz],
    camFwd: fwd,
    camFocal,
    ballPos: [BALL_X, 0, ballZ],
    ballZb,
    ballRoll,
    ballShadow: shadowStrength(t),
    letters,
    plateScale,
    plateShakeY,
    plateOrigin,
    openGrade,
  };
}
