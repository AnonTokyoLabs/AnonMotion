// Pure TypeScript GPU 3D Raymarching Shader for 04-3d-render ('soft.')
// Uses `"use gpu"` helpers and automatic closure-captured uniforms.

import {
  shader,
  vec2,
  vec3,
  vec4,
  float,
  sin,
  cos,
  atan2,
  pow,
  exp,
  sqrt,
  inversesqrt,
  abs,
  floor,
  fract,
  mod,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  length,
  dot,
  normalize,
  reflect,
  type Vec2,
  type Vec3,
  type Vec4,
  type Float,
} from "@anonmotion/shader";

const PI = 3.14159265;
const PILL_R = 0.094;
const PILL_L = 0.40;
const PITCH = 0.228;
const ROW_DY = 0.197454;
const BALL_X = 1.87742;
const BALL_R = 0.375;

function hash21(p: Vec2): Float {
  "use gpu";
  let q = fract(p.mul(vec2(123.34, 456.21)));
  q = q.add(dot(q, q.add(45.32)));
  return fract(q.x * q.y);
}

function smin(a: Float, b: Float, k: Float): Float {
  "use gpu";
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

function rot2(p: Vec2, ang: Float): Vec2 {
  "use gpu";
  const c = cos(ang);
  const s = sin(ang);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

function invEulerXYZ(p: Vec3, r: Vec3): Vec3 {
  "use gpu";
  let q = p;
  if (abs(r.z) > 0.0001) {
    const xy = rot2(q.xy, -r.z);
    q = vec3(xy.x, xy.y, q.z);
  }
  if (abs(r.y) > 0.0001) {
    const xz = rot2(vec2(q.x, q.z), r.y);
    q = vec3(xz.x, q.y, xz.y);
  }
  if (abs(r.x) > 0.0001) {
    const yz = rot2(q.yz, -r.x);
    q = vec3(q.x, yz.x, yz.y);
  }
  return q;
}

function sdBox(p: Vec3, b: Vec3): Float {
  "use gpu";
  const q = abs(p).sub(b);
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

function sdSeg2D(p: Vec2, a: Vec2, b: Vec2): Float {
  "use gpu";
  const pa = p.sub(a);
  const ba = b.sub(a);
  const h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);
  return length(pa.sub(ba.mul(h)));
}

function sdArc2D(p: Vec2, cen: Vec2, rad: Float, midAng: Float, halfSw: Float): Float {
  "use gpu";
  let q = rot2(p.sub(cen), -midAng);
  q.y = abs(q.y);
  const sc = vec2(cos(halfSw), sin(halfSw));
  if (q.y * sc.x > q.x * sc.y) {
    return length(q.sub(sc.mul(rad)));
  }
  return abs(length(q) - rad);
}

function jellyLocal(p: Vec3, cx: Float, zBase: Float, hRef: Float, pose: Vec4, rotV: Vec3): Vec3 {
  "use gpu";
  const piv = vec3(cx, 0.0, zBase + hRef * 0.5);
  const q = invEulerXYZ(p.sub(piv), rotV).add(vec3(0.0, 0.0, hRef * 0.5));

  const sq = pose.y;
  const onep = max(1.0 + sq, 0.45);
  const zUn = q.z / onep;
  const hn = clamp(zUn / hRef, 0.0, 1.25);
  const kxy = inversesqrt(onep);
  const bul = 1.0 + 4.0 * hn * (1.0 - hn) * (-0.55 * sq);
  const kk = max(kxy * bul, 0.45);
  const bXY = vec2(pose.z, pose.w).mul(hn * hn);
  const xyUn = q.xy.sub(bXY).div(kk);
  return vec3(xyUn.x, xyUn.y, zUn);
}

function sdGlyphS(lp: Vec3): Float {
  "use gpu";
  const xz = vec2(lp.x, lp.z);
  const dTop = sdArc2D(xz, vec2(0.015, 0.72), 0.175, 2.38, 1.98);
  const dBot = sdArc2D(xz, vec2(-0.015, 0.30), 0.185, -0.75, 2.00);
  const dMid = sdSeg2D(xz, vec2(-0.055, 0.555), vec2(0.055, 0.475));
  const d2 = smin(smin(dTop, dBot, 0.045), dMid, 0.045);
  return length(vec2(d2, lp.y * 0.72)) - 0.122;
}

function sdGlyphO(lp: Vec3): Float {
  "use gpu";
  const q = vec2(lp.x / 0.335, (lp.z - 0.505) / 0.345);
  const dRing = abs(length(q) - 1.0) * 0.34;
  return length(vec2(dRing, lp.y * 0.80)) - 0.165;
}

function sdGlyphF(lp: Vec3): Float {
  "use gpu";
  const xz = vec2(lp.x, lp.z);
  const dStem = sdSeg2D(xz, vec2(-0.08, 0.135), vec2(-0.08, 1.07));
  const dHook = sdArc2D(xz, vec2(0.12, 1.07), 0.20, 2.05, 1.12);
  const dBar = sdSeg2D(xz, vec2(-0.26, 0.84), vec2(0.22, 0.84));
  const d2 = smin(smin(dStem, dHook, 0.03), dBar, 0.035);
  return length(vec2(d2, lp.y * 0.72)) - 0.132;
}

function sdGlyphT(lp: Vec3): Float {
  "use gpu";
  const xz = vec2(lp.x, lp.z);
  const dStem = sdSeg2D(xz, vec2(-0.08, 0.34), vec2(-0.08, 1.16));
  const dFoot = sdArc2D(xz, vec2(0.12, 0.34), 0.20, -2.05, 1.12);
  const dBar = sdSeg2D(xz, vec2(-0.26, 0.84), vec2(0.22, 0.84));
  const d2 = smin(smin(dStem, dFoot, 0.03), dBar, 0.035);
  return length(vec2(d2, lp.y * 0.72)) - 0.132;
}

function evalSweep(xy: Vec2, tf: Float): Vec2 {
  "use gpu";
  const u0 = dot(xy.sub(vec2(-1.8, 0.2)), vec2(0.34, -0.94)) - 3.4 * (tf - 0.12);
  const q0 = -(u0 * u0);
  const s0 = exp(q0 * 1.5625);
  const t0 = exp(q0 * 1.9290123);

  const u1 = dot(xy, vec2(0.9709, 0.2395)) - 7.28 * (tf - 3.61);
  const q1 = -(u1 * u1);
  const s1 = exp(q1 * 1.7777778);
  const t1 = exp(q1 * 2.1947874);

  const tauP = tf - 0.50;
  let s2 = 0.0;
  let t2 = 0.0;
  if (tauP > 0.0) {
    const rP = length(xy.sub(vec2(-1.81, 0.0)));
    const u2 = rP - 3.0 * tauP;
    const q2 = -(u2 * u2);
    const env = exp(-tauP * 0.9090909) * clamp(rP * 1.25, 0.0, 1.0);
    s2 = exp(q2 * 1.5625) * env;
    t2 = exp(q2 * 1.9290123) * env;
  }

  const u3 = -(xy.y - 3.0) - 1.2 * (tf - 9.3);
  const q3 = -(u3 * u3);
  const s3 = exp(q3 * 0.8264463);
  const t3 = exp(q3 * 1.0203041);

  const h = 0.26 * s0 + 0.10 * s1 + 0.30 * s2 + 0.06 * s3;
  const fx = clamp(1.0 * t0 + 0.55 * t1 + 0.85 * t2 + 0.19 * t3, 0.0, 1.0);
  return vec2(h, fx);
}

function evalRipple(r: Float, tau: Float, spd: Float, lam: Float, amp: Float, dec: Float): Float {
  "use gpu";
  if (tau <= 0.0) return 0.0;
  const rho = r - spd * tau;
  const env = exp(-(rho * rho) / (1.21 * lam * lam) - tau / dec) * inversesqrt(1.0 + r * 1.6666667);
  return amp * env * cos((6.2831853 * rho) / lam);
}

function sampleStudioEnv(rd: Vec3): Vec3 {
  "use gpu";
  const skyT = smoothstep(-0.18, 0.65, rd.z);
  let col = mix(vec3(0.58, 0.50, 0.62), vec3(0.98, 0.94, 0.97), skyT);

  const keyDir = normalize(vec3(-0.55, -0.25, 0.80));
  const softbox = smoothstep(0.76, 0.94, dot(rd, keyDir));
  col = mix(col, vec3(1.0, 0.98, 0.97), softbox * 0.72);

  const rimDir = normalize(vec3(0.18, 0.84, 0.51));
  const rimBox = pow(max(dot(rd, rimDir), 0.0), 8.0);
  col = col.add(vec3(1.0, 0.85, 0.93).mul(rimBox * 0.45));

  const flagHoriz =
    smoothstep(-0.20, 0.35, -rd.y) * smoothstep(-0.65, -0.05, rd.x) * (1.0 - smoothstep(0.30, 0.72, rd.x));
  const flagVert = smoothstep(0.04, 0.24, rd.z) * (1.0 - smoothstep(0.48, 0.68, rd.z));
  col = mix(col, vec3(0.24, 0.14, 0.28), flagHoriz * flagVert * 0.78);

  const stripAz = abs(atan2(rd.y, rd.x) + 0.62);
  const stripEl = smoothstep(-0.10, 0.15, rd.z) * (1.0 - smoothstep(0.50, 0.75, rd.z));
  const stripMask = smoothstep(0.10, 0.025, stripAz) * stripEl;
  col = col.add(vec3(1.0, 0.43, 0.68).mul(stripMask * 1.85));

  return col;
}

export interface Soft3DShaderInput {
  time: number;
  fieldTime: number;
  frameIdx: number;
  camPos: readonly number[];
  camRight: readonly number[];
  camUp: readonly number[];
  camFwd: readonly number[];
  camFocal: number;
  plateScale: number;
  plateShakeY: number;
  plateOrigin: readonly number[];
  openGrade: number;
  ballPos: readonly number[];
  ballZb: number;
  ballShadow: number;
  letS: readonly number[];
  letSRot: readonly number[];
  letO: readonly number[];
  letORot: readonly number[];
  letF: readonly number[];
  letFRot: readonly number[];
  letT: readonly number[];
  letTRot: readonly number[];
}

export function soft3DShader(p: Soft3DShaderInput) {
  const u = {
    Time: p.time,
    FieldTime: p.fieldTime,
    FrameIdx: p.frameIdx,
    CamPos: vec3(p.camPos),
    CamRight: vec3(p.camRight),
    CamUp: vec3(p.camUp),
    CamFwd: vec3(p.camFwd),
    CamFocal: p.camFocal,
    PlateScale: p.plateScale,
    PlateShakeY: p.plateShakeY,
    PlateOrigin: vec2(p.plateOrigin),
    OpenGrade: p.openGrade,
    BallPos: vec3(p.ballPos),
    BallZb: p.ballZb,
    BallShadow: p.ballShadow,
    LetS: vec4(p.letS),
    LetSRot: vec3(p.letSRot),
    LetO: vec4(p.letO),
    LetORot: vec3(p.letORot),
    LetF: vec4(p.letF),
    LetFRot: vec3(p.letFRot),
    LetT: vec4(p.letT),
    LetTRot: vec3(p.letTRot),
  };

  function evalCapsuleCell(pos: Vec3, gx: Float, gy: Float): Vec3 {
    "use gpu";
    const cx = gx * PITCH + mod(abs(gy), 2.0) * 0.5 * PITCH;
    const cy = gy * ROW_DY;
    if (cx < -12.6 || cx > 9.7 || cy < -7.7 || cy > 12.7) return vec3(99.0, 1.0, 0.0);
    if (abs(pos.x - cx) > 0.72 || abs(pos.y - cy) > 0.72) return vec3(99.0, 1.0, 0.0);

    const cellID = vec2(gx, gy);
    const rnd1 = hash21(cellID.mul(1.37).add(vec2(7.1, 3.9)));
    const rnd2 = hash21(cellID.mul(2.13).add(vec2(19.4, 11.2)));
    const rnd3 = hash21(cellID.mul(3.71).add(vec2(5.3, 27.8)));
    const spinPhi = rnd1 * 2.0 * PI;
    const jitS = 1.0 + 0.06 * (2.0 * rnd2 - 1.0);

    const xy = vec2(cx, cy);
    const sw = evalSweep(xy, u.FieldTime);
    let dz = sw.x;
    const fx = sw.y;

    const rb0 = length(xy.sub(vec2(BALL_X, 0.0)));
    dz += evalRipple(rb0, u.FieldTime - 5.975, 4.4, 1.15, 0.16, 1.1);
    if (u.Time > 0.50) {
      dz += evalRipple(length(xy.sub(vec2(-1.844, 0.0))), u.Time - 0.50, 3.4, 0.95, 0.08, 0.85);
      dz += evalRipple(length(xy.sub(vec2(-0.856, 0.0))), u.Time - 1.50, 3.4, 0.95, 0.08, 0.85);
      dz += evalRipple(length(xy.sub(vec2(0.115, 0.0))), u.Time - 2.00, 3.4, 0.95, 0.08, 0.85);
      dz += evalRipple(length(xy.sub(vec2(0.969, 0.0))), u.Time - 2.50, 3.4, 0.95, 0.08, 0.85);
    }

    if (u.Time >= 5.0 && u.Time < 6.08) {
      const aTrem = smoothstep(5.0, 5.9, u.Time) * (1.0 - smoothstep(6.0, 6.04, u.Time));
      const nearB = exp(-(rb0 * rb0) / (1.05 * 1.05));
      dz += aTrem * nearB * 0.018 * sin(2.0 * PI * 17.0 * u.Time + rnd3 * 62.8);

      const ne = smoothstep(5.25, 5.97, u.Time) * (1.0 - smoothstep(6.0, 6.05, u.Time));
      dz +=
        -0.11 * ne * exp(-(rb0 * rb0) / (0.48 * 0.48)) +
        0.05 * ne * exp(-((rb0 - 0.64) * (rb0 - 0.64)) / (0.22 * 0.22));
    }

    let spin = 0.0;
    let flareX = 0.0;
    let flareY = 0.0;
    if (u.FieldTime >= 5.96) {
      const rr = max(rb0 - BALL_R, 0.0);
      let tLaunch = 5.975 + rr / 5.0;
      const vRidge = (2.55 - 0.45 * smoothstep(3.0, 9.0, rr)) * (0.96 + 0.08 * rnd2);
      const ux = (cx - BALL_X) / max(rb0, 0.001);
      const uy = cy / max(rb0, 0.001);
      const frontDot = ux * 0.459 - uy * 0.888;
      const fDir = 1.0 - 0.5 * smoothstep(-0.1, 0.75, frontDot);
      let v0 = max(8.0 * exp(-rr / 2.4) * (0.85 + 0.30 * rnd1) * fDir, vRidge);
      const vCap = 4.38;
      v0 = min(v0, vCap + 99.0 * (1.0 - smoothstep(0.05, 0.45, frontDot)));
      const nearWord = smoothstep(0.15, 0.55, abs(cy));
      if (cx > -2.3 && cx < 1.4) {
        v0 = mix(vRidge, v0, nearWord);
      }
      if (rb0 < BALL_R + 0.13) {
        tLaunch = 6.26;
        v0 = 1.55;
      }
      const tAir = (2.0 * v0) / 16.0;
      let kSpin = 1.0;
      if (v0 > 4.2) kSpin = 3.0;
      const tau = u.FieldTime - tLaunch;
      if (tau > 0.0 && tau < tAir) {
        dz += v0 * tau - 8.0 * tau * tau;
        spin = kSpin * PI * (tau / tAir);
        const flAmt = 0.17 * pow(clamp((v0 - 2.6) / 4.6, 0.0, 1.0), 1.3) * fDir * sin((PI * tau) / tAir);
        flareX = flAmt * ux;
        flareY = flAmt * uy;
      } else if (tau >= tAir) {
        spin = kSpin * PI;
        const tau2 = tau - tAir;
        const v1 = 0.22 * v0;
        const t1 = (2.0 * v1) / 16.0;
        if (tau2 < t1) dz += v1 * tau2 - 8.0 * tau2 * tau2;
      }
    }

    if (rb0 < BALL_R + 0.42) {
      if (rb0 < BALL_R + PILL_R * 0.7) {
        const rrC = min(rb0, BALL_R * 0.995);
        const surf = u.BallPos.z - sqrt(max(BALL_R * BALL_R - rrC * rrC, 0.0));
        dz = min(dz, surf - 0.004);
      } else {
        const penb = max(-u.BallZb, 0.0);
        const rim = exp(-max(rb0 - BALL_R, 0.0) / 0.13);
        dz += 0.6 * penb * rim;
      }
    }

    if (abs(cy) < 0.34) {
      if (abs(cx + 1.844) < 0.42 && u.LetS.x < 0.02) dz = min(dz, u.LetS.x - 0.004);
      else if (abs(cx + 0.856) < 0.48 && u.LetO.x < 0.02) dz = min(dz, u.LetO.x - 0.004);
      else if (abs(cx - 0.115) < 0.38 && u.LetF.x < 0.02) dz = min(dz, u.LetF.x - 0.004);
      else if (abs(cx - 0.969) < 0.38 && u.LetT.x < 0.02) dz = min(dz, u.LetT.x - 0.004);
    }

    let edge =
      (1.0 - smoothstep(8.0, 12.5, cy)) *
      (1.0 - smoothstep(7.8, 9.6, cx)) *
      (1.0 - smoothstep(10.7, 12.5, -cx));
    edge = pow(max(edge, 0.0), 0.8);
    const sc = jitS * (0.8 + 0.2 * edge) * (1.0 + 0.25 * sw.x);
    dz -= (1.0 - edge) * (PILL_L * 1.1);

    let isStray = 0.0;
    if (cy < -3.4 && rnd3 < 0.028) isStray = 1.0;

    let pillCenZ = dz - PILL_L * 0.5 * sc;
    if (isStray > 0.5) {
      pillCenZ = dz + 0.04 + PILL_R * sc;
      spin += PI * 0.5;
    }

    let lp = pos.sub(vec3(cx + flareX, cy + flareY, pillCenZ));
    if (abs(spin) > 0.001) {
      const aXY = rot2(lp.xy, -spinPhi);
      const rYZ = rot2(vec2(aXY.y, lp.z), -spin);
      const bXY = rot2(vec2(aXY.x, rYZ.x), spinPhi);
      lp = vec3(bXY.x, bXY.y, rYZ.y);
    }
    const tAng = 0.065 * (2.0 * rnd1 - 1.0);
    const tYZ = rot2(lp.yz, tAng);
    lp = vec3(lp.x, tYZ.x, tYZ.y);

    const halfCore = (PILL_L * 0.5 - PILL_R) * sc;
    let rad = PILL_R * sc;
    let matPart = 1.0;
    if (lp.z < 0.015) {
      matPart = 2.0;
      rad *= 0.955;
    }
    const clZ = clamp(lp.z, -halfCore, halfCore);
    const d = length(lp.sub(vec3(0.0, 0.0, clZ))) - rad;
    return vec3(d, matPart, fx);
  }

  function sceneMap(pos: Vec3, includePills: Float): Vec3 {
    "use gpu";
    let dCyc = 0.0;
    if (pos.y < 14.5) dCyc = pos.z + PILL_L;
    else if (pos.z < 4.6) dCyc = 5.0 - length(vec2(pos.y - 14.5, pos.z - 4.6));
    else dCyc = 19.5 - pos.y;
    let res = vec3(dCyc, 0.0, 0.0);

    const dBall = length(pos.sub(u.BallPos)) - BALL_R;
    if (dBall < res.x) res = vec3(dBall, 5.0, 0.0);

    const dWordBox = sdBox(pos.sub(vec3(-0.45, 0.0, 1.5)), vec3(2.35, 0.72, 2.9));
    if (dWordBox < 0.06) {
      const dsBox = sdBox(pos.sub(vec3(-1.8442, 0.0, u.LetS.x + 0.55)), vec3(0.58, 0.42, 0.72));
      if (dsBox < res.x) {
        if (dsBox < 0.06) {
          const dS = sdGlyphS(jellyLocal(pos, -1.8442, u.LetS.x, 1.007, u.LetS, u.LetSRot)) * 0.85;
          if (dS < res.x) res = vec3(dS, 4.0, 0.0);
        } else {
          res.x = min(res.x, dsBox);
        }
      }
      const doBox = sdBox(pos.sub(vec3(-0.8556, 0.0, u.LetO.x + 0.55)), vec3(0.66, 0.42, 0.72));
      if (doBox < res.x) {
        if (doBox < 0.06) {
          const dO = sdGlyphO(jellyLocal(pos, -0.8556, u.LetO.x, 1.011, u.LetO, u.LetORot)) * 0.85;
          if (dO < res.x) res = vec3(dO, 4.0, 0.0);
        } else {
          res.x = min(res.x, doBox);
        }
      }
      const dfBox = sdBox(pos.sub(vec3(0.1154, 0.0, u.LetF.x + 0.75)), vec3(0.56, 0.42, 0.92));
      if (dfBox < res.x) {
        if (dfBox < 0.06) {
          const dF = sdGlyphF(jellyLocal(pos, 0.1154, u.LetF.x, 1.426, u.LetF, u.LetFRot)) * 0.85;
          if (dF < res.x) res = vec3(dF, 4.0, 0.0);
        } else {
          res.x = min(res.x, dfBox);
        }
      }
      const dtBox = sdBox(pos.sub(vec3(0.9692, 0.0, u.LetT.x + 0.70)), vec3(0.56, 0.42, 0.86));
      if (dtBox < res.x) {
        if (dtBox < 0.06) {
          const dT = sdGlyphT(jellyLocal(pos, 0.9692, u.LetT.x, 1.307, u.LetT, u.LetTRot)) * 0.85;
          if (dT < res.x) res = vec3(dT, 4.0, 0.0);
        } else {
          res.x = min(res.x, dtBox);
        }
      }
    } else {
      res.x = min(res.x, dWordBox);
    }

    if (includePills > 0.5) {
      let maxZ = 0.46;
      if (u.FieldTime >= 5.95) {
        const rb = length(vec2(pos.x - BALL_X, pos.y));
        maxZ = rb < 5.5 ? 2.25 : 0.68;
      }
      if (pos.x > -13.0 && pos.x < 10.2 && pos.y > -8.1 && pos.y < 13.1) {
        if (pos.z < maxZ + 0.04 && pos.z > -0.65) {
          // Before impact (FieldTime < 5.96) and above the stray-pill strip (y > -3.1),
          // upright capsules sit strictly inside their 2x2 enclosing hex neighborhood
          // (4 cells instead of 9 -> 2.25x fewer capsule evaluations per raymarch step).
          let nGrid = 3;
          let gyStart = floor(pos.y / ROW_DY + 0.5) - 1.0;
          if (u.FieldTime < 5.96 && pos.y > -3.1) {
            nGrid = 2;
            gyStart = floor(pos.y / ROW_DY);
          }
          for (let dy = 0; dy < 3; dy++) {
            if (dy < nGrid) {
              const gy = gyStart + float(dy);
              const xShift = mod(abs(gy), 2.0) * 0.5 * PITCH;
              let gxStart = floor((pos.x - xShift) / PITCH + 0.5) - 1.0;
              if (nGrid == 2) gxStart = floor((pos.x - xShift) / PITCH);
              for (let dx = 0; dx < 3; dx++) {
                if (dx < nGrid) {
                  const cRes = evalCapsuleCell(pos, gxStart + float(dx), gy);
                  if (cRes.x < res.x) res = cRes;
                }
              }
            }
          }
        } else if (pos.z >= maxZ + 0.04) {
          res.x = min(res.x, pos.z - maxZ + 0.01);
        }
      }
    }

    return res;
  }

  function calcNormal(pos: Vec3, includePills: Float): Vec3 {
    "use gpu";
    // 4-tap tetrahedron gradient (33% fewer sceneMap evaluations than 6-tap central diff).
    const e = 0.0024;
    const k1 = vec3(1.0, -1.0, -1.0);
    const k2 = vec3(-1.0, -1.0, 1.0);
    const k3 = vec3(-1.0, 1.0, -1.0);
    const k4 = vec3(1.0, 1.0, 1.0);
    return normalize(
      k1.mul(sceneMap(pos.add(k1.mul(e)), includePills).x)
        .add(k2.mul(sceneMap(pos.add(k2.mul(e)), includePills).x))
        .add(k3.mul(sceneMap(pos.add(k3.mul(e)), includePills).x))
        .add(k4.mul(sceneMap(pos.add(k4.mul(e)), includePills).x)),
    );
  }

  function letterBallDist(pos: Vec3): Float {
    "use gpu";
    let d = length(pos.sub(u.BallPos)) - BALL_R;
    if (pos.x > -2.75 && pos.x < 1.75 && abs(pos.y) < 0.85 && pos.z > -0.45 && pos.z < 4.8) {
      if (abs(pos.x + 1.8442) < 0.78 && pos.z > u.LetS.x - 0.35 && pos.z < u.LetS.x + 1.55) {
        d = min(d, sdGlyphS(jellyLocal(pos, -1.8442, u.LetS.x, 1.007, u.LetS, u.LetSRot)) * 0.85);
      }
      if (abs(pos.x + 0.8556) < 0.85 && pos.z > u.LetO.x - 0.35 && pos.z < u.LetO.x + 1.55) {
        d = min(d, sdGlyphO(jellyLocal(pos, -0.8556, u.LetO.x, 1.011, u.LetO, u.LetORot)) * 0.85);
      }
      if (abs(pos.x - 0.1154) < 0.78 && pos.z > u.LetF.x - 0.35 && pos.z < u.LetF.x + 1.90) {
        d = min(d, sdGlyphF(jellyLocal(pos, 0.1154, u.LetF.x, 1.426, u.LetF, u.LetFRot)) * 0.85);
      }
      if (abs(pos.x - 0.9692) < 0.78 && pos.z > u.LetT.x - 0.35 && pos.z < u.LetT.x + 1.80) {
        d = min(d, sdGlyphT(jellyLocal(pos, 0.9692, u.LetT.x, 1.307, u.LetT, u.LetTRot)) * 0.85);
      }
    }
    return d;
  }

  function softShadow(ro: Vec3, rd: Vec3, tMin: Float, tMax: Float, k: Float): Float {
    "use gpu";
    let res = 1.0;
    let t = tMin;
    for (let i = 0; i < 16; i++) {
      const h = letterBallDist(ro.add(rd.mul(t)));
      res = min(res, (k * h) / t);
      t += clamp(h, 0.05, 0.35);
      if (res < 0.02 || t > tMax) break;
    }
    return clamp(res, 0.0, 1.0);
  }

  function applyGrade(col: Vec3): Vec3 {
    "use gpu";
    let c = clamp(col, 0.0, 1.0);
    if (u.OpenGrade > 0.001) {
      c = mix(c, pow(c, vec3(1.26)), u.OpenGrade * 0.52);
    }
    const sCurve = c.mul(c).mul(vec3(3.0).sub(c.mul(2.0)));
    c = mix(c, sCurve, 0.18);
    const lum = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(lum), c, 1.08);
    return clamp(c, 0.0, 1.0);
  }

  function shadeHit(pos: Vec3, n: Vec3, rd: Vec3, matID: Float, extra: Float): Vec3 {
    "use gpu";
    const keyDir = normalize(vec3(-7.0, 1.0, 7.0).sub(pos));
    const rimDir = normalize(vec3(1.5, 7.0, 4.2).sub(pos));
    const fillDir = normalize(vec3(6.5, -9.0, 3.0).sub(pos));

    const diffK = max(dot(n, keyDir), 0.0);
    const diffR = max(dot(n, rimDir), 0.0);
    const diffF = max(dot(n, fillDir), 0.0);
    const nDotV = max(dot(n, rd.neg()), 0.0);
    const fres = pow(1.0 - nDotV, 4.0);

    const shd = softShadow(pos.add(n.mul(0.025)), keyDir, 0.06, 6.0, 6.5);
    const ao1 = clamp(letterBallDist(pos.add(n.mul(0.24))) / 0.24, 0.0, 1.0);
    let aoPill = 1.0;
    if (matID < 3.5) aoPill = clamp((pos.z + 0.36) / 0.38, 0.45, 1.0);
    const ao = mix(0.52, 1.0, 0.65 * ao1 + 0.35 * aoPill);

    let ballShd = 1.0;
    if (u.BallShadow > 0.01 && matID < 3.5) {
      const dB = length(pos.xy.sub(vec2(BALL_X, 0.0)));
      const radB = mix(0.85, 0.42, clamp(1.0 - u.BallZb / 3.0, 0.0, 1.0));
      const spot = smoothstep(radB * 1.25, radB * 0.35, dB);
      ballShd = 1.0 - 0.58 * u.BallShadow * spot;
    }

    if (matID < 0.5) {
      let base = vec3(0.945, 0.894, 0.925);
      const dCrater = length(pos.xy.sub(vec2(BALL_X, 0.0)));
      const craterMask = (1.0 - smoothstep(1.8, 3.2, dCrater)) * (1.0 - smoothstep(0.2, 0.6, pos.z));
      base = mix(base, vec3(0.506, 0.475, 0.443), craterMask);

      const emY = smoothstep(5.5, 15.0, pos.y);
      const emZ = mix(1.0, 0.72, smoothstep(0.0, 12.0, pos.z));
      const emissive = vec3(0.957, 0.902, 0.941).mul(emY * emZ * 0.48);

      return base.mul((0.46 * ao + 0.44 * diffK * shd + 0.12 * diffF + 0.10 * diffR) * ballShd).add(emissive);
    }

    if (matID < 3.0) {
      const capCol = vec3(0.922, 0.863, 0.804);
      const bodyCol = vec3(0.776, 0.725, 0.953);
      let base = matID > 1.5 ? bodyCol : capCol;
      base = mix(base, vec3(1.0, 0.435, 0.682), extra * 0.92);

      const reflDir = reflect(rd, n);
      const envRefl = sampleStudioEnv(reflDir);
      const specK = pow(max(dot(reflDir, keyDir), 0.0), 48.0) * shd;
      const specR = pow(max(dot(reflDir, rimDir), 0.0), 32.0);

      const diffuse = base.mul((0.42 * ao + 0.50 * diffK * shd + 0.14 * diffF + 0.16 * diffR) * ballShd);
      const coat = envRefl.mul(0.06 + 0.26 * fres)
        .add(vec3(1.0, 0.96, 0.94).mul(specK * 0.52))
        .add(vec3(1.0, 0.82, 0.90).mul(specR * 0.28));
      return diffuse.add(coat);
    }

    if (matID < 4.5) {
      const base = vec3(1.0, 0.353, 0.651);
      const wrapK = clamp((dot(n, keyDir) + 0.55) / 1.55, 0.0, 1.0);
      const wrapR = clamp((dot(n, rimDir) + 0.65) / 1.65, 0.0, 1.0);
      const sssCol = vec3(1.0, 0.44, 0.70).mul(0.34 * wrapK + 0.42 * wrapR + 0.28 * fres);

      const reflDir = reflect(rd, n);
      const envRefl = sampleStudioEnv(reflDir);
      const specK = pow(max(dot(reflDir, keyDir), 0.0), 64.0);
      const specR = pow(max(dot(reflDir, rimDir), 0.0), 40.0);

      const diffuse = base.mul(0.34 * ao + 0.56 * diffK * (0.35 + 0.65 * shd) + 0.18 * diffF);
      const coat = envRefl.mul(0.05 + 0.22 * fres)
        .add(vec3(1.0, 0.97, 0.99).mul(specK * 0.62))
        .add(vec3(1.0, 0.86, 0.94).mul(specR * 0.38));
      return diffuse.add(sssCol.mul(0.58)).add(coat);
    }

    const reflDir = reflect(rd, n);
    let envCol = sampleStudioEnv(reflDir);

    if (reflDir.z < 0.05) {
      const bedTint = u.FieldTime >= 6.15 ? vec3(0.68, 0.63, 0.84) : vec3(0.84, 0.78, 0.72);
      const downW = smoothstep(0.05, -0.30, reflDir.z);
      const groundAO = mix(0.95, 0.52, smoothstep(0.0, -0.85, reflDir.z));
      envCol = mix(envCol, bedTint.mul(groundAO), downW * 0.82);
    }

    let rt = 0.04;
    let hitLetter = 0.0;
    for (let i = 0; i < 22; i++) {
      const rp = pos.add(n.mul(0.02)).add(reflDir.mul(rt));
      const rh = sceneMap(rp, 0.0);
      if (rh.x < 0.006) {
        if (rh.y > 3.5 && rh.y < 4.5) hitLetter = 1.0;
        break;
      }
      rt += max(rh.x, 0.01);
      if (rt > 3.5) break;
    }
    if (hitLetter > 0.5) {
      envCol = mix(envCol, vec3(0.98, 0.34, 0.64), smoothstep(3.5, 0.6, rt) * 0.90);
    }

    const specK = pow(max(dot(reflDir, keyDir), 0.0), 120.0);
    let chrome = envCol.mul(vec3(0.96, 0.955, 0.97)).mul(0.76 + 0.24 * ao);
    chrome = chrome.add(vec3(1.0, 0.98, 0.99).mul(specK * 1.35)).add(vec3(0.98, 0.90, 0.96).mul(fres * 0.28));
    return chrome;
  }

  return shader((pos, ctx) => {
    const sz = ctx.size;
    const pAdj = u.PlateOrigin.add(pos.sub(vec2(0.0, u.PlateShakeY)).sub(u.PlateOrigin).div(max(u.PlateScale, 0.5)));
    let uv = pAdj.sub(sz.mul(0.5)).div(max(0.5 * sz.y, 1.0));
    uv.y = -uv.y;

    const ro = u.CamPos;
    const rd = normalize(u.CamRight.mul(uv.x).add(u.CamUp.mul(uv.y)).add(u.CamFwd.mul(u.CamFocal)));

    let t = 0.05;
    let matID = -1.0;
    let extra = 0.0;
    for (let i = 0; i < 96; i++) {
      const pt = ro.add(rd.mul(t));
      const h = sceneMap(pt, 1.0);
      if (h.x < 0.0028) {
        matID = h.y;
        extra = h.z;
        break;
      }
      let stepScale = 1.0;
      if (pt.z < 2.2 && pt.y > -8.2 && pt.y < 13.2 && pt.x > -13.0 && pt.x < 10.2) {
        stepScale = 0.80;
      }
      t += max(h.x * stepScale, 0.004);
      if (t > 34.0) break;
    }

    const bgCol = vec3(0.953, 0.898, 0.933);
    let col = bgCol;
    if (matID >= 0.0) {
      const pt = ro.add(rd.mul(t));
      let n = vec3(0.0, 0.0, 1.0);
      if (matID > 4.5) {
        n = normalize(pt.sub(u.BallPos));
      } else if (matID >= 0.5 || pt.y >= 14.4) {
        const incPills = matID > 0.5 && matID < 3.5 ? 1.0 : 0.0;
        n = calcNormal(pt, incPills);
      }
      col = shadeHit(pt, n, rd, matID, extra);
      const mist = smoothstep(12.0, 26.0, t);
      col = mix(col, bgCol, mist * 0.72);
    }

    col = applyGrade(col);
    const g = (hash21(pos.add(vec2(u.FrameIdx * 37.1, u.FrameIdx * 91.7))) - 0.5) * 0.026;
    col = clamp(col.add(g), 0.0, 1.0);
    return vec4(col, 1.0);
  });
}
