---
name: anonmotion-usage
description: How an AnonMotion TSX/TS programmatic video project is put together, authored, previewed, and verified — from defineComposition and defineProject through setup(assets), deterministic frame rendering, CLI still/render verification, and Go Player embedding. Use when starting a new AnonMotion composition or multi-composition project, structuring scenes and props, debugging render/setup/reload failures, or verifying visual output before handoff.
license: MIT
metadata:
  anonmotion: "0.1"
---

# Using AnonMotion

An AnonMotion video is a TypeScript or TSX module whose default export is
`defineComposition({...})` (or a registry from `defineProject([...])`).
AnonMotion bundles it in-process with `esbuild`, runs it on isolated pure-Go
ES-module VMs (`moejs`), and renders every frame directly on the GPU (Metal,
Direct3D 11, OpenGL, or CPU fallback) — no Node.js, no `node_modules`, and no
headless browser.

Every rule below follows from two core execution facts:
1. `setup(assets, props)` runs **once** on a boot VM and freezes immutable
   handles across all workers.
2. `render(props, assets)` runs **many times, out of order, on isolated
   worker VMs** — once in Pass 1 for audio cues (with visual trees pruned) and
   again in Pass 2 for GPU rendering (with multi-core lookahead prefetch).

## Where the rest is

| Material | Reached for |
|---|---|
| `../anonmotion-visuals/SKILL.md` | choosing the right visual tier (Tier 0 Native UI/Glass, Tier 1 Vector Canvas / Canvas 2D / SVG Path / Lottie, Tier 2 PixelCanvas & CRT), layout/stacking rules, media, fonts, and captions |
| `../anonmotion-motion/SKILL.md` | timeline staging (`Sequence`, `Series`, `Loop`, `Freeze`, `Camera`), the 3 layers of motion (frame math, `TransitionSeries` / morph / Magic Move, imperative `motion` timelines), and motion blur |
| `../anonmotion-shaders/SKILL.md` | choosing from the 77 built-in GPU effects vs. authoring custom TypeScript GPU shaders (`shader`, `shader.color`, `shader.layer`, `shader.distort`, `"use gpu"`), premultiplied alpha, and cross-GPU portability rules |
| `../anonmotion-audio/SKILL.md` | procedural 48 kHz soundtracks (`assets.track`, `assets.pluck`), `audio()` / `<Audio>` envelopes, Pass-1 pruning hygiene, and pure-Go FFT audio visualization |
| `docs/README.md` | full user-facing documentation index (`getting-started.md`, `compositions.md`, `timeline.md`, `motion.md`, `audio.md`, `media.md`, `rendering.md`, `studio-and-player.md`, `cli.md`) |
| `types/anonmotion.d.ts` | exact TypeScript & JSX signatures for every `@anonmotion/*` module |
| `anonmotion stdlib` | prints every embedded standard library module and alias compiled into the running binary |

## Project layout

Scaffold new multi-file films with `anonmotion init <dir>` or mirror its
modular layout:

```text
my-film/
└── src/
    ├── index.tsx         defineComposition (or defineProject), TransitionSeries, top-level audio
    ├── cues.json         single source of truth for fps, durationInFrames, and scene cue points
    ├── theme.ts          color palette, typography scale, spacing constants
    ├── audio.ts          soundtrack builder reading cues.json so audio and visuals stay locked
    └── scenes/
        ├── Intro.tsx     pure-visual scene modules (automatically skipped in Pass 1!)
        └── Outro.tsx
```

- Import standard library modules via `@anonmotion/<name>` (aliases
  `anonmotion/<name>` and `anon:<name>` also work). Never import npm packages
  or Node built-ins — AnonMotion resolves only embedded stdlib modules and
  relative `.tsx` / `.ts` / `.js` / `.json` paths.
- Keep `tsconfig.json` pointing `"jsxImportSource": "anonmotion"` and
  `"typeRoots": ["./types"]` for editor type checking.
- Share `cues.json` between `audio.ts` and scene files so beats, cuts, and
  SFX never drift apart.

## Composition lifecycle

```tsx
import { defineComposition, useFrame, Layer, audio } from "@anonmotion/core";
import { Column, Text } from "@anonmotion/ui";

type Props = { title: string };

export default defineComposition<Props>({
  id: "launch-clip",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 150,
  scale: 2,              // 960×540 DIPs rendered at full 1920×1080 pixels
  dark: true,
  background: "#0b1120",
  defaultProps: { title: "Hello AnonMotion" },

  calculateMetadata({ props, assets }) {
    // Optional: override durationInFrames, width, height, fps, or normalized props
  },

  setup(assets, props) {
    // Runs ONCE: preload images, videos, gifs, fonts, compiled shaders, synthesized audio
    return { chime: assets.pluck({ freq: 523.25, duration: 0.5, gain: 0.25 }) };
  },

  render(props, res) {
    const f = useFrame();
    audio(res.chime, { volume: 0.85 });
    return (
      <Layer>
        <Column fill align="center" justify="center">
          <Text fontSize={72} bold color="#f8fafc">{props.title}</Text>
        </Column>
      </Layer>
    );
  },
});
```

### Rules that bite

- **DIP scaling (`scale`)**: `1920×1080` with `scale: 2` lays out in
  `960×540` DIPs so font sizes (`fontSize: 48..84`) and native widgets keep
  natural proportions while rasterizing at full 1080p. Match all layout and
  `<Canvas>` coordinates to `width / scale` × `height / scale`.
- **JSON-serializable `setup()` output**: `setup()`'s return value is
  marshaled to JSON once and copied into each isolated worker VM. Return plain
  objects, arrays, primitives, and `assets.*` handles — never functions, class
  instances, or `Map`/`Set`.
- **All I/O and compilation in `setup()`**: Never load images, decode videos,
  register fonts, compile shaders, or synthesize tracks inside `render()`.
- **Strict determinism**:
  - Derive every frame from `useFrame()` (`f.exact`, `f.index`, `f.seconds`,
    `f.progress`) and `props`. Never call `Date.now()` or `performance.now()`.
  - Use `random("seed-" + i)` (`@anonmotion/core`) or `noise2D/3D/4D`
    (`@anonmotion/noise`). Never call `Math.random()`.
  - Never mutate module-level variables across frames inside `render()`;
    worker VMs do not share JS heaps and may evaluate frames out of order.
- **Lazy heavy drawing**: Put `<Canvas>` drawing inside `draw={(ctx) => ...}`
  and `<PixelCanvas>` pixel generation inside `pixels={() => rgba}` or
  `draw={(px) => ...}`. Top-level work in `render()` runs during Pass 1 and
  cannot be parallelized by Pass 2's prefetch pool.
- **Multi-composition projects**: Export `defineProject([compA, compB])` and
  select one with `-id <compID>`. Unrelated imported compositions are pruned
  before bundling when `-id` is specified.

## Previewing, rendering, and verifying

Always visually verify compositions before handoff — code that compiles can
still have clipped text, wrong DIP scaling, or off-beat entrances.

```sh
# 1. Inspect project compositions (when using defineProject)
anonmotion list path/to/project.tsx

# 2. Render key hero frames (hook, climax, transition midpoint, outro) and inspect PNGs
anonmotion still -frame 0   -o out/stills/hook.png   path/to/index.tsx
anonmotion still -frame 45  -o out/stills/hero.png   path/to/index.tsx
anonmotion still -frame 120 -o out/stills/outro.png  path/to/index.tsx

# 3. Interactive native GPU Studio preview (250 ms hot reload + synced audio)
anonmotion preview path/to/index.tsx
anonmotion preview -in 30 -out 120 -rate 0.5 path/to/index.tsx

# 4. Final video export
anonmotion render -o out/video.mp4 path/to/index.tsx
anonmotion render -ffmpeg -o out/video.mp4 path/to/index.tsx           # auto-probed GPU hardware encoder
anonmotion render -codec prores4444 -o out/alpha.mov path/to/index.tsx # transparent overlay (transparent: true)
anonmotion render -o out/preview.gif path/to/index.tsx                 # animated GIF (palettegen)
anonmotion render -o out/score.wav path/to/index.tsx                   # audio-only pure-Go WAV
```

Override props at render time with `-props '{"title":"Release 2.0"}'`, slice
frames with `-frames 60-120`, and force CPU rasterization in headless CI with
`-renderer cpu -ffmpeg -hwenc none`.

## Embedding in a Go desktop app

To embed live GPU composition playback in a MyGo Go app (see
`examples/player-demo/main.go` and `docs/studio-and-player.md`):

- Load with `eng, err := engine.LoadFile(path, engine.Options{...})`.
- Wrap in `p := player.New(eng, player.Options{Controls: true, AutoPlay: true, Loop: true})`
  and always `defer p.Close()`.
- Mount inside a MyGo view with `p.View(c).Fill()`.
- Drive live updates via `p.SetInputProps(map[string]any{...})`,
  `p.Play()` / `p.Pause()` / `p.SeekTo(frame)`, `p.SetInOutFrames(in, out)`,
  and `p.AddEventListener(player.EventFrameUpdate, fn)`.

## Done when

- `setup(assets)` returns only plain JSON-serializable data and `assets.*`
  handles; no I/O, `Math.random()`, `Date.now()`, or cross-frame mutable state
  exists in `render()`.
- At least three representative still frames (opening hook, hero climax,
  ending/transition) were rendered with `anonmotion still` and visually
  inspected for clipping, legibility, contrast, and layout alignment.
- Full export (`anonmotion render`) succeeds with zero JS errors.
