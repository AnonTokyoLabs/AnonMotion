# Motion and staging in AnonMotion

AnonMotion separates **where time flows** (staging containers) from **how
properties move** (three distinct motion layers). Pick the simplest motion
layer that expresses the choreography cleanly, and keep all timing constants
in one `cues.json` or timing module.

## Discovering exact motion APIs via CLI

Query live module declarations instead of memorizing signatures:

```sh
anonmotion stdlib anonmotion   # core hooks, timeline, Easing, interpolate, interpolateColors, spring & motion components
anonmotion stdlib transitions  # TransitionSeries, timings & presentations
anonmotion stdlib three        # Unified 2.5D & Hardware 3D (ThreeCanvas, useThree, Step, Element3D, Mesh, Transform3D)
anonmotion stdlib particles    # Particles, Spawner, Behavior & deterministic simulator
anonmotion stdlib motion-blur  # Trail & CameraMotionBlur
```

## Where the rest is

| Material | Reached for |
|---|---|
| `../../anonmotion-director/SKILL.md` | engine contract, `cues.json` layout, determinism, director's workflow |
| `visuals.md` | visual tiers, element layout props, Canvas/PixelCanvas |
| `shaders.md` | GPU reveal effects (`anonmotion stdlib -search wipe`) and custom shaders |
| `audio.md` | locking audio hits and transitions to the same frame cues |

## Timeline staging (`anonmotion`)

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
| `<AbsoluteFill>` | Full-stage compositing track or whole-scene `effects={[...]}` | Multiple direct `fill` children inside a stage overlay at `(0,0,W,H)` rather than splitting column height |
| `<Camera x y zoom rotation originX? originY?>` | Panning, zooming, and rotating over a giant world canvas or multi-board explainer | `x`/`y` translate children by `(-x, -y)`; `zoom` must be `> 0`; `originX`/`originY` default to `0.5` |

## Reconcile the motion layer first

Choose the lowest-complexity layer that handles the motion:

| Layer | Mechanism | Best for |
|---|---|---|
| **1 · Stateless math & declarative motion** | `interpolate`, `interpolateColors(..., { oklab: true })`, `spring`, `stepFrame`, plus declarative components (`anonmotion`, `@anonmotion/particles`) | 90% of motion graphics: deterministic entrances, staggered lists/words, rolling counters, typewriter code, gradient sweeps, purposeful particle bursts/sparkles, stepped cel animation |
| **2 · Declarative transitions & 3D stages** | `<TransitionSeries>`, `contentTransition`, Magic Move `transition`, `pose`, and `@anonmotion/three` (`<ThreeCanvas>`, `Transform3D`) | Scene-to-scene transitions, Keynote character morphing, shared-element flights, quaternion-SLERP 3D camera tours |
| **3 · Imperative timelines** | `motion={(el) => ...}` (`el.timeline`, `el.keyframes`, `el.animateColor`) | Multi-step GSAP-like sequences with labels on a single element |

### Layer 1: Stateless math & declarative motion components

Key invariants (run `anonmotion stdlib anonmotion` for full signatures):
- **`interpolate` spans & holds**: 2-point `inputRange` automatically maps
  evenly over multi-value `outputRange` (supports keyframe holds like
  `[0, 1, 1, 0]` and descending ranges; clamped by default).
- **Oklab color ramps**: always pass `{ oklab: true }` on `interpolateColors` to
  avoid muddy gray midpoints.
- **Minimal `Easing` API**: compose base curves with `Easing.in` / `Easing.out`
  / `Easing.inOut` or custom `Easing.bezier(x1, y1, x2, y2)`.
- **Declarative helpers over manual loops**: prefer `<StaggeredMotion>`,
  `<AnimatedText>`, `<TypeWriter>`, `<AnimatedCounter>`, `<GradientTransition>`,
  `<Particles>`/`<Spawner>`/`<Behavior>` (`@anonmotion/particles`),
  and `useMotionTiming` over hand-writing repetitive stagger or particle loops.
- **Stepped animation**: use `stepFrame(f.index, step)` for 10–12 fps hand-drawn
  cel boil inside a 30 fps render.

### Deterministic particles (`@anonmotion/particles`)

Query `anonmotion stdlib particles` for full signatures (`<Particles>`, `<Spawner>`, `<Behavior>`, `simulateParticles`):

- **Declarative JSX (`<Particles>` + `<Spawner>` + `<Behavior>`)**: best for up to ~100–150 UI/SVG/3D particles (celebratory bursts, beat sparkles, confetti pills, `<Element3D>` flythroughs via `container={false}` + `renderParticle`). Supports `startFrame` pre-warming, `delay`/`duration` emission windows, 5 shapes (`point` / `rect` / `circle` / `ring` / `sphere`), polar cone (`angle`/`spread`/`speed`) and `radial` velocities, multi-child random variants, `(particle) => JSX` render functions, and scoped `<Behavior>` nested inside a specific `<Spawner>`.
- **Programmatic Canvas / PixelCanvas (`simulateParticles`)**: for 200+ high-density clouds, hand-inked strokes, or 8-bit pixel sprites (e.g. `examples/cel-boil`, `examples/pixel`, `examples/hanazi`), call `simulateParticles({ frame: f.exact, fps: f.fps, spawners, behaviors })` inside a lazy `<Canvas draw={...}>` or `<PixelCanvas>` callback so Pass-1 audio pruning skips it and layout stays zero-cost.
- **Fast path & determinism**: constant `gravity`, `drag`, `spin` (2D `z` + 3D `x`/`y`), `scale`, and multi-stop `opacity` curves resolve in $O(1)$ closed form with sub-frame `f.exact` accuracy; `wiggle` and custom `handler` fall back to stateless deterministic replay. Never build manual `Math.random()` particle loops or cross-frame mutable caches, and only add particles with narrative/physical cause (avoid aimless background dust).

### Layer 2: Declarative transitions & 3D stages (`@anonmotion/three`)

- **Unified 2.5D / 3D stage**: use `Transform3D` (quaternion SLERP, `lookAt`, `fromMatrix4`/`toMatrix4`, `toProps`)
  or `<ThreeCanvas>` + `<Step>` + `<Element3D>` / `<Mesh>` + `useThree()` for 2.5D and hardware 3D camera
  fly-throughs (`anonmotion stdlib three`).
- **Scene transitions (`@anonmotion/transitions`)**: each
  `<TransitionSeries.Transition>` shortens total duration by its overlap
  (`total = sum(sequences) - sum(transitions)`). Update `durationInFrames` in
  `cues.json` accordingly (`anonmotion stdlib transitions`).
- **Keynote morph & Magic Move**: give `<Text>` / elements an explicit stable
  `key` when using `contentTransition={{ morph | numeric }}` or
  `transition={{ match, fly: true }}`.

### Layer 3: Imperative `motion` timelines

Use `motion={(el) => ({ ... })}` with a stable `key` when a single element
needs multi-step labeled choreography (`el.timeline`, `el.keyframes`,
`el.animateColor`); return `StyleProps` rather than mutating external state
(`anonmotion stdlib anonmotion`).

## Motion blur

- **Composition-wide**: pass `motionBlur={{ samples: 6, shutter: 180 }}` on
  `<Composition />`. Costs `samples×` rasterization time, so enable it only
  when whole-screen motion benefits from it.
- **Per-element (`@anonmotion/motion-blur`)**: prefer `<Trail layers={6} lagInFrames={1} trailOpacity={0.65}>`
  or `<CameraMotionBlur samples={8} shutterAngle={180}>` around fast-moving
  hero elements to avoid supersampling static backgrounds.

## Motion craft & transitions with a cause

Good motion comes from **rhythm, hierarchy, and cause**, not applying the same
`0.5 s` fade+slide to every box:

- **Ease by role**: long-tail ease-outs (`Easing.out(Easing.exp)` / `Easing.bezier(0.16, 1, 0.3, 1)`)
  for arrivals; ease-in-out (`Easing.inOut(Easing.cubic)`) for `<Camera>` / `<ThreeCanvas>`
  moves and color floods; accelerating ease-ins (`Easing.in(Easing.cubic)`) for
  zoom-throughs and exits. Use `Easing.linear` only for constant rotation,
  tickers, progress bars, and deterministic character scramble lock-ins.
- **Arrive slow, leave crisp**: make exits **40–50% shorter** than entrances in
  one clean motion. Overlap consecutive elements when the previous is **30–50%
  done** (purely sequential feels robotic; simultaneous feels cheap).
- **Springs**: reserve bounce strictly for position/scale — never bounce
  opacity or color, and never bounce serious editorial/industrial UI.
- **Zero-drift beat grid**: compute musical cue frames from the beat index
  (`Math.round(beatIdx * fps * 60 / bpm)`), never by repeatedly adding a
  rounded beat length.
- **Titles stay dead still once landed**: vary title entrances across scenes
  (clipped mechanical drive, word blur-in `blur: [6, 0]` + `opacity: [0, 1]`,
  color-reveal from muted to ink, Keynote `contentTransition={{ morph: true }}`,
  or `<TypeWriter>`). Never leave titles breathing, drifting, or floating after
  settling. Hold readable lines **`0.5 s + 0.3 s/word`** (last line ≥ `2 s`).

### Causal transitions (pick 2–4 per film; avoid generic crossfades)

| Transition | How to build it in AnonMotion |
|---|---|
| **Zoom through / object becomes world** | Track `<Camera>` into a focal button/panel, scale it past viewport bounds (`Easing.in`), and let its solid fill become the next scene's ground |
| **Carry across (Magic Move)** | Share `transition={{ match: "id", fly: true, spring: "smooth" }}` across scenes so an element shrinks/moves cleanly into its new home |
| **Color flood** | Hold the hero object anchored while `<GradientTransition oklab />` or `interpolateColors` floods the ground in `~12f` |
| **Iris / shutter from action** | Trigger `irisWipe` (`@anonmotion/effects/reveal`) or a `shader.layer` mechanical shutter expanding from the clicked control |
| **Blur swap on one stage** | Keep the ground static; fade outgoing elements with `blur: [0, 8]` in `5–6f` while incoming elements sharpen `[8, 0]` in `4–5f` |
| **Dip cut** | Darken the outgoing frame ~40% for `3f` before a hard cut so the beat reset feels intentional |

### Fast fixes when reviewing motion

| Feedback | Exact adjustment |
|---|---|
| *"Too fast"* | Slow `<Camera>` / `<ThreeCanvas>` zooms and pans to `0.7×` speed first |
| *"Titles keep moving"* | Clamp entrance curves cleanly and hold landed titles 100% static until exit |
| *"Feels like slides"* | Replace hard cuts with a causal handoff (Magic Move, `<Camera>` dive, or color flood) and cut mid-motion on the fastest frame |
| *"Feels busy"* | Remove a third of secondary animations; keep only the one hero move per shot |

## Done when

- Smooth animations read `f.exact` (not integer `f.index`), and color ramps
  use `{ oklab: true }`.
- Every `<TransitionSeries>` overlap is accounted for in `durationInFrames`.
- Every element using `contentTransition`, `transition`, or `motion` has an
  explicit stable `key`.
- Landed titles hold dead still with sufficient reading time; no two consecutive
  scenes repeat the exact same generic fade+slide entrance.
- Transition midpoints and peak motion frames have been checked with
  `anonmotion still`.
