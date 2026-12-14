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
import { useFrame } from "anonmotion";
import { ShaderFill, shader, vec3, vec4, sin, length, smoothstep } from "@anonmotion/shader";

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
| `shader.material(opts)` | `{ displace?: (v: Vertex3DContext) => Vec3, surface?: (ctx: Surface3DContext) => Vec4 }` | `<Mesh material={...} />` | Custom 3D GPU material injected into the hardware PBR/Shadow/IBL/ToneMap pipeline. |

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

`<AbsoluteFill effects={[showOutline && outline(4), brightness({ amount: 1.2 })]}>`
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

## 3D material shaders (`shader.material` & `<ShaderMaterial>`)

3D shaders use the exact same closure-capture rules and `"use gpu"` helpers as 2D shaders — no manual `uniforms` schema required. The 3D engine shell handles vertex layout, instancing, shadow maps, IBL, fog, 4x MSAA, and tone mapping automatically:

```tsx
import { useFrame } from "anonmotion";
import { ThreeCanvas, Mesh, ShaderMaterial, RenderTexture, DoubleSide, AdditiveBlending } from "@anonmotion/three";
import { shader, vec3, vec4, sin, dot, pow, saturate } from "@anonmotion/shader";

function HologramScene({ geo, albedo }) {
  const f = useFrame();
  const tint = vec3(0.22, 0.85, 1.0);

  // 1) Functional form (same ergonomics as 2D shader(...) / shader.color(...))
  const holo = shader.material({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    displace: (v) => v.worldPos.add(v.worldNormal.mul(sin(v.worldPos.y * 8.0 - f.seconds * 5.0) * 0.04)),
    surface: (ctx) => {
      const base = albedo.sample(ctx.uv);
      const fres = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 3.0);
      return vec4(base.rgb.mul(tint).mul(0.4 + 1.8 * fres), saturate(0.25 + fres));
    },
  });

  // 2) Declarative <ShaderMaterial> with built-in scene PBR lighting + <RenderTexture>
  return (
    <ThreeCanvas fill shadows="pcf" environment="room" toneMapping="aces">
      <Mesh geometry={geo} material={holo} />
      <Mesh geometry={geo} position={[2, 0, 0]} castShadow receiveShadow>
        <ShaderMaterial
          surface={(ctx) => vec4(ctx.pbr(ctx.map.sample(ctx.uv).rgb, 0.25, 0.8), 1.0)}
        >
          <RenderTexture attach="map" width={512} height={512}>{/* 2D UI */}</RenderTexture>
        </ShaderMaterial>
      </Mesh>
    </ThreeCanvas>
  );
}
```

Key 3D shader conventions:
- **Minimal built-in materials**: The 3D engine ships only two built-in material pipelines — Unlit (`MeshBasicMaterial`) and Metallic-Roughness PBR with optional Clearcoat (`MeshStandardMaterial` / `MeshPhysicalMaterial`). Stylized looks (cel/toon, anime outlines, holograms, matcaps, Phong) are written directly with `shader.material` or `<ShaderMaterial>`.
- **`displace(v) => Vec3`** returns the displaced world-space position and runs in **both** the Forward Pass and the Shadow Pass. Omitting `surface` lets you combine custom GPU vertex displacement with the built-in PBR pixel shader (`color`, `roughness`, `metalness`, `clearcoat`).
- **`surface(ctx) => Vec4`** returns straight-alpha **Linear HDR** `vec4(rgb, alpha)` (values `> 1.0` bloom naturally with `<AbsoluteFill effects={[glow(...)]}>`). Call `ctx.pbr(albedo, roughness, metalness, normal?)` for full scene PBR, or read `ctx.keyLightDir`, `ctx.keyLightColor`, `ctx.ambientColor`, and `ctx.shadow` for lightweight stylized / cel shading.
- **Textures**: `tex.sample(ctx.uv)` samples normalized `[0, 1]` UVs with automatic unpremultiply + sRGB→Linear decode; use `tex.sampleRaw(uv)` for raw linear data maps (height/normal/mask).

### User-land Toon + BackSide Outline recipe

```tsx
import { Group, Mesh, BackSide } from "@anonmotion/three";
import { shader, vec3, vec4, dot, mix, pow, saturate, smoothstep } from "@anonmotion/shader";

const celMat = shader.material({
  surface: (ctx) => {
    const ndl = dot(ctx.worldNormal, ctx.keyLightDir) * 0.5 + 0.5;
    const band = smoothstep(0.45, 0.55, ndl * ctx.shadow);
    const lit = mix(vec3(0.02, 0.08, 0.65), vec3(0.04, 0.49, 0.94), band)
      .mul(ctx.keyLightColor.mul(0.55).add(ctx.ambientColor).add(0.25));
    const rim = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 3.0);
    return vec4(lit.add(vec3(0.75, 0.92, 1.0).mul(rim * 0.65)), 1.0);
  },
});

const outlineMat = shader.material({
  side: BackSide,
  displace: (v) => v.worldPos.add(v.worldNormal.mul(0.025)),
  surface: () => vec4(0.004, 0.008, 0.02, 1.0),
});

// <Group position={[0, 1, 0]}>
//   <Mesh geometry={geo} castShadow receiveShadow material={celMat} />
//   <Mesh geometry={geo} material={outlineMat} />
// </Group>
```
