# Motion and transitions

AnonMotion provides three complementary layers of motion:

1. **Stateless frame math** (`@anonmotion/animation`, `@anonmotion/easing`):
   pure functions of frame time (`interpolate`, Oklab `interpolateColor`,
   `spring`, `springIn`, `stepFrame`, `Easing`).
2. **Declarative transitions** (`@anonmotion/transitions`, `transition`,
   `contentTransition`, `pose`): scene-to-scene transitions, Keynote-style
   character morphs, rolling numbers, and Magic Move shared-element flights.
3. **Imperative timelines** (`motion={(el) => ...}`): GSAP-style sequenced
   timelines, keyframes, and element-scoped springs driven by MyGo's native
   motion engine on the video's deterministic clock.

## Layer 1: Stateless frame math

### `interpolate`

Maps a numeric input (typically `useFrame().exact` or `useFrame().progress`)
across keyframe ranges with optional easing and extrapolation. Supports explicit
`inputRange` stops (including repeated hold points like `[0, 30, 30, 60]` and
descending ranges like `[60, 0]`), as well as a two-endpoint span `[start, end]`
that distributes a multi-keyframe `outputRange` evenly across `[start, end]`:

```tsx
import { useFrame } from "@anonmotion/core";
import { interpolate } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";

const f = useFrame();
const opacity = interpolate(f.exact, [0, 15, 75, 90], [0, 1, 1, 0]);
const y = interpolate(f.exact, [0, 24], [40, 0], {
  easing: Easing.out(Easing.cubic),
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
});
// Two-endpoint span evenly distributes multiple keyframes across [0, 90]
const pulse = interpolate(f.exact, [0, 90], [0.9, 1.15, 1.0]);
```

| Option | Values | Default |
|---|---|---|
| `easing` / `ease` | `EasingFunction`, `"linear"`, `"ease"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`, `"bounce"`, or `[x1, y1, x2, y2]` cubic-bezier | linear |
| `extrapolate` | `"clamp" \| "extend" \| "identity"` | `"clamp"` |
| `extrapolateLeft` / `extrapolateRight` | `"clamp" \| "extend" \| "identity"` | `extrapolate` |

### `interpolateColor` / `interpolateColors`

Interpolates across hex or RGB colors using either explicit `inputRange` stops or
a two-endpoint span `[start, end]` that distributes colors evenly. Pass
`{ oklab: true }` for perceptually uniform transitions without muddy sRGB midpoints:

```tsx
import { interpolateColor } from "@anonmotion/animation";

const tint = interpolateColor(f.exact, [0, 45, 90], ["#0ea5e9", "#f472b6", "#f59e0b"], {
  oklab: true,
});
// Two-endpoint span evenly distributes colors across [0, 90]
const cycle = interpolateColor(f.exact, [0, 90], ["#0ea5e9", "#f472b6", "#f59e0b"], { oklab: true });
```

### Easing curves (`@anonmotion/easing`)

`Easing` mirrors Remotion's composable easing API — combine any curve with
`Easing.in`, `Easing.out`, or `Easing.inOut` (e.g. `Easing.out(Easing.cubic)`):

- **Curves**: `linear`, `step0`, `step1`, `ease`, `quad`, `cubic`, `sin`,
  `circle`, `exp`, `bounce`
- **Factories**: `poly(n)`, `elastic(bounciness?)`, `back(s?)`,
  `bezier(x1, y1, x2, y2)`
- **Combinators**: `Easing.in(fn)`, `Easing.out(fn)`, `Easing.inOut(fn)`

### Springs (`spring`, `springIn`, `measureSpring`)

```tsx
import { spring, springIn, measureSpring } from "@anonmotion/animation";

// Perceptual preset (uses current useFrame().exact automatically)
const pop = spring({ preset: "bouncy" }); // "smooth" | "snappy" | "bouncy"

// Physical spring with explicit frame and physics config
const s = spring({
  frame: f.exact - 10,
  fps: f.fps,
  from: 0,
  to: 1,
  config: { mass: 1, stiffness: 180, damping: 16, overshootClamping: false },
});

// Stretch a spring to settle in exactly 30 frames
const settled = springIn(30, { preset: "snappy" });

// Compute how many frames a physical spring needs to settle
const settleFrames = measureSpring({ fps: 30, config: { stiffness: 140, damping: 14 } });
```

### Stepped cel timing (`stepFrame`)

Quantizes a frame number to create authentic 12 fps or 8 fps hand-drawn
timing inside a 24/30/60 fps video:

```tsx
import { stepFrame } from "@anonmotion/animation";

const celFrame = stepFrame(f.index, 3); // holds each drawing for 3 frames
```

### Transform string helpers

`@anonmotion/animation` also exports `makeTransform` and string builders
(`translate`, `translateX`, `translateY`, `scale`, `scaleX`, `scaleY`,
`rotate`, `skew`, `skewX`, `skewY`) for compatibility with CSS-style
transform pipelines. On native UI elements, prefer direct style props
(`translate`, `scale`, `rotate`, `rotateX`, `rotateY`, `perspective`).

### Declarative frame-driven components

`@anonmotion/animation` (and the umbrella `anonmotion` module) also exports
stateless, parallel-safe motion building blocks built directly on `useFrame()`
and `interpolate`:

- **`useMotionTiming(options)`**: computes `{ frame, progress, eased, startFrame, endFrame, duration, started, finished }` for staggered or delayed timelines (`frames`, `delay`, `duration`, `stagger`, `staggerDirection: "forward" | "reverse" | "center" | "random"`, `easing`).
- **`<StaggeredMotion transition={...}>`**: animates keyframe arrays (`x`, `y`, `z`, `scale`, `rotate`, `rotateX`, `rotateY`, `opacity`, `blur`, `color`, `backgroundColor`) on a wrapper or staggers across direct children when `stagger > 0`.
- **`<AnimatedText transition={{ split, splitStagger, cycle, ... }}>`**: splits text by `"none"`, `"character"`, `"word"`, or `"line"` and animates each unit, with optional string cycling (`cycle: { texts, itemDuration }`).
- **`<TypeWriter text={...} />`**: deterministic typewriter with multi-string cycling, blinking cursor, variable typing cadence (`variance`), and seeded typo-correction simulation (`errorRate`, `errorCorrectDelay`, `seed`).
- **`<AnimatedCounter values={[0, 1280]} />`**: interpolates numeric keyframes with `toFixed`, thousands `separator`, custom `format`, `prefix`, and `postfix`.
- **`<GradientTransition gradients={[...]} />`**: GPU-accelerated multi-stop linear, radial, and conic gradient morphing in Oklab space (rendered lazily via `<Canvas>` so Pass-1 audio pruning skips it).

### 3D transforms and virtual camera stage (`@anonmotion/3d`)

`@anonmotion/3d` provides a compact Three.js-style 3D transform API (quaternion
SLERP, no gimbal lock) and a virtual camera stage:

- **`Transform3D`**: immutable transform with `Transform3D.identity()`,
  `Transform3D.from({ position, rotation, scale, lookAt })`, `.translate()`,
  `.rotateX/Y/Z()`, `.scale()`, `.lookAt(target, up?)`, `.multiply()`,
  `.invert()`, `.lerp(target, alpha)`, `.apply(point)`, `.applyDirection(v)`,
  `.basis()`, `.toEuler()`, and `.toProps(opts?)`.
- **`interpolateTransform(value, inputRange, transforms, opts?)`**: mirrors
  `interpolate` / `interpolateColor` (supports explicit stops, two-endpoint
  `[start, end]` spans, holds, and descending ranges) using quaternion SLERP.
- **`<Scene3D>` / `<Step>` / `<Object3D>`** and **`useScene3D()`**: position
  slides and 3D objects using Three.js-style `position={[x, y, z]}`,
  `rotation={[rx, ry, rz]}`, `scale`, and `lookAt` props; `<Scene3D>` smoothly
  glides its virtual camera between steps and exposes `{ camera, activeStep, steps, perspective, transitionProgress, frame }` via `useScene3D()`.

## Layer 2: Declarative transitions

### Scene transitions (`<TransitionSeries>`)

`@anonmotion/transitions` overlaps consecutive scenes and animates the
entering and exiting layers automatically:

```tsx
import {
  TransitionSeries,
  linearTiming,
  springTiming,
  fade,
  slide,
  wipe,
  flip,
  clockWipe,
} from "@anonmotion/transitions";

<TransitionSeries>
  <TransitionSeries.Sequence durationInFrames={75}>
    <SceneA />
  </TransitionSeries.Sequence>
  <TransitionSeries.Transition
    presentation={slide({ direction: "from-right" })}
    timing={springTiming({ durationInFrames: 20 })}
  />
  <TransitionSeries.Sequence durationInFrames={90}>
    <SceneB />
  </TransitionSeries.Sequence>
  <TransitionSeries.Overlay durationInFrames={18}>
    <FlashOverlay />
  </TransitionSeries.Overlay>
  <TransitionSeries.Sequence durationInFrames={60}>
    <SceneC />
  </TransitionSeries.Sequence>
</TransitionSeries>
```

| Presentation | Options | Description |
|---|---|---|
| `none()` | — | Hard cut with no visual transition. |
| `fade(opts?)` | `{ shouldFadeOutExitingScene?: boolean }` | Opacity cross-fade. |
| `slide(opts?)` | `{ direction?: "from-left" \| "from-right" \| "from-top" \| "from-bottom" }` | Slides entering and exiting scenes across the stage. |
| `wipe(opts?)` | `{ direction?: ... }` | Clips and reveals the entering scene from an edge. |
| `flip(opts?)` | `{ direction?: ...; perspective?: number }` | 3D perspective card flip. |
| `clockWipe()` | — | Radial sweep reveal. |

**Timings**:
- `linearTiming({ durationInFrames, easing? })`
- `springTiming({ durationInFrames?, config?, durationRestThreshold? })`

Each `<TransitionSeries.Transition>` shortens the total timeline by its
overlap duration; `<TransitionSeries.Overlay>` spans across the cut point
without changing the total duration.

### Content transitions (`contentTransition`)

`<Text>` supports native MyGo content transitions when its string changes
across frames:

```tsx
// Keynote-style character morph: matching characters glide to their new spots
<Text
  key="headline"
  fontSize={64}
  bold
  contentTransition={{ morph: true, durationMs: 420, ease: "easeInOut" }}
>
  {f.index < 45 ? "ANON MOTION" : "NATIVE GPU"}
</Text>

// Rolling numeric counter
<Text
  key="metric"
  fontSize={72}
  bold
  contentTransition={{ numeric: true, down: false, spring: "snappy" }}
>
  {`${Math.floor(f.index * 4)} fps`}
</Text>
```

| Field | Type | Description |
|---|---|---|
| `morph` | `boolean` | Matches characters between old and new text and flies them into place. |
| `numeric` | `boolean` | Rolls digits vertically as numbers change. |
| `down` | `boolean` | Reverses digit roll direction. |
| `animation` / `spring` / `durationMs` / `ease` | `AnimRef` | Timing curve or spring preset for the transition. |

### Layout transitions, enter/exit, and Magic Move (`transition`)

Any native UI element can animate layout changes, mounting/unmounting, or
shared-element flights via `transition`:

```tsx
<Box
  key="hero-card"
  transition={{
    match: "card-slot",
    fly: true,
    position: true,
    size: true,
    colors: true,
    spring: "smooth",
    enter: { y: 24, opacity: 0, scale: 0.96 },
    exit: { y: -16, opacity: 0 },
  }}
/>
```

- Set `key` on elements that persist or morph across frames so MyGo tracks
  their identity across the video clock.
- `match: "<id>"` with `fly: true` animates an element smoothly from the
  previous frame's geometry of another element sharing the same `match` ID
  (Keynote Magic Move).
- `pose` provides paint-only animated offsets (`x`, `y`, `xPercent`,
  `yPercent`, `scale`, `rotate`, `fade`) that animate without triggering
  layout recalculation.

## Layer 3: Imperative timelines (`motion`)

Attach a `motion={(el) => ...}` callback to any element to drive native MyGo
tweens, element-scoped springs, Oklab color animations, keyframes, and
GSAP-like timelines. Return a `StyleProps` object to apply the animated
values to the element:

```tsx
<Box
  key="card"
  motion={(el) => {
    const tl = el.timeline("intro");
    const y = tl.tween({ from: 48, to: 0, durationMs: 450, ease: "easeOut" });
    tl.label("settled");
    const scale = tl.tween(
      { from: 0.92, to: 1.0, durationMs: 320, ease: "easeOut" },
      { withPreviousMs: 120 },
    );
    const tint = el.animateColor("bg", f.index >= 40 ? "#ec4899" : "#38bdf8", {
      durationMs: 360,
      oklab: true,
    });
    return { translateY: y, scale, background: tint };
  }}
/>
```

### `MotionElementHandle` methods

| Method | Description |
|---|---|
| `el.animateTo(key, target, anim?)` | Smoothly animates a scalar toward `target` with a spring or easing duration. |
| `el.spring(key, target, opts?)` | Velocity-preserving spring toward `target`. |
| `el.animateColor(key, targetColor, anim?)` | Animates a color string (supports `{ oklab: true }`). |
| `el.keyframes(key, frames, opts?)` | Multi-stop keyframe track (`{ atMs, value, ease? }[]`) with optional `repeat` (`number \| "forever"`), `alternate`, `delayMs`, `repeatDelayMs`. |
| `el.timeline(key, opts?)` | Returns a `TimelineHandle` with `.tween(tw, placement?)`, `.label(name, placement?)`, `.progress()`, `.timeMs()`, `.durationMs()`, `.settled()`, `.arrived()`. |
| `el.settled(key)` / `el.arrived(key)` / `el.transitioning()` | Query completion state. |

**Timeline placement options**: `afterPreviousMs`, `withPreviousMs`,
`atLabel`, `offsetMs`, `atMs`.

> Because `transition`, `contentTransition`, and `motion` advance along MyGo's
> per-frame clock, give animated elements a stable `key` and keep the same
> composition structure deterministic across frames.

## Motion blur

AnonMotion supports both composition-wide and per-element motion blur:

### Composition-wide shutter blur

Set `motionBlur` on `<Composition />`:

```tsx
export default () => (
  <Composition
    id="fast-pan"
    component={FastPanScene}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={90}
    motionBlur={{ samples: 6, shutter: 180 }}
  />
);
```

Each frame averages `samples` sub-frames spread across `shutter` degrees
(default `180`, half a frame). Motion driven by `useFrame().exact`,
`f.seconds`, `spring()`, and native `motion`/`transition` clocks blurs
naturally; motion driven solely by integer `f.index` does not.

### Per-element `<Trail>` and `<CameraMotionBlur>` (`@anonmotion/motion-blur`)

Apply motion blur selectively to fast-moving hero elements without paying the
full-scene supersampling cost:

```tsx
import { Trail, CameraMotionBlur } from "@anonmotion/motion-blur";

// Ghosted afterimage trail
<Trail layers={6} lagInFrames={1} trailOpacity={0.65}>
  <FastRocket />
</Trail>

// Local sub-frame shutter blur
<CameraMotionBlur shutterAngle={180} samples={8}>
  <SpinningWheel />
</CameraMotionBlur>
```

## Deterministic particles (`@anonmotion/particles`)

Build deterministic, parallel-safe particle effects (confetti, fireflies, fountains,
3D word flythroughs, sparks) with `<Particles>`, `<Spawner>`, and `<Behavior>`
(also re-exported from `"anonmotion"`), or drive `<Canvas>` directly with `simulateParticles`:

```tsx
import { Particles, Spawner, Behavior } from "@anonmotion/particles";

<Particles startFrame={20} centered perspective={1000}>
  <Spawner
    burst={40}
    rate={0.5}
    position={[960, 540]}
    shape="circle"
    area={{ width: 80, height: 80 }}
    velocity={{ angle: -90, spread: 70, speed: 12, speedVariance: 4 }}
    lifespan={75}
    lifespanVariance={15}
  >
    <Box width={12} height={8} radius={2} bg="#38bdf8" />
    <Box width={12} height={8} radius={2} bg="#f43f5e" />
    <Box width={12} height={8} radius={2} bg="#f59e0b" />
  </Spawner>
  <Behavior gravity={{ y: 0.35 }} drag={0.97} spin={{ x: 6, z: 8, varianceZ: 4 }} />
  <Behavior opacity={[0, 1, 1, 0]} scale={[0.8, 1, 0.4]} />
</Particles>
```

- **O(1) closed-form fast path**: constant `gravity`, `drag`, `spin`, `scale`, and
  multi-stop `opacity` curves resolve analytically with sub-frame accuracy (`useFrame().exact`);
  `wiggle` turbulence and custom `handler` behaviors seamlessly fall back to exact replay.
- **Scoped or global behaviors**: `<Behavior>` directly inside `<Particles>` applies
  globally; `<Behavior>` nested inside a `<Spawner>` applies only to that emitter.
- **Flexible rendering**: pass one child, multiple variant children (deterministically picked
  per particle), a `(particle) => JSX` render function, or `renderParticle` (e.g. wrapping
  particles in `<Object3D>` inside `<Scene3D>`).
