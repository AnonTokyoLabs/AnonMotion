// Transform GPU Effects (@anonmotion/effects/transform) — 3 GPU Effects.
import { t, vec2, vec4, abs, fract, max, rectSize, layerSample } from "../shader";
import { defineEffect, degDir } from "./common";

export const transform = defineEffect(
  "transform",
  {
    uniforms: { Offset: t.vec2, Scale: t.vec2, RotCS: t.vec2, Anchor: t.vec2 },
    layerEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      const anc = u.Anchor * sz;
      const p = pos - anc - u.Offset;
      const r = vec2(p.x * u.RotCS.x + p.y * u.RotCS.y, -p.x * u.RotCS.y + p.y * u.RotCS.x);
      const src = r / max(u.Scale, vec2(0.001)) + anc;
      if (src.x < 0.0 || src.x > sz.x || src.y < 0.0 || src.y > sz.y) return vec4(0.0);
      return layerSample(src);
    },
  },
  (o) => ({
    Offset: [o.x ?? 0, o.y ?? 0],
    Scale: [o.scaleX ?? o.scale ?? 1, o.scaleY ?? o.scale ?? 1],
    RotCS: degDir(o.rotation ?? 0),
    Anchor: [o.anchorX ?? 0.5, o.anchorY ?? 0.5],
  }),
);

export const mirror = defineEffect(
  "mirror",
  {
    uniforms: { Horizontal: t.float, Vertical: t.float },
    distortionEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      let uv = pos / sz;
      if (u.Horizontal > 0.5) uv.x = 0.5 - abs(uv.x - 0.5);
      if (u.Vertical > 0.5) uv.y = 0.5 - abs(uv.y - 0.5);
      return uv * sz;
    },
  },
  (o) => ({ Horizontal: o.horizontal === false ? 0 : 1, Vertical: o.vertical ? 1 : 0 }),
);

export const tile = defineEffect(
  "tile",
  {
    uniforms: { Repeat: t.vec2, Offset: t.vec2 },
    distortionEffect(pos, u) {
      const sz = max(rectSize(), vec2(1.0));
      return fract((pos / sz) * max(u.Repeat, vec2(1.0)) + u.Offset) * sz;
    },
  },
  (o) => ({ Repeat: [o.columns ?? 2, o.rows ?? 2], Offset: [o.offsetX ?? 0, o.offsetY ?? 0] }),
);
