---
name: anonmotion-shaders
description: Built-in composable GPU effects (@anonmotion/effects, 77 effects) and custom pure-TypeScript GPU shaders (@anonmotion/shader: defineShader, defineShaderFunction, ShaderFill) in AnonMotion. Use whenever applying post-processing effects (glow, shine, vignette, chromaticAberration, glitch, filmBurn, halftone, etc.), chaining effects={[...]}, authoring custom fragment/colorEffect/distortionEffect/layerEffect shaders, or fixing GPU shader compilation issues across Direct3D 11, Metal, OpenGL, and CPU.
license: MIT
metadata:
  anonmotion: "0.1"
---

# Shaders and GPU effects in AnonMotion

AnonMotion executes GPU shaders natively on Metal, Direct3D 11, OpenGL, and
CPU fallback without WebGL. Always check the 77 built-in effects in
`@anonmotion/effects` before writing a custom shader from scratch.

## Where the rest is

| Material | Reached for |
|---|---|
| `references/effects-catalog.md` | complete quick lookup of all 77 built-in GPU effects across 7 categories |
| `../anonmotion-usage/SKILL.md` | `setup(assets)` shader compilation lifecycle and CLI still verification |
| `../anonmotion-visuals/SKILL.md` | `<PixelCanvas shader={...}>`, `glass`, `backdropBlur`, and visual tier selection |
| `docs/shaders/writing-shaders.md`, `docs/shaders/effects.md` | full shader language guide and detailed effect parameter tables |

## Reconcile built-in effects first

1. Check `references/effects-catalog.md`. Built-in effects compile lazily on
   first use and are cached process-wide with zero setup boilerplate.
2. Chain multiple passes in order via `effects={[first, second, third]}` on
   any element or `<Layer>`. Toggle conditionally with `enabled: false` or
   falsy entries (`cond && glow(...)`).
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

Define shaders at module scope with `defineShader({...})` (returns Kage source
string), compile **once** in `setup(assets)` with `assets.shader(SRC)`, and
drive per-frame `uniforms` on `<ShaderFill>`, `<PixelCanvas>`, or `effects`:

```tsx
import { defineComposition, useFrame } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import {
  defineShader, defineShaderFunction, t,
  vec2, vec4, sin, length, smoothstep, rectSize,
  type Vec2, type Float,
} from "@anonmotion/shader";

const sdRing = defineShaderFunction((p: Vec2, r: Float, w: Float): Float => {
  return abs(length(p) - r) - w;
});

const PULSE = defineShader({
  uniforms: { Time: t.float, Radius: t.float },
  helpers: [sdRing],
  fragment(pos, u) {
    const p = pos - rectSize() * 0.5;
    const d = sdRing(p, u.Radius + sin(u.Time * 4.0) * 12.0, 6.0);
    const a = 1.0 - smoothstep(-1.5, 1.5, d);
    return vec4(0.96 * a, 0.45 * a, 0.71 * a, a); // premultiplied RGBA!
  },
});
```

### Picking the right entry point

| Entry point | Signature | Mounted on | Use for |
|---|---|---|---|
| `fragment` | `(pos: Vec2, u, dst?: Vec4) => Vec4` | `<ShaderFill>`, `<PixelCanvas shader>` | Procedural fills, raymarching, backgrounds, custom texture/backdrop shaders |
| `colorEffect` | `(pos: Vec2, color: Vec4, u) => Vec4` | `effects={[...]}` | Per-pixel color math on an element's rendered pixels |
| `distortionEffect` | `(pos: Vec2, u) => Vec2` | `effects={[...]}` | Coordinate remapping (ripples, lens warps, CRT curvature) |
| `layerEffect` | `(pos: Vec2, u) => Vec4` | `effects={[...]}` | Multi-sample filters reading `layerAt(p)` / `layerSample(p)` (blur, bloom, shadows, reveals) |

When attaching a custom `distortionEffect` or `layerEffect` in `effects`:

```tsx
effects={[{ shader: res.myFx, uniforms: { Time: f.seconds }, maxOffset: [20, 20] }]}
```

**Always set `maxOffset: [dx, dy]`** whenever a distortion or layer effect
samples outside the element's bounds — otherwise edges clip abruptly.

## Cross-GPU portability rules (critical)

Generated Kage must compile identically across **Direct3D 11 (FXC)**,
**Metal (MSL)**, **OpenGL (GLSL)**, and **CPU fallback**:

1. **Premultiplied alpha**: `fragment`, `colorEffect`, and `layerEffect`
   receive and must return **premultiplied** RGBA (`rgb * a`). Always
   unpremultiply (`rgb = c.a > 0.0001 ? c.rgb / c.a : vec3(0.0)`) before color
   math and premultiply (`vec4(clamp(rgb, vec3(0.0), vec3(1.0)) * a, a)`) on
   return.
2. **Never combine `discard()` with `backdropSample(pos)`**: FXC/D3D11
   rejects or miscompiles shaders that call `discard()` alongside backdrop
   sampling. Return `vec4(0.0)` instead.
3. **Declare scalar uniforms as `t.float`**: Avoid `t.int` or `t.bool` for
   scalar uniforms; pass flags and counts as `0.0` / `1.0` floats so uniform
   packing stays portable across all backends.
4. **Explicit types on `defineShaderFunction`**: Every parameter and return
   type of a shader helper must be explicitly annotated (`Float`, `Vec2`,
   `Vec3`, `Vec4`, `Mat2`, etc.) so AnonMotion's preprocessor extracts the
   signature before `esbuild` strips TypeScript types.
5. **Avoid Go reserved keywords as identifiers**: Do not name uniforms or
   shader locals `range`, `type`, `map`, `func`, `select`, `chan`, or `len`.
6. **Compile-time constant loop bounds**: Keep `for` loop limits constant
   (e.g. `for (let i = 0; i < 32; i++)`) — never loop up to a uniform value.
7. **Compile once in `setup(assets)`**: Never call `assets.shader(...)` inside
   `render()`.

## Done when

- Built-in `@anonmotion/effects` were checked before writing custom shaders.
- Every custom shader compiles in `setup(assets)`, returns premultiplied
  alpha, uses `t.float` scalar uniforms, sets `maxOffset` where needed, and
  avoids `discard()` with `backdropSample()`.
- At least one frame displaying each shader/effect has been rendered via
  `anonmotion still` (and verified on `-renderer cpu` if targeting headless CI).
