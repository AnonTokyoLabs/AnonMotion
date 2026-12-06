// Generate GPU Effects (@anonmotion/effects/generate) — 11 GPU Effects.
import {
  t, vec2, vec3, vec4, float, sin, cos, abs, exp, floor, fract, mod,
  mix, max, min, clamp, length, step, smoothstep, rectSize, layerSample,
} from "../shader";
import { defineEffect, parseColorRGB, fxHash12, fxFbm, fxUnpremul, fxPremul, H_PM, H_FBM_PM } from "./common";

export const fractalNoise = defineEffect(
  "fractalNoise",
  {
    uniforms: { Scale: t.float, Evolution: t.float, ColorA: t.vec3, ColorB: t.vec3, Opacity: t.float }, helpers: H_FBM_PM,
    colorEffect(pos, c, u) {
      const n = fxFbm((pos / max(rectSize(), vec2(1.0))) * u.Scale + vec2(u.Evolution * 0.5, u.Evolution * 0.31));
      return fxPremul(mix(fxUnpremul(c), mix(u.ColorA, u.ColorB, clamp(n, 0.0, 1.0)), clamp(u.Opacity, 0.0, 1.0)), max(c.a, u.Opacity));
    },
  },
  (o) => ({
    Scale: o.scale ?? 5, Evolution: o.evolution ?? 0,
    ColorA: parseColorRGB(o.colorA, [0.05, 0.07, 0.14]), ColorB: parseColorRGB(o.colorB, [0.85, 0.92, 1]), Opacity: o.opacity ?? 1,
  }),
);

export const whiteNoise = defineEffect(
  "whiteNoise",
  {
    uniforms: { Seed: t.float, Opacity: t.float }, helpers: [fxHash12, ...H_PM],
    colorEffect(pos, c, u) {
      const n = fxHash12(floor(pos) + vec2(u.Seed * 31.7, u.Seed * 71.3));
      return fxPremul(mix(fxUnpremul(c), vec3(n), clamp(u.Opacity, 0.0, 1.0)), max(c.a, u.Opacity));
    },
  },
  (o) => ({ Seed: o.seed ?? 1, Opacity: o.opacity ?? 0.5 }),
);

export const lightning = defineEffect(
  "lightning",
  {
    uniforms: { Time: t.float, Color: t.vec3, Thickness: t.float, Intensity: t.float }, helpers: H_FBM_PM,
    colorEffect(pos, c, u) {
      const uv = pos / max(rectSize(), vec2(1.0));
      const d = abs(uv.x - (0.5 + (fxFbm(vec2(uv.y * 6.0, u.Time * 4.5)) - 0.5) * 0.35));
      const bolt = exp(-d / max(u.Thickness, 0.002)) * u.Intensity;
      const glow = u.Color * bolt + vec3(smoothstep(u.Thickness * 1.4, 0.0, d) * 0.9);
      return fxPremul(fxUnpremul(c) + glow, max(c.a, clamp(bolt, 0.0, 1.0)));
    },
  },
  (o) => ({ Time: o.time ?? 0, Color: parseColorRGB(o.color, [0.45, 0.78, 1]), Thickness: o.thickness ?? 0.012, Intensity: o.intensity ?? 1.4 }),
);

export const rainFall = defineEffect(
  "rainFall",
  {
    uniforms: { Time: t.float, Density: t.float, Opacity: t.float, Slant: t.float }, helpers: [fxHash12, ...H_PM],
    colorEffect(pos, c, u) {
      const uv = pos / max(rectSize(), vec2(1.0));
      let rain = 0.0;
      for (let i = 0; i < 3; i++) {
        const fi = float(i) + 1.0;
        const q = vec2(uv.x + uv.y * u.Slant, uv.y - u.Time * (0.9 + fi * 0.45)) * vec2(u.Density * fi * 22.0, u.Density * fi * 4.5);
        const f = fract(q);
        const h = fxHash12(floor(q) + vec2(fi * 17.0, 3.1));
        rain += smoothstep(0.14, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.8, f.y) * step(0.68, h) * (0.45 / fi);
      }
      return fxPremul(fxUnpremul(c) + vec3(0.75, 0.88, 1.0) * rain * u.Opacity, max(c.a, clamp(rain * u.Opacity, 0.0, 1.0)));
    },
  },
  (o) => ({ Time: o.time ?? 0, Density: o.density ?? 1, Opacity: o.opacity ?? 0.7, Slant: o.slant ?? 0.15 }),
);

export const snowFall = defineEffect(
  "snowFall",
  {
    uniforms: { Time: t.float, Density: t.float, Opacity: t.float }, helpers: [fxHash12, ...H_PM],
    colorEffect(pos, c, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = (pos / sz) * vec2(sz.x / sz.y, 1.0);
      let snow = 0.0;
      for (let i = 0; i < 3; i++) {
        const fi = float(i) + 1.0;
        const q = vec2(uv.x + sin(uv.y * 3.0 + u.Time * 1.2 + fi) * 0.04, uv.y - u.Time * (0.14 + fi * 0.07)) * (u.Density * (7.0 + fi * 6.0));
        const h = fxHash12(floor(q) + vec2(fi * 29.0, 7.3));
        const off = vec2(h - 0.5, fract(h * 13.7) - 0.5) * 0.55;
        snow += smoothstep(0.18 / fi + 0.05, 0.0, length(fract(q) - vec2(0.5) - off)) * step(0.55, h) * (0.85 / fi);
      }
      return fxPremul(fxUnpremul(c) + vec3(snow * u.Opacity), max(c.a, clamp(snow * u.Opacity, 0.0, 1.0)));
    },
  },
  (o) => ({ Time: o.time ?? 0, Density: o.density ?? 1, Opacity: o.opacity ?? 0.85 }),
);

export const gridlines = defineEffect(
  "gridlines",
  {
    uniforms: { Spacing: t.float, LineWidth: t.float, Color: t.vec3, Opacity: t.float }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const sp = max(u.Spacing, 4.0);
      const d = min(min(mod(pos.x, sp), sp - mod(pos.x, sp)), min(mod(pos.y, sp), sp - mod(pos.y, sp)));
      const line = 1.0 - smoothstep(u.LineWidth * 0.5 - 0.5, u.LineWidth * 0.5 + 0.5, d);
      return fxPremul(mix(fxUnpremul(c), u.Color, line * clamp(u.Opacity, 0.0, 1.0)), max(c.a, line * u.Opacity));
    },
  },
  (o) => ({ Spacing: o.spacing ?? 48, LineWidth: o.lineWidth ?? 1.5, Color: parseColorRGB(o.color, [0.22, 0.82, 0.96]), Opacity: o.opacity ?? 0.45 }),
);

export const checkerboard = defineEffect(
  "checkerboard",
  {
    uniforms: { Size: t.float, ColorA: t.vec3, ColorB: t.vec3, Opacity: t.float }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const cell = floor(pos / max(u.Size, 2.0));
      const pat = mix(u.ColorA, u.ColorB, mod(cell.x + cell.y, 2.0));
      return fxPremul(mix(fxUnpremul(c), pat, clamp(u.Opacity, 0.0, 1.0)), max(c.a, u.Opacity));
    },
  },
  (o) => ({ Size: o.size ?? 32, ColorA: parseColorRGB(o.colorA, [0.14, 0.16, 0.22]), ColorB: parseColorRGB(o.colorB, [0.22, 0.26, 0.34]), Opacity: o.opacity ?? 1 }),
);

export const contourLines = defineEffect(
  "contourLines",
  {
    uniforms: { Scale: t.float, Levels: t.float, Thickness: t.float, Evolution: t.float, Color: t.vec3, Opacity: t.float }, helpers: H_FBM_PM,
    colorEffect(pos, c, u) {
      const f = fract(fxFbm((pos / max(rectSize(), vec2(1.0))) * u.Scale + vec2(u.Evolution * 0.2, u.Evolution * 0.13)) * max(u.Levels, 2.0));
      const line = 1.0 - smoothstep(0.0, max(u.Thickness, 0.02), min(f, 1.0 - f));
      return fxPremul(mix(fxUnpremul(c), u.Color, line * clamp(u.Opacity, 0.0, 1.0)), max(c.a, line * u.Opacity));
    },
  },
  (o) => ({
    Scale: o.scale ?? 3.5, Levels: o.levels ?? 10, Thickness: o.thickness ?? 0.06,
    Evolution: o.evolution ?? 0, Color: parseColorRGB(o.color, [0.22, 0.85, 0.95]), Opacity: o.opacity ?? 0.8,
  }),
);

export const liquidContours = defineEffect(
  "liquidContours",
  {
    uniforms: { Scale: t.float, Time: t.float, ColorA: t.vec3, ColorB: t.vec3, Opacity: t.float }, helpers: H_FBM_PM,
    colorEffect(pos, c, u) {
      const uv = (pos / max(rectSize(), vec2(1.0))) * u.Scale;
      const w = vec2(fxFbm(uv + vec2(u.Time * 0.25, 1.3)), fxFbm(uv + vec2(5.2, -u.Time * 0.2)));
      const bands = 0.5 + 0.5 * sin(fxFbm(uv + w * 2.2) * 22.0 + u.Time);
      return fxPremul(mix(fxUnpremul(c), mix(u.ColorA, u.ColorB, smoothstep(0.25, 0.75, bands)), clamp(u.Opacity, 0.0, 1.0)), max(c.a, u.Opacity));
    },
  },
  (o) => ({
    Scale: o.scale ?? 2.8, Time: o.time ?? 0,
    ColorA: parseColorRGB(o.colorA, [0.06, 0.09, 0.22]), ColorB: parseColorRGB(o.colorB, [0.95, 0.35, 0.65]), Opacity: o.opacity ?? 0.9,
  }),
);

export const tvSignal = defineEffect(
  "tvSignal",
  {
    uniforms: { Time: t.float, Strength: t.float }, helpers: [fxHash12],
    layerEffect(pos, u) {
      const roll = fract(pos.y / max(rectSize().y, 1.0) - u.Time * 0.35);
      const band = smoothstep(0.08, 0.0, abs(roll - 0.5));
      const jit = (fxHash12(vec2(floor(pos.y * 0.5), floor(u.Time * 30.0))) - 0.5) * (8.0 + band * 28.0) * u.Strength;
      const sp = pos + vec2(jit, 0.0);
      const gS = layerSample(sp);
      const rgb = vec3(layerSample(sp + vec2(3.0 * u.Strength, 0.0)).r, gS.g, layerSample(sp - vec2(3.0 * u.Strength, 0.0)).b);
      const snow = (fxHash12(pos + vec2(u.Time * 97.0, u.Time * 53.0)) - 0.5) * (0.14 + band * 0.35) * u.Strength;
      return vec4(clamp(rgb * (0.88 + 0.12 * sin(pos.y * 2.1)) + vec3(snow), vec3(0.0), vec3(1.0)), gS.a);
    },
  },
  (o) => ({ Time: o.time ?? 0, Strength: o.strength ?? 0.6 }),
  [16, 2],
);

export const lightLeak = defineEffect(
  "lightLeak",
  {
    uniforms: { Time: t.float, Seed: t.float, HueShift: t.float, Intensity: t.float }, helpers: H_FBM_PM,
    colorEffect(pos, c, u) {
      const uv = pos / max(rectSize(), vec2(1.0));
      const t0 = u.Time * 0.65 + u.Seed * 3.17;
      const p1 = vec2(0.18 + 0.28 * sin(t0 * 0.9), 0.35 + 0.25 * cos(t0 * 0.7));
      const p2 = vec2(0.84 + 0.22 * cos(t0 * 0.8 + 1.4), 0.62 + 0.28 * sin(t0 * 1.1));
      const warp = fxFbm(uv * 2.4 + vec2(t0 * 0.35, -t0 * 0.22)) * 0.32;
      const lobe1 = smoothstep(0.75, 0.0, length((uv - p1) * vec2(1.0, 0.72)) - warp * 0.45);
      const lobe2 = smoothstep(0.68, 0.0, length((uv - p2) * vec2(0.85, 1.15)) - warp * 0.40);
      const flare = clamp(lobe1 * 0.95 + lobe2 * 0.85, 0.0, 1.4);
      const ph = u.HueShift * 0.01745329 + warp * 1.1;
      const warmA = vec3(0.55 + 0.45 * cos(ph + 0.1), 0.42 + 0.38 * cos(ph + 1.05), 0.18 + 0.22 * cos(ph + 2.4));
      const warmB = vec3(0.65 + 0.35 * cos(ph - 0.3), 0.24 + 0.28 * cos(ph + 1.6), 0.34 + 0.32 * cos(ph + 2.9));
      const leakCol = (warmA * lobe1 + warmB * lobe2) * max(u.Intensity, 0.0);
      const outRgb = clamp(vec3(1.0) - (vec3(1.0) - fxUnpremul(c)) * (vec3(1.0) - clamp(leakCol, vec3(0.0), vec3(1.0))) + leakCol * flare * 0.18, vec3(0.0), vec3(1.0));
      return fxPremul(outRgb, max(c.a, clamp(flare * u.Intensity * 0.5, 0.0, 1.0)));
    },
  },
  (o) => ({ Time: o.time ?? (o.progress ?? 0) * 6, Seed: o.seed ?? 1, HueShift: o.hueShift ?? 0, Intensity: o.intensity ?? 0.85 }),
);
