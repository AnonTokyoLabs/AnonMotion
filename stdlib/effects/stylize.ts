// Stylize GPU Effects (@anonmotion/effects/stylize) — 12 GPU Effects.
import {
  t, vec2, vec3, sin, abs, pow, floor, fract, dot, mix, max, clamp, length, smoothstep, rectSize, layerSample,
} from "../shader";
import { defineEffect, degDir, parseColorRGB, fxLuma, fxHash12, fxHash22, fxFbm, fxUnpremul, fxPremul, H_PM, H_LPM, H_FBM } from "./common";

export const pixelate = defineEffect(
  "pixelate",
  {
    uniforms: { BlockSize: t.float },
    layerEffect(pos, u) {
      const bs = max(u.BlockSize, 1.0);
      return layerSample(floor(pos / bs) * bs + vec2(bs * 0.5));
    },
  },
  (o) => ({ BlockSize: Math.max(1, o.blockSize ?? o.size ?? 16) }),
);

export const halftone = defineEffect(
  "halftone",
  {
    uniforms: { DotSize: t.float, Shape: t.float, Ink: t.vec3, Paper: t.vec3, UseColor: t.float }, helpers: H_LPM,
    layerEffect(pos, u) {
      const ds = max(u.DotSize, 2.0);
      const s = layerSample(floor(pos / ds) * ds + vec2(ds * 0.5));
      const rgb = fxUnpremul(s);
      const local = (fract(pos / ds) - vec2(0.5)) * 2.0;
      const r = (1.0 - clamp(fxLuma(rgb), 0.0, 1.0)) * 0.95;
      let d = length(local);
      if (u.Shape > 1.5) d = abs(local.y);
      else if (u.Shape > 0.5) d = max(abs(local.x), abs(local.y));
      const dotMask = 1.0 - smoothstep(r - 0.08, r + 0.08, d);
      return fxPremul(mix(u.Paper, u.UseColor > 0.5 ? rgb : u.Ink, dotMask), s.a);
    },
  },
  (o) => ({
    DotSize: o.dotSize ?? 12, Shape: o.shape === "line" ? 2 : o.shape === "square" ? 1 : 0,
    Ink: parseColorRGB(o.inkColor, [0.06, 0.06, 0.08]), Paper: parseColorRGB(o.paperColor, [0.96, 0.94, 0.9]), UseColor: o.preserveColor ? 1 : 0,
  }),
);

export const vignette = defineEffect(
  "vignette",
  {
    uniforms: { Amount: t.float, Radius: t.float, Softness: t.float, Color: t.vec3 }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const d = length((pos / max(rectSize(), vec2(1.0)) - vec2(0.5)) * vec2(1.414, 1.414));
      const v = smoothstep(u.Radius, u.Radius + max(u.Softness, 0.05), d) * clamp(u.Amount, 0.0, 1.0);
      return fxPremul(mix(fxUnpremul(c), u.Color, v), c.a);
    },
  },
  (o) => ({ Amount: o.amount ?? 0.65, Radius: o.radius ?? 0.45, Softness: o.softness ?? 0.55, Color: parseColorRGB(o.color, [0, 0, 0]) }),
);

export const scanlines = defineEffect(
  "scanlines",
  {
    uniforms: { Spacing: t.float, Opacity: t.float, Offset: t.float }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const wave = 0.5 + 0.5 * sin(((pos.y + u.Offset) * 6.2831853) / max(u.Spacing, 1.0));
      return fxPremul(fxUnpremul(c) * (1.0 - (1.0 - wave) * clamp(u.Opacity, 0.0, 1.0)), c.a);
    },
  },
  (o) => ({ Spacing: o.spacing ?? 4, Opacity: o.opacity ?? 0.35, Offset: o.offset ?? 0 }),
);

export const speckle = defineEffect(
  "speckle",
  {
    uniforms: { Density: t.float, Amount: t.float, Seed: t.float }, helpers: [fxHash12, ...H_PM],
    colorEffect(pos, c, u) {
      const h = fxHash12(floor(pos * 0.5) + vec2(u.Seed * 37.0, u.Seed * 91.0));
      let rgb = fxUnpremul(c);
      if (h > 1.0 - u.Density * 0.05) rgb = mix(rgb, vec3(0.98, 0.96, 0.92), u.Amount);
      else if (h < u.Density * 0.03) rgb = mix(rgb, vec3(0.05, 0.04, 0.04), u.Amount);
      return fxPremul(rgb, c.a);
    },
  },
  (o) => ({ Density: o.density ?? 0.3, Amount: o.amount ?? 0.75, Seed: o.seed ?? 1 }),
);

export const noise = defineEffect(
  "noise",
  {
    uniforms: { Amount: t.float, Seed: t.float, Monochrome: t.float }, helpers: [fxHash12, ...H_PM],
    colorEffect(pos, c, u) {
      const p = pos + vec2(u.Seed * 19.7, u.Seed * 53.3);
      let g = vec3(fxHash12(p) - 0.5);
      if (u.Monochrome < 0.5) g = vec3(fxHash12(p) - 0.5, fxHash12(p + vec2(17.1, 3.7)) - 0.5, fxHash12(p + vec2(41.9, 11.3)) - 0.5);
      return fxPremul(fxUnpremul(c) + g * u.Amount, c.a);
    },
  },
  (o) => ({ Amount: o.amount ?? 0.14, Seed: o.seed ?? 1, Monochrome: o.monochrome === false ? 0 : 1 }),
);

export const emboss = defineEffect(
  "emboss",
  {
    uniforms: { Dir: t.vec2, Depth: t.float, Strength: t.float, Blend: t.float }, helpers: H_LPM,
    layerEffect(pos, u) {
      const base = layerSample(pos);
      const a = fxLuma(fxUnpremul(layerSample(pos - u.Dir * u.Depth)));
      const b = fxLuma(fxUnpremul(layerSample(pos + u.Dir * u.Depth)));
      const relief = clamp(0.5 + (b - a) * u.Strength, 0.0, 1.0);
      return fxPremul(mix(vec3(relief), fxUnpremul(base) * (0.5 + relief), clamp(u.Blend, 0.0, 1.0)), base.a);
    },
  },
  (o) => ({ Dir: degDir(o.angle ?? 135), Depth: o.depth ?? 2.5, Strength: o.strength ?? 2.5, Blend: o.blend ?? 0.5 }),
  [6, 6],
);

export const bevelAlpha = defineEffect(
  "bevelAlpha",
  {
    uniforms: { Thickness: t.float, LightDir: t.vec2, Strength: t.float }, helpers: H_PM,
    layerEffect(pos, u) {
      const base = layerSample(pos);
      if (base.a <= 0.01) return base;
      const d = max(u.Thickness, 1.0);
      const gx = layerSample(pos + vec2(d, 0.0)).a - layerSample(pos - vec2(d, 0.0)).a;
      const gy = layerSample(pos + vec2(0.0, d)).a - layerSample(pos - vec2(0.0, d)).a;
      return fxPremul(fxUnpremul(base) + vec3(dot(vec2(gx, gy), u.LightDir) * u.Strength), base.a);
    },
  },
  (o) => ({ Thickness: Math.max(1, o.thickness ?? 4), LightDir: degDir(o.angle ?? -45), Strength: o.strength ?? 0.65 }),
  (_o, u) => [u.Thickness + 2, u.Thickness + 2],
);

export const roughenEdges = defineEffect(
  "roughenEdges",
  {
    uniforms: { Border: t.float, Scale: t.float, Evolution: t.float }, helpers: H_FBM,
    layerEffect(pos, u) {
      const q = pos / max(u.Scale, 2.0) + vec2(u.Evolution * 0.5, u.Evolution * 0.31);
      return layerSample(pos + (vec2(fxFbm(q), fxFbm(q + vec2(11.3, 27.9))) - vec2(0.5)) * 2.0 * u.Border);
    },
  },
  (o) => ({ Border: Math.max(0, o.border ?? 6), Scale: o.scale ?? 18, Evolution: o.evolution ?? 0 }),
  (_o, u) => [u.Border + 2, u.Border + 2],
);

export const shatter = defineEffect(
  "shatter",
  {
    uniforms: { Progress: t.float, Scale: t.float, Spread: t.float }, helpers: [fxHash22],
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = pos / sz;
      const dir = fxHash22(floor(uv * u.Scale)) * 2.0 - vec2(1.0);
      const p = clamp(u.Progress, 0.0, 1.0);
      return layerSample((uv - dir * (p * u.Spread)) * sz) * (1.0 - smoothstep(0.65, 1.0, p));
    },
  },
  (o) => ({ Progress: o.progress ?? 0.25, Scale: o.scale ?? 10, Spread: o.spread ?? 0.25 }),
  [32, 32],
);

export const shine = defineEffect(
  "shine",
  {
    uniforms: { Progress: t.float, Width: t.float, Intensity: t.float, Color: t.vec3, Dir: t.vec2 }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const proj = dot(pos / max(rectSize(), vec2(1.0)) - vec2(0.5), u.Dir) + 0.5;
      const b = smoothstep(1.0, 0.0, abs(proj - mix(-0.3, 1.3, u.Progress)) / max(u.Width, 0.02));
      return fxPremul(fxUnpremul(c) + u.Color * b * b * u.Intensity, c.a);
    },
  },
  (o) => ({ Progress: o.progress ?? 0.5, Width: o.width ?? 0.18, Intensity: o.intensity ?? 0.85, Color: parseColorRGB(o.color, [1, 0.98, 0.92]), Dir: degDir(o.angle ?? 35) }),
);

export const shrinkwrap = defineEffect(
  "shrinkwrap",
  {
    uniforms: { Highlight: t.float, Contrast: t.float }, helpers: H_LPM,
    layerEffect(pos, u) {
      const base = layerSample(pos);
      const gx = fxLuma(fxUnpremul(layerSample(pos + vec2(2.0, 0.0)))) - fxLuma(fxUnpremul(layerSample(pos - vec2(2.0, 0.0))));
      const gy = fxLuma(fxUnpremul(layerSample(pos + vec2(0.0, 2.0)))) - fxLuma(fxUnpremul(layerSample(pos - vec2(0.0, 2.0))));
      const spec = pow(clamp(length(vec2(gx, gy)) * u.Contrast, 0.0, 1.0), 1.8) * u.Highlight;
      return fxPremul(fxUnpremul(base) + vec3(spec), base.a);
    },
  },
  (o) => ({ Highlight: o.highlight ?? 0.9, Contrast: o.contrast ?? 3.5 }),
  [3, 3],
);
