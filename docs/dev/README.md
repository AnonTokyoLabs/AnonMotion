# AnonMotion developer documentation

Internal engineering documentation for contributors and maintainers working
on the AnonMotion engine, standard library, GPU shaders, and native Studio /
Player.

If you are authoring TSX videos or using the `anonmotion` CLI, start with the
[user documentation](../README.md) instead.

## Guides

- [Architecture](architecture.md): end-to-end execution pipeline, module
  loading and static AST pruning, isolated MoeJS VM pool, `AssetRegistry`,
  mounting and z-index/effect chains, parallel lookahead prefetch pool, and
  the zero-copy FFmpeg hardware-encoding proxy.
- [Shader compiler and effects](shader-compiler.md): how `internal/engine/shader`
  preprocesses and compiles TypeScript shaders to Kage IR, cross-GPU
  portability invariants (D3D11 FXC, Metal, OpenGL, CPU), and adding new
  effects in `stdlib/effects/`.
- [Canvas, media, and audio internals](canvas-and-media.md): GPU Canvas and
  Canvas 2D `DrawCmd` buffers, triangulation and ribbon stroke shaders,
  streaming FFmpeg `VideoClip` NV12/RGBA caching, pure-Go GIF/WebP decoding,
  remote asset cache, and 48 kHz soundtrack mixing / Radix-2 FFT DSP.
- [Testing and standard library workflow](testing-and-stdlib.md): editing
  embedded `stdlib/*.ts` modules and keeping `types/anonmotion.d.ts` in sync,
  running pure-Go unit and golden image tests, updating goldens, and
  profiling renders.

## Repository layout

```text
AnonMotion/
├── cmd/anonmotion/           CLI entrypoint (render, still, preview, list, stdlib, init)
├── internal/
│   ├── engine/               Core TSX/TS VM engine, loader, mount, prefetch, soundtrack, encoder
│   │   ├── audio/            Pure-Go PCM, RIFF WAV writer, Radix-2 FFT & waveform DSP
│   │   ├── canvas/           GPU Canvas/Canvas2D DrawCmds, triangulator, stroke ribbon, SVG path, font metrics
│   │   ├── media/            Pure-Go GIF/WebP decoder, streaming FFmpeg VideoClip, SHA-256 remote cache
│   │   ├── shader/           TS-to-Kage preprocessor, lexer/parser/emitter, process-wide shader cache
│   │   └── testdata/         Golden test fixtures, reference PNGs, and JSON snapshots
│   ├── player/               Embeddable native GPU Player component & synchronized audio clock
│   └── studio/               Native desktop preview Studio with 250 ms file-polling hot reload
├── stdlib/                   Embedded TypeScript standard library (//go:embed)
│   └── effects/              77 composable GPU effects across 7 categories
├── types/                    IDE TypeScript & JSX declarations (anonmotion.d.ts)
├── examples/                 Promo, effects showcase, 15-style master project, Go player demo
├── skills/                   Agent skills for authoring AnonMotion compositions (anonmotion-*)
└── docs/
    ├── ...                   External user-facing documentation
    └── dev/                  Internal developer documentation (this directory)
```

## Build and test quick reference

All builds and tests must succeed in pure Go with **`CGO_ENABLED=0`**.

```sh
# Linux / macOS
CGO_ENABLED=0 go test ./...
CGO_ENABLED=0 go test -v ./internal/engine/...
CGO_ENABLED=0 go test -v ./internal/player/...
CGO_ENABLED=0 go build -o out/anonmotion ./cmd/anonmotion
```

```powershell
# Windows PowerShell
$env:CGO_ENABLED = "0"
go test ./...
go test -v ./internal/engine/...
go build -o out/anonmotion.exe ./cmd/anonmotion
```

## Core engineering invariants

1. **Zero cgo (`CGO_ENABLED=0`)**: Never introduce cgo dependencies. Every
   package, test, and binary must compile and pass with `CGO_ENABLED=0`.
2. **Embedded stdlib & type parity**: `stdlib/*.ts` and `stdlib/effects/*.ts`
   are embedded via `//go:embed` in `stdlib/embed.go`. Any public TS export
   change must be reflected in [`types/anonmotion.d.ts`](../../types/anonmotion.d.ts)
   and the user documentation.
3. **Isolated VMs & determinism**: Never share a `*moejs.Runtime` across
   goroutines. Every worker VM is bound to a single `*ui.Context` or prefetch
   goroutine, and shared assets in `AssetRegistry` are strictly immutable
   after `setup()`.
4. **Audio-pass pruning**: Pass 1 must stay fast — preserve static
   audio-free tagging in `loader.go` and keep heavy Canvas/PixelCanvas work
   lazy so Pass 1 skips it.
5. **Cross-GPU shader portability**: Generated Kage must compile and render
   identically across D3D11 FXC, Metal MSL, OpenGL GLSL, and MyGo's CPU
   evaluator. See [Shader compiler and effects](shader-compiler.md).
