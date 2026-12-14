// Pure TypeScript GPU shaders for 12-aurora-glass ("Aurora — think in light").
// Uses `"use gpu"` helpers, Sampler, and automatic closure-captured uniforms.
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
  abs,
  sign,
  floor,
  fract,
  mod,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  length,
  dot,
  normalize,
  reflect,
  refract,
  type Float,
  type Int,
  type Vec2,
  type Vec3,
  type Vec4,
  type Sampler,
} from "@anonmotion/shader";
import type { AuroraUniforms, CardUniforms, LensUniforms } from "./scene";

function sdRoundBox(p: Vec2, b: Vec2, r: Float): Float {
  "use gpu";
  const rr = min(r, min(b.x, b.y));
  const q = abs(p).sub(b).add(rr);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rr;
}

function luma(c: Vec3): Float {
  "use gpu";
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

function hash12(p: Vec2): Float {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

function hash22(p: Vec2): Vec2 {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973)));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(p3.xx.add(p3.yz).mul(p3.zy));
}

function mod289v3(x: Vec3): Vec3 {
  "use gpu";
  return x.sub(floor(x.mul(1.0 / 289.0)).mul(289.0));
}

function mod289v4(x: Vec4): Vec4 {
  "use gpu";
  return x.sub(floor(x.mul(1.0 / 289.0)).mul(289.0));
}

function permute(x: Vec4): Vec4 {
  "use gpu";
  return mod289v4(x.mul(34.0).add(10.0).mul(x));
}

function taylorInvSqrt(r: Vec4): Vec4 {
  "use gpu";
  return vec4(1.79284291400159).sub(r.mul(0.85373472095314));
}

function snoise(v: Vec3): Float {
  "use gpu";
  const Cx = 1.0 / 6.0;
  const Cy = 1.0 / 3.0;
  let ii = floor(v.add(dot(v, vec3(Cy))));
  const x0 = v.sub(ii).add(dot(ii, vec3(Cx)));
  const g = step(x0.yzx, x0.xyz);
  const lv = vec3(1.0).sub(g);
  const i1 = min(g.xyz, lv.zxy);
  const i2 = max(g.xyz, lv.zxy);
  const x1 = x0.sub(i1).add(Cx);
  const x2 = x0.sub(i2).add(Cy);
  const x3 = x0.sub(0.5);
  ii = mod289v3(ii);
  const p = permute(
    permute(
      permute(vec4(ii.z).add(vec4(0.0, i1.z, i2.z, 1.0))).add(ii.y).add(vec4(0.0, i1.y, i2.y, 1.0)),
    ).add(ii.x).add(vec4(0.0, i1.x, i2.x, 1.0)),
  );
  const n_ = 0.142857142857;
  const ns = vec3(2.0 * n_, 0.5 * n_ - 1.0, n_);
  const j = p.sub(floor(p.mul(ns.z * ns.z)).mul(49.0));
  const x_ = floor(j.mul(ns.z));
  const y_ = floor(j.sub(x_.mul(7.0)));
  const xv = x_.mul(ns.x).add(ns.y);
  const yv = y_.mul(ns.x).add(ns.y);
  const hv = vec4(1.0).sub(abs(xv)).sub(abs(yv));
  const b0 = vec4(xv.x, xv.y, yv.x, yv.y);
  const b1 = vec4(xv.z, xv.w, yv.z, yv.w);
  const s0 = floor(b0).mul(2.0).add(1.0);
  const s1 = floor(b1).mul(2.0).add(1.0);
  const sh = step(hv, 0.0).neg();
  const a0 = b0.xzyw.add(s0.xzyw.mul(sh.xxyy));
  const a1 = b1.xzyw.add(s1.xzyw.mul(sh.zzww));
  let p0 = vec3(a0.x, a0.y, hv.x);
  let p1 = vec3(a0.z, a0.w, hv.y);
  let p2 = vec3(a1.x, a1.y, hv.z);
  let p3 = vec3(a1.z, a1.w, hv.w);
  const nm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 = p0.mul(nm.x);
  p1 = p1.mul(nm.y);
  p2 = p2.mul(nm.z);
  p3 = p3.mul(nm.w);
  let mv = max(vec4(0.5).sub(vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3))), 0.0);
  mv = mv.mul(mv);
  return 105.0 * dot(mv.mul(mv), vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

function smin(a: Float, b: Float, k: Float): Float {
  "use gpu";
  const h = max(k - abs(a - b), 0.0) / max(k, 1e-4);
  return min(a, b) - h * h * k * 0.25;
}

function warmRamp(h: Float): Vec3 {
  "use gpu";
  const a = vec3(0.878, 0.482, 0.847);
  const b = vec3(1.0, 0.702, 0.780);
  const c = vec3(1.0, 0.851, 0.659);
  if (h < 0.5) return mix(a, b, h * 2.0);
  return mix(b, c, h * 2.0 - 1.0);
}

function specWeight(i: Int): Vec3 {
  "use gpu";
  if (i === 0) return vec3(0.00, 0.00, 0.30);
  if (i === 1) return vec3(0.00, 0.10, 0.40);
  if (i === 2) return vec3(0.00, 0.25, 0.25);
  if (i === 3) return vec3(0.05, 0.35, 0.05);
  if (i === 4) return vec3(0.25, 0.25, 0.00);
  if (i === 5) return vec3(0.40, 0.05, 0.00);
  return vec3(0.30, 0.00, 0.00);
}

function frostedSample(bg: Sampler, p: Vec2, sc: Vec2, rad: Float): Vec3 {
  "use gpu";
  let c = bg.sample(p.mul(sc)).rgb.mul(0.16);
  const r1 = rad * 0.55;
  const r2 = rad * 1.15;
  for (let k = 0; k < 8; k++) {
    const a1 = float(k) * 0.78539816;
    const a2 = a1 + 0.39269908;
    c = c.add(bg.sample(p.add(vec2(cos(a1), sin(a1)).mul(r1)).mul(sc)).rgb.mul(0.065));
    c = c.add(bg.sample(p.add(vec2(cos(a2), sin(a2)).mul(r2)).mul(sc)).rgb.mul(0.040));
  }
  return c;
}

export function auroraBgShader(u: AuroraUniforms) {
  function planeLocalBg(p: Vec2, C: Vec3, U: Vec3, V: Vec3, N: Vec3): Vec2 {
    "use gpu";
    const d = normalize(vec3(p.x - 960.0, p.y - 540.0, u.Focal));
    const tt = dot(C.sub(u.CamO), N) / dot(d, N);
    const P = u.CamO.add(d.mul(tt));
    const r = P.sub(C);
    return vec2(dot(r, U), dot(r, V));
  }

  return shader((pos, ctx) => {
    const sz = ctx.size;
    const p = pos.div(max(sz, 1.0)).mul(u.Res);
    const q = p.div(1080.0);
    const t = u.Time;

    const w = vec2(
      snoise(vec3(q.mul(0.9), t * 0.035)),
      snoise(vec3(q.mul(0.9).add(vec2(5.2, 1.3)), t * 0.035 + 11.0)),
    );
    const w2 = vec2(
      snoise(vec3(q.mul(2.1).add(3.1), t * 0.06)),
      snoise(vec3(q.mul(2.1).add(8.4), t * 0.06 + 4.0)),
    );
    let pw = p.add(w.mul(u.Warp)).add(w2.mul(u.Warp * 0.3));

    const rd = p.sub(u.Ripple.xy);
    const rl = length(rd);
    const rr = (rl - u.Ripple.z) / 170.0;
    const ring = exp(-rr * rr) * u.Ripple.w;
    pw = pw.add(rd.div(max(rl, 1.0)).mul(ring * 46.0));

    let acc = vec3(0.0);
    let ws = 0.0;
    for (let i = 0; i < 7; i++) {
      let d = pw.sub(u.Blob[i].xy);
      const ca = cos(u.BlobE[i].y);
      const sa = sin(u.BlobE[i].y);
      d = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y).div(vec2(max(u.Blob[i].z, 1.0), max(u.BlobE[i].x, 1.0)));
      const gv = exp(-dot(d, d)) * u.Blob[i].w;
      acc = acc.add(u.BlobC[i].xyz.mul(gv));
      ws += gv;
    }
    const mixc = acc.div(max(ws, 1e-4));
    const cov = pow(max(1.0 - exp(-ws * 1.5), 0.0), 1.3);
    let col = mix(u.Base, mixc, cov).add(acc.mul(0.07));
    const core = smoothstep(0.75, 2.1, ws);
    col = mix(col, col.mul(1.22).add(vec3(0.035, 0.03, 0.07)), core * 0.55);
    col = col.mul(u.Gain * (1.0 + ring * 0.2));
    col = col.add(vec3(0.50, 0.36, 1.0).mul(ring * 0.045 * cov));

    const silk = snoise(vec3(p.x / 260.0 + w.x * 0.8, p.y / 1400.0, t * 0.05));
    col = col.mul(1.0 + silk * 0.05 * cov);

    if (u.Motes > 0.0) {
      let mv = vec3(0.0);
      const lockK = smoothstep(7.0, 7.6, t);
      for (let i = 0; i < 10; i++) {
        const fi = float(i);
        const hh = hash22(vec2(fi * 1.37 + 0.2, fi * 7.11 + 0.7));
        const vel = hash22(vec2(fi, 3.1)).sub(0.5).mul(vec2(10.0, 6.0)).add(vec2(2.0, -3.0));
        const mp = hh.mul(vec2(1880.0, 1040.0)).add(20.0).add(vel.mul(t));
        const sig = mix(3.0, 5.0, hash12(vec2(fi, 4.4)));
        const amp = mix(0.12, 0.25, hash12(vec2(fi, 5.5)));
        const tw = 0.8 + 0.2 * sin(t * (0.5 + hash12(vec2(fi, 2.2))) + fi * 2.1);
        const bd = abs(mp.sub(vec2(960.0, 600.0))).sub(vec2(380.0, 150.0));
        const keep = mix(1.0, smoothstep(0.0, 70.0, max(bd.x, bd.y)), lockK);
        const d = length(p.sub(mp));
        mv = mv.add(vec3(0.86, 0.9, 1.0).mul(exp((-d * d) / (2.0 * sig * sig)) * amp * tw * keep));
      }
      col = col.add(mv.mul(u.Motes * (0.55 + 0.45 * cov)));
    }

    for (let k = 0; k < 3; k++) {
      if (u.SH[k].w <= 0.0) continue;
      const L = planeLocalBg(p.sub(vec2(0.0, 34.0)), u.SC[k].xyz, u.SU[k].xyz, u.SV[k].xyz, u.SN[k].xyz);
      const sd = sdRoundBox(L, u.SH[k].xy, u.SH[k].z);
      const sh = 1.0 - smoothstep(-46.0, 84.0, sd);
      col = col.mul(1.0 - sh * 0.34 * u.SH[k].w);
    }

    return vec4(clamp(col, 0.0, 1.0), 1.0);
  });
}

export function cardGlassShader(u: CardUniforms) {
  function planeLocalCard(p: Vec2): Vec2 {
    "use gpu";
    const d = normalize(vec3(p.x - 960.0, p.y - 540.0, u.Focal));
    const tt = dot(u.C.sub(u.CamO), u.N) / dot(d, u.N);
    const P = u.CamO.add(d.mul(tt));
    const r = P.sub(u.C);
    return vec2(dot(r, u.U), dot(r, u.V));
  }

  return shader((pos, ctx) => {
    if (u.Opacity <= 0.001) return vec4(0.0);
    const sz = ctx.size;
    const p = pos.div(max(sz, 1.0)).mul(u.Res);
    const L = planeLocalCard(p);
    const sd = sdRoundBox(L, u.Half, u.Rad);
    const pxw = 1.0 / max(u.ProjScale, 0.2);
    const sdS = sd / pxw;
    const dw = max(u.Defocus, 0.5);
    const cov = clamp(0.5 - sdS / (2.0 * dw), 0.0, 1.0);
    if (cov <= 0.001) return vec4(0.0);

    const r = min(u.Rad, min(u.Half.x, u.Half.y));
    const qq = abs(L).sub(u.Half).add(r);
    let g = vec2(0.0, 1.0);
    if (qq.x > 0.0 && qq.y > 0.0) g = normalize(qq);
    else if (qq.x > qq.y) g = vec2(1.0, 0.0);
    g = g.mul(sign(L.add(1e-6)));

    const inside = -sdS;
    const rim = 1.0 - smoothstep(0.0, 13.0, inside);
    const offs = g.neg().mul(pow(max(rim, 0.0), 1.3) * 24.0);
    const sc = sz.div(max(u.Res, 1.0));
    let bb = frostedSample(ctx.backdrop, p.add(offs), sc, max(u.BlurPx, 2.0));

    const lv = luma(bb);
    bb = max(mix(vec3(lv), bb, 1.0 + 0.38 * u.Frost), 0.0);
    let col = bb.mul(1.02).add(0.085 * u.Frost).add(vec3(0.012, 0.012, 0.03));

    const facing = clamp(dot(g, u.Light) * 0.5 + 0.5, 0.0, 1.0);
    col = col.add((1.0 - smoothstep(0.0, 26.0, inside)) * (0.018 + 0.05 * facing * facing));

    const uvn = L.div(max(u.Half, 1.0));
    const band = dot(uvn, normalize(vec2(0.8, 0.6)));
    const shd = (band - u.Sheen) / 0.45;
    col = col.add(0.045 * exp(-shd * shd));
    const gld = (band - u.Glint.x) / 0.16;
    col = col.add(vec3(0.93, 0.95, 1.0).mul(u.Glint.y * exp(-gld * gld) * (0.6 + 0.4 * smoothstep(0.0, 30.0, inside))));
    col = col.add(0.035 * (1.0 - clamp((uvn.y + uvn.x * 0.4 + 1.0) * 0.5, 0.0, 1.0)));

    const sw = 0.9 + (dw - 0.5) * 1.5;
    const stroke = clamp(1.0 - abs(inside - sw) / sw, 0.0, 1.0) * (0.9 / sw);
    const sa = min(mix(0.14, 0.7, pow(max(facing, 0.0), 1.6)) * u.Edge, 0.95);
    col = mix(col, vec3(1.0), stroke * sa);

    if (u.Catch.y > 0.0) {
      const cc = vec2(u.Half.x - r, -u.Half.y + r);
      let sP = 0.0;
      if (L.x < cc.x) sP = L.x - cc.x;
      else if (L.y > cc.y) sP = r * 1.5708 + (L.y - cc.y);
      else sP = r * (atan2(L.y - cc.y, L.x - cc.x) + 1.5708);
      const dd = sP - u.Catch.x;
      const tail = dd < 0.0 ? 0.4 * exp(dd / 55.0) : 0.0;
      const along = exp((-dd * dd) / 180.0) + tail;
      const bandC = clamp(1.0 - abs(inside - sw) / (sw + 0.35), 0.0, 1.0);
      col = col.add(vec3(1.0, 0.97, 0.93).mul(along * u.Catch.y * (bandC * 1.2 + 0.22 * exp(-inside / 6.0))));
    }

    const alpha = cov * u.Opacity;
    return vec4(clamp(col, 0.0, 1.0).mul(alpha), alpha);
  });
}

export function lensGlassShader(u: LensUniforms) {
  function outerSDF(p: Vec2): Float {
    "use gpu";
    const dp = p.sub(u.LC);
    const q = vec2(u.LM.x * dp.x + u.LM.z * dp.y, u.LM.y * dp.x + u.LM.w * dp.y);
    let d = sdRoundBox(q, u.LH, u.LR);
    if (u.Bead.z > 0.0) {
      const d2 = length(p.sub(u.Bead.xy)) - u.Bead.z;
      d = u.BeadKA.x > 0.5 ? smin(d, d2, u.BeadKA.x) : min(d, d2);
    }
    return d;
  }

  function lensSDF(p: Vec2): Float {
    "use gpu";
    const d = outerSDF(p);
    if (u.RingW > 0.0) return max(d, -d - u.RingW);
    return d;
  }

  function heightAt(p: Vec2): Float {
    "use gpu";
    const d = -lensSDF(p);
    const x = clamp(d / max(u.Bezel, 0.5), 0.0, 1.0);
    return pow(max(1.0 - pow(max(1.0 - x, 0.0), u.BzExp), 0.0), 1.0 / max(u.BzExp, 0.1));
  }

  function sampleScene(bg: Sampler, p: Vec2, sz: Vec2): Vec3 {
    "use gpu";
    return bg.sample(p.div(max(u.Res, 1.0)).mul(sz)).rgb;
  }

  function sampleSoft(bg: Sampler, p: Vec2, sz: Vec2): Vec3 {
    "use gpu";
    return sampleScene(bg, p, sz).mul(0.20)
      .add(sampleScene(bg, p.add(vec2(14.0, 0.0)), sz).mul(0.20))
      .add(sampleScene(bg, p.add(vec2(-14.0, 0.0)), sz).mul(0.20))
      .add(sampleScene(bg, p.add(vec2(0.0, 14.0)), sz).mul(0.20))
      .add(sampleScene(bg, p.add(vec2(0.0, -14.0)), sz).mul(0.20));
  }

  function sceneAt(bg: Sampler, p: Vec2, sz: Vec2): Vec3 {
    "use gpu";
    const c = sampleScene(bg, p, sz);
    const s = lensSDF(p.sub(vec2(0.0, 8.0 + 22.0 * u.Lift)));
    const soft = 8.0 + 30.0 * u.Lift;
    const sh = (1.0 - smoothstep(-soft, soft * 1.8, s)) * (0.16 + 0.16 * u.Lift) * u.On;
    const rr = min(u.LH.x, u.LH.y);
    const ca = smoothstep(-0.25 * rr, -0.85 * rr, s) * u.Caustic * u.On;
    return c.mul(1.0 - sh).add(c.mul(mix(vec3(1.0), vec3(1.3, 0.95, 0.68), u.Warm)).mul(ca));
  }

  return shader((pos, ctx) => {
    if (u.On <= 0.0) return vec4(0.0);
    const sz = ctx.size;
    const p = pos.div(max(sz, 1.0)).mul(u.Res);
    const sd = lensSDF(p);

    const wr = p.sub(u.LC);
    const wl = length(wr);
    const wx = (wl - u.Wave.x) / 9.0;
    const wd = (wl - u.Wave.x) / 15.0;
    const wv = u.Wave.y * exp(-wd * wd);

    let pw = p;
    if (u.Wave.z > 0.0 && wl > 1.0) {
      pw = p.sub(wr.div(wl).mul(u.Wave.z * wx * exp(-wx * wx) * (1.0 - 0.7 * smoothstep(628.0, 662.0, p.y))));
    }

    let base = vec3(0.0);
    if (u.RingW > 0.0 && sd > 0.0 && sd < 16.0) {
      const gg = vec2(
        lensSDF(p.add(vec2(1.0, 0.0))) - lensSDF(p.sub(vec2(1.0, 0.0))),
        lensSDF(p.add(vec2(0.0, 1.0))) - lensSDF(p.sub(vec2(0.0, 1.0))),
      );
      const nr = 1.0 - sd / 16.0;
      base = sceneAt(ctx.backdrop, pw.add(normalize(gg.add(1e-5)).mul(2.4 * nr * nr)), sz);
    } else {
      base = sceneAt(ctx.backdrop, pw, sz);
    }
    if (u.RingW > 0.0 && outerSDF(p) < 0.0) {
      base = mix(base, warmRamp(0.75).mul(luma(base) * 1.3 + 0.04), u.CW);
    }
    base = base.add(vec3(1.0, 0.96, 0.93).mul(wv));

    if (sd > 2.0) return vec4(clamp(base, 0.0, 1.0), 1.0);

    const e = 0.75;
    const hx = heightAt(p.add(vec2(e, 0.0))) - heightAt(p.sub(vec2(e, 0.0)));
    const hy = heightAt(p.add(vec2(0.0, e))) - heightAt(p.sub(vec2(0.0, e)));
    const hC = heightAt(p);
    const N = normalize(vec3((-hx / (2.0 * e)) * u.Depth, (-hy / (2.0 * e)) * u.Depth, 1.0));
    const gN = length(N.xy) > 1e-4 ? normalize(N.xy) : vec2(0.0);
    const edgeX = clamp(-sd / max(u.Bezel, 0.5), 0.0, 1.0);
    const Iv = vec3(0.0, 0.0, -1.0);
    let acc = vec3(0.0);
    for (let i = 0; i < 7; i++) {
      const kv = (3.0 - float(i)) / 3.0;
      const ior = u.Ior + u.Disp * kv;
      const Rv = refract(Iv, N, 1.0 / ior);
      let disp = Rv.xy.div(max(-Rv.z, 0.25)).mul(u.Depth);
      const dl = length(disp);
      disp = disp.mul(min(1.0, (u.MaxDisp * (1.0 + 0.25 * u.Disp * kv * 10.0)) / max(dl, 1e-3)) * u.RefrSign);
      const mag = u.Mag * (1.0 + u.Disp * 0.04 * kv);
      const s = u.LC.add(p.sub(u.LC).div(max(mag, 0.1))).add(disp);
      acc = acc.add(sceneAt(ctx.backdrop, s, sz).mul(specWeight(i)));
    }
    let col = acc;

    const luPre = luma(col);
    let glyph = 0.0;
    if (u.Warm > 0.0) {
      glyph = smoothstep(0.72, 0.9, luPre) * u.Warm;
      const sc = u.LC.add(p.sub(u.LC).div(max(u.Mag, 0.1)));
      let dil = 0.0;
      for (let j = 0; j < 8; j++) {
        const a = float(j) * 0.78539816;
        const dv = vec2(cos(a), sin(a));
        dil +=
          smoothstep(0.72, 0.9, luma(sampleScene(ctx.backdrop, sc.add(dv.mul(3.5)), sz))) +
          smoothstep(0.72, 0.9, luma(sampleScene(ctx.backdrop, sc.add(dv.mul(7.0)), sz)));
      }
      const halo = clamp((dil / 16.0) * 1.6 - glyph, 0.0, 1.0) * u.Warm;
      const lr = p.sub(u.LC).div(max(u.LH, 1.0));
      const rad = clamp(length(lr), 0.0, 1.0);
      const wc = mix(vec3(1.0, 0.851, 0.659), vec3(1.0, 0.702, 0.780), smoothstep(0.25, 0.8, rad));
      const wa = 0.17 * u.Warm * pow(max(hC, 0.0), 1.2) * (1.0 - smoothstep(0.3, 0.95, rad));
      col = vec3(1.0).sub(vec3(1.0).sub(col).mul(vec3(1.0).sub(wc.mul(wa))));
      col = col.add(wc.mul(0.03 * u.Warm * hC * hC * (1.0 - rad)));
      const bzd = (-sd - 5.0) / 3.2;
      const bz = exp(-bzd * bzd);
      col = vec3(1.0).sub(vec3(1.0).sub(col).mul(vec3(1.0).sub(vec3(0.878, 0.482, 0.847).mul(0.34 * u.Warm * bz))));
      col = mix(col, vec3(1.0, 0.788, 0.541), halo * 0.3);
    }

    const bl = sampleSoft(ctx.backdrop, p.sub(gN.mul(24.0)), sz);
    col = mix(col, bl.mul(1.1).add(0.03), u.FrostRim * pow(max(1.0 - edgeX, 0.0), 3.0));
    col = mix(vec3(luma(col)), col, 1.08).mul(1.035).add(0.01);
    col = mix(col, vec3(1.0, 0.902, 0.761), glyph * 0.95);

    const Fv = pow(max(1.0 - N.z, 0.0), 1.6);
    const refl = sampleSoft(ctx.backdrop, p.add(gN.mul(120.0)), sz).mul(1.35).add(0.1);
    col = mix(col, refl, clamp(Fv * u.Fres, 0.0, 0.5));

    const Vv = vec3(0.0, 0.0, 1.0);
    const Lk = normalize(u.Light3);
    const Lb = normalize(vec3(-u.Light3.x, -u.Light3.y, u.Light3.z));
    const sk = pow(max(dot(reflect(Lk.neg(), N), Vv), 0.0), 18.0);
    const sb = pow(max(dot(reflect(Lb.neg(), N), Vv), 0.0), 26.0);
    col = col.add(sk * 0.75).add(vec3(0.85, 0.92, 1.0).mul(sb * 0.28));

    if (u.RGl.y > 0.0) {
      const an = atan2(p.y - u.LC.y, p.x - u.LC.x);
      const da = mod(an - u.RGl.x + 3.14159, 6.28318) - 3.14159;
      const wg = u.RingW > 0.0 ? 0.35 + 0.65 * hC : 0.1 + 0.9 * pow(max(1.0 - edgeX, 0.0), 2.0);
      col = col.add(exp((-da * da) / 0.09) * u.RGl.y * wg);
    }
    col = col.add(vec3(1.0, 0.96, 0.93).mul(wv));

    const facing = dot(gN, normalize(u.Light3.xy));
    const lit = pow(max(facing, 0.0), 2.0) + 0.55 * pow(max(-facing, 0.0), 2.0);
    const line = clamp(1.0 - abs(-sd - 0.8), 0.0, 1.0);
    col = mix(col, vec3(1.0), line * (0.28 + 0.62 * lit));
    col = col.add(exp(-(-sd) / 5.0) * (0.05 + 0.14 * lit) * u.RimGlow);
    col = mix(col, vec3(1.0), u.Ring * smoothstep(6.5, 3.0, -sd) * (0.55 + 0.45 * lit));
    col = col.mul(1.0 - 0.08 * (1.0 - edgeX) * max(-facing, 0.0) * (1.0 - lit));

    const lp = p.sub(u.LC).div(max(u.LH, 1.0));
    const gpd = (dot(lp, normalize(vec2(1.0, -0.4))) - u.Glint) / 0.1;
    col = col.add(exp(-gpd * gpd) * edgeX * 0.05);

    let cov = clamp(0.5 - sd, 0.0, 1.0) * u.On;
    if (u.Bead.z > 0.0) {
      const dp = p.sub(u.LC);
      const q = vec2(u.LM.x * dp.x + u.LM.z * dp.y, u.LM.y * dp.x + u.LM.w * dp.y);
      const dMain = sdRoundBox(q, u.LH, u.LR);
      const dB = length(p.sub(u.Bead.xy)) - u.Bead.z;
      cov *= mix(1.0, u.BeadKA.y, smoothstep(-3.0, 3.0, dMain - dB));
    }

    return vec4(clamp(mix(base, col, cov), 0.0, 1.0), 1.0);
  });
}
