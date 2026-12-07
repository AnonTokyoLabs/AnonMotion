# Writing GPU shaders

`@anonmotion/shader` lets you author real GPU shaders directly in TypeScript
with strict `tsc` type checking, zero uniform boilerplate, and automatic
closure capture. AnonMotion compiles your TypeScript shader functions directly
in pure Go to run natively on Metal, Direct3D 11, OpenGL, and CPU fallback.

## A first shader (`<ShaderFill>`)

Write `shader((pos, ctx) => ...)` directly inside your component. Local JS
variables (`time`, `clamped`, `vec3(...)`, `ImageHandle`) are automatically
lifted into GPU uniforms — the shader compiles **once** and only updates
uniform values each frame:

```tsx
import { defineComposition, useFrame } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { shader, vec3, vec4, sin, length, smoothstep } from "@anonmotion/shader";

function GlowCard({ intensity }: { intensity: number }) {
  const f = useFrame();
  const clamped = Math.max(0, Math.min(1, intensity));
  const tint = vec3(1.0, 0.4, 0.6);

  const bg = shader((pos, ctx) => {
    const uv = pos.div(ctx.size);
    const d = length(uv.sub(0.5));
    const pulse = 0.8 + 0.2 * sin(f.seconds * 4.0);
    const a = smoothstep(0.5, 0.0, d) * clamped * pulse;
    return vec4(tint.mul(a), a);
  });

  return <ShaderFill fill shader={bg} />;
}
```

## Entry points

Import the single `shader` namespace from `@anonmotion/shader`:

| Entry point | Signature | Used with | Purpose |
|---|---|---|---|
| `shader(fn)` | `(pos: Vec2, ctx: ShaderContext) => Vec4` | `<ShaderFill shader={...} />` | Computes premultiplied RGBA for every pixel in a rectangle. |
| `shader.color(fn)` | `(pos: Vec2, color: Vec4, ctx: ShaderContext) => Vec4` | `effects={[...]}` | Per-pixel color transform; automatically fused with adjacent effects. |
| `shader.layer(fn)` | `(pos: Vec2, layer: Sampler) => Vec4` | `effects={[...]}` | Samples any pixels of the element via `layer.sample(pos)` / `layer.at(pos)` / `layer.size`. |
| `shader.distort(fn)` | `(pos: Vec2, ctx: ShaderContext) => Vec2` | `effects={[...]}` | Returns the source coordinate to sample for pixel `pos`. |

### Padding for out-of-bounds sampling (`.padding(...)`)

When a `shader.layer` or `shader.distort` effect reads pixels outside the
element's original bounding box (outline, blur, drop shadow, glow, wave),
chain `.padding(r)` (or `.padding(dx, dy)`) so MyGo expands the offscreen
render target accordingly:

```tsx
import { shader, vec2, vec4, max, clamp } from "@anonmotion/shader";

const OUTLINE_DIRS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return vec2(Math.cos(a), Math.sin(a));
});

export function outline(width = 4, color = vec4(1, 1, 1, 1)) {
  return shader.layer((pos, layer) => {
    const src = layer.sample(pos);
    if (src.a >= 0.996) return src;
    let maxA = src.a;
    for (let i = 0; i < OUTLINE_DIRS.length; i++) {
      maxA = max(maxA, layer.sample(pos.add(OUTLINE_DIRS[i].mul(width))).a);
    }
    const ring = clamp(maxA - src.a, 0.0, 1.0) * color.a;
    return src.add(vec4(color.rgb.mul(ring), ring).mul(1.0 - src.a));
  }).padding(width + 2);
}
```

`<Layer effects={[showOutline && outline(4), brightness({ amount: 1.2 })]}>`
automatically ignores `null`, `false`, and `undefined` entries.

## Hybrid typing: scalar operators + vector methods

- **Scalars (`Float`, `Int`, `Uint`)** are standard TypeScript `number`s — use
  native `+`, `-`, `*`, `/`, `<`, `>`, `Math.PI`, etc.
- **Vectors (`Vec2`, `Vec3`, `Vec4`) and matrices (`Mat2`, `Mat3`, `Mat4`)**
  are strictly typed interfaces (not `number`) with `.add()`, `.sub()`,
  `.mul()`, `.div()`, `.scale()`, `.neg()` and swizzles (`.xy`, `.rgb`,
  `.yzx`, ...). This gives 100% real `tsc` dimension checking with zero
  compiler plugins: `vec2(1, 2).add(vec3(1, 2, 3))` fails immediately in your
  IDE.
- Scalar arguments broadcast automatically: `uv.sub(0.5)`, `max(ctx.size, 1.0)`,
  and `clamp(rgb, 0.0, 1.0)`.

## Reusable GPU helpers (`"use gpu"`)

Mark any plain TypeScript function (function declaration or arrow function)
with `"use gpu";` as its first statement — no wrapper function and no manual
`helpers: [...]` list required. Helpers are traced recursively across files
and monomorphized per call site, including **`Sampler` polymorphism**:

```tsx
import { shader, vec2, vec4, float, cos, sin, max, type Sampler, type Vec2, type Float, type Vec4 } from "@anonmotion/shader";

// Works on `layer`, `ctx.backdrop`, and captured `ImageHandle`s!
export function ringBlur(src: Sampler, pos: Vec2, r: Float): Vec4 {
  "use gpu";
  if (r <= 0.15) return src.sample(pos);
  let acc = src.sample(pos).mul(0.2);
  let wSum = 0.2;
  for (let ring = 1; ring <= 2; ring++) {
    const rad = r * (float(ring) * 0.5);
    for (let k = 0; k < 8; k++) {
      const ang = float(k) * 0.78539816;
      acc = acc.add(src.sample(pos.add(vec2(cos(ang), sin(ang)).mul(rad))).mul(0.05));
      wSum += 0.05;
    }
  }
  return acc.div(max(wSum, 0.001));
}

// Blur a layer:
const blurLayer = shader.layer((pos, layer) => ringBlur(layer, pos, 8)).padding(8);

// Blur the backdrop behind a <ShaderFill>:
const frosted = shader((pos, ctx) => ringBlur(ctx.backdrop, pos, 12));
```

## Sampling images & backdrop (`Sampler`)

`layer`, `ctx.backdrop`, and `ImageHandle` (from `assets.image(...)`) all
implement the same `Sampler` interface (`sample(pos)`, `at(pos)`, `size`):

```tsx
const blend = shader((pos, ctx) => {
  const uv = pos.div(ctx.size);
  // Captured ImageHandles auto-bind to image0..image3 (no images={[...]} prop needed!)
  const a = res.photoA.sample(uv.mul(res.photoA.size));
  const b = res.photoB.sample(uv.mul(res.photoB.size));
  return mix(a, b, progress);
});
```

## Auto-uniforms vs compile-time constants (`comptime`)

- **Local variables** captured inside a component/effect function become
  **uniforms** automatically (compiled once, updated every frame with zero
  recompilation).
- **Module-level `const`** values (numbers, vectors, arrays like `OUTLINE_DIRS`)
  and explicit **`comptime(n)`** values are folded at compile time — use them
  for `for` loop bounds so Direct3D 11 FXC can unroll loops cleanly.

## Premultiplied alpha and cross-GPU portability rules

1. **Premultiplied alpha**: `shader`, `shader.color`, and `shader.layer`
   receive and return premultiplied RGBA. Use `fxUnpremul` / `fxPremul` before
   and after color math.
2. **Never combine `discard()` with `ctx.backdrop` sampling**: rejected at
   compile time for Direct3D 11 FXC portability; return `vec4(0.0)` instead.
3. **Constant loop bounds**: keep `for` loop bounds as literals, top-level
   `const`s, or `comptime(n)`.
4. **Raw Kage shaders**: you can still load raw Kage source strings or `.kage`
   files directly via `assets.shader(kageSource)` or `assets.shaderFile(path)`.
