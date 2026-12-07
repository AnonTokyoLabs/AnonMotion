// Pure TypeScript GPU shaders for 07-liquid ("drop" — Liquid Motion).
// Faithful 1:1 port of the original WebGL2 FS_SCENE + FS_BRIGHT/FS_POST pipeline.

import {
  shader,
  vec2,
  vec3,
  vec4,
  float,
  int,
  sin,
  cos,
  pow,
  exp,
  log,
  sqrt,
  abs,
  floor,
  fract,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  length,
  dot,
  cross,
  normalize,
  reflect,
  type Vec2,
  type Vec3,
  type Vec4,
  type Float,
  type Int,
  type Sampler,
} from "@anonmotion/shader";
import type { ImageHandle } from "@anonmotion/core";

function ss(a: Float, b: Float, x: Float): Float {
  "use gpu";
  const t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function myTanh(x: Float): Float {
  "use gpu";
  const e = exp(-2.0 * abs(x));
  const r = (1.0 - e) / (1.0 + e);
  if (x < 0.0) {
    return -r;
  }
  return r;
}

function lin(c: Vec3): Vec3 {
  "use gpu";
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

function hash12(p: Vec2): Float {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).scale(0.1031));
  p3 = p3.add(vec3(dot(p3, p3.yzx.add(vec3(33.33)))));
  return fract((p3.x + p3.y) * p3.z);
}

function hash22(p: Vec2): Vec2 {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  p3 = p3.add(vec3(dot(p3, p3.yzx.add(vec3(33.33)))));
  return fract(vec2(p3.x, p3.x).add(p3.yz).mul(p3.zy));
}

function noised(x: Vec2): Vec3 {
  "use gpu";
  const ii = floor(x);
  const ff = fract(x);
  const uu = ff.mul(ff).mul(ff).mul(ff.mul(ff.scale(6.0).sub(vec2(15.0))).add(vec2(10.0)));
  const du = ff.mul(ff).scale(30.0).mul(ff.mul(ff.sub(vec2(2.0))).add(vec2(1.0)));
  const ga = hash22(ii).scale(2.0).sub(vec2(1.0));
  const gb = hash22(ii.add(vec2(1.0, 0.0))).scale(2.0).sub(vec2(1.0));
  const gc = hash22(ii.add(vec2(0.0, 1.0))).scale(2.0).sub(vec2(1.0));
  const gd = hash22(ii.add(vec2(1.0, 1.0))).scale(2.0).sub(vec2(1.0));
  const va = dot(ga, ff);
  const vb = dot(gb, ff.sub(vec2(1.0, 0.0)));
  const vc = dot(gc, ff.sub(vec2(0.0, 1.0)));
  const vd = dot(gd, ff.sub(vec2(1.0, 1.0)));
  const v = va + uu.x * (vb - va) + uu.y * (vc - va) + uu.x * uu.y * (va - vb - vc + vd);
  const d = ga
    .add(gb.sub(ga).scale(uu.x))
    .add(gc.sub(ga).scale(uu.y))
    .add(ga.sub(gb).sub(gc).add(gd).scale(uu.x * uu.y))
    .add(du.mul(uu.yx.scale(va - vb - vc + vd).add(vec2(vb, vc)).sub(vec2(va))));
  return vec3(v, d.x, d.y);
}

// Palette: u in [0,1]  tangerine -> hot pink -> violet
function palThin(u: Float): Vec3 {
  "use gpu";
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(1.0, 0.74, 0.3));
  const b = lin(vec3(1.0, 0.5, 0.66));
  const c = lin(vec3(0.84, 0.52, 1.0));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
}

function palMid(u: Float): Vec3 {
  "use gpu";
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(1.0, 0.36, 0.06));
  const b = lin(vec3(1.0, 0.1, 0.44));
  const c = lin(vec3(0.56, 0.12, 1.0));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
}

function palDeep(u: Float): Vec3 {
  "use gpu";
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(0.8, 0.1, 0.04));
  const b = lin(vec3(0.62, 0.02, 0.3));
  const c = lin(vec3(0.24, 0.04, 0.6));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
}

function waveShape(b: Float, amp: Float, fr: Float, ph: Float, lean: Float): Vec2 {
  "use gpu";
  const s1 = sin(b * fr + ph);
  const c1 = cos(b * fr + ph);
  const s2 = sin(b * fr * 1.87 + ph * 1.31 + 1.7);
  const c2 = cos(b * fr * 1.87 + ph * 1.31 + 1.7);
  const s3 = sin(b * fr * 3.13 - ph * 0.63 + 4.1);
  const c3 = cos(b * fr * 3.13 - ph * 0.63 + 4.1);
  const v = amp * (0.58 * s1 + 0.3 * s2 + 0.14 * s3) + lean * (b - 960.0);
  const d = amp * fr * (0.58 * c1 + 0.3 * 1.87 * c2 + 0.14 * 3.13 * c3) + lean;
  return vec2(v, d);
}

function floodSD(p: Vec2, F: Vec4, A: Vec4, Bv: Vec4): Vec3 {
  "use gpu";
  const dir = Bv.xy;
  const perp = vec2(-Bv.y, Bv.x);
  const aa = dot(p, dir);
  const bb = dot(p, perp);
  let f1 = waveShape(bb, A.x, A.y, F.z, A.z);
  const bn = (bb - Bv.w) / 250.0;
  const bump = Bv.z * exp(-0.5 * bn * bn);
  f1 = f1.add(vec2(bump, (-bump * bn) / 250.0));
  const f2 = waveShape(bb, A.x * 0.85, A.y * 0.93, F.z * 0.8 + 2.3, -A.z * 0.6);
  const nf = sqrt(1.0 + f1.y * f1.y);
  const nb = sqrt(1.0 + f2.y * f2.y);
  const dF = (aa - (F.x + f1.x)) / nf;
  const dB = (F.y + f2.x - aa) / nb;
  let gF = dir.sub(perp.scale(f1.y)).div(nf);
  let gB = dir.neg().add(perp.scale(f2.y)).div(nb);
  gF = normalize(mix(gF, dir, ss(-24.0, -150.0, dF)));
  gB = normalize(mix(gB, dir.neg(), ss(-24.0, -150.0, dB)));
  const kf = 0.08;
  const mm = max(dF, dB);
  const eF = exp(kf * (dF - mm));
  const eB = exp(kf * (dB - mm));
  const gg = gF.scale(eF).add(gB.scale(eB)).div(eF + eB);
  return vec3(mm + log(eF + eB) / kf, gg.x, gg.y);
}

function softRect(q: Vec2, hs: Vec2, soft: Float): Float {
  "use gpu";
  const d = abs(q).sub(hs);
  const o = length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
  return 1.0 - ss(-soft, soft, o);
}

function tonemap(x: Vec3): Vec3 {
  "use gpu";
  const mv = max(max(x.r, x.g), x.b);
  const kf = 0.72;
  let mt = mv;
  if (mv >= kf) {
    mt = kf + (1.0 - kf) * (1.0 - exp(-(mv - kf) / (1.0 - kf)));
  }
  const c = x.scale(mt / max(mv, 1e-5));
  const wh = ss(1.0, 6.0, mv);
  return mix(c, vec3(mt), wh * 0.85);
}

function packVec4Array(flat: number[], count: number): Vec4[] {
  const arr: Vec4[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    arr[i] = vec4(flat[o] ?? 0, flat[o + 1] ?? 0, flat[o + 2] ?? 0, flat[o + 3] ?? 0);
  }
  return arr;
}

export function liquidSceneShader(
  sdfDRO: ImageHandle,
  sdfP: ImageHandle,
  raw: Record<string, any>
) {
  const Res = vec2(raw.Res[0], raw.Res[1]);
  const Time: number = raw.Time;
  const Cam = vec4(raw.Cam[0], raw.Cam[1], raw.Cam[2], raw.Cam[3]);
  const Cam2 = vec2(raw.Cam2[0], raw.Cam2[1]);
  const K: number = raw.K;
  const NB: number = raw.NB;
  const B = packVec4Array(raw.B, 72);
  const BX = packVec4Array(raw.BX, 72);
  const NS: number = raw.NS;
  const S = packVec4Array(raw.S, 20);
  const SX = packVec4Array(raw.SX, 20);
  const L = packVec4Array(raw.L, 4);
  const LX = packVec4Array(raw.LX, 4);
  const LM = packVec4Array(raw.LM, 4);
  const LP = packVec4Array(raw.LP, 4);
  const Ov = packVec4Array(raw.Ov, 3);
  const OvA = packVec4Array(raw.OvA, 3);
  const OvB = packVec4Array(raw.OvB, 3);
  const OvV = vec3(raw.OvV[0], raw.OvV[1], raw.OvV[2]);
  const FloorY: number = raw.FloorY;
  const Horizon: number = raw.Horizon;
  const Rip = vec4(raw.Rip[0], raw.Rip[1], raw.Rip[2], raw.Rip[3]);
  const Sw = vec4(raw.Sw[0], raw.Sw[1], raw.Sw[2], raw.Sw[3]);
  const Key = vec4(raw.Key[0], raw.Key[1], raw.Key[2], raw.Key[3]);
  const Spot = vec2(raw.Spot[0], raw.Spot[1]);
  const Ring = vec4(raw.Ring[0], raw.Ring[1], raw.Ring[2], raw.Ring[3]);
  const Crown = vec4(raw.Crown[0], raw.Crown[1], raw.Crown[2], raw.Crown[3]);
  const Caus: number = raw.Caus;
  const Par = vec4(raw.Par[0], raw.Par[1], raw.Par[2], raw.Par[3]);
  const Bub = packVec4Array(raw.Bub, 32);
  const NBub: number = raw.NBub;
  const Mbw: number = raw.Mbw;
  const Lens = vec4(raw.Lens[0], raw.Lens[1], raw.Lens[2], raw.Lens[3]);
  const Lens2 = vec4(raw.Lens2[0], raw.Lens2[1], raw.Lens2[2], raw.Lens2[3]);
  const Frame: number = raw.Frame;
  const Flash: number = raw.Flash;
  const SdRange = vec2(raw.SdRange[0], raw.SdRange[1]);

  function sampleLetter(droTex: Sampler, pTex: Sampler, idx: Int, tq: Vec2): Float {
    "use gpu";
    if (idx === 0) {
      return droTex.sample(tq).r * SdRange.y + SdRange.x;
    } else if (idx === 1) {
      return droTex.sample(tq).g * SdRange.y + SdRange.x;
    } else if (idx === 2) {
      return droTex.sample(tq).b * SdRange.y + SdRange.x;
    }
    return pTex.sample(tq).r * SdRange.y + SdRange.x;
  }

  function field(p: Vec2, droTex: Sampler, pTex: Sampler): Vec4 {
    "use gpu";
    let fm = 1e5;
    let fs = 0.0;
    let fg = vec2(0.0);
    let fu = 0.0;
    let gw0 = 0.0;
    let gu0 = 0.0;
    let gw1 = 0.0;
    let gu1 = 0.0;
    let gw2 = 0.0;
    let gu2 = 0.0;
    let gw3 = 0.0;
    let gu3 = 0.0;
    let gN = int(0);
    let kf = K;
    if (kf <= 0.0) {
      kf = 0.1;
    }

    for (let i = 0; i < 72; i++) {
      if (float(i) >= NB) {
        break;
      }
      const b = B[i];
      const bx = BX[i];
      const dp = p.sub(b.xy);
      const ext = b.z * max(bx.x, 1.0 / max(bx.x, 0.01));
      const lim = ext + 140.0;
      if (dot(dp, dp) > lim * lim) {
        continue;
      }
      const ca = cos(bx.y);
      const sa = sin(bx.y);
      const q = vec2(ca * dp.x + sa * dp.y, -sa * dp.x + ca * dp.y);
      const ax = b.z * bx.x;
      const ay = b.z / max(bx.x, 0.01);
      const qa = q.div(vec2(ax * ax, ay * ay));
      if (bx.z > 0.5) {
        const rho = sqrt(max(dot(q, qa), 0.0));
        const wgt = (1.0 - ss(0.25, 1.0, rho)) * bx.w;
        if (gN === 0) {
          gw0 = wgt;
          gu0 = b.w;
        } else if (gN === 1) {
          gw1 = wgt;
          gu1 = b.w;
        } else if (gN === 2) {
          gw2 = wgt;
          gu2 = b.w;
        } else if (gN === 3) {
          gw3 = wgt;
          gu3 = b.w;
        }
        if (gN < 4) {
          gN++;
        }
        continue;
      }
      const d = 0.5 * b.z * (dot(q, qa) - 1.0);
      const gq = qa.scale(b.z);
      const g = vec2(ca * gq.x - sa * gq.y, sa * gq.x + ca * gq.y);
      if (d < fm) {
        const cc = exp(-kf * (fm - d));
        fs = fs * cc + 1.0;
        fg = fg.scale(cc).add(g);
        fu = fu * cc + b.w;
        fm = d;
      } else {
        const ww = exp(-kf * (d - fm));
        fs += ww;
        fg = fg.add(g.scale(ww));
        fu += ww * b.w;
      }
    }

    for (let i = 0; i < 20; i++) {
      if (float(i) >= NS) {
        break;
      }
      const sv = S[i];
      const sx = SX[i];
      const aa = sv.xy;
      const ba = sv.zw.sub(sv.xy);
      const pa = p.sub(aa);
      const hh = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
      const vv = pa.sub(ba.scale(hh));
      const rr = max(mix(sx.x, sx.y, hh), 0.3);
      const d = (dot(vv, vv) - rr * rr) / (2.0 * rr);
      const g = vv.div(rr);
      if (d < fm) {
        const cc = exp(-kf * (fm - d));
        fs = fs * cc + 1.0;
        fg = fg.scale(cc).add(g);
        fu = fu * cc + sx.z;
        fm = d;
      } else {
        const ww = exp(-kf * (d - fm));
        fs += ww;
        fg = fg.add(g.scale(ww));
        fu += ww * sx.z;
      }
    }

    for (let i = 0; i < 4; i++) {
      const Lv = L[i];
      const LXv = LX[i];
      const LPv = LP[i];
      if (LXv.w <= 0.0) {
        continue;
      }
      const dp = p.sub(Lv.xy);
      const ca = cos(LXv.z);
      const sa = sin(LXv.z);
      let q = vec2(ca * dp.x + sa * dp.y, -sa * dp.x + ca * dp.y).div(max(LXv.xy, vec2(0.01)));
      q.x += LPv.z * sin(q.y * 0.021 + LPv.w);
      q.y += LPv.z * 0.6 * sin(q.x * 0.017 + LPv.w * 1.3);
      const tq = q.add(LPv.xy);
      const sd = sampleLetter(droTex, pTex, i, tq);
      const ee = 3.0;
      const sxp = sampleLetter(droTex, pTex, i, tq.add(vec2(ee, 0.0)));
      const sxm = sampleLetter(droTex, pTex, i, tq.sub(vec2(ee, 0.0)));
      const syp = sampleLetter(droTex, pTex, i, tq.add(vec2(0.0, ee)));
      const sym = sampleLetter(droTex, pTex, i, tq.sub(vec2(0.0, ee)));
      const s11 = sampleLetter(droTex, pTex, i, tq.add(vec2(ee, ee)));
      const s01 = sampleLetter(droTex, pTex, i, tq.add(vec2(-ee, ee)));
      const s10 = sampleLetter(droTex, pTex, i, tq.add(vec2(ee, -ee)));
      const s00 = sampleLetter(droTex, pTex, i, tq.add(vec2(-ee, -ee)));
      const gx = (2.0 * (sxp - sxm) + (s11 - s01) + (s10 - s00)) / (8.0 * ee);
      const gy = (2.0 * (syp - sym) + (s11 - s10) + (s01 - s00)) / (8.0 * ee);
      const gq = vec2(gx, gy).div(max(LXv.xy, vec2(0.01)));
      const sc = sqrt(max(LXv.x * LXv.y, 1e-4));
      let g = vec2(ca * gq.x - sa * gq.y, sa * gq.x + ca * gq.y).scale(sc);
      let dl = sd * sc - Lv.z;
      if (LXv.w < 0.999) {
        const Mv = LM[i];
        const eq = p.sub(Mv.xy);
        const mzw = max(Mv.zw, vec2(1.0));
        const k0 = length(eq.div(mzw));
        const k1 = length(eq.div(mzw.mul(mzw)));
        const de = (k0 * (k0 - 1.0)) / max(k1, 1e-5);
        const ge = normalize(eq.div(mzw.mul(mzw)).add(vec2(1e-6)));
        const mm = smoothstep(0.0, 1.0, LXv.w);
        dl = mix(de, dl, mm);
        g = normalize(mix(ge, g, mm).add(vec2(1e-6)));
      }
      if (dl < fm) {
        const cc = exp(-kf * (fm - dl));
        fs = fs * cc + 1.0;
        fg = fg.scale(cc).add(g);
        fu = fu * cc + Lv.w;
        fm = dl;
      } else {
        const ww = exp(-kf * (dl - fm));
        fs += ww;
        fg = fg.add(g.scale(ww));
        fu += ww * Lv.w;
      }
    }

    const fsSafe = max(fs, 1e-30);
    const resD = fm - log(fsSafe) / kf;
    const resG = fg.div(fsSafe);
    let resU = fu / fsSafe;

    if (gN > 0) {
      resU = mix(resU, gu0, gw0);
    }
    if (gN > 1) {
      resU = mix(resU, gu1, gw1);
    }
    if (gN > 2) {
      resU = mix(resU, gu2, gw2);
    }
    if (gN > 3) {
      resU = mix(resU, gu3, gw3);
    }

    if (Sw.w > 0.001) {
      const dq = p.sub(Sw.xy).div(max(Sw.z, 1.0));
      const rho = length(dq);
      if (rho < 1.25) {
        const r1 = min(rho, 1.0);
        let sp = vec3(dq.div(max(rho, 1.0)), sqrt(max(0.0, 1.0 - r1 * r1)));
        const ax = normalize(vec3(0.35, 1.0, 0.28));
        const an = Time * 0.7;
        const ca = cos(an);
        const sa = sin(an);
        sp = sp.scale(ca).add(cross(ax, sp).scale(sa)).add(ax.scale(dot(ax, sp) * (1.0 - ca)));
        const nz = noised(sp.xz.scale(1.35).add(vec2(2.0, 5.0)));
        const nz2 = noised(sp.yx.scale(1.1).add(vec2(7.0, 1.0)));
        const ph = 4.4 * sp.y + 1.3 * sin(3.1 * sp.x + 2.2 * sp.z) + 1.5 * nz.x + 0.8 * nz2.x;
        resU = mix(resU, 0.5 + 0.46 * sin(ph), Sw.w * (1.0 - ss(0.82, 1.2, rho)));
      }
    }

    return vec4(resD, resG.x, resG.y, resU);
  }

  function env(r: Vec3): Vec3 {
    "use gpu";
    let c = lin(vec3(0.1, 0.03, 0.12)).scale(0.5);
    const up = clamp(-r.y, 0.0, 1.0);
    const dn = clamp(r.y, 0.0, 1.0);
    c = c.add(lin(vec3(0.6, 0.4, 0.75)).scale(0.55 * up * up));
    c = c.add(lin(vec3(1.0, 0.3, 0.32)).scale(0.32 * ss(0.2, 0.95, dn)));
    const zf = max(r.z, 0.06);
    const q = r.xy.div(zf);
    const kq = q.sub(Key.xy);
    const kb = softRect(kq, vec2(0.6, 0.36), 0.1);
    c = c.add(lin(vec3(1.0, 0.97, 0.93)).scale(30.0 * kb * (0.75 + 0.25 * ss(0.36, -0.36, kq.y))));
    c = c.add(lin(vec3(1.0, 0.9, 0.95)).scale(12.0 * softRect(q.sub(vec2(0.95, -1.25)), vec2(0.2, 0.14), 0.07)));
    c = c.add(lin(vec3(1.0, 0.8, 0.92)).scale(14.0 * softRect(q.sub(vec2(1.55, -0.05)), vec2(0.07, 1.3), 0.04)));
    c = c.add(lin(vec3(1.0, 0.8, 0.7)).scale(4.0 * softRect(q.sub(vec2(-1.7, 0.7)), vec2(0.08, 0.45), 0.08)));
    const gr = pow(max(1.0 - clamp(r.z, 0.0, 1.0), 0.0), 4.0);
    const rd = normalize(r.xy.add(vec2(1e-5)));
    c = c.add(
      lin(vec3(1.0, 0.72, 0.7))
        .scale(1.1 * ss(0.2, -0.9, rd.x + rd.y))
        .add(lin(vec3(1.0, 0.38, 0.7)).scale(0.9 * ss(0.5, 1.0, rd.x)))
        .scale(gr)
    );
    return c;
  }

  function shadeLiquid(p: Vec2, F: Vec4, deepNoise: Float, mirror: Float): Vec4 {
    "use gpu";
    const D = F.x;
    const gD = F.yz;
    const uVal = F.w;
    const gl = max(length(gD), 0.2);
    const cov = clamp(0.5 - D / gl, 0.0, 1.0);
    if (cov <= 0.0) {
      return vec4(0.0);
    }
    const R = 95.0;
    const Hc = 210.0;
    const x = max(-D, 0.0);
    const h0 = sqrt(2.0 * R * x + 2.0 * R * 0.6);
    const th = myTanh(h0 / Hc);
    const dhdx = ((1.0 - th * th) * R) / h0;
    let gh = gD.scale(-dhdx);

    const deep = ss(90.0, 320.0, x) * deepNoise;
    let du = 0.0;
    let sheen = 0.0;
    if (deep > 0.001) {
      const q = p.scale(0.00118).add(vec2(Time * 0.085, -Time * 0.04));
      const w1 = noised(q.scale(0.8).add(vec2(1.3, 4.1)));
      const w2 = noised(q.add(w1.yz.scale(1.25)).add(vec2(Time * 0.06, 2.0)));
      const mv = noised(q.scale(1.15).add(w2.yz.scale(1.8)).add(vec2(5.2, 1.1)));
      const ph = 6.2 * mv.x + 1.8 * w1.x;
      const band = sin(ph);
      const gph = mv.yz.scale(6.2 * 1.15).add(w1.yz.scale(1.8 * 0.8)).scale(0.00118);
      const Av = 26.0 * deep;
      gh = gh.add(gph.scale(Av * 0.5 * cos(ph)));
      const vein = ss(0.35, 0.8, band) - ss(-0.35, -0.8, band);
      const fl = 1.0 - 0.85 * ss(4.08, 4.16, Time) * (1.0 - ss(4.5, 4.62, Time));
      du = deep * (0.4 * vein + 0.1 * w2.x);
      gh = gh.sub(gph.scale((1.0 - fl) * Av * 0.5 * cos(ph)));
      sheen = deep * fl;
    }
    if (mirror > 0.5 && mirror < 1.5) {
      gh.y = -gh.y;
    }
    const ovl = step(1.5, mirror);
    const n = normalize(vec3(-gh.x, -gh.y, 1.0));
    const uu = uVal + du;

    let body = mix(palThin(uu), palMid(uu), ss(0.0, 5.0, x));
    body = mix(body, palDeep(uu), ss(40.0, 260.0, x) * mix(0.55, 0.22, ss(200.0, 400.0, x)));

    const Lv = normalize(vec3(-0.55, -0.7, 0.62));
    const ndl = dot(n, Lv);
    const side = 1.0 - n.z;
    let col = body.scale((0.26 + 0.5 * (0.5 + 0.5 * ndl)) * (0.5 + 0.5 * n.z));

    const l2 = normalize(Lv.xy);
    const away = dot(normalize(n.xy.add(vec2(1e-6))), l2.neg());
    const trans = pow(max(away, 0.0), 1.2) * ss(0.1, 0.5, side) * (1.0 - 0.85 * ss(0.7, 1.0, side));
    col = col.add(palMid(uu).scale(1.4).add(palThin(uu).scale(0.3)).scale(trans));
    col = col.add(palMid(uu).scale(exp(-x / 3.0) * 0.22));

    const Vv = vec3(0.0, 0.0, 1.0);
    const rv = reflect(Vv.neg(), n);
    const fr = 0.04 + 0.96 * pow(max(1.0 - clamp(n.z, 0.0, 1.0), 0.0), 5.0);
    const ev = env(rv);
    const frc = mix(fr, min(fr, 0.05), ovl * ss(30.0, 48.0, x));
    col = col.scale(1.0 - frc).add(ev.scale(frc));

    if (sheen > 0.0) {
      const Lb = normalize(vec3(-0.16, -0.22, 1.0));
      const sb = pow(max(dot(rv, Lb), 0.0), 380.0);
      const Lc = normalize(vec3(0.2, 0.1, 1.0));
      const sc = pow(max(dot(rv, Lc), 0.0), 600.0);
      col = col.add(
        lin(vec3(1.0, 0.93, 0.95))
          .scale(sb * 2.2)
          .add(lin(vec3(1.0, 0.8, 0.9)).scale(sc * 1.2))
          .scale(sheen)
      );
    }

    const Ls = normalize(vec3(-0.46, -0.62, 0.64));
    const sp = pow(max(dot(rv, Ls), 0.0), 900.0);
    col = col.add(vec3(1.0, 0.97, 0.94).scale(sp * 22.0));

    const gb = p.x * 0.8 - p.y * 0.6 - Key.z;
    col = col.add(
      vec3(1.0, 0.95, 0.98).scale(
        Key.w *
          exp((-gb * gb) / (2.0 * 34.0 * 34.0)) *
          ss(0.35, 0.75, side) *
          (1.0 - ss(0.9, 1.0, side)) *
          1.1
      )
    );
    return vec4(col, cov);
  }

  function backdrop(pIn: Vec2): Vec3 {
    "use gpu";
    const p0 = pIn;
    const p = pIn.add(Par.xy);
    const yy = p.y / max(Res.y, 1.0);
    const top = lin(vec3(0.07, 0.018, 0.09));
    const hor = lin(vec3(0.205, 0.058, 0.235));
    let c = mix(top, hor, ss(0.0, Horizon / max(Res.y, 1.0), yy));
    const d = p.sub(vec2(960.0, 500.0)).sub(Par.zw).div(vec2(1050.0, 620.0));
    c = c.add(lin(vec3(0.34, 0.1, 0.35)).scale(0.55 * Spot.x * exp(-dot(d, d) * 1.6)));
    const dh = p0.sub(vec2(960.0, 470.0)).div(vec2(620.0, 300.0));
    c = c.add(lin(vec3(0.62, 0.16, 0.42)).scale(0.42 * Spot.y * exp(-dot(dh, dh) * 2.2)));

    if (Ring.w > 0.001) {
      const rl = length(p0.sub(Ring.xy).mul(vec2(1.0, 1.18)));
      const e = (rl - Ring.z) / 120.0;
      c = c.add(
        lin(vec3(1.0, 0.58, 0.66)).scale(Ring.w * (1.5 * exp(-e * e) + 0.14 * ss(Ring.z + 60.0, 0.0, rl)))
      );
    }
    if (Crown.w > 0.001) {
      const xx = p0.x - Crown.x;
      const hw = 540.0;
      const ax = abs(xx) / hw;
      if (ax < 1.0) {
        const envv = 1.0 - ax * ax;
        let hh = 0.4 + 0.08 * sin(xx * 0.011 + 1.7);
        let bead = 0.0;
        const up = clamp((Crown.y - p0.y) / max(Crown.z, 1.0), 0.0, 1.5);
        for (let k = 0; k < 7; k++) {
          const fk = float(k);
          const hk = fract(sin(fk * 12.9898 + 4.1) * 43758.5453);
          const xk = -450.0 + fk * 150.0 + (hk - 0.5) * 70.0;
          const wk = 20.0 + 18.0 * fract(hk * 7.13);
          const ak = (0.5 + 0.5 * hk) * (1.0 - (abs(xk) / hw) * (abs(xk) / hw));
          const gg =
            ak * exp(-pow((xx - xk - xk * 0.2 * up) / (wk * (1.0 + 1.6 * max(0.0, 0.35 - up))), 2.0));
          hh = hh + gg - hh * gg;
          const bc = vec2(xk * (1.0 + 0.2 * ak), Crown.y - Crown.z * ak - 16.0 - 40.0 * (1.0 - Crown.w));
          if (hk > 0.3) {
            bead = max(bead, ss(7.0 + 5.0 * hk, 4.5 + 5.0 * hk, length(vec2(xx, p0.y).sub(bc))));
          }
        }
        const topY = Crown.y - Crown.z * envv * hh;
        const sd = topY - p0.y;
        const body = ss(1.2, -1.2, sd) * ss(Crown.y + 30.0, Crown.y - 40.0, p0.y);
        const depth = clamp((p0.y - topY) / max(Crown.z * 0.5, 1.0), 0.0, 1.0);
        const trans = mix(
          lin(vec3(1.0, 0.74, 0.5)).scale(1.5),
          lin(vec3(0.8, 0.14, 0.42)).scale(0.55),
          pow(max(depth, 0.0), 0.45)
        );
        c = mix(c, trans, max(body * mix(0.62, 0.3, depth), bead * 0.8) * Crown.w);
        c = c.add(lin(vec3(1.0, 0.9, 0.84)).scale(1.3 * exp((-sd * sd) / 10.0) * Crown.w * envv));
      }
    }
    return c;
  }

  function floorCol(pIn: Vec2): Vec3 {
    "use gpu";
    const p0 = pIn;
    const p = pIn.add(Par.xy.scale(0.6));
    const yy = (p.y - Horizon) / max(Res.y - Horizon, 1.0);
    const near = lin(vec3(0.034, 0.009, 0.044));
    const far = lin(vec3(0.165, 0.046, 0.188));
    let c = mix(far, near, pow(clamp(yy, 0.0, 1.0), 0.55));
    const d = p.sub(vec2(960.0, Horizon + 30.0)).div(vec2(950.0, 150.0));
    c = c.add(lin(vec3(0.32, 0.09, 0.32)).scale(0.3 * Spot.x * exp(-dot(d, d) * 1.5)));
    if (Ring.w > 0.001) {
      const rl = length(p0.sub(vec2(Ring.x, FloorY)).mul(vec2(1.0, 3.6)));
      const e = (rl - Ring.z) / 140.0;
      c = c.add(
        lin(vec3(1.0, 0.56, 0.64)).scale(Ring.w * (0.8 * exp(-e * e) + 0.12 * ss(Ring.z + 60.0, 0.0, rl)))
      );
    }
    return c;
  }

  function ripRings(p: Vec2): Float {
    "use gpu";
    if (Rip.w <= 0.0) {
      return 0.0;
    }
    const rd = p.sub(Rip.xy).mul(vec2(1.0, 4.6));
    const rr = length(rd);
    let ring = 0.0;
    for (let k = 0; k < 2; k++) {
      const fk = Rip.z * 470.0 * (1.0 - 0.12 * float(k)) - float(k) * 22.0;
      if (fk > 0.0) {
        const ww = 2.6 + fk * 0.008;
        const dd = (rr - fk) / ww;
        ring += exp(-dd * dd) * exp(-fk / 380.0) * (1.0 - 0.3 * float(k));
      }
    }
    return ring * Rip.w * ss(952.0, 905.0, p.y);
  }

  function bubbleLayer(p: Vec2, uVal: Float): Vec4 {
    "use gpu";
    let bc = vec3(0.0);
    let ba = 0.0;
    for (let i = 0; i < 32; i++) {
      if (float(i) >= NBub) {
        break;
      }
      const b = Bub[i];
      const d = p.sub(b.xy).div(max(b.z, 0.1));
      const rr = length(d);
      if (rr > 1.6) {
        continue;
      }
      const rim = ss(0.55, 0.95, rr) * (1.0 - ss(0.95, 1.25, rr));
      const pd = d.sub(vec2(-0.35, -0.38));
      const pip = exp(-dot(pd, pd) * 22.0);
      bc = bc.add(palThin(uVal).scale(1.2 * rim).add(vec3(1.0, 0.97, 0.95).scale(pip * 2.4)).scale(b.w));
      ba = max(ba, (0.55 * rim + pip) * b.w);
    }
    return vec4(bc, ba);
  }

  return shader((pos, ctx) => {
    const sz = ctx.size;
    const uv = pos.div(max(sz, vec2(1.0)));
    const sp = uv.mul(Res);
    const cz = max(Cam.x, 0.01);
    const p = sp.sub(Res.scale(0.5)).div(cz).add(Cam.yz).add(Cam2);
    const F = field(p, sdfDRO, sdfP);

    const hzc = Horizon - 42.0 * pow((p.x - 960.0) / 980.0, 2.0);
    const hb = ss(-85.0, 65.0, p.y - hzc);
    let col = mix(backdrop(p), floorCol(p), hb);

    const so = vec2(24.0, 32.0);
    const Fs = field(p.sub(so), sdfDRO, sdfP);
    const sh = ss(26.0, -34.0, Fs.x);
    col = col.scale(1.0 - 0.5 * sh);
    const ca = ss(-8.0, -60.0, Fs.x);
    col = col.add(palMid(Fs.w).scale(0.075 * ca)).add(palThin(Fs.w).scale(0.05 * ss(-30.0, -110.0, Fs.x)));

    if (Caus > 0.001) {
      const wy = hzc - p.y;
      const ex = (p.x - 960.0) / 820.0;
      const reg = ss(-40.0, 50.0, wy) * exp(-max(wy, 0.0) / 260.0) * exp(-ex * ex);
      if (reg > 0.002) {
        const cq = vec2(p.x * 0.0046, (p.y - Horizon) * 0.0105);
        const c1 = noised(cq.add(vec2(Time * 0.42, -Time * 0.33)));
        const c2 = noised(cq.scale(1.9).add(c1.yz.scale(0.55)).add(vec2(-Time * 0.37, Time * 0.45)));
        const web = pow(max(1.0 - abs(c2.x), 0.0), 4.0) * (0.55 + 0.45 * c1.x);
        col = col.add(lin(vec3(1.0, 0.6, 0.8)).scale(web * reg * Caus * 0.09));
      }
    }

    if (p.y > Horizon) {
      const ring = ripRings(p);
      col = col.add(lin(vec3(1.0, 0.66, 0.82)).scale(ring * 0.55 * exp(-Rip.z * 2.2)));
    }

    if (p.y > FloorY) {
      const dy = p.y - FloorY;
      let pm = vec2(p.x, 2.0 * FloorY - p.y);
      if (Rip.w > 0.0) {
        const rd = p.sub(Rip.xy).mul(vec2(1.0, 4.6));
        const rr = length(rd);
        const rw = (rr - Rip.z * 470.0) / 50.0;
        const ww = exp(-rw * rw) * Rip.w * exp(-Rip.z * 1.6);
        pm.x += ww * 12.0 * sin(rr * 0.08);
        pm.y += ww * 9.0 * cos(rr * 0.08);
      }
      const Fm = field(pm, sdfDRO, sdfP);
      const lm = shadeLiquid(pm, Fm, 1.0, 1.0);
      const fade = exp(-dy / 80.0) * 0.5 * ss(170.0, 90.0, dy);
      col = mix(col, lm.rgb.scale(0.75), lm.a * fade);
    }

    const Fc = field(vec2(p.x, FloorY - 3.0), sdfDRO, sdfP);
    const cont = ss(4.0, -10.0, Fc.x) * exp(-abs(p.y - FloorY) / 7.0);
    col = col.scale(1.0 - 0.65 * cont);

    const hl = exp(-abs(p.y - hzc) / 34.0) * ss(0.0, 800.0, 980.0 - abs(p.x - 960.0));
    col = col.add(lin(vec3(0.6, 0.3, 0.62)).scale(hl * 0.035));

    // Main liquid
    const Lv = shadeLiquid(p, F, 1.0, 0.0);
    let lvRgb = Lv.rgb;
    if (Lv.a > 0.0 && NBub > 0.5) {
      const bb = bubbleLayer(p, F.w);
      lvRgb = lvRgb.scale(1.0 - 0.35 * bb.a).add(bb.rgb.scale(0.8));
    }

    // Opening macro ball lens: inverted barrel-compressed image of "drop" inside the pour bulb
    if (Lens2.w > 0.0 && Lv.a > 0.0) {
      const q = p.sub(Lens.xy).div(max(Lens.zw, vec2(1.0)));
      const rq = length(q);
      if (rq < 0.95) {
        const pxs = Lens2.z / max(Lens.z * cz, 1.0);
        const sw = vec2(sin(Time * 11.0 + 0.7), cos(Time * 8.3)).scale(3.0 * pxs);
        const tq = Lens2.xy.sub(q.scale(((1.0 + 0.48 * rq * rq) * Lens2.z) / 1.12)).add(sw);
        const rdir = q.div(max(rq, 1e-3)).scale(pxs * (0.6 + 1.6 * rq));
        const sdA = sdfP.sample(tq.add(rdir)).g * SdRange.y + SdRange.x;
        const sdB = sdfP.sample(tq).g * SdRange.y + SdRange.x;
        const sdC = sdfP.sample(tq.sub(rdir)).g * SdRange.y + SdRange.x;
        const soft = 1.4 * pxs * (1.0 + 0.6 * rq);
        const fadeR = 1.0 - ss(0.55, 0.9, rq);
        const ink = vec3(ss(soft, -soft, sdA), ss(soft, -soft, sdB), ss(soft, -soft, sdC)).scale(fadeR);
        const tint = lin(vec3(1.0, 0.741, 0.302));
        const lum = dot(lvRgb, vec3(0.3, 0.55, 0.15));
        const tgt = mix(lvRgb, lvRgb.scale(0.35).add(tint.scale((0.55 + 1.2 * lum) * (1.25 - 0.45 * rq))), 0.6);
        lvRgb = mix(lvRgb, tgt, ink.scale(Lens2.w));
      }
    }
    col = mix(col, lvRgb, Lv.a);

    // Overlay flood sheets (3 diagonal sheets)
    for (let i = 0; i < 3; i++) {
      const ovi = Ov[i];
      if (ovi.w < 0.5) {
        continue;
      }
      const ovai = OvA[i];
      const ovbi = OvB[i];
      let ovvi = OvV.x;
      let baseBw = 8.0;
      if (i === 1) {
        ovvi = OvV.y;
        baseBw = 5.0;
      } else if (i === 2) {
        ovvi = OvV.z;
        baseBw = 3.0;
      }
      const bw = max(baseBw, ovvi * cz * Mbw * 1.7);
      const fsd = floodSD(p.sub(so.scale(1.4)), ovi, ovai, ovbi);
      col = col.scale(1.0 - 0.55 * ss(30.0 + bw * 0.5, -40.0 - bw * 0.5, fsd.x));
      const fd = floodSD(p, ovi, ovai, ovbi);
      const ca2 = ss(bw * 0.5, -bw * 0.5, fd.x * cz);
      if (ca2 <= 0.0) {
        continue;
      }
      const OvCol = shadeLiquid(p, vec4(min(fd.x / (1.0 + (0.12 * bw) / cz), -0.6), fd.y, fd.z, ovai.w), 0.0, 2.0);
      let ovRgb = OvCol.rgb;

      const inner = ss(50.0, 240.0, -fd.x);
      if (inner > 0.0) {
        const sy = clamp((p.y - Cam.z + 540.0 / cz) / (1080.0 / cz), 0.0, 1.0);
        const uo = ovai.w;
        let lf = mix(palThin(uo).scale(1.05), palDeep(uo).scale(0.42), ss(0.0, 1.0, sy));
        let shf = 0.0;
        for (let k = 0; k < 4; k++) {
          const fk = float(k);
          const xk = 260.0 + 470.0 * fk + 70.0 * sin(Time * 0.6 + fk * 1.9);
          const dd = (p.x + (p.y - 200.0) * 0.34 - xk) / (40.0 + 26.0 * fract(fk * 0.37));
          shf += exp(-dd * dd) * (0.6 + 0.4 * sin(Time * 1.4 + fk * 2.3));
        }
        lf = lf.add(palThin(uo).scale(shf * 0.42 * (1.0 - 0.75 * sy)));
        ovRgb = mix(ovRgb, lf, inner * 0.72);
      }

      const mw = 3.4 + (0.5 * bw) / cz;
      const md = (fd.x + 7.0 + (0.3 * bw) / cz) / mw;
      const men = exp(-md * md) * (3.4 / mw);
      ovRgb = ovRgb.add(palThin(ovai.w).scale(1.1).add(lin(vec3(1.0, 0.94, 0.96)).scale(0.75)).scale(men));

      if (F.x < -3.0) {
        const xin = -F.x;
        const gn = F.yz.div(max(length(F.yz), 1e-3));
        const edge = exp(-xin / 16.0);
        const nb = normalize(vec3(gn.x * (0.25 + 1.5 * edge), gn.y * (0.25 + 1.5 * edge), 1.0));
        const kd = normalize(vec2(-0.55, -0.7));
        const coreK = ss(4.0, 46.0, xin) * (0.62 + 0.38 * dot(gn.neg(), kd.neg()) * (1.0 - edge));
        let bodyC = mix(
          palDeep(F.w).scale(0.55),
          palThin(F.w).scale(1.9).add(lin(vec3(1.0, 0.72, 0.45)).scale(0.5)),
          coreK
        );
        const pr = p.sub(nb.xy.scale(25.0));
        let shr = 0.0;
        for (let k = 0; k < 4; k++) {
          const fk = float(k);
          const xk = 260.0 + 470.0 * fk + 70.0 * sin(Time * 0.6 + fk * 1.9);
          const dd = (pr.x + (pr.y - 200.0) * 0.34 - xk) / (40.0 + 26.0 * fract(fk * 0.37));
          shr += exp(-dd * dd);
        }
        bodyC = bodyC.add(palThin(F.w).scale(shr * 0.5));
        const cb = ss(-1.0, -4.0, F.x);
        const rim = exp(-pow((F.x + 2.0) / 1.2, 2.0));
        const rb = reflect(vec3(0.0, 0.0, -1.0), nb);
        const spk = pow(max(dot(rb, normalize(vec3(-0.5, -0.62, 0.6))), 0.0), 220.0);
        ovRgb = mix(ovRgb, bodyC, cb * 0.88)
          .add(palThin(F.w).scale(rim * 0.45))
          .add(lin(vec3(1.0, 0.96, 0.94)).scale(spk * 3.0 * cb));
      }
      if (NBub > 0.5) {
        const bb = bubbleLayer(p, ovai.w);
        ovRgb = ovRgb.scale(1.0 - 0.35 * bb.a).add(bb.rgb.scale(0.55));
      }
      col = mix(col, ovRgb, ca2);
    }

    // Post-process: EV exposure flash, hue-preserving shoulder tonemap, vignette, sRGB gamma, film grain
    col = col.scale(exp(Flash * 0.69314718));
    let tm = tonemap(col);
    let vq = uv.sub(vec2(0.5));
    vq.x *= Res.x / max(Res.y, 1.0);
    tm = tm.scale(1.0 - 0.28 * ss(0.35, 1.05, length(vq)));
    let srgb = pow(max(tm, vec3(0.0)), vec3(1.0 / 2.2));

    const g =
      hash12(sp.add(vec2(37.1, 91.7).scale(Frame))) +
      hash12(sp.scale(1.37).add(vec2(11.3, 53.9).scale(Frame))) -
      1.0;
    const lum = dot(srgb, vec3(0.299, 0.587, 0.114));
    srgb = srgb.add(vec3(g * (0.03 * (1.0 - lum) * ss(0.0, 0.25, lum) + 0.012)));
    return vec4(clamp(srgb, vec3(0.0), vec3(1.0)), 1.0);
  });
}
