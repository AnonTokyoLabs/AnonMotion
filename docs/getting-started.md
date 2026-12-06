# Getting started

AnonMotion compiles TypeScript and TSX video compositions into a single
pure-Go rendering pipeline. You can author videos in any editor with
TypeScript support, preview them in a native GPU window with hot reload, and
render stills, PNG sequences, audio tracks, or hardware-encoded MP4s from the
command line.

## Install

Install [Go](https://go.dev/dl/) 1.27 or later. AnonMotion builds with
`CGO_ENABLED=0` and has no Node.js or browser dependencies.

```sh
# Linux / macOS
CGO_ENABLED=0 go install github.com/AnonTokyoLabs/AnonMotion/cmd/anonmotion@latest
```

```powershell
# Windows PowerShell
$env:CGO_ENABLED = "0"
go install github.com/AnonTokyoLabs/AnonMotion/cmd/anonmotion@latest
```

From a local checkout of the repository, you can either build the binary or
run commands directly with `go run`:

```sh
CGO_ENABLED=0 go build -o out/anonmotion ./cmd/anonmotion
CGO_ENABLED=0 go run ./cmd/anonmotion preview examples/promo.tsx
```

Install [FFmpeg](https://ffmpeg.org/) on `PATH` if you plan to use `-ffmpeg`
hardware encoding, `<Video>` clip decoding, or `.gif`, `.webp`, and `.mp3`
exports.

## Create a project

`anonmotion init` scaffolds a modular multi-file composition project:

```sh
anonmotion init my-film
```

```text
my-film/
└── src/
    ├── index.tsx         defineComposition entry, TransitionSeries, vignette layer
    ├── theme.ts          shared color palette tokens
    ├── cues.json         shared FPS, duration, and scene timing constants
    ├── audio.ts          procedural 48 kHz soundtrack builder
    └── scenes/
        └── Intro.tsx     opening scene component with spring + glow
```

Because AnonMotion resolves `@anonmotion/*` imports from the embedded standard
library (`//go:embed`), the project needs no `package.json` or `node_modules`.
To enable IDE autocompletion and type checking in your editor, point
`tsconfig.json` at AnonMotion's bundled type definitions (`types/anonmotion.d.ts`):

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "jsxImportSource": "anonmotion",
    "strict": true,
    "noEmit": true,
    "typeRoots": ["./types"]
  }
}
```

## Preview in Studio

Open the project in the native GPU Studio window:

```sh
anonmotion preview my-film/src/index.tsx
```

Studio compiles your entry file, synthesizes the soundtrack in the background,
and plays the composition on the GPU with synchronized 48 kHz audio. Every
250 ms it checks all imported `.tsx`, `.ts`, and `.json` files for changes:
save a file in your editor and Studio reloads the composition in place while
preserving your playhead position. If a reload has a syntax or runtime error,
Studio shows the error banner without crashing and recovers automatically on
your next valid save.

Key transport controls:

- **Space** or click stage: play / pause
- **Left / Right**: step one frame (hold **Shift** to jump 10 frames)
- **Home / End**: jump to start / end of the active `[in, out]` range
- **M / L / F**: toggle mute, loop, or fullscreen

See [Studio and Player](studio-and-player.md) for trim flags (`-in`, `-out`),
variable/reverse playback (`-rate`), and multi-composition switching.

## Render stills and video

Inspect individual hero frames before rendering a full video:

```sh
anonmotion still -frame 0  -o out/hook.png  my-film/src/index.tsx
anonmotion still -frame 45 -o out/hero.png  my-film/src/index.tsx
anonmotion still -frame 120 -o out/outro.png my-film/src/index.tsx
```

Render the full video:

```sh
# System encoder (VideoToolbox / Media Foundation / GStreamer)
anonmotion render -o out/my-film.mp4 my-film/src/index.tsx

# Async FFmpeg pipeline with auto-probed GPU hardware encoding
anonmotion render -ffmpeg -o out/my-film.mp4 my-film/src/index.tsx
```

Override composition props or render a slice of frames from the CLI:

```sh
anonmotion render -props '{"title":"Launch Day"}' -frames 0-74 -o out/intro.mp4 my-film/src/index.tsx
```

Export other formats by changing the output extension or pattern:

```sh
anonmotion render -o out/preview.gif my-film/src/index.tsx
anonmotion render -o out/preview.webp my-film/src/index.tsx
anonmotion render -o out/frames/%04d.png my-film/src/index.tsx
anonmotion render -o out/soundtrack.wav my-film/src/index.tsx
```

## Inspect built-in modules and examples

List every embedded standard library module and its import aliases:

```sh
anonmotion stdlib
```

List all compositions in a multi-composition `defineProject([...])` file:

```sh
anonmotion list examples/project.tsx
```

Render one composition from a project by its `-id`:

```sh
anonmotion preview -id synthwave examples/project.tsx
anonmotion still -id 3d-render -frame 45 -o out/raymarch.png examples/project.tsx
```

## Next steps

- [Compositions](compositions.md): lifecycle, `setup(assets)`, dynamic
  metadata, and determinism.
- [Timeline and staging](timeline.md): `<Sequence>`, `<Series>`, `<Loop>`,
  `<Layer>`, `<Freeze>`, and `<Camera>`.
- [Motion and transitions](motion.md): springs, Oklab colors,
  `<TransitionSeries>`, Keynote morph, and timelines.
- [Visual primitives and UI](ui/README.md): layout, Canvas 2D, pixel art, and
  captions.
- [Shaders and effects](shaders/README.md): pure-TypeScript GPU shaders and
  the 77 built-in effects.
- Explore the repository examples:
  - [`examples/promo.tsx`](../examples/promo.tsx): product launch promo using
    Keynote character morph, imperative timelines, Oklab colors, native
    widgets, and GPU shine/glow.
  - [`examples/effects-showcase.tsx`](../examples/effects-showcase.tsx):
    contact sheet demonstrating effects across all 7 categories.
  - [`examples/project.tsx`](../examples/project.tsx): master project uniting
    15 motion design styles (flat vector, line art, isometric, 3D raymarching,
    cel boil, collage, liquid, morph, Bauhaus, synthwave, aurora glass,
    hanazi, paperclip, 8-bit pixel CRT, and HUD).
  - [`examples/player-demo/main.go`](../examples/player-demo/main.go):
    standalone native Go desktop app embedding `player.Player`.
