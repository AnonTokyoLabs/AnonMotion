// Pure TypeScript GPU shaders for 07-liquid ("drop" — Liquid Motion).
// Faithful 1:1 port of the original WebGL2 FS_SCENE + FS_BRIGHT/FS_POST pipeline.

import {
  defineShader,
  t,
  defineShaderFunction,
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
  rectSize,
  image0Sample,
  image1Sample,
  type Vec2,
  type Vec3,
  type Vec4,
  type Float,
  type Int,
} from "@anonmotion/shader";

const ss = defineShaderFunction((a: Float, b: Float, x: Float): Float => {
    const t = clamp((x - a) / (b - a), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }
);

const myTanh = defineShaderFunction((x: Float): Float => {
  const e = exp(-2.0 * abs(x));
  const r = (1.0 - e) / (1.0 + e);
  if (x < 0.0) {
    return -r;
  }
  return r;
});

const lin = defineShaderFunction((c: Vec3): Vec3 => {
  return pow(max(c, vec3(0.0)), vec3(2.2));
});

const hash12 = defineShaderFunction((p: Vec2): Float => {
  let p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
});

const hash22 = defineShaderFunction((p: Vec2): Vec2 => {
  let p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((vec2(p3.x, p3.x) + p3.yz) * p3.zy);
});

const noised = defineShaderFunction((x: Vec2): Vec3 => {
  const ii = floor(x);
  const ff = fract(x);
  const uu = ff * ff * ff * (ff * (ff * 6.0 - vec2(15.0)) + vec2(10.0));
  const du = 30.0 * ff * ff * (ff * (ff - vec2(2.0)) + vec2(1.0));
  const ga = hash22(ii) * 2.0 - vec2(1.0);
  const gb = hash22(ii + vec2(1.0, 0.0)) * 2.0 - vec2(1.0);
  const gc = hash22(ii + vec2(0.0, 1.0)) * 2.0 - vec2(1.0);
  const gd = hash22(ii + vec2(1.0, 1.0)) * 2.0 - vec2(1.0);
  const va = dot(ga, ff);
  const vb = dot(gb, ff - vec2(1.0, 0.0));
  const vc = dot(gc, ff - vec2(0.0, 1.0));
  const vd = dot(gd, ff - vec2(1.0, 1.0));
  const v = va + uu.x * (vb - va) + uu.y * (vc - va) + uu.x * uu.y * (va - vb - vc + vd);
  const d =
    ga +
    uu.x * (gb - ga) +
    uu.y * (gc - ga) +
    uu.x * uu.y * (ga - gb - gc + gd) +
    du * (uu.yx * (va - vb - vc + vd) + vec2(vb, vc) - vec2(va));
  return vec3(v, d.x, d.y);
});

// Palette: u in [0,1]  tangerine -> hot pink -> violet
const palThin = defineShaderFunction((u: Float): Vec3 => {
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(1.00, 0.74, 0.30));
  const b = lin(vec3(1.00, 0.50, 0.66));
  const c = lin(vec3(0.84, 0.52, 1.00));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
});

const palMid = defineShaderFunction((u: Float): Vec3 => {
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(1.00, 0.36, 0.06));
  const b = lin(vec3(1.00, 0.10, 0.44));
  const c = lin(vec3(0.56, 0.12, 1.00));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
});

const palDeep = defineShaderFunction((u: Float): Vec3 => {
  const uc = clamp(u, 0.0, 1.0);
  const a = lin(vec3(0.80, 0.10, 0.04));
  const b = lin(vec3(0.62, 0.02, 0.30));
  const c = lin(vec3(0.24, 0.04, 0.60));
  if (uc < 0.5) {
    return mix(a, b, uc * 2.0);
  }
  return mix(b, c, uc * 2.0 - 1.0);
});

const waveShape = defineShaderFunction((b: Float, amp: Float, fr: Float, ph: Float, lean: Float): Vec2 => {
    const s1 = sin(b * fr + ph);
    const c1 = cos(b * fr + ph);
    const s2 = sin(b * fr * 1.87 + ph * 1.31 + 1.7);
    const c2 = cos(b * fr * 1.87 + ph * 1.31 + 1.7);
    const s3 = sin(b * fr * 3.13 - ph * 0.63 + 4.1);
    const c3 = cos(b * fr * 3.13 - ph * 0.63 + 4.1);
    const v = amp * (0.58 * s1 + 0.30 * s2 + 0.14 * s3) + lean * (b - 960.0);
    const d = amp * fr * (0.58 * c1 + 0.30 * 1.87 * c2 + 0.14 * 3.13 * c3) + lean;
    return vec2(v, d);
  }
);

const floodSD = defineShaderFunction((p: Vec2, F: Vec4, A: Vec4, Bv: Vec4): Vec3 => {
    const dir = Bv.xy;
    const perp = vec2(-Bv.y, Bv.x);
    const aa = dot(p, dir);
    const bb = dot(p, perp);
    let f1 = waveShape(bb, A.x, A.y, F.z, A.z);
    const bn = (bb - Bv.w) / 250.0;
    const bump = Bv.z * exp(-0.5 * bn * bn);
    f1 += vec2(bump, (-bump * bn) / 250.0);
    const f2 = waveShape(bb, A.x * 0.85, A.y * 0.93, F.z * 0.8 + 2.3, -A.z * 0.6);
    const nf = sqrt(1.0 + f1.y * f1.y);
    const nb = sqrt(1.0 + f2.y * f2.y);
    const dF = (aa - (F.x + f1.x)) / nf;
    const dB = (F.y + f2.x - aa) / nb;
    let gF = (dir - f1.y * perp) / nf;
    let gB = (-dir + f2.y * perp) / nb;
    gF = normalize(mix(gF, dir, ss(-24.0, -150.0, dF)));
    gB = normalize(mix(gB, -dir, ss(-24.0, -150.0, dB)));
    const kf = 0.08;
    const mm = max(dF, dB);
    const eF = exp(kf * (dF - mm));
    const eB = exp(kf * (dB - mm));
    const gg = (eF * gF + eB * gB) / (eF + eB);
    return vec3(mm + log(eF + eB) / kf, gg.x, gg.y);
  }
);

const sampleLetter = defineShaderFunction((idx: Int, tq: Vec2, u?: any): Float => {
    if (idx === 0) {
      return image0Sample(tq).r * u.SdRange.y + u.SdRange.x;
    } else if (idx === 1) {
      return image0Sample(tq).g * u.SdRange.y + u.SdRange.x;
    } else if (idx === 2) {
      return image0Sample(tq).b * u.SdRange.y + u.SdRange.x;
    }
    return image1Sample(tq).r * u.SdRange.y + u.SdRange.x;
  }
);

const field = defineShaderFunction((p: Vec2, u?: any): Vec4 => {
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
  let kf = u.K;
  if (kf <= 0.0) {
    kf = 0.1;
  }

  for (let i = 0; i < 72; i++) {
    if (float(i) >= u.NB) {
      break;
    }
    const b = u.B[i];
    const bx = u.BX[i];
    const dp = p - b.xy;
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
    const qa = q / vec2(ax * ax, ay * ay);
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
    const gq = b.z * qa;
    const g = vec2(ca * gq.x - sa * gq.y, sa * gq.x + ca * gq.y);
    if (d < fm) {
      const cc = exp(-kf * (fm - d));
      fs = fs * cc + 1.0;
      fg = fg * cc + g;
      fu = fu * cc + b.w;
      fm = d;
    } else {
      const ww = exp(-kf * (d - fm));
      fs += ww;
      fg += ww * g;
      fu += ww * b.w;
    }
  }

  for (let i = 0; i < 20; i++) {
    if (float(i) >= u.NS) {
      break;
    }
    const sv = u.S[i];
    const sx = u.SX[i];
    const aa = sv.xy;
    const ba = sv.zw - sv.xy;
    const pa = p - aa;
    const hh = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
    const vv = pa - ba * hh;
    const rr = max(mix(sx.x, sx.y, hh), 0.3);
    const d = (dot(vv, vv) - rr * rr) / (2.0 * rr);
    const g = vv / rr;
    if (d < fm) {
      const cc = exp(-kf * (fm - d));
      fs = fs * cc + 1.0;
      fg = fg * cc + g;
      fu = fu * cc + sx.z;
      fm = d;
    } else {
      const ww = exp(-kf * (d - fm));
      fs += ww;
      fg += ww * g;
      fu += ww * sx.z;
    }
  }

  for (let i = 0; i < 4; i++) {
    const Lv = u.L[i];
    const LXv = u.LX[i];
    const LPv = u.LP[i];
    if (LXv.w <= 0.0) {
      continue;
    }
    const dp = p - Lv.xy;
    const ca = cos(LXv.z);
    const sa = sin(LXv.z);
    let q = vec2(ca * dp.x + sa * dp.y, -sa * dp.x + ca * dp.y) / max(LXv.xy, vec2(0.01));
    q.x += LPv.z * sin(q.y * 0.021 + LPv.w);
    q.y += LPv.z * 0.6 * sin(q.x * 0.017 + LPv.w * 1.3);
    const tq = q + LPv.xy;
    const sd = sampleLetter(i, tq);
    const ee = 3.0;
    const sxp = sampleLetter(i, tq + vec2(ee, 0.0));
    const sxm = sampleLetter(i, tq - vec2(ee, 0.0));
    const syp = sampleLetter(i, tq + vec2(0.0, ee));
    const sym = sampleLetter(i, tq - vec2(0.0, ee));
    const s11 = sampleLetter(i, tq + vec2(ee, ee));
    const s01 = sampleLetter(i, tq + vec2(-ee, ee));
    const s10 = sampleLetter(i, tq + vec2(ee, -ee));
    const s00 = sampleLetter(i, tq + vec2(-ee, -ee));
    const gx = (2.0 * (sxp - sxm) + (s11 - s01) + (s10 - s00)) / (8.0 * ee);
    const gy = (2.0 * (syp - sym) + (s11 - s10) + (s01 - s00)) / (8.0 * ee);
    const gq = vec2(gx, gy) / max(LXv.xy, vec2(0.01));
    const sc = sqrt(max(LXv.x * LXv.y, 1e-4));
    let g = vec2(ca * gq.x - sa * gq.y, sa * gq.x + ca * gq.y) * sc;
    let dl = sd * sc - Lv.z;
    if (LXv.w < 0.999) {
      const Mv = u.LM[i];
      const eq = p - Mv.xy;
      const mzw = max(Mv.zw, vec2(1.0));
      const k0 = length(eq / mzw);
      const k1 = length(eq / (mzw * mzw));
      const de = (k0 * (k0 - 1.0)) / max(k1, 1e-5);
      const ge = normalize(eq / (mzw * mzw) + vec2(1e-6));
      const mm = smoothstep(0.0, 1.0, LXv.w);
      dl = mix(de, dl, mm);
      g = normalize(mix(ge, g, mm) + vec2(1e-6));
    }
    if (dl < fm) {
      const cc = exp(-kf * (fm - dl));
      fs = fs * cc + 1.0;
      fg = fg * cc + g;
      fu = fu * cc + Lv.w;
      fm = dl;
    } else {
      const ww = exp(-kf * (dl - fm));
      fs += ww;
      fg += ww * g;
      fu += ww * Lv.w;
    }
  }

  const fsSafe = max(fs, 1e-30);
  const resD = fm - log(fsSafe) / kf;
  const resG = fg / fsSafe;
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

  if (u.Sw.w > 0.001) {
    const dq = (p - u.Sw.xy) / max(u.Sw.z, 1.0);
    const rho = length(dq);
    if (rho < 1.25) {
      const r1 = min(rho, 1.0);
      let sp = vec3(dq / max(rho, 1.0), sqrt(max(0.0, 1.0 - r1 * r1)));
      const ax = normalize(vec3(0.35, 1.0, 0.28));
      const an = u.Time * 0.70;
      const ca = cos(an);
      const sa = sin(an);
      sp = sp * ca + cross(ax, sp) * sa + ax * dot(ax, sp) * (1.0 - ca);
      const nz = noised(sp.xz * 1.35 + vec2(2.0, 5.0));
      const nz2 = noised(sp.yx * 1.1 + vec2(7.0, 1.0));
      const ph = 4.4 * sp.y + 1.3 * sin(3.1 * sp.x + 2.2 * sp.z) + 1.5 * nz.x + 0.8 * nz2.x;
      resU = mix(resU, 0.5 + 0.46 * sin(ph), u.Sw.w * (1.0 - ss(0.82, 1.2, rho)));
    }
  }

  return vec4(resD, resG.x, resG.y, resU);
});

const softRect = defineShaderFunction((q: Vec2, hs: Vec2, soft: Float): Float => {
    const d = abs(q) - hs;
    const o = length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
    return 1.0 - ss(-soft, soft, o);
  }
);

const env = defineShaderFunction((r: Vec3, u?: any): Vec3 => {
  let c = lin(vec3(0.10, 0.03, 0.12)) * 0.5;
  const up = clamp(-r.y, 0.0, 1.0);
  const dn = clamp(r.y, 0.0, 1.0);
  c += lin(vec3(0.60, 0.40, 0.75)) * 0.55 * up * up;
  c += lin(vec3(1.0, 0.30, 0.32)) * 0.32 * ss(0.2, 0.95, dn);
  const zf = max(r.z, 0.06);
  const q = r.xy / zf;
  const kq = q - u.Key.xy;
  const kb = softRect(kq, vec2(0.60, 0.36), 0.10);
  c += lin(vec3(1.0, 0.97, 0.93)) * 30.0 * kb * (0.75 + 0.25 * ss(0.36, -0.36, kq.y));
  c += lin(vec3(1.0, 0.90, 0.95)) * 12.0 * softRect(q - vec2(0.95, -1.25), vec2(0.20, 0.14), 0.07);
  c += lin(vec3(1.0, 0.80, 0.92)) * 14.0 * softRect(q - vec2(1.55, -0.05), vec2(0.07, 1.3), 0.04);
  c += lin(vec3(1.0, 0.80, 0.70)) * 4.0 * softRect(q - vec2(-1.7, 0.7), vec2(0.08, 0.45), 0.08);
  const gr = pow(max(1.0 - clamp(r.z, 0.0, 1.0), 0.0), 4.0);
  const rd = normalize(r.xy + vec2(1e-5));
  c +=
    gr *
    (lin(vec3(1.0, 0.72, 0.70)) * 1.1 * ss(0.2, -0.9, rd.x + rd.y) +
      lin(vec3(1.0, 0.38, 0.70)) * 0.9 * ss(0.5, 1.0, rd.x));
  return c;
});

const shadeLiquid = defineShaderFunction((p: Vec2, F: Vec4, deepNoise: Float, mirror: Float, u?: any): Vec4 => {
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
    let gh = -dhdx * gD;

    const deep = ss(90.0, 320.0, x) * deepNoise;
    let du = 0.0;
    let sheen = 0.0;
    if (deep > 0.001) {
      const q = p * 0.00118 + vec2(u.Time * 0.085, -u.Time * 0.04);
      const w1 = noised(q * 0.8 + vec2(1.3, 4.1));
      const w2 = noised(q + 1.25 * w1.yz + vec2(u.Time * 0.06, 2.0));
      const mv = noised(q * 1.15 + 1.8 * w2.yz + vec2(5.2, 1.1));
      const ph = 6.2 * mv.x + 1.8 * w1.x;
      const band = sin(ph);
      const gph = (6.2 * mv.yz * 1.15 + 1.8 * w1.yz * 0.8) * 0.00118;
      const Av = 26.0 * deep;
      gh += Av * 0.5 * cos(ph) * gph;
      const vein = ss(0.35, 0.8, band) - ss(-0.35, -0.8, band);
      const fl = 1.0 - 0.85 * ss(4.08, 4.16, u.Time) * (1.0 - ss(4.5, 4.62, u.Time));
      du = deep * (0.40 * vein + 0.10 * w2.x);
      gh -= (1.0 - fl) * Av * 0.5 * cos(ph) * gph;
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
    let col = body * (0.26 + 0.50 * (0.5 + 0.5 * ndl)) * (0.50 + 0.50 * n.z);

    const l2 = normalize(Lv.xy);
    const away = dot(normalize(n.xy + vec2(1e-6)), -l2);
    const trans = pow(max(away, 0.0), 1.2) * ss(0.10, 0.50, side) * (1.0 - 0.85 * ss(0.70, 1.0, side));
    col += (palMid(uu) * 1.4 + palThin(uu) * 0.3) * trans;
    col += palMid(uu) * exp(-x / 3.0) * 0.22;

    const Vv = vec3(0.0, 0.0, 1.0);
    const rv = reflect(-Vv, n);
    const fr = 0.04 + 0.96 * pow(max(1.0 - clamp(n.z, 0.0, 1.0), 0.0), 5.0);
    const ev = env(rv);
    const frc = mix(fr, min(fr, 0.05), ovl * ss(30.0, 48.0, x));
    col = col * (1.0 - frc) + ev * frc;

    if (sheen > 0.0) {
      const Lb = normalize(vec3(-0.16, -0.22, 1.0));
      const sb = pow(max(dot(rv, Lb), 0.0), 380.0);
      const Lc = normalize(vec3(0.20, 0.10, 1.0));
      const sc = pow(max(dot(rv, Lc), 0.0), 600.0);
      col += (lin(vec3(1.0, 0.93, 0.95)) * sb * 2.2 + lin(vec3(1.0, 0.80, 0.90)) * sc * 1.2) * sheen;
    }

    const Ls = normalize(vec3(-0.46, -0.62, 0.64));
    const sp = pow(max(dot(rv, Ls), 0.0), 900.0);
    col += vec3(1.0, 0.97, 0.94) * sp * 22.0;

    const gb = p.x * 0.8 - p.y * 0.6 - u.Key.z;
    col +=
      vec3(1.0, 0.95, 0.98) *
      u.Key.w *
      exp((-gb * gb) / (2.0 * 34.0 * 34.0)) *
      ss(0.35, 0.75, side) *
      (1.0 - ss(0.9, 1.0, side)) *
      1.1;
    return vec4(col, cov);
  }
);

const backdrop = defineShaderFunction((pIn: Vec2, u?: any): Vec3 => {
  const p0 = pIn;
  const p = pIn + u.Par.xy;
  const yy = p.y / max(u.Res.y, 1.0);
  const top = lin(vec3(0.070, 0.018, 0.090));
  const hor = lin(vec3(0.205, 0.058, 0.235));
  let c = mix(top, hor, ss(0.0, u.Horizon / max(u.Res.y, 1.0), yy));
  const d = (p - vec2(960.0, 500.0) - u.Par.zw) / vec2(1050.0, 620.0);
  c += lin(vec3(0.34, 0.10, 0.35)) * 0.55 * u.Spot.x * exp(-dot(d, d) * 1.6);
  const dh = (p0 - vec2(960.0, 470.0)) / vec2(620.0, 300.0);
  c += lin(vec3(0.62, 0.16, 0.42)) * 0.42 * u.Spot.y * exp(-dot(dh, dh) * 2.2);

  if (u.Ring.w > 0.001) {
    const rl = length((p0 - u.Ring.xy) * vec2(1.0, 1.18));
    const e = (rl - u.Ring.z) / 120.0;
    c += lin(vec3(1.0, 0.58, 0.66)) * u.Ring.w * (1.5 * exp(-e * e) + 0.14 * ss(u.Ring.z + 60.0, 0.0, rl));
  }
  if (u.Crown.w > 0.001) {
    const xx = p0.x - u.Crown.x;
    const hw = 540.0;
    const ax = abs(xx) / hw;
    if (ax < 1.0) {
      const envv = 1.0 - ax * ax;
      let hh = 0.40 + 0.08 * sin(xx * 0.011 + 1.7);
      let bead = 0.0;
      const up = clamp((u.Crown.y - p0.y) / max(u.Crown.z, 1.0), 0.0, 1.5);
      for (let k = 0; k < 7; k++) {
        const fk = float(k);
        const hk = fract(sin(fk * 12.9898 + 4.1) * 43758.5453);
        const xk = -450.0 + fk * 150.0 + (hk - 0.5) * 70.0;
        const wk = 20.0 + 18.0 * fract(hk * 7.13);
        const ak = (0.5 + 0.5 * hk) * (1.0 - (abs(xk) / hw) * (abs(xk) / hw));
        const gg = ak * exp(-pow((xx - xk - xk * 0.2 * up) / (wk * (1.0 + 1.6 * max(0.0, 0.35 - up))), 2.0));
        hh = hh + gg - hh * gg;
        const bc = vec2(xk * (1.0 + 0.2 * ak), u.Crown.y - u.Crown.z * ak - 16.0 - 40.0 * (1.0 - u.Crown.w));
        if (hk > 0.3) {
          bead = max(bead, ss(7.0 + 5.0 * hk, 4.5 + 5.0 * hk, length(vec2(xx, p0.y) - bc)));
        }
      }
      const topY = u.Crown.y - u.Crown.z * envv * hh;
      const sd = topY - p0.y;
      const body = ss(1.2, -1.2, sd) * ss(u.Crown.y + 30.0, u.Crown.y - 40.0, p0.y);
      const depth = clamp((p0.y - topY) / max(u.Crown.z * 0.5, 1.0), 0.0, 1.0);
      const trans = mix(
        lin(vec3(1.0, 0.74, 0.50)) * 1.5,
        lin(vec3(0.80, 0.14, 0.42)) * 0.55,
        pow(max(depth, 0.0), 0.45)
      );
      c = mix(c, trans, max(body * mix(0.62, 0.30, depth), bead * 0.8) * u.Crown.w);
      c += lin(vec3(1.0, 0.90, 0.84)) * 1.3 * exp((-sd * sd) / 10.0) * u.Crown.w * envv;
    }
  }
  return c;
});

const floorCol = defineShaderFunction((pIn: Vec2, u?: any): Vec3 => {
  const p0 = pIn;
  const p = pIn + u.Par.xy * 0.6;
  const yy = (p.y - u.Horizon) / max(u.Res.y - u.Horizon, 1.0);
  const near = lin(vec3(0.034, 0.009, 0.044));
  const far = lin(vec3(0.165, 0.046, 0.188));
  let c = mix(far, near, pow(clamp(yy, 0.0, 1.0), 0.55));
  const d = (p - vec2(960.0, u.Horizon + 30.0)) / vec2(950.0, 150.0);
  c += lin(vec3(0.32, 0.09, 0.32)) * 0.30 * u.Spot.x * exp(-dot(d, d) * 1.5);
  if (u.Ring.w > 0.001) {
    const rl = length((p0 - vec2(u.Ring.x, u.FloorY)) * vec2(1.0, 3.6));
    const e = (rl - u.Ring.z) / 140.0;
    c += lin(vec3(1.0, 0.56, 0.64)) * u.Ring.w * (0.8 * exp(-e * e) + 0.12 * ss(u.Ring.z + 60.0, 0.0, rl));
  }
  return c;
});

const ripRings = defineShaderFunction((p: Vec2, u?: any): Float => {
  if (u.Rip.w <= 0.0) {
    return 0.0;
  }
  const rd = (p - u.Rip.xy) * vec2(1.0, 4.6);
  const rr = length(rd);
  let ring = 0.0;
  for (let k = 0; k < 2; k++) {
    const fk = u.Rip.z * 470.0 * (1.0 - 0.12 * float(k)) - float(k) * 22.0;
    if (fk > 0.0) {
      const ww = 2.6 + fk * 0.008;
      const dd = (rr - fk) / ww;
      ring += exp(-dd * dd) * exp(-fk / 380.0) * (1.0 - 0.3 * float(k));
    }
  }
  return ring * u.Rip.w * ss(952.0, 905.0, p.y);
});

const bubbleLayer = defineShaderFunction((p: Vec2, uVal: Float, u?: any): Vec4 => {
    let bc = vec3(0.0);
    let ba = 0.0;
    for (let i = 0; i < 32; i++) {
      if (float(i) >= u.NBub) {
        break;
      }
      const b = u.Bub[i];
      const d = (p - b.xy) / max(b.z, 0.1);
      const rr = length(d);
      if (rr > 1.6) {
        continue;
      }
      const rim = ss(0.55, 0.95, rr) * (1.0 - ss(0.95, 1.25, rr));
      const pd = d - vec2(-0.35, -0.38);
      const pip = exp(-dot(pd, pd) * 22.0);
      bc += (palThin(uVal) * 1.2 * rim + vec3(1.0, 0.97, 0.95) * pip * 2.4) * b.w;
      ba = max(ba, (0.55 * rim + pip) * b.w);
    }
    return vec4(bc, ba);
  }
);

const tonemap = defineShaderFunction((x: Vec3): Vec3 => {
  const mv = max(max(x.r, x.g), x.b);
  const kf = 0.72;
  let mt = mv;
  if (mv >= kf) {
    mt = kf + (1.0 - kf) * (1.0 - exp(-(mv - kf) / (1.0 - kf)));
  }
  const c = x * (mt / max(mv, 1e-5));
  const wh = ss(1.0, 6.0, mv);
  return mix(c, vec3(mt), wh * 0.85);
});

export const LIQUID_SCENE_SHADER = defineShader({
  uniforms: {
    Res: t.vec2,
    Time: t.float,
    Cam: t.vec4,
    Cam2: t.vec2,
    K: t.float,
    NB: t.float,
    B: t.array(t.vec4, 72),
    BX: t.array(t.vec4, 72),
    NS: t.float,
    S: t.array(t.vec4, 20),
    SX: t.array(t.vec4, 20),
    L: t.array(t.vec4, 4),
    LX: t.array(t.vec4, 4),
    LM: t.array(t.vec4, 4),
    LP: t.array(t.vec4, 4),
    Ov: t.array(t.vec4, 3),
    OvA: t.array(t.vec4, 3),
    OvB: t.array(t.vec4, 3),
    OvV: t.vec3,
    FloorY: t.float,
    Horizon: t.float,
    Rip: t.vec4,
    Sw: t.vec4,
    Key: t.vec4,
    Spot: t.vec2,
    Ring: t.vec4,
    Crown: t.vec4,
    Caus: t.float,
    Par: t.vec4,
    Bub: t.array(t.vec4, 32),
    NBub: t.float,
    Mbw: t.float,
    Lens: t.vec4,
    Lens2: t.vec4,
    Frame: t.float,
    BloomAmt: t.float,
    Flash: t.float,
    SdRange: t.vec2,
  },
  helpers: [
    ss,
    myTanh,
    lin,
    hash12,
    hash22,
    noised,
    palThin,
    palMid,
    palDeep,
    waveShape,
    floodSD,
    sampleLetter,
    field,
    softRect,
    env,
    shadeLiquid,
    backdrop,
    floorCol,
    ripRings,
    bubbleLayer,
    tonemap,
  ],
  fragment(pos, u) {
    const sz = rectSize();
    const uv = pos / max(sz, vec2(1.0));
    const sp = uv * u.Res;
    const cz = max(u.Cam.x, 0.01);
    const p = (sp - 0.5 * u.Res) / cz + u.Cam.yz + u.Cam2;
    const F = field(p);

    const hzc = u.Horizon - 42.0 * pow((p.x - 960.0) / 980.0, 2.0);
    const hb = ss(-85.0, 65.0, p.y - hzc);
    let col = mix(backdrop(p), floorCol(p), hb);

    const so = vec2(24.0, 32.0);
    const Fs = field(p - so);
    const sh = ss(26.0, -34.0, Fs.x);
    col *= 1.0 - 0.50 * sh;
    const ca = ss(-8.0, -60.0, Fs.x);
    col += palMid(Fs.w) * 0.075 * ca + palThin(Fs.w) * 0.05 * ss(-30.0, -110.0, Fs.x);

    if (u.Caus > 0.001) {
      const wy = hzc - p.y;
      const ex = (p.x - 960.0) / 820.0;
      const reg = ss(-40.0, 50.0, wy) * exp(-max(wy, 0.0) / 260.0) * exp(-ex * ex);
      if (reg > 0.002) {
        const cq = vec2(p.x * 0.0046, (p.y - u.Horizon) * 0.0105);
        const c1 = noised(cq + vec2(u.Time * 0.42, -u.Time * 0.33));
        const c2 = noised(cq * 1.9 + c1.yz * 0.55 + vec2(-u.Time * 0.37, u.Time * 0.45));
        const web = pow(max(1.0 - abs(c2.x), 0.0), 4.0) * (0.55 + 0.45 * c1.x);
        col += lin(vec3(1.0, 0.60, 0.80)) * web * reg * u.Caus * 0.09;
      }
    }

    if (p.y > u.Horizon) {
      const ring = ripRings(p);
      col += lin(vec3(1.0, 0.66, 0.82)) * ring * 0.55 * exp(-u.Rip.z * 2.2);
    }

    if (p.y > u.FloorY) {
      const dy = p.y - u.FloorY;
      let pm = vec2(p.x, 2.0 * u.FloorY - p.y);
      if (u.Rip.w > 0.0) {
        const rd = (p - u.Rip.xy) * vec2(1.0, 4.6);
        const rr = length(rd);
        const rw = (rr - u.Rip.z * 470.0) / 50.0;
        const ww = exp(-rw * rw) * u.Rip.w * exp(-u.Rip.z * 1.6);
        pm.x += ww * 12.0 * sin(rr * 0.08);
        pm.y += ww * 9.0 * cos(rr * 0.08);
      }
      const Fm = field(pm);
      const lm = shadeLiquid(pm, Fm, 1.0, 1.0);
      const fade = exp(-dy / 80.0) * 0.50 * ss(170.0, 90.0, dy);
      col = mix(col, lm.rgb * 0.75, lm.a * fade);
    }

    const Fc = field(vec2(p.x, u.FloorY - 3.0));
    const cont = ss(4.0, -10.0, Fc.x) * exp(-abs(p.y - u.FloorY) / 7.0);
    col *= 1.0 - 0.65 * cont;

    const hl = exp(-abs(p.y - hzc) / 34.0) * ss(0.0, 800.0, 980.0 - abs(p.x - 960.0));
    col += lin(vec3(0.60, 0.30, 0.62)) * hl * 0.035;

    // Main liquid
    let Lv = shadeLiquid(p, F, 1.0, 0.0);
    if (Lv.a > 0.0 && u.NBub > 0.5) {
      const bb = bubbleLayer(p, F.w);
      Lv.rgb = Lv.rgb * (1.0 - 0.35 * bb.a) + bb.rgb * 0.8;
    }

    // Opening macro ball lens: inverted barrel-compressed image of "drop" inside the pour bulb
    if (u.Lens2.w > 0.0 && Lv.a > 0.0) {
      const q = (p - u.Lens.xy) / max(u.Lens.zw, vec2(1.0));
      const rq = length(q);
      if (rq < 0.95) {
        const pxs = u.Lens2.z / max(u.Lens.z * cz, 1.0);
        const sw = vec2(sin(u.Time * 11.0 + 0.7), cos(u.Time * 8.3)) * 3.0 * pxs;
        const tq = u.Lens2.xy - (q * (1.0 + 0.48 * rq * rq) * u.Lens2.z) / 1.12 + sw;
        const rdir = (q / max(rq, 1e-3)) * pxs * (0.6 + 1.6 * rq);
        const sdA = image1Sample(tq + rdir).g * u.SdRange.y + u.SdRange.x;
        const sdB = image1Sample(tq).g * u.SdRange.y + u.SdRange.x;
        const sdC = image1Sample(tq - rdir).g * u.SdRange.y + u.SdRange.x;
        const soft = 1.4 * pxs * (1.0 + 0.6 * rq);
        const fadeR = 1.0 - ss(0.55, 0.9, rq);
        const ink = vec3(ss(soft, -soft, sdA), ss(soft, -soft, sdB), ss(soft, -soft, sdC)) * fadeR;
        const tint = lin(vec3(1.0, 0.741, 0.302));
        const lum = dot(Lv.rgb, vec3(0.3, 0.55, 0.15));
        const tgt = mix(Lv.rgb, Lv.rgb * 0.35 + tint * (0.55 + 1.2 * lum) * (1.25 - 0.45 * rq), 0.6);
        Lv.rgb = mix(Lv.rgb, tgt, ink * u.Lens2.w);
      }
    }
    col = mix(col, Lv.rgb, Lv.a);

    // Overlay flood sheets (3 diagonal sheets)
    for (let i = 0; i < 3; i++) {
      const ovi = u.Ov[i];
      if (ovi.w < 0.5) {
        continue;
      }
      const ovai = u.OvA[i];
      const ovbi = u.OvB[i];
      let ovvi = u.OvV.x;
      let baseBw = 8.0;
      if (i === 1) {
        ovvi = u.OvV.y;
        baseBw = 5.0;
      } else if (i === 2) {
        ovvi = u.OvV.z;
        baseBw = 3.0;
      }
      const bw = max(baseBw, ovvi * cz * u.Mbw * 1.7);
      const fsd = floodSD(p - so * 1.4, ovi, ovai, ovbi);
      col *= 1.0 - 0.55 * ss(30.0 + bw * 0.5, -40.0 - bw * 0.5, fsd.x);
      const fd = floodSD(p, ovi, ovai, ovbi);
      const ca2 = ss(bw * 0.5, -bw * 0.5, fd.x * cz);
      if (ca2 <= 0.0) {
        continue;
      }
      let OvCol = shadeLiquid(p, vec4(min(fd.x / (1.0 + (0.12 * bw) / cz), -0.6), fd.y, fd.z, ovai.w), 0.0, 2.0);

      const inner = ss(50.0, 240.0, -fd.x);
      if (inner > 0.0) {
        const sy = clamp((p.y - u.Cam.z + 540.0 / cz) / (1080.0 / cz), 0.0, 1.0);
        const uo = ovai.w;
        let lf = mix(palThin(uo) * 1.05, palDeep(uo) * 0.42, ss(0.0, 1.0, sy));
        let shf = 0.0;
        for (let k = 0; k < 4; k++) {
          const fk = float(k);
          const xk = 260.0 + 470.0 * fk + 70.0 * sin(u.Time * 0.6 + fk * 1.9);
          const dd = (p.x + (p.y - 200.0) * 0.34 - xk) / (40.0 + 26.0 * fract(fk * 0.37));
          shf += exp(-dd * dd) * (0.6 + 0.4 * sin(u.Time * 1.4 + fk * 2.3));
        }
        lf += palThin(uo) * shf * 0.42 * (1.0 - 0.75 * sy);
        OvCol.rgb = mix(OvCol.rgb, lf, inner * 0.72);
      }

      const mw = 3.4 + (0.5 * bw) / cz;
      const md = (fd.x + 7.0 + (0.3 * bw) / cz) / mw;
      const men = exp(-md * md) * (3.4 / mw);
      OvCol.rgb += (palThin(ovai.w) * 1.1 + lin(vec3(1.0, 0.94, 0.96)) * 0.75) * men;

      if (F.x < -3.0) {
        const xin = -F.x;
        const gn = F.yz / max(length(F.yz), 1e-3);
        const edge = exp(-xin / 16.0);
        const nb = normalize(vec3(gn.x * (0.25 + 1.5 * edge), gn.y * (0.25 + 1.5 * edge), 1.0));
        const kd = normalize(vec2(-0.55, -0.7));
        const coreK = ss(4.0, 46.0, xin) * (0.62 + 0.38 * dot(-gn, -kd) * (1.0 - edge));
        let bodyC = mix(palDeep(F.w) * 0.55, palThin(F.w) * 1.9 + lin(vec3(1.0, 0.72, 0.45)) * 0.5, coreK);
        const pr = p - nb.xy * 25.0;
        let shr = 0.0;
        for (let k = 0; k < 4; k++) {
          const fk = float(k);
          const xk = 260.0 + 470.0 * fk + 70.0 * sin(u.Time * 0.6 + fk * 1.9);
          const dd = (pr.x + (pr.y - 200.0) * 0.34 - xk) / (40.0 + 26.0 * fract(fk * 0.37));
          shr += exp(-dd * dd);
        }
        bodyC += palThin(F.w) * shr * 0.5;
        const cb = ss(-1.0, -4.0, F.x);
        const rim = exp(-pow((F.x + 2.0) / 1.2, 2.0));
        const rb = reflect(vec3(0.0, 0.0, -1.0), nb);
        const spk = pow(max(dot(rb, normalize(vec3(-0.5, -0.62, 0.6))), 0.0), 220.0);
        OvCol.rgb =
          mix(OvCol.rgb, bodyC, cb * 0.88) +
          palThin(F.w) * rim * 0.45 +
          lin(vec3(1.0, 0.96, 0.94)) * spk * 3.0 * cb;
      }
      if (u.NBub > 0.5) {
        const bb = bubbleLayer(p, ovai.w);
        OvCol.rgb = OvCol.rgb * (1.0 - 0.35 * bb.a) + bb.rgb * 0.55;
      }
      col = mix(col, OvCol.rgb, ca2);
    }

    // Post-process: EV exposure flash, hue-preserving shoulder tonemap, vignette, sRGB gamma, film grain
    col *= exp(u.Flash * 0.69314718);
    let tm = tonemap(col);
    let vq = uv - vec2(0.5);
    vq.x *= u.Res.x / max(u.Res.y, 1.0);
    tm *= 1.0 - 0.28 * ss(0.35, 1.05, length(vq));
    let srgb = pow(max(tm, vec3(0.0)), vec3(1.0 / 2.2));

    const g =
      hash12(sp + u.Frame * vec2(37.1, 91.7)) + hash12(sp * 1.37 + u.Frame * vec2(11.3, 53.9)) - 1.0;
    const lum = dot(srgb, vec3(0.299, 0.587, 0.114));
    srgb += vec3(g * (0.030 * (1.0 - lum) * ss(0.0, 0.25, lum) + 0.012));
    return vec4(clamp(srgb, vec3(0.0), vec3(1.0)), 1.0);
  },
});
