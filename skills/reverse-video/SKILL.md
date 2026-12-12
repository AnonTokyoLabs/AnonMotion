---
name: reverse-video
description: Analyze and rebuild any reference video file as an editable, parameterized AnonMotion TSX composition, verified frame by frame against the original. Use when asked to recreate, replicate, remake, or extract the motion grammar of a reference video.
license: MIT
metadata:
  anonmotion: "0.3"
---

# Reverse-Engineering a Reference Video into AnonMotion

Rebuild a reference clip (motion graphics, product promo, title sequence, or
editorial reel) as a clean, editable AnonMotion TSX composition — or extract
its exact motion grammar to drive a new topic. Always respect copyright: only
reuse footage/marks the user has rights to, and replace copyrighted content
when the user asks for a style remake on a new topic.

## Step 1: Measure Exact Specs First (Never Guess)

Probe the reference video with `ffprobe` before creating `cues.json`:

```sh
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,r_frame_rate,nb_frames,duration \
  -of json ref.mp4
```

Lock `width`, `height`, `fps`, and `durationInFrames` in `cues.json` to the
probed values (use `scale={1}` when tracing raw pixel coordinates from the
reference frame, or `scale={2}` if dividing coordinates cleanly by 2).

## Step 2: Map Every Cut & Motion Seam

Extract a coarse overview sheet AND consecutive frames around every transition
or fast move using `ffmpeg` (put scratch extractions outside the repo, e.g. in
temp/scratch):

```sh
# 1. Detect scene cut timestamps
ffmpeg -i ref.mp4 -vf "select='gt(scene,0.28)',showinfo" -f null - 2>&1

# 2. Extract 1 fps overview frames to map chapter boundaries
ffmpeg -i ref.mp4 -vf "fps=1" scratch/ref_sec_%03d.png

# 3. Extract consecutive frames around a specific transition/entrance (e.g. 2.0s..2.6s)
ffmpeg -ss 2.0 -to 2.6 -i ref.mp4 scratch/cut_%03d.png
```

Inspect the extracted PNGs via `read_file`. Record exact cut frames, entrance
durations (in frames), easing shapes, camera moves, font weights/sizes, hex
colors, and layer order in `SPEC.md` and `cues.json`.

> **Why consecutive frames matter**: 1-second contact sheets miss 2–4 frame
> squash/rebounds, shutter wipes, blur peaks, 1-frame flashes, and exact
> overlap timing between elements.

## Step 3: Reconstruct Layer by Layer in AnonMotion

Choose the cleanest editable AnonMotion layer for each visual component:
- **Typography, cards, bars, captions**: rebuild natively with `@anonmotion/ui`
  (`Text`, `Box`, `Row`, `Column`, `defaultProps` so copy & brand colors stay
  editable).
- **Geometric diagrams, charts, hand-drawn shapes, wipes**: rebuild with
  `<Canvas>`, `<Canvas mode="2d">`, or `<Path d trim />`.
- **Confetti, sparkles, sparks, fireflies, drifting motes**: rebuild with
  `@anonmotion/particles` (`<Particles>`/`<Spawner>`/`<Behavior>` for UI/SVG
  elements, or `simulateParticles()` inside lazy `<Canvas>`/`<PixelCanvas>` for
  custom strokes/pixel sprites).
- **Procedural backgrounds, grain, halftones, distortions, blurs**: match using
  `@anonmotion/effects` (79 built-in GPU effects) or custom `@anonmotion/shader`.
- **Real photos, footage, or brand logos inside the frame**: extract or obtain
  the clean asset and mount via `<Image>` / `<Video>` — never hand-draw a real
  brand logo from memory, and never just play the reference video as a single
  full-frame `<Video>` clip.
- **Audio**: if replicating an owned video verbatim, reference its audio track
  via `assets.sound("ref.mp4")` (or extracted `.wav`); if building a style
  remake on a new topic, score fresh procedural audio in `audio.ts` locked to
  the same measured `cues.json` beat grid.

## Step 4: Verify Frame-by-Frame Parity

1. Batch-render all matching frame indices in a **single** command (avoid looping per-frame processes):
   ```sh
   anonmotion still -frames 0,45,118-122,240 -o out/stills/remake-f%04d.png src/index.tsx
   ```
2. Inspect the original reference frame and the AnonMotion still side by side
   via `read_file` across:
   - Frame 0 (opening thumbnail)
   - Peak of every hero entrance / motion arc
   - Midpoint and `±2` frames of every cut/transition
   - Final end-card lockup
3. Fix P0 mismatches first (cut timing off by 1–2 frames, wrong type scale or
   line wraps, background value drift, missing easing overshoot/settle), then
   export the full video with `anonmotion render -ffmpeg`.
