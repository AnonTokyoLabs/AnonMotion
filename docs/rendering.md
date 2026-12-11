# Rendering and encoding

AnonMotion renders frames directly through MyGo's GPU backend (or CPU
fallback) and encodes video either with the operating system's native media
encoders or with AnonMotion's async FFmpeg hardware-encoding pipeline.

## Renderers (`-renderer`)

| Mode | Behavior |
|---|---|
| `auto` (default) | Uses the platform's GPU backend (Metal on macOS, Direct3D 11 on Windows, OpenGL on Linux) and falls back to CPU if no GPU device is available. |
| `gpu` | Requires hardware GPU rasterization. |
| `cpu` | Pure-Go software rasterization, including CPU evaluation of Kage GPU shaders. Ideal for headless CI containers without GPU drivers. |

The GPU and CPU renderers share the same shader IR and layout engine and
produce matching pixels within floating-point rounding.

## Output formats and codecs

The output container or format is chosen from `-o` (or the `outPath` passed to
`Engine.RenderVideoWithOptions`):

| Target | Extension / Pattern | Codec / Pipeline | Alpha support |
|---|---|---|---|
| MP4 | `.mp4` | H.264 (default) or HEVC (`-codec hevc`) | No |
| QuickTime MOV | `.mov` | H.264, HEVC, ProRes (`prores`), or ProRes 4444 (`prores4444`) | Yes with `prores4444` (`yuva444p10le`) |
| WebM | `.webm` | VP9 (`-codec vp9`, `libvpx-vp9`) | Yes (`yuva420p`) |
| Animated GIF | `.gif` | FFmpeg 2-pass `palettegen` + `paletteuse` (Sierra dithering, infinite loop) | Yes (`reserve_transparent=1`) |
| Animated WebP | `.webp` | FFmpeg `libwebp_anim` (`quality=85`, infinite loop) | Yes (`yuva420p`) |
| PNG sequence | `frames/%04d.png` | Pure-Go PNG encoder (`render.Images`) | Yes |
| Single / batch stills | `anonmotion still` (`-frame` / `-frames`) | Pure-Go PNG encoder (`Engine.RenderStills`) | Yes |
| WAV audio | `.wav` | Pure-Go 48 kHz stereo `pcm_s16le` RIFF WAV (skips GPU rendering) | — |
| MP3 audio | `.mp3` | FFmpeg `libmp3lame -q:a 2` (skips GPU rendering) | — |

To preserve transparency in `prores4444`, `vp9`, `.gif`, `.webp`, or PNG
outputs, pass `transparent` (`transparent={true}`) on `<Composition />`.

## System encoder vs. FFmpeg pipeline (`-ffmpeg` and `-hwenc`)

By default, `anonmotion render` uses MyGo's system encoder (VideoToolbox on
macOS, Media Foundation on Windows, GStreamer on Linux), which requires no
external `ffmpeg` binary.

Pass `-ffmpeg` (or `-hwenc <mode>`) to use AnonMotion's async FFmpeg pipeline
with runtime-probed GPU hardware encoders:

```sh
# Auto-probe the fastest hardware encoder on this machine
anonmotion render -ffmpeg -o out/video.mp4 examples/promo.tsx

# Force a specific hardware or software encoder
anonmotion render -ffmpeg -hwenc nvenc -o out/video.mp4 examples/promo.tsx
anonmotion render -ffmpeg -hwenc none  -o out/video.mp4 examples/promo.tsx
```

### Hardware encoder probing (`-hwenc`)

For H.264 and HEVC, AnonMotion probes `ffmpeg`'s encoder list and tests the
host GPU driver once per process (caching results):

| `-hwenc` value | Candidates tested |
|---|---|
| `auto` (default) | macOS: `videotoolbox`; Windows/Linux: `nvenc`, then `qsv`, then `amf`; falls back to software `libx264` / `libx265` if none succeed. |
| `nvenc` | `h264_nvenc` / `hevc_nvenc` |
| `qsv` | `h264_qsv` / `hevc_qsv` |
| `amf` | `h264_amf` / `hevc_amf` |
| `videotoolbox` / `vt` | `h264_videotoolbox` / `hevc_videotoolbox` |
| `none` / `cpu` / `software` / `sw` | `libx264` (`-crf 18 -preset fast`) / `libx265` (`-crf 22 -preset fast -tag:v hvc1`) |

When using the `anonmotion` CLI with `-ffmpeg`, AnonMotion streams raw BGRA
frames directly from GPU readback into the selected hardware encoder without
an extra pixel-format conversion copy.

## Two-pass execution and parallel prefetch

Video export runs in two coordinated passes:

1. **Pass 1 (soundtrack mix)**: Runs on a headless VM to collect `audio()`
   cues across `[from, to)` and mix the 48 kHz stereo soundtrack. Modules that
   never reference audio are pruned statically by the loader, and lazy
   `<Canvas draw>` / `<PixelCanvas pixels>` callbacks are skipped.
2. **Pass 2 (visual render + encode)**: When a composition uses `<Canvas>`,
   `<PixelCanvas>`, or `<Video>`, AnonMotion precomputes JS draw commands,
   pixel buffers, and video frames ahead of time across multiple CPU cores
   (tunable via `-workers`) with bounded memory so the GPU and video encoder
   stay saturated even on long videos.

When composition-wide `motionBlur` is enabled (`samples > 1`), sub-frame
rasterization fans out across parallel workers automatically. For details on
the internal prefetch pool and encoder pipeline, see
[Architecture](dev/architecture.md).

## Frame ranges and static holds

- Pass `-frames START-END` (inclusive) or `-frames N` to render a subset of
  the timeline without editing the composition.
- When consecutive frames produce identical scene graphs (for example, a title
  slide holding still), MyGo skips redundant GPU redraws automatically.

## Performance guidelines

- **Keep heavy work inside lazy callbacks**: place Canvas 2D drawing inside
  `<Canvas draw={(ctx) => ...}>` and pixel buffer generation inside
  `<PixelCanvas pixels={() => rgba}>` so Pass 1 skips them and Pass 2
  parallelizes them across CPU cores.
- **Move expensive per-pixel loops to GPU shaders**: replace CPU pixel loops
  with `@anonmotion/shader` (`shader(...)`) or built-in `@anonmotion/effects`
  whenever computing procedural backgrounds, noise, lighting, or post-process
  passes.
- **Preload everything in `setup(assets)`**: load images, videos, fonts,
  shaders, and synthesized tracks once in `setup` rather than recreating data
  per frame.
- **Profile renders**: pass `-cpuprofile render.prof` to `anonmotion render`
  and inspect with `go tool pprof` when tuning JS vs. GPU bottlenecks.
