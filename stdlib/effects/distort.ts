// Distort GPU Effects (@anonmotion/effects/distort) — 15 GPU Effects.
import {
  shader, vec2, vec3, vec4, sin, cos, asin, atan2, abs, sqrt, pow, floor, fract,
  dot, mix, max, clamp, length, step, smoothstep,
} from "../shader";
import { degDir, fxHash12, fxVNoise, fxFbm, type EffectDescriptor } from "./common";

export function barrelDistortion(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const strength = opts?.strength ?? 0.35;
  const zoom = opts?.zoom ?? 1;
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    const uv = pos.div(sz).sub(0.5);
    return uv.mul((1.0 + strength * dot(uv, uv)) / max(zoom, 0.05)).add(0.5).mul(sz);
  });
}

export function chromaticAberration(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const intensity = opts?.intensity ?? 6;
  const dir = degDir(opts?.angle ?? 0);
  const radial = (opts?.radial ?? opts?.angle === undefined) ? 1 : 0;
  return shader.layer((pos, layer) => {
    const uv = pos.div(max(layer.size, 1.0)).sub(0.5);
    const off = radial > 0.5 ? uv.mul(intensity * 2.0) : dir.mul(intensity);
    const gS = layer.sample(pos);
    return vec4(layer.sample(pos.add(off)).r, gS.g, layer.sample(pos.sub(off)).b, gS.a);
  }).padding(Math.abs(intensity) + 2);
}

export function fisheye(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const strength = opts?.strength ?? 0.6;
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    const uv = pos.div(sz).mul(2.0).sub(1.0);
    const d = length(uv);
    if (d < 0.0001) return pos;
    const k = strength;
    const r = k > 0.0 ? Math.pow(d, 1.0 + k) : d / max(1.0 - k * d * d, 0.1);
    return uv.div(d).mul(r * 0.5).add(0.5).mul(sz);
  });
}

export function magnify(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.5);
  const radius = opts?.radius ?? 140;
  const zoom = opts?.zoom ?? 1.8;
  const feather = opts?.feather ?? 12;
  const square = opts?.shape === "square" ? 1 : 0;
  return shader.distort((pos, ctx) => {
    const ctr = center.mul(max(ctx.size, 1.0));
    const dVec = pos.sub(ctr);
    const dist = square > 0.5 ? max(abs(dVec.x), abs(dVec.y)) : length(dVec);
    const mask = 1.0 - smoothstep(radius - feather, radius + feather, dist);
    return mix(pos, ctr.add(dVec.div(max(zoom, 0.1))), mask);
  });
}

export function cornerPin(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const tl = vec2(opts?.topLeft ?? [0, 0]);
  const tr = vec2(opts?.topRight ?? [1, 0]);
  const bl = vec2(opts?.bottomLeft ?? [0, 1]);
  const br = vec2(opts?.bottomRight ?? [1, 1]);
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const p = pos.div(sz);
    let st = p;
    for (let i = 0; i < 6; i++) {
      const top = mix(tl, tr, st.x);
      const bot = mix(bl, br, st.x);
      const dS = mix(tr.sub(tl), br.sub(bl), st.y);
      const dT = bot.sub(top);
      const det = dS.x * dT.y - dS.y * dT.x;
      if (abs(det) < 1.0e-5) break;
      const err = p.sub(mix(top, bot, st.y));
      st = st.add(vec2((err.x * dT.y - err.y * dT.x) / det, (dS.x * err.y - dS.y * err.x) / det));
    }
    if (st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) return vec4(0.0);
    return layer.sample(st.mul(sz));
  });
}

export function pageTurn(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const progress = opts?.progress ?? 0.35;
  const radius = opts?.radius ?? 0.14;
  const backShade = opts?.backOpacity ?? 0.35;
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const uv = pos.div(sz);
    const foldX = 1.0 - clamp(progress, 0.0, 1.0) * 1.25;
    const r = max(radius, 0.02);
    const d = uv.x - foldX;
    if (d > r) return vec4(0.0);
    if (d > 0.0) {
      const ang = asin(clamp(d / r, 0.0, 1.0));
      const srcX = foldX + r * (3.14159265 - ang);
      if (srcX <= 1.0) {
        const back = layer.sample(vec2(srcX, uv.y).mul(sz));
        return vec4(mix(back.rgb, vec3(0.92, 0.90, 0.86).mul(back.a), backShade).mul(0.55 + 0.45 * cos(ang)), back.a);
      }
      const frontX = foldX + r * ang;
      if (frontX <= 1.0) {
        const front = layer.sample(vec2(frontX, uv.y).mul(sz));
        return vec4(front.rgb.mul(0.72 + 0.28 * cos(ang)), front.a);
      }
      return vec4(0.0);
    }
    const base = layer.sample(pos);
    return vec4(base.rgb.mul(1.0 - 0.35 * smoothstep(-r * 1.4, 0.0, d)), base.a);
  });
}

export function sphere(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = opts?.radius ?? 0.85;
  const rotY = (opts?.rotation ?? 0) / 360;
  const shading = opts?.shading ?? 0.6;
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const p = pos.div(sz).mul(2.0).sub(1.0).mul(vec2(sz.x / sz.y, 1.0)).div(max(radius, 0.05));
    const r2 = dot(p, p);
    if (r2 > 1.0) return vec4(0.0);
    const n = vec3(p.x, p.y, sqrt(max(0.0, 1.0 - r2)));
    const uv = vec2(fract((atan2(n.x, n.z) / 3.14159265 + rotY) * 0.5 + 0.5), clamp(asin(clamp(n.y, -1.0, 1.0)) / 3.14159265 + 0.5, 0.0, 1.0));
    const s = layer.sample(uv.mul(sz));
    return vec4(s.rgb.mul(mix(1.0, 0.28 + 0.72 * max(dot(n, vec3(-0.35, -0.45, 0.82)), 0.0), shading)), s.a);
  });
}

export function cylinder(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const radius = opts?.radius ?? 0.85;
  const rotY = (opts?.rotation ?? 0) / 360;
  const shading = opts?.shading ?? 0.55;
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const uv = pos.div(sz);
    const x = (uv.x * 2.0 - 1.0) / max(radius, 0.05);
    if (abs(x) > 1.0) return vec4(0.0);
    const s = layer.sample(vec2(fract(asin(clamp(x, -1.0, 1.0)) / 3.14159265 + 0.5 + rotY), uv.y).mul(sz));
    return vec4(s.rgb.mul(mix(1.0, 0.35 + 0.65 * sqrt(max(0.0, 1.0 - x * x)), shading)), s.a);
  });
}

export function wave(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amp = opts?.amplitude ?? 12;
  const freq = (Math.PI * 2) / Math.max(4, opts?.wavelength ?? 80);
  const phase = opts?.phase ?? 0;
  const vertical = opts?.direction === "vertical" ? 1 : 0;
  return shader.distort((pos) => {
    return vertical > 0.5
      ? pos.add(vec2(0.0, sin(pos.x * freq + phase) * amp))
      : pos.add(vec2(sin(pos.y * freq + phase) * amp, 0.0));
  }).padding(Math.abs(amp) + 2);
}

export function skew(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const skewX = Math.tan(((opts?.skewX ?? 0) * Math.PI) / 180);
  const skewY = Math.tan(((opts?.skewY ?? 0) * Math.PI) / 180);
  return shader.distort((pos, ctx) => {
    const half = max(ctx.size, 1.0).mul(0.5);
    const c = pos.sub(half);
    return vec2(c.x - c.y * skewX, c.y - c.x * skewY).add(half);
  });
}

export function turbulentDisplace(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = Math.max(0, opts?.amount ?? 18);
  const size = opts?.size ?? 60;
  const evolution = opts?.evolution ?? 0;
  return shader.distort((pos) => {
    const q = pos.div(max(size, 2.0)).add(vec2(evolution * 0.7, evolution * 0.43));
    return pos.add(vec2(fxFbm(q), fxFbm(q.add(vec2(19.3, 47.1)))).sub(0.5).mul(2.0 * amount));
  }).padding(Math.abs(amount) + 2);
}

export function noiseDisplacement(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = Math.max(0, opts?.amount ?? 16);
  const scale = opts?.scale ?? 12;
  const seed = opts?.seed ?? 0;
  return shader.distort((pos, ctx) => {
    const q = pos.div(max(ctx.size, 1.0)).mul(scale).add(vec2(seed, seed * 1.7));
    return pos.add(vec2(fxVNoise(q), fxVNoise(q.add(vec2(7.3, 13.9)))).sub(0.5).mul(2.0 * amount));
  }).padding(Math.abs(amount) + 2);
}

export function glitch(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const intensity = opts?.intensity ?? 0.5;
  const seed = opts?.seed ?? 1;
  const sliceCount = opts?.slices ?? 28;
  return shader.layer((pos, layer) => {
    const row = floor((pos.y / max(layer.size.y, 1.0)) * max(sliceCount, 4.0));
    const active = step(1.0 - clamp(intensity, 0.0, 1.0) * 0.55, fxHash12(vec2(row, seed)));
    const sp = pos.add(vec2(active * (fxHash12(vec2(row + 7.0, seed * 1.3)) - 0.5) * 80.0 * intensity, 0.0));
    const rgbShift = (3.0 + active * 9.0) * intensity;
    const gS = layer.sample(sp);
    return vec4(layer.sample(sp.add(vec2(rgbShift, 0.0))).r, gS.g, layer.sample(sp.sub(vec2(rgbShift, 0.0))).b, gS.a);
  }).padding(24, 4);
}

export function sway(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amp = opts?.amplitude ?? opts?.amp ?? 10;
  const freq = opts?.frequency ?? opts?.freq ?? 1.5;
  const speed = opts?.speed ?? 3.0;
  const phase = opts?.phase ?? ((opts?.time ?? 0) * speed);
  const bend = opts?.bend ?? 0;
  const falloff = Math.max(0.25, opts?.falloff ?? 1.8);
  const anchor = opts?.anchor ?? "bottom";
  const anchorCode =
    anchor === "top" ? 1 : anchor === "left" ? 2 : anchor === "right" ? 3 : anchor === "none" ? 4 : 0;
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    const uv = pos.div(sz);
    let dist = 1.0 - uv.y;
    let axisCoord = uv.y;
    let horizontal = 1.0;
    if (anchorCode > 3.5) {
      dist = 1.0;
    } else if (anchorCode > 2.5) {
      dist = 1.0 - uv.x;
      axisCoord = uv.x;
      horizontal = 0.0;
    } else if (anchorCode > 1.5) {
      dist = uv.x;
      axisCoord = uv.x;
      horizontal = 0.0;
    } else if (anchorCode > 0.5) {
      dist = uv.y;
    }
    const w = pow(max(dist, 0.0001), falloff) * step(0.0001, dist);
    const disp = (sin(axisCoord * freq * 6.2831853 + phase) * amp + bend) * w;
    return horizontal > 0.5 ? pos.add(vec2(disp, 0.0)) : pos.add(vec2(0.0, disp));
  }).padding(Math.abs(amp) + Math.abs(bend) + 4);
}

export function breathe(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const amount = opts?.amount ?? opts?.strength ?? 0.035;
  const lift = opts?.lift ?? 4;
  const center = vec2(opts?.centerX ?? 0.5, opts?.centerY ?? 0.52);
  const radius = Math.max(0.05, opts?.radius ?? 0.32);
  const speed = opts?.speed ?? 2.2;
  const pulse =
    opts?.progress !== undefined
      ? opts.progress
      : 0.5 + 0.5 * Math.sin((opts?.time ?? 0) * speed + (opts?.phase ?? 0));
  const aspect = Math.max(0.25, opts?.aspect ?? 1.0);
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    const uv = pos.div(sz);
    const d = uv.sub(center);
    const dist = length(vec2(d.x / aspect, d.y));
    const mask = 1.0 - smoothstep(0.0, radius, dist);
    const w = mask * pulse;
    return pos.sub(d.mul(sz).mul(w * amount)).add(vec2(0.0, w * lift));
  }).padding(Math.ceil(Math.abs(lift) + Math.abs(amount) * 180) + 4);
}
