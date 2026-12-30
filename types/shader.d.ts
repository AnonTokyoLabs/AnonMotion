declare module "@anonmotion/shader" {
  import type { BaseElementProps, ImageHandle, ShaderHandle } from "anonmotion";

  export interface ShaderFillProps extends BaseElementProps {
    shader: ShaderHandle | ShaderDescriptor;
    uniforms?: Record<string, any>;
    images?: ImageHandle[];
    backdropBlur?: number;
  }
  export function ShaderFill(props: ShaderFillProps): any;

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

  export interface ShaderDescriptor {
    readonly __amShader: true;
    readonly __amEffect?: boolean;
    readonly name: string;
    readonly hlsl: string;
    readonly msl: string;
    readonly glsl: string;
    readonly uniforms: Record<string, any>;
    readonly imageIds?: readonly number[];
    readonly maxOffset?: [number, number];
    padding(dx: number, dy?: number): this;
  }

  export type Float = number;
  export type Int = number;
  export type Uint = number;
  export type Bool = boolean;

  interface VecOps<Self> {
    add(b: Self | Float): Self;
    sub(b: Self | Float): Self;
    mul(b: Self | Float): Self;
    div(b: Self | Float): Self;
    scale(s: Float): Self;
    neg(): Self;
  }

  export interface Vec2 extends VecOps<Vec2> {
    readonly __amVec: 2;
    x: Float; y: Float; r: Float; g: Float; s: Float; t: Float;
    xx: Vec2; xy: Vec2; yx: Vec2; yy: Vec2; rg: Vec2; gr: Vec2; st: Vec2; ts: Vec2;
    mul(b: Vec2 | Float | Mat2): Vec2;
  }

  export interface Vec3 extends VecOps<Vec3> {
    readonly __amVec: 3;
    x: Float; y: Float; z: Float; r: Float; g: Float; b: Float;
    xx: Vec2; yy: Vec2; zz: Vec2; rr: Vec2; gg: Vec2; bb: Vec2;
    xy: Vec2; xz: Vec2; yx: Vec2; yz: Vec2; zx: Vec2; zy: Vec2;
    xxx: Vec3; yyy: Vec3; zzz: Vec3; rrr: Vec3; ggg: Vec3; bbb: Vec3;
    xyz: Vec3; xzy: Vec3; yxz: Vec3; yzx: Vec3; zxy: Vec3; zyx: Vec3;
    rgb: Vec3; rbg: Vec3; grb: Vec3; gbr: Vec3; brg: Vec3; bgr: Vec3;
    mul(b: Vec3 | Float | Mat3): Vec3;
  }

  export interface Vec4 extends VecOps<Vec4> {
    readonly __amVec: 4;
    x: Float; y: Float; z: Float; w: Float;
    r: Float; g: Float; b: Float; a: Float;
    xx: Vec2; yy: Vec2; zz: Vec2; ww: Vec2;
    xy: Vec2; xz: Vec2; xw: Vec2; yz: Vec2; yw: Vec2; zw: Vec2;
    xxx: Vec3; yyy: Vec3; zzz: Vec3; www: Vec3;
    xyz: Vec3; xyw: Vec3; xzw: Vec3; yzw: Vec3; rgb: Vec3; bgr: Vec3;
    xyzw: Vec4; rgba: Vec4; bgra: Vec4;
    mul(b: Vec4 | Float | Mat4): Vec4;
  }

  export type IVec2 = Vec2;
  export type IVec3 = Vec3;
  export type IVec4 = Vec4;
  export type UVec2 = Vec2;
  export type UVec3 = Vec3;
  export type UVec4 = Vec4;
  export interface Mat2 { readonly __amMat: 2; mul(v: Vec2): Vec2; mul(m: Mat2): Mat2; }
  export interface Mat3 { readonly __amMat: 3; mul(v: Vec3): Vec3; mul(m: Mat3): Mat3; }
  export interface Mat4 { readonly __amMat: 4; mul(v: Vec4): Vec4; mul(m: Mat4): Mat4; }
  export type FixedArray<T, _N extends number> = readonly T[];
  export type Vec = Vec2 | Vec3 | Vec4;
  export type NumOrVec = Float | Vec2 | Vec3 | Vec4;
  export type ShaderValue = Float | Int | Uint | Bool | Vec2 | Vec3 | Vec4 | Mat2 | Mat3 | Mat4 | void;

  /** Unified 2D texture/layer/backdrop sampling interface (`layer`, `ctx.backdrop`, `ImageHandle`). */
  export interface Sampler {
    sample(pos: Vec2): Vec4;
    at(pos: Vec2): Vec4;
    readonly size: Vec2;
  }

  /** 3D texture sampling interface (`ctx.map`, captured `ImageHandle`/`Texture` inside 3D shaders). */
  export interface Sampler3D extends Sampler {
    /** Samples in normalized [0, 1] UV coordinates, decoding sRGB -> linear per Texture.colorSpace. */
    sample(uv: Vec2): Vec4;
    /** Samples raw unpremultiplied linear channels without sRGB decode (for height/normal/data maps). */
    sampleRaw(uv: Vec2): Vec4;
    /** Loads exact texel at pixel coordinates (0..size-1). */
    at(px: Vec2): Vec4;
    readonly size: Vec2;
  }

  /** Context passed to 3D `displace(v)` vertex shaders in `shader.material` / `<ShaderMaterial>`. */
  export interface Vertex3DContext {
    readonly localPos: Vec3;
    readonly worldPos: Vec3;
    readonly localNormal: Vec3;
    readonly worldNormal: Vec3;
    readonly uv: Vec2;
    readonly instanceIndex: Int;
    readonly instanceColor: Vec4;
    readonly instanceEmissive: Vec4;
  }

  /** Context passed to 3D `surface(ctx)` fragment shaders in `shader.material` / `<ShaderMaterial>`. */
  export interface Surface3DContext {
    readonly localPos: Vec3;
    readonly worldPos: Vec3;
    readonly localNormal: Vec3;
    readonly worldNormal: Vec3;
    readonly worldTangent: Vec3;
    readonly uv: Vec2;
    readonly viewDir: Vec3;
    readonly cameraPos: Vec3;
    readonly fragCoord: Vec2;
    readonly frontFacing: Bool;
    readonly instanceIndex: Int;
    readonly instanceColor: Vec4;
    readonly instanceEmissive: Vec4;
    readonly map: Sampler3D;
    /** Normalized direction toward the primary directional light (fallback `(0.4, 0.8, 0.5)`). */
    readonly keyLightDir: Vec3;
    /** Linear RGB radiance of the primary directional light (already multiplied by intensity). */
    readonly keyLightColor: Vec3;
    /** Combined linear ambient + hemisphere light at `ctx.worldNormal`. */
    readonly ambientColor: Vec3;
    /** Directional shadow visibility factor [0..1] (lazily evaluated only when accessed). */
    readonly shadow: Float;
    /** Evaluates full scene PBR lighting (Dir/Point/Spot + Shadow + Hemisphere/Ambient + HDRI/Room IBL). */
    pbr(albedo: Vec3, roughness: Float, metalness: Float, normal?: Vec3): Vec3;
    /** Samples diffuse irradiance from the active scene environment (HDRI / Room / Studio). */
    envDiffuse(dir: Vec3): Vec3;
    /** Samples prefiltered specular radiance from the active scene environment. */
    envSpecular(dir: Vec3, roughness: Float): Vec3;
  }

  /** Options for `shader.material(...)` (custom 3D GPU material sharing closure-capture semantics with 2D shaders). */
  export interface Material3DShaderOptions {
    /** Optional world-space vertex displacement (runs in both Forward and Shadow passes). */
    displace?: (v: Vertex3DContext) => Vec3;
    /** Optional surface shading returning straight-alpha Linear HDR `vec4(rgb, alpha)` (>1.0 triggers glow). */
    surface?: (ctx: Surface3DContext) => Vec4;
    // Standard material rasterization & fallback PBR fields (usable directly with displace-only shaders too):
    color?: any;
    emissive?: any;
    emissiveIntensity?: number;
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    envMapIntensity?: number;
    opacity?: number;
    transparent?: boolean;
    alphaTest?: number;
    side?: number;
    blending?: number;
    wireframe?: boolean;
    depthWrite?: boolean;
    depthTest?: boolean;
    flatShading?: boolean;
    toneMapped?: boolean;
    fog?: boolean;
    map?: any;
    normalMap?: any;
    roughnessMap?: any;
    metalnessMap?: any;
    emissiveMap?: any;
    aoMap?: any;
    alphaMap?: any;
  }

  export interface Material3DShaderDescriptor {
    readonly __amMaterial3D: true;
    readonly hlslUniforms?: string;
    readonly hlslDisplace?: string;
    readonly hlslSurface?: string;
  }

  /** Context passed to `shader`, `shader.color`, and `shader.distort` entry points. */
  export interface ShaderContext {
    readonly size: Vec2;
    readonly pixelScale: Float;
    readonly backdrop: Sampler;
    readonly source: Sampler;
    readonly image0: Sampler;
    readonly image1: Sampler;
    readonly image2: Sampler;
    readonly image3: Sampler;
    readonly dst: Vec4;
    readonly instanceIndex: Int;
    instanceData(idx: Int): Float;
  }

  export interface ShaderEntryOptions {
    name?: string;
    maxOffset?: [number, number];
    enabled?: boolean;
  }

  export const shader: {
    (fn: (pos: Vec2, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): ShaderDescriptor;
    color(fn: (pos: Vec2, color: Vec4, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): EffectDescriptor;
    layer(fn: (pos: Vec2, layer: Sampler, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): EffectDescriptor;
    distort(fn: (pos: Vec2, ctx: ShaderContext) => Vec2, opts?: ShaderEntryOptions): EffectDescriptor;
    material(opts: Material3DShaderOptions): Material3DShaderDescriptor;
    material(surface: (ctx: Surface3DContext) => Vec4, opts?: Omit<Material3DShaderOptions, "surface" | "displace">): Material3DShaderDescriptor;
  };

  /** Marks a captured JS value as a compile-time constant (for loop bounds & shader variants). */
  export function comptime<T>(value: T): T;

  export function vec2(x: number, y?: number): Vec2;
  export function vec2(xy: readonly [number, number] | readonly number[]): Vec2;
  export function vec3(x: number, y?: number, z?: number): Vec3;
  export function vec3(xy: Vec2, z: number): Vec3;
  export function vec3(x: number, yz: Vec2): Vec3;
  export function vec3(v: Vec4): Vec3;
  export function vec3(rgb: readonly [number, number, number] | readonly number[]): Vec3;
  export function vec4(x: number, y?: number, z?: number, w?: number): Vec4;
  export function vec4(xyz: Vec3, w: number): Vec4;
  export function vec4(x: number, yzw: Vec3): Vec4;
  export function vec4(xy: Vec2, zw: Vec2): Vec4;
  export function vec4(xy: Vec2, z: number, w: number): Vec4;
  export function vec4(x: number, yz: Vec2, w: number): Vec4;
  export function vec4(x: number, y: number, zw: Vec2): Vec4;
  export function vec4(rgba: readonly [number, number, number, number] | readonly number[]): Vec4;
  export function ivec2(...args: number[]): Vec2;
  export function ivec3(...args: number[]): Vec3;
  export function ivec4(...args: number[]): Vec4;
  export function uvec2(...args: number[]): Vec2;
  export function uvec3(...args: number[]): Vec3;
  export function uvec4(...args: number[]): Vec4;
  export function mat2(...args: (number | Vec2)[]): Mat2;
  export function mat3(...args: (number | Vec3)[]): Mat3;
  export function mat4(...args: (number | Vec4)[]): Mat4;
  export function float(x: number): Float;
  export function int(x: number): Int;
  export function uint(x: number): Uint;

  export function add<T extends NumOrVec>(a: T, b: T | Float): T;
  export function sub<T extends NumOrVec>(a: T, b: T | Float): T;
  export function mul<T extends NumOrVec>(a: T, b: T | Float): T;
  export function div<T extends NumOrVec>(a: T, b: T | Float): T;
  export function scale<T extends NumOrVec>(a: T, s: Float): T;
  export function neg<T extends NumOrVec>(a: T): T;

  type U1 = <T extends NumOrVec>(x: T) => T;
  type B2 = <T extends NumOrVec>(a: T, b: T | Float) => T;
  type B2Same = <T extends NumOrVec>(a: T, b: T) => T;
  export const sin: U1, cos: U1, tan: U1, asin: U1, acos: U1, atan: U1, exp: U1, exp2: U1, log: U1, log2: U1,
    sqrt: U1, inversesqrt: U1, abs: U1, sign: U1, floor: U1, ceil: U1, trunc: U1, fract: U1, saturate: U1, normalize: U1, dfdx: U1, dfdy: U1, fwidth: U1;
  export const atan2: B2Same, pow: B2Same, reflect: B2Same;
  export const min: B2, max: B2;
  export function mod<T extends NumOrVec>(x: T, y: T | Float): T;
  export function clamp<T extends NumOrVec>(x: T, lo: T | Float, hi: T | Float): T;
  export function mix<T extends NumOrVec>(a: T, b: T, t: T | Float): T;
  export function step<T extends NumOrVec>(edge: T | Float, x: T): T;
  export function smoothstep<T extends NumOrVec>(e0: T | Float, e1: T | Float, x: T): T;
  export function length(v: NumOrVec): Float;
  export function distance<T extends NumOrVec>(a: T, b: T): Float;
  export function dot<T extends NumOrVec>(a: T, b: T): Float;
  export function cross(a: Vec3, b: Vec3): Vec3;
  export function refract<T extends NumOrVec>(i: T, n: T, eta: Float): T;
  export function discard(): void;
}
