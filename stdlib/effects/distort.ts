// Distort GPU Effects (@anonmotion/effects/distort) — 13 GPU Effects.
import {
  t, vec2, vec3, vec4, sin, cos, asin, atan2, abs, sqrt, floor, fract,
  dot, mix, max, clamp, length, step, smoothstep, rectSize, layerSample,
} from "../shader";
import { defineEffect, degDir, fxHash12, fxVNoise, fxFbm, H_FBM } from "./common";

const padOff = (k: string) => (_o: any, u: any): [number, number] => { const v = Math.abs(u[k]) + 2; return [v, v]; };

export const barrelDistortion = defineEffect(
  "barrelDistortion",
  {
    uniforms: { Strength: t.float, Zoom: t.float },
    distortionEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = pos / sz - vec2(0.5);
      return (uv * (1.0 + u.Strength * dot(uv, uv)) / max(u.Zoom, 0.05) + vec2(0.5)) * sz;
    },
  },
  (o) => ({ Strength: o.strength ?? 0.35, Zoom: o.zoom ?? 1 }),
);

export const chromaticAberration = defineEffect(
  "chromaticAberration",
  {
    uniforms: { Intensity: t.float, Dir: t.vec2, Radial: t.float },
    layerEffect(pos, u) {
      const uv = pos / max(rectSize(), vec2(1.0)) - vec2(0.5);
      const off = u.Radial > 0.5 ? uv * u.Intensity * 2.0 : u.Dir * u.Intensity;
      const gS = layerSample(pos);
      return vec4(layerSample(pos + off).r, gS.g, layerSample(pos - off).b, gS.a);
    },
  },
  (o) => ({ Intensity: o.intensity ?? 6, Dir: degDir(o.angle ?? 0), Radial: (o.radial ?? o.angle === undefined) ? 1 : 0 }),
  padOff("Intensity"),
);

export const fisheye = defineEffect(
  "fisheye",
  {
    uniforms: { Strength: t.float },
    distortionEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = (pos / sz) * 2.0 - vec2(1.0);
      const d = length(uv);
      if (d < 0.0001) return pos;
      const k = u.Strength;
      const r = k > 0.0 ? Math.pow(d, 1.0 + k) : d / max(1.0 - k * d * d, 0.1);
      return ((uv / d) * r * 0.5 + vec2(0.5)) * sz;
    },
  },
  (o) => ({ Strength: o.strength ?? 0.6 }),
);

export const magnify = defineEffect(
  "magnify",
  {
    uniforms: { Center: t.vec2, Radius: t.float, Zoom: t.float, Feather: t.float, Square: t.float },
    distortionEffect(pos, u) {
      const ctr = u.Center * max(rectSize(), vec2(1.0));
      const dVec = pos - ctr;
      const dist = u.Square > 0.5 ? max(abs(dVec.x), abs(dVec.y)) : length(dVec);
      const mask = 1.0 - smoothstep(u.Radius - u.Feather, u.Radius + u.Feather, dist);
      return mix(pos, ctr + dVec / max(u.Zoom, 0.1), mask);
    },
  },
  (o) => ({ Center: [o.centerX ?? 0.5, o.centerY ?? 0.5], Radius: o.radius ?? 140, Zoom: o.zoom ?? 1.8, Feather: o.feather ?? 12, Square: o.shape === "square" ? 1 : 0 }),
);

export const cornerPin = defineEffect(
  "cornerPin",
  {
    uniforms: { TL: t.vec2, TR: t.vec2, BL: t.vec2, BR: t.vec2 },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const p = pos / sz;
      let st = p;
      for (let i = 0; i < 6; i++) {
        const top = mix(u.TL, u.TR, st.x);
        const bot = mix(u.BL, u.BR, st.x);
        const dS = mix(u.TR - u.TL, u.BR - u.BL, st.y);
        const dT = bot - top;
        const det = dS.x * dT.y - dS.y * dT.x;
        if (abs(det) < 1.0e-5) break;
        const err = p - mix(top, bot, st.y);
        st += vec2((err.x * dT.y - err.y * dT.x) / det, (dS.x * err.y - dS.y * err.x) / det);
      }
      if (st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) return vec4(0.0);
      return layerSample(st * sz);
    },
  },
  (o) => ({ TL: o.topLeft ?? [0, 0], TR: o.topRight ?? [1, 0], BL: o.bottomLeft ?? [0, 1], BR: o.bottomRight ?? [1, 1] }),
);

export const pageTurn = defineEffect(
  "pageTurn",
  {
    uniforms: { Progress: t.float, Radius: t.float, BackShade: t.float },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = pos / sz;
      const foldX = 1.0 - clamp(u.Progress, 0.0, 1.0) * 1.25;
      const r = max(u.Radius, 0.02);
      const d = uv.x - foldX;
      if (d > r) return vec4(0.0);
      if (d > 0.0) {
        const ang = asin(clamp(d / r, 0.0, 1.0));
        const srcX = foldX + r * (3.14159265 - ang);
        if (srcX <= 1.0) {
          const back = layerSample(vec2(srcX, uv.y) * sz);
          return vec4(mix(back.rgb, vec3(0.92, 0.90, 0.86) * back.a, u.BackShade) * (0.55 + 0.45 * cos(ang)), back.a);
        }
        const frontX = foldX + r * ang;
        if (frontX <= 1.0) {
          const front = layerSample(vec2(frontX, uv.y) * sz);
          return vec4(front.rgb * (0.72 + 0.28 * cos(ang)), front.a);
        }
        return vec4(0.0);
      }
      const base = layerSample(pos);
      return vec4(base.rgb * (1.0 - 0.35 * smoothstep(-r * 1.4, 0.0, d)), base.a);
    },
  },
  (o) => ({ Progress: o.progress ?? 0.35, Radius: o.radius ?? 0.14, BackShade: o.backOpacity ?? 0.35 }),
);

export const sphere = defineEffect(
  "sphere",
  {
    uniforms: { Radius: t.float, RotY: t.float, Shading: t.float },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const p = ((pos / sz) * 2.0 - vec2(1.0)) * vec2(sz.x / sz.y, 1.0) / max(u.Radius, 0.05);
      const r2 = dot(p, p);
      if (r2 > 1.0) return vec4(0.0);
      const n = vec3(p.x, p.y, sqrt(max(0.0, 1.0 - r2)));
      const uv = vec2(fract((atan2(n.x, n.z) / 3.14159265 + u.RotY) * 0.5 + 0.5), clamp(asin(clamp(n.y, -1.0, 1.0)) / 3.14159265 + 0.5, 0.0, 1.0));
      const s = layerSample(uv * sz);
      return vec4(s.rgb * mix(1.0, 0.28 + 0.72 * max(dot(n, vec3(-0.35, -0.45, 0.82)), 0.0), u.Shading), s.a);
    },
  },
  (o) => ({ Radius: o.radius ?? 0.85, RotY: (o.rotation ?? 0) / 360, Shading: o.shading ?? 0.6 }),
);

export const cylinder = defineEffect(
  "cylinder",
  {
    uniforms: { Radius: t.float, RotY: t.float, Shading: t.float },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const uv = pos / sz;
      const x = (uv.x * 2.0 - 1.0) / max(u.Radius, 0.05);
      if (abs(x) > 1.0) return vec4(0.0);
      const s = layerSample(vec2(fract(asin(clamp(x, -1.0, 1.0)) / 3.14159265 + 0.5 + u.RotY), uv.y) * sz);
      return vec4(s.rgb * mix(1.0, 0.35 + 0.65 * sqrt(max(0.0, 1.0 - x * x)), u.Shading), s.a);
    },
  },
  (o) => ({ Radius: o.radius ?? 0.85, RotY: (o.rotation ?? 0) / 360, Shading: o.shading ?? 0.55 }),
);

export const wave = defineEffect(
  "wave",
  {
    uniforms: { Amp: t.float, Freq: t.float, Phase: t.float, Vertical: t.float },
    distortionEffect(pos, u) {
      return u.Vertical > 0.5
        ? pos + vec2(0.0, sin(pos.x * u.Freq + u.Phase) * u.Amp)
        : pos + vec2(sin(pos.y * u.Freq + u.Phase) * u.Amp, 0.0);
    },
  },
  (o) => ({ Amp: o.amplitude ?? 12, Freq: (Math.PI * 2) / Math.max(4, o.wavelength ?? 80), Phase: o.phase ?? 0, Vertical: o.direction === "vertical" ? 1 : 0 }),
  padOff("Amp"),
);

export const skew = defineEffect(
  "skew",
  {
    uniforms: { SkewX: t.float, SkewY: t.float },
    distortionEffect(pos, u) {
      const half = max(rectSize(), vec2(1.0)) * 0.5;
      const c = pos - half;
      return vec2(c.x - c.y * u.SkewX, c.y - c.x * u.SkewY) + half;
    },
  },
  (o) => ({ SkewX: Math.tan(((o.skewX ?? 0) * Math.PI) / 180), SkewY: Math.tan(((o.skewY ?? 0) * Math.PI) / 180) }),
);

export const turbulentDisplace = defineEffect(
  "turbulentDisplace",
  {
    uniforms: { Amount: t.float, Size: t.float, Evolution: t.float }, helpers: H_FBM,
    distortionEffect(pos, u) {
      const q = pos / max(u.Size, 2.0) + vec2(u.Evolution * 0.7, u.Evolution * 0.43);
      return pos + (vec2(fxFbm(q), fxFbm(q + vec2(19.3, 47.1))) - vec2(0.5)) * 2.0 * u.Amount;
    },
  },
  (o) => ({ Amount: Math.max(0, o.amount ?? 18), Size: o.size ?? 60, Evolution: o.evolution ?? 0 }),
  padOff("Amount"),
);

export const noiseDisplacement = defineEffect(
  "noiseDisplacement",
  {
    uniforms: { Amount: t.float, Scale: t.float, Seed: t.float }, helpers: [fxHash12, fxVNoise],
    distortionEffect(pos, u) {
      const q = (pos / max(rectSize(), vec2(1.0))) * u.Scale + vec2(u.Seed, u.Seed * 1.7);
      return pos + (vec2(fxVNoise(q), fxVNoise(q + vec2(7.3, 13.9))) - vec2(0.5)) * 2.0 * u.Amount;
    },
  },
  (o) => ({ Amount: Math.max(0, o.amount ?? 16), Scale: o.scale ?? 12, Seed: o.seed ?? 0 }),
  padOff("Amount"),
);

export const glitch = defineEffect(
  "glitch",
  {
    uniforms: { Intensity: t.float, Seed: t.float, SliceCount: t.float }, helpers: [fxHash12],
    layerEffect(pos, u) {
      const row = floor((pos.y / max(rectSize().y, 1.0)) * max(u.SliceCount, 4.0));
      const active = step(1.0 - clamp(u.Intensity, 0.0, 1.0) * 0.55, fxHash12(vec2(row, u.Seed)));
      const sp = pos + vec2(active * (fxHash12(vec2(row + 7.0, u.Seed * 1.3)) - 0.5) * 80.0 * u.Intensity, 0.0);
      const rgbShift = (3.0 + active * 9.0) * u.Intensity;
      const gS = layerSample(sp);
      return vec4(layerSample(sp + vec2(rgbShift, 0.0)).r, gS.g, layerSample(sp - vec2(rgbShift, 0.0)).b, gS.a);
    },
  },
  (o) => ({ Intensity: o.intensity ?? 0.5, Seed: o.seed ?? 1, SliceCount: o.slices ?? 28 }),
  [24, 4],
);
