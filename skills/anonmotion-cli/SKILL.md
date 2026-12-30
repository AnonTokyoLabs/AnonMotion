---
name: anonmotion-cli
description: AnonMotion CLI, virtual stdlib FS, rendering flags, and engine craft references for visuals, motion, shaders, and audio. Use when querying stdlib APIs, authoring scenes/shaders/audio, previewing, or rendering AnonMotion videos.
license: MIT
metadata:
  anonmotion: "0.3"
---

# AnonMotion CLI & Engine Reference

## Engine craft references

Read the matching reference alongside `anonmotion stdlib` queries before
writing complex scenes, animations, shaders, or soundtracks:

| Topic | Reference |
|---|---|
| Visual tiers (Native UI/Glass, Canvas/Canvas 2D/SVG/Lottie, PixelCanvas), media, fonts & captions | `references/visuals.md` |
| Timeline staging, 3 motion layers, `@anonmotion/three`, `@anonmotion/particles`, motion blur, motion craft & causal transitions | `references/motion.md` |
| Built-in GPU effects (`@anonmotion/effects`) & custom TypeScript GPU shaders (`@anonmotion/shader`) | `references/shaders.md` |
| Procedural 48 kHz soundtracks, sidechain ducking, Pass-1 pruning & FFT visualizers | `references/audio.md` |
| Creative direction, story, numerical spec, visual review & genre playbooks | `../anonmotion-director/SKILL.md` |

## Command quick reference

| Command | Purpose |
|---|---|
| `anonmotion init <dir>` | Scaffold a modular multi-file project (`index.tsx`, `cues.json`, `theme.ts`, `audio.ts`, `scenes/`) |
| `anonmotion list <entry.tsx>` | List all `<Composition />` and `<Still />` IDs, dimensions, FPS, and frame counts |
| `anonmotion stdlib [flags] [path]` | Browse & search the embedded stdlib virtual FS (`types/*.d.ts` & `src/*.ts`): `-ls [path]`, `<path>`, `-lines A-B <path>`, `-search <keyword> [scope]` |
| `anonmotion still [flags] <entry.tsx>` | Render one or more frames to PNG in a single session (use `-frames` for batch review) |
| `anonmotion preview [flags] <entry.tsx>` | Launch native GPU Studio preview with 250 ms hot reload & synced 48 kHz audio |
| `anonmotion render [flags] <entry.tsx>` | Export `.mp4`, `.mov`, `.webm`, `.gif`, `.webp`, `.wav`, `.mp3`, or PNG sequence (`frames/%04d.png`) |
| `anonmotion doctor [-fast] [-json]` | Check GPU/CPU renderers, FFmpeg, hardware encoders, and cache health |
| `anonmotion benchmark [flags] [entry.tsx]` | Measure renderer/encoder/worker throughput on built-in or user compositions |
| `anonmotion clean [-dry-run] [-cache] [-temp]` | Free cached remote media/Google Fonts or stray temp files |

## Common workflows

```sh
# 1. Inspect compositions, live stdlib APIs, and environment
anonmotion doctor
anonmotion list examples/project.tsx
anonmotion stdlib -ls                   # list virtual stdlib FS (types/*.d.ts & src/*.ts)
anonmotion stdlib types/effects.d.ts    # read a .d.ts file (module shorthand like `effects` also works)
anonmotion stdlib -lines 1-60 src/easing.ts  # read a line range from embedded .ts source
anonmotion stdlib -search ThreeCanvas   # search types/*.d.ts (pass `src` or `.` to include .ts)

# 2. Batch-render key hero frames & cut seams in one session (avoid looping per-frame processes)
anonmotion still -id my-comp -frames 0,45,118-122,240 -o out/stills/ src/index.tsx
anonmotion still -id my-comp -frames 0-240:60 -o out/stills/f%04d.png src/index.tsx
# Single-frame still when only one frame is needed
anonmotion still -id my-comp -frame 45 -o out/stills/hero.png src/index.tsx

# 3. Preview interactively with trim range and playback rate
anonmotion preview -id my-comp -in 30 -out 120 -rate 0.5 src/index.tsx

# 4. Fast hardware-encoded 1080p MP4 export (NVENC / QSV / AMF / VideoToolbox)
anonmotion render -id my-comp -ffmpeg -o out/video.mp4 src/index.tsx

# 5. Chunked parallel encoding for long renders
anonmotion render -ffmpeg -enc-workers 2 -o out/video.mp4 src/index.tsx

# 6. Transparent alpha overlay (requires transparent: true on <Composition>)
anonmotion render -codec prores4444 -o out/overlay.mov src/index.tsx
anonmotion render -o out/clip.webp src/index.tsx
anonmotion render -o out/preview.gif src/index.tsx

# 7. Audio-only verification (pure Go WAV — zero FFmpeg required)
anonmotion render -o out/score.wav src/index.tsx
anonmotion render -frames 60-150 -o out/slice.wav src/index.tsx

# 8. Runtime prop override & frame slicing
anonmotion render -props '{"title":"Release 2.0"}' -frames 0-90 -o out/cut.mp4 src/index.tsx

# 9. Headless CI / software fallback (no GPU driver needed)
anonmotion render -renderer cpu -ffmpeg -hwenc none -o out/ci.mp4 src/index.tsx
```

### Key render flags

- `-id ID` — Select one composition from a multi-composition file (unrelated
  imported compositions are pruned before bundling).
- `-props JSON` — Override `defaultProps` at render/still/preview time.
- `-frames SPEC` — For `render`: inclusive range `START-END` (or single `N`).
  For `still`: batch comma-separated indices, inclusive ranges, and optional
  steps in a single GPU/engine session (e.g. `0,45,118-122,240` or `0-240:60`);
  pass a directory (`-o out/stills/` -> `f%04d.png`) or printf pattern
  (`-o out/stills/f%04d.png`). Always prefer batch `-frames` over running
  `anonmotion still -frame` in a shell loop.
- `-codec NAME` — `h264`, `hevc`, `prores`, `prores4444`, `vp9`.
- `-renderer NAME` — `auto`, `gpu`, `cpu`.
- `-workers N` — Parallel frame prefetch workers (`0` = auto).
- `-enc-workers N` — Concurrent encoder sessions (`0` = auto-detect hardware
  encoder engines, `1` = single-pass, `> 1` = explicit chunked parallel video
  encoding).
- `-ffmpeg` / `-hwenc MODE` — Async FFmpeg pipeline (`auto`, `nvenc`, `qsv`,
  `vaapi`, `amf`, `videotoolbox`, `none`) + `-preset NAME` (`fast`, `medium`, etc.).
