# Visual primitives in AnonMotion

Pick the **visual tier** that matches the scene before writing JSX. Drawing a
UI card in `<Canvas>` loses typography shaping, Liquid Glass, and native
controls; drawing 500 animated particles as `<Box>` elements burns layout
overhead that `<Canvas mode="2d">` or a GPU shader renders effortlessly.

## Discovering exact APIs via CLI

Do not guess prop names, Canvas methods, or module exports — query the virtual
stdlib FS directly:

```sh
anonmotion stdlib -ls              # list virtual stdlib FS (types/*.d.ts & src/*.ts)
anonmotion stdlib types/ui.d.ts    # exact UI & layout component props (.d.ts)
anonmotion stdlib canvas           # exact vector Canvas, Canvas 2D & PixelContext APIs
anonmotion stdlib layout           # text measurement, fitting & pixel glyph rasterization
anonmotion stdlib -search caption  # search any symbol across all stdlib declarations
```

## Where the rest is

| Material | Reached for |
|---|---|
| `../SKILL.md` | `anonmotion stdlib`, `still`, `preview`, and `render` commands |
| `motion.md` | staging, animation layers, `@anonmotion/3d`, `@anonmotion/particles`, and motion craft |
| `shaders.md` | Tier 3 custom TypeScript GPU shaders and Tier 4 built-in GPU effects |
| `../../anonmotion-director/SKILL.md` | engine contract, DIP `scale`, determinism, director's workflow |

## Reconcile the visual tier first

| Tier | Rendering model | Choose when | Avoid when |
|---|---|---|---|
| **Tier 0 · Native UI & Glass** | Flex layout, native widgets, HTML tags, Liquid Glass (`@anonmotion/ui`) | Title cards, typography, product demos, dashboards, glass cards, native controls, subtitle bars | Hundreds of free-form procedural strokes or per-pixel art |
| **Tier 1 · Vector & Canvas 2D** | Immediate vector `<Canvas>`, HTML5 `<Canvas mode="2d">`, `<Path>`, `<Lottie>` | Motion graphics, diagrams, charts, flat-vector / line-art / cel-boil / collage / isometric scenes, trimmed SVG strokes | Crisp nearest-neighbor 8-bit pixel art (use Tier 2) or full-screen per-pixel math (use Tier 3) |
| **Tier 2 · Pixel Art & CRT** | Integer-scaled `<PixelCanvas>` (`draw`, lazy `pixels`, or `shader` mode) | Retro 8-bit/16-bit scenes, crisp sprites, 1-bit CJK pixel text, CRT monitors | High-resolution vector typography (use Tier 0/1) |
| **Tier 3 · GPU Shaders** | Custom `@anonmotion/shader` via `<ShaderFill>` or shader-backed `<PixelCanvas>` | Raymarching, aurora/liquid fields, procedural lighting, CRT curvature, noise fields | Simple static fills or standard blur/glow (use Tier 0/4) |
| **Tier 4 · Built-in Effects** | Chainable `effects={[...]}` from `@anonmotion/effects` | Glow, shadows, color grading, reveals, glitch, halftone, vignette, weather overlays | See `shaders.md` |

> **Compose across tiers — do not dump an entire film into one `<Canvas>`:**
> Use **Tier 0** (`<Column>`, `<Row>`, `<Box>`, `<Text>`) for headlines, aligned
> headers/footers, badges, and lists so layout and centering stay automatic
> (eliminating hand-calculated coordinate collisions and top-hugging badge text).
> Reserve **Tier 1 `<Canvas>`** for genuine vector illustrations, charts, and
> custom motifs, and use **Tier 4** GPU effects such as `noise()` on `<Layer>`
> for paper grain and film texture instead of looping hundreds of Canvas dots
> every frame.

## Tier 0: Layout, styling, glass, and stacking rules

- **Coordinates are in DIPs** (`width / scale` × `height / scale`). Use
  `useVideoConfig().viewport` for resolution-independent positioning.
- **Direct props, `style={{ ... }}`, and HTML tags**: Native UI elements accept
  either direct props or React-style `style` objects with CSS named colors,
  hex, `rgb()`/`rgba()`, and `oklch()`. Basic HTML tags (`div`, `span`, `p`,
  `h1`–`h6`, `img`) render natively on the GPU with inherited container text
  styles.
- **Stage stacking semantics**: Inside `<Layer>`, `<Sequence>`, `<Camera>`, or
  the composition root (without flex props like `gap`/`padding`/`align`/`justify`):
  - Multiple direct `fill` children overlay at `(0, 0, W, H)` rather than
    splitting column height.
  - Non-absolute siblings declared after an absolute/overlay sibling stay in
    front in document order (e.g., subtitles after `<Sequence>` draw above it).
  - Explicit `zIndex` overrides document order within the same parent.
- **Liquid Glass & Oklab gradients**: Use `glass` / `backdropBlur` to refract
  painted backgrounds, and pass `oklab: true` on `gradient` for perceptually
  smooth transitions without muddy sRGB midpoints.
- **Transforms are paint-only**: 2D/3D style transforms do not reflow siblings.
  For composed 3D camera tours, use `@anonmotion/3d` (`anonmotion stdlib 3d`).
- **Native widgets animate on the video clock**: toggling/scrubbing widget
  props drives real MyGo controls deterministically.

## Tier 1 & Tier 2: Canvas, SVG Path, Lottie & PixelCanvas rules

- **Lazy drawing invariant**: Always keep `<Canvas>` drawing inside
  `draw={(ctx) => ...}` and `<PixelCanvas>` pixel generation inside
  `pixels={() => rgba}` or `draw={(px) => ...}` so Pass-1 audio pruning skips
  them and Pass-2 prefetch workers parallelize them.
- **Vector `<Canvas>` text coordinate pitfall**: `ctx.text(str, x, y, opts)`
  interprets `y` as the **top-left** of the text box, not the baseline.
- **Measure before overflowing**: Query `anonmotion stdlib layout` (`measureText`,
  `fitText`, `fillTextBox`, `rasterizeGlyph`) to guarantee headings, captions,
  and 1-bit CJK pixel glyphs fit cleanly inside DIP bounds.
- **Particles across tiers (`@anonmotion/particles`)**: use declarative `<Particles>` / `<Spawner>` / `<Behavior>` for ≤ ~100 UI/SVG/3D particles (confetti, beat sparkles, `<Object3D>` flythroughs); for 200+ dense particles, pixel-art sprites, or hand-inked strokes, drive a lazy `<Canvas draw={...}>` / `<PixelCanvas>` with `simulateParticles()` (or use Tier 3/4 shaders like `snowFall` / `rainFall` for full-screen weather).
- **Lottie**: Import `.json` directly with ES `import` and mount via `<Lottie>`
  (`anonmotion stdlib lottie`).

## Media, fonts, and captions

- **Preload in `setup(assets)` vs. string `src`**: Preload via `assets.*` in
  `setup()` when you need load options, dimensions, or Canvas/shader sampling
  (`anonmotion stdlib core` / `anonmotion stdlib fonts`). For simple static
  media, image/video/gif elements also accept `src={staticFile("...")}` with
  automatic caching. Relative paths resolve from the entry file; HTTP(S) URLs
  cache on disk by SHA-256.
- **Decode at display size**: Pass `maxWidth`/`maxHeight` when loading `<Video>`
  so 4K clips aren't decoded at full size for a small PiP box; set `muted` or
  `noAudio` when the clip's audio track is unused.
- **Parse captions once**: Parse SRT/VTT and build karaoke pages once at module
  scope or in `setup()`, never per frame (`anonmotion stdlib captions`).

## Done when

- Each scene element uses the cheapest visual tier that fits its look.
- All `<Canvas>` / `<PixelCanvas>` heavy drawing lives inside lazy `draw` or
  `pixels={() => ...}` callbacks.
- Text fits cleanly within DIP bounds (verified visually via `anonmotion still`).
