// GPU Shader Standard Library ("@anonmotion/shader").
// Runtime exports only construct GPU uniform values (`vec*`, `mat*`, `comptime`) and
// delegate shader compilation/descriptor construction to the Go host (`__am.buildShader`).
declare const globalThis: any;

export type Float = number;
export type Int = number;
export type Uint = number;
export type Bool = boolean;
export type Vec2 = any;
export type Vec3 = any;
export type Vec4 = any;
export type IVec2 = Vec2;
export type IVec3 = Vec3;
export type IVec4 = Vec4;
export type UVec2 = Vec2;
export type UVec3 = Vec3;
export type UVec4 = Vec4;
export type Mat2 = any;
export type Mat3 = any;
export type Mat4 = any;
export type FixedArray<T, _N extends number> = readonly T[];

function flattenNums(args: any[], targetLen: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (typeof a === "number") {
      out.push(a);
    } else if (Array.isArray(a)) {
      for (let j = 0; j < a.length; j++) out.push(Number(a[j]) || 0);
    } else if (a && a.__amVec && Array.isArray(a.v)) {
      for (let j = 0; j < a.v.length; j++) out.push(a.v[j]);
    }
  }
  if (out.length === 1 && targetLen > 1) {
    const s = out[0];
    while (out.length < targetLen) out.push(s);
  }
  while (out.length < targetLen) out.push(0);
  if (out.length > targetLen) out.length = targetLen;
  return out;
}

export const vec2 = (...args: any[]): Vec2 => ({ __amVec: 2, v: flattenNums(args, 2) });
export const vec3 = (...args: any[]): Vec3 => ({ __amVec: 3, v: flattenNums(args, 3) });
export const vec4 = (...args: any[]): Vec4 => ({ __amVec: 4, v: flattenNums(args, 4) });
export const ivec2 = vec2;
export const ivec3 = vec3;
export const ivec4 = vec4;
export const uvec2 = vec2;
export const uvec3 = vec3;
export const uvec4 = vec4;
export const mat2 = (...args: any[]): Mat2 => ({ __amMat: 2, v: flattenNums(args, 4) });
export const mat3 = (...args: any[]): Mat3 => ({ __amMat: 3, v: flattenNums(args, 9) });
export const mat4 = (...args: any[]): Mat4 => ({ __amMat: 4, v: flattenNums(args, 16) });

// Explicit compile-time specialization marker for dynamic loop bounds or shader variants.
export function comptime<T>(value: T): T {
  return { __amComptime: true, v: value } as any;
}

function makeShaderEntry(entryKind: string): any {
  const fn: any = (target: any, opts?: any) => globalThis.__am.buildShader(entryKind, target, opts);
  fn.__ast = (meta: any, opts?: any) => globalThis.__am.buildShader(entryKind, meta, opts);
  return fn;
}

function makeMaterial3DEntry(): any {
  const fn: any = (target: any, opts?: any) => globalThis.__am.buildMaterial3D(target, opts);
  fn.__ast = (meta: any, opts?: any) => globalThis.__am.buildMaterial3D(meta, opts);
  return fn;
}

export const ShaderFill = "ShaderFill";

export const shader: any = Object.assign(makeShaderEntry("Fragment"), {
  color: makeShaderEntry("ColorEffect"),
  layer: makeShaderEntry("LayerEffect"),
  distort: makeShaderEntry("DistortionEffect"),
  material: makeMaterial3DEntry(),
});

// GPU-only built-in stubs (lowered directly to GPU shaders in Go; never executed on CPU).
const gpuStub: any = () => {
  throw new Error("@anonmotion/shader built-ins can only be called inside GPU shaders");
};
export const
  float = gpuStub, int = gpuStub, uint = gpuStub,
  add = gpuStub, sub = gpuStub, mul = gpuStub, div = gpuStub, scale = gpuStub, neg = gpuStub,
  sin = gpuStub, cos = gpuStub, tan = gpuStub, asin = gpuStub, acos = gpuStub, atan = gpuStub, atan2 = gpuStub,
  pow = gpuStub, exp = gpuStub, exp2 = gpuStub, log = gpuStub, log2 = gpuStub, sqrt = gpuStub, inversesqrt = gpuStub,
  abs = gpuStub, sign = gpuStub, floor = gpuStub, ceil = gpuStub, trunc = gpuStub, fract = gpuStub, mod = gpuStub,
  min = gpuStub, max = gpuStub, clamp = gpuStub, saturate = gpuStub, mix = gpuStub, step = gpuStub, smoothstep = gpuStub,
  length = gpuStub, distance = gpuStub, dot = gpuStub, cross = gpuStub, normalize = gpuStub,
  reflect = gpuStub, refract = gpuStub, dfdx = gpuStub, dfdy = gpuStub, fwidth = gpuStub, discard = gpuStub;
