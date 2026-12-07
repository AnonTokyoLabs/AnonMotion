---
name: anonmotion-visuals
description: Choosing and composing visual primitives in AnonMotion — Tier 0 native UI and Liquid Glass (Column, Row, Box, Text, native widgets), Tier 1 vector Canvas / HTML5 Canvas 2D / SVG Path / Lottie / shapes / paths / noise / layout, Tier 2 nearest-neighbor PixelCanvas and rasterizeGlyph, media (Image, Video, Gif, Fonts), and SRT/VTT karaoke Captions. Use when laying out scenes, picking the right rendering tier, drawing vector or pixel graphics, embedding video/GIF/Lottie/fonts, or rendering subtitles.
license: MIT
metadata:
  anonmotion: "0.1"
---

# Visual primitives in AnonMotion

Pick the **visual tier** that matches the scene before writing JSX. Drawing a
UI card in `<Canvas>` loses typography shaping, Liquid Glass, and native
controls; drawing 500 animated particles as `<Box>` elements burns layout
overhead that `<Canvas mode="2d">` or a GPU shader renders effortlessly.

## Where the rest is

| Material | Reached for |
|---|---|
| `references/stdlib-inventory.md` | every `@anonmotion/*` module, alias, and public export at a glance |
| `../anonmotion-usage/SKILL.md` | `setup(assets)` lifecycle, DIP `scale`, determinism, CLI verification |
| `../anonmotion-motion/SKILL.md` | staging (`Sequence`, `Layer`, `Camera`) and animation layers |
| `../anonmotion-shaders/SKILL.md` | Tier 3 custom TypeScript GPU shaders (`<ShaderFill>`) and Tier 4 built-in `effects={[...]}` |
| `docs/ui/README.md`, `docs/media.md` | full UI, Canvas, PixelCanvas, Captions, and Media guides |

## Reconcile the visual tier first

| Tier | Primitives | Choose when | Avoid when |
|---|---|---|---|
| **Tier 0 · Native UI & Glass** | `Column`, `Row`, `Box`, `Spacer`, `Text`, `Image`/`Img`, `Video`, `Gif`, HTML tags (`div`, `span`, `p`, `h1`–`h6`, `img`), `Switch`, `Slider`, `Progress`, `Badge`, `Button`, `PrimaryButton`, `glass`, `backdropBlur` | Title cards, typography, product demos, dashboards, glass cards, native widget demos, subtitle bars | Hundreds of free-form procedural strokes or per-pixel art |
| **Tier 1 · Vector & Canvas 2D** | `<Canvas>`, `<Canvas mode="2d">`, `Path2D`, `createVirtualCanvas`, `<Path>`, `<Lottie>`, `@anonmotion/shapes`, `@anonmotion/paths` | Motion graphics, diagrams, charts, flat-vector / line-art / cel-boil / isometric scenes, trimmed SVG strokes | Crisp nearest-neighbor 8-bit pixel art (use Tier 2) or full-screen per-pixel math (use Tier 3) |
| **Tier 2 · Pixel Art & CRT** | `<PixelCanvas>`, `PixelContext`, `rasterizeGlyph` | Retro 8-bit/16-bit scenes, crisp integer-scaled sprites, 1-bit CJK pixel text, CRT monitors | High-resolution vector typography (use Tier 0/1) |
| **Tier 3 · GPU Shaders** | `<ShaderFill>`, `shader(...)`, shader-backed `<PixelCanvas>` | Raymarching, aurora/liquid fields, procedural lighting, CRT curvature, noise fields | Simple static fills or standard blur/glow (use Tier 0/4) |
| **Tier 4 · Built-in Effects** | `effects={[...]}` from `@anonmotion/effects` | Glow, drop/long shadows, color grading, reveals, glitch, halftone, vignette, weather overlays | See `../anonmotion-shaders/SKILL.md` |

## Tier 0: Layout, styling, glass, and stacking rules

- **Coordinates are in DIPs** (`width / scale` × `height / scale`).
- **`style={{ ... }}`, HTML tags, and CSS named colors**: Every element accepts
  either direct props (`background`, `justify`, `radius`) or React-style
  `style={{ backgroundColor: "crimson", justifyContent: "center", borderRadius: 12 }}`
  with standard CSS named colors (`"white"`, `"crimson"`, `"rebeccapurple"`,
  etc.), hex, `rgb()`/`rgba()`, and `oklch()`. Basic HTML tags (`div`, `span`,
  `p`, `h1`–`h6`, `strong`, `em`, `img`) render natively on the GPU with
  inherited container text styles (`fontSize`, `color`, `fontWeight`).
- **Stage stacking semantics**: Inside `<Layer>`, `<Sequence>`, `<Camera>`, or
  the composition root (without flex props `gap`/`padding`/`align`/`justify`):
  - Multiple direct `fill` children overlay at `(0, 0, W, H)` rather than
    splitting column height.
  - Non-absolute siblings declared after an absolute/overlay sibling stay in
    front in document order (e.g., subtitles after `<Sequence>` draw above
    the sequence).
  - Explicit `zIndex` overrides document order within the same parent.
- **Liquid Glass & gradients**:
  - `glass={{ style: "regular" | "clear", tint?: string, clarity?: number }}`
    or `backdropBlur={16}` refracts and blurs what is painted behind the box.
  - Prefer `gradient={{ from, to, angle, oklab: true }}` for smooth color
    gradients without sRGB gray midpoints.
- **Transforms are paint-only**: `translate`, `translateX/Y/Z`,
  `translatePercent`, `scale`, `rotate`, `rotateX/Y`, `skew`, `perspective`,
  `transformOrigin`, `backfaceHidden`.
- **Native widgets animate on the video clock**: toggling `checked` on
  `<Switch>` or scrubbing `<Slider>` / `<Progress>` drives real MyGo controls.

## Tier 1: Vector `<Canvas>`, HTML5 `<Canvas mode="2d">`, `<Path>`, `<Lottie>`

- **Vector `<Canvas draw={(ctx) => ...}>`**: fastest zero-boilerplate vector
  API (`fillRect`, `fillGradient`/`Radial`/`Conic`, `fillCircle`, `arc`,
  `polyline`, `fillPolygon`, `fillPath`/`strokePath` with `trim`, `text`,
  `image`, `save`/`restore`/`translate`/`rotate`/`scale`/`clipRect`).
- **HTML5 `<Canvas mode="2d" draw={(ctx) => ...}>`**: full
  `CanvasRenderingContext2D` API (`Path2D`, `createVirtualCanvas`, curves,
  gradients, `clip`, `measureText`, 3/5/9-arg `drawImage`) serialized via a
  flat `Float32Array` command buffer onto GPU triangle and ribbon-stroke
  shaders.
- **Declarative `<Path d="..." trim={[0, p]} stroke="..." strokeWidth={4} />`**:
  parsed once and cached in Go; pair with `@anonmotion/shapes` (`makeStar`,
  `makePie`, `projectIso`, `morphPolygon`) and `@anonmotion/paths`
  (`getLength`, `getPointAtLength`, `evolvePath`, `interpolatePath`).
- **Lottie (`@anonmotion/lottie`)**: import `.json` directly with ES `import`
  and render via `<Lottie animationData={anim} width={...} height={...} />`.
- **Measurement & noise**: use `measureText`, `fitText`, `fillTextBox`
  (`@anonmotion/layout`) to prevent text overflow, and `noise2D/3D/4D`
  (`@anonmotion/noise`) for deterministic cel-boil or organic drift.

**Cost rule**: Always keep drawing inside the `draw={(ctx) => ...}` callback
so Pass-1 audio pruning skips it and Pass-2 prefetch workers parallelize it.

## Tier 2: `<PixelCanvas>` and `rasterizeGlyph`

Three content modes on `<PixelCanvas pixelWidth={320} pixelHeight={180} fill>`:
1. `draw={(px) => ...}`: `px.clear`, `px.set`, `px.rect`, `px.circle`,
   `px.line`, `px.ditherGrad`, `px.sprite(rows, palette, x, y, scale, flipX)`,
   `px.text`.
2. `pixels={() => rgba}`: lazy callback returning a `Uint8Array` /
   `Uint8ClampedArray` of length `pixelWidth * pixelHeight * 4`. **Always wrap
   in a callback `() => rgba`**, never compute the buffer eagerly in `render()`.
3. `shader={res.sh} uniforms={{ ... }}`: GPU shader evaluated at pixel grid
   resolution and upscaled nearest-neighbor.

Use `rasterizeGlyph(ch, size?, font?, threshold?)` (`@anonmotion/layout`) for
crisp 1-bit CJK and Unicode pixel typography.

## Media, fonts, and captions

- **Preload in `setup(assets)` (read via `useAssets()`) or pass string `src`**:
  Preload with `assets.image`, `assets.video`, `assets.gif`, `assets.font`,
  `assets.googleFont` (or `loadFont` / `loadGoogleFont` from `@anonmotion/fonts`)
  when you need load options, handle dimensions, or Canvas/shader sampling. For
  simple static media, `<Image>`, `<Img>`, `<img>`, `<Video>`, and `<Gif>` also
  accept string paths directly (`src={staticFile("...")}`) with automatic
  caching. Relative paths resolve from the entry file; `http://`/`https://`
  URLs are cached by SHA-256 on disk.
- **`<Video>`**: pass `maxWidth`/`maxHeight` in `assets.video(path, opts)`
  to avoid decoding 4K frames for a 720p PiP box; set `muted` / `noAudio` if
  you don't need the clip's audio track.
- **`<Gif>` (`@anonmotion/gif`)**: supports animated GIF and animated WebP
  with `loop`, `playbackRate`, `startFrom`, and `getGifFrameIndex`.
- **Captions (`@anonmotion/captions`)**: call `parseSrt` / `parseVtt` and
  `createTikTokStyleCaptions` once at module scope or in `setup()` — not per
  frame — then look up `getActiveCaption(captions, f.timeMs)` or
  `getActivePage(pages, f.timeMs)` inside your component.

## Done when

- Each scene element uses the cheapest visual tier that fits its look.
- All `<Canvas>` / `<PixelCanvas>` heavy drawing lives inside lazy `draw` or
  `pixels={() => ...}` callbacks.
- Text boxes fit cleanly within DIP bounds (verified with `fitText` /
  `measureText` and visually checked via `anonmotion still`).
