// Pure TypeScript GPU Shaders for 10-synthwave (NEON DRIVE · Midnight):
// 1. synthwaveWorldShader: Full-res 1920x1080 raycasted 3D synthwave sky, stars, shooting star,
//    banded scrolling sun + halo, wireframe ridged mountains, perspective neon floor grid + beat
//    shockwave + car shadow/taillight streaks + sun reflection + hot horizon line.
// 2. synthwaveChromeEffect: LayerEffect shading the NEON DRIVE text mask with the exact
//    11-stop chrome sky-to-sunset gradient, perspective horizon grid reflections, bevel highlights,
//    sweeping diagonal specular glint, and slam flash.
// 3. synthwaveVhsEffect: LayerEffect porting the exact VHS post-pass (tracking wobble,
//    rolling snow band, line tears, head switch, YIQ chroma lag, RGB split, red smear, static,
//    bloom lift, slam flash, 3px CRT scanlines, grain, vignette, 4:3->16:9 mask, CRT power-off).
import {
  shader,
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
  type Float,
  type Vec2,
  type Vec3,
} from "@anonmotion/shader";

function h11(p: Float): Float {
  "use gpu";
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

function h21(p: Vec2): Float {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).scale(0.1031));
  p3 = p3.add(vec3(dot(p3, p3.yzx.add(vec3(33.33)))));
  return fract((p3.x + p3.y) * p3.z);
}

function vn(x: Float): Float {
  "use gpu";
  const i = floor(x);
  let f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(h11(i), h11(i + 1.0), f);
}

function vnoise(p: Vec2): Float {
  "use gpu";
  const i = floor(p);
  let f = fract(p);
  f = f.mul(f).mul(vec2(3.0).sub(f.scale(2.0)));
  const a = h21(i);
  const b = h21(i.add(vec2(1.0, 0.0)));
  const c = h21(i.add(vec2(0.0, 1.0)));
  const d = h21(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

function ridged(x: Float, z: Float): Float {
  "use gpu";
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

function segd(p: Vec2, a: Vec2, b: Vec2): Float {
  "use gpu";
  const pa = p.sub(a);
  const ba = b.sub(a);
  const h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa.sub(ba.scale(h)));
}

function streak(v: Vec3, camPos: Vec3, lx: Float, lz: Float, wz: Float, time: Float): Float {
  "use gpu";
  const l = normalize(vec3(lx, 0.0, lz).sub(camPos));
  const de = l.y - v.y;
  const da =
    atan2(v.x, -v.z) -
    atan2(l.x, -l.z) +
    0.0035 * sin(wz * 1.9 + time * 5.0) * min(max(de, 0.0) * 10.0, 1.0);
  const sg = 0.0048 + max(de, 0.0) * 0.04;
  return exp((-da * da) / (2.0 * sg * sg)) * exp(-max(de, 0.0) * 5.0) * smoothstep(-0.001, 0.01, de);
}

function mtnHeight(mx: Float, mz: Float): Float {
  "use gpu";
  const ax = abs(mx);
  const env = smoothstep(150.0, 530.0, ax) * (0.45 + 0.55 * smoothstep(-190.0, 190.0, -mz));
  const r = ridged(mx * 0.0042 + 3.1, mz * 0.006);
  return max(0.0, env * (18.0 + 150.0 * pow(max(r, 0.0), 1.6) * 0.75));
}

export interface SynthwaveWorldOptions {
  time: number;
  frame: number;
  sunTime: number;
  pulseAge: number;
  pulse: number;
  lift: number;
  shoot: number;
  blur: number;
  carI: number;
  sunPx: number;
  camPos: [number, number, number];
  camRight: [number, number, number];
  camUp: [number, number, number];
  camFwd: [number, number, number];
  tanHalfFov: number;
  tlL: [number, number];
  tlR: [number, number];
}

export function synthwaveWorldShader(opts: SynthwaveWorldOptions) {
  const {
    time,
    frame,
    sunTime,
    pulseAge,
    pulse,
    lift,
    shoot,
    blur,
    carI,
    sunPx,
    tanHalfFov,
  } = opts;
  const camPos = vec3(opts.camPos[0], opts.camPos[1], opts.camPos[2]);
  const camR = vec3(opts.camRight[0], opts.camRight[1], opts.camRight[2]);
  const camU = vec3(opts.camUp[0], opts.camUp[1], opts.camUp[2]);
  const camF = vec3(opts.camFwd[0], opts.camFwd[1], opts.camFwd[2]);
  const tlL = vec2(opts.tlL[0], opts.tlL[1]);
  const tlR = vec2(opts.tlR[0], opts.tlR[1]);

  return shader((pos) => {
    // Reconstruct world ray from exact shift-lens camera (horizon at y = 540 + 75 = 615)
    const fpx = 540.0 / max(tanHalfFov, 0.01);
    const rx = (pos.x - 960.0) / fpx;
    const ry = (615.0 - pos.y) / fpx;

    const d = normalize(camF.add(camR.scale(rx)).add(camU.scale(ry)));
    // Derivative of elevation per pixel (approx 1/fpx)
    const dpy = 1.0 / fpx;
    const haze = vec3(1.0, 0.24, 0.55);

    const e = d.y;
    const pxa = e / max(dpy, 1e-6);

    // ---------- SKY ----------
    let col = vec3(0.46, 0.07, 0.4);
    col = mix(col, vec3(0.3, 0.05, 0.4), smoothstep(0.015, 0.13, e));
    col = mix(col, vec3(0.1, 0.025, 0.24), smoothstep(0.1, 0.28, e));
    col = mix(col, vec3(0.022, 0.006, 0.07), smoothstep(0.24, 0.5, e));
    const upx = max(pxa, 0.0);
    col = col.add(haze.scale(exp(-upx / 12.0) * 0.5 + exp(-upx / 55.0) * 0.3));
    if (pxa < 0.0) {
      col = haze.scale(0.45);
    }
    col = col.add(vec3(1.0, 0.82, 0.96).scale(exp((-pxa * pxa) / 2.2) * 1.25));

    // ---------- STARS ----------
    if (e > 0.02) {
      const az = atan2(d.x, -d.z);
      const el = asin(clamp(e, -0.999, 0.999));
      const sp = vec2(az, el).scale(70.0);
      const id = floor(sp);
      const fr = fract(sp).sub(vec2(0.5));
      const hv = h21(id);
      const jit = vec2(h21(id.add(vec2(7.1, 7.1))), h21(id.add(vec2(3.7, 3.7)))).sub(vec2(0.5));
      const pxs = max(70.0 * dpy, 1e-4);
      const rad = length(fr.sub(jit.scale(0.7))) / pxs;
      const tw = 0.65 + 0.35 * sin(frame * 0.37 * (1.0 + hv * 3.0) + hv * 40.0);
      const big = step(0.994, hv);
      let denom = 0.7;
      if (big > 0.5) {
        denom = 1.9;
      }
      let star = step(0.88, hv) * exp((-rad * rad) / denom) * (0.35 + 0.65 * fract(hv * 91.0)) * tw;
      const fa = abs(fr.sub(jit.scale(0.7)).div(pxs));
      star +=
        big *
        (exp(-fa.x * 0.9) * exp(-fa.y * fa.y * 0.9) + exp(-fa.y * 0.9) * exp(-fa.x * fa.x * 0.9)) *
        0.35 *
        tw;
      star *= smoothstep(0.04, 0.16, e);
      col = col.add(vec3(0.95, 0.9, 1.0).scale(star * 1.7));

      // Shooting star (7.55 - 8.1s)
      if (shoot >= 0.0) {
        const q = vec2(az, el);
        const sA = vec2(-0.62, 0.4);
        const sB = vec2(-0.3, 0.3);
        const hd = mix(sA, sB, shoot);
        const sdir = normalize(sB.sub(sA));
        const tl = hd.sub(sdir.scale(0.1 * sin(3.14159 * shoot)));
        const dd = segd(q, tl, hd) / max(dpy, 1e-5);
        const along = clamp(dot(q.sub(tl), sdir) / 0.1, 0.0, 1.0);
        col = col.add(vec3(0.8, 0.95, 1.0).scale(exp(-dd * dd * 0.35) * along * sin(3.14159 * shoot) * 1.2));
      }
    }
    col = col.scale(1.0 + lift * 0.25);

    // ---------- BANDED SUN (at z = camPos.z - 1150, clipped above horizon) ----------
    if (d.z < -0.1 && e > -0.02) {
      const tSun = -1150.0 / d.z;
      const sunW = camPos.add(d.scale(tSun));
      const sunCX = camPos.x * 0.96;
      // FPX for base FOV=50 is 540 / tan(25 deg) = 1158.034
      const baseFpx = 1158.034;
      const sunR = (250.0 / baseFpx) * 1150.0;
      const sunCY = camPos.y + (sunPx / baseFpx) * 1150.0;
      const vP = vec2(sunW.x - sunCX, sunW.y - sunCY).div(sunR);
      const sr = length(vP);
      if (sr < 2.6 && e >= 0.0) {
        const aa = max(((1150.0 * dpy) / sunR) * 1.2, 0.002);
        const disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, sr);
        const sy = vP.y;
        let sc = mix(vec3(1.0, 0.24, 0.56), vec3(1.0, 0.4, 0.28), smoothstep(-1.0, -0.25, sy));
        sc = mix(sc, vec3(1.0, 0.62, 0.22), smoothstep(-0.3, 0.25, sy));
        sc = mix(sc, vec3(1.0, 0.86, 0.36), smoothstep(0.15, 0.65, sy));
        sc = mix(sc, vec3(1.0, 0.96, 0.62), smoothstep(0.6, 1.0, sy));

        const w = 0.38 - sy;
        const ph = w * 8.5 - sunTime * 0.55;
        const gapF = clamp(w * 0.42, 0.0, 0.62) * step(0.0, w);
        const fp = fract(ph);
        const afw = max(((8.5 * (1150.0 * dpy)) / sunR) * 1.2, 0.015);
        const gap = smoothstep(gapF + afw, gapF - afw, fp) * step(0.001, gapF);
        const sa = disc * (1.0 - gap);
        const halo = vec3(1.0, 0.28, 0.52).scale(
          (exp(-max(sr - 1.0, 0.0) * 3.2) * 0.3 + exp(-max(sr - 1.0, 0.0) * 0.9) * 0.1) *
            (1.0 - sa) *
            (1.0 + lift * 0.6)
        );
        col = col.scale(1.0 - sa).add(sc.scale(sa * (0.84 + lift * 0.14))).add(halo);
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
            const wpt = camPos.add(d.scale(tz));
            const mx = wpt.x - camPos.x * 0.9;
            if (abs(mx) < 950.0) {
              const mh = mtnHeight(mx, mz);
              if (wpt.y <= mh && mh > 0.8) {
                // Refine intersection between prevMz and mz via 4 bisection steps
                let lo = prevMz;
                let hi = mz;
                for (let b = 0; b < 4; b++) {
                  const mid = 0.5 * (lo + hi);
                  const tm = (-830.0 + mid) / d.z;
                  const wm = camPos.add(d.scale(tm));
                  const mmx = wm.x - camPos.x * 0.9;
                  if (wm.y <= mtnHeight(mmx, mid)) {
                    hi = mid;
                  } else {
                    lo = mid;
                  }
                }
                hitMz = hi;
                const th = (-830.0 + hitMz) / d.z;
                const wh = camPos.add(d.scale(th));
                hitMx = wh.x - camPos.x * 0.9;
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
        const md = abs(fract(g.sub(vec2(0.5))).sub(vec2(0.5))).div(fw);
        const gd = g.x + g.y;
        const dd = abs(fract(gd - 0.5) - 0.5) / 0.11;
        const m = min(min(md.x, md.y), dd);
        const core = 1.0 - smoothstep(0.2, 0.95, m);
        const glow = exp(-m / 1.8);
        const hn = clamp(hitH / 120.0, 0.0, 1.0);
        const fill = mix(vec3(0.04, 0.0, 0.11), vec3(0.09, 0.015, 0.19), hn);
        const wire = mix(vec3(1.0, 0.18, 0.8), vec3(0.22, 0.88, 1.0), smoothstep(0.15, 0.68, hn));
        let mc = fill.add(wire.scale((core * 0.85 + glow * 0.24) * (1.0 + lift * 0.4)));
        mc = mix(mc, haze.scale(0.55), exp(-hitH / 9.0) * 0.62);
        const pxb = max(-d.y / max(dpy, 1e-6), 0.0);
        mc = mc.add(
          vec3(1.0, 0.82, 0.96)
            .scale(exp((-pxb * pxb) / 2.2) * 1.25)
            .add(haze.scale(exp(-pxb / 14.0) * 0.45))
            .scale(1.0 - smoothstep(0.0, 3.0, hitH))
        );
        col = mc;
      }
    }

    // ---------- PERSPECTIVE NEON FLOOR GRID ----------
    if (d.y < -0.00001) {
      const tF = -camPos.y / d.y;
      if (tF > 0.0 && tF < 4500.0) {
        const wPos = camPos.add(d.scale(tF));
        const p = vec2(wPos.x / 2.5 + 0.5, wPos.z / 5.0);

        // Analytic screen-space footprint of grid coords
        const fwX = max((tF * dpy) / 2.5, 1e-5);
        const fwY = max((((tF * tF) / max(camPos.y, 0.2)) * dpy) / 5.0, 1e-5);
        const fw = vec2(fwX, fwY);
        const fb = fw.add(vec2(0.0, blur));

        const gd = abs(fract(p.sub(vec2(0.5))).sub(vec2(0.5))).div(fb);
        const fade = vec2(1.0).sub(smoothstep(vec2(0.1), vec2(0.42), fw));
        const eC = max((1.5 * fw.y) / (1.5 * fw.y + blur), 0.12);
        const eG = max((6.8 * fw.y) / (6.8 * fw.y + blur), 0.1);

        const core = vec2(1.0).sub(smoothstep(vec2(0.3), vec2(1.35), gd)).mul(fade).mul(vec2(1.0, eC));
        const glow = exp(gd.neg().div(3.4)).add(exp(gd.neg().div(15.0)).scale(0.16)).mul(fade).mul(vec2(1.0, eG));
        const line = max(core.x, core.y);
        const gl = max(glow.x, glow.y);

        const dist = length(wPos.xz.sub(camPos.xz));
        const lc = vec3(1.0, 0.16, 0.82);
        const base = mix(vec3(0.018, 0.0, 0.05), vec3(0.09, 0.01, 0.15), smoothstep(30.0, 700.0, dist));
        const wave = exp(-abs(dist - pulseAge * 240.0) / 10.0) * exp(-pulseAge * 1.3) * pulse;
        const pump = 1.0 + 0.3 * exp(-pulseAge * 7.0) * min(pulse * 2.0, 1.0) + min(lift * 0.35, 0.1);

        let fc = base
          .add(lc.scale(gl * 0.5 * pump))
          .add(mix(lc, vec3(1.0, 0.85, 0.97), 0.5).scale(line * pump));
        fc = fc.add(lc.scale((line * 1.6 + gl) * wave));

        const pxb = max(-d.y / max(dpy, 1e-6), 0.0);

        // Car contact shadow, red road glow, wet-road taillight streaks
        if (carI > 0.001) {
          const mid = vec2((tlL.x + tlR.x) * 0.5, tlL.y);
          const cs = wPos.xz.sub(mid.add(vec2(0.0, -2.25)));
          fc = fc.scale(1.0 - 0.85 * exp(-((cs.x * cs.x) / 1.3 + (cs.y * cs.y) / 6.0)) * min(carI, 1.0));
          const cp = wPos.xz.sub(mid.add(vec2(0.0, 1.6)));
          fc = fc.add(vec3(1.0, 0.08, 0.22).scale(exp(-((cp.x * cp.x) / 1.4 + (cp.y * cp.y) / 7.0)) * carI * 0.22));
          const brk = 0.3 + 0.7 * smoothstep(0.02, 0.14, abs(fract(p.y - 0.5) - 0.5));
          const wrip = 0.35 + 0.65 * smoothstep(0.25, 0.85, 0.5 + 0.5 * sin(wPos.z * 5.5 + time * 3.0));
          const stSum =
            streak(d, camPos, tlL.x, tlL.y, wPos.z, time) + streak(d, camPos, tlR.x, tlR.y, wPos.z, time);
          fc = fc.add(vec3(1.0, 0.1, 0.16).scale((stSum * brk * wrip * 0.55 * carI) / (1.0 + 0.3 * carI)));
        }

        // Banded sun rippling reflection streak down the road center
        const az = atan2(d.x, -d.z);
        const rip = 0.55 + 0.45 * smoothstep(-0.3, 0.7, sin(pxb * 0.42 - time * 7.0));
        const refl = exp((-az * az) / 0.006) * exp(-pxb / 150.0) * rip;

        const far = vec2(1.0).sub(fade).mul(min(vec2(1.0), fw.scale(3.2)));
        fc = fc.add(lc.scale(min((far.x * 0.5 + far.y) * 0.3 * pump, 0.22)));

        const fog = smoothstep(150.0, 950.0, dist);
        fc = mix(fc, haze.scale(0.55), fog * 0.7);
        fc = mix(fc, vec3(0.102, 0.024, 0.188), (smoothstep(3.0, 8.0, pxb) - smoothstep(18.0, 30.0, pxb)) * 0.85);
        fc = fc.add(vec3(1.0, 0.42, 0.35).scale(refl * 0.62 * (1.0 + min(lift, 0.2) * 0.5)));
        fc = fc
          .add(vec3(1.0, 0.82, 0.96).scale(exp((-pxb * pxb) / 2.2) * 1.25))
          .add(haze.scale(exp(-pxb / 3.2) * 0.4 + exp(-pxb / 60.0) * 0.05));

        col = fc;
      }
    }

    return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
  });
}

function chromeGrad(t: Float): Vec3 {
  "use gpu";
  // Exact 11-stop 80s chrome horizon gradient from 10-synthwave/index.html
  let c = vec3(0.043, 0.102, 0.302); // #0b1a4d
  c = mix(c, vec3(0.114, 0.31, 0.682), smoothstep(0.0, 0.12, t)); // #1d4fae
  c = mix(c, vec3(0.373, 0.722, 1.0), smoothstep(0.12, 0.3, t)); // #5fb8ff
  c = mix(c, vec3(0.847, 0.965, 1.0), smoothstep(0.3, 0.44, t)); // #d8f6ff
  c = mix(c, vec3(1.0, 1.0, 1.0), smoothstep(0.44, 0.494, t)); // #ffffff
  c = mix(c, vec3(0.169, 0.039, 0.149), smoothstep(0.494, 0.506, t)); // #2b0a26 horizon break
  c = mix(c, vec3(0.353, 0.078, 0.22), smoothstep(0.506, 0.56, t)); // #5a1438
  c = mix(c, vec3(0.761, 0.271, 0.184), smoothstep(0.56, 0.7, t)); // #c2452f
  c = mix(c, vec3(1.0, 0.604, 0.235), smoothstep(0.7, 0.84, t)); // #ff9a3c
  c = mix(c, vec3(1.0, 0.851, 0.541), smoothstep(0.84, 0.94, t)); // #ffd98a
  c = mix(c, vec3(1.0, 0.965, 0.863), smoothstep(0.94, 1.0, t)); // #fff6dc
  return c;
}

function rimGrad(t: Float): Vec3 {
  "use gpu";
  let c = vec3(1.0, 1.0, 1.0);
  c = mix(c, vec3(0.557, 0.643, 0.863), smoothstep(0.0, 0.22, t));
  c = mix(c, vec3(1.0, 1.0, 1.0), smoothstep(0.22, 0.47, t));
  c = mix(c, vec3(0.227, 0.094, 0.188), smoothstep(0.47, 0.53, t));
  c = mix(c, vec3(1.0, 0.671, 0.4), smoothstep(0.53, 0.78, t));
  c = mix(c, vec3(1.0, 0.957, 0.878), smoothstep(0.78, 1.0, t));
  return c;
}

export interface SynthwaveChromeOptions {
  topY: number;
  botY: number;
  leftX: number;
  rightX: number;
  glint: number;
  flash: number;
}

export function synthwaveChromeEffect(opts: SynthwaveChromeOptions) {
  const { topY, botY, leftX, rightX, glint, flash } = opts;

  return shader
    .layer((pos, layer) => {
      const c = layer.sample(pos);
      if (c.a < 0.005) {
        return vec4(0.0);
      }
      const h = max(botY - topY, 1.0);
      const w = max(rightX - leftX, 1.0);
      const ty = clamp((pos.y - topY) / h, 0.0, 1.0);
      const tx = clamp((pos.x - leftX) / w, 0.0, 1.0);

      // Detect rim vs face: sample neighbors for chrome bevel slivers
      const aTL = layer.sample(pos.sub(vec2(2.4, 3.4))).a;
      const aBR = layer.sample(pos.add(vec2(2.2, 2.8))).a;
      const aRim = min(
        min(layer.sample(pos.add(vec2(4.0, 0.0))).a, layer.sample(pos.sub(vec2(4.0, 0.0))).a),
        min(layer.sample(pos.add(vec2(0.0, 4.0))).a, layer.sample(pos.sub(vec2(0.0, 4.0))).a)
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
        const refCol = vec3(1.0, 0.35 + ly * 0.35, 0.8 - ly * 0.3);
        rgb = rgb.add(refCol.scale(gLine * (0.42 - ly * 0.2) + dLine));
      } else {
        // Top sky sheen
        rgb = rgb.add(vec3(1.0).scale((1.0 - smoothstep(0.0, 0.2, ty)) * 0.22));
      }

      // Chrome metallic rim border
      const rimMask = clamp(c.a - aRim, 0.0, 1.0);
      rgb = mix(rgb, rimGrad(ty), rimMask * 0.85);

      // Bevel slivers: top-left bright white, bottom-right dark plum
      const hi = clamp(c.a - aTL, 0.0, 1.0);
      const sh = clamp(c.a - aBR, 0.0, 1.0);
      rgb = mix(rgb, vec3(1.0), hi * 0.88);
      rgb = mix(rgb, vec3(0.1, 0.02, 0.12), sh * 0.52);

      // Diagonal sweeping specular glint across chrome face
      const asp = w / h;
      const gx = tx * asp + (1.0 - ty) * 0.9;
      const b1 = (gx - glint) / 0.09;
      const b2 = (gx - glint + 0.22) / 0.03;
      const band = exp(-b1 * b1) * 0.75 + exp(-b2 * b2) * 0.45;
      rgb = rgb.add(vec3(1.0, 0.96, 0.9).scale(band)).add(vec3(1.0, 0.95, 0.98).scale(flash));

      rgb = clamp(rgb, vec3(0.0), vec3(1.0));
      return vec4(rgb.scale(c.a), c.a);
    })
    .padding(8);
}

function toYIQ(c: Vec3): Vec3 {
  "use gpu";
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
}

function toRGB(c: Vec3): Vec3 {
  "use gpu";
  return vec3(
    c.x + 0.956 * c.y + 0.621 * c.z,
    c.x - 0.272 * c.y - 0.647 * c.z,
    c.x - 1.106 * c.y + 1.703 * c.z
  );
}

export interface SynthwaveVhsOptions {
  frame: number;
  track: number;
  staticAmt: number;
  glitch: number;
  gSeed: number;
  mask: number;
  flash: number;
  dim: number;
  shakeX: number;
  shakeY: number;
  split: number;
  vSlip: number;
  crtX: number;
  crtY: number;
  crtG: number;
  crtA: number;
  bloomStr: number;
}

export function synthwaveVhsEffect(opts: SynthwaveVhsOptions) {
  const {
    frame,
    track,
    staticAmt,
    glitch,
    gSeed,
    mask,
    flash,
    dim,
    shakeX,
    shakeY,
    split,
    vSlip,
    crtX,
    crtY,
    crtG,
    crtA,
    bloomStr,
  } = opts;

  return shader
    .layer((pos, layer) => {
      // pos is CSS px with y=0 at top, y=1080 at bottom
      const cc = vec2(960.0, 540.0);
      const sc2 = vec2(max(crtX, 0.001), max(crtY, 0.001));
      let px = pos.sub(cc).div(sc2).add(cc);
      const inside =
        (1.0 - smoothstep(-1.0, 1.0, abs(pos.x - cc.x) - 960.0 * crtX - 1.0)) *
        (1.0 - smoothstep(-1.0, 1.0, abs(pos.y - cc.y) - 540.0 * crtY - 1.0));

      px.y += vSlip;
      const yTop = px.y;
      const ln = floor(yTop);
      const fr = frame;

      // Horizontal tracking wobble
      let wob = (vn(yTop * 0.03 + fr * 0.9) - 0.5) * (1.1 + 12.0 * track);
      wob += (vn(yTop * 0.45 + fr * 7.3) - 0.5) * (0.35 + 2.5 * track);

      // Rolling tracking snow band
      const vuvY = 1.0 - px.y / 1080.0;
      const bandC = 1.0 - fract(fr * 0.023 + 0.18);
      const band = smoothstep(0.075, 0.0, abs(vuvY - bandC)) * track;
      wob += band * (h21(vec2(ln * 0.5, fr)) - 0.5) * 70.0;

      // Tape line tears
      const gh = 6.0 + 14.0 * h11(gSeed * 1.7 + 0.3);
      const gRow = floor((yTop + h11(gSeed) * 80.0) / gh);
      const gOn = glitch * step(0.82, h21(vec2(gRow, gSeed)));
      let tearDir = 1.0;
      if (h21(vec2(gRow, gSeed + 5.0)) < 0.5) {
        tearDir = -1.0;
      }
      wob += gOn * tearDir * (8.0 + 32.0 * h21(vec2(gRow, gSeed + 3.0)));

      // Head-switch noise at bottom of frame
      const yBot = 1080.0 - px.y;
      const hs = 1.0 - smoothstep(5.0, 17.0, yBot);
      wob += hs * (16.0 + 24.0 * h21(vec2(ln, fr)));

      const sp = px.add(vec2(wob + shakeX, shakeY));

      // Base sample + YIQ chroma lag + RGB split
      const c0 = layer.sample(sp).rgb;
      const Y =
        toYIQ(c0).x * 0.6 +
        0.2 *
          (toYIQ(layer.sample(sp.add(vec2(1.0, 0.0))).rgb).x +
            toYIQ(layer.sample(sp.sub(vec2(1.0, 0.0))).rgb).x);
      let iq = vec2(0.0);
      let ws = 0.0;
      const lag = 1.0 + gOn * 3.0;
      for (let i = 0; i < 6; i++) {
        const fi = float(i);
        const w = exp(-fi * 0.42);
        iq = iq.add(toYIQ(layer.sample(sp.sub(vec2(fi * 2.0 + lag, 0.0))).rgb).yz.scale(w));
        ws += w;
      }
      iq = iq.div(max(ws, 0.001));
      let col = toRGB(vec3(Y, iq.x * 1.1, iq.y * 1.1));

      const spx = mix(1.2, 2.2, max(split, gOn));
      const rr = layer.sample(sp.add(vec2(spx, 0.0))).r;
      const bb = layer.sample(sp.sub(vec2(spx, 0.0))).b;
      col.r = mix(col.r, rr, 0.6);
      col.b = mix(col.b, bb, 0.6);

      // Red chroma smear trailing right
      let rs = 0.0;
      let rw = 0.0;
      for (let i = 1; i <= 4; i++) {
        const fi = float(i);
        const w = exp(-fi * 0.45);
        rs += layer.sample(sp.sub(vec2(fi * 1.4 + spx, 0.0))).r * w;
        rw += w;
      }
      col.r = max(col.r, (rs / max(rw, 0.001)) * 0.82);

      // Soft 8-tap neon bloom (only above threshold 0.62)
      let bAcc = vec3(0.0);
      for (let i = 0; i < 8; i++) {
        const ang = float(i) * 0.785398;
        const dir = vec2(cos(ang), sin(ang));
        const s1 = layer.sample(sp.add(dir.scale(5.0))).rgb;
        const s2 = layer.sample(sp.add(dir.scale(13.0))).rgb;
        bAcc = bAcc
          .add(max(s1.sub(vec3(0.58)), vec3(0.0)).scale(0.65))
          .add(max(s2.sub(vec3(0.62)), vec3(0.0)).scale(0.35));
      }
      col = col.add(bAcc.div(8.0).scale(bloomStr));

      // Static + tracking snow
      const sn = h21(vec2(floor(px.x * 0.5) + fr * 37.0, ln * 1.3 + fr * 17.0));
      col = mix(col, vec3(sn * 0.9), staticAmt);
      col = col.add(vec3(band * sn * sn * 0.55));
      const sline = step(0.992 - band * 0.25 - track * 0.02, h21(vec2(ln, fr * 3.1)));
      col = col.add(
        vec3(0.9, 0.95, 1.0).scale(
          sline * smoothstep(0.55, 0.95, vn(px.x / 70.0 + ln * 1.7 + fr * 3.0)) * (0.12 + 0.55 * track)
        )
      );
      col = mix(col, vec3(h21(vec2(px.x + fr, ln)) * 0.55), hs * 0.55);

      // Tape drag dim + slam flash
      col = col.scale(dim);
      col = col.add(vec3(1.0, 0.92, 0.97).scale(flash));

      // 3px CRT scanlines + film grain + vignette
      if (mod(yTop, 3.0) < 1.0) {
        col = col.scale(0.88);
      }
      col = col.add(vec3((h21(vec2(px.x * 1.37 + fr * 13.1, px.y * 0.91 + fr * 7.7)) - 0.5) * 0.05));
      const q = px.div(vec2(1920.0, 1080.0)).sub(vec2(0.5));
      const qv = q.mul(vec2(0.95, 1.15));
      col = col.scale(1.0 - dot(qv, qv) * 0.62);

      // 4:3 -> 16:9 rounded-corner TV mask
      const mw = mix(1440.0, 1920.0, mask);
      const mh = mix(1040.0, 1080.0, mask);
      const rad = mix(38.0, 0.0, mask);
      const mp = abs(px.sub(cc)).sub(vec2(mw * 0.5 - rad, mh * 0.5 - rad));
      const sd = length(max(mp, vec2(0.0))) + min(max(mp.x, mp.y), 0.0) - rad;
      col = col.scale(1.0 - smoothstep(-0.8, 0.8, sd));

      // CRT power-off squash + glowing line/dot
      col = col.scale(inside * (1.0 + (1.0 - crtY) * 1.4) * step(0.02, crtX));
      const lx = max(abs(pos.x - 960.0) - 960.0 * crtX, 0.0);
      const ly = max(abs(pos.y - 540.0) - 540.0 * crtY, 0.0);
      col = col.add(vec3(1.0, 0.92, 0.98).scale(crtG * exp((-ly * ly) / 1.1) * exp((-lx * lx) / 5.0)));
      col = col.add(vec3(0.72, 0.84, 1.0).scale(crtA * 10.0 * exp(-length(vec2(lx, ly * 1.6)) / 60.0)));

      return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
    })
    .padding(42, 18);
}
