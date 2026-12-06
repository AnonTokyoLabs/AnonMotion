// Pure TypeScript GPU Shaders for 10-synthwave (NEON DRIVE · Midnight):
// 1. synthwaveWorldShaderSrc: Full-res 1920x1080 raycasted 3D synthwave sky, stars, shooting star,
//    banded scrolling sun + halo, wireframe ridged mountains, perspective neon floor grid + beat
//    shockwave + car shadow/taillight streaks + sun reflection + hot horizon line.
// 2. synthwaveChromeEffectSrc: LayerEffect shading the NEON DRIVE text mask with the exact
//    11-stop chrome sky-to-sunset gradient, perspective horizon grid reflections, bevel highlights,
//    sweeping diagonal specular glint, and slam flash.
// 3. synthwaveVhsEffectSrc: LayerEffect porting the exact VHS post-pass (tracking wobble,
//    rolling snow band, line tears, head switch, YIQ chroma lag, RGB split, red smear, static,
//    bloom lift, slam flash, 3px CRT scanlines, grain, vignette, 4:3->16:9 mask, CRT power-off).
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
  asin,
  atan2,
  pow,
  exp,
  abs,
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
  layerSample,
  type Float,
  type Vec2,
  type Vec3,
} from "@anonmotion/shader";

const h11 = defineShaderFunction((p: Float): Float => {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
});

const h21 = defineShaderFunction((p: Vec2): Float => {
  let p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
});

const vn = defineShaderFunction((x: Float): Float => {
  const i = floor(x);
  let f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(h11(i), h11(i + 1.0), f);
});

const vnoise = defineShaderFunction((p: Vec2): Float => {
  const i = floor(p);
  let f = fract(p);
  f = f * f * (vec2(3.0) - f * 2.0);
  const a = h21(i);
  const b = h21(i + vec2(1.0, 0.0));
  const c = h21(i + vec2(0.0, 1.0));
  const d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
});

const ridged = defineShaderFunction((x: Float, z: Float): Float => {
    let s = 0.0;
    let a = 0.55;
    let f = 1.0;
    for (let o = 0; o < 4; o++) {
      const n = vnoise(vec2(x * f, z * f)) * 2.0 - 1.0;
      s += a * (1.0 - abs(n));
      a *= 0.5;
      f *= 2.03;
    }
    return s;
  }
);

const segd = defineShaderFunction((p: Vec2, a: Vec2, b: Vec2): Float => {
    const pa = p - a;
    const ba = b - a;
    const h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    return length(pa - ba * h);
  }
);

const streak = defineShaderFunction((v: Vec3, camPos: Vec3, lx: Float, lz: Float, wz: Float, u?: any): Float => {
    const l = normalize(vec3(lx, 0.0, lz) - camPos);
    const de = l.y - v.y;
    const da =
      atan2(v.x, -v.z) -
      atan2(l.x, -l.z) +
      0.0035 * sin(wz * 1.9 + u.Time * 5.0) * min(max(de, 0.0) * 10.0, 1.0);
    const sg = 0.0048 + max(de, 0.0) * 0.04;
    return exp((-da * da) / (2.0 * sg * sg)) * exp(-max(de, 0.0) * 5.0) * smoothstep(-0.001, 0.01, de);
  }
);

const mtnHeight = defineShaderFunction((mx: Float, mz: Float): Float => {
    const ax = abs(mx);
    const env = smoothstep(150.0, 530.0, ax) * (0.45 + 0.55 * smoothstep(-190.0, 190.0, -mz));
    const r = ridged(mx * 0.0042 + 3.1, mz * 0.006);
    return max(0.0, env * (18.0 + 150.0 * pow(max(r, 0.0), 1.6) * 0.75));
  }
);

export const synthwaveWorldShaderSrc = defineShader({
  uniforms: {
    Time: t.float,
    Frame: t.float,
    SunTime: t.float,
    PulseAge: t.float,
    Pulse: t.float,
    Lift: t.float,
    Shoot: t.float,
    Blur: t.float,
    CarI: t.float,
    SunPx: t.float,
    CamPosX: t.float,
    CamPosY: t.float,
    CamPosZ: t.float,
    CamRightX: t.float,
    CamRightY: t.float,
    CamRightZ: t.float,
    CamUpX: t.float,
    CamUpY: t.float,
    CamUpZ: t.float,
    CamFwdX: t.float,
    CamFwdY: t.float,
    CamFwdZ: t.float,
    TanHalfFov: t.float,
    TLlX: t.float,
    TLlZ: t.float,
    TLrX: t.float,
    TLrZ: t.float,
  },
  helpers: [ h21, vnoise, ridged, segd, streak, mtnHeight ],
  fragment: (pos, u) => {
    // Reconstruct world ray from exact shift-lens camera (horizon at y = 540 + 75 = 615)
    const fpx = 540.0 / max(u.TanHalfFov, 0.01);
    const rx = (pos.x - 960.0) / fpx;
    const ry = (615.0 - pos.y) / fpx;

    const camPos = vec3(u.CamPosX, u.CamPosY, u.CamPosZ);
    const camR = vec3(u.CamRightX, u.CamRightY, u.CamRightZ);
    const camU = vec3(u.CamUpX, u.CamUpY, u.CamUpZ);
    const camF = vec3(u.CamFwdX, u.CamFwdY, u.CamFwdZ);

    const d = normalize(camF + camR * rx + camU * ry);
    // Derivative of elevation per pixel (approx 1/fpx)
    const dpy = 1.0 / fpx;
    const haze = vec3(1.0, 0.24, 0.55);

    const e = d.y;
    const pxa = e / max(dpy, 1e-6);

    // ---------- SKY ----------
    let col = vec3(0.46, 0.07, 0.40);
    col = mix(col, vec3(0.30, 0.05, 0.40), smoothstep(0.015, 0.13, e));
    col = mix(col, vec3(0.10, 0.025, 0.24), smoothstep(0.10, 0.28, e));
    col = mix(col, vec3(0.022, 0.006, 0.07), smoothstep(0.24, 0.50, e));
    const upx = max(pxa, 0.0);
    col += haze * (exp(-upx / 12.0) * 0.50 + exp(-upx / 55.0) * 0.30);
    if (pxa < 0.0) {
      col = haze * 0.45;
    }
    col += vec3(1.0, 0.82, 0.96) * exp((-pxa * pxa) / 2.2) * 1.25;

    // ---------- STARS ----------
    if (e > 0.02) {
      const az = atan2(d.x, -d.z);
      const el = asin(clamp(e, -0.999, 0.999));
      const sp = vec2(az, el) * 70.0;
      const id = floor(sp);
      const fr = fract(sp) - vec2(0.5);
      const hv = h21(id);
      const jit = vec2(h21(id + vec2(7.1, 7.1)), h21(id + vec2(3.7, 3.7))) - vec2(0.5);
      const pxs = max(70.0 * dpy, 1e-4);
      const rad = length(fr - jit * 0.7) / pxs;
      const tw = 0.65 + 0.35 * sin(u.Frame * 0.37 * (1.0 + hv * 3.0) + hv * 40.0);
      const big = step(0.994, hv);
      let denom = 0.7;
      if (big > 0.5) {
        denom = 1.9;
      }
      let star = step(0.88, hv) * exp((-rad * rad) / denom) * (0.35 + 0.65 * fract(hv * 91.0)) * tw;
      const fa = abs((fr - jit * 0.7) / pxs);
      star +=
        big *
        (exp(-fa.x * 0.9) * exp(-fa.y * fa.y * 0.9) + exp(-fa.y * 0.9) * exp(-fa.x * fa.x * 0.9)) *
        0.35 *
        tw;
      star *= smoothstep(0.04, 0.16, e);
      col += vec3(0.95, 0.9, 1.0) * star * 1.7;

      // Shooting star (7.55 - 8.1s)
      if (u.Shoot >= 0.0) {
        const q = vec2(az, el);
        const sA = vec2(-0.62, 0.40);
        const sB = vec2(-0.30, 0.30);
        const hd = mix(sA, sB, u.Shoot);
        const sdir = normalize(sB - sA);
        const tl = hd - sdir * 0.10 * sin(3.14159 * u.Shoot);
        const dd = segd(q, tl, hd) / max(dpy, 1e-5);
        const along = clamp(dot(q - tl, sdir) / 0.10, 0.0, 1.0);
        col += vec3(0.8, 0.95, 1.0) * exp(-dd * dd * 0.35) * along * sin(3.14159 * u.Shoot) * 1.2;
      }
    }
    col *= 1.0 + u.Lift * 0.25;

    // ---------- BANDED SUN (at z = camPos.z - 1150, clipped above horizon) ----------
    if (d.z < -0.1 && e > -0.02) {
      const tSun = -1150.0 / d.z;
      const sunW = camPos + d * tSun;
      const sunCX = u.CamPosX * 0.96;
      // FPX for base FOV=50 is 540 / tan(25 deg) = 1158.034
      const baseFpx = 1158.034;
      const sunR = (250.0 / baseFpx) * 1150.0;
      const sunCY = u.CamPosY + (u.SunPx / baseFpx) * 1150.0;
      const vP = vec2(sunW.x - sunCX, sunW.y - sunCY) / sunR;
      const sr = length(vP);
      if (sr < 2.6 && e >= 0.0) {
        const aa = max(((1150.0 * dpy) / sunR) * 1.2, 0.002);
        const disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, sr);
        const sy = vP.y;
        let sc = mix(vec3(1.0, 0.24, 0.56), vec3(1.0, 0.40, 0.28), smoothstep(-1.0, -0.25, sy));
        sc = mix(sc, vec3(1.0, 0.62, 0.22), smoothstep(-0.3, 0.25, sy));
        sc = mix(sc, vec3(1.0, 0.86, 0.36), smoothstep(0.15, 0.65, sy));
        sc = mix(sc, vec3(1.0, 0.96, 0.62), smoothstep(0.6, 1.0, sy));

        const w = 0.38 - sy;
        const ph = w * 8.5 - u.SunTime * 0.55;
        const gapF = clamp(w * 0.42, 0.0, 0.62) * step(0.0, w);
        const fp = fract(ph);
        const afw = max(((8.5 * (1150.0 * dpy)) / sunR) * 1.2, 0.015);
        const gap = smoothstep(gapF + afw, gapF - afw, fp) * step(0.001, gapF);
        const sa = disc * (1.0 - gap);
        const halo =
          vec3(1.0, 0.28, 0.52) *
          (exp(-max(sr - 1.0, 0.0) * 3.2) * 0.30 + exp(-max(sr - 1.0, 0.0) * 0.9) * 0.10) *
          (1.0 - sa) *
          (1.0 + u.Lift * 0.6);
        col = col * (1.0 - sa) + sc * sa * (0.84 + u.Lift * 0.14) + halo;
      }
    }

    // ---------- WIREFRAME MOUNTAINS (z around camPos.z - 830, flanking sun valley) ----------
    if (d.z < -0.1 && e >= -0.005 && e < 0.32) {
      // Smooth raymarch + bisection through the mountain band z_local in [+190, -190]
      let hitM = 0.0;
      let prevMz = 190.0;
      let hitMz = 190.0;
      let hitMx = 0.0;
      let hitH = 0.0;
      for (let i = 0; i < 24; i++) {
        if (hitM < 0.5) {
          const mz = 190.0 - float(i) * (380.0 / 23.0);
          const tz = (-830.0 + mz) / d.z;
          if (tz > 0.0) {
            const wpt = camPos + d * tz;
            const mx = wpt.x - u.CamPosX * 0.9;
            if (abs(mx) < 950.0) {
              const mh = mtnHeight(mx, mz);
              if (wpt.y <= mh && mh > 0.8) {
                // Refine intersection between prevMz and mz via 4 bisection steps
                let lo = prevMz;
                let hi = mz;
                for (let b = 0; b < 4; b++) {
                  const mid = 0.5 * (lo + hi);
                  const tm = (-830.0 + mid) / d.z;
                  const wm = camPos + d * tm;
                  const mmx = wm.x - u.CamPosX * 0.9;
                  if (wm.y <= mtnHeight(mmx, mid)) {
                    hi = mid;
                  } else {
                    lo = mid;
                  }
                }
                hitMz = hi;
                const th = (-830.0 + hitMz) / d.z;
                const wh = camPos + d * th;
                hitMx = wh.x - u.CamPosX * 0.9;
                hitH = max(wh.y, 0.0);
                hitM = 1.0;
              }
            }
          }
          prevMz = mz;
        }
      }
      if (hitM > 0.5) {
        const hitU = (hitMx + 950.0) / 1900.0;
        const hitV = (hitMz + 190.0) / 380.0;
        const g = vec2(hitU * 95.0, hitV * 19.0);
        // Screen-space thickness of wireframe lines
        const fw = vec2(0.065, 0.085);
        const md = abs(fract(g - vec2(0.5)) - vec2(0.5)) / fw;
        const gd = g.x + g.y;
        const dd = abs(fract(gd - 0.5) - 0.5) / 0.11;
        const m = min(min(md.x, md.y), dd);
        const core = 1.0 - smoothstep(0.20, 0.95, m);
        const glow = exp(-m / 1.8);
        const hn = clamp(hitH / 120.0, 0.0, 1.0);
        const fill = mix(vec3(0.04, 0.0, 0.11), vec3(0.09, 0.015, 0.19), hn);
        const wire = mix(vec3(1.0, 0.18, 0.80), vec3(0.22, 0.88, 1.0), smoothstep(0.15, 0.68, hn));
        let mc = fill + wire * (core * 0.85 + glow * 0.24) * (1.0 + u.Lift * 0.4);
        mc = mix(mc, haze * 0.55, exp(-hitH / 9.0) * 0.62);
        const pxb = max(-d.y / max(dpy, 1e-6), 0.0);
        mc +=
          (vec3(1.0, 0.82, 0.96) * exp((-pxb * pxb) / 2.2) * 1.25 + haze * exp(-pxb / 14.0) * 0.45) *
          (1.0 - smoothstep(0.0, 3.0, hitH));
        col = mc;
      }
    }

    // ---------- PERSPECTIVE NEON FLOOR GRID ----------
    if (d.y < -0.00001) {
      const tF = -camPos.y / d.y;
      if (tF > 0.0 && tF < 4500.0) {
        const wPos = camPos + d * tF;
        const p = vec2(wPos.x / 2.5 + 0.5, wPos.z / 5.0);

        // Analytic screen-space footprint of grid coords
        // Horizontal scale per pixel ~ tF * dpy / 2.5
        // Depth scale per pixel ~ (tF * tF / camPos.y) * dpy / 5.0
        const fwX = max((tF * dpy) / 2.5, 1e-5);
        const fwY = max((((tF * tF) / max(camPos.y, 0.2)) * dpy) / 5.0, 1e-5);
        const fw = vec2(fwX, fwY);
        const fb = fw + vec2(0.0, u.Blur);

        const gd = abs(fract(p - vec2(0.5)) - vec2(0.5)) / fb;
        const fade = vec2(1.0) - smoothstep(vec2(0.10), vec2(0.42), fw);
        const eC = max((1.5 * fw.y) / (1.5 * fw.y + u.Blur), 0.12);
        const eG = max((6.8 * fw.y) / (6.8 * fw.y + u.Blur), 0.10);

        const core = (vec2(1.0) - smoothstep(vec2(0.3), vec2(1.35), gd)) * fade * vec2(1.0, eC);
        const glow = (exp(-gd / 3.4) + exp(-gd / 15.0) * 0.16) * fade * vec2(1.0, eG);
        const line = max(core.x, core.y);
        const gl = max(glow.x, glow.y);

        const dist = length(wPos.xz - camPos.xz);
        const lc = vec3(1.0, 0.16, 0.82);
        const base = mix(vec3(0.018, 0.0, 0.05), vec3(0.09, 0.01, 0.15), smoothstep(30.0, 700.0, dist));
        const wave = exp(-abs(dist - u.PulseAge * 240.0) / 10.0) * exp(-u.PulseAge * 1.3) * u.Pulse;
        const pump =
          1.0 + 0.30 * exp(-u.PulseAge * 7.0) * min(u.Pulse * 2.0, 1.0) + min(u.Lift * 0.35, 0.10);

        let fc = base + lc * gl * 0.50 * pump + mix(lc, vec3(1.0, 0.85, 0.97), 0.5) * line * pump;
        fc += lc * (line * 1.6 + gl * 1.0) * wave;

        const pxb = max(-d.y / max(dpy, 1e-6), 0.0);

        // Car contact shadow, red road glow, wet-road taillight streaks
        if (u.CarI > 0.001) {
          const mid = vec2((u.TLlX + u.TLrX) * 0.5, u.TLlZ);
          const cs = wPos.xz - (mid + vec2(0.0, -2.25));
          fc *= 1.0 - 0.85 * exp(-((cs.x * cs.x) / 1.3 + (cs.y * cs.y) / 6.0)) * min(u.CarI, 1.0);
          const cp = wPos.xz - (mid + vec2(0.0, 1.6));
          fc += vec3(1.0, 0.08, 0.22) * exp(-((cp.x * cp.x) / 1.4 + (cp.y * cp.y) / 7.0)) * u.CarI * 0.22;
          const brk = 0.3 + 0.7 * smoothstep(0.02, 0.14, abs(fract(p.y - 0.5) - 0.5));
          const wrip = 0.35 + 0.65 * smoothstep(0.25, 0.85, 0.5 + 0.5 * sin(wPos.z * 5.5 + u.Time * 3.0));
          const stSum = streak(d, camPos, u.TLlX, u.TLlZ, wPos.z) + streak(d, camPos, u.TLrX, u.TLrZ, wPos.z);
          fc += (vec3(1.0, 0.10, 0.16) * stSum * brk * wrip * 0.55 * u.CarI) / (1.0 + 0.3 * u.CarI);
        }

        // Banded sun rippling reflection streak down the road center
        const az = atan2(d.x, -d.z);
        const rip = 0.55 + 0.45 * smoothstep(-0.3, 0.7, sin(pxb * 0.42 - u.Time * 7.0));
        const refl = exp((-az * az) / 0.006) * exp(-pxb / 150.0) * rip;

        const far = (vec2(1.0) - fade) * min(vec2(1.0), fw * 3.2);
        fc += lc * min((far.x * 0.5 + far.y) * 0.30 * pump, 0.22);

        const fog = smoothstep(150.0, 950.0, dist);
        fc = mix(fc, haze * 0.55, fog * 0.70);
        fc = mix(fc, vec3(0.102, 0.024, 0.188), (smoothstep(3.0, 8.0, pxb) - smoothstep(18.0, 30.0, pxb)) * 0.85);
        fc += vec3(1.0, 0.42, 0.35) * refl * 0.62 * (1.0 + min(u.Lift, 0.2) * 0.5);
        fc +=
          vec3(1.0, 0.82, 0.96) * exp((-pxb * pxb) / 2.2) * 1.25 +
          haze * (exp(-pxb / 3.2) * 0.40 + exp(-pxb / 60.0) * 0.05);

        col = fc;
      }
    }

    return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
  },
});

const chromeGrad = defineShaderFunction((t: Float): Vec3 => {
  // Exact 11-stop 80s chrome horizon gradient from 10-synthwave/index.html
  let c = vec3(0.043, 0.102, 0.302); // #0b1a4d
  c = mix(c, vec3(0.114, 0.310, 0.682), smoothstep(0.0, 0.12, t)); // #1d4fae
  c = mix(c, vec3(0.373, 0.722, 1.000), smoothstep(0.12, 0.30, t)); // #5fb8ff
  c = mix(c, vec3(0.847, 0.965, 1.000), smoothstep(0.30, 0.44, t)); // #d8f6ff
  c = mix(c, vec3(1.000, 1.000, 1.000), smoothstep(0.44, 0.494, t)); // #ffffff
  c = mix(c, vec3(0.169, 0.039, 0.149), smoothstep(0.494, 0.506, t)); // #2b0a26 horizon break
  c = mix(c, vec3(0.353, 0.078, 0.220), smoothstep(0.506, 0.56, t)); // #5a1438
  c = mix(c, vec3(0.761, 0.271, 0.184), smoothstep(0.56, 0.70, t)); // #c2452f
  c = mix(c, vec3(1.000, 0.604, 0.235), smoothstep(0.70, 0.84, t)); // #ff9a3c
  c = mix(c, vec3(1.000, 0.851, 0.541), smoothstep(0.84, 0.94, t)); // #ffd98a
  c = mix(c, vec3(1.000, 0.965, 0.863), smoothstep(0.94, 1.00, t)); // #fff6dc
  return c;
});

const rimGrad = defineShaderFunction((t: Float): Vec3 => {
  let c = vec3(1.0, 1.0, 1.0);
  c = mix(c, vec3(0.557, 0.643, 0.863), smoothstep(0.0, 0.22, t));
  c = mix(c, vec3(1.0, 1.0, 1.0), smoothstep(0.22, 0.47, t));
  c = mix(c, vec3(0.227, 0.094, 0.188), smoothstep(0.47, 0.53, t));
  c = mix(c, vec3(1.0, 0.671, 0.400), smoothstep(0.53, 0.78, t));
  c = mix(c, vec3(1.0, 0.957, 0.878), smoothstep(0.78, 1.0, t));
  return c;
});

export const synthwaveChromeEffectSrc = defineShader({
  uniforms: {
    TopY: t.float,
    BotY: t.float,
    LeftX: t.float,
    RightX: t.float,
    Glint: t.float,
    Flash: t.float,
  },
  helpers: [chromeGrad, rimGrad],
  layerEffect(pos, u) {
    const c = layerSample(pos);
    if (c.a < 0.005) {
      return vec4(0.0);
    }
    const h = max(u.BotY - u.TopY, 1.0);
    const w = max(u.RightX - u.LeftX, 1.0);
    const ty = clamp((pos.y - u.TopY) / h, 0.0, 1.0);
    const tx = clamp((pos.x - u.LeftX) / w, 0.0, 1.0);

    // Detect rim vs face: sample neighbors for chrome bevel slivers
    const aTL = layerSample(pos - vec2(2.4, 3.4)).a;
    const aBR = layerSample(pos + vec2(2.2, 2.8)).a;
    const aRim = min(
      min(layerSample(pos + vec2(4.0, 0.0)).a, layerSample(pos - vec2(4.0, 0.0)).a),
      min(layerSample(pos + vec2(0.0, 4.0)).a, layerSample(pos - vec2(0.0, 4.0)).a)
    );

    let rgb = chromeGrad(ty);

    // Reflected perspective magenta grid on lower half of chrome face
    if (ty > 0.505) {
      const ly = (ty - 0.505) / 0.495;
      // 7 horizontal perspective lines
      const gLine = pow(max(0.0, cos(pow(ly, 0.645) * 7.4 * 6.2831853)), 18.0);
      // Perspective diagonals fanning from center
      const cx = (tx - 0.5) / max(0.18 + ly * 0.82, 0.1);
      const dLine = pow(max(0.0, cos(cx * 18.0 * 3.14159)), 24.0) * 0.25;
      const refCol = vec3(1.0, 0.35 + ly * 0.35, 0.80 - ly * 0.30);
      rgb += refCol * (gLine * (0.42 - ly * 0.20) + dLine);
    } else {
      // Top sky sheen
      rgb += vec3(1.0) * (1.0 - smoothstep(0.0, 0.20, ty)) * 0.22;
    }

    // Chrome metallic rim border
    const rimMask = clamp(c.a - aRim, 0.0, 1.0);
    rgb = mix(rgb, rimGrad(ty), rimMask * 0.85);

    // Bevel slivers: top-left bright white, bottom-right dark plum
    const hi = clamp(c.a - aTL, 0.0, 1.0);
    const sh = clamp(c.a - aBR, 0.0, 1.0);
    rgb = mix(rgb, vec3(1.0), hi * 0.88);
    rgb = mix(rgb, vec3(0.10, 0.02, 0.12), sh * 0.52);

    // Diagonal sweeping specular glint across chrome face
    const asp = w / h;
    const gx = tx * asp + (1.0 - ty) * 0.9;
    const b1 = (gx - u.Glint) / 0.09;
    const b2 = (gx - u.Glint + 0.22) / 0.03;
    const band = exp(-b1 * b1) * 0.75 + exp(-b2 * b2) * 0.45;
    rgb += vec3(1.0, 0.96, 0.9) * band + vec3(1.0, 0.95, 0.98) * u.Flash;

    rgb = clamp(rgb, vec3(0.0), vec3(1.0));
    return vec4(rgb * c.a, c.a);
  },
});

const toYIQ = defineShaderFunction((c: Vec3): Vec3 => {
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
});

const toRGB = defineShaderFunction((c: Vec3): Vec3 => {
  return vec3(
    c.x + 0.956 * c.y + 0.621 * c.z,
    c.x - 0.272 * c.y - 0.647 * c.z,
    c.x - 1.106 * c.y + 1.703 * c.z
  );
});

export const synthwaveVhsEffectSrc = defineShader({
  uniforms: {
    Frame: t.float,
    Track: t.float,
    StaticAmt: t.float,
    Glitch: t.float,
    GSeed: t.float,
    Mask: t.float,
    Flash: t.float,
    Dim: t.float,
    ShakeX: t.float,
    ShakeY: t.float,
    Split: t.float,
    VSlip: t.float,
    CrtX: t.float,
    CrtY: t.float,
    CrtG: t.float,
    CrtA: t.float,
    BloomStr: t.float,
  },
  helpers: [h11, h21, vn, toYIQ, toRGB],
  layerEffect(pos, u) {
    // pos is CSS px with y=0 at top, y=1080 at bottom
    const cc = vec2(960.0, 540.0);
    const sc2 = vec2(max(u.CrtX, 0.001), max(u.CrtY, 0.001));
    const px = (pos - cc) / sc2 + cc;
    const inside =
      (1.0 - smoothstep(-1.0, 1.0, abs(pos.x - cc.x) - 960.0 * u.CrtX - 1.0)) *
      (1.0 - smoothstep(-1.0, 1.0, abs(pos.y - cc.y) - 540.0 * u.CrtY - 1.0));

    px.y += u.VSlip;
    const yTop = px.y;
    const ln = floor(yTop);
    const fr = u.Frame;

    // Horizontal tracking wobble
    let wob = (vn(yTop * 0.03 + fr * 0.9) - 0.5) * (1.1 + 12.0 * u.Track);
    wob += (vn(yTop * 0.45 + fr * 7.3) - 0.5) * (0.35 + 2.5 * u.Track);

    // Rolling tracking snow band
    const vuvY = 1.0 - px.y / 1080.0;
    const bandC = 1.0 - fract(fr * 0.023 + 0.18);
    const band = smoothstep(0.075, 0.0, abs(vuvY - bandC)) * u.Track;
    wob += band * (h21(vec2(ln * 0.5, fr)) - 0.5) * 70.0;

    // Tape line tears
    const gh = 6.0 + 14.0 * h11(u.GSeed * 1.7 + 0.3);
    const gRow = floor((yTop + h11(u.GSeed) * 80.0) / gh);
    const gOn = u.Glitch * step(0.82, h21(vec2(gRow, u.GSeed)));
    let tearDir = 1.0;
    if (h21(vec2(gRow, u.GSeed + 5.0)) < 0.5) {
      tearDir = -1.0;
    }
    wob += gOn * tearDir * (8.0 + 32.0 * h21(vec2(gRow, u.GSeed + 3.0)));

    // Head-switch noise at bottom of frame
    const yBot = 1080.0 - px.y;
    const hs = 1.0 - smoothstep(5.0, 17.0, yBot);
    wob += hs * (16.0 + 24.0 * h21(vec2(ln, fr)));

    const sp = px + vec2(wob + u.ShakeX, u.ShakeY);

    // Base sample + YIQ chroma lag + RGB split
    const c0 = layerSample(sp).rgb;
    const Y =
      toYIQ(c0).x * 0.6 +
      0.2 * (toYIQ(layerSample(sp + vec2(1.0, 0.0)).rgb).x + toYIQ(layerSample(sp - vec2(1.0, 0.0)).rgb).x);
    let iq = vec2(0.0);
    let ws = 0.0;
    const lag = 1.0 + gOn * 3.0;
    for (let i = 0; i < 6; i++) {
      const fi = float(i);
      const w = exp(-fi * 0.42);
      iq += toYIQ(layerSample(sp - vec2(fi * 2.0 + lag, 0.0)).rgb).yz * w;
      ws += w;
    }
    iq /= max(ws, 0.001);
    let col = toRGB(vec3(Y, iq.x * 1.1, iq.y * 1.1));

    const spx = mix(1.2, 2.2, max(u.Split, gOn));
    const rr = layerSample(sp + vec2(spx, 0.0)).r;
    const bb = layerSample(sp - vec2(spx, 0.0)).b;
    col.r = mix(col.r, rr, 0.6);
    col.b = mix(col.b, bb, 0.6);

    // Red chroma smear trailing right
    let rs = 0.0;
    let rw = 0.0;
    for (let i = 1; i <= 4; i++) {
      const fi = float(i);
      const w = exp(-fi * 0.45);
      rs += layerSample(sp - vec2(fi * 1.4 + spx, 0.0)).r * w;
      rw += w;
    }
    col.r = max(col.r, (rs / max(rw, 0.001)) * 0.82);

    // Soft 8-tap neon bloom (only above threshold 0.62)
    let bAcc = vec3(0.0);
    for (let i = 0; i < 8; i++) {
      const ang = float(i) * 0.785398;
      const dir = vec2(cos(ang), sin(ang));
      const s1 = layerSample(sp + dir * 5.0).rgb;
      const s2 = layerSample(sp + dir * 13.0).rgb;
      bAcc += max(s1 - vec3(0.58), vec3(0.0)) * 0.65 + max(s2 - vec3(0.62), vec3(0.0)) * 0.35;
    }
    col += (bAcc / 8.0) * u.BloomStr;

    // Static + tracking snow
    const sn = h21(vec2(floor(px.x * 0.5) + fr * 37.0, ln * 1.3 + fr * 17.0));
    col = mix(col, vec3(sn * 0.9), u.StaticAmt);
    col += vec3(band * sn * sn * 0.55);
    const sline = step(0.992 - band * 0.25 - u.Track * 0.02, h21(vec2(ln, fr * 3.1)));
    col +=
      vec3(0.9, 0.95, 1.0) *
      (sline * smoothstep(0.55, 0.95, vn(px.x / 70.0 + ln * 1.7 + fr * 3.0)) * (0.12 + 0.55 * u.Track));
    col = mix(col, vec3(h21(vec2(px.x + fr, ln)) * 0.55), hs * 0.55);

    // Tape drag dim + slam flash
    col *= u.Dim;
    col += vec3(1.0, 0.92, 0.97) * u.Flash;

    // 3px CRT scanlines + film grain + vignette
    if (mod(yTop, 3.0) < 1.0) {
      col *= 0.88;
    }
    col += vec3((h21(vec2(px.x * 1.37 + fr * 13.1, px.y * 0.91 + fr * 7.7)) - 0.5) * 0.05);
    const q = px / vec2(1920.0, 1080.0) - vec2(0.5);
    const qv = q * vec2(0.95, 1.15);
    col *= 1.0 - dot(qv, qv) * 0.62;

    // 4:3 -> 16:9 rounded-corner TV mask
    const mw = mix(1440.0, 1920.0, u.Mask);
    const mh = mix(1040.0, 1080.0, u.Mask);
    const rad = mix(38.0, 0.0, u.Mask);
    const mp = abs(px - cc) - vec2(mw * 0.5 - rad, mh * 0.5 - rad);
    const sd = length(max(mp, vec2(0.0))) + min(max(mp.x, mp.y), 0.0) - rad;
    col *= 1.0 - smoothstep(-0.8, 0.8, sd);

    // CRT power-off squash + glowing line/dot
    col *= inside * (1.0 + (1.0 - u.CrtY) * 1.4) * step(0.02, u.CrtX);
    const lx = max(abs(pos.x - 960.0) - 960.0 * u.CrtX, 0.0);
    const ly = max(abs(pos.y - 540.0) - 540.0 * u.CrtY, 0.0);
    col += vec3(1.0, 0.92, 0.98) * u.CrtG * exp((-ly * ly) / 1.1) * exp((-lx * lx) / 5.0);
    col += vec3(0.72, 0.84, 1.0) * u.CrtA * 10.0 * exp(-length(vec2(lx, ly * 1.6)) / 60.0);

    return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
  },
});
