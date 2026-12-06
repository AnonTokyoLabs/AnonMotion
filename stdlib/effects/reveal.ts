// Reveal GPU Effects (@anonmotion/effects/reveal) — 6 GPU Effects.
import { t, vec2, vec3, vec4, atan2, fract, dot, mix, max, clamp, length, smoothstep, rectSize, layerSample } from "../shader";
import { defineEffect, degDir, parseColorRGB, fxFbm, H_FBM } from "./common";

export const evolve = defineEffect(
  "evolve",
  {
    uniforms: { Progress: t.float, Scale: t.float, Softness: t.float },
    helpers: H_FBM,
    layerEffect(pos, u) {
      const n = fxFbm((pos / max(rectSize(), vec2(1.0))) * u.Scale);
      const edge = mix(-u.Softness, 1.0 + u.Softness, clamp(u.Progress, 0.0, 1.0));
      return layerSample(pos) * (1.0 - smoothstep(edge - u.Softness, edge + u.Softness, n));
    },
  },
  (o) => ({ Progress: o.progress ?? 0.5, Scale: o.scale ?? 6, Softness: o.softness ?? 0.08 }),
);

export const tear = defineEffect(
  "tear",
  {
    uniforms: { Progress: t.float, Roughness: t.float, EdgeColor: t.vec3, Dir: t.vec2 },
    helpers: H_FBM,
    layerEffect(pos, u) {
      const uv = pos / max(rectSize(), vec2(1.0)) - vec2(0.5);
      const axis = dot(uv, u.Dir) + 0.5;
      const perp = dot(uv, vec2(-u.Dir.y, u.Dir.x));
      const d = axis + (fxFbm(vec2(perp * 18.0, 2.3)) - 0.5) * u.Roughness - u.Progress;
      const mask = 1.0 - smoothstep(-0.008, 0.008, d);
      const fiber = smoothstep(-0.025, 0.0, d) * (1.0 - smoothstep(0.0, 0.012, d));
      const src = layerSample(pos);
      return vec4(mix(src.rgb, u.EdgeColor * src.a, fiber * 0.85), src.a) * mask;
    },
  },
  (o) => ({
    Progress: o.progress ?? 0.5, Roughness: o.roughness ?? 0.08,
    EdgeColor: parseColorRGB(o.edgeColor, [0.96, 0.93, 0.86]), Dir: degDir(o.angle ?? 0),
  }),
);

export const filmBurn = defineEffect(
  "filmBurn",
  {
    uniforms: { Progress: t.float, Scale: t.float, Glow: t.float },
    helpers: H_FBM,
    layerEffect(pos, u) {
      const n = fxFbm((pos / max(rectSize(), vec2(1.0))) * u.Scale + vec2(1.4, 3.7));
      const d = n - (1.0 - clamp(u.Progress, 0.0, 1.0) * 1.25);
      const mask = 1.0 - smoothstep(0.0, 0.08, d);
      const ember = smoothstep(-0.14, 0.0, d) * (1.0 - smoothstep(0.0, 0.07, d));
      const src = layerSample(pos);
      const fire = mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.88, 0.45), ember) * ember * u.Glow;
      return vec4(clamp(src.rgb * mask + fire * src.a, vec3(0.0), vec3(1.0)), max(src.a * mask, clamp(ember * src.a, 0.0, 1.0)));
    },
  },
  (o) => ({ Progress: o.progress ?? 0.5, Scale: o.scale ?? 4.5, Glow: o.glow ?? 1.8 }),
);

export const radialWipe = defineEffect(
  "radialWipe",
  {
    uniforms: { Progress: t.float, Center: t.vec2, Feather: t.float, StartAngle: t.float },
    layerEffect(pos, u) {
      const uv = pos / max(rectSize(), vec2(1.0)) - u.Center;
      const a = fract((atan2(uv.y, uv.x) - u.StartAngle) / 6.2831853 + 1.0);
      return layerSample(pos) * (1.0 - smoothstep(u.Progress - u.Feather, u.Progress + u.Feather, a));
    },
  },
  (o) => ({
    Progress: o.progress ?? 0.5, Center: [o.centerX ?? 0.5, o.centerY ?? 0.5],
    Feather: o.feather ?? 0.015, StartAngle: ((o.startAngle ?? -90) * Math.PI) / 180,
  }),
);

export const irisWipe = defineEffect(
  "irisWipe",
  {
    uniforms: { Progress: t.float, Center: t.vec2, Feather: t.float },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const asp = sz.x / sz.y;
      const d = length((pos / sz - u.Center) * vec2(asp, 1.0));
      const r = u.Progress * length(vec2(asp, 1.0)) * 0.72;
      return layerSample(pos) * (1.0 - smoothstep(r - u.Feather, r + u.Feather, d));
    },
  },
  (o) => ({ Progress: o.progress ?? 0.5, Center: [o.centerX ?? 0.5, o.centerY ?? 0.5], Feather: o.feather ?? 0.02 }),
);

export const venetianBlinds = defineEffect(
  "venetianBlinds",
  {
    uniforms: { Progress: t.float, Count: t.float, Dir: t.vec2, Feather: t.float },
    layerEffect(pos, u) {
      const cell = fract(dot(pos / max(rectSize(), vec2(1.0)), u.Dir) * max(u.Count, 1.0));
      return layerSample(pos) * (1.0 - smoothstep(u.Progress - u.Feather, u.Progress + u.Feather, cell));
    },
  },
  (o) => ({ Progress: o.progress ?? 0.5, Count: o.count ?? 10, Dir: degDir(o.angle ?? 90), Feather: o.feather ?? 0.02 }),
);
