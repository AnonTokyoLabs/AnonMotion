// Blur & Shadow GPU Effects (@anonmotion/effects/blur) — 11 GPU Effects.
import {
  shader, vec2, vec3, vec4, float, sin, cos, abs, exp,
  dot, max, min, clamp, length, smoothstep,
  type Vec2, type Vec3, type Vec4, type Float,
} from "../shader";
import { comptimeInt, degDir, parseColorRGB, parseColorRGBA, fxLuma, type EffectDescriptor } from "./common";

// Reusable sampler-polymorphic ring blur ("use gpu" helper works on layer, backdrop, or images).
export function ringBlur(src: any, pos: Vec2, r: Float): Vec4 {
  "use gpu";
  if (r <= 0.15) return src.sample(pos);
  let acc = src.sample(pos).mul(0.2);
  let wSum = 0.2;
  for (let ring = 1; ring <= 2; ring++) {
    const rad = r * (float(ring) * 0.5);
    for (let k = 0; k < 8; k++) {
      const ang = float(k) * 0.78539816;
      acc = acc.add(src.sample(pos.add(vec2(cos(ang), sin(ang)).mul(rad))).mul(0.05));
      wSum += 0.05;
    }
  }
  return acc.div(max(wSum, 0.001));
}

function fxBrightTap(src: any, pos: Vec2, th: Float, hi: Float): Vec3 {
  "use gpu";
  const rgb = src.sample(pos).rgb;
  return rgb.mul(smoothstep(th, hi, fxLuma(rgb)));
}

const OUTLINE_DIRS_8 = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return vec2(Math.cos(a), Math.sin(a));
});

const OUTLINE_DIRS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return vec2(Math.cos(a), Math.sin(a));
});

export function blur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = Math.max(0, opts?.radius ?? 10);
  return shader.layer((pos, layer) => {
    if (radius <= 0.1) return layer.sample(pos);
    let acc = layer.sample(pos).mul(0.18);
    let wSum = 0.18;
    for (let ring = 1; ring <= 3; ring++) {
      const frac = float(ring) / 3.0;
      const rad = radius * frac;
      const w = exp(-frac * frac * 2.2) * 0.1;
      for (let k = 0; k < 8; k++) {
        const ang = float(k) * 0.78539816 + float(ring) * 0.39269908;
        acc = acc.add(layer.sample(pos.add(vec2(cos(ang), sin(ang)).mul(rad))).mul(w));
        wSum += w;
      }
    }
    return acc.div(max(wSum, 0.001));
  }).padding(radius);
}

export function lensBlur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = Math.max(0, opts?.radius ?? 14);
  const brightness = opts?.highlightBoost ?? 1.5;
  const samples = comptimeInt(opts?.samples, 24, 8, 64);
  return shader.layer((pos, layer) => {
    if (radius <= 0.1) return layer.sample(pos);
    let acc = vec4(0.0);
    let wSum = 0.0;
    for (let i = 0; i < samples; i++) {
      const fi = float(i) + 0.5;
      const rad = Math.sqrt(fi / float(samples)) * radius;
      const ang = fi * 2.39996323;
      const s = layer.sample(pos.add(vec2(cos(ang), sin(ang)).mul(rad)));
      const w = 1.0 + smoothstep(0.65, 1.0, fxLuma(s.rgb)) * brightness;
      acc = acc.add(s.mul(w));
      wSum += w;
    }
    return acc.div(max(wSum, 0.001));
  }).padding(radius);
}

export function linearProgressiveBlur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = Math.max(0, opts?.radius ?? 16);
  const dir = degDir(opts?.angle ?? 90);
  const start = opts?.start ?? 0.35;
  const end = opts?.end ?? 0.95;
  return shader.layer((pos, layer) => {
    const p = clamp(dot(pos.div(max(layer.size, 1.0)).sub(0.5), dir) + 0.5, 0.0, 1.0);
    return ringBlur(layer, pos, radius * smoothstep(start, end, p));
  }).padding(radius);
}

export function radialProgressiveBlur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = Math.max(0, opts?.radius ?? 16);
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.5);
  const inner = opts?.innerRadius ?? 0.2;
  const outer = opts?.outerRadius ?? 0.65;
  return shader.layer((pos, layer) => {
    const d = length(pos.div(max(layer.size, 1.0)).sub(center));
    return ringBlur(layer, pos, radius * smoothstep(inner, outer, d));
  }).padding(radius);
}

export function regionBlur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const rect = vec4(opts?.x ?? 0.25, opts?.y ?? 0.25, opts?.width ?? 0.5, opts?.height ?? 0.5);
  const radius = Math.max(0, opts?.radius ?? 18);
  const feather = opts?.feather ?? 0.02;
  return shader.layer((pos, layer) => {
    const uv = pos.div(max(layer.size, 1.0));
    const half = rect.zw.mul(0.5);
    const center = rect.xy.add(half);
    const d = max(abs(uv.x - center.x) - half.x, abs(uv.y - center.y) - half.y);
    const mask = 1.0 - smoothstep(-feather, feather, d);
    if (mask <= 0.001 || radius <= 0.1) return layer.sample(pos);
    return ringBlur(layer, pos, radius * mask);
  }).padding(radius);
}

export function zoomBlur(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.5);
  const strength = opts?.strength ?? 0.18;
  const samples = comptimeInt(opts?.samples, 12, 4, 64);
  return shader.layer((pos, layer) => {
    const dir = pos.sub(center.mul(max(layer.size, 1.0)));
    let acc = vec4(0.0);
    let wSum = 0.0;
    for (let i = 0; i < samples; i++) {
      const tVal = float(i) / (float(samples) - 1.0);
      const w = 1.0 - tVal * 0.6;
      acc = acc.add(layer.sample(pos.sub(dir.mul(tVal * strength))).mul(w));
      wSum += w;
    }
    return acc.div(max(wSum, 0.001));
  }).padding(24);
}

export function dropShadow(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const ox = opts?.offsetX ?? 8;
  const oy = opts?.offsetY ?? 12;
  const offset = vec2(ox, oy);
  const blurRadius = Math.max(0, opts?.blur ?? 14);
  const color = parseColorRGBA(opts?.color, [0, 0, 0, 0.55]);
  return shader.layer((pos, layer) => {
    const src = layer.sample(pos);
    const alpha = ringBlur(layer, pos.sub(offset), blurRadius).a * color.a;
    return src.add(vec4(color.rgb.mul(alpha), alpha).mul(1.0 - src.a));
  }).padding(Math.abs(ox) + blurRadius + 4, Math.abs(oy) + blurRadius + 4);
}

export function longShadows(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const dir = degDir(opts?.angle ?? 45);
  const len = Math.max(1, opts?.length ?? 48);
  const color = parseColorRGBA(opts?.color, [0, 0, 0, 0.45]);
  const steps = comptimeInt(opts?.steps, 24, 4, 64);
  return shader.layer((pos, layer) => {
    const src = layer.sample(pos);
    if (src.a > 0.99) return src;
    let best = 0.0;
    for (let i = 1; i <= steps; i++) {
      const frac = float(i) / float(steps);
      best = max(best, layer.sample(pos.sub(dir.mul(frac * len))).a * (1.0 - frac * 0.65));
    }
    const sa = best * color.a;
    return src.add(vec4(color.rgb.mul(sa), sa).mul(1.0 - src.a));
  }).padding(len);
}

export function glow(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = Math.max(1, opts?.radius ?? 16);
  const intensity = opts?.intensity ?? 1.2;
  const threshold = opts?.threshold ?? 0.35;
  const color = parseColorRGB(opts?.color, [1, 1, 1]);
  const useTint = opts?.color ? 1 : 0;
  const desc = shader.layer((pos, layer) => {
    const base = layer.sample(pos);
    if (intensity <= 0.001) return base;
    const hi = min(threshold + 0.35, 1.0);
    const r1 = radius * 0.42;
    const inner = fxBrightTap(layer, pos.add(vec2(r1, 0.0)), threshold, hi)
      .add(fxBrightTap(layer, pos.add(vec2(-r1, 0.0)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(0.0, r1)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(0.0, -r1)), threshold, hi));

    const r2 = radius * 0.88;
    const c22 = r2 * 0.92387953;
    const s22 = r2 * 0.38268343;
    const outer = fxBrightTap(layer, pos.add(vec2(c22, s22)), threshold, hi)
      .add(fxBrightTap(layer, pos.add(vec2(-c22, -s22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(s22, c22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(-s22, -c22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(-s22, c22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(s22, -c22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(-c22, s22)), threshold, hi))
      .add(fxBrightTap(layer, pos.add(vec2(c22, -s22)), threshold, hi));

    let g = inner.mul(0.14).add(outer.mul(0.055)).mul(intensity);
    if (useTint > 0.5) g = color.mul(fxLuma(g) * 1.4);
    return vec4(clamp(base.rgb.add(g), 0.0, 1.0), max(base.a, clamp(fxLuma(g), 0.0, 1.0)));
  }).padding(radius);
  if (desc && desc.__amEffect) {
    (desc as any).__amGlow = { radius, intensity, threshold, color: color.v, useTint };
  }
  return desc;
}

export function outline(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const w = Math.max(1, opts?.width ?? 4);
  const color = parseColorRGBA(opts?.color, [1, 1, 1, 1]);
  const dirs = w <= 5 ? OUTLINE_DIRS_8 : OUTLINE_DIRS;
  return shader.layer((pos, layer) => {
    const src = layer.sample(pos);
    if (src.a >= 0.996) return src;
    let maxA = src.a;
    for (let i = 0; i < dirs.length; i++) {
      maxA = max(maxA, layer.sample(pos.add(dirs[i].mul(w))).a);
    }
    const ring = clamp(maxA - src.a, 0.0, 1.0) * color.a;
    return src.add(vec4(color.rgb.mul(ring), ring).mul(1.0 - src.a));
  }).padding(w + 2);
}

export function lightTrail(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const dir = degDir(opts?.angle ?? 0);
  const len = Math.max(1, opts?.length ?? 36);
  const threshold = opts?.threshold ?? 0.55;
  const intensity = opts?.intensity ?? 1.4;
  const steps = comptimeInt(opts?.steps, 14, 4, 48);
  return shader.layer((pos, layer) => {
    const base = layer.sample(pos);
    let trail = vec3(0.0);
    let wSum = 0.0;
    for (let i = 1; i <= steps; i++) {
      const frac = float(i) / float(steps);
      const s = layer.sample(pos.sub(dir.mul(frac * len))).rgb;
      trail = trail.add(s.mul((1.0 - frac) * smoothstep(threshold, 1.0, fxLuma(s))));
      wSum += 1.0 - frac;
    }
    const addCol = trail.div(max(wSum, 0.001)).mul(intensity);
    return vec4(clamp(base.rgb.add(addCol), 0.0, 1.0), max(base.a, clamp(fxLuma(addCol), 0.0, 1.0)));
  }).padding(len);
}
