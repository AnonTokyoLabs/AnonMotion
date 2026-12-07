---
name: anonmotion-motion
description: Timeline staging, animation, transitions, and motion blur in AnonMotion TSX compositions — Sequence, Series, Loop, Freeze, Camera, stateless frame math (interpolate, Oklab interpolateColor, spring, Easing, stepFrame), declarative transitions (TransitionSeries, Keynote-style contentTransition morph/numeric, Magic Move), imperative motion={(el) => ...} timelines, and Trail/CameraMotionBlur. Use whenever designing scene pacing, choreography, text morphs, camera moves, or smoothing fast motion.
license: MIT
metadata:
  anonmotion: "0.1"
---

# Motion and staging in AnonMotion

AnonMotion separates **where time flows** (staging containers) from **how
properties move** (three distinct motion layers). Pick the simplest motion
layer that expresses the choreography cleanly, and keep all timing constants
in one `cues.json` or timing module.

## Where the rest is

| Material | Reached for |
|---|---|
| `../anonmotion-usage/SKILL.md` | composition lifecycle, `cues.json` layout, determinism, CLI verification |
| `../anonmotion-visuals/SKILL.md` | element layout props, 2D/3D transforms, Canvas/PixelCanvas |
| `../anonmotion-shaders/SKILL.md` | reveal shaders (`evolve`, `tear`, `filmBurn`, `radialWipe`, `irisWipe`, `venetianBlinds`) |
| `../anonmotion-audio/SKILL.md` | locking audio hits and transitions to the same frame cues |
| `docs/timeline.md`, `docs/motion.md` | complete API reference and examples |

## Timeline staging (`@anonmotion/core`)

Read frame time via `const f = useFrame()` (`index`, `exact`, `count`, `fps`,
`seconds`, `progress`, `timeMs`) and composition geometry via `useVideoConfig()`.

**Always drive smooth curves from `f.exact` (or `f.seconds`), not `f.index`**:
`f.exact` carries sub-frame offsets during `motionBlur` and
`<CameraMotionBlur>` supersampling; integer `f.index` disables motion blur on
that property.

| Container | Use when | The rule that bites |
|---|---|---|
| `<Sequence from={30} durationInFrames={60}>` | Mounting a beat/scene on a time slice; shifts `useFrame()` to start at `0` | Default `layout="absolute-fill"` creates a full-stage overlay; pass `layout="none"` when participating in a parent `Row`/`Column` |
| `<Series>` + `<Series.Sequence durationInFrames={...} offset?={...}>` | Back-to-back scenes with hard cuts or negative-offset overlaps | Use `<TransitionSeries>` instead when cuts need animated fade/slide/wipe/flip |
| `<Loop durationInFrames={30}>` | Repeating background motion, spinners, idle cycles | Requires positive `durationInFrames` |
| `<Freeze frame={42} active={...}>` | Holding a hero pose or freeze-frame beat | Set `active={f.index >= 42}` to play up to frame 42 then freeze |
| `<Layer>` / `<AbsoluteFill>` | Full-stage compositing track or whole-scene `effects={[...]}` | Multiple direct `fill` children inside a stage overlay at `(0,0,W,H)` rather than splitting column height |
| `<Camera x y zoom rotation originX? originY?>` | Panning, zooming, and rotating over a giant world canvas or multi-board explainer | `x`/`y` translate children by `(-x, -y)`; `zoom` must be `> 0`; `originX`/`originY` default to `0.5` |

## Reconcile the motion layer first

Choose the lowest-complexity layer that handles the motion:

| Layer | Primitives | Best for |
|---|---|---|
| **1 · Stateless frame math** | `interpolate`, `interpolateColor(..., { oklab: true })`, `spring`, `springIn`, `measureSpring`, `Easing`, `stepFrame` | 90% of motion graphics: deterministic entrances, staggered cards, camera pans, Canvas/Shader uniforms, stepped 12 fps cel animation |
| **2 · Declarative transitions** | `<TransitionSeries>`, `contentTransition={{ morph \| numeric }}`, `transition={{ match, fly, enter, exit }}`, `pose` | Scene-to-scene cuts (`fade`, `slide`, `wipe`, `flip`, `clockWipe`), Keynote character morphing, rolling counters, Magic Move flights between layouts |
| **3 · Imperative timelines** | `motion={(el) => ...}` (`el.timeline`, `el.keyframes`, `el.animateTo`, `el.spring`, `el.animateColor`) | Multi-step GSAP-like sequences with labels (`afterPreviousMs`, `withPreviousMs`, `atLabel`) on a single element |

### Layer 1: Stateless math patterns

```tsx
import { useFrame } from "@anonmotion/core";
import { interpolate, interpolateColor, spring, springIn, stepFrame } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";

const f = useFrame();

// Smooth eased entrance (clamped by default)
const y = interpolate(f.exact, [0, 22], [36, 0], { easing: Easing.out(Easing.cubic) });

// Perceptually uniform color ramp — always pass { oklab: true } to avoid muddy midpoints
const accent = interpolateColor(f.exact, [0, 45, 90], ["#38bdf8", "#f472b6", "#f59e0b"], { oklab: true });

// Perceptual spring preset ("smooth" | "snappy" | "bouncy") or physical config
const pop = spring({ preset: "bouncy" });
const custom = spring({ frame: f.exact - 12, fps: f.fps, config: { stiffness: 180, damping: 16 } });

// Fit a spring cleanly into an exact frame budget
const settle = springIn(24, { preset: "snappy" });

// Hold 3 frames per drawing for hand-drawn 10 fps cel boil inside a 30 fps render
const cel = stepFrame(f.index, 3);
```

### Layer 2: Declarative transitions

- **Scene transitions (`@anonmotion/transitions`)**:
  ```tsx
  <TransitionSeries>
    <TransitionSeries.Sequence durationInFrames={75}><SceneA /></TransitionSeries.Sequence>
    <TransitionSeries.Transition
      presentation={slide({ direction: "from-right" })}
      timing={springTiming({ durationInFrames: 20 })}
    />
    <TransitionSeries.Sequence durationInFrames={90}><SceneB /></TransitionSeries.Sequence>
    <TransitionSeries.Overlay durationInFrames={16}><Flash /></TransitionSeries.Overlay>
  </TransitionSeries>
  ```
  Remember: each `<TransitionSeries.Transition>` shortens total duration by
  its overlap (`total = sum(sequences) - sum(transitions)`). Update
  `durationInFrames` in `cues.json` accordingly.
- **Keynote character morph & rolling digits**:
  Give `<Text>` a stable `key` and set `contentTransition={{ morph: true, durationMs: 420, ease: "easeInOut" }}`
  or `contentTransition={{ numeric: true, spring: "snappy" }}`.
- **Magic Move shared-element flight**:
  Give source and destination elements the same `transition={{ match: "hero", fly: true, spring: "smooth" }}`
  and stable `key`s.

### Layer 3: Imperative `motion` timelines

```tsx
<Box
  key="hero-card"
  motion={(el) => {
    const tl = el.timeline("intro");
    const y = tl.tween({ from: 48, to: 0, durationMs: 420, ease: "easeOut" });
    tl.label("landed");
    const scale = tl.tween(
      { from: 0.92, to: 1.0, durationMs: 280, ease: "easeOut" },
      { withPreviousMs: 120 },
    );
    return { translateY: y, scale };
  }}
/>
```

Rules for Layers 2 and 3:
- **Stable `key` is mandatory** on any element using `contentTransition`,
  `transition`, or `motion` so MyGo's clock tracks identity across frames.
- **Return `StyleProps`** from `motion={(el) => ({ ... })}` rather than
  mutating external state.

## Motion blur

- **Composition-wide**: pass `motionBlur={{ samples: 6, shutter: 180 }}` on
  `<Composition />`. Costs `samples×` rasterization time, so enable it only
  when whole-screen motion benefits from it.
- **Per-element (`@anonmotion/motion-blur`)**: prefer `<Trail layers={6} lagInFrames={1} trailOpacity={0.65}>`
  or `<CameraMotionBlur samples={8} shutterAngle={180}>` around fast-moving
  hero elements to avoid supersampling static backgrounds.

## Done when

- Smooth animations read `f.exact` (not integer `f.index`), and color ramps
  use `{ oklab: true }`.
- Every `<TransitionSeries>` overlap is accounted for in `durationInFrames`.
- Every element using `contentTransition`, `transition`, or `motion` has an
  explicit stable `key`.
- Transition midpoints and peak motion frames have been checked with
  `anonmotion still`.
