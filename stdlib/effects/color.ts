// Color & Gradient GPU Effects (@anonmotion/effects/color) — 21 GPU Effects.
import { t, vec2, vec3, abs, pow, fract, dot, mix, max, clamp, length, smoothstep, rectSize } from "../shader";
import { defineEffect, degDir, parseColorRGB, fxLuma, fxRgb2Hsv, fxHsv2Rgb, fxUnpremul, fxPremul, H_PM, H_LPM, H_HSV } from "./common";

const amt = (def = 1) => (o: any) => ({ Amount: o.amount ?? def });

export const brightness = defineEffect(
  "brightness",
  { uniforms: { Amount: t.float }, helpers: H_PM, colorEffect(_p, c, u) { return fxPremul(fxUnpremul(c) * u.Amount, c.a); } },
  amt(),
);

export const contrast = defineEffect(
  "contrast",
  { uniforms: { Amount: t.float }, helpers: H_PM, colorEffect(_p, c, u) { return fxPremul((fxUnpremul(c) - vec3(0.5)) * u.Amount + vec3(0.5), c.a); } },
  amt(),
);

export const saturation = defineEffect(
  "saturation",
  { uniforms: { Amount: t.float }, helpers: H_LPM, colorEffect(_p, c, u) { const rgb = fxUnpremul(c); return fxPremul(mix(vec3(fxLuma(rgb)), rgb, u.Amount), c.a); } },
  amt(),
);

export const exposure = defineEffect(
  "exposure",
  { uniforms: { Stops: t.float }, helpers: H_PM, colorEffect(_p, c, u) { return fxPremul(fxUnpremul(c) * pow(2.0, u.Stops), c.a); } },
  (o) => ({ Stops: o.stops ?? o.exposure ?? 0 }),
);

export const hue = defineEffect(
  "hue",
  {
    uniforms: { Shift: t.float }, helpers: H_HSV,
    colorEffect(_p, c, u) { const h = fxRgb2Hsv(fxUnpremul(c)); return fxPremul(fxHsv2Rgb(vec3(fract(h.x + u.Shift), h.y, h.z)), c.a); },
  },
  (o) => ({ Shift: (o.angle ?? o.degrees ?? o.hue ?? 0) / 360 }),
);

export const grayscale = defineEffect(
  "grayscale",
  { uniforms: { Amount: t.float }, helpers: H_LPM, colorEffect(_p, c, u) { const rgb = fxUnpremul(c); return fxPremul(mix(rgb, vec3(fxLuma(rgb)), clamp(u.Amount, 0.0, 1.0)), c.a); } },
  amt(),
);

export const invert = defineEffect(
  "invert",
  { uniforms: { Amount: t.float }, helpers: H_PM, colorEffect(_p, c, u) { const rgb = fxUnpremul(c); return fxPremul(mix(rgb, vec3(1.0) - rgb, clamp(u.Amount, 0.0, 1.0)), c.a); } },
  amt(),
);

export const tint = defineEffect(
  "tint",
  { uniforms: { Color: t.vec3, Amount: t.float }, helpers: H_PM, colorEffect(_p, c, u) { const rgb = fxUnpremul(c); return fxPremul(mix(rgb, rgb * u.Color, clamp(u.Amount, 0.0, 1.0)), c.a); } },
  (o) => ({ Color: parseColorRGB(o.color, [1, 0.8, 0.4]), Amount: o.amount ?? 0.5 }),
);

export const duotone = defineEffect(
  "duotone",
  {
    uniforms: { Dark: t.vec3, Light: t.vec3, Amount: t.float }, helpers: H_LPM,
    colorEffect(_p, c, u) {
      const rgb = fxUnpremul(c);
      return fxPremul(mix(rgb, mix(u.Dark, u.Light, clamp(fxLuma(rgb), 0.0, 1.0)), clamp(u.Amount, 0.0, 1.0)), c.a);
    },
  },
  (o) => ({ Dark: parseColorRGB(o.dark ?? o.shadows, [0.08, 0.05, 0.2]), Light: parseColorRGB(o.light ?? o.highlights, [1, 0.45, 0.25]), Amount: o.amount ?? 1 }),
);

export const colorCorrection = defineEffect(
  "colorCorrection",
  {
    uniforms: { Bright: t.float, Cont: t.float, Sat: t.float, Exp: t.float, Gamma: t.float, HueShift: t.float },
    helpers: [...H_LPM, fxRgb2Hsv, fxHsv2Rgb],
    colorEffect(_p, c, u) {
      let rgb = (fxUnpremul(c) * pow(2.0, u.Exp) * u.Bright - vec3(0.5)) * u.Cont + vec3(0.5);
      rgb = mix(vec3(fxLuma(rgb)), rgb, u.Sat);
      if (abs(u.HueShift) > 0.0001) {
        const hsv = fxRgb2Hsv(clamp(rgb, vec3(0.0), vec3(1.0)));
        rgb = fxHsv2Rgb(vec3(fract(hsv.x + u.HueShift), hsv.y, hsv.z));
      }
      return fxPremul(pow(max(rgb, vec3(0.0)), vec3(1.0 / max(u.Gamma, 0.05))), c.a);
    },
  },
  (o) => ({ Bright: o.brightness ?? 1, Cont: o.contrast ?? 1, Sat: o.saturation ?? 1, Exp: o.exposure ?? 0, Gamma: o.gamma ?? 1, HueShift: (o.hue ?? 0) / 360 }),
);

export const colorKey = defineEffect(
  "colorKey",
  {
    uniforms: { KeyColor: t.vec3, Threshold: t.float, Smoothness: t.float, Spill: t.float }, helpers: H_LPM,
    colorEffect(_p, c, u) {
      let rgb = fxUnpremul(c);
      const dist = length(rgb - u.KeyColor);
      const mask = smoothstep(u.Threshold, u.Threshold + max(u.Smoothness, 0.001), dist);
      if (u.Spill > 0.0) {
        const sp = 1.0 - smoothstep(u.Threshold, u.Threshold + max(u.Smoothness, 0.05) * 2.5, dist);
        rgb = mix(rgb, vec3(fxLuma(rgb)), sp * u.Spill);
      }
      return fxPremul(rgb, c.a * mask);
    },
  },
  (o) => ({ KeyColor: parseColorRGB(o.color, [0, 1, 0]), Threshold: o.threshold ?? 0.35, Smoothness: o.smoothness ?? 0.12, Spill: o.spill ?? 0.3 }),
);

export const curves = defineEffect(
  "curves",
  {
    uniforms: { Shadows: t.float, Midtones: t.float, Highlights: t.float }, helpers: H_PM,
    colorEffect(_p, col, u) {
      const c = clamp(fxUnpremul(col), vec3(0.0), vec3(1.0));
      const inv = vec3(1.0) - c;
      return fxPremul(c + inv * inv * c * 4.0 * u.Shadows + c * inv * 4.0 * u.Midtones + c * c * inv * 4.0 * u.Highlights, col.a);
    },
  },
  (o) => ({ Shadows: o.shadows ?? 0, Midtones: o.midtones ?? 0, Highlights: o.highlights ?? 0 }),
);

export const levels = defineEffect(
  "levels",
  {
    uniforms: { InBlack: t.float, InWhite: t.float, Gamma: t.float, OutBlack: t.float, OutWhite: t.float }, helpers: H_PM,
    colorEffect(_p, c, u) {
      let rgb = clamp((fxUnpremul(c) - vec3(u.InBlack)) / max(u.InWhite - u.InBlack, 0.001), vec3(0.0), vec3(1.0));
      rgb = mix(vec3(u.OutBlack), vec3(u.OutWhite), pow(rgb, vec3(1.0 / max(u.Gamma, 0.05))));
      return fxPremul(rgb, c.a);
    },
  },
  (o) => ({ InBlack: o.inputBlack ?? 0, InWhite: o.inputWhite ?? 1, Gamma: o.gamma ?? 1, OutBlack: o.outputBlack ?? 0, OutWhite: o.outputWhite ?? 1 }),
);

export const shadowsHighlights = defineEffect(
  "shadowsHighlights",
  {
    uniforms: { Shadows: t.float, Highlights: t.float }, helpers: H_LPM,
    colorEffect(_p, c, u) {
      const rgb = fxUnpremul(c);
      const l = fxLuma(rgb);
      return fxPremul(rgb * (1.0 + (1.0 - smoothstep(0.0, 0.55, l)) * u.Shadows + smoothstep(0.45, 1.0, l) * u.Highlights), c.a);
    },
  },
  (o) => ({ Shadows: o.shadows ?? 0, Highlights: o.highlights ?? 0 }),
);

export const whiteBalance = defineEffect(
  "whiteBalance",
  {
    uniforms: { Temp: t.float, Tint: t.float }, helpers: H_PM,
    colorEffect(_p, c, u) {
      let rgb = fxUnpremul(c);
      rgb.r += u.Temp * 0.18 + u.Tint * 0.08;
      rgb.g -= u.Tint * 0.14;
      rgb.b -= u.Temp * 0.18 - u.Tint * 0.08;
      return fxPremul(rgb, c.a);
    },
  },
  (o) => ({ Temp: o.temperature ?? 0, Tint: o.tint ?? 0 }),
);

export const vibrance = defineEffect(
  "vibrance",
  {
    uniforms: { Amount: t.float }, helpers: H_PM,
    colorEffect(_p, c, u) {
      const rgb = fxUnpremul(c);
      const mx = max(rgb.r, max(rgb.g, rgb.b));
      return fxPremul(mix(rgb, vec3(mx), (mx - (rgb.r + rgb.g + rgb.b) / 3.0) * (-u.Amount * 3.0)), c.a);
    },
  },
  amt(0.5),
);

const LUT_PRESETS: Record<string, { sh: [number, number, number]; hi: [number, number, number]; c: number; s: number }> = {
  tealOrange: { sh: [0.82, 1.02, 1.14], hi: [1.14, 1.01, 0.86], c: 1.14, s: 1.15 },
  warmFilm: { sh: [0.96, 0.92, 0.84], hi: [1.12, 1.04, 0.90], c: 1.08, s: 1.05 },
  coolNoir: { sh: [0.80, 0.90, 1.10], hi: [0.95, 1.00, 1.08], c: 1.25, s: 0.65 },
  fadedVintage: { sh: [1.06, 0.98, 0.92], hi: [1.02, 0.97, 0.88], c: 0.88, s: 0.78 },
  cyberpunk: { sh: [0.85, 0.75, 1.25], hi: [1.22, 0.82, 1.12], c: 1.22, s: 1.35 },
};

export const lut = defineEffect(
  "lut",
  {
    uniforms: { ShadowTint: t.vec3, HighlightTint: t.vec3, Contrast: t.float, Sat: t.float, Intensity: t.float }, helpers: H_LPM,
    colorEffect(_p, c, u) {
      const src = fxUnpremul(c);
      let rgb = (src - vec3(0.5)) * u.Contrast + vec3(0.5);
      const l = clamp(fxLuma(rgb), 0.0, 1.0);
      rgb = mix(vec3(l), rgb, u.Sat);
      rgb = mix(rgb * u.ShadowTint, rgb * u.HighlightTint, smoothstep(0.15, 0.85, l));
      return fxPremul(mix(src, rgb, clamp(u.Intensity, 0.0, 1.0)), c.a);
    },
  },
  (o) => {
    const p = LUT_PRESETS[o.preset ?? "tealOrange"] ?? LUT_PRESETS.tealOrange;
    return {
      ShadowTint: o.shadowTint ? parseColorRGB(o.shadowTint, p.sh) : p.sh,
      HighlightTint: o.highlightTint ? parseColorRGB(o.highlightTint, p.hi) : p.hi,
      Contrast: p.c, Sat: p.s, Intensity: o.intensity ?? 1,
    };
  },
);

export const thermalVision = defineEffect(
  "thermalVision",
  {
    uniforms: { Amount: t.float, Contrast: t.float }, helpers: H_LPM,
    colorEffect(_p, c, u) {
      const src = fxUnpremul(c);
      const v = clamp((fxLuma(src) - 0.5) * u.Contrast + 0.5, 0.0, 1.0);
      let heat = mix(vec3(0.05, 0.02, 0.35), vec3(0.55, 0.0, 0.65), smoothstep(0.0, 0.28, v));
      heat = mix(heat, vec3(0.95, 0.15, 0.12), smoothstep(0.28, 0.56, v));
      heat = mix(heat, vec3(1.0, 0.82, 0.08), smoothstep(0.56, 0.82, v));
      heat = mix(heat, vec3(1.0, 1.0, 0.96), smoothstep(0.82, 1.0, v));
      return fxPremul(mix(src, heat, clamp(u.Amount, 0.0, 1.0)), c.a);
    },
  },
  (o) => ({ Amount: o.amount ?? 1, Contrast: o.contrast ?? 1.2 }),
);

const linearGradShader = {
  uniforms: { From: t.vec3, To: t.vec3, Dir: t.vec2, Amt: t.float, Mul: t.float },
  helpers: H_PM,
  colorEffect(pos: any, c: any, u: any) {
    const uv = pos / max(rectSize(), vec2(1.0)) - vec2(0.5);
    const grad = mix(u.From, u.To, clamp(dot(uv, u.Dir) + 0.5, 0.0, 1.0));
    const src = fxUnpremul(c);
    return fxPremul(mix(src, mix(grad, src * grad, u.Mul), clamp(u.Amt, 0.0, 1.0)), c.a);
  },
};

export const linearGradient = defineEffect("linearGradient", linearGradShader, (o) => ({
  From: parseColorRGB(o.from, [0.15, 0.35, 0.95]), To: parseColorRGB(o.to, [0.95, 0.25, 0.55]),
  Dir: degDir(o.angle ?? 90), Amt: o.opacity ?? 1, Mul: 0,
}));

export const linearGradientTint = defineEffect("linearGradientTint", linearGradShader, (o) => ({
  From: parseColorRGB(o.from, [0.2, 0.8, 1]), To: parseColorRGB(o.to, [1, 0.35, 0.7]),
  Dir: degDir(o.angle ?? 45), Amt: o.amount ?? 0.75, Mul: 1,
}));

export const repeatingLinearGradient = defineEffect(
  "repeatingLinearGradient",
  {
    uniforms: { From: t.vec3, To: t.vec3, Dir: t.vec2, Repeat: t.float, Opacity: t.float }, helpers: H_PM,
    colorEffect(pos, c, u) {
      const p = fract(dot(pos / max(rectSize(), vec2(1.0)), u.Dir) * max(u.Repeat, 1.0));
      const grad = mix(u.From, u.To, 1.0 - abs(p * 2.0 - 1.0));
      return fxPremul(mix(fxUnpremul(c), grad, clamp(u.Opacity, 0.0, 1.0)), c.a);
    },
  },
  (o) => ({
    From: parseColorRGB(o.from, [0.1, 0.15, 0.3]), To: parseColorRGB(o.to, [0.22, 0.82, 0.95]),
    Dir: degDir(o.angle ?? 45), Repeat: o.repeat ?? 6, Opacity: o.opacity ?? 1,
  }),
);
