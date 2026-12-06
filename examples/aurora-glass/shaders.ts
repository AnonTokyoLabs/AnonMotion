// Pure TypeScript GPU shaders for 12-aurora-glass ("Aurora — think in light").
// Faithful 1:1 port of FS_AURORA, FS_CARD, FS_LENS, and FS_FINAL.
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
  rectSize,
  backdropSample,
  type Float,
  type Int,
  type Vec2,
  type Vec3,
  type Vec4,
} from "@anonmotion/shader";

const sdRoundBox = defineShaderFunction((p: Vec2, b: Vec2, r: Float): Float => {
    const rr = min(r, min(b.x, b.y));
    const q = abs(p) - b + vec2(rr);
    return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - rr;
  }
);

const luma = defineShaderFunction((c: Vec3): Float => {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
});

const hash12 = defineShaderFunction((p: Vec2): Float => {
  let p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
});

const hash22 = defineShaderFunction((p: Vec2): Vec2 => {
  let p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((p3.xx + p3.yz) * p3.zy);
});

const mod289v3 = defineShaderFunction((x: Vec3): Vec3 => {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
});

const mod289v4 = defineShaderFunction((x: Vec4): Vec4 => {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
});

const permute = defineShaderFunction((x: Vec4): Vec4 => {
  return mod289v4((x * 34.0 + vec4(10.0)) * x);
});

const taylorInvSqrt = defineShaderFunction((r: Vec4): Vec4 => {
  return vec4(1.79284291400159) - r * 0.85373472095314;
});

const snoise = defineShaderFunction((v: Vec3): Float => {
  const Cx = 1.0 / 6.0;
  const Cy = 1.0 / 3.0;
  let ii = floor(v + vec3(dot(v, vec3(Cy))));
  const x0 = v - ii + vec3(dot(ii, vec3(Cx)));
  const g = step(x0.yzx, x0.xyz);
  const lv = vec3(1.0) - g;
  const i1 = min(g.xyz, lv.zxy);
  const i2 = max(g.xyz, lv.zxy);
  const x1 = x0 - i1 + vec3(Cx);
  const x2 = x0 - i2 + vec3(Cy);
  const x3 = x0 - vec3(0.5);
  ii = mod289v3(ii);
  const p = permute(
    permute(
      permute(vec4(ii.z) + vec4(0.0, i1.z, i2.z, 1.0)) +
        vec4(ii.y) +
        vec4(0.0, i1.y, i2.y, 1.0)
    ) +
      vec4(ii.x) +
      vec4(0.0, i1.x, i2.x, 1.0)
  );
  const n_ = 0.142857142857;
  const ns = vec3(2.0 * n_, 0.5 * n_ - 1.0, n_ - 0.0);
  const j = p - floor(p * ns.z * ns.z) * 49.0;
  const x_ = floor(j * ns.z);
  const y_ = floor(j - x_ * 7.0);
  const xv = x_ * ns.x + vec4(ns.y);
  const yv = y_ * ns.x + vec4(ns.y);
  const hv = vec4(1.0) - abs(xv) - abs(yv);
  const b0 = vec4(xv.x, xv.y, yv.x, yv.y);
  const b1 = vec4(xv.z, xv.w, yv.z, yv.w);
  const s0 = floor(b0) * 2.0 + vec4(1.0);
  const s1 = floor(b1) * 2.0 + vec4(1.0);
  const sh = -step(hv, vec4(0.0));
  const a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  const a1 = b1.xzyw + s1.xzyw * sh.zzww;
  let p0 = vec3(a0.x, a0.y, hv.x);
  let p1 = vec3(a0.z, a0.w, hv.y);
  let p2 = vec3(a1.x, a1.y, hv.z);
  let p3 = vec3(a1.z, a1.w, hv.w);
  const nm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= nm.x;
  p1 *= nm.y;
  p2 *= nm.z;
  p3 *= nm.w;
  let mv = max(vec4(0.5) - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), vec4(0.0));
  mv = mv * mv;
  return 105.0 * dot(mv * mv, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
});

const planeLocalBg = defineShaderFunction((p: Vec2, C: Vec3, U: Vec3, V: Vec3, N: Vec3, u?: any): Vec2 => {
    const d = normalize(vec3(p.x - 960.0, p.y - 540.0, u.Focal));
    const tt = dot(C - u.CamO.xyz, N) / dot(d, N);
    const P = u.CamO.xyz + d * tt;
    const r = P - C;
    return vec2(dot(r, U), dot(r, V));
  }
);

export const AURORA_BG_SHADER = defineShader({
  uniforms: {
    Res: t.vec2,
    Time: t.float,
    Blob: t.array(t.vec4, 7),
    BlobE: t.array(t.vec4, 7),
    BlobC: t.array(t.vec4, 7),
    Base: t.vec4,
    Gain: t.float,
    Warp: t.float,
    Ripple: t.vec4,
    CamO: t.vec4,
    Focal: t.float,
    SC: t.array(t.vec4, 3),
    SU: t.array(t.vec4, 3),
    SV: t.array(t.vec4, 3),
    SN: t.array(t.vec4, 3),
    SH: t.array(t.vec4, 3),
    Motes: t.float,
  },
  helpers: [
    sdRoundBox,
    hash12,
    hash22,
    mod289v3,
    mod289v4,
    permute,
    taylorInvSqrt,
    snoise,
    planeLocalBg,
  ],
  fragment: (pos, u) => {
    const sz = rectSize();
    const p = (pos / max(sz, vec2(1.0))) * u.Res;
    const q = p / 1080.0;
    const t = u.Time;

    const w = vec2(
      snoise(vec3(q * 0.9, t * 0.035)),
      snoise(vec3(q * 0.9 + vec2(5.2, 1.3), t * 0.035 + 11.0))
    );
    const w2 = vec2(
      snoise(vec3(q * 2.1 + vec2(3.1), t * 0.06)),
      snoise(vec3(q * 2.1 + vec2(8.4), t * 0.06 + 4.0))
    );
    let pw = p + w * u.Warp + w2 * u.Warp * 0.3;

    const rd = p - u.Ripple.xy;
    const rl = length(rd);
    const rr = (rl - u.Ripple.z) / 170.0;
    const ring = exp(-rr * rr) * u.Ripple.w;
    pw += (rd / max(rl, 1.0)) * ring * 46.0;

    let acc = vec3(0.0);
    let ws = 0.0;
    for (let i = 0; i < 7; i++) {
      let d = pw - u.Blob[i].xy;
      const ca = cos(u.BlobE[i].y);
      const sa = sin(u.BlobE[i].y);
      d = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) / vec2(max(u.Blob[i].z, 1.0), max(u.BlobE[i].x, 1.0));
      const gv = exp(-dot(d, d)) * u.Blob[i].w;
      acc += u.BlobC[i].xyz * gv;
      ws += gv;
    }
    const mixc = acc / max(ws, 1e-4);
    const cov = pow(max(1.0 - exp(-ws * 1.5), 0.0), 1.3);
    let col = mix(u.Base.xyz, mixc, cov) + acc * 0.07;
    const core = smoothstep(0.75, 2.1, ws);
    col = mix(col, col * 1.22 + vec3(0.035, 0.03, 0.07), core * 0.55);
    col *= u.Gain * (1.0 + ring * 0.2);
    col += vec3(0.50, 0.36, 1.0) * ring * 0.045 * cov;

    const silk = snoise(vec3(p.x / 260.0 + w.x * 0.8, p.y / 1400.0, t * 0.05));
    col *= 1.0 + silk * 0.05 * cov;

    // Bokeh light motes
    if (u.Motes > 0.0) {
      let mv = vec3(0.0);
      const lockK = smoothstep(7.0, 7.6, t);
      for (let i = 0; i < 10; i++) {
        const fi = float(i);
        const hh = hash22(vec2(fi * 1.37 + 0.2, fi * 7.11 + 0.7));
        const vel = (hash22(vec2(fi, 3.1)) - vec2(0.5)) * vec2(10.0, 6.0) + vec2(2.0, -3.0);
        const mp = hh * vec2(1880.0, 1040.0) + vec2(20.0) + vel * t;
        const sig = mix(3.0, 5.0, hash12(vec2(fi, 4.4)));
        const amp = mix(0.12, 0.25, hash12(vec2(fi, 5.5)));
        const tw = 0.8 + 0.2 * sin(t * (0.5 + hash12(vec2(fi, 2.2))) + fi * 2.1);
        const bd = abs(mp - vec2(960.0, 600.0)) - vec2(380.0, 150.0);
        const keep = mix(1.0, smoothstep(0.0, 70.0, max(bd.x, bd.y)), lockK);
        const d = length(p - mp);
        mv += vec3(0.86, 0.9, 1.0) * exp((-d * d) / (2.0 * sig * sig)) * amp * tw * keep;
      }
      col += mv * u.Motes * (0.55 + 0.45 * cov);
    }

    // Perspective card drop shadows onto the aurora light field
    for (let k = 0; k < 3; k++) {
      if (u.SH[k].w <= 0.0) {
        continue;
      }
      const L = planeLocalBg(p - vec2(0.0, 34.0), u.SC[k].xyz, u.SU[k].xyz, u.SV[k].xyz, u.SN[k].xyz);
      const sd = sdRoundBox(L, u.SH[k].xy, u.SH[k].z);
      const sh = 1.0 - smoothstep(-46.0, 84.0, sd);
      col *= 1.0 - sh * 0.34 * u.SH[k].w;
    }

    return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
  },
});

const planeLocalCard = defineShaderFunction((p: Vec2, u?: any): Vec2 => {
  const d = normalize(vec3(p.x - 960.0, p.y - 540.0, u.Focal));
  const tt = dot(u.C.xyz - u.CamO.xyz, u.N.xyz) / dot(d, u.N.xyz);
  const P = u.CamO.xyz + d * tt;
  const r = P - u.C.xyz;
  return vec2(dot(r, u.U.xyz), dot(r, u.V.xyz));
});

const frostedBackdrop = defineShaderFunction((p: Vec2, sz: Vec2, rad: Float, u?: any): Vec3 => {
    const sc = sz / max(u.Res, vec2(1.0));
    let c = backdropSample(p * sc).rgb * 0.16;
    const r1 = rad * 0.55;
    const r2 = rad * 1.15;
    for (let k = 0; k < 8; k++) {
      const a1 = float(k) * 0.78539816;
      const a2 = a1 + 0.39269908;
      c += backdropSample((p + vec2(cos(a1), sin(a1)) * r1) * sc).rgb * 0.065;
      c += backdropSample((p + vec2(cos(a2), sin(a2)) * r2) * sc).rgb * 0.040;
    }
    return c;
  }
);

export const CARD_GLASS_SHADER = defineShader({
  uniforms: {
    Res: t.vec2,
    CamO: t.vec4,
    Focal: t.float,
    C: t.vec4,
    U: t.vec4,
    V: t.vec4,
    N: t.vec4,
    Half: t.vec2,
    Rad: t.float,
    Opacity: t.float,
    Frost: t.float,
    Defocus: t.float,
    Light: t.vec2,
    Sheen: t.float,
    Glint: t.vec2,
    Edge: t.float,
    Catch: t.vec2,
    ProjScale: t.float,
    BlurPx: t.float,
  },
  helpers: [ sdRoundBox, luma, planeLocalCard, frostedBackdrop ],
  fragment: (pos, u) => {
    if (u.Opacity <= 0.001) {
      return vec4(0.0);
    }
    const sz = rectSize();
    const p = (pos / max(sz, vec2(1.0))) * u.Res;
    const L = planeLocalCard(p);
    const sd = sdRoundBox(L, u.Half, u.Rad);
    const pxw = 1.0 / max(u.ProjScale, 0.2);
    const sdS = sd / pxw;
    const dw = max(u.Defocus, 0.5);
    const cov = clamp(0.5 - sdS / (2.0 * dw), 0.0, 1.0);
    if (cov <= 0.001) {
      return vec4(0.0);
    }

    const r = min(u.Rad, min(u.Half.x, u.Half.y));
    const qq = abs(L) - u.Half + vec2(r);
    let g = vec2(0.0, 1.0);
    if (qq.x > 0.0 && qq.y > 0.0) {
      g = normalize(qq);
    } else if (qq.x > qq.y) {
      g = vec2(1.0, 0.0);
    }
    g *= sign(L + vec2(1e-6));

    const inside = -sdS;
    const rim = 1.0 - smoothstep(0.0, 13.0, inside);
    const offs = -g * pow(max(rim, 0.0), 1.3) * 24.0;
    let bb = frostedBackdrop(p + offs, sz, max(u.BlurPx, 2.0));

    const lv = luma(bb);
    bb = max(mix(vec3(lv), bb, 1.0 + 0.38 * u.Frost), vec3(0.0));
    let col = bb * 1.02 + vec3(0.085) * u.Frost + vec3(0.012, 0.012, 0.03);

    const facing = clamp(dot(g, u.Light) * 0.5 + 0.5, 0.0, 1.0);
    col += vec3(1.0) * (1.0 - smoothstep(0.0, 26.0, inside)) * (0.018 + 0.05 * facing * facing);

    const uvn = L / max(u.Half, vec2(1.0));
    const band = dot(uvn, normalize(vec2(0.8, 0.6)));
    const shd = (band - u.Sheen) / 0.45;
    col += vec3(1.0) * 0.045 * exp(-shd * shd);
    const gld = (band - u.Glint.x) / 0.16;
    col += vec3(0.93, 0.95, 1.0) * u.Glint.y * exp(-gld * gld) * (0.6 + 0.4 * smoothstep(0.0, 30.0, inside));
    col += vec3(1.0) * 0.035 * (1.0 - clamp((uvn.y + uvn.x * 0.4 + 1.0) * 0.5, 0.0, 1.0));

    const sw = 0.9 + (dw - 0.5) * 1.5;
    const stroke = clamp(1.0 - abs(inside - sw) / sw, 0.0, 1.0) * (0.9 / sw);
    const sa = min(mix(0.14, 0.7, pow(max(facing, 0.0), 1.6)) * u.Edge, 0.95);
    col = mix(col, vec3(1.0), stroke * sa);

    if (u.Catch.y > 0.0) {
      const cc = vec2(u.Half.x - r, -u.Half.y + r);
      let sP = 0.0;
      if (L.x < cc.x) {
        sP = L.x - cc.x;
      } else if (L.y > cc.y) {
        sP = r * 1.5708 + (L.y - cc.y);
      } else {
        sP = r * (atan2(L.y - cc.y, L.x - cc.x) + 1.5708);
      }
      const dd = sP - u.Catch.x;
      let tail = 0.0;
      if (dd < 0.0) {
        tail = 0.4 * exp(dd / 55.0);
      }
      const along = exp((-dd * dd) / 180.0) + tail;
      const bandC = clamp(1.0 - abs(inside - sw) / (sw + 0.35), 0.0, 1.0);
      col += vec3(1.0, 0.97, 0.93) * along * u.Catch.y * (bandC * 1.2 + 0.22 * exp(-inside / 6.0));
    }

    const alpha = cov * u.Opacity;
    return vec4(clamp(col, vec3(0.0), vec3(1.0)) * alpha, alpha);
  },
});

const smin = defineShaderFunction((a: Float, b: Float, k: Float): Float => {
    const h = max(k - abs(a - b), 0.0) / max(k, 1e-4);
    return min(a, b) - h * h * k * 0.25;
  }
);

const outerSDF = defineShaderFunction((p: Vec2, u?: any): Float => {
  const dp = p - u.LC;
  const q = vec2(u.LM.x * dp.x + u.LM.z * dp.y, u.LM.y * dp.x + u.LM.w * dp.y);
  let d = sdRoundBox(q, u.LH, u.LR);
  if (u.Bead.z > 0.0) {
    const d2 = length(p - u.Bead.xy) - u.Bead.z;
    if (u.BeadKA.x > 0.5) {
      d = smin(d, d2, u.BeadKA.x);
    } else {
      d = min(d, d2);
    }
  }
  return d;
});

const lensSDF = defineShaderFunction((p: Vec2, u?: any): Float => {
  const d = outerSDF(p);
  if (u.RingW > 0.0) {
    return max(d, -d - u.RingW);
  }
  return d;
});

const warmRamp = defineShaderFunction((h: Float): Vec3 => {
  const a = vec3(0.878, 0.482, 0.847);
  const b = vec3(1.0, 0.702, 0.780);
  const c = vec3(1.0, 0.851, 0.659);
  if (h < 0.5) {
    return mix(a, b, h * 2.0);
  }
  return mix(b, c, h * 2.0 - 1.0);
});

const heightAt = defineShaderFunction((p: Vec2, u?: any): Float => {
  const d = -lensSDF(p);
  const x = clamp(d / max(u.Bezel, 0.5), 0.0, 1.0);
  return pow(max(1.0 - pow(max(1.0 - x, 0.0), u.BzExp), 0.0), 1.0 / max(u.BzExp, 0.1));
});

const sampleScene = defineShaderFunction((p: Vec2, sz: Vec2, u?: any): Vec3 => {
    return backdropSample((p / max(u.Res, vec2(1.0))) * sz).rgb;
  }
);

const sampleSoft = defineShaderFunction((p: Vec2, sz: Vec2): Vec3 => {
    let s = sampleScene(p, sz) * 0.20;
    s += sampleScene(p + vec2(14.0, 0.0), sz) * 0.20;
    s += sampleScene(p + vec2(-14.0, 0.0), sz) * 0.20;
    s += sampleScene(p + vec2(0.0, 14.0), sz) * 0.20;
    s += sampleScene(p + vec2(0.0, -14.0), sz) * 0.20;
    return s;
  }
);

const sceneAt = defineShaderFunction((p: Vec2, sz: Vec2, u?: any): Vec3 => {
    const c = sampleScene(p, sz);
    const s = lensSDF(p - vec2(0.0, 8.0 + 22.0 * u.Lift));
    const soft = 8.0 + 30.0 * u.Lift;
    const sh = (1.0 - smoothstep(-soft, soft * 1.8, s)) * (0.16 + 0.16 * u.Lift) * u.On;
    const rr = min(u.LH.x, u.LH.y);
    const ca = smoothstep(-0.25 * rr, -0.85 * rr, s) * u.Caustic * u.On;
    return c * (1.0 - sh) + c * ca * mix(vec3(1.0), vec3(1.3, 0.95, 0.68), u.Warm);
  }
);

const specWeight = defineShaderFunction((i: Int): Vec3 => {
  if (i === 0) {
    return vec3(0.00, 0.00, 0.30);
  } else if (i === 1) {
    return vec3(0.00, 0.10, 0.40);
  } else if (i === 2) {
    return vec3(0.00, 0.25, 0.25);
  } else if (i === 3) {
    return vec3(0.05, 0.35, 0.05);
  } else if (i === 4) {
    return vec3(0.25, 0.25, 0.00);
  } else if (i === 5) {
    return vec3(0.40, 0.05, 0.00);
  }
  return vec3(0.30, 0.00, 0.00);
});

export const LENS_GLASS_SHADER = defineShader({
  uniforms: {
    Res: t.vec2,
    LC: t.vec2,
    LH: t.vec2,
    LR: t.float,
    LM: t.vec4,
    Bead: t.vec4,
    BeadKA: t.vec2,
    On: t.float,
    Bezel: t.float,
    Depth: t.float,
    Ior: t.float,
    Disp: t.float,
    Mag: t.float,
    RefrSign: t.float,
    MaxDisp: t.float,
    Lift: t.float,
    Glint: t.float,
    Light3: t.vec4,
    FrostRim: t.float,
    RimGlow: t.float,
    Ring: t.float,
    Caustic: t.float,
    Fres: t.float,
    BzExp: t.float,
    RingW: t.float,
    Warm: t.float,
    CW: t.float,
    RGl: t.vec2,
    Wave: t.vec4,
  },
  helpers: [
    sdRoundBox,
    luma,
    smin,
    outerSDF,
    lensSDF,
    warmRamp,
    heightAt,
    sampleScene,
    sampleSoft,
    sceneAt,
    specWeight,
  ],
  fragment: (pos, u) => {
    if (u.On <= 0.0) {
      return vec4(0.0);
    }
    const sz = rectSize();
    const p = (pos / max(sz, vec2(1.0))) * u.Res;
    const sd = lensSDF(p);

    const wr = p - u.LC;
    const wl = length(wr);
    const wx = (wl - u.Wave.x) / 9.0;
    const wd = (wl - u.Wave.x) / 15.0;
    const wv = u.Wave.y * exp(-wd * wd);

    let pw = p;
    if (u.Wave.z > 0.0 && wl > 1.0) {
      pw = p - (wr / wl) * u.Wave.z * wx * exp(-wx * wx) * (1.0 - 0.7 * smoothstep(628.0, 662.0, p.y));
    }

    let base = vec3(0.0);
    if (u.RingW > 0.0 && sd > 0.0 && sd < 16.0) {
      const gg = vec2(
        lensSDF(p + vec2(1.0, 0.0)) - lensSDF(p - vec2(1.0, 0.0)),
        lensSDF(p + vec2(0.0, 1.0)) - lensSDF(p - vec2(0.0, 1.0))
      );
      const nr = 1.0 - sd / 16.0;
      base = sceneAt(pw + normalize(gg + vec2(1e-5)) * 2.4 * nr * nr, sz);
    } else {
      base = sceneAt(pw, sz);
    }
    if (u.RingW > 0.0 && outerSDF(p) < 0.0) {
      base = mix(base, warmRamp(0.75) * (luma(base) * 1.3 + 0.04), u.CW);
    }
    base += vec3(1.0, 0.96, 0.93) * wv;

    if (sd > 2.0) {
      return vec4(clamp(base, vec3(0.0), vec3(1.0)), 1.0);
    }

    const e = 0.75;
    const hx = heightAt(p + vec2(e, 0.0)) - heightAt(p - vec2(e, 0.0));
    const hy = heightAt(p + vec2(0.0, e)) - heightAt(p - vec2(0.0, e));
    const hC = heightAt(p);
    const N = normalize(vec3((-hx / (2.0 * e)) * u.Depth, (-hy / (2.0 * e)) * u.Depth, 1.0));
    let gN = vec2(0.0);
    if (length(N.xy) > 1e-4) {
      gN = normalize(N.xy);
    }
    const edgeX = clamp(-sd / max(u.Bezel, 0.5), 0.0, 1.0);
    const Iv = vec3(0.0, 0.0, -1.0);
    let acc = vec3(0.0);
    for (let i = 0; i < 7; i++) {
      const kv = (3.0 - float(i)) / 3.0;
      const ior = u.Ior + u.Disp * kv;
      const Rv = refract(Iv, N, 1.0 / ior);
      let disp = (Rv.xy / max(-Rv.z, 0.25)) * u.Depth;
      const dl = length(disp);
      disp *= min(1.0, (u.MaxDisp * (1.0 + 0.25 * u.Disp * kv * 10.0)) / max(dl, 1e-3)) * u.RefrSign;
      const mag = u.Mag * (1.0 + u.Disp * 0.04 * kv);
      const s = u.LC + (p - u.LC) / max(mag, 0.1) + disp;
      acc += sceneAt(s, sz) * specWeight(i);
    }
    let col = acc;

    const luPre = luma(col);
    let glyph = 0.0;
    if (u.Warm > 0.0) {
      glyph = smoothstep(0.72, 0.9, luPre) * u.Warm;
      const sc = u.LC + (p - u.LC) / max(u.Mag, 0.1);
      let dil = 0.0;
      for (let j = 0; j < 8; j++) {
        const a = float(j) * 0.78539816;
        const dv = vec2(cos(a), sin(a));
        dil +=
          smoothstep(0.72, 0.9, luma(sampleScene(sc + dv * 3.5, sz))) +
          smoothstep(0.72, 0.9, luma(sampleScene(sc + dv * 7.0, sz)));
      }
      const halo = clamp((dil / 16.0) * 1.6 - glyph, 0.0, 1.0) * u.Warm;
      const lr = (p - u.LC) / max(u.LH, vec2(1.0));
      const rad = clamp(length(lr), 0.0, 1.0);
      const wc = mix(vec3(1.0, 0.851, 0.659), vec3(1.0, 0.702, 0.780), smoothstep(0.25, 0.8, rad));
      const wa = 0.17 * u.Warm * pow(max(hC, 0.0), 1.2) * (1.0 - smoothstep(0.3, 0.95, rad));
      col = vec3(1.0) - (vec3(1.0) - col) * (vec3(1.0) - wc * wa);
      col += wc * 0.03 * u.Warm * hC * hC * (1.0 - rad);
      const bzd = (-sd - 5.0) / 3.2;
      const bz = exp(-bzd * bzd);
      col = vec3(1.0) - (vec3(1.0) - col) * (vec3(1.0) - vec3(0.878, 0.482, 0.847) * 0.34 * u.Warm * bz);
      col = mix(col, vec3(1.0, 0.788, 0.541), halo * 0.3);
    }

    const bl = sampleSoft(p - gN * 24.0, sz);
    col = mix(col, bl * 1.1 + vec3(0.03), u.FrostRim * pow(max(1.0 - edgeX, 0.0), 3.0));
    col = mix(vec3(luma(col)), col, 1.08) * 1.035 + vec3(0.01);
    col = mix(col, vec3(1.0, 0.902, 0.761), glyph * 0.95);

    const Fv = pow(max(1.0 - N.z, 0.0), 1.6);
    const refl = sampleSoft(p + gN * 120.0, sz) * 1.35 + vec3(0.1);
    col = mix(col, refl, clamp(Fv * u.Fres, 0.0, 0.5));

    const Vv = vec3(0.0, 0.0, 1.0);
    const Lk = normalize(u.Light3.xyz);
    const Lb = normalize(vec3(-u.Light3.x, -u.Light3.y, u.Light3.z));
    const sk = pow(max(dot(reflect(-Lk, N), Vv), 0.0), 18.0);
    const sb = pow(max(dot(reflect(-Lb, N), Vv), 0.0), 26.0);
    col += vec3(1.0) * sk * 0.75 + vec3(0.85, 0.92, 1.0) * sb * 0.28;

    if (u.RGl.y > 0.0) {
      const an = atan2(p.y - u.LC.y, p.x - u.LC.x);
      const da = mod(an - u.RGl.x + 3.14159, 6.28318) - 3.14159;
      let wg = 0.1 + 0.9 * pow(max(1.0 - edgeX, 0.0), 2.0);
      if (u.RingW > 0.0) {
        wg = 0.35 + 0.65 * hC;
      }
      col += vec3(1.0) * exp((-da * da) / 0.09) * u.RGl.y * wg;
    }
    col += vec3(1.0, 0.96, 0.93) * wv;

    const facing = dot(gN, normalize(u.Light3.xy));
    const lit = pow(max(facing, 0.0), 2.0) + 0.55 * pow(max(-facing, 0.0), 2.0);
    const line = clamp(1.0 - abs(-sd - 0.8), 0.0, 1.0);
    col = mix(col, vec3(1.0), line * (0.28 + 0.62 * lit));
    col += vec3(1.0) * exp(-(-sd) / 5.0) * (0.05 + 0.14 * lit) * u.RimGlow;
    col = mix(col, vec3(1.0), u.Ring * smoothstep(6.5, 3.0, -sd) * (0.55 + 0.45 * lit));
    col *= 1.0 - 0.08 * (1.0 - edgeX) * max(-facing, 0.0) * (1.0 - lit);

    const lp = (p - u.LC) / max(u.LH, vec2(1.0));
    const gpd = (dot(lp, normalize(vec2(1.0, -0.4))) - u.Glint) / 0.1;
    col += vec3(exp(-gpd * gpd) * edgeX * 0.05);

    let cov = clamp(0.5 - sd, 0.0, 1.0) * u.On;
    if (u.Bead.z > 0.0) {
      const dp = p - u.LC;
      const q = vec2(u.LM.x * dp.x + u.LM.z * dp.y, u.LM.y * dp.x + u.LM.w * dp.y);
      const dMain = sdRoundBox(q, u.LH, u.LR);
      const dB = length(p - u.Bead.xy) - u.Bead.z;
      cov *= mix(1.0, u.BeadKA.y, smoothstep(-3.0, 3.0, dMain - dB));
    }

    return vec4(clamp(mix(base, col, cov), vec3(0.0), vec3(1.0)), 1.0);
  },
});
