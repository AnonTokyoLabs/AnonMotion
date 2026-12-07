// Stylize GPU Effects (@anonmotion/effects/stylize) — 12 GPU Effects.
import {
  shader, vec2, vec3, sin, abs, pow, floor, fract, dot, mix, max, clamp, length, smoothstep,
} from "../shader";
import { degDir, parseColorRGB, fxLuma, fxHash12, fxHash22, fxFbm, fxUnpremul, fxPremul, type EffectDescriptor } from "./common";

export function pixelate(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const blockSize = Math.max(1, opts?.blockSize ?? opts?.size ?? 16);
  return shader.layer((pos, layer) => {
    const bs = max(blockSize, 1.0);
    return layer.sample(floor(pos.div(bs)).mul(bs).add(bs * 0.5));
  });
}

export function halftone(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const dotSize = opts?.dotSize ?? 12;
  const shape = opts?.shape === "line" ? 2 : opts?.shape === "square" ? 1 : 0;
  const ink = parseColorRGB(opts?.inkColor, [0.06, 0.06, 0.08]);
  const paper = parseColorRGB(opts?.paperColor, [0.96, 0.94, 0.9]);
  const useColor = opts?.preserveColor ? 1 : 0;
  return shader.layer((pos, layer) => {
    const ds = max(dotSize, 2.0);
    const s = layer.sample(floor(pos.div(ds)).mul(ds).add(ds * 0.5));
    const rgb = fxUnpremul(s);
    const local = fract(pos.div(ds)).sub(0.5).mul(2.0);
    const r = (1.0 - clamp(fxLuma(rgb), 0.0, 1.0)) * 0.95;
    let d = length(local);
    if (shape > 1.5) d = abs(local.y);
    else if (shape > 0.5) d = max(abs(local.x), abs(local.y));
    const dotMask = 1.0 - smoothstep(r - 0.08, r + 0.08, d);
    return fxPremul(mix(paper, useColor > 0.5 ? rgb : ink, dotMask), s.a);
  });
}

export function vignette(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 0.65;
  const radius = opts?.radius ?? 0.45;
  const softness = opts?.softness ?? 0.55;
  const color = parseColorRGB(opts?.color, [0, 0, 0]);
  return shader.color((pos, c, ctx) => {
    const d = length(pos.div(max(ctx.size, 1.0)).sub(0.5).mul(1.414));
    const v = smoothstep(radius, radius + max(softness, 0.05), d) * clamp(amount, 0.0, 1.0);
    return fxPremul(mix(fxUnpremul(c), color, v), c.a);
  });
}

export function scanlines(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const spacing = opts?.spacing ?? 4;
  const opacity = opts?.opacity ?? 0.35;
  const offset = opts?.offset ?? 0;
  return shader.color((pos, c) => {
    const wave = 0.5 + 0.5 * sin(((pos.y + offset) * 6.2831853) / max(spacing, 1.0));
    return fxPremul(fxUnpremul(c).mul(1.0 - (1.0 - wave) * clamp(opacity, 0.0, 1.0)), c.a);
  });
}

export function speckle(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const density = opts?.density ?? 0.3;
  const amount = opts?.amount ?? 0.75;
  const seed = opts?.seed ?? 1;
  return shader.color((pos, c) => {
    const h = fxHash12(floor(pos.mul(0.5)).add(vec2(seed * 37.0, seed * 91.0)));
    let rgb = fxUnpremul(c);
    if (h > 1.0 - density * 0.05) rgb = mix(rgb, vec3(0.98, 0.96, 0.92), amount);
    else if (h < density * 0.03) rgb = mix(rgb, vec3(0.05, 0.04, 0.04), amount);
    return fxPremul(rgb, c.a);
  });
}

export function noise(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? 0.14;
  const seed = opts?.seed ?? 1;
  const monochrome = opts?.monochrome === false ? 0 : 1;
  return shader.color((pos, c) => {
    const p = pos.add(vec2(seed * 19.7, seed * 53.3));
    let g = vec3(fxHash12(p) - 0.5);
    if (monochrome < 0.5) {
      g = vec3(fxHash12(p) - 0.5, fxHash12(p.add(vec2(17.1, 3.7))) - 0.5, fxHash12(p.add(vec2(41.9, 11.3))) - 0.5);
    }
    return fxPremul(fxUnpremul(c).add(g.mul(amount)), c.a);
  });
}

export function emboss(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const dir = degDir(opts?.angle ?? 135);
  const depth = opts?.depth ?? 2.5;
  const strength = opts?.strength ?? 2.5;
  const blend = opts?.blend ?? 0.5;
  return shader.layer((pos, layer) => {
    const base = layer.sample(pos);
    const a = fxLuma(fxUnpremul(layer.sample(pos.sub(dir.mul(depth)))));
    const b = fxLuma(fxUnpremul(layer.sample(pos.add(dir.mul(depth)))));
    const relief = clamp(0.5 + (b - a) * strength, 0.0, 1.0);
    return fxPremul(mix(vec3(relief), fxUnpremul(base).mul(0.5 + relief), clamp(blend, 0.0, 1.0)), base.a);
  }).padding(6);
}

export function bevelAlpha(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const thickness = Math.max(1, opts?.thickness ?? 4);
  const lightDir = degDir(opts?.angle ?? -45);
  const strength = opts?.strength ?? 0.65;
  return shader.layer((pos, layer) => {
    const base = layer.sample(pos);
    if (base.a <= 0.01) return base;
    const d = max(thickness, 1.0);
    const gx = layer.sample(pos.add(vec2(d, 0.0))).a - layer.sample(pos.sub(vec2(d, 0.0))).a;
    const gy = layer.sample(pos.add(vec2(0.0, d))).a - layer.sample(pos.sub(vec2(0.0, d))).a;
    return fxPremul(fxUnpremul(base).add(dot(vec2(gx, gy), lightDir) * strength), base.a);
  }).padding(thickness + 2);
}

export function roughenEdges(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const border = Math.max(0, opts?.border ?? 6);
  const scale = opts?.scale ?? 18;
  const evolution = opts?.evolution ?? 0;
  return shader.layer((pos, layer) => {
    const q = pos.div(max(scale, 2.0)).add(vec2(evolution * 0.5, evolution * 0.31));
    return layer.sample(pos.add(vec2(fxFbm(q), fxFbm(q.add(vec2(11.3, 27.9)))).sub(0.5).mul(2.0 * border)));
  }).padding(border + 2);
}

export function shatter(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.25;
  const scale = opts?.scale ?? 10;
  const spread = opts?.spread ?? 0.25;
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const uv = pos.div(sz);
    const dir = fxHash22(floor(uv.mul(scale))).mul(2.0).sub(1.0);
    const p = clamp(progress, 0.0, 1.0);
    return layer.sample(uv.sub(dir.mul(p * spread)).mul(sz)).mul(1.0 - smoothstep(0.65, 1.0, p));
  }).padding(32);
}

export function shine(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const width = opts?.width ?? 0.18;
  const intensity = opts?.intensity ?? 0.85;
  const color = parseColorRGB(opts?.color, [1, 0.98, 0.92]);
  const dir = degDir(opts?.angle ?? 35);
  return shader.color((pos, c, ctx) => {
    const proj = dot(pos.div(max(ctx.size, 1.0)).sub(0.5), dir) + 0.5;
    const b = smoothstep(1.0, 0.0, abs(proj - mix(-0.3, 1.3, progress)) / max(width, 0.02));
    return fxPremul(fxUnpremul(c).add(color.mul(b * b * intensity)), c.a);
  });
}

export function shrinkwrap(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const highlight = opts?.highlight ?? 0.9;
  const contrast = opts?.contrast ?? 3.5;
  return shader.layer((pos, layer) => {
    const base = layer.sample(pos);
    const gx = fxLuma(fxUnpremul(layer.sample(pos.add(vec2(2.0, 0.0))))) - fxLuma(fxUnpremul(layer.sample(pos.sub(vec2(2.0, 0.0)))));
    const gy = fxLuma(fxUnpremul(layer.sample(pos.add(vec2(0.0, 2.0))))) - fxLuma(fxUnpremul(layer.sample(pos.sub(vec2(0.0, 2.0)))));
    const spec = pow(clamp(length(vec2(gx, gy)) * contrast, 0.0, 1.0), 1.8) * highlight;
    return fxPremul(fxUnpremul(base).add(spec), base.a);
  }).padding(3);
}
