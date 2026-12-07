---
name: anonmotion-shaders
description: Built-in composable GPU effects (@anonmotion/effects, 77 effects) and custom pure-TypeScript GPU shaders (@anonmotion/shader: shader, shader.color, shader.layer, shader.distort, "use gpu" helpers, Sampler, ShaderFill) in AnonMotion. Use whenever applying post-processing effects (glow, shine, vignette, chromaticAberration, glitch, filmBurn, halftone, etc.), chaining effects={[...]}, authoring custom fragment/color/layer/distortion shaders, or fixing GPU shader compilation issues across Direct3D 11, Metal, OpenGL, and CPU.
license: MIT
metadata:
  anonmotion: "0.2"
---

# Shaders and GPU effects in AnonMotion

AnonMotion executes GPU shaders natively on Metal, Direct3D 11, OpenGL, and
CPU fallback without WebGL. Always check the 77 built-in effects in
`@anonmotion/effects` before writing a custom shader from scratch.

## Where the rest is

| Material | Reached for |
|---|---|
| `references/effects-catalog.md` | complete quick lookup of all 77 built-in GPU effects across 7 categories |
| `../anonmotion-usage/SKILL.md` | composition lifecycle and CLI still verification |
| `../anonmotion-visuals/SKILL.md` | `<PixelCanvas shader={...}>`, `glass`, `backdropBlur`, and visual tier selection |
| `docs/shaders/writing-shaders.md`, `docs/shaders/effects.md` | full shader language guide and detailed effect parameter tables |

## Reconcile built-in effects first

1. Check `references/effects-catalog.md`. Built-in effects compile lazily on
   first use and are cached process-wide with zero setup boilerplate.
2. Chain multiple passes in order via `effects={[first, second, third]}` on
   any element or `<Layer>`. Toggle conditionally with `enabled: false` or
   falsy entries (`cond && glow(...)`). Adjacent `shader.color(...)` passes
   automatically fuse into a single GPU pass at the IR level.
3. Write a custom `@anonmotion/shader` only when you need procedural
   generation (`<ShaderFill>` raymarching, aurora fields, custom CRT) or a
   custom distortion/layer pass no built-in effect covers.

```tsx
import { Layer } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";
import { glow, shine, chromaticAberration, vignette } from "@anonmotion/effects";

<Layer effects={[chromaticAberration({ intensity: 2.5, radial: true }), vignette({ amount: 0.35 })]}>
  <Text
    fontSize={84}
    bold
    color="#f8fafc"
    effects={[
      glow({ radius: 16, intensity: 0.45, threshold: 0.5, color: "#f472b6" }),
      shine({ progress: f.progress, width: 0.2, intensity: 0.8 }),
    ]}
  >
    ANON MOTION
  </Text>
</Layer>
```

## Writing custom TypeScript GPU shaders (`@anonmotion/shader`)

Write GPU shaders inline with `shader(...)`, `shader.color(...)`,
`shader.layer(...)`, or `shader.distort(...)` and pass the returned descriptor
directly to `<ShaderFill shader={...} />`, `<PixelCanvas shader={...} />`, or
`effect={...}` / `effects={[...]}`. No `setup(assets)` boilerplate is needed —
captured JS values (`number`, `boolean`, `vec2/3/4`, `mat2/3/4`, fixed arrays,
`ImageHandle`s) are automatically lifted to GPU uniforms and image slots, and
compiled templates are cached by AST + uniform type signature!

Mark reusable standalone helper functions with `"use gpu";` as their first
statement.

```tsx
import { useFrame } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import {
  shader,
  vec2, vec4, sin, abs, length, smoothstep,
  type Vec2, type Float,
} from "@anonmotion/shader";

function sdRing(p: Vec2, r: Float, w: Float): Float {
  "use gpu";
  return abs(length(p) - r) - w;
}

function PulseRing({ radius = 180 }: { radius?: number }) {
  const f = useFrame();
  const time = f.seconds;

  const pulse = shader((pos, ctx) => {
    const p = pos.sub(ctx.size.scale(0.5));
    const d = sdRing(p, radius + sin(time * 4.0) * 12.0, 6.0);
    const a = 1.0 - smoothstep(-1.5, 1.5, d);
    return vec4(0.96 * a, 0.45 * a, 0.71 * a, a); // premultiplied RGBA!
  });

  return <ShaderFill fill shader={pulse} />;
}
```

### Picking the right entry point

| Entry point | Signature | Mounted on | Use for |
|---|---|---|---|
| `shader(fn)` | `(pos: Vec2, ctx: ShaderContext) => Vec4` | `<ShaderFill>`, `<PixelCanvas shader>` | Procedural fills, raymarching, backgrounds, custom texture/backdrop shaders |
| `shader.color(fn)` | `(pos: Vec2, color: Vec4, ctx: ShaderContext) => Vec4` | `effect` / `effects={[...]}` | Per-pixel color math on an element's rendered pixels (auto-fuses across adjacent passes) |
| `shader.distort(fn)` | `(pos: Vec2, ctx: ShaderContext) => Vec2` | `effect` / `effects={[...]}` | Coordinate remapping (ripples, lens warps, CRT curvature) |
| `shader.layer(fn)` | `(pos: Vec2, layer: Sampler, ctx: ShaderContext) => Vec4` | `effect` / `effects={[...]}` | Multi-sample filters reading `layer.sample(p)` / `layer.at(p)` (blur, bloom, shadows, reveals) |

Chain `.padding(r)` or `.padding(dx, dy)` on `shader.layer(...)` or
`shader.distort(...)` whenever the shader samples outside the element's bounds —
otherwise edges clip abruptly:

```tsx
const myBlur = shader
  .layer((pos, layer) => {
    const c = layer.sample(pos);
    const r = layer.sample(pos.add(vec2(8.0, 0.0)));
    return c.add(r).scale(0.5);
  })
  .padding(10);
```

### Hybrid typing & unified `Sampler`

- **Scalars (`Float`, `Int`, `Uint`)** are standard TypeScript `number`s and use
  native `+`, `-`, `*`, `/` operators.
- **Vectors (`Vec2`, `Vec3`, `Vec4`) and matrices (`Mat2`, `Mat3`, `Mat4`)** are
  strictly typed objects (not `number`) and use `.add(b)`, `.sub(b)`, `.mul(b)`,
  `.div(b)`, `.scale(s)`, `.neg()`, plus swizzles (`.xy`, `.rgb`, `.yzx`, etc.).
- **Unified `Sampler`**: `layer`, `ctx.backdrop`, `ctx.source`, `ctx.image0..3`,
  and any closure-captured `ImageHandle` all implement `Sampler`:
  - `s.sample(pos)` — bilinear filtered sample (`Vec4`, premultiplied RGBA)
  - `s.at(pos)` — nearest texel sample (`Vec4`)
  - `s.size` — texture / layer dimensions in pixels (`Vec2`)
- **`comptime(val)`**: wraps a captured JS value as a compile-time constant
  (ideal for fixed loop counts like `const taps = comptime(8);`).

## Cross-GPU portability rules (critical)

Generated Kage must compile identically across **Direct3D 11 (FXC)**,
**Metal (MSL)**, **OpenGL (GLSL)**, and **CPU fallback**:

1. **Premultiplied alpha**: `shader`, `shader.color`, and `shader.layer` receive
   and must return **premultiplied** RGBA (`rgb * a`). Always unpremultiply
   (`rgb = c.a > 0.0001 ? c.rgb.div(c.a) : vec3(0.0)`) before color math and
   premultiply (`vec4(clamp(rgb, vec3(0.0), vec3(1.0)).scale(a), a)`) on return.
2. **Never combine `discard()` with `ctx.backdrop.sample(pos)`**: FXC/D3D11
   rejects or miscompiles shaders that call `discard()` alongside backdrop
   sampling (validated at compile time). Return `vec4(0.0)` instead.
3. **Avoid Go reserved keywords as identifiers**: Do not name locals or
   parameters `range`, `type`, `map`, `func`, `select`, `chan`, or `len`.
4. **Compile-time constant loop bounds**: Keep `for` loop limits constant or
   `comptime(...)` — never loop up to a runtime uniform value.
5. **Reused helper functions need `"use gpu"`**: Standalone functions called
   from shaders must start with `"use gpu";`. Inline `shader.*(...)` callbacks
   are detected automatically without needing the directive.
6. **Zero per-frame recompilation**: Captured JS values become Kage uniforms
   automatically, so creating `shader(...)` inside `render()` reuses the cached
   compiled shader template across frames as long as uniform types (and any
   `comptime(...)` values) stay constant.

## Done when

- Built-in `@anonmotion/effects` were checked before writing custom shaders.
- Every custom shader uses `shader` / `shader.color` / `shader.layer` /
  `shader.distort` (with `"use gpu"` on standalone helpers), returns
  premultiplied alpha, sets `.padding(...)` where needed, and avoids `discard()`
  with `ctx.backdrop`.
- At least one frame displaying each shader/effect has been rendered via
  `anonmotion still` (and verified on `-renderer cpu` if targeting headless CI).
