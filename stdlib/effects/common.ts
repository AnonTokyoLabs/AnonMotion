// Shared utilities & GPU helpers for @anonmotion/effects.
import {
  comptime, vec2, vec3, vec4, abs, fract, floor, dot, mix, clamp, min,
  type Vec2, type Vec3, type Vec4, type Float,
} from "../shader";

export const comptimeInt = (v: any, fallback: number, lo: number, hi: number): number => {
  const n = typeof v === "number" && isFinite(v) ? Math.round(v) : fallback;
  return comptime(Math.max(lo, Math.min(hi, n)));
};

export interface EffectDescriptor {
  readonly __amEffect: true;
  readonly __amShader?: true;
  readonly name: string;
  readonly hlsl: string;
  readonly msl: string;
  readonly glsl: string;
  readonly uniforms: Record<string, any>;
  readonly maxOffset?: [number, number];
  readonly enabled?: boolean;
  padding?(dx: number, dy?: number): this;
}

export const degDir = (deg: number): Vec2 => {
  const r = (deg * Math.PI) / 180;
  return vec2(Math.cos(r), Math.sin(r));
};

export function parseColorRGBA(input: any, fallback: [number, number, number, number]): Vec4 {
  if (!input) return vec4(fallback);
  if (input.__amVec && Array.isArray(input.v)) return vec4(input.v);
  if (Array.isArray(input) && input.length >= 3) {
    const s = input[0] > 1 || input[1] > 1 || input[2] > 1 ? 1 / 255 : 1;
    return vec4(input[0] * s, input[1] * s, input[2] * s, typeof input[3] === "number" ? input[3] : 1);
  }
  const s = String(input).trim();
  if (s.startsWith("#")) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      const c = (i: number) => parseInt(h[i] + h[i], 16) / 255;
      return vec4(c(0), c(1), c(2), h.length === 4 ? c(3) : 1);
    }
    if (h.length === 6 || h.length === 8) {
      const c = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
      return vec4(c(0), c(2), c(4), h.length === 8 ? c(6) : 1);
    }
  }
  if (s.startsWith("rgb")) {
    const p = s.slice(s.indexOf("(") + 1, s.lastIndexOf(")")).split(",").map((x) => parseFloat(x.trim()));
    if (p.length >= 3 && !isNaN(p[0]) && !isNaN(p[1]) && !isNaN(p[2])) {
      return vec4(p[0] / 255, p[1] / 255, p[2] / 255, p.length >= 4 && !isNaN(p[3]) ? p[3] : 1);
    }
  }
  return vec4(fallback);
}

export const parseColorRGB = (input: any, fallback: [number, number, number]): Vec3 =>
  vec3(parseColorRGBA(input, [fallback[0], fallback[1], fallback[2], 1]));

// Shared pure-TS GPU helpers marked with "use gpu" (automatically traced & deduplicated at compile time).

export function fxLuma(c: Vec3): Float {
  "use gpu";
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

export function fxHash12(p: Vec2): Float {
  "use gpu";
  let q = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  q = q.add(dot(q, q.yzx.add(33.33)));
  return fract((q.x + q.y) * q.z);
}

export function fxHash22(p: Vec2): Vec2 {
  "use gpu";
  let q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973)));
  q = q.add(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
}

export function fxVNoise(p: Vec2): Float {
  "use gpu";
  const i = floor(p);
  let f = fract(p);
  f = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0)));
  return mix(
    mix(fxHash12(i), fxHash12(i.add(vec2(1.0, 0.0))), f.x),
    mix(fxHash12(i.add(vec2(0.0, 1.0))), fxHash12(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  );
}

export function fxFbm(p: Vec2): Float {
  "use gpu";
  let sum = 0.0;
  let amp = 0.5;
  let q = p;
  for (let i = 0; i < 4; i++) {
    sum += amp * fxVNoise(q);
    q = q.mul(2.03).add(vec2(17.1, 31.7));
    amp *= 0.5;
  }
  return sum;
}

export function fxRgb2Hsv(c: Vec3): Vec3 {
  "use gpu";
  const k = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  const p = c.g < c.b ? vec4(c.b, c.g, k.w, k.z) : vec4(c.g, c.b, k.x, k.y);
  const q = c.r < p.x ? vec4(p.x, p.y, p.w, c.r) : vec4(c.r, p.y, p.z, p.x);
  const d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-5)), d / (q.x + 1.0e-5), q.x);
}

export function fxHsv2Rgb(c: Vec3): Vec3 {
  "use gpu";
  const p = abs(fract(vec3(c.x).add(vec3(1.0, 2.0 / 3.0, 1.0 / 3.0))).mul(6.0).sub(3.0));
  return mix(vec3(1.0), clamp(p.sub(1.0), 0.0, 1.0), c.y).mul(c.z);
}

export function fxUnpremul(c: Vec4): Vec3 {
  "use gpu";
  if (c.a <= 0.0001) return vec3(0.0);
  return c.rgb.div(c.a);
}

export function fxPremul(rgb: Vec3, a: Float): Vec4 {
  "use gpu";
  const ca = clamp(a, 0.0, 1.0);
  return vec4(clamp(rgb, 0.0, 1.0).mul(ca), ca);
}
