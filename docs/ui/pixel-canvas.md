# Pixel canvas and CRT

`<PixelCanvas>` renders crisp nearest-neighbor pixel buffers scaled cleanly
onto the composition stage — ideal for 8-bit/16-bit pixel art, retro game
scenes, pixel fonts, cellular automata, and software/shader-driven low-res
effects.

## Three ways to drive `<PixelCanvas>`

`<PixelCanvas>` (exported from `@anonmotion/canvas`) supports three mutually
exclusive content sources:

### 1. `PixelContext` drawing callback (`draw`)

The simplest way to draw pixel art sprites, dithering, and pixel text at a
low logical resolution (for example, `320×180` scaled 6× to `1920×1080`):

```tsx
import { useFrame } from "anonmotion";
import { PixelCanvas } from "@anonmotion/canvas";

const HEART = [
  ".RR.RR.",
  "RRRRRRR",
  "RRRRRRR",
  ".RRRRR.",
  "..RRR..",
  "...R...",
];

function RetroScene() {
  const f = useFrame();
  return (
    <PixelCanvas
      fill
      pixelWidth={320}
      pixelHeight={180}
      draw={(px) => {
        px.ditherGrad(0, 0, px.width, px.height, "#0f172a", "#1e1b4b");
        px.rect(0, 148, px.width, 32, "#14532d");
        px.sprite(HEART, { R: "#f43f5e" }, 140, 70 + Math.round(Math.sin(f.seconds * 5) * 6), 3);
        px.text("STAGE 01", 12, 12, "#fde047", 2);
      }}
    />
  );
}
```

#### `PixelContext` methods

| Method | Description |
|---|---|
| `px.width`, `px.height` | Logical pixel dimensions. |
| `px.clear(color)` | Fill the entire pixel buffer. |
| `px.set(x, y, color)` | Plot a single pixel. |
| `px.rect(x, y, w, h, color)` | Fill an axis-aligned pixel rectangle. |
| `px.circle(cx, cy, r, color)` | Fill a midpoint pixel circle. |
| `px.line(x0, y0, x1, y1, color)` | Draw a Bresenham pixel line. |
| `px.ditherGrad(x, y, w, h, colorA, colorB)` | Ordered Bayer-dithered gradient between two colors. |
| `px.sprite(rows, palette, x, y, scale?, flipX?)` | Blit an ASCII-art sprite matrix where `.` or space is transparent. |
| `px.text(str, x, y, color, scale?)` | Draw crisp built-in bitmap pixel text. |

### 2. Raw RGBA buffer (`pixels`)

Pass a lazy `pixels={() => rgba}` callback returning a `Uint8Array` or
`Uint8ClampedArray` of length `pixelWidth * pixelHeight * 4` (RGBA bytes).
Using a callback `() => rgba` instead of computing the array directly in
`render()` lets Pass-1 audio pruning skip generation and Pass-2 prefetch
workers compute frames in parallel across CPU cores:

```tsx
<PixelCanvas
  fill
  pixelWidth={240}
  pixelHeight={135}
  pixels={() => {
    const buf = new Uint8Array(240 * 135 * 4);
    // write RGBA bytes...
    return buf;
  }}
/>
```

### 3. GPU shader mode (`shader` + `uniforms`)

Supply a `ShaderHandle` compiled in `setup(assets)` to evaluate every pixel
on the GPU at the logical pixel grid and upscale with nearest-neighbor
sampling:

```tsx
<PixelCanvas
  fill
  pixelWidth={320}
  pixelHeight={180}
  shader={res.plasmaShader}
  uniforms={{ Time: f.seconds }}
/>
```

## 1-bit CJK and Unicode pixel typography (`rasterizeGlyph`)

`rasterizeGlyph(ch, size?, font?, threshold?)` (exported from
`@anonmotion/layout-utils`) rasterizes any Unicode character —
including CJK ideographs, kana, and symbols — using Go's font engine into a
crisp 1-bit pixel bitmap mask:

```tsx
import { rasterizeGlyph } from "@anonmotion/layout-utils";

const g = rasterizeGlyph("愛", 16, res.pixelFont, 128);
// g = { w, h, adv, minY, maxY, m: Uint8Array }
// pixel (x, y) is lit when g.m[y * g.w + x] !== 0
```

You can stamp `g.m` directly into a `PixelContext` or raw `Uint8Array` buffer
to render authentic pixel-art Japanese/Chinese/Latin titles without shipping
massive bitmap font atlases.

## Combining with CRT and retro effects

Chain `@anonmotion/effects` or a custom CRT curvature / phosphor bloom shader
onto `<PixelCanvas>` or its enclosing `<AbsoluteFill>`:

```tsx
import { scanlines, chromaticAberration, vignette } from "@anonmotion/effects";

<PixelCanvas
  fill
  pixelWidth={320}
  pixelHeight={180}
  draw={(px) => { ... }}
  effects={[
    scanlines({ spacing: 3, opacity: 0.28 }),
    chromaticAberration({ intensity: 2.5, radial: true }),
    vignette({ amount: 0.45, radius: 0.6 }),
  ]}
/>
```

See [`examples/pixel/`](../../examples/pixel/) for a complete 8-bit pixel-art
scene with custom GPU CRT curvature, scanlines, phosphor bloom, and degauss.
