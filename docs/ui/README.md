# Visual primitives and UI

AnonMotion organizes rendering into five visual tiers so every scene uses
the cleanest and fastest primitive for the job:

| Tier | Primitives | Best for |
|---|---|---|
| **Tier 0 · Native UI & Liquid Glass** | `Column`, `Row`, `Box`, `Spacer`, `Text`, `Image`, `Video`, `Gif`, `Switch`, `Slider`, `Progress`, `Badge`, `Button`, `PrimaryButton`, `glass`, `backdropBlur` | Title cards, typography, product demos, dashboards, glassmorphic cards, native control animations. |
| **Tier 1 · Vector & Canvas 2D** | `<Canvas>`, `<Canvas mode="2d">`, `Path2D`, `createVirtualCanvas`, `<Path>`, `<Lottie>`, `@anonmotion/shapes`, `@anonmotion/paths` | Motion graphics, generative diagrams, charts, flat-vector / line-art / cel-boil / isometric scenes, trimmed SVG strokes. |
| **Tier 2 · Pixel Art & CRT** | `<PixelCanvas>`, `PixelContext`, `rasterizeGlyph` | Retro 8-bit/16-bit scenes, crisp integer-scaled pixel art, pixel sprites and CJK pixel typography, CRT monitors. |
| **Tier 3 · Custom GPU Shaders** | `shader`, `shader.color`, `shader.layer`, `shader.distort`, `"use gpu"`, `<ShaderFill>`, shader-backed `<PixelCanvas>` | Raymarching, fluid/aurora backgrounds, procedural lighting, custom distortions, CRT curvature and phosphor bloom. |
| **Tier 4 · Built-in GPU Effects** | `effects={[...]}` from `@anonmotion/effects` | Color grading, glow, drop/long shadows, reveals, glitch, chromatic aberration, halftone, film burn, weather overlays. |

## Guides

- [Layout, styling, and widgets](layout-and-styling.md): flex layout,
  absolute positioning, backgrounds, gradients, shadows, Liquid Glass, 2D/3D
  transforms, typography, and native MyGo widgets.
- [Canvas, paths, and geometry](canvas.md): vector `<Canvas>`, HTML5
  `<Canvas mode="2d">`, `Path2D`, virtual canvases, GPU `<Path>`, SVG shape
  and path utilities, Simplex noise, and text measurement.
- [Pixel canvas and CRT](pixel-canvas.md): nearest-neighbor `<PixelCanvas>`,
  `PixelContext` drawing helpers, raw RGBA pixel buffers, GPU shader pixel
  generation, and 1-bit `rasterizeGlyph`.
- [Captions](captions.md): parsing and serializing SRT/VTT subtitles and
  rendering word-level TikTok / karaoke caption pages.

See [Shaders and effects](../shaders/README.md) for Tiers 3 and 4.
