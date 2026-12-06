// Pure TypeScript GPU Shaders for 22-hud (KESTREL-9 · TARGET ACQUIRED)
// Faithfully ports COMP_FS + UnrealBloom + FINAL_FS from 22-hud/js/post.js:
// - Dark cyan/amber tactical radial background + parallax hexagonal grid revealed by wave uHex
// - Keep-cyan marker decoding (g < 0.7 * b -> g /= 0.55) so RDR/SPECTRUM/DATA LINK/graticule
//   stay cool cyan while the rest of the HUD & Earth re-inks to blazing Alert Orange inside uWave!
// - Expanding radial alert orange wavefront (wf, wf2, ann) from target (uTgtX, uTgtY)
// - 8-tap phosphor bloom + soft shoulder highlight bleed
// - CRT power-on aperture (0.0-0.3s), micro-glitch slices, radial chromatic aberration,
//   3px scanlines, rolling interference band, vignette, crushed-black white-hot impact flash,
//   CRT power-off collapse (9.767-9.967s), and animated film grain.
import {
  defineShader,
  defineShaderFunction,
  t,
  vec2,
  vec3,
  vec4,
  float,
  sin,
  cos,
  asin,
  acos,
  atan2,
  sqrt,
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
  image0Sample,
  image0Size,
  type Float,
  type Vec2,
  type Vec3,
  type Vec4,
} from "@anonmotion/shader";

const h11 = defineShaderFunction((p: Float): Float => {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
});

const h21 = defineShaderFunction((p: Vec2): Float => {
  p = fract(p * vec2(123.34, 456.21));
  p += vec2(dot(p, p + vec2(45.32)));
  return fract(p.x * p.y);
});

const h21g = defineShaderFunction((p: Vec2): Float => {
  let p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += vec3(dot(p3, p3.yzx + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
});

const hexDist = defineShaderFunction((p: Vec2): Float => {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
});

const reink = defineShaderFunction((c: Vec3): Vec3 => {
  const I = max(c.r, max(c.g, c.b));
  const w = min(c.r, min(c.g, c.b)) / max(I, 0.0001);
  const o = mix(vec3(1.0, 0.40, 0.0), vec3(1.0, 0.86, 0.70), smoothstep(0.3, 0.95, w));
  return o * I * 1.05;
});

const decodeAndReink = defineShaderFunction((s: Vec4, inside: Float, ann: Float): Vec3 => {
    // Convert premultiplied layerSample back to straight RGB for accurate color classification
    if (s.a < 0.002) {
      return vec3(0.0);
    }
    const rgb = s.rgb / max(s.a, 0.002);
    // Keep-cyan marker (g <= 0.7 * b and b > 0.02): decode g / 0.55 and exempt from orange re-ink
    const kc = step(rgb.g, 0.70 * rgb.b) * step(0.02, rgb.b);
    rgb.g = mix(rgb.g, min(rgb.g / 0.55, 1.0), kc);
    // True reds (REC dot) keep their color
    const keep = step(rgb.g + 0.12, rgb.r);
    const re = reink(rgb) * (1.06 + 0.35 * ann);
    const out = mix(rgb, re, inside * (1.0 - keep) * (1.0 - kc));
    return out * s.a;
  }
);

const compAt = defineShaderFunction((px: Vec2, u?: any): Vec3 => {
  const c = vec2(960.0, 540.0);
  const d0 = length((px - c) / 1080.0);
  const bg = mix(vec3(0.012, 0.058, 0.070), vec3(0.004, 0.018, 0.024), smoothstep(0.0, 0.95, d0));
  const bgA = mix(vec3(0.042, 0.014, 0.006), vec3(0.012, 0.005, 0.004), smoothstep(0.0, 0.95, d0));

  // Parallax hexagonal grid revealed from scope center
  const pxh = c + (px - c) / max(u.HexS, 0.01);
  const S = 30.0;
  const uv = pxh / S;
  const r = vec2(1.0, 1.7320508);
  const hh = r * 0.5;
  const a = mod(uv, r) - hh;
  const b = mod(uv - hh, r) - hh;
  let gv = b;
  if (dot(a, a) < dot(b, b)) {
    gv = a;
  }
  const id = uv - gv;
  const e = 0.5 - hexDist(gv);
  const line = 1.0 - smoothstep(0.0, 1.15 / S, e);
  const dc = length(id * S - c) * u.HexS;
  const rev = smoothstep(u.Hex, u.Hex - 40.0, dc);
  const front = exp(-pow((dc - u.Hex) / 70.0, 2.0)) * step(1.0, u.Hex);
  const cellR = h21(id + vec2(3.1, 3.1));
  const tw = step(0.965, h21(id + vec2(floor(u.Time * 5.0) * 0.371, floor(u.Time * 5.0) * 0.371)));
  const mask =
    mix(0.55, 1.0, smoothstep(1.0, 0.3, d0)) *
    mix(0.35, 1.0, smoothstep(u.Scope - 90.0, u.Scope + 10.0, length(px - c)));
  const hexc =
    vec3(0.05, 0.36, 0.42) *
    (line * (0.16 + 0.10 * step(0.8, cellR)) * rev * mask + line * front * 0.9 + tw * rev * 0.035 * mask);

  // Alert orange radial wave from target (TgtX, TgtY)
  const dw = length(px - vec2(u.TgtX, u.TgtY));
  let inside = 0.0;
  let wf = 0.0;
  let wf2 = 0.0;
  let ann = 0.0;
  if (u.Wave >= 0.0) {
    inside = 1.0 - smoothstep(u.Wave - 110.0, u.Wave, dw);
    const fadeW = 1.0 - smoothstep(1100.0, 1300.0, u.Wave);
    wf = exp(-pow((dw - u.Wave) / 9.0, 2.0)) * fadeW;
    wf2 = exp(-pow((dw - u.Wave + 60.0) / 90.0, 2.0)) * fadeW;
    ann = exp(-pow((dw - u.Wave + 22.0) / 40.0, 2.0)) * (1.0 - smoothstep(900.0, 1300.0, u.Wave));
  }

  const base = mix(bg, bgA, inside) + mix(hexc, reink(hexc), inside * 0.3);

  // Sample Holo+HUD layer
  const hu = layerSample(px);
  const hc = decodeAndReink(hu, inside, ann);
  let col = base * (1.0 - hu.a) + hc;

  // 8-tap phosphor bloom around glowing HUD & hologram strokes
  let bl = vec3(0.0);
  for (let i = 0; i < 8; i++) {
    const ang = float(i) * 0.7853982;
    const dir = vec2(cos(ang), sin(ang));
    const s1 = layerSample(px + dir * 3.2);
    const s2 = layerSample(px + dir * 7.5);
    const b1 = decodeAndReink(s1, inside, ann);
    const b2 = decodeAndReink(s2, inside, ann);
    bl += max(b1 - vec3(0.22), vec3(0.0)) * 0.65 + max(b2 - vec3(0.26), vec3(0.0)) * 0.35;
  }
  col += (bl / 8.0) * u.BloomStr;

  // Luminous orange wavefront ring + hex wavefront flash
  col += vec3(1.0, 0.72, 0.45) * wf * 0.32 + vec3(1.0, 0.38, 0.0) * line * wf2 * 0.75;
  return col;
});

export const hudPostEffectSrc = defineShader({
  uniforms: {
    Time: t.float,
    Frame: t.float,
    Wave: t.float,
    Hex: t.float,
    Scope: t.float,
    HexS: t.float,
    TgtX: t.float,
    TgtY: t.float,
    Open: t.float,
    Glitch: t.float,
    Flash: t.float,
    CA: t.float,
    Roll: t.float,
    CloseAmt: t.float,
    BloomStr: t.float,
  },
  helpers: [h11, h21, h21g, hexDist, reink, decodeAndReink, compAt],
  layerEffect(pos, u) {
    // CRT power-off squash (last 6 frames)
    const cz = u.CloseAmt;
    let csy = 1.0;
    let csx = 1.0;
    if (cz > 0.0) {
      csy = max(pow(1.0 - min(cz / 0.6, 1.0), 2.2), 0.003);
      if (cz > 0.6) {
        csx = max(1.0 - (cz - 0.6) / 0.4, 0.0);
      }
    }

    const vUv = pos / vec2(1920.0, 1080.0);
    let uv = vUv;
    if (cz > 0.0) {
      uv = vec2(0.5 + (vUv.x - 0.5) / max(csx, 0.001), 0.5 + (vUv.y - 0.5) / csy);
    }

    // Micro-glitch horizontal slice displacement
    const g = u.Glitch;
    const bnd = floor(uv.y * 54.0);
    const hb = h11(bnd * 1.7 + u.Frame * 13.1);
    const sl = step(1.0 - 0.22 * g, hb);
    uv.x += sl * (h11(bnd * 3.1 + u.Frame * 7.7) - 0.5) * 0.07 * g;

    // Radial chromatic aberration (fast R/G/B offset sample)
    const dc = uv - vec2(0.5);
    const dcs = dc * vec2(1.78, 1.0);
    const r2 = dot(dcs, dcs);
    const off = dc * (u.CA * (0.3 + r2 * 1.2) + 0.008 * g * sl + 0.002 * g) * vec2(1920.0, 1080.0);

    const pxC = uv * vec2(1920.0, 1080.0);
    let col = compAt(pxC);
    // Subtle R/B chromatic shift directly on HUD layer for crisp speed
    if (length(off) > 0.15) {
      const sR = layerSample(pxC + off);
      const sB = layerSample(pxC - off);
      const dw = length(pxC - vec2(u.TgtX, u.TgtY));
      let ins = 0.0;
      if (u.Wave >= 0.0) {
        ins = 1.0 - smoothstep(u.Wave - 110.0, u.Wave, dw);
      }
      const cR = decodeAndReink(sR, ins, 0.0);
      const cB = decodeAndReink(sB, ins, 0.0);
      col.r = mix(col.r, max(col.r, cR.r), 0.55);
      col.b = mix(col.b, max(col.b, cB.b), 0.55);
    }

    // Soft shoulder highlight bleed (overbright -> white-hot)
    const mx = max(col.r, max(col.g, col.b));
    col += vec3(max(mx - 1.0, 0.0) * 0.45);
    col = col / (vec3(1.0) + max(col - vec3(1.0), vec3(0.0)) * 0.5);

    // 3px CRT scanlines + rolling interference band
    col *= 0.90 + 0.10 * cos((pos.y * 6.2831853) / 3.0);
    const band = exp(-pow((1.0 - vUv.y - (1.15 - fract(u.Time * u.Roll) * 1.3)) * 9.0, 2.0));
    col *= 1.0 + 0.07 * band;
    col += vec3(0.0, 0.012, 0.014) * band;

    // Vignette
    const v = smoothstep(1.35, 0.35, length(dc * vec2(1.25, 1.0)) * 1.25);
    col *= mix(0.55, 1.0, v);

    // CRT power-on aperture (0.0 - 0.3s): hot cyan line opens vertically
    if (u.Open < 1.0) {
      const ah = u.Open * 0.5;
      const dy = abs(vUv.y - 0.5);
      const m = smoothstep(ah + 0.002, ah - 0.002, dy);
      const hx = exp(-pow((vUv.x - 0.5) / (0.18 + 0.9 * u.Open), 2.0));
      const lineGlow = exp(-pow(((dy - ah) * 1080.0) / (3.0 + 6.0 * (1.0 - u.Open)), 2.0)) * (1.0 - u.Open) * 1.6 * hx;
      col = col * m + vec3(0.65, 1.0, 1.0) * lineGlow;
    }

    // Impact flash: white-hot lines on crushed blacks
    if (u.Flash > 0.0) {
      const lm = max(col.r, max(col.g, col.b));
      const lit = smoothstep(0.40, 0.75, lm);
      const hot = min(col * 2.6 + vec3(0.3) * lit, vec3(1.6));
      col = mix(col, mix(col * 0.25, hot, lit), u.Flash);
    }

    // CRT power-off collapse glow
    if (cz > 0.0) {
      const inb = step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
      col *= inb * (1.0 + 2.0 * cz);
      const dyp = abs(vUv.y - 0.5) * 1080.0;
      const dxn = abs(vUv.x - 0.5) * 2.0;
      const lineG =
        exp((-dyp * dyp) / (4.0 + 400.0 * csy)) *
        smoothstep(csx + 0.03, csx - 0.03, dxn) *
        smoothstep(0.15, 0.55, cz);
      const dotG =
        exp(-(dxn * dxn * 900.0 + (dyp * dyp) / 30.0)) *
        smoothstep(0.55, 0.9, cz) *
        (1.0 - 0.6 * smoothstep(0.9, 1.0, cz));
      col += vec3(0.8, 0.97, 1.0) * (lineG * 1.1 + dotG * 1.4);
    }

    // Fine grain + dither
    const gn = h21g(pos + vec2(u.Frame * 17.13, u.Frame * 17.13)) - 0.5;
    col += vec3(gn * 0.028 + (h21g(pos * 1.37 + vec2(u.Frame, u.Frame)) - 0.5) / 255.0);

    return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
  },
});

// ============================================================================
// GPU Ray-Sphere 3D Holographic Earth Shader
// Replaces per-frame JS 3D vertex projection of 30,000+ coastline/grid/dot
// vertices and 7x VM JSON decoding with a single hardware-accelerated fragment
// pass sampling a 4096x2048 SDF coastline + land-mask texture (earth-holo.png).
// ============================================================================

const easeOutC = defineShaderFunction((x: Float): Float => {
  const c = clamp(x, 0.0, 1.0);
  const inv = 1.0 - c;
  return 1.0 - inv * inv * inv;
});

const easeInOutC = defineShaderFunction((x: Float): Float => {
  const c = clamp(x, 0.0, 1.0);
  if (c < 0.5) {
    return 4.0 * c * c * c;
  }
  const k = -2.0 * c + 2.0;
  return 1.0 - (k * k * k) / 2.0;
});

const invSpinTilt = defineShaderFunction((w: Vec3, spinY: Float, tiltX: Float): Vec3 => {
  const cx = cos(tiltX);
  const sx = sin(tiltX);
  const cy = cos(spinY);
  const sy = sin(spinY);
  // 1) Inverse X rotation (-tiltX)
  const x1 = w.x;
  const y1 = w.y * cx + w.z * sx;
  const z1 = -w.y * sx + w.z * cx;
  // 2) Inverse Y rotation (-spinY)
  return vec3(x1 * cy - z1 * sy, y1, x1 * sy + z1 * cy);
});

const evalEarthSurface = defineShaderFunction(
  (
    hitW: Vec3,
    tHit: Float,
    ndv: Float,
    isBack: Float,
    spinY: Float,
    tiltX: Float,
    z: Float,
    gain: Float,
    t: Float,
    coastGrow: Float
  ): Vec4 => {
    const loc = invSpinTilt(hitW, spinY, tiltX);
    const latRad = asin(clamp(loc.y, -1.0, 1.0));
    const lonRad = atan2(loc.x, loc.z);
    const latDeg = latRad * 57.2957795;
    const lonDeg = lonRad * 57.2957795;
    const cosLat = max(cos(latRad), 0.12);

    // Equirectangular UV in pixel coordinates of earth-holo.png (4096x2048)
    const sz = image0Size();
    const uCoord = (lonRad + 3.14159265) / 6.2831853;
    const vCoord = (1.57079633 - latRad) / 3.14159265;
    const tex = image0Sample(vec2(uCoord * sz.x, vCoord * sz.y));

    // Analytical screen-space degrees per pixel for razor-sharp vector AA at any zoom
    const degPerPx = (tHit / 2015.3075) * 57.2957795 / sqrt(max(ndv, 0.15));

    let outRGB = vec3(0.0);
    let outA = 0.0;

    // 1) 10-degree Graticule (keep-cyan encoded rgb(0, 126, 255))
    const gratGrow = easeOutC((t - 1.2) / 1.0);
    const gratBase = 0.24 * (1.0 - 0.35 * z) * gain;
    if (gratGrow > 0.01 && gratBase > 0.005) {
      let gAlpha = gratBase;
      if (isBack > 0.5) {
        gAlpha = gratBase * 0.22 * step(z, 0.3);
      }
      if (gAlpha > 0.004) {
        const dLat10 = abs(fract(latDeg / 10.0 + 0.5) - 0.5) * 10.0;
        const dLon10 = abs(fract(lonDeg / 10.0 + 0.5) - 0.5) * 10.0 * cosLat;
        const dMin10 = min(dLat10, dLon10);
        const px10 = dMin10 / max(degPerPx, 0.0005);
        const line10 = (1.0 - smoothstep(0.35, 1.15, px10)) * step(abs(latDeg), 84.0);
        const rev10 = smoothstep(0.0, 0.15, gratGrow - (abs(latDeg) / 90.0) * 0.55);
        const a10 = clamp(line10 * gAlpha * rev10, 0.0, 1.0);
        const c10 = vec3(0.0, 0.494, 1.0);
        outRGB = c10 * a10 + outRGB * (1.0 - a10);
        outA = a10 + outA * (1.0 - a10);
      }
    }

    // 2) Fine 1-degree grid around Shanghai target (front only, keep-cyan)
    if (isBack < 0.5) {
      const fineGrow = easeOutC((t - 6.65) / 0.9);
      const fineAlpha = 0.48 * z * gain;
      if (fineGrow > 0.01 && fineAlpha > 0.01) {
        const inLat = step(22.0, latDeg) * step(latDeg, 41.0);
        const inLon = step(110.0, lonDeg) * step(lonDeg, 133.0);
        const inBox = inLat * inLon;
        if (inBox > 0.5) {
          const dLat1 = abs(fract(latDeg + 0.5) - 0.5);
          const dLon1 = abs(fract(lonDeg + 0.5) - 0.5) * cosLat;
          const px1 = min(dLat1, dLon1) / max(degPerPx, 0.0005);
          const line1 = 1.0 - smoothstep(0.35, 1.15, px1);
          const a1 = clamp(line1 * fineAlpha * fineGrow, 0.0, 1.0);
          const c1 = vec3(0.0, 0.494, 1.0);
          outRGB = c1 * a1 + outRGB * (1.0 - a1);
          outA = a1 + outA * (1.0 - a1);
        }
      }

      // 3) Global + Dense Shanghai Land Dots (keep-cyan, masked by tex.g)
      const isLand = step(0.45, tex.g);
      if (isLand > 0.5) {
        const dotsGrow = easeOutC((t - 2.0) / 1.2);
        const dotsAlpha = 0.34 * (1.0 - 0.75 * z) * gain;
        if (dotsGrow > 0.01 && dotsAlpha > 0.01) {
          const stepDeg = 2.4;
          const gy = latDeg / stepDeg;
          const gx = (lonDeg * cosLat) / stepDeg;
          const cellId = vec2(floor(gx), floor(gy));
          const cellSeed = h21(cellId + vec2(11.3, 7.1));
          const fPos = vec2(fract(gx) - 0.5, fract(gy) - 0.5) * stepDeg;
          const dDotPx = length(fPos) / max(degPerPx, 0.0005);
          const dotM = (1.0 - smoothstep(0.9, 1.65, dDotPx)) * step(cellSeed, dotsGrow);
          const aDot = clamp(dotM * dotsAlpha, 0.0, 1.0);
          const cDot = vec3(0.0, 0.451, 0.961);
          outRGB = cDot * aDot + outRGB * (1.0 - aDot);
          outA = aDot + outA * (1.0 - aDot);
        }

        const denseGrow = easeOutC((t - 6.55) / 1.0);
        const denseAlpha = 0.62 * z * gain;
        if (denseGrow > 0.01 && denseAlpha > 0.02) {
          const inB = step(22.0, latDeg) * step(latDeg, 41.0) * step(110.0, lonDeg) * step(lonDeg, 133.0);
          if (inB > 0.5) {
            const dStep = 0.35;
            const gy2 = latDeg / dStep;
            const gx2 = (lonDeg * cosLat) / dStep;
            const cid2 = vec2(floor(gx2), floor(gy2));
            const cSeed2 = h21(cid2 + vec2(19.7, 3.3));
            const fPos2 = vec2(fract(gx2) - 0.5, fract(gy2) - 0.5) * dStep;
            const dPx2 = length(fPos2) / max(degPerPx, 0.0005);
            const dotM2 = (1.0 - smoothstep(0.95, 1.65, dPx2)) * step(cSeed2, denseGrow);
            const aDot2 = clamp(dotM2 * denseAlpha, 0.0, 1.0);
            const cDot2 = vec3(0.0, 0.478, 0.980);
            outRGB = cDot2 * aDot2 + outRGB * (1.0 - aDot2);
            outA = aDot2 + outA * (1.0 - aDot2);
          }
        }
      }
    }

    // 4) 50m Coastlines from 4K SDF (R = 1 - dist/6.0, B = per-ring build-on seed)
    if (coastGrow > 0.005 && tex.r > 0.01) {
      const reveal = smoothstep(0.0, 0.22, coastGrow * 1.55 - tex.b * 0.55);
      if (reveal > 0.005) {
        const texDist = (1.0 - tex.r) * 6.0;
        const pixDist = texDist / max(degPerPx * 11.37778, 0.002);
        let lw = mix(1.35, 1.8, z);
        let cAlpha = clamp(0.92 * gain, 0.0, 1.0);
        let cCol = vec3(0.0, 0.898, 1.0);
        if (isBack > 0.5) {
          lw = 0.9;
          cAlpha = clamp(0.11 * gain * (1.0 - z), 0.0, 0.25);
          cCol = vec3(0.0, 0.824, 0.941);
        }
        const coastM = (1.0 - smoothstep(lw * 0.5 - 0.45, lw * 0.5 + 0.65, pixDist)) * reveal;
        let aC = clamp(coastM * cAlpha, 0.0, 1.0);

        // Sweeping horizontal scan band glint on front coastlines (1.4s..6.4s)
        if (isBack < 0.5 && t > 1.4 && t < 6.4) {
          const sp = fract((t - 1.4) / 2.0);
          const scanY = mix(1.25, -1.25, easeInOutC(sp));
          const glint = 1.0 - smoothstep(0.0, 0.055, abs(hitW.y - scanY));
          cCol = mix(cCol, vec3(0.86, 1.0, 1.0), glint * 0.85);
          aC = clamp(aC * (1.0 + glint * 0.35), 0.0, 1.0);
        }
        outRGB = cCol * aC + outRGB * (1.0 - aC);
        outA = aC + outA * (1.0 - aC);
      }
    }

    // 5) Expanding surface pulse ring around Shanghai after LOCK (6.4s)
    if (isBack < 0.5 && t >= 6.4) {
      const pt = t - 6.4;
      const fracPt = fract(pt);
      const pulseAng = fracPt * 0.12;
      const pulseAmp = 0.7 * (1.0 - fracPt) * step(0.25, pt);
      if (pulseAmp > 0.02 && pulseAng > 0.002) {
        // Shanghai local unit normal: lat 31.2333°, lon 121.4833°
        const tNorm = vec3(0.729193, 0.518521, -0.446556);
        const ang = acos(clamp(dot(normalize(loc), tNorm), -1.0, 1.0));
        const dDeg = abs(ang - pulseAng) * 57.2957795;
        const dPx = dDeg / max(degPerPx, 0.0005);
        const ringM = 1.0 - smoothstep(0.4, 1.3, dPx);
        const aR = clamp(ringM * pulseAmp * gain, 0.0, 1.0);
        const cR = vec3(0.91, 0.996, 1.0);
        outRGB = cR * aR + outRGB * (1.0 - aR);
        outA = aR + outA * (1.0 - aR);
      }
    }

    return vec4(outRGB, outA);
  }
);

export const hudGlobeShaderSrc = defineShader({
  uniforms: {
    // Packed into 5 vec4s (20 floats total) to fit MyGo's [5][4]float32 uniform buffer:
    // U0: (camPos.x, camPos.y, camPos.z, spinY)
    // U1: (camR.x,   camR.y,   camR.z,   tiltX)
    // U2: (camU.x,   camU.y,   camU.z,   zoom)
    // U3: (camF.x,   camF.y,   camF.z,   gain)
    // U4: (t,        scopeR,   dive,     coastGrow)
    U0: t.vec4,
    U1: t.vec4,
    U2: t.vec4,
    U3: t.vec4,
    U4: t.vec4,
  },
  helpers: [h21, easeOutC, easeInOutC, invSpinTilt, evalEarthSurface],
  fragment(pos, u) {
    const camPos = u.U0.xyz;
    const spinY = u.U0.w;
    const camR = u.U1.xyz;
    const tiltX = u.U1.w;
    const camU = u.U2.xyz;
    const z = u.U2.w;
    const camF = u.U3.xyz;
    const baseGain = u.U3.w;
    const t = u.U4.x;
    const scopeR = u.U4.y;
    const dive = u.U4.z;
    const coastGrow = u.U4.w;

    // Scope mask & active-dive unmask (exact match to holo.ts / post.js)
    const distCenter = length(pos - vec2(960.0, 540.0));
    const inScope = 1.0 - smoothstep(scopeR - 1.0, scopeR + 1.0, distCenter);
    let outsideMult = 0.0;
    if (dive < 0.02) {
      if (z > 0.15) {
        outsideMult = 0.09;
      }
    } else {
      outsideMult = 0.55 + 0.45 * (1.0 - dive);
    }
    const effGain = baseGain * mix(outsideMult, 1.0, inScope);
    if (effGain <= 0.002) {
      return vec4(0.0);
    }

    // Ray from camera through pixel (exact inverse of holo.ts projectV, FOV=30°)
    const ndcX = (pos.x - 960.0) / 2015.3075;
    const ndcY = (540.0 - pos.y) / 2015.3075;
    const rayDir = normalize(camF + camR * ndcX + camU * ndcY);

    const b = dot(camPos, rayDir);
    const c = dot(camPos, camPos) - 1.0;
    const disc = b * b - c;

    let accRGB = vec3(0.0);
    let accA = 0.0;

    // 1) Fresnel atmosphere shell (pre-dive, inside scope)
    const shellA = easeOutC((t - 1.2) / 1.0) * (1.0 - z) * baseGain * inScope;
    if (shellA > 0.01 && b < 0.0) {
      const dOrig = sqrt(max(0.0, dot(camPos, camPos) - b * b));
      if (dOrig < 1.04) {
        const g1 = mix(0.03, 0.14, smoothstep(0.0, 0.75, dOrig));
        const g2 = mix(g1, 0.32, smoothstep(0.75, 0.95, dOrig));
        const g3 = g2 * (1.0 - smoothstep(0.95, 1.04, dOrig));
        const aS = clamp(g3 * shellA, 0.0, 1.0);
        const cS = mix(vec3(0.0, 0.55, 0.71), vec3(0.0, 0.88, 1.0), smoothstep(0.7, 0.96, dOrig));
        accRGB = cS * aS;
        accA = aS;
      }
    }

    // 2) Ray-sphere intersection (back hemisphere first, then front hemisphere)
    if (disc > 0.0) {
      const sq = sqrt(disc);
      const tFront = -b - sq;
      const tBack = -b + sq;

      if (tBack > 0.05 && z < 0.45) {
        const hitB = camPos + rayDir * tBack;
        const ndvB = abs(dot(hitB, rayDir));
        const backRes = evalEarthSurface(hitB, tBack, ndvB, 1.0, spinY, tiltX, z, effGain, t, coastGrow);
        accRGB = backRes.rgb + accRGB * (1.0 - backRes.a);
        accA = backRes.a + accA * (1.0 - backRes.a);
      }

      if (tFront > 0.01) {
        const hitF = camPos + rayDir * tFront;
        const ndvF = abs(dot(hitF, rayDir));
        const frontRes = evalEarthSurface(hitF, tFront, ndvF, 0.0, spinY, tiltX, z, effGain, t, coastGrow);
        accRGB = frontRes.rgb + accRGB * (1.0 - frontRes.a);
        accA = frontRes.a + accA * (1.0 - frontRes.a);
      }
    }

    return vec4(clamp(accRGB, vec3(0.0), vec3(1.0)), clamp(accA, 0.0, 1.0));
  },
});
