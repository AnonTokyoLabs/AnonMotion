import {
  clamp,
  lerp,
  smooth,
  mulberry32,
  easeInOutSine as eInOutSine,
  easeOutExpo as eOutExpo,
  easeOutCubic as eOutCubic,
  easeInQuad as eInQuad,
  easeInQuart as eInQuart,
} from "../shared/math";
import cues from "./cues.json";

export { clamp, lerp, smooth, mulberry32, eInOutSine, eOutExpo, eOutCubic, eInQuad, eInQuart };

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const SHIFT = 75;
export const FOV_BASE = 50;
export const FPX = (H / 2) / Math.tan((FOV_BASE / 2) * (Math.PI / 180));
export const HORIZON = H / 2 + SHIFT;
export const SUN_D = 1150;
export const SUN_RPX = 250;
export const SUN_R = (SUN_RPX / FPX) * SUN_D;

export const CUES = cues;

export const hash1 = (n: number) => {
  const r = mulberry32((n * 2654435761) >>> 0);
  r();
  return r();
};

export const HIT = (tc: number) => Math.round(tc * FPS);
export const FS = HIT(CUES.slam);
export const FSTOP = HIT(CUES.stop);
export const FIG = HIT(CUES.ignite);
export const F9 = HIT(CUES.outro);
export const FDRAG = HIT(CUES.tape_rewind[0]);

export const KICKS: number[] = [];
for (let t = CUES.drop; t < CUES.outro + 1e-6; t += 60 / CUES.bpm) {
  KICKS.push(+t.toFixed(4));
}

export const STRIKE: [number, number][] = CUES.neon_strike.map(([tc, l]) => [HIT(tc), l]);

export function neonLevel(fr: number): number {
  if (fr < STRIKE[0][0]) return 0;
  let l = 1;
  for (const [f, v] of STRIKE) {
    if (fr >= f) l = v;
  }
  return l;
}

export const CRT_TABLE: Record<number, [number, number, number, number]> = {
  295: [1, 0.3, 0.25, 0],
  296: [1, 0.0019, 1, 0.03],
  297: [0.26, 0.0019, 1.1, 0.022],
  298: [0.0073, 0.013, 1.3, 0.036],
  299: [0.0055, 0.01, 0.35, 0.012],
};

// ---------- time remap (tape stutter) ----------
export function sceneTime(t: number): number {
  const fr = Math.round(t * FPS);
  if (fr < 30) return (Math.floor(fr / 2) * 2) / FPS;
  const r0 = Math.round(CUES.tape_rewind[0] * FPS);
  const r1 = Math.round(CUES.tape_rewind[1] * FPS);
  const s0 = Math.round(CUES.slam * FPS);
  if (fr >= r0 && fr < r1) return (r0 - 1 - (fr - r0)) / FPS;
  if (fr >= r1 && fr < s0) return (Math.floor(fr / 2) * 2) / FPS;
  const st = Math.round(CUES.stop * FPS);
  if (fr >= st) return CUES.stop + ((Math.floor(fr / 2) * 2 - st) / FPS) * 0.5;
  return fr >= s0 ? Math.max(t, CUES.slam) : t;
}

// ---------- camera path (precomputed from speed curve) ----------
export function speed(t: number): number {
  if (t < 1.0) return 18 + 4 * t;
  if (t < 2.0) return 22 + 26 * smooth(t - 1);
  if (t < 2.6) return 48;
  if (t < 3.8) return 48 + 13 * smooth((t - 2.6) / 1.2);
  if (t < CUES.slam) return 61 - 35 * smooth((t - 3.8) / 0.4);
  return 34 + 30 * Math.exp(-(t - CUES.slam) * 2.4);
}

const DT = 1 / 600;
const ZT: number[] = [];
{
  let z = 0;
  for (let i = 0; i <= Math.ceil(10.6 / DT); i++) {
    ZT.push(z);
    const t = i * DT;
    z -= 0.5 * (speed(t) + speed(t + DT)) * DT;
  }
}

export function camZ(t: number): number {
  const f = clamp(t, 0, 10.5) / DT;
  const i = Math.floor(f);
  const k = f - i;
  return lerp(ZT[i], ZT[Math.min(i + 1, ZT.length - 1)], k);
}

export const LANE = CUES.lane_change;
export const laneK = (ts: number) => eInOutSine((ts - LANE[0]) / (LANE[1] - LANE[0]));

export function carGap(ts: number): number {
  if (ts < CUES.slam) {
    return ts < 2.6
      ? lerp(15, 9.5, eInOutSine(ts / 2.6))
      : lerp(9.5, 7.0, smooth((ts - 2.6) / 1.2));
  }
  const u = ts - CUES.slam;
  return 7.0 + 8 * u + 260 * u * u;
}

export const carX = (ts: number) =>
  0.35 * Math.sin(Math.min(ts, CUES.slam) * 0.8 + 1.2) -
  2.5 * laneK(Math.min(ts, CUES.slam));

export const carZat = (ts: number) => camZ(ts) - carGap(ts);

export interface CamState {
  fr: number;
  ts: number;
  fi: number;
  S0: number;
  ig: number;
  uS: number;
  stepped: boolean;
  P: number;
  fov: number;
  tanHalfFov: number;
  pos: [number, number, number];
  rot: [number, number, number]; // rx, ry, rz (YXZ Euler)
  // Camera world basis vectors (columns of rotation matrix)
  right: [number, number, number];
  up: [number, number, number];
  fwd: [number, number, number]; // -Z axis (looking forward)
}

// YXZ Euler -> 3x3 basis matching Three.js Matrix4.makeRotationFromEuler(YXZ)
function yxzBasis(rx: number, ry: number, rz: number) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  // R = Ry * Rx * Rz
  const m11 = cy * cz + sy * sx * sz;
  const m12 = cz * sy * sx - cy * sz;
  const m13 = cx * sy;

  const m21 = cx * sz;
  const m22 = cx * cz;
  const m23 = -sx;

  const m31 = cy * sx * sz - sy * cz;
  const m32 = sy * sz + cy * cz * sx;
  const m33 = cx * cy;

  return {
    right: [m11, m21, m31] as [number, number, number],
    up: [m12, m22, m32] as [number, number, number],
    fwd: [-m13, -m23, -m33] as [number, number, number],
  };
}

export function poseCam(t: number): CamState {
  const fr = Math.round(t * FPS);
  const ts = sceneTime(t);
  const fi = Math.floor(t * FPS + 1e-4);
  const S0 = CUES.slam;
  const ig = CUES.ignite;
  const uS = Math.max(0, ts - S0);
  const stepped = fr < 30 || (fr >= FDRAG && fr < FS) || fr >= FSTOP;

  const tilt = eInOutSine((ts - CUES.tilt_up[0]) / (CUES.tilt_up[1] - CUES.tilt_up[0]));
  const [b0, b1] = CUES.build_ramp;
  const build = fr < FS ? eInQuad((ts - b0) / (b1 - b0)) : 0;
  const post = fr >= FS ? 0.82 + 0.18 * eOutCubic(uS / 0.5) : 0;
  const fovB = fr < FS ? lerp(50, 64, build) : lerp(64, 50, post);

  let P = 1;
  if (t >= ig) P *= 1 + 0.05 * eOutExpo((t - ig) / 0.8);
  P *= 1 + 0.066 * eInOutSine((t - 7.2) / 2.4);

  const fov = (2 * Math.atan(Math.tan(((fovB / 2) * Math.PI) / 180) / P) * 180) / Math.PI;
  const tanHalfFov = Math.tan(((fov / 2) * Math.PI) / 180);

  const camY =
    fr < FS
      ? lerp(lerp(2.4, 1.45, tilt), 1.1, build)
      : lerp(1.1, 1.45, post) + 0.4 * smooth(uS / 3) - 0.15 * eInOutSine((ts - 7.2) / 2.8);

  let roll =
    0.03 *
    Math.sin(ts * 1.25 + 0.6) *
    smooth((ts - 0.8) / 1.2) *
    (1 - 0.7 * smooth((ts - 4) / 1.5));

  CUES.palm_pass.forEach((tp, i) => {
    if (tp < S0) {
      const k = (ts - (tp - 0.2)) / 0.4;
      if (k > 0 && k < 1) {
        roll -= CUES.palm_side[i] * 0.026 * eInOutSine(k < 0.5 ? k * 2 : 2 - k * 2);
      }
    }
  });

  const lkc = clamp((ts - LANE[0] - 0.2) / (LANE[1] - LANE[0] + 0.05));
  const endD = eInOutSine((ts - CUES.end_dolly[0]) / (CUES.end_dolly[1] - CUES.end_dolly[0]));
  roll += 0.035 * Math.sin(Math.PI * lkc);

  const pos: [number, number, number] = [
    0.9 * Math.sin(ts * 0.55) - 2.5 * eInOutSine(lkc) + 1.0 * endD,
    camY + 0.05 * Math.sin(ts * 2.1),
    camZ(ts),
  ];
  const rot: [number, number, number] = [
    -0.3 * (1 - tilt),
    0.012 * Math.sin(ts * 0.4) + 0.011 * endD,
    roll,
  ];

  const basis = yxzBasis(rot[0], rot[1], rot[2]);

  return {
    fr,
    ts,
    fi,
    S0,
    ig,
    uS,
    stepped,
    P,
    fov,
    tanHalfFov,
    pos,
    rot,
    ...basis,
  };
}

// Project 3D world point (x, y, z) to 1920x1080 screen coordinates [sx, sy, depth]
// Exact match to Three.js PerspectiveCamera with setViewOffset(W, H, 0, -SHIFT, W, H)
export function projectPoint(
  cam: CamState,
  x: number,
  y: number,
  z: number
): [number, number, number] {
  const dx = x - cam.pos[0];
  const dy = y - cam.pos[1];
  const dz = z - cam.pos[2];

  const cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const cy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2]; // positive in front of camera

  if (cz <= 0.05) return [0, 0, cz];

  const f = (H * 0.5) / cam.tanHalfFov;
  const sx = W * 0.5 + (cx / cz) * f;
  // setViewOffset(W, H, 0, -SHIFT, W, H) shifts the optical center DOWN by SHIFT px
  const sy = H * 0.5 + SHIFT - (cy / cz) * f;
  return [sx, sy, cz];
}
