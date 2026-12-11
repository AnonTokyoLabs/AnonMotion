# Shaders and GPU effects in AnonMotion

AnonMotion executes GPU shaders natively on Metal, Direct3D 11, OpenGL, and
CPU fallback. Always check the built-in effects in `@anonmotion/effects` before
writing a custom shader from scratch.

## Discovering exact effects & shader APIs via CLI

Query the virtual stdlib FS directly from the binary:

```sh
anonmotion stdlib types/effects.d.ts      # full list & options of all built-in GPU effects
anonmotion stdlib -search wipe            # search effects or shader helpers by keyword
anonmotion stdlib types/shader.d.ts       # exact shader.*, Sampler, Vec/Mat & math builtins
anonmotion stdlib -ls src/effects         # browse built-in effect implementations in virtual FS
anonmotion stdlib src/effects/blur.ts     # read a built-in effect's TypeScript source
```

## Where the rest is

| Material | Reached for |
|---|---|
| `../SKILL.md` | CLI still verification (`-renderer cpu` / `gpu`) and stdlib virtual FS |
| `visuals.md` | `<PixelCanvas shader={...}>`, `glass`, `backdropBlur`, and visual tiers |
| `../../anonmotion-director/SKILL.md` | engine contract and director's workflow |
| `docs/shaders/writing-shaders.md`, `docs/shaders/effects.md` | deep shader compiler guide and effect notes |

## Reconcile built-in effects first

1. Run `anonmotion stdlib types/effects.d.ts` (or `anonmotion stdlib -search <keyword>`).
   Built-in effects compile lazily on first use and cache process-wide with
   zero `setup()` boilerplate.
2. Chain multiple passes in order via `effects={[first, second, third]}` on
   any element or `<Layer>`. Toggle conditionally with `enabled: false` or
   falsy entries (`cond && glow(...)`).
3. Adjacent `shader.color(...)` passes automatically fuse into a single GPU
   pass at the IR level; full-viewport effects skip unnecessary offscreen
   margin allocation, and `glow` / `lightLeak` use fast separable GPU passes.
4. Write a custom `@anonmotion/shader` only when you need procedural generation
   (`<ShaderFill>` raymarching, aurora/contour fields, custom CRT) or a custom
   distortion/layer filter no built-in effect covers.

## Writing custom TypeScript GPU shaders (`@anonmotion/shader`)

Write shaders inline using `shader(...)`, `shader.color(...)`, `shader.layer(...)`,
or `shader.distort(...)` and pass the descriptor directly to `<ShaderFill>`,
`<PixelCanvas shader={...}>`, or `effect` / `effects={[...]}` — no `setup()`
boilerplate is needed. Captured JS values (`number`, `boolean`, vectors,
matrices, fixed arrays, `ImageHandle`s) automatically lift to GPU uniforms and
texture slots, and compiled templates cache by AST + uniform type signature.

Mark reusable standalone helper functions with `"use gpu";` as their first
statement.

```tsx
import { useFrame } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { shader, vec4, sin, abs, length, smoothstep, type Vec2, type Float } from "@anonmotion/shader";

function sdRing(p: Vec2, r: Float, w: Float): Float {
  "use gpu";
  return abs(length(p) - r) - w;
}

function PulseRing({ radius = 180 }: { radius?: number }) {
  const time = useFrame().seconds;
  const pulse = shader((pos, ctx) => {
    const p = pos.sub(ctx.size.scale(0.5));
    const d = sdRing(p, radius + sin(time * 4.0) * 12.0, 6.0);
    const a = 1.0 - smoothstep(-1.5, 1.5, d);
    return vec4(0.96 * a, 0.45 * a, 0.71 * a, a); // premultiplied RGBA
  });
  return <ShaderFill fill shader={pulse} />;
}
```

### Entry points & padding

- `shader(fn)` → procedural fills & raymarching (`<ShaderFill>`, `<PixelCanvas shader>`)
- `shader.color(fn)` → per-pixel color pass on `effects` (auto-fuses across adjacent passes)
- `shader.distort(fn)` → coordinate remapping on `effects`
- `shader.layer(fn)` → multi-sample filter reading `layer.sample(p)` / `layer.at(p)` on `effects`
- **Chain `.padding(r)` (or `.padding(dx, dy)`)** on `shader.layer(...)` or
  `shader.distort(...)` whenever sampling outside the element's bounds —
  otherwise edges clip abruptly.
- **Hybrid typing**: scalars use native JS `+ - * /`; vectors/matrices use
  methods (`.add`, `.sub`, `.mul`, `.div`, `.scale`, `.neg`) and swizzles
  (`.xy`, `.rgb`). Wrap compile-time constants (like loop counts) in `comptime(val)`.
  Run `anonmotion stdlib types/shader.d.ts` for exact types and math builtins.

## Cross-GPU portability rules (critical)

Generated Kage must compile identically across **Direct3D 11 (FXC)**,
**Metal (MSL)**, **OpenGL (GLSL)**, and **CPU fallback**:

1. **Premultiplied alpha**: `shader`, `shader.color`, and `shader.layer` receive
   and must return **premultiplied** RGBA (`rgb * a`). Always unpremultiply
   (`c.a > 0.0001 ? c.rgb.div(c.a) : vec3(0.0)`) before color math and
   premultiply (`vec4(clamp(rgb, vec3(0.0), vec3(1.0)).scale(a), a)`) on return.
2. **Never combine `discard()` with `ctx.backdrop.sample(pos)`**: FXC/D3D11
   rejects shaders that call `discard()` alongside backdrop sampling. Return
   `vec4(0.0)` instead.
3. **Avoid Go reserved keywords as identifiers**: Do not name locals or
   parameters `range`, `type`, `map`, `func`, `select`, `chan`, or `len`.
4. **Compile-time constant loop bounds**: Keep `for` loop limits constant or
   `comptime(...)` — never loop up to a runtime uniform value.
5. **Reused helper functions need `"use gpu"`**: Standalone functions called
   from shaders must start with `"use gpu";`.
6. **Guard divisions against `NaN`**: Clamp denominators (`max(d, 0.0001)`) so
   a single `NaN` pixel never poisons a downstream blur/glow pass black.

## Done when

- Built-in effects were checked via `anonmotion stdlib types/effects.d.ts` before
  writing custom shaders.
- Every custom shader returns premultiplied alpha, sets `.padding(...)` where
  needed, and obeys all cross-GPU portability rules.
- At least one frame displaying each shader/effect has been rendered via
  `anonmotion still` (and checked with `-renderer cpu` if targeting headless CI).
