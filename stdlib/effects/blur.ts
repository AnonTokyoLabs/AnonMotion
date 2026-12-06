// Blur & Shadow GPU Effects (@anonmotion/effects/blur) — 11 GPU Effects.
import {
  defineShaderFunction, t, vec2, vec3, vec4, float, sin, cos, abs, exp,
  dot, max, min, clamp, length, smoothstep, rectSize, layerSample,
  type Vec2, type Vec4, type Float,
} from "../shader";
import { defineEffect, degDir, parseColorRGB, parseColorRGBA, fxLuma } from "./common";

const fxRingBlur2 = defineShaderFunction((pos: Vec2, r: Float): Vec4 => {
  if (r <= 0.15) return layerSample(pos);
  let acc = layerSample(pos) * 0.2;
  let wSum = 0.2;
  for (let ring = 1; ring <= 2; ring++) {
    const rad = r * (float(ring) * 0.5);
    for (let k = 0; k < 8; k++) {
      const ang = float(k) * 0.78539816;
      acc += layerSample(pos + vec2(cos(ang), sin(ang)) * rad) * 0.05;
      wSum += 0.05;
    }
  }
  return acc / max(wSum, 0.001);
});

const sqOff = (_o: any, u: any): [number, number] => [u.Radius, u.Radius];
const lenOff = (_o: any, u: any): [number, number] => [u.Length, u.Length];

export const blur = defineEffect(
  "blur",
  {
    uniforms: { Radius: t.float },
    layerEffect(pos, u) {
      if (u.Radius <= 0.1) return layerSample(pos);
      let acc = layerSample(pos) * 0.18;
      let wSum = 0.18;
      for (let ring = 1; ring <= 3; ring++) {
        const frac = float(ring) / 3.0;
        const rad = u.Radius * frac;
        const w = exp(-frac * frac * 2.2) * 0.1;
        for (let k = 0; k < 8; k++) {
          const ang = float(k) * 0.78539816 + float(ring) * 0.39269908;
          acc += layerSample(pos + vec2(cos(ang), sin(ang)) * rad) * w;
          wSum += w;
        }
      }
      return acc / max(wSum, 0.001);
    },
  },
  (o) => ({ Radius: Math.max(0, o.radius ?? 10) }),
  sqOff,
);

export const lensBlur = defineEffect(
  "lensBlur",
  {
    uniforms: { Radius: t.float, Brightness: t.float },
    helpers: [fxLuma],
    layerEffect(pos, u) {
      if (u.Radius <= 0.1) return layerSample(pos);
      let acc = vec4(0.0);
      let wSum = 0.0;
      for (let i = 0; i < 24; i++) {
        const fi = float(i) + 0.5;
        const rad = Math.sqrt(fi / 24.0) * u.Radius;
        const ang = fi * 2.39996323;
        const s = layerSample(pos + vec2(cos(ang), sin(ang)) * rad);
        const w = 1.0 + smoothstep(0.65, 1.0, fxLuma(s.rgb)) * u.Brightness;
        acc += s * w;
        wSum += w;
      }
      return acc / max(wSum, 0.001);
    },
  },
  (o) => ({ Radius: Math.max(0, o.radius ?? 14), Brightness: o.highlightBoost ?? 1.5 }),
  sqOff,
);

export const linearProgressiveBlur = defineEffect(
  "linearProgressiveBlur",
  {
    uniforms: { Radius: t.float, Dir: t.vec2, Start: t.float, End: t.float },
    helpers: [fxRingBlur2],
    layerEffect(pos, u) {
      const p = clamp(dot(pos / max(rectSize(), vec2(1.0)) - vec2(0.5), u.Dir) + 0.5, 0.0, 1.0);
      return fxRingBlur2(pos, u.Radius * smoothstep(u.Start, u.End, p));
    },
  },
  (o) => ({ Radius: Math.max(0, o.radius ?? 16), Dir: degDir(o.angle ?? 90), Start: o.start ?? 0.35, End: o.end ?? 0.95 }),
  sqOff,
);

export const radialProgressiveBlur = defineEffect(
  "radialProgressiveBlur",
  {
    uniforms: { Radius: t.float, Center: t.vec2, Inner: t.float, Outer: t.float },
    helpers: [fxRingBlur2],
    layerEffect(pos, u) {
      const d = length(pos / max(rectSize(), vec2(1.0)) - u.Center);
      return fxRingBlur2(pos, u.Radius * smoothstep(u.Inner, u.Outer, d));
    },
  },
  (o) => ({ Radius: Math.max(0, o.radius ?? 16), Center: [o.centerX ?? 0.5, o.centerY ?? 0.5], Inner: o.innerRadius ?? 0.2, Outer: o.outerRadius ?? 0.65 }),
  sqOff,
);

export const regionBlur = defineEffect(
  "regionBlur",
  {
    uniforms: { Rect: t.vec4, Radius: t.float, Feather: t.float },
    helpers: [fxRingBlur2],
    layerEffect(pos, u) {
      const uv = pos / max(rectSize(), vec2(1.0));
      const half = u.Rect.zw * 0.5;
      const center = u.Rect.xy + half;
      const d = max(abs(uv.x - center.x) - half.x, abs(uv.y - center.y) - half.y);
      const mask = 1.0 - smoothstep(-u.Feather, u.Feather, d);
      if (mask <= 0.001 || u.Radius <= 0.1) return layerSample(pos);
      return fxRingBlur2(pos, u.Radius * mask);
    },
  },
  (o) => ({ Rect: [o.x ?? 0.25, o.y ?? 0.25, o.width ?? 0.5, o.height ?? 0.5], Radius: Math.max(0, o.radius ?? 18), Feather: o.feather ?? 0.02 }),
  sqOff,
);

export const zoomBlur = defineEffect(
  "zoomBlur",
  {
    uniforms: { Center: t.vec2, Strength: t.float },
    layerEffect(pos, u) {
      const dir = pos - u.Center * max(rectSize(), vec2(1.0));
      let acc = vec4(0.0);
      let wSum = 0.0;
      for (let i = 0; i < 12; i++) {
        const tVal = float(i) / 11.0;
        const w = 1.0 - tVal * 0.6;
        acc += layerSample(pos - dir * (tVal * u.Strength)) * w;
        wSum += w;
      }
      return acc / max(wSum, 0.001);
    },
  },
  (o) => ({ Center: [o.centerX ?? 0.5, o.centerY ?? 0.5], Strength: o.strength ?? 0.18 }),
  [24, 24],
);

export const dropShadow = defineEffect(
  "dropShadow",
  {
    uniforms: { Offset: t.vec2, Blur: t.float, Color: t.vec4 },
    helpers: [fxRingBlur2],
    layerEffect(pos, u) {
      const src = layerSample(pos);
      const alpha = fxRingBlur2(pos - u.Offset, u.Blur).a * u.Color.a;
      return src + vec4(u.Color.rgb * alpha, alpha) * (1.0 - src.a);
    },
  },
  (o) => ({ Offset: [o.offsetX ?? 8, o.offsetY ?? 12], Blur: Math.max(0, o.blur ?? 14), Color: parseColorRGBA(o.color, [0, 0, 0, 0.55]) }),
  (_o, u) => [Math.abs(u.Offset[0]) + u.Blur + 4, Math.abs(u.Offset[1]) + u.Blur + 4],
);

export const longShadows = defineEffect(
  "longShadows",
  {
    uniforms: { Dir: t.vec2, Length: t.float, Color: t.vec4 },
    layerEffect(pos, u) {
      const src = layerSample(pos);
      if (src.a > 0.99) return src;
      let best = 0.0;
      for (let i = 1; i <= 24; i++) {
        const frac = float(i) / 24.0;
        best = max(best, layerSample(pos - u.Dir * (frac * u.Length)).a * (1.0 - frac * 0.65));
      }
      const sa = best * u.Color.a;
      return src + vec4(u.Color.rgb * sa, sa) * (1.0 - src.a);
    },
  },
  (o) => ({ Dir: degDir(o.angle ?? 45), Length: Math.max(1, o.length ?? 48), Color: parseColorRGBA(o.color, [0, 0, 0, 0.45]) }),
  lenOff,
);

export const glow = defineEffect(
  "glow",
  {
    uniforms: { Radius: t.float, Intensity: t.float, Threshold: t.float, Color: t.vec3, UseTint: t.float },
    helpers: [fxLuma],
    layerEffect(pos, u) {
      const base = layerSample(pos);
      if (u.Intensity <= 0.001) return base;
      const hi = min(u.Threshold + 0.35, 1.0);
      const r1 = u.Radius * 0.42;
      let inner = vec3(0.0);
      const a0 = layerSample(pos + vec2(r1, 0.0)).rgb;
      inner += a0 * smoothstep(u.Threshold, hi, fxLuma(a0));
      const a1 = layerSample(pos + vec2(-r1, 0.0)).rgb;
      inner += a1 * smoothstep(u.Threshold, hi, fxLuma(a1));
      const a2 = layerSample(pos + vec2(0.0, r1)).rgb;
      inner += a2 * smoothstep(u.Threshold, hi, fxLuma(a2));
      const a3 = layerSample(pos + vec2(0.0, -r1)).rgb;
      inner += a3 * smoothstep(u.Threshold, hi, fxLuma(a3));

      const r2 = u.Radius * 0.88;
      const c22 = r2 * 0.92387953;
      const s22 = r2 * 0.38268343;
      let outer = vec3(0.0);
      const b0 = layerSample(pos + vec2(c22, s22)).rgb;
      outer += b0 * smoothstep(u.Threshold, hi, fxLuma(b0));
      const b1 = layerSample(pos + vec2(-c22, -s22)).rgb;
      outer += b1 * smoothstep(u.Threshold, hi, fxLuma(b1));
      const b2 = layerSample(pos + vec2(s22, c22)).rgb;
      outer += b2 * smoothstep(u.Threshold, hi, fxLuma(b2));
      const b3 = layerSample(pos + vec2(-s22, -c22)).rgb;
      outer += b3 * smoothstep(u.Threshold, hi, fxLuma(b3));
      const b4 = layerSample(pos + vec2(-s22, c22)).rgb;
      outer += b4 * smoothstep(u.Threshold, hi, fxLuma(b4));
      const b5 = layerSample(pos + vec2(s22, -c22)).rgb;
      outer += b5 * smoothstep(u.Threshold, hi, fxLuma(b5));
      const b6 = layerSample(pos + vec2(-c22, s22)).rgb;
      outer += b6 * smoothstep(u.Threshold, hi, fxLuma(b6));
      const b7 = layerSample(pos + vec2(c22, -s22)).rgb;
      outer += b7 * smoothstep(u.Threshold, hi, fxLuma(b7));

      let g = (inner * 0.14 + outer * 0.055) * u.Intensity;
      if (u.UseTint > 0.5) g = u.Color * fxLuma(g) * 1.4;
      return vec4(clamp(base.rgb + g, vec3(0.0), vec3(1.0)), max(base.a, clamp(fxLuma(g), 0.0, 1.0)));
    },
  },
  (o) => ({ Radius: Math.max(1, o.radius ?? 16), Intensity: o.intensity ?? 1.2, Threshold: o.threshold ?? 0.35, Color: parseColorRGB(o.color, [1, 1, 1]), UseTint: o.color ? 1 : 0 }),
  sqOff,
);

export const outline = defineEffect(
  "outline",
  {
    uniforms: { Width: t.float, Color: t.vec4 },
    layerEffect(pos, u) {
      const src = layerSample(pos);
      if (src.a >= 0.996) return src;
      const w = u.Width;
      const d1 = vec2(w * 0.8660254, w * 0.5);
      const d2 = vec2(w * 0.5, w * 0.8660254);
      const d3 = vec2(-w * 0.5, w * 0.8660254);
      const d4 = vec2(-w * 0.8660254, w * 0.5);
      let maxA = src.a;
      maxA = max(maxA, layerSample(pos + vec2(w, 0.0)).a);
      maxA = max(maxA, layerSample(pos - vec2(w, 0.0)).a);
      maxA = max(maxA, layerSample(pos + vec2(0.0, w)).a);
      maxA = max(maxA, layerSample(pos - vec2(0.0, w)).a);
      maxA = max(maxA, layerSample(pos + d1).a);
      maxA = max(maxA, layerSample(pos - d1).a);
      maxA = max(maxA, layerSample(pos + d2).a);
      maxA = max(maxA, layerSample(pos - d2).a);
      maxA = max(maxA, layerSample(pos + d3).a);
      maxA = max(maxA, layerSample(pos - d3).a);
      maxA = max(maxA, layerSample(pos + d4).a);
      maxA = max(maxA, layerSample(pos - d4).a);
      const ring = clamp(maxA - src.a, 0.0, 1.0) * u.Color.a;
      return src + vec4(u.Color.rgb * ring, ring) * (1.0 - src.a);
    },
  },
  (o) => ({ Width: Math.max(1, o.width ?? 4), Color: parseColorRGBA(o.color, [1, 1, 1, 1]) }),
  (_o, u) => [u.Width + 2, u.Width + 2],
);

export const lightTrail = defineEffect(
  "lightTrail",
  {
    uniforms: { Dir: t.vec2, Length: t.float, Threshold: t.float, Intensity: t.float },
    helpers: [fxLuma],
    layerEffect(pos, u) {
      const base = layerSample(pos);
      let trail = vec3(0.0);
      let wSum = 0.0;
      for (let i = 1; i <= 14; i++) {
        const frac = float(i) / 14.0;
        const s = layerSample(pos - u.Dir * (frac * u.Length)).rgb;
        trail += s * (1.0 - frac) * smoothstep(u.Threshold, 1.0, fxLuma(s));
        wSum += 1.0 - frac;
      }
      const add = (trail / max(wSum, 0.001)) * u.Intensity;
      return vec4(clamp(base.rgb + add, vec3(0.0), vec3(1.0)), max(base.a, clamp(fxLuma(add), 0.0, 1.0)));
    },
  },
  (o) => ({ Dir: degDir(o.angle ?? 0), Length: Math.max(1, o.length ?? 36), Threshold: o.threshold ?? 0.55, Intensity: o.intensity ?? 1.4 }),
  lenOff,
);
