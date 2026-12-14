<div align="center">

# 🎸 AnonMotion

**Programmatic TSX/TS Video Rendering Engine — Native GPU, Pure Go, Zero Browser**

[![Go](https://img.shields.io/badge/Go-Pure%20Go%20(CGO__ENABLED%3D0)-00ADD8?style=flat-square&logo=go&logoColor=white)](#quick-start)
[![GPU](https://img.shields.io/badge/GPU-Metal%20%7C%20D3D11%20%7C%20OpenGL%20%7C%20CPU-38bdf8?style=flat-square)](#core-capabilities)
[![TSX](https://img.shields.io/badge/Authoring-TypeScript%20%2F%20TSX-f472b6?style=flat-square)](#quick-start)
[![Effects](https://img.shields.io/badge/GPU%20Effects-77%20Built--in-a78bfa?style=flat-square)](#core-capabilities)

<p align="center">
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037004_rip/card_after_training.png" width="32%" alt="Chihaya Anon — While We're Lost" />
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037011_rip/card_after_training.png" width="32%" alt="Chihaya Anon" />
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037008_rip/card_after_training.png" width="32%" alt="Chihaya Anon" />
</p>

> *Named after **Chihaya Anon (千早爱音)** from **BanG Dream! It's MyGO!!!!!**.* 🎸

**English** · **[简体中文](./README_CN.md)** · **[Documentation](./docs/README.md)**

</div>

---

## ✨ What is AnonMotion?

**AnonMotion** is a native GPU programmatic video rendering engine that lets you author deterministic videos, motion graphics, and product demos in **TypeScript & TSX** — without ever spinning up a headless browser or a Node.js runtime.

Under the hood, AnonMotion bundles your TSX modules in-process with `esbuild`, executes them on isolated pure-Go ES-module JavaScript VMs, and renders every frame directly on the GPU (**Metal**, **Direct3D 11**, **OpenGL**, or **CPU fallback**). Everything compiles into a **single zero-cgo (`CGO_ENABLED=0`) binary**.

*The name **AnonMotion** comes from **Chihaya Anon (千早爱音)** of **BanG Dream! It's MyGO!!!!!**.*

---

## 🚀 Advantages vs. Traditional Headless-Browser TSX Video Frameworks

If you have used a well-known TSX/React programmatic video framework built on Node.js and headless Chromium, AnonMotion delivers the familiar component-driven authoring workflow while eliminating the browser bottleneck at its core:

| Dimension | AnonMotion (Native GPU + Pure Go) | Traditional Headless-Browser TSX Video Frameworks |
|---|---|---|
| **Runtime Dependencies** | **Single pure-Go binary** (`CGO_ENABLED=0`), zero Node.js, zero Chromium, zero `node_modules` | Requires Node.js, npm/pnpm, and a 300MB+ headless Chromium binary |
| **Rendering Architecture** | **Direct native GPU** (Metal / Direct3D 11 / OpenGL) | Launches headless browser tabs, lays out HTML/CSS DOM, captures screenshots over IPC/CDP |
| **Cold Start & Iteration** | **Millisecond startup**; native desktop Studio with 250ms hot reload | Browser launch + bundler dev-server warm-up |
| **Throughput & Parallelism** | **Pass-1 audio-pass pruning** (skips visual trees) + multi-core JS lookahead pool feeding the GPU & hardware encoder (**200+ fps** on 1080p pixel/vector pipelines) | Multiple heavy browser processes competing for RAM and CPU; high screenshot serialization overhead |
| **Hardware Video Encoding** | Auto-probed **NVENC / QSV / AMF / VideoToolbox** with zero-copy BGRA piping (plus system & FFmpeg encoders) | Typically relies on CPU software encoding or manual browser/FFmpeg pipeline tuning |
| **GPU Shaders & Effects** | Write custom GPU fragment/post-processing shaders in **pure TypeScript** (`@anonmotion/shader`), plus **77 built-in GPU effects**, Liquid Glass refraction, and CRT emulation | WebGL/CSS filters limited by headless Chromium GPU flags, driver quirks, and sandbox issues in CI |
| **Motion Primitives** | **3 layers**: stateless frame math + Oklab color, Keynote-style character morph & Magic Move flights, and imperative GSAP-like timelines | Primarily frame-based math + CSS transitions/DOM transforms |
| **Audio Engine** | Built-in **48kHz stereo procedural synthesizer** (drums, chords, plucks, foley WAV mixing, pure-Go FFT visualizer) synced to JSON/TS cue sheets | Relies on external audio tracks or Web Audio workarounds |
| **Deployment & CI/Serverless** | Drop one static binary into any minimal container or CI runner — no Xvfb, no browser flags | Heavy Docker images, shared-memory (`/dev/shm`) tuning, flaky headless GPU drivers |
| **Migration Ergonomics** | Supports clean `@anonmotion/*` stdlib modules **and** drop-in compatibility aliases for existing TSX compositions | Locked into browser/DOM + Node ecosystem |

---

## 🎨 Core Capabilities

### 1. Five Visual Tiers — Pick the Right Primitive
- **Tier 0 · Native UI & Liquid Glass**: `Column`, `Row`, `Box`, `Text`, `Image`/`Img` (JPG/PNG/WebP), basic HTML tags (`div`, `span`, `p`, `h1`–`h6`, `img`), `style={{ ... }}` objects with CSS named colors, custom local/remote/Google fonts, glassmorphism (`glass` / `backdropBlur`), and real animated native widgets (`Switch`, `Slider`, `Progress`, `Badge`, `Button`).
- **Tier 1 · Vector & HTML5 Canvas 2D**: Full `<Canvas mode="2d">` compatibility (`save`/`restore`, curves, gradients, `clip`, `measureText`, 9-arg `drawImage`, `Path2D`, `createVirtualCanvas`), GPU SVG `<Path d trim />`, Lottie JSON playback (`<Lottie>`), and `<Camera x y zoom rotation />`.
- **Tier 2 · Nearest-Neighbor Pixel Art & CRT**: `<PixelCanvas>` with integer-pixel scaling, 1-bit CJK/Unicode pixel glyph rasterization (`rasterizeGlyph`), and authentic GPU CRT curvature, scanlines, phosphor bloom, and degauss.
- **Tier 3 · Pure TypeScript GPU Shaders**: Author real GPU fragment & post-process shaders directly in TypeScript via `shader` / `shader.color` / `shader.layer` / `shader.distort` and `"use gpu"` helpers (`@anonmotion/shader`) — natively compiled in Go to portable GPU Kage shaders and rendered with `<ShaderFill>`, `<PixelCanvas>`, or `effects={[...]}`.
- **Tier 4 · 77 Composable GPU Effects**: Chainable `effects={[...]}` across 7 categories — **Color**, **Blur & Shadow**, **Reveal**, **Distort**, **Stylize**, **Generate**, and **Transform** (e.g., `glow`, `shine`, `vignette`, `chromaticAberration`, `glitch`, `halftone`, `filmBurn`, `duotone`, `thermalVision`, `liquidContours`, `rainFall`, `lightning`, `pixelate`, `fisheye`, and more) — lazily compiled and cached process-wide.

### 2. Three Layers of Motion
1. **Stateless Frame Math**: `useFrame()`, `interpolate()`, perceptually uniform Oklab `interpolateColors()`, `spring()`, `springIn()`, `stepFrame()` (12fps/8fps cel timing), and per-element `<Trail>` / `<CameraMotionBlur>`.
2. **Declarative Transitions**: Keynote-style character `contentTransition={{ morph: true }}`, rolling numeric counters (`numeric: true`), Magic Move shared-element flights (`transition={{ match, fly: true }}`), and `<TransitionSeries>` (`fade`, `slide`, `wipe`, `flip`, `clockWipe`).
3. **Imperative Timelines**: `motion={(el) => ...}` with GSAP-like timelines (`afterPreviousMs`, `withPreviousMs`, `atLabel`), `el.keyframes()`, and `el.animateColor(..., { oklab: true })`.

### 3. Procedural Audio, Captions & Media
- Synthesize full soundtracks directly in `setup(assets)` using `assets.track()` (`kick`, `snare`, `note`, `chord`, `pluck`, `whoosh`, `pop`, `sparkle`, WAV foley `sample()`, and `mute()` windows).
- Pure-Go FFT audio spectrum (`visualizeAudio`) & waveform (`visualizeAudioWaveform`) utilities in `@anonmotion/media-utils`.
- SRT/VTT parsing and word-level TikTok/karaoke caption paging via `@anonmotion/captions`.
- Frame-accurate animated `<Gif>` and WebP playback via `@anonmotion/gif`.

### 4. Native Studio & Embeddable Go Player
- **AnonMotion Studio (`anonmotion preview`)**: Instant native GPU preview window with 250ms automatic hot reload, synchronized 48kHz audio, variable & reverse playback (`-10×..10×`), `[in, out]` loop trimming, and multi-composition switching.
- **Embeddable Player (`github.com/AnonTokyoLabs/AnonMotion/player`)**: Drop live GPU TSX composition playback into any native Go desktop application with full `PlayerRef` controls (`Play`, `Pause`, `SeekTo`, `SetInputProps`, `SetPlaybackRate`, `SetInOutFrames`, `AddEventListener`).

---

## ⚡ Quick Start

### Prerequisites
- **Go 1.27+** (pure Go build with `CGO_ENABLED=0`)
- **FFmpeg** on `PATH` *(optional: required for `-ffmpeg` hardware encoding, `.gif`, `.webp`, and `.mp3` exports; system encoders and `.wav`/`.png` work out of the box)*

### Install & Run

```bash
# Install a single pure-Go binary (no cgo, no Node.js, no browser)
CGO_ENABLED=0 go install ./cmd/anonmotion

# Scaffold a modular multi-file video project
anonmotion init my-film

# Open native GPU Studio with live audio & hot reload
anonmotion preview my-film/src/index.tsx

# Render a single hero frame to PNG
anonmotion still -frame 45 -o hero.png my-film/src/index.tsx

# Export hardware-accelerated 1080p MP4
anonmotion render -o out.mp4 my-film/src/index.tsx
```

> **Windows PowerShell**:
> ```powershell
> $env:CGO_ENABLED = "0"
> go install ./cmd/anonmotion
> anonmotion preview examples/promo.tsx
> ```

### Minimal TSX Composition

```tsx
import {
  AbsoluteFill,
  Column,
  Composition,
  Easing,
  Text,
  audio,
  interpolate,
  interpolateColors,
  spring,
  useAssets,
  useFrame,
  type SoundHandle,
} from "anonmotion";
import { glow, vignette } from "@anonmotion/effects";

function AnonTokyoIntro({ title }: { title: string }) {
  const f = useFrame();
  const res = useAssets<{ chime: SoundHandle }>();
  audio(res.chime, { volume: 0.85 });

  const pop = spring({ preset: "bouncy" });
  const subAlpha = interpolate(f.exact, [12, 26], [0, 1], {
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}>
      <Column fill align="center" justify="center" gap={16}>
        <Text
          fontSize={88}
          bold
          scale={0.7 + 0.3 * pop}
          color={interpolateColors(f.exact, [20, 48], ["#f8fafc", "#f472b6"], { oklab: true })}
          effects={[glow({ radius: 18, intensity: 0.45, threshold: 0.5, color: "#f472b6" })]}
        >
          {title}
        </Text>
        <Text fontSize={24} color="#94a3b8" opacity={subAlpha}>
          Pure Go · Native GPU · Zero Browser
        </Text>
      </Column>
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="anon-tokyo-intro"
    component={AnonTokyoIntro}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={120}
    scale={2}
    dark
    background="#0b1120"
    defaultProps={{ title: "ANON TOKYO" }}
    setup={(assets) => ({
      chime: assets.pluck({ freq: 523.25, duration: 0.5, gain: 0.25 }),
    })}
  />
);
```

---

## 🛠️ CLI Reference

```text
anonmotion render    [flags] <entry.tsx>   Render video (.mp4/.mov/.webm/.gif/.webp/.wav/.mp3) or PNG sequence (frames/%04d.png)
anonmotion still     [flags] <entry.tsx>   Render a single frame to PNG
anonmotion preview   [flags] <entry.tsx>   Launch native GPU Studio preview window with hot reload
anonmotion list      <entry.tsx>           List compositions in a single- or multi-composition entry file
anonmotion stdlib                          Inspect all embedded standard library modules & aliases
anonmotion init      <dir>                 Scaffold an engineered multi-file AnonMotion project
anonmotion doctor    [flags]               Check GPU/CPU renderers, FFmpeg, hardware encoders, and disk cache
anonmotion benchmark [flags] [entry.tsx]   Benchmark renderer/encoder/worker throughput (built-in or entry file)
anonmotion clean     [flags]               Clean cached remote media/fonts and stray temporary files
```

**Key Flags**:
- `-id <ID>` — Select a composition from a multi-composition entry file (`<Composition />` / `<Folder>`)
- `-props '<JSON>'` — Override `defaultProps` at render/preview time
- `-frames <START-END|N>` — Render a specific inclusive frame range (e.g. `-frames 60-180`)
- `-codec <h264|hevc|prores|prores4444|vp9>` — Select output codec (supports alpha transparency with `prores4444` / `.gif` / `.webp`)
- `-renderer <auto|gpu|cpu>` — Choose GPU or CPU rasterization
- `-ffmpeg` / `-hwenc <auto|nvenc|qsv|amf|videotoolbox|none>` — Async FFmpeg pipeline with automatic GPU hardware encoding
- `-in N` / `-out N` / `-rate F` / `-muted` — Studio preview trim bounds and playback speed (supports negative rates for reverse playback)

---

## 📦 Built-in Standard Library (`//go:embed`)

All TypeScript standard library modules are embedded directly inside the Go binary — run `anonmotion stdlib` to inspect them:

| Module | Purpose |
|---|---|
| `anonmotion` | Core Remotion-aligned API: `Composition`, `Still`, `Folder`, `Sequence`, `Series`, `Loop`, `Freeze`, `AbsoluteFill`, `Camera`, `Column`, `Row`, `Box`, `Spacer`, `Text`, `Img`, `Video`, `OffthreadVideo`, `Audio`, `AnimatedImage`, `useCurrentFrame`, `useFrame`, `useVideoConfig`, `useAssets`, `audio`, `random`, `staticFile`, `Easing`, `interpolate`, `interpolateColors`, `spring`, `measureSpring`, `stepFrame`, `makeTransform` (plus typed HTML tags `div`, `span`, `p`, `h1`–`h6`, `img`) |
| `@anonmotion/canvas` | `<Canvas>`, `<PixelCanvas>`, HTML5 Canvas 2D runtime, `Path2D`, `createVirtualCanvas` backed by flat `Float32Array` command buffers |
| `@anonmotion/shader` | `<ShaderFill>` and GPU shaders in TypeScript (`shader.*`, `"use gpu"`, `comptime`) compiled natively in Go |
| `@anonmotion/effects` | 79 composable GPU effects across Color, Blur & Shadow, Reveal, Distort, Stylize, Generate & Transform |
| `@anonmotion/transitions` | `TransitionSeries`, `linearTiming`, `springTiming`, `fade`, `slide`, `wipe`, `flip`, `clockWipe` |
| `@anonmotion/shapes` & `@anonmotion/paths` | `<Path>`, SVG shape generators (`makeStar`, `makePie`, …), and path measurement/evolution (`getLength`, `evolvePath`, …) |
| `@anonmotion/noise` & `@anonmotion/layout-utils` | Deterministic seeded Simplex noise (`noise2D/3D/4D`), `measureText`, `fitText`, `fillTextBox`, `rasterizeGlyph` |
| `@anonmotion/player` | Embeddable `<Player>` TSX component for nested composition previews |
| `@anonmotion/lottie` & `@anonmotion/gif` | Pure-TS Lottie JSON vector player on GPU Canvas 2D and frame-accurate GIF/WebP playback (`<Gif>`) |
| `@anonmotion/motion-blur` | Per-element `<Trail>` and `<CameraMotionBlur>` |
| `@anonmotion/media-utils` & `@anonmotion/captions` | Pure-Go FFT `visualizeAudio`, waveforms, SRT/VTT parsing, and word-level karaoke captions |
| `@anonmotion/fonts` & `@anonmotion/google-fonts` | Local/remote font loader (`loadFont`) and cached Google Fonts loader (`loadGoogleFont`) |
| `@anonmotion/three` | Hardware GPU 3D & 2.5D engine (`<ThreeCanvas>`, `useThree`, Three.js math & scene graph, PBR, shadows, GLTF/HDRI) |
| `@anonmotion/particles` | Declarative & simulated particle systems (`<Particles>`, `simulateParticles`) |

---

## 🖥️ Embedding the Native GPU Player in Go

```go
eng, _ := engine.LoadFile("examples/promo.tsx", engine.Options{})
p := player.New(eng, player.Options{
    Controls: true,
    AutoPlay: true,
    Loop:     true,
})
defer p.Close()

// Live prop updates & imperative control from your native Go UI:
_ = p.SetInputProps(map[string]any{"brand": "ANON TOKYO"})
p.SeekTo(30)
```

See [`examples/player-demo/main.go`](examples/player-demo/main.go) for a complete runnable desktop app with live `SetInputProps`, trim controls, and real-time event logging.

---

## 🎬 Included Examples

| Example | Description | Command |
|---|---|---|
| [`examples/promo.tsx`](examples/promo.tsx) | Product promo featuring Keynote Morph, timelines, Oklab colors, native widgets, and GPU shine/glow | `go run ./cmd/anonmotion preview examples/promo.tsx` |
| [`examples/effects-showcase.tsx`](examples/effects-showcase.tsx) | Contact sheet showcasing composable GPU effects across all 7 categories | `go run ./cmd/anonmotion still -frame 45 -o out/effects.png examples/effects-showcase.tsx` |
| [`examples/project.tsx`](examples/project.tsx) | Multi-file master project with **15 Motion Design Styles** (Flat Vector, Line Art, Isometric, 3D Raymarched, Cel Boil, Collage, Liquid, Morph, Bauhaus, Synthwave, Aurora Glass, Hanazi, Paperclip, 8-bit Pixel CRT, HUD) | `go run ./cmd/anonmotion list examples/project.tsx` |
| [`examples/player-demo/main.go`](examples/player-demo/main.go) | Standalone native Go desktop app embedding `player.Player` | `CGO_ENABLED=0 go run ./examples/player-demo` |

---

## 📚 Documentation

- **User Documentation ([`docs/README.md`](docs/README.md))**: [Getting started](docs/getting-started.md), [Compositions](docs/compositions.md), [Timeline & staging](docs/timeline.md), [Motion & transitions](docs/motion.md), [Audio](docs/audio.md), [Media & fonts](docs/media.md), [UI & Canvas](docs/ui/README.md), [GPU Shaders & 77 Effects](docs/shaders/README.md), [Rendering & encoding](docs/rendering.md), [Studio & Player](docs/studio-and-player.md), and [CLI reference](docs/cli.md).
- **Developer Documentation ([`docs/dev/README.md`](docs/dev/README.md))**: Internal engineering guides for contributors — [Architecture](docs/dev/architecture.md), [Shader compiler & effects](docs/dev/shader-compiler.md), [Canvas, media & audio internals](docs/dev/canvas-and-media.md), and [Testing & stdlib workflow](docs/dev/testing-and-stdlib.md).
- **Agent Skills ([`skills/`](skills/))**: Ready-to-use skills for AI coding agents directing and authoring AnonMotion videos — [`anonmotion-director`](skills/anonmotion-director/SKILL.md), [`anonmotion-cli`](skills/anonmotion-cli/SKILL.md) (with `visuals`, `motion`, `shaders`, and `audio` references), [`reverse-video`](skills/reverse-video/SKILL.md), and [`video-styles`](skills/video-styles/SKILL.md).

---

<div align="center">

*Pure Go · Native GPU · **AnonMotion*** 🎸

</div>
