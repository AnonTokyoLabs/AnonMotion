# Writing GPU shaders

`@anonmotion/shader` lets you author real GPU shaders directly in TypeScript
with full IDE autocompletion and type checking. At load time, AnonMotion
extracts your shader type annotations and compiles the TypeScript function
body natively in Go into Kage shader IR, which MyGo executes on Metal,
Direct3D 11, OpenGL, and CPU fallback.

## A first shader (`<ShaderFill>`)

Compile the shader once in `setup(assets)` using `assets.shader(defineShader(...))`
and pass per-frame `uniforms` on `<ShaderFill>`:

```tsx
import { defineComposition, useFrame } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { defineShader, t, vec4, sin, rectSize } from "@anonmotion/shader";

const WAVES = defineShader({
  uniforms: { Time: t.float },
  fragment(pos, u) {
    const uv = pos / rectSize();
    const v = 0.5 + 0.5 * sin(uv.x * 12.0 + u.Time * 3.0);
    return vec4(v * 0.2, v * 0.5, 0.9, 1.0);
  },
});

export default defineComposition({
  id: "shader-waves",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 120,
  setup(assets) {
    return { waves: assets.shader(WAVES) };
  },
  render(_props, res) {
    const f = useFrame();
    return <ShaderFill fill shader={res.waves} uniforms={{ Time: f.seconds }} />;
  },
});
```

`defineShader(...)` returns a Kage shader source string. Pass it to
`assets.shader(src)` in `setup(assets)` to compile it once into a reusable
`ShaderHandle`. You can also pass raw Kage source strings directly to
`assets.shader(kage)` or load a file with `assets.shaderFile("./fx.kage")`.

## Entry points

A `ShaderDefinition` specifies exactly one of four GPU entry points:

| Entry point | Signature | Used with | Purpose |
|---|---|---|---|
| `fragment` | `(pos: Vec2, u: Uniforms, dst?: Vec4) => Vec4` | `<ShaderFill>`, `<PixelCanvas shader={...}>` | Computes the premultiplied RGBA color of every pixel in a rectangle. |
| `colorEffect` | `(pos: Vec2, color: Vec4, u: Uniforms) => Vec4` | `effects={[...]}` | Transforms each pixel's premultiplied `color` independently (color grading, tint, inversion). |
| `distortionEffect` | `(pos: Vec2, u: Uniforms) => Vec2` | `effects={[...]}` | Returns the source coordinate to sample for pixel `pos` (waves, fisheye, ripples, pixelation). |
| `layerEffect` | `(pos: Vec2, u: Uniforms) => Vec4` | `effects={[...]}` | Samples any pixels of the element via `layerAt(p)` / `layerSample(p)` (blur, glow, shadows, chromatic aberration, reveals). |

Shorthand: passing a single function `defineShader((pos, u) => ...)` is
equivalent to `{ fragment: (pos, u) => ... }`.

### Using custom shaders as element effects

Attach a compiled `colorEffect`, `distortionEffect`, or `layerEffect` shader
directly to any element via `effect` or `effects`:

```tsx
<Layer
  effects={[
    {
      shader: res.customRipple,
      uniforms: { Time: f.seconds, Amp: 12.0 },
      maxOffset: [16, 16], // padding in DIPs for distortion/blur samples outside bounds
    },
  ]}
>
  <Hero />
</Layer>
```

For `distortionEffect` and `layerEffect` shaders that read pixels outside
the element's original box (such as blur, glow, or displacement), set
`maxOffset: [dx, dy]` so MyGo expands the offscreen render target bounds
accordingly.

## Uniforms and constants

Declare uniform types with `t.*` tokens (or equivalent string names):

| Token | TypeScript type | JS uniform value |
|---|---|---|
| `t.float` | `Float` | `number` |
| `t.int`, `t.uint` | `Int`, `Uint` | `number` |
| `t.bool` | `Bool` | `boolean` |
| `t.vec2`, `t.vec3`, `t.vec4` | `Vec2`, `Vec3`, `Vec4` | `[x, y]`, `[x, y, z]`, `[x, y, z, w]` |
| `t.ivec2`..`t.ivec4`, `t.uvec2`..`t.uvec4` | `IVec*`, `UVec*` | integer tuple |
| `t.mat2`, `t.mat3`, `t.mat4` | `Mat2`, `Mat3`, `Mat4` | column-major float array |
| `t.array(elem, length)` | `readonly T[]` | flat fixed-length array |

Compile-time scalar constants can be declared in `consts: { PI: 3.14159265, STEPS: 32 }`.

## Reusable shader helpers (`defineShaderFunction`)

Define typed GPU helper functions with `defineShaderFunction` and register
them in `helpers`:

```tsx
import {
  defineShader,
  defineShaderFunction,
  t,
  vec2,
  vec4,
  length,
  smoothstep,
  rectSize,
  type Vec2,
  type Float,
} from "@anonmotion/shader";

const sdCircle = defineShaderFunction((p: Vec2, r: Float): Float => {
  return length(p) - r;
});

const CIRCLE = defineShader({
  uniforms: { Radius: t.float },
  helpers: [sdCircle],
  fragment(pos, u) {
    const p = pos - rectSize() * 0.5;
    const d = sdCircle(p, u.Radius);
    const a = 1.0 - smoothstep(-1.0, 1.0, d);
    return vec4(0.95 * a, 0.45 * a, 0.71 * a, a);
  },
});
```

- Every parameter and the return type of `defineShaderFunction` must have an
  explicit shader type annotation (`Float`, `Int`, `Uint`, `Bool`, `Vec2`,
  `Vec3`, `Vec4`, `Mat2`, `Mat3`, `Mat4`).
- `helpers` accepts either an array of named helper constants (`[sdCircle]`)
  or an explicit map (`{ sdCircle }`).

## Built-in GPU functions

Imported from `@anonmotion/shader`:

- **Constructors & casts**: `vec2`, `vec3`, `vec4`, `ivec2`, `ivec3`,
  `ivec4`, `mat2`, `mat3`, `mat4`, `float`, `int`, `uint`
- **Trigonometry & math**: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`,
  `atan2`, `pow`, `exp`, `exp2`, `log`, `log2`, `sqrt`, `inversesqrt`, `abs`,
  `sign`, `floor`, `ceil`, `trunc`, `fract`, `mod`, `min`, `max`, `clamp`,
  `mix`, `step`, `smoothstep` (`Math.sin`, `Math.PI`, etc. are also lowered
  automatically)
- **Vector & derivatives**: `length`, `distance`, `dot`, `cross`,
  `normalize`, `reflect`, `refract`, `dfdx`, `dfdy`, `fwidth`
- **Geometry & instancing**: `rectSize()`, `pixelScale()`,
  `instanceData(idx)`, `instanceIndex()`
- **Sampling images, layers, and backdrop**:
  - `image0At(p)` / `image0Sample(p)` / `image0Size()` (and `image1*`,
    `image2*`, `image3*` corresponding to `<ShaderFill images={[img0, ...]} />`)
  - `layerAt(p)` / `layerSample(p)` (inside `layerEffect`; `*At` is nearest,
    `*Sample` is bilinear)
  - `backdropAt(p)` / `backdropSample(p)` (samples content painted behind
    `<ShaderFill>`)
- **Control**: `discard()` (see portability rules below)

### Supported TypeScript subset

Inside shader functions you can use `const`/`let`, arithmetic/boolean
operators, vector swizzles (`.xy`, `.rgb`, `.yzx`, etc.), ternary `?:`,
`if`/`else`, `for`, `while`, `break`, `continue`, `return`, fixed-size numeric
array literals (`[1.0, 2.0, 3.0]`), `**` (lowered to `pow`), and `%` on
floats (lowered to `mod`).

## Premultiplied alpha and cross-GPU portability rules

Keep these invariants in mind so shaders compile cleanly and look identical
across Direct3D 11 (FXC), Metal (MSL), OpenGL (GLSL), and CPU fallback:

1. **Premultiplied alpha**: `Fragment`, `ColorEffect`, and `LayerEffect`
   receive and return **premultiplied** RGBA (`rgb` multiplied by `a`).
   Always unpremultiply before color math (`rgb = c.rgb / max(c.a, 0.0001)`)
   and premultiply again on return (`vec4(rgb * a, a)`).
2. **Never combine `discard()` with `backdropSample(pos)`**: on Direct3D 11
   FXC and certain drivers, combining `discard()` with backdrop sampling
   causes validation errors. Return `vec4(0.0)` instead when alpha is zero.
3. **Prefer `t.float` for scalar uniforms**: declare numeric scalar uniforms
   (including boolean-like flags or counts) as `t.float` to stay portable
   across Kage's uniform packing on all backends.
4. **Avoid Go reserved words as identifiers**: while the compiler rewrites
   common Go keywords safely, using clear names like `amount`, `phase`,
   `radius`, and `uv` instead of `range`, `type`, or `map` keeps generated
   Kage easy to read when debugging.
5. **Constant loop bounds**: keep `for` loop iteration counts bounded by
   compile-time constants so FXC/Metal can unroll or validate loops cleanly.
