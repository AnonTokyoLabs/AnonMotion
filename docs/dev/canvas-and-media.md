# Canvas, media, and audio internals

This guide documents the three pure-Go subsystems under `internal/engine/`:
`canvas/`, `media/`, and `audio/` (plus their bridge files in
`internal/engine/`).

## GPU Canvas and Canvas 2D (`internal/engine/canvas/`)

Both vector `<Canvas>` (`internal/engine/canvas.go`) and HTML5
`<Canvas mode="2d">` (`internal/engine/canvas2d.go` + `stdlib/canvas.ts`)
compile frame drawing into an immutable slice of pure-Go `canvas.DrawCmd`
structs that can be produced off-thread in the prefetch pool and replayed
lock-free onto `*ui.Painter` during GPU painting (`canvas.Replay`).

### Command buffer transport

- **Vector `<Canvas>`**: JS method calls on `CanvasContext` append `DrawCmd`
  items directly into a Go slice on the active `workerVM`.
- **HTML5 `<Canvas mode="2d">`**: `stdlib/canvas.ts` implements the 2D state
  stack, `Path2D`, gradients, and `createVirtualCanvas` in TypeScript and
  encodes commands into a flat `Float32Array` plus a side string/object table.
  At the end of `draw(ctx)`, Go decodes the flat buffer once in
  `recordCanvas2DCommands`, minimizing JS↔Go call overhead on scenes with
  thousands of draw calls.

### Key files in `internal/engine/canvas/`

| File | Responsibility |
|---|---|
| `cmd.go` | `CmdKind`, `DrawCmd`, and recursive `Replay` (transform/clip stacks, rects, gradients, paths, text, images, triangle batches). |
| `gpu_tri.go` | Ear-clipping polygon triangulation and batched GPU instanced triangle / gradient-triangle rendering (`TriBatch`, `TriGradBatch`). |
| `gpu_stroke.go` | Analytic GPU stroke ribbon shader supporting line caps (`butt`, `round`, `square`), joins (`miter`, `round`, `bevel`), and dash patterns. |
| `gpu_text_stroke.go` | `TextStrokeCache` and GPU outlined text rendering. |
| `svg_path.go` | SVG `d` string parser (`M/L/H/V/C/S/Q/T/A/Z`), elliptical arc to cubic Bézier conversion, and `ui.Path` construction. |
| `path_ops.go` | Arc-length measurement, point/tangent lookup, path bounding box, reversal, scale/translate, and path interpolation for `@anonmotion/paths`. |
| `font_metrics.go` | Font metrics bridge backing `measureText`, `fitText`, `fillTextBox`, `ctx.measureText`, and 1-bit `rasterizeGlyph`. |

## Media decoding and remote cache (`internal/engine/media/`)

### Streaming FFmpeg video (`media/video.go`)

`VideoClip` provides thread-safe, bounded-memory decoding for `assets.video`:

- **Probe**: `probeVideoMeta` runs `ffprobe` once in `setup()` to read stream
  dimensions, rational frame rate, duration, audio presence, and pixel format.
  Pixel formats containing alpha (`yuva`, `rgba`, `bgra`, `argb`, `abgr`,
  `gbra`, `ya`) decode as RGBA (`w*h*4`); opaque streams decode as compact
  NV12 (`w*h*3/2`) and convert on upload.
- **Streaming + LRU cache**: Maintains a background `ffmpeg` stdout stream
  with a per-clip frame cache capped at `maxVideoCacheBytes = 280 MiB`
  (`48..240` frames depending on resolution) and `sync.Pool` backing buffers.
- **Seek policy**: Forward requests within `videoSeekMargin = 24` frames
  continue reading sequentially without respawning `ffmpeg`; larger jumps or
  backward seeks restart `ffmpeg` at the target timestamp.
- **Prefetch integration**: `VideoClip.Prefetch(frameIdx)` is invoked by the
  lookahead `prefetchPool` so frames are decoded before the GPU thread asks
  for them.

### Animated GIF and WebP (`media/gif.go`)

Pure-Go decoding of animated GIFs (including disposal methods and per-frame
delays) and animated WebP frames into cached `*ui.Bitmap` frames with
timestamp-to-frame-index lookup (`getGifFrameIndex`).

### Remote asset cache (`media/remote.go`)

- Any `http://` or `https://` path passed to `assets.sound`, `assets.image`,
  `assets.gif`, `assets.video`, or `assets.font` calls `FetchRemoteToCache`.
- Files are stored under `<os.UserCacheDir()>/anonmotion/remote/<sha256[:16]><ext>`.
- Per-path mutexes (`remoteDownloadMu`) and atomic `.part` → `os.Rename`
  writes make concurrent downloads safe across workers.
- `FetchGoogleFontFile` fetches Google Fonts CSS2 with a Go `User-Agent` to
  receive direct `.ttf`/`.otf` URLs and caches the font file via
  `FetchRemoteToCache`.

## Audio synthesis, mixing, and DSP (`internal/engine/audio/`, `audio_synth.go`, `soundtrack.go`)

### Procedural synthesizer (`audio_synth.go`)

`AssetRegistry.SynthesizeTrack` allocates a `float64` stereo buffer at
`48000 Hz`, evaluates the JS `TrackBuilder` callback once with a deterministic
xorshift64* PRNG (`0x9e3779b97f4a7c15`), mixes oscillators (`sine`,
`triangle`, `square`/`pulse`, `saw`, filtered `noise`), drum/SFX presets,
and resampled `sample()` clips, and normalizes into an immutable
`*render.Sound` + `*audio.PCM`. A guard flag (`alive`) rejects any attempt to
use the builder after the callback returns.

### Frame-accurate soundtrack mixer (`soundtrack.go`)

`mixSoundtrackFloat32(from, to)`:

1. Runs Pass 1 on a single headless `workerVM` (`vm.audioOnly = true`) with a
   `soundtrackCollector` recording every `audio()` cue per frame.
2. Tracks active voices by `voiceKey{soundID, origin, startSec, endSec, playbackRate}`
   across consecutive frames and linearly ramps volume from `prevVols[vk]` to
   `cue.volume` across the frame's sample slice to eliminate clicks on
   envelope changes.
3. Linearly resamples source PCM (`mixSoundPCM`) into the 48 kHz stereo
   output buffer and clamps to `[-1, 1]`.

### Pure-Go DSP & WAV (`internal/engine/audio/`)

- `pcm.go`: `PCM` buffer type and pure-Go 16-bit little-endian RIFF WAV
  writer (`WriteWAV`, used by `.wav` audio-only export).
- `analyze.go`: Pure-Go Radix-2 Cooley-Tukey FFT with Hann windowing, dB
  normalization, optional temporal smoothing (`visualizeAudio`), and windowed
  amplitude extraction (`visualizeAudioWaveform`).
