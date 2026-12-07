# AnonMotion documentation

AnonMotion is a programmatic video rendering engine for TypeScript and TSX.
You write videos as deterministic components — layout, vector graphics, pixel
art, GPU shaders, procedural audio, and transitions — and AnonMotion bundles
them in-process with `esbuild`, evaluates them on pure-Go ES-module JavaScript
VMs (`moejs`), and renders every frame directly on the GPU through
[MyGo](https://github.com/egoist/mygo) (Metal on macOS, Direct3D 11 on Windows,
OpenGL on Linux, or CPU fallback). There is no Node.js runtime, no headless
browser, and no cgo (`CGO_ENABLED=0`).

A minimal TSX composition with spring motion, Oklab color interpolation, GPU
effects, and synthesized audio:

```tsx
import {
  Composition,
  useFrame,
  useAssets,
  Layer,
  audio,
  type SoundHandle,
} from "@anonmotion/core";
import { Column, Text } from "@anonmotion/ui";
import { spring, interpolate, interpolateColor } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";
import { glow, vignette } from "@anonmotion/effects";

function HelloScene({ title }: { title: string }) {
  const f = useFrame();
  const res = useAssets<{ chime: SoundHandle }>();
  audio(res.chime, { volume: 0.85 });

  const pop = spring({ preset: "bouncy" });
  const subAlpha = interpolate(f.exact, [12, 26], [0, 1], {
    easing: Easing.out(Easing.cubic),
  });

  return (
    <Layer effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}>
      <Column fill align="center" justify="center" gap={16}>
        <Text
          fontSize={84}
          bold
          scale={0.7 + 0.3 * pop}
          color={interpolateColor(f.exact, [20, 48], ["#f8fafc", "#f472b6"], { oklab: true })}
          effects={[glow({ radius: 18, intensity: 0.45, threshold: 0.5, color: "#f472b6" })]}
        >
          {title}
        </Text>
        <Text fontSize={24} color="#94a3b8" opacity={subAlpha}>
          Pure Go · Native GPU · Zero Browser
        </Text>
      </Column>
    </Layer>
  );
}

export default () => (
  <Composition
    id="hello"
    component={HelloScene}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={120}
    scale={2}
    dark
    background="#0b1120"
    defaultProps={{ title: "Hello AnonMotion" }}
    setup={(assets) => ({
      chime: assets.pluck({ freq: 523.25, duration: 0.5, gain: 0.25 }),
    })}
  />
);
```

Preview it live with hot reload, inspect a single frame, or export hardware-encoded video:

```sh
anonmotion preview hello.tsx
anonmotion still -frame 45 -o hero.png hello.tsx
anonmotion render -o out.mp4 hello.tsx
```

## Getting started

- [Getting started](getting-started.md): install the CLI, scaffold a project
  with `anonmotion init`, preview in native Studio, and render stills and video.

## Authoring compositions

- [Compositions](compositions.md): `<Composition />`, `<Folder>`, pure component
  exports, props, dynamic `calculateMetadata`, `setup(assets)`, `useAssets()`,
  and determinism rules.
- [Timeline and staging](timeline.md): `useFrame`, `useVideoConfig`,
  `<Sequence>`, `<Series>`, `<Loop>`, `<Layer>` / `<AbsoluteFill>`, `<Freeze>`,
  and `<Camera>`.
- [Motion and transitions](motion.md): stateless frame math (`interpolate`,
  Oklab colors, `spring`, `Easing`, `stepFrame`), declarative transitions
  (`<TransitionSeries>`, Keynote-style character morph, Magic Move),
  imperative `motion={(el) => ...}` timelines, and motion blur.
- [Audio](audio.md): the 48 kHz stereo synthesizer (`assets.track`,
  `assets.pluck`), external audio files, `audio()` and `<Audio>` cues,
  Pass-1 audio pruning, FFT visualization, and audio-only export.
- [Media and fonts](media.md): images, streaming `<Video>`, animated `<Gif>`
  and WebP, `<Lottie>` JSON playback, local/remote/Google fonts, and the
  remote asset cache.

## Visual primitives and UI

[Visual primitives and UI](ui/README.md) covers the drawing tiers and layout
components built into `@anonmotion/ui`, `@anonmotion/canvas`,
`@anonmotion/shapes`, `@anonmotion/paths`, and `@anonmotion/captions`:

- [Layout, styling, and widgets](ui/layout-and-styling.md): flex containers,
  HTML tags (`div`, `span`, `p`, `h1`–`h6`, `img`), `style={{ ... }}` and CSS
  named colors, positioning, stacking order, gradients, Liquid Glass, 2D/3D
  transforms, and native controls.
- [Canvas, paths, and geometry](ui/canvas.md): vector `<Canvas>`, HTML5
  `<Canvas mode="2d">`, `Path2D`, virtual canvases, GPU `<Path>`, shapes,
  path utilities, Simplex noise, and text measurement.
- [Pixel canvas and CRT](ui/pixel-canvas.md): integer-scaled `<PixelCanvas>`,
  `PixelContext`, shader-driven pixel buffers, and `rasterizeGlyph`.
- [Captions](ui/captions.md): SRT/VTT parsing and serialization, plus
  word-level karaoke and TikTok-style caption paging.

## Shaders and effects

[Shaders and effects](shaders/README.md) documents writing custom GPU shaders
in TypeScript and composing built-in post-processing passes:

- [Writing GPU shaders](shaders/writing-shaders.md): `shader`, `shader.color`,
  `shader.layer`, `shader.distort`, `"use gpu"` helpers, closure capture,
  built-in functions, `<ShaderFill>`, and cross-GPU portability rules.
- [Built-in GPU effects](shaders/effects.md): all 77 composable effects across
  Color, Blur & Shadow, Reveal, Distort, Stylize, Generate, and Transform.

## Previewing, embedding, and rendering

- [Rendering and encoding](rendering.md): GPU and CPU renderers, output
  formats and codecs, alpha transparency, hardware encoding (`-ffmpeg` and
  `-hwenc`), parallel prefetching, and performance rules.
- [Studio and Player](studio-and-player.md): native Studio preview with
  250 ms hot reload, keyboard shortcuts, the embeddable Go `player.Player`
  component, and nested TSX `<Player>`.

## Reference

- [The anonmotion CLI](cli.md): every command, flag, and module alias.
- [Agent skills](../skills/anonmotion-usage/SKILL.md): modular skills under
  `skills/` (`anonmotion-usage`, `anonmotion-visuals`, `anonmotion-motion`,
  `anonmotion-shaders`, `anonmotion-audio`) for AI coding agents authoring
  AnonMotion videos.
- TypeScript definitions: [`types/anonmotion.d.ts`](../types/anonmotion.d.ts)
  provides full IDE autocompletion and type checking without `node_modules`.

## Developer documentation (internal)

Contributor and maintainer guides live separately under [`docs/dev/`](dev/README.md):

- [Developer guide](dev/README.md): repository layout, `CGO_ENABLED=0` build
  and test commands, and core engineering invariants.
- [Architecture](dev/architecture.md): loader and AST pruning, isolated VM
  pools, mounting, prefetch pipeline, and the zero-copy FFmpeg proxy.
- [Shader compiler and effects](dev/shader-compiler.md): TS-to-Kage
  compilation, cross-GPU portability rules, and adding built-in effects.
- [Canvas, media, and audio internals](dev/canvas-and-media.md): GPU Canvas
  command buffers, streaming video cache, and 48 kHz soundtrack DSP.
- [Testing and standard library workflow](dev/testing-and-stdlib.md): editing
  embedded `stdlib/*.ts`, syncing types, and golden PNG/JSON tests.

## Requirements

Building and running AnonMotion requires [Go](https://go.dev/dl/) 1.27 or
later with `CGO_ENABLED=0`. No C compiler, Node.js installation, or browser
binary is needed.

| Platform | GPU renderer | Hardware video encoding |
|---|---|---|
| macOS 12+ | Metal | VideoToolbox (system encoder or `-ffmpeg -hwenc videotoolbox`) |
| Windows 10/11 (x64, arm64) | Direct3D 11 | Media Foundation (system) or NVENC / QSV / AMF (`-ffmpeg`) |
| Linux (x64, arm64) | OpenGL (GTK 3 for Studio window) | GStreamer / FFmpeg with NVENC / QSV / AMF or software x264/x265 |
| Headless / CI | CPU (`-renderer cpu`) | FFmpeg (`-ffmpeg -hwenc none`), PNG sequences, or `.wav` |

**FFmpeg** on `PATH` is optional. It is required for `-ffmpeg` encoding,
`.gif`, `.webp`, and `.mp3` exports, decoding `<Video>` clips (`ffmpeg` +
`ffprobe`), and non-WAV audio fallback decoding. System video encoders,
`.png` stills/sequences, and `.wav` audio export work out of the box.
