// Reveal GPU Effects (@anonmotion/effects/reveal) — 6 GPU Effects.
import { shader, vec2, vec3, vec4, atan2, fract, dot, mix, max, clamp, length, smoothstep } from "../shader";
import { degDir, parseColorRGB, fxFbm, type EffectDescriptor } from "./common";

export function evolve(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const scale = opts?.scale ?? 6;
  const softness = opts?.softness ?? 0.08;
  return shader.layer((pos, layer) => {
    const n = fxFbm(pos.div(max(layer.size, 1.0)).mul(scale));
    const edge = mix(-softness, 1.0 + softness, clamp(progress, 0.0, 1.0));
    return layer.sample(pos).mul(1.0 - smoothstep(edge - softness, edge + softness, n));
  });
}

export function tear(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const roughness = opts?.roughness ?? 0.08;
  const edgeColor = parseColorRGB(opts?.edgeColor, [0.96, 0.93, 0.86]);
  const dir = degDir(opts?.angle ?? 0);
  return shader.layer((pos, layer) => {
    const uv = pos.div(max(layer.size, 1.0)).sub(0.5);
    const axis = dot(uv, dir) + 0.5;
    const perp = dot(uv, vec2(-dir.y, dir.x));
    const d = axis + (fxFbm(vec2(perp * 18.0, 2.3)) - 0.5) * roughness - progress;
    const mask = 1.0 - smoothstep(-0.008, 0.008, d);
    const fiber = smoothstep(-0.025, 0.0, d) * (1.0 - smoothstep(0.0, 0.012, d));
    const src = layer.sample(pos);
    return vec4(mix(src.rgb, edgeColor.mul(src.a), fiber * 0.85), src.a).mul(mask);
  });
}

export function filmBurn(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const scale = opts?.scale ?? 4.5;
  const glowVal = opts?.glow ?? 1.8;
  return shader.layer((pos, layer) => {
    const n = fxFbm(pos.div(max(layer.size, 1.0)).mul(scale).add(vec2(1.4, 3.7)));
    const d = n - (1.0 - clamp(progress, 0.0, 1.0) * 1.25);
    const mask = 1.0 - smoothstep(0.0, 0.08, d);
    const ember = smoothstep(-0.14, 0.0, d) * (1.0 - smoothstep(0.0, 0.07, d));
    const src = layer.sample(pos);
    const fire = mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.88, 0.45), ember).mul(ember * glowVal);
    return vec4(clamp(src.rgb.mul(mask).add(fire.mul(src.a)), 0.0, 1.0), max(src.a * mask, clamp(ember * src.a, 0.0, 1.0)));
  });
}

export function radialWipe(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.5);
  const feather = opts?.feather ?? 0.015;
  const startAngle = ((opts?.startAngle ?? -90) * Math.PI) / 180;
  return shader.layer((pos, layer) => {
    const uv = pos.div(max(layer.size, 1.0)).sub(center);
    const a = fract((atan2(uv.y, uv.x) - startAngle) / 6.2831853 + 1.0);
    return layer.sample(pos).mul(1.0 - smoothstep(progress - feather, progress + feather, a));
  });
}

export function irisWipe(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.5);
  const feather = opts?.feather ?? 0.02;
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const asp = sz.x / sz.y;
    const d = length(pos.div(sz).sub(center).mul(vec2(asp, 1.0)));
    const r = progress * length(vec2(asp, 1.0)) * 0.72;
    return layer.sample(pos).mul(1.0 - smoothstep(r - feather, r + feather, d));
  });
}

export function venetianBlinds(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.5;
  const count = opts?.count ?? 10;
  const dir = degDir(opts?.angle ?? 90);
  const feather = opts?.feather ?? 0.02;
  return shader.layer((pos, layer) => {
    const cell = fract(dot(pos.div(max(layer.size, 1.0)), dir) * max(count, 1.0));
    return layer.sample(pos).mul(1.0 - smoothstep(progress - feather, progress + feather, cell));
  });
}
