// Color & Gradient GPU Effects (@anonmotion/effects/color) — 21 GPU Effects.
import { shader, vec3, abs, pow, fract, dot, mix, max, clamp, length, smoothstep } from "../shader";
import { degDir, parseColorRGB, fxLuma, fxRgb2Hsv, fxHsv2Rgb, fxUnpremul, fxPremul, type EffectDescriptor } from "./common";

export function brightness(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => fxPremul(fxUnpremul(c).mul(amount), c.a));
}

export function contrast(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => fxPremul(fxUnpremul(c).sub(0.5).mul(amount).add(0.5), c.a));
}

export function saturation(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    return fxPremul(mix(vec3(fxLuma(rgb)), rgb, amount), c.a);
  });
}

export function exposure(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const stops = opts?.stops ?? opts?.exposure ?? 0;
  return shader.color((_p, c) => fxPremul(fxUnpremul(c).mul(pow(2.0, stops)), c.a));
}

export function hue(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const shift = (opts?.angle ?? opts?.degrees ?? opts?.hue ?? 0) / 360;
  return shader.color((_p, c) => {
    const h = fxRgb2Hsv(fxUnpremul(c));
    return fxPremul(fxHsv2Rgb(vec3(fract(h.x + shift), h.y, h.z)), c.a);
  });
}

export function grayscale(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    return fxPremul(mix(rgb, vec3(fxLuma(rgb)), clamp(amount, 0.0, 1.0)), c.a);
  });
}

export function invert(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    return fxPremul(mix(rgb, vec3(1.0).sub(rgb), clamp(amount, 0.0, 1.0)), c.a);
  });
}

export function tint(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const color = parseColorRGB(opts?.color, [1, 0.8, 0.4]);
  const amount = opts?.amount ?? 0.5;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    return fxPremul(mix(rgb, rgb.mul(color), clamp(amount, 0.0, 1.0)), c.a);
  });
}

export function duotone(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const dark = parseColorRGB(opts?.dark ?? opts?.shadows, [0.08, 0.05, 0.2]);
  const light = parseColorRGB(opts?.light ?? opts?.highlights, [1, 0.45, 0.25]);
  const amount = opts?.amount ?? 1;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    return fxPremul(mix(rgb, mix(dark, light, clamp(fxLuma(rgb), 0.0, 1.0)), clamp(amount, 0.0, 1.0)), c.a);
  });
}

export function colorCorrection(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const bright = opts?.brightness ?? 1;
  const cont = opts?.contrast ?? 1;
  const sat = opts?.saturation ?? 1;
  const expVal = opts?.exposure ?? 0;
  const gamma = opts?.gamma ?? 1;
  const hueShift = (opts?.hue ?? 0) / 360;
  return shader.color((_p, c) => {
    let rgb = fxUnpremul(c).mul(pow(2.0, expVal) * bright).sub(0.5).mul(cont).add(0.5);
    rgb = mix(vec3(fxLuma(rgb)), rgb, sat);
    if (abs(hueShift) > 0.0001) {
      const hsv = fxRgb2Hsv(clamp(rgb, 0.0, 1.0));
      rgb = fxHsv2Rgb(vec3(fract(hsv.x + hueShift), hsv.y, hsv.z));
    }
    return fxPremul(pow(max(rgb, 0.0), vec3(1.0 / max(gamma, 0.05))), c.a);
  });
}

export function colorKey(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const keyColor = parseColorRGB(opts?.color, [0, 1, 0]);
  const threshold = opts?.threshold ?? 0.35;
  const smoothness = opts?.smoothness ?? 0.12;
  const spill = opts?.spill ?? 0.3;
  return shader.color((_p, c) => {
    let rgb = fxUnpremul(c);
    const dist = length(rgb.sub(keyColor));
    const mask = smoothstep(threshold, threshold + max(smoothness, 0.001), dist);
    if (spill > 0.0) {
      const sp = 1.0 - smoothstep(threshold, threshold + max(smoothness, 0.05) * 2.5, dist);
      rgb = mix(rgb, vec3(fxLuma(rgb)), sp * spill);
    }
    return fxPremul(rgb, c.a * mask);
  });
}

export function curves(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const shadows = opts?.shadows ?? 0;
  const midtones = opts?.midtones ?? 0;
  const highlights = opts?.highlights ?? 0;
  return shader.color((_p, col) => {
    const c = clamp(fxUnpremul(col), 0.0, 1.0);
    const inv = vec3(1.0).sub(c);
    const out = c
      .add(inv.mul(inv).mul(c).mul(4.0 * shadows))
      .add(c.mul(inv).mul(4.0 * midtones))
      .add(c.mul(c).mul(inv).mul(4.0 * highlights));
    return fxPremul(out, col.a);
  });
}

export function levels(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const inBlack = opts?.inputBlack ?? 0;
  const inWhite = opts?.inputWhite ?? 1;
  const gamma = opts?.gamma ?? 1;
  const outBlack = opts?.outputBlack ?? 0;
  const outWhite = opts?.outputWhite ?? 1;
  return shader.color((_p, c) => {
    let rgb = clamp(fxUnpremul(c).sub(inBlack).div(max(inWhite - inBlack, 0.001)), 0.0, 1.0);
    rgb = mix(vec3(outBlack), vec3(outWhite), pow(rgb, vec3(1.0 / max(gamma, 0.05))));
    return fxPremul(rgb, c.a);
  });
}

export function shadowsHighlights(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const shadows = opts?.shadows ?? 0;
  const highlights = opts?.highlights ?? 0;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    const l = fxLuma(rgb);
    return fxPremul(rgb.mul(1.0 + (1.0 - smoothstep(0.0, 0.55, l)) * shadows + smoothstep(0.45, 1.0, l) * highlights), c.a);
  });
}

export function whiteBalance(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const temp = opts?.temperature ?? 0;
  const tintVal = opts?.tint ?? 0;
  return shader.color((_p, c) => {
    let rgb = fxUnpremul(c);
    rgb.r += temp * 0.18 + tintVal * 0.08;
    rgb.g -= tintVal * 0.14;
    rgb.b -= temp * 0.18 - tintVal * 0.08;
    return fxPremul(rgb, c.a);
  });
}

export function vibrance(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 0.5;
  return shader.color((_p, c) => {
    const rgb = fxUnpremul(c);
    const mx = max(rgb.r, max(rgb.g, rgb.b));
    return fxPremul(mix(rgb, vec3(mx), (mx - (rgb.r + rgb.g + rgb.b) / 3.0) * (-amount * 3.0)), c.a);
  });
}

const LUT_PRESETS: Record<string, { sh: [number, number, number]; hi: [number, number, number]; c: number; s: number }> = {
  tealOrange: { sh: [0.82, 1.02, 1.14], hi: [1.14, 1.01, 0.86], c: 1.14, s: 1.15 },
  warmFilm: { sh: [0.96, 0.92, 0.84], hi: [1.12, 1.04, 0.90], c: 1.08, s: 1.05 },
  coolNoir: { sh: [0.80, 0.90, 1.10], hi: [0.95, 1.00, 1.08], c: 1.25, s: 0.65 },
  fadedVintage: { sh: [1.06, 0.98, 0.92], hi: [1.02, 0.97, 0.88], c: 0.88, s: 0.78 },
  cyberpunk: { sh: [0.85, 0.75, 1.25], hi: [1.22, 0.82, 1.12], c: 1.22, s: 1.35 },
};

export function lut(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const p = LUT_PRESETS[opts?.preset ?? "tealOrange"] ?? LUT_PRESETS.tealOrange;
  const shadowTint = opts?.shadowTint ? parseColorRGB(opts.shadowTint, p.sh) : parseColorRGB(null, p.sh);
  const highlightTint = opts?.highlightTint ? parseColorRGB(opts.highlightTint, p.hi) : parseColorRGB(null, p.hi);
  const cont = p.c;
  const sat = p.s;
  const intensity = opts?.intensity ?? 1;
  return shader.color((_p, c) => {
    const src = fxUnpremul(c);
    let rgb = src.sub(0.5).mul(cont).add(0.5);
    const l = clamp(fxLuma(rgb), 0.0, 1.0);
    rgb = mix(vec3(l), rgb, sat);
    rgb = mix(rgb.mul(shadowTint), rgb.mul(highlightTint), smoothstep(0.15, 0.85, l));
    return fxPremul(mix(src, rgb, clamp(intensity, 0.0, 1.0)), c.a);
  });
}

export function thermalVision(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 1;
  const cont = opts?.contrast ?? 1.2;
  return shader.color((_p, c) => {
    const src = fxUnpremul(c);
    const v = clamp((fxLuma(src) - 0.5) * cont + 0.5, 0.0, 1.0);
    let heat = mix(vec3(0.05, 0.02, 0.35), vec3(0.55, 0.0, 0.65), smoothstep(0.0, 0.28, v));
    heat = mix(heat, vec3(0.95, 0.15, 0.12), smoothstep(0.28, 0.56, v));
    heat = mix(heat, vec3(1.0, 0.82, 0.08), smoothstep(0.56, 0.82, v));
    heat = mix(heat, vec3(1.0, 1.0, 0.96), smoothstep(0.82, 1.0, v));
    return fxPremul(mix(src, heat, clamp(amount, 0.0, 1.0)), c.a);
  });
}

function makeLinearGrad(name: string, from: any, to: any, dir: any, amt: number, mulMode: number): EffectDescriptor {
  return shader.color((pos, c, ctx) => {
    const uv = pos.div(max(ctx.size, 1.0)).sub(0.5);
    const grad = mix(from, to, clamp(dot(uv, dir) + 0.5, 0.0, 1.0));
    const src = fxUnpremul(c);
    return fxPremul(mix(src, mix(grad, src.mul(grad), mulMode), clamp(amt, 0.0, 1.0)), c.a);
  }, { name });
}

export function linearGradient(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  return makeLinearGrad(
    "linearGradient",
    parseColorRGB(opts?.from, [0.15, 0.35, 0.95]),
    parseColorRGB(opts?.to, [0.95, 0.25, 0.55]),
    degDir(opts?.angle ?? 90),
    opts?.opacity ?? 1,
    0,
  );
}

export function linearGradientTint(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  return makeLinearGrad(
    "linearGradientTint",
    parseColorRGB(opts?.from, [0.2, 0.8, 1]),
    parseColorRGB(opts?.to, [1, 0.35, 0.7]),
    degDir(opts?.angle ?? 45),
    opts?.amount ?? 0.75,
    1,
  );
}

export function repeatingLinearGradient(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const from = parseColorRGB(opts?.from, [0.1, 0.15, 0.3]);
  const to = parseColorRGB(opts?.to, [0.22, 0.82, 0.95]);
  const dir = degDir(opts?.angle ?? 45);
  const repeat = opts?.repeat ?? 6;
  const opacity = opts?.opacity ?? 1;
  return shader.color((pos, c, ctx) => {
    const p = fract(dot(pos.div(max(ctx.size, 1.0)), dir) * max(repeat, 1.0));
    const grad = mix(from, to, 1.0 - abs(p * 2.0 - 1.0));
    return fxPremul(mix(fxUnpremul(c), grad, clamp(opacity, 0.0, 1.0)), c.a);
  });
}
