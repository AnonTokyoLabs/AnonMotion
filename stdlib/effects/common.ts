// Shared utilities & GPU shader helpers for @anonmotion/effects.
import {
  defineShader, defineShaderFunction, type ShaderDefinition,
  vec2, vec3, vec4, abs, fract, floor, dot, mix, clamp, min,
  type Vec2, type Vec3, type Vec4, type Float,
} from "../shader";

export interface EffectDescriptor {
  readonly __amEffect: true;
  readonly name: string;
  readonly kage: string;
  readonly uniforms: Record<string, any>;
  readonly maxOffset?: [number, number];
  readonly enabled?: boolean;
}

const EMPTY: any = Object.freeze({});
export const degDir = (deg: number): [number, number] => { const r = (deg * Math.PI) / 180; return [Math.cos(r), Math.sin(r)]; };

export function defineEffect(
  name: string,
  shader: ShaderDefinition,
  toUniforms: (o: any) => Record<string, any>,
  maxOffset?: [number, number] | ((o: any, u: Record<string, any>) => [number, number] | undefined),
): (opts?: any) => EffectDescriptor {
  let kage: string | null = null;
  return (opts?: any) => {
    const o = opts ?? EMPTY;
    const enabled = o.enabled ?? true;
    const uniforms = toUniforms(o);
    if (enabled && kage === null) kage = defineShader(shader);
    return {
      __amEffect: true, name, kage: enabled ? kage! : "", uniforms,
      maxOffset: typeof maxOffset === "function" ? maxOffset(o, uniforms) : maxOffset, enabled,
    };
  };
}

export function parseColorRGBA(input: any, fallback: [number, number, number, number]): [number, number, number, number] {
  if (!input) return fallback;
  if (Array.isArray(input) && input.length >= 3) {
    const s = input[0] > 1 || input[1] > 1 || input[2] > 1 ? 1 / 255 : 1;
    return [input[0] * s, input[1] * s, input[2] * s, typeof input[3] === "number" ? input[3] : 1];
  }
  const s = String(input).trim();
  if (s.startsWith("#")) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      const c = (i: number) => parseInt(h[i] + h[i], 16) / 255;
      return [c(0), c(1), c(2), h.length === 4 ? c(3) : 1];
    }
    if (h.length === 6 || h.length === 8) {
      const c = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
      return [c(0), c(2), c(4), h.length === 8 ? c(6) : 1];
    }
  }
  if (s.startsWith("rgb")) {
    const p = s.slice(s.indexOf("(") + 1, s.lastIndexOf(")")).split(",").map((x) => parseFloat(x.trim()));
    if (p.length >= 3 && !isNaN(p[0]) && !isNaN(p[1]) && !isNaN(p[2])) {
      return [p[0] / 255, p[1] / 255, p[2] / 255, p.length >= 4 && !isNaN(p[3]) ? p[3] : 1];
    }
  }
  return fallback;
}

export const parseColorRGB = (input: any, fallback: [number, number, number]): [number, number, number] => {
  const c = parseColorRGBA(input, [fallback[0], fallback[1], fallback[2], 1]);
  return [c[0], c[1], c[2]];
};

// Shared strictly-typed GPU helper functions compiled natively in Go.
export const fxLuma = defineShaderFunction((c: Vec3): Float => dot(c, vec3(0.2126, 0.7152, 0.0722)));

export const fxHash12 = defineShaderFunction((p: Vec2): Float => {
  let q = fract(vec3(p.x, p.y, p.x) * 0.1031);
  q += vec3(dot(q, q.yzx + vec3(33.33)));
  return fract((q.x + q.y) * q.z);
});

export const fxHash22 = defineShaderFunction((p: Vec2): Vec2 => {
  let q = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  q += vec3(dot(q, q.yzx + vec3(33.33)));
  return fract((q.xx + q.yz) * q.zy);
});

export const fxVNoise = defineShaderFunction((p: Vec2): Float => {
  const i = floor(p);
  let f = fract(p);
  f = f * f * (vec2(3.0) - f * 2.0);
  return mix(
    mix(fxHash12(i), fxHash12(i + vec2(1.0, 0.0)), f.x),
    mix(fxHash12(i + vec2(0.0, 1.0)), fxHash12(i + vec2(1.0, 1.0)), f.x),
    f.y,
  );
});

export const fxFbm = defineShaderFunction((p: Vec2): Float => {
  let sum = 0.0, amp = 0.5, q = p;
  for (let i = 0; i < 4; i++) {
    sum += amp * fxVNoise(q);
    q = q * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return sum;
});

export const fxRgb2Hsv = defineShaderFunction((c: Vec3): Vec3 => {
  const k = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  const p = c.g < c.b ? vec4(c.b, c.g, k.w, k.z) : vec4(c.g, c.b, k.x, k.y);
  const q = c.r < p.x ? vec4(p.x, p.y, p.w, c.r) : vec4(c.r, p.y, p.z, p.x);
  const d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-5)), d / (q.x + 1.0e-5), q.x);
});

export const fxHsv2Rgb = defineShaderFunction((c: Vec3): Vec3 => {
  const p = abs(fract(vec3(c.x) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - vec3(3.0));
  return mix(vec3(1.0), clamp(p - vec3(1.0), vec3(0.0), vec3(1.0)), c.y) * c.z;
});

export const fxUnpremul = defineShaderFunction((c: Vec4): Vec3 => {
  if (c.a <= 0.0001) return vec3(0.0);
  return c.rgb / c.a;
});

export const fxPremul = defineShaderFunction((rgb: Vec3, a: Float): Vec4 => {
  return vec4(clamp(rgb, vec3(0.0), vec3(1.0)) * a, clamp(a, 0.0, 1.0));
});

export const H_PM = [fxUnpremul, fxPremul];
export const H_LPM = [fxLuma, ...H_PM];
export const H_FBM = [fxHash12, fxVNoise, fxFbm];
export const H_FBM_PM = [...H_FBM, ...H_PM];
export const H_HSV = [...H_PM, fxRgb2Hsv, fxHsv2Rgb];
