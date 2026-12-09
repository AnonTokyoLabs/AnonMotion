// Generate GPU Effects (@anonmotion/effects/generate) — 11 GPU Effects.
import {
  shader, vec2, vec3, vec4, float, sin, cos, abs, exp, floor, fract, mod,
  mix, max, min, clamp, length, step, smoothstep,
} from "../shader";
import { comptimeInt, parseColorRGB, fxHash12, fxFbm, fxUnpremul, fxPremul, type EffectDescriptor } from "./common";

export function fractalNoise(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const scale = opts?.scale ?? 5;
  const evolution = opts?.evolution ?? 0;
  const colorA = parseColorRGB(opts?.colorA, [0.05, 0.07, 0.14]);
  const colorB = parseColorRGB(opts?.colorB, [0.85, 0.92, 1]);
  const opacity = opts?.opacity ?? 1;
  return shader.color((pos, c, ctx) => {
    const n = fxFbm(pos.div(max(ctx.size, 1.0)).mul(scale).add(vec2(evolution * 0.5, evolution * 0.31)));
    return fxPremul(mix(fxUnpremul(c), mix(colorA, colorB, clamp(n, 0.0, 1.0)), clamp(opacity, 0.0, 1.0)), max(c.a, opacity));
  });
}

export function whiteNoise(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const seed = opts?.seed ?? 1;
  const opacity = opts?.opacity ?? 0.5;
  return shader.color((pos, c) => {
    const n = fxHash12(floor(pos).add(vec2(seed * 31.7, seed * 71.3)));
    return fxPremul(mix(fxUnpremul(c), vec3(n), clamp(opacity, 0.0, 1.0)), max(c.a, opacity));
  });
}

export function lightning(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const time = opts?.time ?? 0;
  const color = parseColorRGB(opts?.color, [0.45, 0.78, 1]);
  const thickness = opts?.thickness ?? 0.012;
  const intensity = opts?.intensity ?? 1.4;
  return shader.color((pos, c, ctx) => {
    const uv = pos.div(max(ctx.size, 1.0));
    const d = abs(uv.x - (0.5 + (fxFbm(vec2(uv.y * 6.0, time * 4.5)) - 0.5) * 0.35));
    const bolt = exp(-d / max(thickness, 0.002)) * intensity;
    const glow = color.mul(bolt).add(smoothstep(thickness * 1.4, 0.0, d) * 0.9);
    return fxPremul(fxUnpremul(c).add(glow), max(c.a, clamp(bolt, 0.0, 1.0)));
  });
}

export function rainFall(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const time = opts?.time ?? 0;
  const density = opts?.density ?? 1;
  const opacity = opts?.opacity ?? 0.7;
  const slant = opts?.slant ?? 0.15;
  const layers = comptimeInt(opts?.layers, 3, 1, 6);
  return shader.color((pos, c, ctx) => {
    const uv = pos.div(max(ctx.size, 1.0));
    let rain = 0.0;
    for (let i = 0; i < layers; i++) {
      const fi = float(i) + 1.0;
      const q = vec2(uv.x + uv.y * slant, uv.y - time * (0.9 + fi * 0.45)).mul(vec2(density * fi * 22.0, density * fi * 4.5));
      const f = fract(q);
      const h = fxHash12(floor(q).add(vec2(fi * 17.0, 3.1)));
      rain += smoothstep(0.14, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.8, f.y) * step(0.68, h) * (0.45 / fi);
    }
    return fxPremul(fxUnpremul(c).add(vec3(0.75, 0.88, 1.0).mul(rain * opacity)), max(c.a, clamp(rain * opacity, 0.0, 1.0)));
  });
}

export function snowFall(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const time = opts?.time ?? 0;
  const density = opts?.density ?? 1;
  const opacity = opts?.opacity ?? 0.85;
  const layers = comptimeInt(opts?.layers, 3, 1, 6);
  return shader.color((pos, c, ctx) => {
    const sz = max(ctx.size, 1.0);
    const uv = pos.div(sz).mul(vec2(sz.x / sz.y, 1.0));
    let snow = 0.0;
    for (let i = 0; i < layers; i++) {
      const fi = float(i) + 1.0;
      const q = vec2(uv.x + sin(uv.y * 3.0 + time * 1.2 + fi) * 0.04, uv.y - time * (0.14 + fi * 0.07)).mul(density * (7.0 + fi * 6.0));
      const h = fxHash12(floor(q).add(vec2(fi * 29.0, 7.3)));
      const off = vec2(h - 0.5, fract(h * 13.7) - 0.5).mul(0.55);
      snow += smoothstep(0.18 / fi + 0.05, 0.0, length(fract(q).sub(0.5).sub(off))) * step(0.55, h) * (0.85 / fi);
    }
    return fxPremul(fxUnpremul(c).add(snow * opacity), max(c.a, clamp(snow * opacity, 0.0, 1.0)));
  });
}

export function gridlines(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const spacing = opts?.spacing ?? 48;
  const lineWidth = opts?.lineWidth ?? 1.5;
  const color = parseColorRGB(opts?.color, [0.22, 0.82, 0.96]);
  const opacity = opts?.opacity ?? 0.45;
  return shader.color((pos, c) => {
    const sp = max(spacing, 4.0);
    const d = min(min(mod(pos.x, sp), sp - mod(pos.x, sp)), min(mod(pos.y, sp), sp - mod(pos.y, sp)));
    const line = 1.0 - smoothstep(lineWidth * 0.5 - 0.5, lineWidth * 0.5 + 0.5, d);
    return fxPremul(mix(fxUnpremul(c), color, line * clamp(opacity, 0.0, 1.0)), max(c.a, line * opacity));
  });
}

export function checkerboard(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const size = opts?.size ?? 32;
  const colorA = parseColorRGB(opts?.colorA, [0.14, 0.16, 0.22]);
  const colorB = parseColorRGB(opts?.colorB, [0.22, 0.26, 0.34]);
  const opacity = opts?.opacity ?? 1;
  return shader.color((pos, c) => {
    const cell = floor(pos.div(max(size, 2.0)));
    const pat = mix(colorA, colorB, mod(cell.x + cell.y, 2.0));
    return fxPremul(mix(fxUnpremul(c), pat, clamp(opacity, 0.0, 1.0)), max(c.a, opacity));
  });
}

export function contourLines(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const scale = opts?.scale ?? 3.5;
  const levelsVal = opts?.levels ?? 10;
  const thickness = opts?.thickness ?? 0.06;
  const evolution = opts?.evolution ?? 0;
  const color = parseColorRGB(opts?.color, [0.22, 0.85, 0.95]);
  const opacity = opts?.opacity ?? 0.8;
  return shader.color((pos, c, ctx) => {
    const f = fract(fxFbm(pos.div(max(ctx.size, 1.0)).mul(scale).add(vec2(evolution * 0.2, evolution * 0.13))) * max(levelsVal, 2.0));
    const line = 1.0 - smoothstep(0.0, max(thickness, 0.02), min(f, 1.0 - f));
    return fxPremul(mix(fxUnpremul(c), color, line * clamp(opacity, 0.0, 1.0)), max(c.a, line * opacity));
  });
}

export function liquidContours(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const scale = opts?.scale ?? 2.8;
  const time = opts?.time ?? 0;
  const colorA = parseColorRGB(opts?.colorA, [0.06, 0.09, 0.22]);
  const colorB = parseColorRGB(opts?.colorB, [0.95, 0.35, 0.65]);
  const opacity = opts?.opacity ?? 0.9;
  return shader.color((pos, c, ctx) => {
    const uv = pos.div(max(ctx.size, 1.0)).mul(scale);
    const w = vec2(fxFbm(uv.add(vec2(time * 0.25, 1.3))), fxFbm(uv.add(vec2(5.2, -time * 0.2))));
    const bands = 0.5 + 0.5 * sin(fxFbm(uv.add(w.mul(2.2))) * 22.0 + time);
    return fxPremul(mix(fxUnpremul(c), mix(colorA, colorB, smoothstep(0.25, 0.75, bands)), clamp(opacity, 0.0, 1.0)), max(c.a, opacity));
  });
}

export function tvSignal(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const time = opts?.time ?? 0;
  const strength = opts?.strength ?? 0.6;
  return shader.layer((pos, layer) => {
    const roll = fract(pos.y / max(layer.size.y, 1.0) - time * 0.35);
    const band = smoothstep(0.08, 0.0, abs(roll - 0.5));
    const jit = (fxHash12(vec2(floor(pos.y * 0.5), floor(time * 30.0))) - 0.5) * (8.0 + band * 28.0) * strength;
    const sp = pos.add(vec2(jit, 0.0));
    const gS = layer.sample(sp);
    const rgb = vec3(layer.sample(sp.add(vec2(3.0 * strength, 0.0))).r, gS.g, layer.sample(sp.sub(vec2(3.0 * strength, 0.0))).b);
    const snow = (fxHash12(pos.add(vec2(time * 97.0, time * 53.0))) - 0.5) * (0.14 + band * 0.35) * strength;
    return vec4(clamp(rgb.mul(0.88 + 0.12 * sin(pos.y * 2.1)).add(snow), 0.0, 1.0), gS.a);
  }).padding(16, 2);
}

export function lightLeak(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const time = opts?.time ?? (opts?.progress ?? 0) * 6;
  const seed = opts?.seed ?? 1;
  const hueShift = opts?.hueShift ?? 0;
  const intensity = opts?.intensity ?? 0.85;
  const desc = shader.color((pos, c, ctx) => {
    const uv = pos.div(max(ctx.size, 1.0));
    const t0 = time * 0.65 + seed * 3.17;
    const p1 = vec2(0.18 + 0.28 * sin(t0 * 0.9), 0.35 + 0.25 * cos(t0 * 0.7));
    const p2 = vec2(0.84 + 0.22 * cos(t0 * 0.8 + 1.4), 0.62 + 0.28 * sin(t0 * 1.1));
    const warp = fxFbm(uv.mul(2.4).add(vec2(t0 * 0.35, -t0 * 0.22))) * 0.32;
    const lobe1 = smoothstep(0.75, 0.0, length(uv.sub(p1).mul(vec2(1.0, 0.72))) - warp * 0.45);
    const lobe2 = smoothstep(0.68, 0.0, length(uv.sub(p2).mul(vec2(0.85, 1.15))) - warp * 0.40);
    const flare = clamp(lobe1 * 0.95 + lobe2 * 0.85, 0.0, 1.4);
    const ph = hueShift * 0.01745329 + warp * 1.1;
    const warmA = vec3(0.55 + 0.45 * cos(ph + 0.1), 0.42 + 0.38 * cos(ph + 1.05), 0.18 + 0.22 * cos(ph + 2.4));
    const warmB = vec3(0.65 + 0.35 * cos(ph - 0.3), 0.24 + 0.28 * cos(ph + 1.6), 0.34 + 0.32 * cos(ph + 2.9));
    const leakCol = warmA.mul(lobe1).add(warmB.mul(lobe2)).mul(max(intensity, 0.0));
    const invSrc = vec3(1.0).sub(fxUnpremul(c));
    const invLeak = vec3(1.0).sub(clamp(leakCol, 0.0, 1.0));
    const outRgb = clamp(vec3(1.0).sub(invSrc.mul(invLeak)).add(leakCol.mul(flare * 0.18)), 0.0, 1.0);
    return fxPremul(outRgb, max(c.a, clamp(flare * intensity * 0.5, 0.0, 1.0)));
  });
  if (desc && desc.__amEffect) {
    (desc as any).__amLightLeak = { time, seed, hueShift, intensity };
  }
  return desc;
}
