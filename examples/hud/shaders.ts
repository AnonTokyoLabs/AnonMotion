// Pure TypeScript GPU Shaders for 22-hud (KESTREL-9 · TARGET ACQUIRED)
// Faithfully ports COMP_FS + UnrealBloom + FINAL_FS from 22-hud/js/post.js:
// - Dark cyan/amber tactical radial background + parallax hexagonal grid revealed by wave hex
// - Keep-cyan marker decoding (g < 0.7 * b -> g /= 0.55) so RDR/SPECTRUM/DATA LINK/graticule
//   stay cool cyan while the rest of the HUD & Earth re-inks to blazing Alert Orange inside wave!
// - Expanding radial alert orange wavefront (wf, wf2, ann) from target (tgtX, tgtY)
// - 8-tap phosphor bloom + soft shoulder highlight bleed
// - CRT power-on aperture (0.0-0.3s), micro-glitch slices, radial chromatic aberration,
//   3px scanlines, rolling interference band, vignette, crushed-black white-hot impact flash,
//   CRT power-off collapse (9.767-9.967s), and animated film grain.
import {
  shader,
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
  type Float,
  type Vec2,
  type Vec3,
  type Vec4,
  type Sampler,
} from "@anonmotion/shader";
import type { ImageHandle } from "@anonmotion/core";

function h11(p: Float): Float {
  "use gpu";
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

function h21(p: Vec2): Float {
  "use gpu";
  let q = fract(p.mul(vec2(123.34, 456.21)));
  q = q.add(vec2(dot(q, q.add(vec2(45.32)))));
  return fract(q.x * q.y);
}

function h21g(p: Vec2): Float {
  "use gpu";
  let p3 = fract(vec3(p.x, p.y, p.x).scale(0.1031));
  p3 = p3.add(vec3(dot(p3, p3.yzx.add(vec3(33.33)))));
  return fract((p3.x + p3.y) * p3.z);
}

function hexDist(p: Vec2): Float {
  "use gpu";
  const a = abs(p);
  return max(dot(a, normalize(vec2(1.0, 1.7320508))), a.x);
}

function reink(c: Vec3): Vec3 {
  "use gpu";
  const I = max(c.r, max(c.g, c.b));
  const w = min(c.r, min(c.g, c.b)) / max(I, 0.0001);
  const o = mix(vec3(1.0, 0.4, 0.0), vec3(1.0, 0.86, 0.7), smoothstep(0.3, 0.95, w));
  return o.scale(I * 1.05);
}

function decodeAndReink(s: Vec4, inside: Float, ann: Float): Vec3 {
  "use gpu";
  // Convert premultiplied layer sample back to straight RGB for accurate color classification
  if (s.a < 0.002) {
    return vec3(0.0);
  }
  let rgb = s.rgb.div(max(s.a, 0.002));
  // Keep-cyan marker (g <= 0.7 * b and b > 0.02): decode g / 0.55 and exempt from orange re-ink
  const kc = step(rgb.g, 0.7 * rgb.b) * step(0.02, rgb.b);
  rgb.g = mix(rgb.g, min(rgb.g / 0.55, 1.0), kc);
  // True reds (REC dot) keep their color
  const keep = step(rgb.g + 0.12, rgb.r);
  const re = reink(rgb).scale(1.06 + 0.35 * ann);
  const out = mix(rgb, re, inside * (1.0 - keep) * (1.0 - kc));
  return out.scale(s.a);
}

export interface HudPostOptions {
  time: number;
  frame: number;
  wave: number;
  hex: number;
  scope: number;
  hexS: number;
  tgtX: number;
  tgtY: number;
  open: number;
  glitch: number;
  flash: number;
  ca: number;
  roll: number;
  closeAmt: number;
  bloomStr: number;
}

export function hudPostEffect(opts: HudPostOptions) {
  const {
    time,
    frame,
    wave,
    hex,
    scope,
    hexS,
    tgtX,
    tgtY,
    open,
    glitch,
    flash,
    ca,
    roll,
    closeAmt,
    bloomStr,
  } = opts;

  function compAt(px: Vec2, layer: Sampler): Vec3 {
    "use gpu";
    const c = vec2(960.0, 540.0);
    const d0 = length(px.sub(c).div(1080.0));
    const bg = mix(vec3(0.012, 0.058, 0.07), vec3(0.004, 0.018, 0.024), smoothstep(0.0, 0.95, d0));
    const bgA = mix(vec3(0.042, 0.014, 0.006), vec3(0.012, 0.005, 0.004), smoothstep(0.0, 0.95, d0));

    // Parallax hexagonal grid revealed from scope center
    const pxh = c.add(px.sub(c).div(max(hexS, 0.01)));
    const S = 30.0;
    const uv = pxh.div(S);
    const r = vec2(1.0, 1.7320508);
    const hh = r.scale(0.5);
    const a = mod(uv, r).sub(hh);
    const b = mod(uv.sub(hh), r).sub(hh);
    let gv = b;
    if (dot(a, a) < dot(b, b)) {
      gv = a;
    }
    const id = uv.sub(gv);
    const e = 0.5 - hexDist(gv);
    const line = 1.0 - smoothstep(0.0, 1.15 / S, e);
    const dc = length(id.scale(S).sub(c)) * hexS;
    const rev = smoothstep(hex, hex - 40.0, dc);
    const front = exp(-pow((dc - hex) / 70.0, 2.0)) * step(1.0, hex);
    const cellR = h21(id.add(vec2(3.1, 3.1)));
    const tw = step(0.965, h21(id.add(vec2(floor(time * 5.0) * 0.371, floor(time * 5.0) * 0.371))));
    const mask =
      mix(0.55, 1.0, smoothstep(1.0, 0.3, d0)) *
      mix(0.35, 1.0, smoothstep(scope - 90.0, scope + 10.0, length(px.sub(c))));
    const hexc = vec3(0.05, 0.36, 0.42).scale(
      line * (0.16 + 0.1 * step(0.8, cellR)) * rev * mask + line * front * 0.9 + tw * rev * 0.035 * mask
    );

    // Alert orange radial wave from target (tgtX, tgtY)
    const dw = length(px.sub(vec2(tgtX, tgtY)));
    let inside = 0.0;
    let wf = 0.0;
    let wf2 = 0.0;
    let ann = 0.0;
    if (wave >= 0.0) {
      inside = 1.0 - smoothstep(wave - 110.0, wave, dw);
      const fadeW = 1.0 - smoothstep(1100.0, 1300.0, wave);
      wf = exp(-pow((dw - wave) / 9.0, 2.0)) * fadeW;
      wf2 = exp(-pow((dw - wave + 60.0) / 90.0, 2.0)) * fadeW;
      ann = exp(-pow((dw - wave + 22.0) / 40.0, 2.0)) * (1.0 - smoothstep(900.0, 1300.0, wave));
    }

    const base = mix(bg, bgA, inside).add(mix(hexc, reink(hexc), inside * 0.3));

    // Sample Holo+HUD layer
    const hu = layer.sample(px);
    const hc = decodeAndReink(hu, inside, ann);
    let col = base.scale(1.0 - hu.a).add(hc);

    // 8-tap phosphor bloom around glowing HUD & hologram strokes
    let bl = vec3(0.0);
    for (let i = 0; i < 8; i++) {
      const ang = float(i) * 0.7853982;
      const dir = vec2(cos(ang), sin(ang));
      const s1 = layer.sample(px.add(dir.scale(3.2)));
      const s2 = layer.sample(px.add(dir.scale(7.5)));
      const b1 = decodeAndReink(s1, inside, ann);
      const b2 = decodeAndReink(s2, inside, ann);
      bl = bl.add(max(b1.sub(vec3(0.22)), vec3(0.0)).scale(0.65)).add(max(b2.sub(vec3(0.26)), vec3(0.0)).scale(0.35));
    }
    col = col.add(bl.div(8.0).scale(bloomStr));

    // Luminous orange wavefront ring + hex wavefront flash
    col = col.add(vec3(1.0, 0.72, 0.45).scale(wf * 0.32)).add(vec3(1.0, 0.38, 0.0).scale(line * wf2 * 0.75));
    return col;
  }

  return shader
    .layer((pos, layer) => {
      // CRT power-off squash (last 6 frames)
      const cz = closeAmt;
      let csy = 1.0;
      let csx = 1.0;
      if (cz > 0.0) {
        csy = max(pow(1.0 - min(cz / 0.6, 1.0), 2.2), 0.003);
        if (cz > 0.6) {
          csx = max(1.0 - (cz - 0.6) / 0.4, 0.0);
        }
      }

      const vUv = pos.div(vec2(1920.0, 1080.0));
      let uv = vUv;
      if (cz > 0.0) {
        uv = vec2(0.5 + (vUv.x - 0.5) / max(csx, 0.001), 0.5 + (vUv.y - 0.5) / csy);
      }

      // Micro-glitch horizontal slice displacement
      const g = glitch;
      const bnd = floor(uv.y * 54.0);
      const hb = h11(bnd * 1.7 + frame * 13.1);
      const sl = step(1.0 - 0.22 * g, hb);
      uv.x += sl * (h11(bnd * 3.1 + frame * 7.7) - 0.5) * 0.07 * g;

      // Radial chromatic aberration (fast R/G/B offset sample)
      const dc = uv.sub(vec2(0.5));
      const dcs = dc.mul(vec2(1.78, 1.0));
      const r2 = dot(dcs, dcs);
      const off = dc.scale(ca * (0.3 + r2 * 1.2) + 0.008 * g * sl + 0.002 * g).mul(vec2(1920.0, 1080.0));

      const pxC = uv.mul(vec2(1920.0, 1080.0));
      let col = compAt(pxC, layer);
      // Subtle R/B chromatic shift directly on HUD layer for crisp speed
      if (length(off) > 0.15) {
        const sR = layer.sample(pxC.add(off));
        const sB = layer.sample(pxC.sub(off));
        const dw = length(pxC.sub(vec2(tgtX, tgtY)));
        let ins = 0.0;
        if (wave >= 0.0) {
          ins = 1.0 - smoothstep(wave - 110.0, wave, dw);
        }
        const cR = decodeAndReink(sR, ins, 0.0);
        const cB = decodeAndReink(sB, ins, 0.0);
        col.r = mix(col.r, max(col.r, cR.r), 0.55);
        col.b = mix(col.b, max(col.b, cB.b), 0.55);
      }

      // Soft shoulder highlight bleed (overbright -> white-hot)
      const mx = max(col.r, max(col.g, col.b));
      col = col.add(vec3(max(mx - 1.0, 0.0) * 0.45));
      col = col.div(vec3(1.0).add(max(col.sub(vec3(1.0)), vec3(0.0)).scale(0.5)));

      // 3px CRT scanlines + rolling interference band
      col = col.scale(0.9 + 0.1 * cos((pos.y * 6.2831853) / 3.0));
      const band = exp(-pow((1.0 - vUv.y - (1.15 - fract(time * roll) * 1.3)) * 9.0, 2.0));
      col = col.scale(1.0 + 0.07 * band);
      col = col.add(vec3(0.0, 0.012, 0.014).scale(band));

      // Vignette
      const v = smoothstep(1.35, 0.35, length(dc.mul(vec2(1.25, 1.0))) * 1.25);
      col = col.scale(mix(0.55, 1.0, v));

      // CRT power-on aperture (0.0 - 0.3s): hot cyan line opens vertically
      if (open < 1.0) {
        const ah = open * 0.5;
        const dy = abs(vUv.y - 0.5);
        const m = smoothstep(ah + 0.002, ah - 0.002, dy);
        const hx = exp(-pow((vUv.x - 0.5) / (0.18 + 0.9 * open), 2.0));
        const lineGlow =
          exp(-pow(((dy - ah) * 1080.0) / (3.0 + 6.0 * (1.0 - open)), 2.0)) * (1.0 - open) * 1.6 * hx;
        col = col.scale(m).add(vec3(0.65, 1.0, 1.0).scale(lineGlow));
      }

      // Impact flash: white-hot lines on crushed blacks
      if (flash > 0.0) {
        const lm = max(col.r, max(col.g, col.b));
        const lit = smoothstep(0.4, 0.75, lm);
        const hot = min(col.scale(2.6).add(vec3(0.3 * lit)), vec3(1.6));
        col = mix(col, mix(col.scale(0.25), hot, lit), flash);
      }

      // CRT power-off collapse glow
      if (cz > 0.0) {
        const inb = step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
        col = col.scale(inb * (1.0 + 2.0 * cz));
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
        col = col.add(vec3(0.8, 0.97, 1.0).scale(lineG * 1.1 + dotG * 1.4));
      }

      // Fine grain + dither
      const gn = h21g(pos.add(vec2(frame * 17.13, frame * 17.13))) - 0.5;
      col = col.add(vec3(gn * 0.028 + (h21g(pos.scale(1.37).add(vec2(frame, frame))) - 0.5) / 255.0));

      return vec4(clamp(col, vec3(0.0), vec3(1.0)), 1.0);
    })
    .padding(42, 12);
}

// ============================================================================
// GPU Ray-Sphere 3D Holographic Earth Shader
// Replaces per-frame JS 3D vertex projection of 30,000+ coastline/grid/dot
// vertices and 7x VM JSON decoding with a single hardware-accelerated fragment
// pass sampling a 4096x2048 SDF coastline + land-mask texture (earth-holo.png).
// ============================================================================

function easeOutC(x: Float): Float {
  "use gpu";
  const c = clamp(x, 0.0, 1.0);
  const inv = 1.0 - c;
  return 1.0 - inv * inv * inv;
}

function easeInOutC(x: Float): Float {
  "use gpu";
  const c = clamp(x, 0.0, 1.0);
  if (c < 0.5) {
    return 4.0 * c * c * c;
  }
  const k = -2.0 * c + 2.0;
  return 1.0 - (k * k * k) / 2.0;
}

function invSpinTilt(w: Vec3, spinY: Float, tiltX: Float): Vec3 {
  "use gpu";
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
}

function evalEarthSurface(
  earthTex: Sampler,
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
): Vec4 {
  "use gpu";
  const loc = invSpinTilt(hitW, spinY, tiltX);
  const latRad = asin(clamp(loc.y, -1.0, 1.0));
  const lonRad = atan2(loc.x, loc.z);
  const latDeg = latRad * 57.2957795;
  const lonDeg = lonRad * 57.2957795;
  const cosLat = max(cos(latRad), 0.12);

  // Equirectangular UV in pixel coordinates of earth-holo.png (4096x2048)
  const sz = earthTex.size;
  const uCoord = (lonRad + 3.14159265) / 6.2831853;
  const vCoord = (1.57079633 - latRad) / 3.14159265;
  const tex = earthTex.sample(vec2(uCoord * sz.x, vCoord * sz.y));

  // Analytical screen-space degrees per pixel for razor-sharp vector AA at any zoom
  const degPerPx = ((tHit / 2015.3075) * 57.2957795) / sqrt(max(ndv, 0.15));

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
      outRGB = c10.scale(a10).add(outRGB.scale(1.0 - a10));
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
        outRGB = c1.scale(a1).add(outRGB.scale(1.0 - a1));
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
        const cellSeed = h21(cellId.add(vec2(11.3, 7.1)));
        const fPos = vec2(fract(gx) - 0.5, fract(gy) - 0.5).scale(stepDeg);
        const dDotPx = length(fPos) / max(degPerPx, 0.0005);
        const dotM = (1.0 - smoothstep(0.9, 1.65, dDotPx)) * step(cellSeed, dotsGrow);
        const aDot = clamp(dotM * dotsAlpha, 0.0, 1.0);
        const cDot = vec3(0.0, 0.451, 0.961);
        outRGB = cDot.scale(aDot).add(outRGB.scale(1.0 - aDot));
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
          const cSeed2 = h21(cid2.add(vec2(19.7, 3.3)));
          const fPos2 = vec2(fract(gx2) - 0.5, fract(gy2) - 0.5).scale(dStep);
          const dPx2 = length(fPos2) / max(degPerPx, 0.0005);
          const dotM2 = (1.0 - smoothstep(0.95, 1.65, dPx2)) * step(cSeed2, denseGrow);
          const aDot2 = clamp(dotM2 * denseAlpha, 0.0, 1.0);
          const cDot2 = vec3(0.0, 0.478, 0.98);
          outRGB = cDot2.scale(aDot2).add(outRGB.scale(1.0 - aDot2));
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
      outRGB = cCol.scale(aC).add(outRGB.scale(1.0 - aC));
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
      outRGB = cR.scale(aR).add(outRGB.scale(1.0 - aR));
      outA = aR + outA * (1.0 - aR);
    }
  }

  return vec4(outRGB, outA);
}

export interface HudGlobeOptions {
  camPos: [number, number, number];
  camRight: [number, number, number];
  camUp: [number, number, number];
  camFwd: [number, number, number];
  spinY: number;
  tiltX: number;
  zoom: number;
  gain: number;
  time: number;
  scopeR: number;
  dive: number;
  coastGrow: number;
}

export function hudGlobeShader(earthTex: ImageHandle, opts: HudGlobeOptions) {
  // Pack into 5 vec4s (20 floats total) to stay compact across GPU uniform buffers
  const U0 = vec4(opts.camPos[0], opts.camPos[1], opts.camPos[2], opts.spinY);
  const U1 = vec4(opts.camRight[0], opts.camRight[1], opts.camRight[2], opts.tiltX);
  const U2 = vec4(opts.camUp[0], opts.camUp[1], opts.camUp[2], opts.zoom);
  const U3 = vec4(opts.camFwd[0], opts.camFwd[1], opts.camFwd[2], opts.gain);
  const U4 = vec4(opts.time, opts.scopeR, opts.dive, opts.coastGrow);

  return shader((pos) => {
    const camPos = U0.xyz;
    const spinY = U0.w;
    const camR = U1.xyz;
    const tiltX = U1.w;
    const camU = U2.xyz;
    const z = U2.w;
    const camF = U3.xyz;
    const baseGain = U3.w;
    const t = U4.x;
    const scopeR = U4.y;
    const dive = U4.z;
    const coastGrow = U4.w;

    // Scope mask & active-dive unmask (exact match to holo.ts / post.js)
    const distCenter = length(pos.sub(vec2(960.0, 540.0)));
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
    const rayDir = normalize(camF.add(camR.scale(ndcX)).add(camU.scale(ndcY)));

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
        accRGB = cS.scale(aS);
        accA = aS;
      }
    }

    // 2) Ray-sphere intersection (back hemisphere first, then front hemisphere)
    if (disc > 0.0) {
      const sq = sqrt(disc);
      const tFront = -b - sq;
      const tBack = -b + sq;

      if (tBack > 0.05 && z < 0.45) {
        const hitB = camPos.add(rayDir.scale(tBack));
        const ndvB = abs(dot(hitB, rayDir));
        const backRes = evalEarthSurface(earthTex, hitB, tBack, ndvB, 1.0, spinY, tiltX, z, effGain, t, coastGrow);
        accRGB = backRes.rgb.add(accRGB.scale(1.0 - backRes.a));
        accA = backRes.a + accA * (1.0 - backRes.a);
      }

      if (tFront > 0.01) {
        const hitF = camPos.add(rayDir.scale(tFront));
        const ndvF = abs(dot(hitF, rayDir));
        const frontRes = evalEarthSurface(earthTex, hitF, tFront, ndvF, 0.0, spinY, tiltX, z, effGain, t, coastGrow);
        accRGB = frontRes.rgb.add(accRGB.scale(1.0 - frontRes.a));
        accA = frontRes.a + accA * (1.0 - frontRes.a);
      }
    }

    return vec4(clamp(accRGB, vec3(0.0), vec3(1.0)), clamp(accA, 0.0, 1.0));
  });
}
