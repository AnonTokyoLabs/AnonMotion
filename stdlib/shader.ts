// Pure-TypeScript GPU Shader Standard Library ("anonmotion/shader", "anon:shader").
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
export type UniformSpec = string | { readonly __amShaderType: string };
export type ShaderDefinition = Record<string, any>;

const tok = (kageType: string) => ({ __amShaderType: kageType });
export const t = {
  float: tok("float"), int: tok("int"), uint: tok("uint"), bool: tok("bool"),
  vec2: tok("vec2"), vec3: tok("vec3"), vec4: tok("vec4"),
  ivec2: tok("ivec2"), ivec3: tok("ivec3"), ivec4: tok("ivec4"),
  uvec2: tok("uvec2"), uvec3: tok("uvec3"), uvec4: tok("uvec4"),
  mat2: tok("mat2"), mat3: tok("mat3"), mat4: tok("mat4"),
  array: (elem: any, length: number) => ({ __amShaderType: `[${Math.max(1, Math.round(length))}]${elem.__amShaderType}` }),
};

// Compile-time GPU built-in placeholders (compiled natively by Go into Kage IR).
const stub: any = () => 0;
export const
  vec2 = stub, vec3 = stub, vec4 = stub, ivec2 = stub, ivec3 = stub, ivec4 = stub,
  mat2 = stub, mat3 = stub, mat4 = stub, float = stub, int = stub, uint = stub,
  sin = stub, cos = stub, tan = stub, asin = stub, acos = stub, atan = stub, atan2 = stub,
  pow = stub, exp = stub, exp2 = stub, log = stub, log2 = stub, sqrt = stub, inversesqrt = stub,
  abs = stub, sign = stub, floor = stub, ceil = stub, trunc = stub, fract = stub, mod = stub,
  min = stub, max = stub, clamp = stub, mix = stub, step = stub, smoothstep = stub,
  length = stub, distance = stub, dot = stub, cross = stub, normalize = stub,
  reflect = stub, refract = stub, dfdx = stub, dfdy = stub, fwidth = stub, discard = stub,
  rectSize = stub, pixelScale = stub, instanceData = stub, instanceIndex = stub,
  image0At = stub, image0Sample = stub, image0Size = stub,
  image1At = stub, image1Sample = stub, image1Size = stub,
  image2At = stub, image2Sample = stub, image2Size = stub,
  image3At = stub, image3Sample = stub, image3Size = stub,
  layerAt = stub, layerSample = stub, backdropAt = stub, backdropSample = stub;

function shaderFunctionBase(_impl: any): any {
  throw new Error("defineShaderFunction() requires TypeScript (.ts/.tsx) compilation with explicit shader type annotations, e.g. defineShaderFunction((p: Vec2, r: Float): Float => ...)");
}

export const defineShaderFunction = Object.assign(shaderFunctionBase, {
  __compiled(helperName: string, returns: string, params: [string, string][], impl: Function): any {
    return Object.assign(impl, {
      __amShaderHelper: true as const,
      helperName: helperName || impl.name || "",
      returns: returns || "",
      params: params || [],
      fn: impl,
    });
  },
});

export const defineShaderFuntion = defineShaderFunction;

const ENTRY_KINDS: [string, string][] = [
  ["fragment", "Fragment"],
  ["colorEffect", "ColorEffect"],
  ["distortionEffect", "DistortionEffect"],
  ["layerEffect", "LayerEffect"],
];

function compileDef(defOrFn: ShaderDefinition | Function, inferredUniforms?: [string, string][]): string {
  const def: ShaderDefinition = typeof defOrFn === "function" ? { fragment: defOrFn } : defOrFn;
  const entry = ENTRY_KINDS.find(([k]) => def[k]);
  if (!entry) throw new Error("defineShader: definition requires fragment, colorEffect, distortionEffect, or layerEffect");

  const uniforms: Record<string, string> = {};
  const uniformOrder: string[] = [];
  if (def.uniforms) {
    for (const [k, v] of Object.entries(def.uniforms)) {
      const ty = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as any).__amShaderType === "string" ? (v as any).__amShaderType : "";
      if (!ty) throw new Error("defineShader: invalid uniform type specification");
      uniforms[k] = ty;
      uniformOrder.push(k);
    }
  } else if (inferredUniforms?.length) {
    for (const [k, v] of inferredUniforms) { uniforms[k] = v; uniformOrder.push(k); }
  }

  const helpers: any[] = [];
  if (def.helpers) {
    const entries: [string, any][] = Array.isArray(def.helpers)
      ? def.helpers.map((h) => [h?.helperName || "", h])
      : Object.entries(def.helpers);
    for (const [name, h] of entries) {
      if (!h || !h.__amShaderHelper) throw new Error(`defineShader: helper "${name}" must be created with defineShaderFunction(...)`);
      if (!name) throw new Error("defineShader: anonymous helper in helpers[] must be assigned to a const/function name or passed in helpers: { name: fn }");
      helpers.push({ name, params: h.params || [], returns: h.returns || "", source: Function.prototype.toString.call(h.fn) });
    }
  }

  return globalThis.__am.compileTSShader({
    entryKind: entry[1],
    entrySource: Function.prototype.toString.call(def[entry[0]]),
    uniforms, uniformOrder,
    consts: def.consts || {},
    constOrder: def.consts ? Object.keys(def.consts) : [],
    helpers,
  });
}

export const defineShader = Object.assign((defOrFn: ShaderDefinition | Function): string => compileDef(defOrFn), {
  __compiled: (inferredUniforms: [string, string][], defOrFn: ShaderDefinition | Function): string => compileDef(defOrFn, inferredUniforms),
});
