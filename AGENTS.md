# AGENTS.md — AnonMotion Developer & Agent Guide

This file documents the repository layout, build/test commands, and engineering invariants for contributors and coding agents working in AnonMotion.

## Repository Structure

```text
AnonMotion/
├── cmd/anonmotion/           # CLI entrypoint (render, still, preview, list, stdlib, init, doctor, benchmark, clean)
├── internal/
│   ├── encoder/              # Hardware/software FFmpeg video/GIF/WebP/WAV/MP3 encoding, proxy, chunked pipeline
│   ├── engine/               # Core TSX/TS VM engine, loader, mount, prefetch, tests
│   │   ├── audio/            # Pure-Go PCM, WAV writer, Radix-2 FFT spectrum & waveform DSP
│   │   ├── canvas/           # GPU Canvas/Canvas2D shaders (tri, stroke ribbon, text stroke, SVG path, font metrics)
│   │   ├── media/            # Pure-Go GIF/WebP decoder, streaming FFmpeg video frames, HTTP remote cache
│   │   ├── shader/           # TypeScript -> Kage GPU shader compiler & built-in preset/effect shaders
│   │   └── testdata/         # Golden test fixtures and reference images
│   ├── player/               # Embeddable native GPU Player component & synchronized audio playback
│   └── studio/               # Native desktop preview studio with 250ms hot reload
├── stdlib/                   # Embedded TypeScript standard library (//go:embed)
│   └── effects/              # 77 composable GPU effects across 7 categories
├── types/                    # IDE TypeScript & JSX type definitions (anonmotion.d.ts)
├── examples/                 # Promo, effects showcase, native player demo, and 15 motion design styles
├── docs/                     # External user documentation (docs/) & internal dev docs (docs/dev/)
├── skills/                   # Agent skills for authoring AnonMotion videos (usage, visuals, motion, shaders, audio)
└── .agents/skills/           # Underlying MyGo UI/drawing/motion skills for Go engine contributors
```

## Build & Test Commands

AnonMotion must always build and pass tests in pure Go with **`CGO_ENABLED=0`**.

### Linux / macOS
```bash
# Full pure-Go test suite
CGO_ENABLED=0 go test ./...

# Verbose test run for a single package
CGO_ENABLED=0 go test -v ./internal/engine/...
CGO_ENABLED=0 go test -v ./internal/player/...

# Build CLI binary
CGO_ENABLED=0 go build -o out/anonmotion ./cmd/anonmotion
```

### Windows PowerShell
```powershell
$env:CGO_ENABLED = "0"
go test ./...
go test -v ./internal/engine/...
go build -o out/anonmotion.exe ./cmd/anonmotion
```

### Visual Verification & Render Smoke Checks
```powershell
# Inspect compositions in a multi-composition project
go run ./cmd/anonmotion list examples/project.tsx

# Batch-render still frames in a single session for visual inspection (hook, hero climax, outro)
go run ./cmd/anonmotion still -frames 0,45,120 -o out/stills/ examples/promo.tsx

# Render full MP4 (add -ffmpeg for async hardware-encoded pipeline)
go run ./cmd/anonmotion render -o out/promo.mp4 examples/promo.tsx

# Launch native GPU Studio preview
go run ./cmd/anonmotion preview examples/promo.tsx
```

## Key Engineering Invariants

1. **Zero cgo (`CGO_ENABLED=0`)**: Never introduce cgo dependencies; all builds and tests must succeed with `CGO_ENABLED=0`.
2. **Embedded Standard Library**: Changes to `stdlib/*.ts` or `stdlib/effects/*.ts` are embedded into the Go binary via `//go:embed` in `stdlib/embed.go`. Keep `types/anonmotion.d.ts` in sync when adding or modifying public TS exports.
3. **Deterministic Parallel Rendering**: Worker VMs evaluate frames concurrently. Compositions and stdlib code must be deterministic functions of frame index / exact frame time and seeded `random(seed)` — never `Math.random()` or `Date.now()`.
4. **Audio-Pass Pruning**: Pass 1 collects audio cues and prunes pure-visual subtrees; keep heavy Canvas/PixelCanvas drawing inside lazy callbacks (`draw={(ctx) => ...}` / `pixels={() => rgba}`) so Pass 1 skips them and Pass 2 parallelizes across CPU cores.
5. **GPU Shader Portability (D3D11 / Metal / OpenGL / CPU)**: When editing shaders in `internal/engine/shader/` or `stdlib/effects/`, ensure generated Kage code stays valid across D3D11 FXC, Metal, OpenGL, and CPU fallback (e.g., avoid `discard()` with `ctx.backdrop.sample(pos)` / Kage `backdropSample(pos)`, declare scalar uniforms as `float`, avoid Go keywords as identifiers).
6. **Skills**: Read `skills/anonmotion-director/SKILL.md` and `skills/anonmotion-cli/SKILL.md` (plus `skills/video-styles/SKILL.md` when applying a style system) before authoring or debugging TSX video compositions.
7. **Fixture-Driven Tests (`testdata/`)**: Keep all JS/TSX/shader test cases as standalone fixture files under `testdata/` (e.g., `internal/engine/testdata/...`, `internal/engine/shader/testdata/...`) and load them via `LoadFile` / `testdataPath` / `os.ReadFile` (using `// want-err:` headers for compiler error fixtures) rather than embedding inline JS/TSX source strings in `*_test.go`.
