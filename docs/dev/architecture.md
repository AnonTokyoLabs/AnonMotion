# Architecture

This document covers AnonMotion's end-to-end execution pipeline, module
loader, VM concurrency model, UI mounting, lookahead prefetch pool, and
hardware video encoding proxy.

## End-to-end pipeline

```text
  entry.tsx (+ local .ts/.tsx/.json)       stdlib/*.ts (//go:embed)
                │                                    │
                ▼                                    ▼
      [1. Project Pruning]                    esbuild (ES2022)
      (drops unused comps when -id set)              │
                │                                    ▼
                ▼                      [JS Shader AST Transform]
      [2. esbuild Transform (ES2022 + JSX)]          │
                │                                    ▼
                ▼                              stdlibCache
      [3. JS Shader AST Transform]                   │
      (moejs/syntax -> TinyFunc + __gpu)             │
                │                                    │
                ▼                                    │
      [4. Static Audio & Precomp Analysis]           │
                │                                    │
                └──────────────► moejs.Link ◄────────┘
                                     │
                                     ▼
                           [5. Boot VM Init]
                      calculateMetadata() → setup(assets)
                         → immutable AssetRegistry
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
       [Pass 1: Audio Pass]                    [Pass 2: Visual Pass]
       Headless VM, audio-free                 Bounded prefetchPool (N VMs)
       modules pruned, lazy draw               precomputes Canvas cmds,
       callbacks skipped →                     PixelCanvas bitmaps, Video
       48 kHz stereo PCM mix                   decode prefetch
                 │                                       │
                 │                                       ▼
                 │                             [Mount → MyGo ui.Context]
                 │                             Layout, GPU shaders, effects,
                 │                             Canvas/Canvas2D GPU draws
                 │                                       │
                 └───────────────► Encoder ◄─────────────┘
                      System encoder OR zero-copy BGRA FFmpeg proxy
                      (NVENC / QSV / AMF / VideoToolbox / x264 / GIF / WebP)
```

Runtime dependencies are all pure Go:
- JavaScript ES-module VM: [`github.com/MoeForge/moejs`](https://github.com/MoeForge/moejs)
- TypeScript / TSX transformer: `github.com/evanw/esbuild/pkg/api`
- Native GPU UI, Kage shaders, audio playback, and video render plugin:
  [`github.com/egoist/mygo`](https://github.com/egoist/mygo)

## Module loading and static pruning (`internal/engine/loader.go`)

1. **Multi-composition project pruning**: When `LoadModuleFileForComposition`
   receives a non-empty `compositionID`, `tryPruneProjectEntry` inspects
   multi-composition entry files (entries composing imported `<Composition />`
   modules) and rewrites the entry so only the selected composition module is
   imported before traversing local files.
2. **esbuild transform**: Transforms `.tsx`/`.ts`/`.js` to `ES2022` ES modules
   with automatic JSX (`jsxImportSource: "anonmotion"`). Local `.json` files
   are wrapped as `export default <json>;`.
3. **JS shader AST transform**: `shader.TransformJSShaders` parses the ES2022
   output with `moejs/syntax`, registers `"use gpu"` and `shader[.<kind>](...)`
   ASTs in `tinyFuncRegistry`, and rewrites them into `__gpu(...)` / `.__ast(...)`
   calls capturing free variables. See [Shader compiler and effects](shader-compiler.md).
4. **Stdlib caching**: Embedded `stdlib/*.ts` modules are transformed,
   compiled into `*moejs.Module`, and cached process-wide in
   `stdlibCache` (`sync.Map`). Bare specifiers resolve via `stdlib.Resolve`
   (`anonmotion` and `@anonmotion/*`). `@anonmotion/canvas` is also
   compiled lazily as a classic IIFE script (`compileCanvasScript`) when
   `<Canvas mode="2d">` is used without an explicit import.
5. **Static audio reachability**: Each local file is scanned for direct audio
   usage (`audio`, `<Audio>`, `<Video>`, `<OffthreadVideo>`). Reachability propagates backwards
   through `localDeps` until fixpoint. Modules that cannot reach audio have
   `__amNoAudio` attached to their exported functions (`appendNoAudioTags`).
   During Pass 1, `canSkipAudioFreeComponent` skips calling tagged components
   whose props contain no audio-producing elements or callbacks.
6. **Precomputation detection**: `moduleMayNeedPrecomp` checks whether any
   loaded module touches `<Canvas>`, `<PixelCanvas>`, `<Video>`, or `<ThreeCanvas>` so
   `Engine.NeedsPrefetchPool()` only spawns background prefetch workers when
   needed.

## Isolated VM pool and `AssetRegistry` (`engine.go`, `assets.go`)

- `moejs.Runtime` is single-threaded and never shared across goroutines.
- `newEngine` creates a boot VM (`defaultWorkerMemoryLimit = 64 MiB`),
  selects the composition, merges `defaultProps` + `opts.Props`, runs
  `calculateMetadata` (if present), and runs `setup(assets, props)`.
- `setup` registers immutable resources in `AssetRegistry` (sounds, raw PCM,
  bitmaps, GIF clips, streaming video clips, compiled Kage shaders, cached
  parsed SVG paths) and returns a JSON-serializable object stored in
  `Engine.assetsJSON`.
- Every render context (`*ui.Context`) lazily creates and caches its own
  `workerVM` inside `Engine.vms` (`sync.Map`). Each `workerVM` instantiates
  the linked module graph, parses `assetsJSON` once, and compares its local
  `propsGen` against `Engine.propsGen` so live `SetProps()` calls only
  re-parse `propsJSON` on change.

## Mounting, stacking, and effect chains (`mount.go`, `props.go`, `motion.go`)

`workerVM.render` invokes the composition's `component(props, assets)` (with
`useAssets()` backed by `vm.assetsVal`) and recursively walks the returned
virtual element tree in `mountValue`, emitting immediate-mode MyGo `ui` calls:

- **Stage stacking (`siblingStack`)**: Inside compositing stages (`<AbsoluteFill>`,
  `<Sequence>`, `<Camera>`, or the composition root when no explicit flex
  props like `gap`/`padding`/`align`/`justify` are set):
  - `shouldOverlayFill` places subsequent `fill` children as full-stage
    overlays rather than splitting column height.
  - `assignSiblingZ` increments z-bands whenever an in-flow sibling follows
    an absolute sibling so document paint order is preserved, while still
    honoring explicit `zIndex`.
- **Effect chaining**: `collectEffectsProp` compiles each `EffectDescriptor.kage`
  lazily via `shader.GetCachedDynamic` (cached process-wide). When multiple
  effects are attached to a single element or `<AbsoluteFill>`, `mount` nests wrapper
  containers from innermost to outermost, keeping outer layout/positioning
  props on the outermost node so each pass samples the previous pass's
  rendered pixels.
- **Native motion bridge (`motion.go`)**: Elements with `motion={(el) => ...}`
  receive a JS handle bridged directly to MyGo's element-scoped motion APIs
  (`AnimateTo`, `Spring`, `AnimateColor`, `Keyframes`, `Timeline`).

## Two-pass video export and lookahead prefetch (`prefetch.go`)

`videoPassState` coordinates the two passes inside `Engine.RenderVideo*`:

1. **Pass 1 (audio)**: Identifies the first headless `*ui.Context` passed by
   MyGo's audio-mixing pass (`isAudioPass`) or runs directly in
   `mixSoundtrackFloat32` with `vm.audioOnly = true`. Pure-visual components
   and lazy draw callbacks are skipped.
2. **Pass 2 (visual + prefetch)**: If `Engine.NeedsPrefetchPool()` is true,
   `startPrefetchPool` launches `workers` goroutines (`min(GOMAXPROCS, 6)` by
   default) bounded by a lookahead semaphore of size `max(workers*2, 4)`.
   Each worker runs its own bound `workerVM` and calls
   `vm.precomputeFrame(frameIdx)` with `vm.ctx = nil` and `vm.precompOut = pf`,
   recording `<Canvas>` command slices, `<PixelCanvas>` bitmaps, and kicking
   off `VideoClip.Prefetch(targetFrame)` in exact depth-first mount order.
   The GPU render thread pops `pf.nextCanvas()` / `pf.nextBitmap()` in the
   same deterministic order without blocking on JS computation.

## Zero-copy FFmpeg hardware proxy (`encoder.go`, `export_formats.go`)

`mygo/plugins/render` invokes its configured `FFmpeg` binary and pipes raw
BGRA frames directly from GPU readback. To plug AnonMotion's probed hardware
encoders (`h264_nvenc`, `hevc_nvenc`, `h264_qsv`, `h264_amf`,
`h264_videotoolbox`, etc.) into that zero-copy pipe without an extra pixel
format copy:

1. `cmd/anonmotion/main.go` calls `engine.InitFFmpegProxy()` at the very top
   of `main()`.
2. During `-ffmpeg` renders, `renderVideoFastFFmpeg` probes hardware encoders
   (cached in `ffmpegEncodersCache` / `hwProbeCache`), sets `videoOpts.FFmpeg`
   to `os.Executable()`, and sets three internal environment variables:
   - `ANONMOTION_FFMPEG_PROXY=1`
   - `ANONMOTION_FFMPEG_BIN=<resolved ffmpeg path>`
   - `ANONMOTION_FFMPEG_VIDEO_ARGS=<JSON array of -c:v ... flags>`
3. When `render.Video` spawns the executable as its FFmpeg child,
   `InitFFmpegProxy()` intercepts execution, calls `rewriteFFmpegVideoArgs`
   to swap the `-c:v` block for the probed hardware encoder arguments, strips
   the proxy env vars, and execs the real `ffmpeg` with inherited
   `stdin`/`stdout`/`stderr`.

Animated `.gif` (`palettegen` + `paletteuse`), animated `.webp`
(`libwebp_anim`), pure-Go `.wav`, and FFmpeg `.mp3` exports are handled
separately in `export_formats.go`.

## Studio hot reload and `internal/player`

- **`internal/player`**: Owns playback state (`exactFrame`, `currentFrame`,
  `playbackRate`, `[inFrame, outFrame]`, `loop`, `volume`, `muted`),
  asynchronously mixes the composition soundtrack on `SetEngine` / `New`,
  synchronizes `mygo/audio.Player` (with loop range and pitch-preserving
  speed for positive rates), and drives frame advancement via `c.After(...)`
  in `stepClock`.
- **`internal/studio`**: Wraps `player.Player` in a `mygo.Window`, polls
  `os.Stat` mtimes on `eng.Files()` every 250 ms in `watchAndReload`,
  reloads `engine.LoadFile` off the UI thread, and swaps the new engine into
  `player.SetEngine(newEng, true)` via `win.Update(...)`.
