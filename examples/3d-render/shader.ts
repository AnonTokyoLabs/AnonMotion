// Pure TypeScript GPU 3D Raymarching Shader for 04-3d-render ('soft.')
// Faithful 1:1 replication of blender/scene.py + blender/sim.py:
// - Infinite pastel cyclorama (floor + Rc=5 cove + self-lit wall + matte launch crater)
// - Hexagonal MoGraph Cloner of two-tone glossy medicine capsules (#EBDCCD cap / #C6B9F3 body / #FF6FAE wave tint)
// - 4 effector sweeps + anticipation tremble/nest + shockwave flip-hop crown (cream -> lilac flip!)
// - Inflated 3D Fredoka gummy letters 's', 'o', 'f', 't' (#FF5AA6 SSS) with exact Jelly Deformer (squash, bulge, bend)
// - Mirror chrome period sphere (#F4F3F6) with real 1-bounce reflection, dark plum bounce flag & hot-pink strip light
// - 3-point studio area lighting, soft shadows, growing ball spotlight shadow, depth mist, S-curve grade & filmic grain

import {
  defineShader,
  t,
  defineShaderFunction,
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
  rectSize,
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

const hash21 = defineShaderFunction((p: Vec2): Float => {
  let q = fract(p * vec2(123.34, 456.21));
  q += dot(q, q + vec2(45.32));
  return fract(q.x * q.y);
});

const smin = defineShaderFunction((a: Float, b: Float, k: Float): Float => {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }
);

const rot2 = defineShaderFunction((p: Vec2, ang: Float): Vec2 => {
    const c = cos(ang);
    const s = sin(ang);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }
);

const invEulerXYZ = defineShaderFunction((p: Vec3, r: Vec3): Vec3 => {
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
);

const sdBox = defineShaderFunction((p: Vec3, b: Vec3): Float => {
    const q = abs(p) - b;
    return length(max(q, vec3(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
  }
);

const sdSeg2D = defineShaderFunction((p: Vec2, a: Vec2, b: Vec2): Float => {
    const pa = p - a;
    const ba = b - a;
    const h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);
    return length(pa - ba * h);
  }
);

const sdArc2D = defineShaderFunction((p: Vec2, cen: Vec2, rad: Float, midAng: Float, halfSw: Float): Float => {
    let q = rot2(p - cen, -midAng);
    q.y = abs(q.y);
    const sc = vec2(cos(halfSw), sin(halfSw));
    if (q.y * sc.x > q.x * sc.y) {
      return length(q - sc * rad);
    }
    return abs(length(q) - rad);
  }
);

// Inverse Jelly Deformer matching scene.py (Squash + volume-preserving barrel bulge + quadratic top bend)
const jellyLocal = defineShaderFunction((p: Vec3, cx: Float, zBase: Float, hRef: Float, pose: Vec4, rotV: Vec3): Vec3 => {
    const piv = vec3(cx, 0.0, zBase + hRef * 0.5);
    const q = invEulerXYZ(p - piv, rotV) + vec3(0.0, 0.0, hRef * 0.5);

    const sq = pose.y;
    const onep = max(1.0 + sq, 0.45);
    const zUn = q.z / onep;
    const hn = clamp(zUn / hRef, 0.0, 1.25);
    const kxy = inversesqrt(onep);
    const bul = 1.0 + 4.0 * hn * (1.0 - hn) * (-0.55 * sq);
    const kk = max(kxy * bul, 0.45);
    const bXY = vec2(pose.z, pose.w) * (hn * hn);
    const xyUn = (q.xy - bXY) / kk;
    return vec3(xyUn.x, xyUn.y, zUn);
  }
);

// Inflated 3D Fredoka Bold lowercase 's' (h ~ 1.01, w ~ 0.80)
const sdGlyphS = defineShaderFunction((lp: Vec3): Float => {
  const xz = vec2(lp.x, lp.z);
  const dTop = sdArc2D(xz, vec2(0.015, 0.72), 0.175, 2.38, 1.98);
  const dBot = sdArc2D(xz, vec2(-0.015, 0.30), 0.185, -0.75, 2.00);
  const dMid = sdSeg2D(xz, vec2(-0.055, 0.555), vec2(0.055, 0.475));
  const d2 = smin(smin(dTop, dBot, 0.045), dMid, 0.045);
  return length(vec2(d2, lp.y * 0.72)) - 0.122;
});

// Inflated 3D Fredoka Bold lowercase 'o' (h ~ 1.01, w ~ 1.01)
const sdGlyphO = defineShaderFunction((lp: Vec3): Float => {
  const q = vec2(lp.x / 0.335, (lp.z - 0.505) / 0.345);
  const dRing = abs(length(q) - 1.0) * 0.34;
  return length(vec2(dRing, lp.y * 0.80)) - 0.165;
});

// Inflated 3D Fredoka Bold lowercase 'f' (h ~ 1.42, w ~ 0.76)
const sdGlyphF = defineShaderFunction((lp: Vec3): Float => {
  const xz = vec2(lp.x, lp.z);
  const dStem = sdSeg2D(xz, vec2(-0.08, 0.135), vec2(-0.08, 1.07));
  const dHook = sdArc2D(xz, vec2(0.12, 1.07), 0.20, 2.05, 1.12);
  const dBar = sdSeg2D(xz, vec2(-0.26, 0.84), vec2(0.22, 0.84));
  const d2 = smin(smin(dStem, dHook, 0.03), dBar, 0.035);
  return length(vec2(d2, lp.y * 0.72)) - 0.132;
});

// Inflated 3D Fredoka Bold lowercase 't' (h ~ 1.30, w ~ 0.76)
const sdGlyphT = defineShaderFunction((lp: Vec3): Float => {
  const xz = vec2(lp.x, lp.z);
  const dStem = sdSeg2D(xz, vec2(-0.08, 0.34), vec2(-0.08, 1.16));
  const dFoot = sdArc2D(xz, vec2(0.12, 0.34), 0.20, -2.05, 1.12);
  const dBar = sdSeg2D(xz, vec2(-0.26, 0.84), vec2(0.22, 0.84));
  const d2 = smin(smin(dStem, dFoot, 0.03), dBar, 0.035);
  return length(vec2(d2, lp.y * 0.72)) - 0.132;
});

// Wave height + pink tint effector sweeps (exact SW table from sim.py)
const evalSweep = defineShaderFunction((xy: Vec2, tf: Float): Vec2 => {
    // 1) Hook sweep: d=(0.34, -0.94), t_mid=0.12, sp=3.4, sg=0.80, amp=0.26, tint=1.0, c=(-1.8, 0.2)
    const u0 = dot(xy - vec2(-1.8, 0.2), vec2(0.34, -0.94)) - 3.4 * (tf - 0.12);
    const s0 = exp(-(u0 * u0) / (0.80 * 0.80));
    const t0 = exp(-(u0 * u0) / (0.72 * 0.72));

    // 2) Counter-sweep (+X reading order): d=(0.97, 0.24), lifts s->t 3.375..3.75
    const u1 = dot(xy, vec2(0.9709, 0.2395)) - 7.28 * (tf - 3.61);
    const s1 = exp(-(u1 * u1) / (0.75 * 0.75));
    const t1 = exp(-(u1 * u1) / (0.675 * 0.675));

    // 3) Radial ping from 's' landing at t=0.50: c=(-1.81, 0), sp=3.0, sg=0.80, amp=0.30, tint=0.85
    const rP = length(xy - vec2(-1.81, 0.0));
    const tauP = tf - 0.50;
    let s2 = 0.0;
    let t2 = 0.0;
    if (tauP > 0.0) {
      const u2 = rP - 3.0 * tauP;
      const env = exp(-tauP / 1.1) * clamp(rP / 0.8, 0.0, 1.0);
      s2 = exp(-(u2 * u2) / (0.80 * 0.80)) * env;
      t2 = exp(-(u2 * u2) / (0.72 * 0.72)) * env;
    }

    // 4) End-hold breathing band: d=(0, -1), t_mid=9.3, sp=1.2, sg=1.10, amp=0.06, tint=0.19, c=(0, 3.0)
    const u3 = -(xy.y - 3.0) - 1.2 * (tf - 9.3);
    const s3 = exp(-(u3 * u3) / (1.10 * 1.10));
    const t3 = exp(-(u3 * u3) / (0.99 * 0.99));

    const h = 0.26 * s0 + 0.10 * s1 + 0.30 * s2 + 0.06 * s3;
    const fx = clamp(1.0 * t0 + 0.55 * t1 + 0.85 * t2 + 0.19 * t3, 0.0, 1.0);
    return vec2(h, fx);
  }
);

const evalRipple = defineShaderFunction((r: Float, tau: Float, spd: Float, lam: Float, amp: Float, dec: Float): Float => {
    if (tau <= 0.0) {
      return 0.0;
    }
    const rho = r - spd * tau;
    const env = (exp(-(rho * rho) / (1.21 * lam * lam)) * exp(-tau / dec)) / sqrt(1.0 + r / 0.6);
    return amp * env * cos((2.0 * PI * rho) / lam);
  }
);

// Capsule SDF for one hex cell (gx, gy), returns vec3(dist, matPart, fxTint)
// matPart: 1.0 = cream cap, 2.0 = lilac body
const evalCapsuleCell = defineShaderFunction((p: Vec3, gx: Float, gy: Float, u?: any): Vec3 => {
    const cx = gx * PITCH + mod(abs(gy), 2.0) * 0.5 * PITCH;
    const cy = gy * ROW_DY;
    if (cx < -12.6 || cx > 9.7 || cy < -7.7 || cy > 12.7) {
      return vec3(99.0, 1.0, 0.0);
    }

    // Quick horizontal reject before expensive physics
    if (abs(p.x - cx) > 0.72 || abs(p.y - cy) > 0.72) {
      return vec3(99.0, 1.0, 0.0);
    }

    const cellID = vec2(gx, gy);
    const rnd1 = hash21(cellID * 1.37 + vec2(7.1, 3.9));
    const rnd2 = hash21(cellID * 2.13 + vec2(19.4, 11.2));
    const rnd3 = hash21(cellID * 3.71 + vec2(5.3, 27.8));
    const spinPhi = rnd1 * 2.0 * PI;
    const jitS = 1.0 + 0.06 * (2.0 * rnd2 - 1.0);

    const xy = vec2(cx, cy);
    const sw = evalSweep(xy, u.FieldTime);
    let dz = sw.x;
    const fx = sw.y;

    // Contact ripples from ball slam & 's' impact
    const rb0 = length(xy - vec2(BALL_X, 0.0));
    dz += evalRipple(rb0, u.FieldTime - 5.975, 4.4, 1.15, 0.16, 1.1);
    dz += evalRipple(length(xy - vec2(-1.844, 0.0)), u.Time - 0.50, 3.4, 0.95, 0.08, 0.85);
    dz += evalRipple(length(xy - vec2(-0.856, 0.0)), u.Time - 1.50, 3.4, 0.95, 0.08, 0.85);
    dz += evalRipple(length(xy - vec2(0.115, 0.0)), u.Time - 2.00, 3.4, 0.95, 0.08, 0.85);
    dz += evalRipple(length(xy - vec2(0.969, 0.0)), u.Time - 2.50, 3.4, 0.95, 0.08, 0.85);

    // Anticipation tremble + nest opening under incoming ball (5.0..6.0)
    if (u.Time >= 5.0 && u.Time < 6.08) {
      const aTrem = smoothstep(5.0, 5.9, u.Time) * (1.0 - smoothstep(6.0, 6.04, u.Time));
      const nearB = exp(-(rb0 * rb0) / (1.05 * 1.05));
      dz += aTrem * nearB * 0.018 * sin(2.0 * PI * 17.0 * u.Time + rnd3 * 62.8);

      const ne = smoothstep(5.25, 5.97, u.Time) * (1.0 - smoothstep(6.0, 6.05, u.Time));
      dz +=
        -0.11 * ne * exp(-(rb0 * rb0) / (0.48 * 0.48)) +
        0.05 * ne * exp(-((rb0 - 0.64) * (rb0 - 0.64)) / (0.22 * 0.22));
    }

    // Hero shockwave ballistic flip-hop + crown! (FieldTime clock)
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
      // Keep camera-side crown lower so word stays readable
      const vCap = 4.38;
      v0 = min(v0, vCap + 99.0 * (1.0 - smoothstep(0.05, 0.45, frontDot)));
      // Suppress crown right under letters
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
      if (v0 > 4.2) {
        kSpin = 3.0;
      }
      const tau = u.FieldTime - tLaunch;
      if (tau > 0.0 && tau < tAir) {
        dz += v0 * tau - 8.0 * tau * tau;
        spin = kSpin * PI * (tau / tAir);
        // Keep radial flare within 1 hex pitch so 3x3 cell search never clips a flying pill
        const flAmt = 0.17 * pow(clamp((v0 - 2.6) / 4.6, 0.0, 1.0), 1.3) * fDir * sin((PI * tau) / tAir);
        flareX = flAmt * ux;
        flareY = flAmt * uy;
      } else if (tau >= tAir) {
        spin = kSpin * PI;
        const tau2 = tau - tAir;
        const v1 = 0.22 * v0;
        const t1 = (2.0 * v1) / 16.0;
        if (tau2 < t1) {
          dz += v1 * tau2 - 8.0 * tau2 * tau2;
        }
      }
    }

    // Ball physical indentation + crater rim bulge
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

    // Letter footprint indentation (soft bed yields under landed letters)
    if (abs(cy) < 0.34) {
      if (abs(cx + 1.844) < 0.42 && u.LetS.x < 0.02) {
        dz = min(dz, u.LetS.x - 0.004);
      } else if (abs(cx + 0.856) < 0.48 && u.LetO.x < 0.02) {
        dz = min(dz, u.LetO.x - 0.004);
      } else if (abs(cx - 0.115) < 0.38 && u.LetF.x < 0.02) {
        dz = min(dz, u.LetF.x - 0.004);
      } else if (abs(cx - 0.969) < 0.38 && u.LetT.x < 0.02) {
        dz = min(dz, u.LetT.x - 0.004);
      }
    }

    // Field edge smooth sink into cyclorama floor
    let edge =
      (1.0 - smoothstep(8.0, 12.5, cy)) *
      (1.0 - smoothstep(7.8, 9.6, cx)) *
      (1.0 - smoothstep(10.7, 12.5, -cx));
    edge = pow(max(edge, 0.0), 0.8);
    const sc = jitS * (0.8 + 0.2 * edge) * (1.0 + 0.25 * sw.x);
    dz -= (1.0 - edge) * (PILL_L * 1.1);

    // Occasional tipped stray capsule in near foreground (py < -3.4)
    let isStray = 0.0;
    if (cy < -3.4 && rnd3 < 0.028) {
      isStray = 1.0;
    }

    let pillCenZ = dz - PILL_L * 0.5 * sc;
    if (isStray > 0.5) {
      pillCenZ = dz + 0.04 + PILL_R * sc;
      spin += PI * 0.5;
    }

    let lp = p - vec3(cx + flareX, cy + flareY, pillCenZ);
    // Rotate capsule around horizontal axis defined by spinPhi
    if (abs(spin) > 0.001) {
      // Align axis with X, rotate YZ by spin, unalign
      const aXY = rot2(lp.xy, -spinPhi);
      const rYZ = rot2(vec2(aXY.y, lp.z), -spin);
      const bXY = rot2(vec2(aXY.x, rYZ.x), spinPhi);
      lp = vec3(bXY.x, bXY.y, rYZ.y);
    }
    // Subtle organic tilt jitter (+-4 deg)
    const tAng = 0.065 * (2.0 * rnd1 - 1.0);
    const tYZ = rot2(lp.yz, tAng);
    lp = vec3(lp.x, tYZ.x, tYZ.y);

    // Two-tone capsule geometry: top half cap slightly wider than bottom half body
    const halfCore = (PILL_L * 0.5 - PILL_R) * sc;
    let rad = PILL_R * sc;
    let matPart = 1.0;
    if (lp.z < 0.015) {
      matPart = 2.0;
      rad *= 0.955;
    }
    const clZ = clamp(lp.z, -halfCore, halfCore);
    const d = length(lp - vec3(0.0, 0.0, clZ)) - rad;
    return vec3(d, matPart, fx);
  }
);

// Scene SDF: returns vec3(dist, matID, extra)
// matID: 0=cyc, 1=pill cap (cream), 2=pill body (lilac), 4=gummy letter (pink), 5=chrome ball
const sceneMap = defineShaderFunction((p: Vec3, includePills: Float, u?: any): Vec3 => {
    // 1. Infinite studio cyclorama (floor z=-0.40, cove y=14.5..19.5, back wall y=19.5)
    let dCyc = 0.0;
    if (p.y < 14.5) {
      dCyc = p.z + PILL_L;
    } else if (p.z < 4.6) {
      dCyc = 5.0 - length(vec2(p.y - 14.5, p.z - 4.6));
    } else {
      dCyc = 19.5 - p.y;
    }
    let res = vec3(dCyc, 0.0, 0.0);

    // 2. Heavy Chrome Period Ball
    const dBall = length(p - u.BallPos) - BALL_R;
    if (dBall < res.x) {
      res = vec3(dBall, 5.0, 0.0);
    }

    // 3. Inflated 3D Gummy Letters ('s', 'o', 'f', 't') with safe SDF bounding box (zero overshoot!)
    const dWordBox = sdBox(p - vec3(-0.45, 0.0, 1.5), vec3(2.35, 0.72, 2.9));
    if (dWordBox < 0.06) {
      // 's'
      const dsBox = sdBox(p - vec3(-1.8442, 0.0, u.LetS.x + 0.55), vec3(0.58, 0.42, 0.72));
      if (dsBox < res.x) {
        if (dsBox < 0.06) {
          const lp = jellyLocal(p, -1.8442, u.LetS.x, 1.007, u.LetS, u.LetSRot);
          const dS = sdGlyphS(lp) * 0.85;
          if (dS < res.x) {
            res = vec3(dS, 4.0, 0.0);
          }
        } else {
          res.x = min(res.x, dsBox);
        }
      }
      // 'o'
      const doBox = sdBox(p - vec3(-0.8556, 0.0, u.LetO.x + 0.55), vec3(0.66, 0.42, 0.72));
      if (doBox < res.x) {
        if (doBox < 0.06) {
          const lp = jellyLocal(p, -0.8556, u.LetO.x, 1.011, u.LetO, u.LetORot);
          const dO = sdGlyphO(lp) * 0.85;
          if (dO < res.x) {
            res = vec3(dO, 4.0, 0.0);
          }
        } else {
          res.x = min(res.x, doBox);
        }
      }
      // 'f'
      const dfBox = sdBox(p - vec3(0.1154, 0.0, u.LetF.x + 0.75), vec3(0.56, 0.42, 0.92));
      if (dfBox < res.x) {
        if (dfBox < 0.06) {
          const lp = jellyLocal(p, 0.1154, u.LetF.x, 1.426, u.LetF, u.LetFRot);
          const dF = sdGlyphF(lp) * 0.85;
          if (dF < res.x) {
            res = vec3(dF, 4.0, 0.0);
          }
        } else {
          res.x = min(res.x, dfBox);
        }
      }
      // 't'
      const dtBox = sdBox(p - vec3(0.9692, 0.0, u.LetT.x + 0.70), vec3(0.56, 0.42, 0.86));
      if (dtBox < res.x) {
        if (dtBox < 0.06) {
          const lp = jellyLocal(p, 0.9692, u.LetT.x, 1.307, u.LetT, u.LetTRot);
          const dT = sdGlyphT(lp) * 0.85;
          if (dT < res.x) {
            res = vec3(dT, 4.0, 0.0);
          }
        } else {
          res.x = min(res.x, dtBox);
        }
      }
    } else {
      res.x = min(res.x, dWordBox);
    }

    // 4. Hexagonal Capsule Cloner Grid with safe SDF slab guard (zero dome overshoot!)
    if (includePills > 0.5) {
      let maxZ = 0.46;
      if (u.FieldTime >= 5.95) {
        const rb = length(vec2(p.x - BALL_X, p.y));
        if (rb < 5.5) {
          maxZ = 2.25;
        } else {
          maxZ = 0.68;
        }
      }
      if (p.x > -13.0 && p.x < 10.2 && p.y > -8.1 && p.y < 13.1) {
        if (p.z < maxZ + 0.04 && p.z > -0.65) {
          const baseGy = floor(p.y / ROW_DY + 0.5);
          for (let dy = -1; dy <= 1; dy++) {
            const gy = baseGy + float(dy);
            const xShift = mod(abs(gy), 2.0) * 0.5 * PITCH;
            const baseGx = floor((p.x - xShift) / PITCH + 0.5);
            for (let dx = -1; dx <= 1; dx++) {
              const gx = baseGx + float(dx);
              const cRes = evalCapsuleCell(p, gx, gy);
              if (cRes.x < res.x) {
                res = cRes;
              }
            }
          }
        } else if (p.z >= maxZ + 0.04) {
          // Prevent rays from jumping across the top of the capsule slab into a capsule dome
          res.x = min(res.x, p.z - maxZ + 0.01);
        }
      }
    }

    return res;
  }
);

const calcNormal = defineShaderFunction((p: Vec3, includePills: Float): Vec3 => {
    const e = 0.0032;
    return normalize(
      vec3(
        sceneMap(p + vec3(e, 0.0, 0.0), includePills).x - sceneMap(p - vec3(e, 0.0, 0.0), includePills).x,
        sceneMap(p + vec3(0.0, e, 0.0), includePills).x - sceneMap(p - vec3(0.0, e, 0.0), includePills).x,
        sceneMap(p + vec3(0.0, 0.0, e), includePills).x - sceneMap(p - vec3(0.0, 0.0, e), includePills).x
      )
    );
  }
);

// Exact letter + ball SDF without bounding-box step guards (used by softShadow & AO for 100% smooth shading)
const letterBallDist = defineShaderFunction((p: Vec3, u?: any): Float => {
  let d = length(p - u.BallPos) - BALL_R;
  if (p.x > -2.75 && p.x < 1.75 && abs(p.y) < 0.85 && p.z > -0.45 && p.z < 4.8) {
    if (abs(p.x + 1.8442) < 0.78 && p.z > u.LetS.x - 0.35 && p.z < u.LetS.x + 1.55) {
      d = min(d, sdGlyphS(jellyLocal(p, -1.8442, u.LetS.x, 1.007, u.LetS, u.LetSRot)) * 0.85);
    }
    if (abs(p.x + 0.8556) < 0.85 && p.z > u.LetO.x - 0.35 && p.z < u.LetO.x + 1.55) {
      d = min(d, sdGlyphO(jellyLocal(p, -0.8556, u.LetO.x, 1.011, u.LetO, u.LetORot)) * 0.85);
    }
    if (abs(p.x - 0.1154) < 0.78 && p.z > u.LetF.x - 0.35 && p.z < u.LetF.x + 1.90) {
      d = min(d, sdGlyphF(jellyLocal(p, 0.1154, u.LetF.x, 1.426, u.LetF, u.LetFRot)) * 0.85);
    }
    if (abs(p.x - 0.9692) < 0.78 && p.z > u.LetT.x - 0.35 && p.z < u.LetT.x + 1.80) {
      d = min(d, sdGlyphT(jellyLocal(p, 0.9692, u.LetT.x, 1.307, u.LetT, u.LetTRot)) * 0.85);
    }
  }
  return d;
});

const softShadow = defineShaderFunction((ro: Vec3, rd: Vec3, tMin: Float, tMax: Float, k: Float): Float => {
    let res = 1.0;
    let t = tMin;
    for (let i = 0; i < 16; i++) {
      const h = letterBallDist(ro + rd * t);
      res = min(res, (k * h) / t);
      t += clamp(h, 0.05, 0.35);
      if (res < 0.02 || t > tMax) {
        break;
      }
    }
    return clamp(res, 0.0, 1.0);
  }
);

// Studio pastel HDRI + broad plum negative-fill band + hot-pink strip light (scene.py)
const sampleStudioEnv = defineShaderFunction((rd: Vec3): Vec3 => {
  // Smooth studio cyclorama sky-to-horizon gradient (soft lilac-blush)
  const skyT = smoothstep(-0.18, 0.65, rd.z);
  let col = mix(vec3(0.58, 0.50, 0.62), vec3(0.98, 0.94, 0.97), skyT);

  // Broad overhead studio octa softbox (key direction)
  const keyDir = normalize(vec3(-0.55, -0.25, 0.80));
  const softbox = smoothstep(0.76, 0.94, dot(rd, keyDir));
  col = mix(col, vec3(1.0, 0.98, 0.97), softbox * 0.72);

  // Rim softbox (back-top blush glow)
  const rimDir = normalize(vec3(0.18, 0.84, 0.51));
  const rimBox = pow(max(dot(rd, rimDir), 0.0), 8.0);
  col += vec3(1.0, 0.85, 0.93) * rimBox * 0.45;

  // Broad rectangular plum negative-fill studio flag (sweeping dark satin band across upper-left chrome)
  const flagHoriz =
    smoothstep(-0.20, 0.35, -rd.y) * smoothstep(-0.65, -0.05, rd.x) * (1.0 - smoothstep(0.30, 0.72, rd.x));
  const flagVert = smoothstep(0.04, 0.24, rd.z) * (1.0 - smoothstep(0.48, 0.68, rd.z));
  col = mix(col, vec3(0.24, 0.14, 0.28), flagHoriz * flagVert * 0.78);

  // Off-camera hot-pink vertical strip light (right side: clean pink specular ribbon!)
  const stripAz = abs(atan2(rd.y, rd.x) + 0.62);
  const stripEl = smoothstep(-0.10, 0.15, rd.z) * (1.0 - smoothstep(0.50, 0.75, rd.z));
  const stripMask = smoothstep(0.10, 0.025, stripAz) * stripEl;
  col += vec3(1.0, 0.43, 0.68) * stripMask * 1.85;

  return col;
});

// Display-space S-curve grade matching index.html #grade + #opengrade
const applyGrade = defineShaderFunction((col: Vec3, u?: any): Vec3 => {
  let c = clamp(col, vec3(0.0), vec3(1.0));
  // Subtle opening deepening curve for macro frames (t < 0.9s)
  if (u.OpenGrade > 0.001) {
    const deep = pow(c, vec3(1.26));
    c = mix(c, deep, u.OpenGrade * 0.52);
  }
  // Gentle S-curve (darks slightly anchored, mids creamy, speculars preserved)
  const sCurve = c * c * (vec3(3.0) - c * 2.0);
  c = mix(c, sCurve, 0.18);
  // Slight saturation lift (saturate(1.08))
  const lum = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(lum), c, 1.08);
  return clamp(c, vec3(0.0), vec3(1.0));
});

const shadeHit = defineShaderFunction((p: Vec3, n: Vec3, rd: Vec3, matID: Float, extra: Float, u?: any): Vec3 => {
    const keyDir = normalize(vec3(-7.0, 1.0, 7.0) - p);
    const rimDir = normalize(vec3(1.5, 7.0, 4.2) - p);
    const fillDir = normalize(vec3(6.5, -9.0, 3.0) - p);

    const diffK = max(dot(n, keyDir), 0.0);
    const diffR = max(dot(n, rimDir), 0.0);
    const diffF = max(dot(n, fillDir), 0.0);
    const nDotV = max(dot(n, -rd), 0.0);
    const fres = pow(1.0 - nDotV, 4.0);

    // Analytical shadow from letters/ball + smooth 2-tap AO (no bounding-box artifacts)
    const shd = softShadow(p + n * 0.025, keyDir, 0.06, 6.0, 6.5);
    const ao1 = clamp(letterBallDist(p + n * 0.24) / 0.24, 0.0, 1.0);
    let aoPill = 1.0;
    if (matID < 3.5) {
      aoPill = clamp((p.z + 0.36) / 0.38, 0.45, 1.0);
    }
    const ao = mix(0.52, 1.0, 0.65 * ao1 + 0.35 * aoPill);

    // Growing spotlight shadow directly under incoming chrome ball
    let ballShd = 1.0;
    if (u.BallShadow > 0.01 && matID < 3.5) {
      const dB = length(p.xy - vec2(BALL_X, 0.0));
      const radB = mix(0.85, 0.42, clamp(1.0 - u.BallZb / 3.0, 0.0, 1.0));
      const spot = smoothstep(radB * 1.25, radB * 0.35, dB);
      ballShd = 1.0 - 0.58 * u.BallShadow * spot;
    }

    if (matID < 0.5) {
      // Infinite Cyclorama floor/cove/wall (#F1E4EC -> #F4E6F0 glow, #817971 crater)
      let base = vec3(0.945, 0.894, 0.925);
      const dCrater = length(p.xy - vec2(BALL_X, 0.0));
      const craterMask = (1.0 - smoothstep(1.8, 3.2, dCrater)) * (1.0 - smoothstep(0.2, 0.6, p.z));
      base = mix(base, vec3(0.506, 0.475, 0.443), craterMask);

      // Self-lit wall emission gradient
      const emY = smoothstep(5.5, 15.0, p.y);
      const emZ = mix(1.0, 0.72, smoothstep(0.0, 12.0, p.z));
      const emissive = vec3(0.957, 0.902, 0.941) * (emY * emZ * 0.48);

      const lit = base * (0.46 * ao + 0.44 * diffK * shd + 0.12 * diffF + 0.10 * diffR) * ballShd + emissive;
      return lit;
    }

    if (matID < 3.0) {
      // Two-tone Glossy Medicine Capsule (#EBDCCD cream cap, #C6B9F3 lilac body, #FF6FAE wave tint)
      const capCol = vec3(0.922, 0.863, 0.804);
      const bodyCol = vec3(0.776, 0.725, 0.953);
      let base = capCol;
      if (matID > 1.5) {
        base = bodyCol;
      }
      base = mix(base, vec3(1.0, 0.435, 0.682), extra * 0.92);

      // Glossy clearcoat reflection
      const reflDir = reflect(rd, n);
      const envRefl = sampleStudioEnv(reflDir);
      const specK = pow(max(dot(reflDir, keyDir), 0.0), 48.0) * shd;
      const specR = pow(max(dot(reflDir, rimDir), 0.0), 32.0);

      const diffuse = base * (0.42 * ao + 0.50 * diffK * shd + 0.14 * diffF + 0.16 * diffR) * ballShd;
      const coat =
        envRefl * (0.06 + 0.26 * fres) +
        vec3(1.0, 0.96, 0.94) * specK * 0.52 +
        vec3(1.0, 0.82, 0.90) * specR * 0.28;
      return diffuse + coat;
    }

    if (matID < 4.5) {
      // Inflated 3D Gummy Pink Letters (#FF5AA6 with rich translucent Burley SSS + glossy clearcoat)
      const base = vec3(1.0, 0.353, 0.651);
      // Subsurface wrap lighting + back-rim translucent glow
      const wrapK = clamp((dot(n, keyDir) + 0.55) / 1.55, 0.0, 1.0);
      const wrapR = clamp((dot(n, rimDir) + 0.65) / 1.65, 0.0, 1.0);
      const sssCol = vec3(1.0, 0.44, 0.70) * (0.34 * wrapK + 0.42 * wrapR + 0.28 * fres);

      const reflDir = reflect(rd, n);
      const envRefl = sampleStudioEnv(reflDir);
      const specK = pow(max(dot(reflDir, keyDir), 0.0), 64.0);
      const specR = pow(max(dot(reflDir, rimDir), 0.0), 40.0);

      const diffuse = base * (0.34 * ao + 0.56 * diffK * (0.35 + 0.65 * shd) + 0.18 * diffF);
      const coat =
        envRefl * (0.05 + 0.22 * fres) +
        vec3(1.0, 0.97, 0.99) * specK * 0.62 +
        vec3(1.0, 0.86, 0.94) * specR * 0.38;
      return diffuse + sssCol * 0.58 + coat;
    }

    // matID == 5: Heavy Mirror Chrome Period Ball (#F4F3F6, Metallic 1.0, Roughness 0.045)
    const reflDir = reflect(rd, n);
    let envCol = sampleStudioEnv(reflDir);

    // Smooth floor/bed horizon reflection for downward-pointing reflection rays (clean, speckle-free!)
    if (reflDir.z < 0.05) {
      let bedTint = vec3(0.84, 0.78, 0.72); // cream bed before slam
      if (u.FieldTime >= 6.15) {
        bedTint = vec3(0.68, 0.63, 0.84); // lilac bed after flip wave
      }
      const downW = smoothstep(0.05, -0.30, reflDir.z);
      const groundAO = mix(0.95, 0.52, smoothstep(0.0, -0.85, reflDir.z));
      envCol = mix(envCol, bedTint * groundAO, downW * 0.82);
    }

    // Clean 1-bounce raymarched reflection of the nearby pink 't' gummy letter (incPills=0 for noise-free mirror!)
    let rt = 0.04;
    let hitLetter = 0.0;
    for (let i = 0; i < 22; i++) {
      const rp = p + n * 0.02 + reflDir * rt;
      const rh = sceneMap(rp, 0.0);
      if (rh.x < 0.006) {
        if (rh.y > 3.5 && rh.y < 4.5) {
          hitLetter = 1.0;
        }
        break;
      }
      rt += max(rh.x, 0.01);
      if (rt > 3.5) {
        break;
      }
    }
    if (hitLetter > 0.5) {
      envCol = mix(envCol, vec3(0.98, 0.34, 0.64), smoothstep(3.5, 0.6, rt) * 0.90);
    }

    // Crisp specular glints + subtle fresnel rim
    const specK = pow(max(dot(reflDir, keyDir), 0.0), 120.0);
    let chrome = envCol * vec3(0.96, 0.955, 0.97) * (0.76 + 0.24 * ao);
    chrome += vec3(1.0, 0.98, 0.99) * specK * 1.35 + vec3(0.98, 0.90, 0.96) * fres * 0.28;
    return chrome;
  }
);

export const soft3DCustomShaderSrc = defineShader({
  uniforms: {
    Time: t.float,
    FieldTime: t.float,
    FrameIdx: t.float,

    CamPos: t.vec3,
    CamRight: t.vec3,
    CamUp: t.vec3,
    CamFwd: t.vec3,
    CamFocal: t.float,

    PlateScale: t.float,
    PlateShakeY: t.float,
    PlateOrigin: t.vec2,
    OpenGrade: t.float,

    BallPos: t.vec3,
    BallZb: t.float,
    BallShadow: t.float,

    LetS: t.vec4,
    LetSRot: t.vec3,
    LetO: t.vec4,
    LetORot: t.vec3,
    LetF: t.vec4,
    LetFRot: t.vec3,
    LetT: t.vec4,
    LetTRot: t.vec3,
  },
  consts: {
    PI,
    PILL_R,
    PILL_L,
    PITCH,
    ROW_DY,
    BALL_X,
    BALL_R,
  },
  helpers: [
    hash21,
    smin,
    rot2,
    invEulerXYZ,
    sdBox,
    sdSeg2D,
    sdArc2D,
    jellyLocal,
    sdGlyphS,
    sdGlyphO,
    sdGlyphF,
    sdGlyphT,
    evalSweep,
    evalRipple,
    evalCapsuleCell,
    sceneMap,
    calcNormal,
    letterBallDist,
    softShadow,
    sampleStudioEnv,
    applyGrade,
    shadeHit,
  ],
  fragment(pos, u) {
    const sz = rectSize();

    // Apply index.html plate transform (hero punch + shake + end-hold creep) in shader UV space
    const pAdj = u.PlateOrigin + (pos - vec2(0.0, u.PlateShakeY) - u.PlateOrigin) / max(u.PlateScale, 0.5);
    let uv = (pAdj - sz * 0.5) / max(0.5 * sz.y, 1.0);
    uv.y = -uv.y;

    const ro = u.CamPos;
    const rd = normalize(u.CamRight * uv.x + u.CamUp * uv.y + u.CamFwd * u.CamFocal);

    // Primary raymarch
    let t = 0.05;
    let matID = -1.0;
    let extra = 0.0;
    for (let i = 0; i < 96; i++) {
      const p = ro + rd * t;
      const h = sceneMap(p, 1.0);
      if (h.x < 0.0028) {
        matID = h.y;
        extra = h.z;
        break;
      }
      // Conservative step near capsule field so tall flying crown pills never get skipped
      let stepScale = 1.0;
      if (p.z < 2.2 && p.y > -8.2 && p.y < 13.2 && p.x > -13.0 && p.x < 10.2) {
        stepScale = 0.80;
      }
      t += max(h.x * stepScale, 0.004);
      if (t > 34.0) {
        break;
      }
    }

    const bgCol = vec3(0.953, 0.898, 0.933);
    let col = bgCol;
    if (matID >= 0.0) {
      const p = ro + rd * t;
      let incPills = 0.0;
      if (matID > 0.5 && matID < 3.5) {
        incPills = 1.0;
      }
      const n = calcNormal(p, incPills);
      col = shadeHit(p, n, rd, matID, extra);

      // Depth mist haze into cyclorama blush (scene.py: start 12.0, depth 13.0)
      const mist = smoothstep(12.0, 26.0, t);
      col = mix(col, bgCol, mist * 0.72);
    }

    col = applyGrade(col);

    // Subtle per-frame boiled filmic grain (matches index.html #grain opacity .09 overlay)
    const g = (hash21(pos + vec2(u.FrameIdx * 37.1, u.FrameIdx * 91.7)) - 0.5) * 0.026;
    col = clamp(col + vec3(g), vec3(0.0), vec3(1.0));

    return vec4(col, 1.0);
  },
});
