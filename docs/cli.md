# The anonmotion CLI

`anonmotion` renders compositions to video, images, and audio, previews them
in the native GPU Studio, inspects project registries and embedded modules,
and scaffolds new projects.

## Synopsis

```text
anonmotion render    [flags] <entry.tsx>
anonmotion still     [flags] <entry.tsx>
anonmotion preview   [flags] <entry.tsx>   (alias: studio)
anonmotion list      <entry.tsx>           (alias: ls)
anonmotion stdlib                          (alias: modules)
anonmotion init      [dir]
anonmotion doctor    [flags]
anonmotion benchmark [flags] [entry.tsx]   (alias: bench)
anonmotion clean     [flags]
```

Pass flags before the `<entry.tsx>` positional argument (standard Go `flag`
parsing).

## Common flags

Supported by `render`, `still`, and `preview`:

| Flag | Default | Description |
|---|---|---|
| `-id` | `""` | Composition `id` to select from a multi-composition entry file (`<Composition />` / `<Folder>`). Ignored for single-composition files. When set on a multi-composition entry, unrelated imported compositions are pruned before bundling. |
| `-props` | `""` | JSON object merged over the composition's `defaultProps` before `calculateMetadata`, `setup`, and `component` run, e.g. `-props '{"title":"Hello"}'`. |

## anonmotion render

```sh
anonmotion render [flags] <entry.tsx>
```

Renders a composition to a video file, animated image, audio track, or PNG
image sequence. The output format is determined by `-o`:

| Output `-o` | Format | Notes |
|---|---|---|
| `.mp4`, `.mov`, `.webm` | Video + audio | Uses system encoder by default, or FFmpeg with `-ffmpeg` / `-hwenc`. |
| `.gif` | Animated GIF | Two-pass FFmpeg `palettegen` + `paletteuse` with Sierra dithering; preserves transparency when `transparent: true`. |
| `.webp` | Animated WebP | FFmpeg `libwebp_anim` (`quality=85`); uses `yuva420p` when `transparent: true`. |
| `.wav` | 48 kHz stereo PCM | Pure-Go RIFF WAV writer; skips all GPU video rendering. |
| `.mp3` | Stereo MP3 | FFmpeg `libmp3lame` (`-q:a 2`); skips all GPU video rendering. |
| Pattern containing `%` (e.g. `frames/%04d.png`) | PNG sequence | Renders each frame in `[from, to)` via `render.Images`. |

Parent directories of `-o` are created automatically.

### Flags

| Flag | Default | Description |
|---|---|---|
| `-o` | `out.mp4` | Output file path or `printf`-style PNG sequence pattern. |
| `-frames` | `""` | Inclusive frame range `START-END` (e.g. `60-180`) or a single frame index `N`. Clamped to `[0, durationInFrames - 1]`. |
| `-codec` | `""` | Video codec: `h264`, `hevc` (alias `h265`), `prores`, `prores4444`, or `vp9`. Use `prores4444` or `vp9` to preserve alpha on `transparent: true` compositions. |
| `-renderer` | `auto` | Rasterizer backend: `auto`, `gpu`, or `cpu`. |
| `-workers` | `0` | Parallel worker count (`0` = automatic). Controls prefetch lookahead concurrency and multi-worker rendering when motion blur is enabled. |
| `-ffmpeg` | `false` | Encode through AnonMotion's async FFmpeg pipeline instead of the OS system encoder. |
| `-hwenc` | `auto` | Hardware encoder for FFmpeg: `auto`, `nvenc`, `qsv`, `amf`, `videotoolbox` (alias `vt`), or `none` (aliases `cpu`, `software`, `sw`). Setting `-hwenc` explicitly implies `-ffmpeg`. |
| `-cpuprofile` | `""` | Write a Go `pprof` CPU profile of the render run to the given file path. |

### Examples

```sh
# Hardware-accelerated H.264 MP4 via FFmpeg
anonmotion render -ffmpeg -o out/promo.mp4 examples/promo.tsx

# Software x264 in CI with CPU rasterizer
anonmotion render -renderer cpu -ffmpeg -hwenc none -o out/ci.mp4 examples/promo.tsx

# Transparent ProRes 4444 MOV overlay
anonmotion render -codec prores4444 -o out/overlay.mov my-overlay.tsx

# Render frames 60..119 of a specific project composition with custom props
anonmotion render -id bauhaus -frames 60-119 -props '{"accent":"#ff3b30"}' -o out/clip.mp4 examples/project.tsx

# Audio-only pure-Go WAV export
anonmotion render -o out/score.wav examples/promo.tsx
```

## anonmotion still

```sh
anonmotion still [flags] <entry.tsx>
```

Renders one or more frames of a composition to PNG files in a single engine and
GPU/CPU session (reusing bundle compilation, `setup(assets)`, fonts, and GPU
initialization across all frames). Does not mix audio.

### Flags

| Flag | Default | Description |
|---|---|---|
| `-frame` | `0` | Zero-based single frame index to render (mutually exclusive with `-frames`). |
| `-frames` | `""` | Batch frame spec in one session: comma-separated indices, inclusive ranges, and optional `:STEP` (e.g. `0,45,120`, `0,118-122,240`, `0-240:60`). |
| `-o` | `still.png` | Output PNG path, `printf` pattern (`out/stills/f%04d.png`), or directory (`out/stills/` -> `f%04d.png`). When multiple frames are given with a `.png` path lacking `%`, `_f%04d` is inserted automatically. |
| `-renderer` | `auto` | Rasterizer backend: `auto`, `gpu`, or `cpu`. |
| `-workers` | `0` | Parallel render workers (`0` = automatic: `1` shared GPU session, or multi-worker CPU). |

### Examples

```sh
# Batch-render hero beats and cut seams in one session (recommended)
anonmotion still -frames 0,45,118-122,179 -o out/stills/ examples/promo.tsx
anonmotion still -frames 0-150:30 -o out/stills/check_%04d.png examples/promo.tsx

# Render a single still frame
anonmotion still -frame 45 -o out/stills/hero.png examples/promo.tsx
anonmotion still -id synthwave -frame 90 -o out/stills/synthwave.png examples/project.tsx
```

## anonmotion preview

```sh
anonmotion preview [flags] <entry.tsx>
anonmotion studio  [flags] <entry.tsx>
```

Opens the native GPU Studio window with live playback, synchronized 48 kHz
audio, transport controls, multi-composition switching, and 250 ms automatic
hot reload. See [Studio and Player](studio-and-player.md).

### Flags

| Flag | Default | Description |
|---|---|---|
| `-frame` | `0` | Initial frame index on mount. |
| `-in` | `-1` | Optional inclusive trim start frame (`-1` = unset). |
| `-out` | `-1` | Optional inclusive trim end frame (`-1` = unset). |
| `-rate` | `1.0` | Playback rate multiplier in `[-10, 10]` (non-zero; negative values play in reverse, e.g. `-1`, `0.5`, `2`). |
| `-autoplay` | `true` | Start playing automatically when the window opens (`-autoplay=false` to open paused). |
| `-loop` | `true` | Loop playback within `[in, out]` (`-loop=false` to stop at end). |
| `-muted` | `false` | Start with audio muted. |
| `-no-controls` | `false` | Hide the built-in transport and timeline control bar. |

### Examples

```sh
# Loop frames 60..150 at half speed
anonmotion preview -in 60 -out 150 -rate 0.5 examples/promo.tsx

# Open a specific composition from a project paused on frame 90
anonmotion preview -id hud -frame 90 -autoplay=false examples/project.tsx
```

## anonmotion list

```sh
anonmotion list <entry.tsx>
anonmotion ls   <entry.tsx>
```

Inspects a single- or multi-composition entry file (`<Composition />`,
`<Folder>`, or exported component) and prints each composition's `id`,
dimensions, frame rate, frame count, and duration in seconds.

```text
 1. flat-vector              1920x1080  30fps  300 frames (10.00s)
 2. line-art                 1920x1080  30fps  300 frames (10.00s)
 ...
```

## anonmotion stdlib

```sh
anonmotion stdlib
anonmotion modules
```

Prints and searches every embedded TypeScript standard library declaration
(`types/*.d.ts`) and source file (`src/*.ts`) compiled into the binary.

Core APIs (`Composition`, `AbsoluteFill`, `Sequence`, `Img`, `Video`,
`OffthreadVideo`, `Audio`, `useFrame`, `useCurrentFrame`, `interpolate`,
`interpolateColors`, `spring`, `Easing`, etc.) live in `"anonmotion"`, while
specialized packages live under `@anonmotion/*` (`@anonmotion/canvas`,
`@anonmotion/shader`, `@anonmotion/effects`, `@anonmotion/three`,
`@anonmotion/transitions`, `@anonmotion/layout-utils`, `@anonmotion/fonts`,
`@anonmotion/google-fonts`, etc.).

## anonmotion init

```sh
anonmotion init [dir]
```

Scaffolds a modular multi-file AnonMotion project in `dir` (default `.`),
creating `src/theme.ts`, `src/cues.json`, `src/audio.ts`,
`src/scenes/Intro.tsx`, and `src/index.tsx`.

## anonmotion doctor

```sh
anonmotion doctor [flags]
```

Probes the host environment and reports system info, GPU/CPU renderer
availability, `ffmpeg` and `ffprobe` binaries, supported FFmpeg hardware and
software video encoders (H.264 / HEVC and Linux VAAPI device), disk cache
usage, and actionable warnings.

### Flags

| Flag | Default | Description |
|---|---|---|
| `-fast` | `false` | Skip FFmpeg hardware encoder probing for a faster offline check. |
| `-json` | `false` | Emit a machine-readable JSON report. |

## anonmotion benchmark

```sh
anonmotion benchmark [flags] [entry.tsx]
anonmotion bench     [flags] [entry.tsx]
```

Benchmarks rendering and encoding throughput across a configurable matrix of
renderers, encoders, and worker counts, then highlights the fastest video
pipeline. Omit `<entry.tsx>` to run the built-in 1080p synthetic TSX benchmark
scene, or pass your own composition file (supports `-id` and `-props`).

### Flags

| Flag | Default | Description |
|---|---|---|
| `-frames` | `""` | Inclusive frame range `START-END` (or prefix count `N`) for an entry file, or frame count `N` for the synthetic benchmark (default `60`). |
| `-width`, `-height` | `1920`, `1080` | Resolution for the built-in synthetic benchmark (ignored when `<entry.tsx>` is provided). |
| `-runs` | `2` | Number of timed runs per matrix cell. |
| `-warmup` | `1` | Number of untimed warmup runs per matrix cell. |
| `-renderers` | `auto` | Comma-separated renderers to test (`auto`, `gpu`, `cpu`). |
| `-encoders` | auto matrix | Comma-separated encoders (`frames`, `system`, `ffmpeg`, or `ffmpeg:<hwenc>` such as `ffmpeg:nvenc` or `ffmpeg:none`). Defaults to `frames,system,ffmpeg` when FFmpeg is installed. |
| `-workers` | `0` | Comma-separated worker counts (`0` or `auto`, e.g. `1,2,4,8`). |
| `-codec` | `h264` | Video codec: `h264`, `hevc`, `prores`, `prores4444`, or `vp9`. |
| `-preset` | `""` | Software `x264`/`x265` preset when benchmarking FFmpeg software encoding. |
| `-json` | `false` | Emit a machine-readable JSON report. |

### Examples

```sh
# Run the built-in 1080p synthetic benchmark across default encoders
anonmotion benchmark

# Compare GPU vs CPU and worker counts on a real composition
anonmotion benchmark -frames 0-59 -renderers gpu,cpu -encoders frames,ffmpeg -workers 1,4 examples/promo.tsx

# Output JSON for CI or AI coding agents
anonmotion benchmark -json -frames 30
```

## anonmotion clean

```sh
anonmotion clean [flags]
```

Removes AnonMotion's disk cache (downloaded remote media and Google Fonts under
`<UserCacheDir>/anonmotion`) and stray `.anonmotion-*` / `anonmotion-bench-*`
temporary files. When neither `-cache` nor `-temp` is specified, both are
cleaned.

### Flags

| Flag | Default | Description |
|---|---|---|
| `-dry-run` | `false` | Preview files and disk space that would be freed without deleting anything. |
| `-cache` | `false` | Clean only the remote media and Google Fonts disk cache. |
| `-temp` | `false` | Clean only stray temporary files. |
| `-json` | `false` | Emit a machine-readable JSON result. |

## Environment variables

| Variable | Description |
|---|---|
| `CGO_ENABLED` | Set to `0` when building or installing from source; AnonMotion compiles in pure Go with no C toolchain. |
