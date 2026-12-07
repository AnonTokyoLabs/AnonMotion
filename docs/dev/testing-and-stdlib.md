# Testing and standard library workflow

This guide describes how to modify the embedded TypeScript standard library,
keep IDE types in sync, run and update golden tests, and verify visual output.

## Editing the embedded standard library (`stdlib/`)

All `@anonmotion/*` modules live as TypeScript source files under `stdlib/`
and `stdlib/effects/` and are embedded into the Go binary via `//go:embed` in
[`stdlib/embed.go`](../../stdlib/embed.go).

When adding or changing a public stdlib module or export:

1. **Edit the module source** in `stdlib/<name>.ts` (or `stdlib/effects/*.ts`).
2. **Register new modules** in `stdlib.Modules` inside `stdlib/embed.go` using
   `pubMod(name, summary)` so `@anonmotion/<name>`, `anonmotion/<name>`, and
   `anon:<name>` resolve automatically and appear in `anonmotion stdlib`.
3. **Sync TypeScript declarations** in [`types/anonmotion.d.ts`](../../types/anonmotion.d.ts)
   (both the canonical module declaration and any umbrella re-exports in
   `declare module "anonmotion"`).
4. **Update user documentation** in `docs/` to match the new or changed API.
5. **Verify with tests**:
   ```sh
   CGO_ENABLED=0 go test -v ./internal/engine/...
   ```
   Remember that `stdlibCache` caches compiled stdlib modules in memory per
   process; restarting `go test` or rebuilding `anonmotion` picks up changes
   immediately.

## Running the test suite

Always run tests with `CGO_ENABLED=0`:

```sh
# Full repository test suite
CGO_ENABLED=0 go test ./...

# Engine package (loader, mount, shaders, effects, canvas2d, audio, prefetch, golden tests)
CGO_ENABLED=0 go test -v ./internal/engine/...

# Player package (clock, seek, trim, rate, events, live SetInputProps)
CGO_ENABLED=0 go test -v ./internal/player/...

# Race detector (note: -race requires cgo on most platforms; run pure-Go without -race too)
CGO_ENABLED=0 go test -count=1 ./...
```

### Engine test layout (`internal/engine/`)

| Test file | Coverage |
|---|---|
| `engine_test.go` | Composition loading, lifecycle, `calculateMetadata`, `setup`, frame rendering. |
| `loader_test.go` | ES module linking, JSON imports, multi-composition pruning, error reporting. |
| `composition_api_test.go` | `<Composition />`, `<Folder>`, pure component exports, `useAssets()`, HTML tags & `style={{ ... }}`, string `src={staticFile(...)}`. |
| `mount_test.go` | Stacking order, `zIndex`, `<Layer>` / `<Sequence>` overlay rules, `effects` on positioned elements. |
| `props_test.go` | Styles, transforms, live `SetProps()` reactivity, `defaultProps` merging. |
| `motion_test.go` | `motion={(el) => ...}` timelines, keyframes, stale-handle protection. |
| `canvas2d_test.go` | GPU `<Canvas mode="2d">`, `Path2D`, `createVirtualCanvas`, golden image check. |
| `shaders_bridge_test.go` | TS-to-Kage compiler, `shader.*`, `"use gpu"` helpers, closure capture, `Sampler`, diagnostics, custom Kage pixel shaders. |
| `shader/shader_test.go` | Compiler unit tests (`TransformJSShaders`, `CompileAST`, `FuseEffects`) driven by fixtures in `internal/engine/shader/testdata/` (including `testdata/errors/*.js` with `// want-err:`). |
| `effects_test.go` | Compilation and rendering of all 77 built-in GPU effects (`testdata/effects/all_77.tsx`). |
| `soundtrack_test.go` | Pass-1 audio-only pruning, envelope ramps, silent composition fast path. |
| `prefetch_test.go` | Multi-worker prefetch pool ordering and `<Sequence>` isolation. |
| `media_bridge_test.go` | GIF/WebP decoding, video sync, FFT `visualizeAudio`, waveforms. |
| `captions_test.go` | SRT/VTT parsing, serialization, and TikTok caption paging. |
| `encoder_test.go` / `export_formats_test.go` | Hardware encoder argument rewriting, GIF/WebP/WAV/MP3 export paths. |
| `stdlib_test.go` | Modular `@anonmotion/*` imports and alias resolution. |

## Golden image and JSON tests (`golden_test.go`)

All JS/TSX/shader test cases and structured/visual regression fixtures live as standalone files under `testdata/` (`internal/engine/testdata/` and `internal/engine/shader/testdata/`) — load them via `LoadFile` / `testdataPath` / `os.ReadFile` rather than embedding inline JS/TSX source strings in `*_test.go`.
`golden_test.go` provides three helpers:

- `assertGoldenText(t, path, got)`
- `assertGoldenJSON(t, path, got)`
- `assertGoldenPNG(t, path, img, maxChannelDiff, maxDiffRatio)` — compares
  rendered RGBA output against a reference PNG with a configurable
  per-channel tolerance (`maxChannelDiff`) and allowed outlier pixel ratio
  (`maxDiffRatio`) to absorb minor GPU driver rounding differences across
  Metal, D3D11, OpenGL, and CPU.

To regenerate golden fixtures after an intentional rendering change:

```sh
CGO_ENABLED=0 go test ./internal/engine -update
```

Inspect the diffed golden PNGs visually before committing.

## Visual smoke checks and CPU profiling

Before merging rendering, shader, or stdlib changes, run visual smoke checks
against the repository examples:

```sh
# List all 15 compositions in the master project
CGO_ENABLED=0 go run ./cmd/anonmotion list examples/project.tsx

# Render hero still frames for visual inspection
CGO_ENABLED=0 go run ./cmd/anonmotion still -frame 45 -o out/stills/promo.png examples/promo.tsx
CGO_ENABLED=0 go run ./cmd/anonmotion still -frame 45 -o out/stills/effects.png examples/effects-showcase.tsx

# Smoke-test full MP4 render + profile CPU hotspots
CGO_ENABLED=0 go run ./cmd/anonmotion render -cpuprofile out/render.prof -o out/promo.mp4 examples/promo.tsx
go tool pprof -top out/render.prof
```
