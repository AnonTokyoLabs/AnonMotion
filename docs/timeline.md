# Timeline and staging

AnonMotion structures video time declaratively with frame hooks and
time-shifting containers, all exported from `@anonmotion/core` (and the
umbrella `anonmotion` module).

## Reading the current frame

Call `useFrame()` inside `render()` or any child component to inspect the
active timeline frame:

```tsx
import { useFrame, useVideoConfig } from "@anonmotion/core";

function Caption() {
  const f = useFrame();
  const cfg = useVideoConfig();
  return <Text>{`${f.index}/${f.count} (${f.seconds.toFixed(2)}s) @ ${cfg.width}x${cfg.height}`}</Text>;
}
```

### `FrameInfo` (`useFrame()`)

| Field | Type | Description |
|---|---|---|
| `index` | `number` | Integer zero-based frame index (`0` to `count - 1`). |
| `exact` | `number` | Fractional frame index. Equals `index` on normal frames; carries sub-frame offsets during `motionBlur` or `<CameraMotionBlur>` supersampling. Prefer `f.exact` for smooth interpolation. |
| `count` | `number` | Total frames in the active scope (the composition or enclosing `<Sequence>` / `<Loop>`). |
| `fps` | `number` | Composition frame rate. |
| `seconds` | `number` | Exact time in seconds (`exact / fps`). |
| `progress` | `number` | Normalized progress from `0` (first frame) to `1` (last frame). |
| `timeMs` | `number` | Exact time in milliseconds (`seconds * 1000`). |

`useCurrentFrame()` is a shorthand that returns `useFrame().index`.

### `VideoConfig` (`useVideoConfig()`)

Returns `{ id, width, height, fps, durationInFrames, scale, viewport }` for the active
composition, where `width` and `height` are physical output pixels and `viewport`
(`ViewportRect`) provides responsive layout metrics in logical DIP coordinates
(`width = cfg.width / scale`, `height = cfg.height / scale`):

| `viewport` field | Type | Description |
|---|---|---|
| `width`, `height` | `number` | Logical viewport size in DIPs. |
| `x`, `y`, `left`, `top`, `right`, `bottom` | `number` | Viewport bounds (`0`, `0`, `0`, `0`, `width`, `height`). |
| `cx`, `cy` | `number` | Horizontal and vertical center (`width / 2`, `height / 2`). |
| `vw`, `vh` | `number` | 1% of logical width and height (`width / 100`, `height / 100`). |
| `vmin`, `vmax` | `number` | 1% of the smaller and larger logical dimension. |
| `aspectRatio` | `number` | `width / height` (`0` when `height === 0`). |

## `<Sequence>`

`<Sequence>` displays its children during a slice of the timeline and shifts
`useFrame()` inside its subtree so frame `0` begins at `from`.

```tsx
import { Sequence } from "@anonmotion/core";

<Sequence from={30} durationInFrames={60}>
  <TitleCard /> {/* inside TitleCard, useFrame().index runs 0..59 */}
</Sequence>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `from` | `number` | `0` | Start frame relative to the parent timeline. |
| `durationInFrames` (or `duration`) | `number` | until end | Number of frames the sequence stays mounted. `0` or omitted runs to the end of the parent scope. |
| `layout` | `"absolute-fill" \| "none"` | `"absolute-fill"` | `"absolute-fill"` wraps children in a full-stage overlay layer (like a track in a video editor). `"none"` shifts the frame without creating a wrapper layer, allowing children to participate in an enclosing `Row` or `Column`. |

Outside `[from, from + duration)`, `<Sequence>` does not execute or mount its
children (and any `audio()` calls inside them are silent). Negative `from`
values are supported and start children mid-way through at frame `-from`.

## `<Series>`

`<Series>` plays `<Series.Sequence>` children back-to-back without manual
frame arithmetic:

```tsx
import { Series } from "@anonmotion/core";

<Series>
  <Series.Sequence durationInFrames={60}>
    <Intro />
  </Series.Sequence>
  <Series.Sequence offset={-12} durationInFrames={90}>
    <FeatureDemo />
  </Series.Sequence>
  <Series.Sequence durationInFrames={45}>
    <Outro />
  </Series.Sequence>
</Series>
```

Each `<Series.Sequence>` starts immediately after the previous sequence ends,
shifted by `offset` (positive for a gap, negative for an overlap). Use
[`<TransitionSeries>`](motion.md#scene-transitions-transitionseries) when you
want animated cross-fades, slides, wipes, or flips between adjacent scenes.

## `<Loop>`

`<Loop>` wraps `useFrame()` around every `durationInFrames` (or `duration`)
frames so short animations repeat seamlessly:

```tsx
import { Loop } from "@anonmotion/core";

<Loop durationInFrames={30}>
  <SpinningBadge /> {/* useFrame().index repeats 0..29 */}
</Loop>
```

`<Loop>` requires a positive `durationInFrames` / `duration`.

## `<Freeze>`

`<Freeze>` pins `useFrame()` inside its subtree to a fixed frame number:

```tsx
import { Freeze } from "@anonmotion/core";

<Freeze frame={42} active={f.index >= 42}>
  <AnimatedChart />
</Freeze>
```

When `active` is `false`, children receive the normal live frame.

## `<Layer>` and `<AbsoluteFill>`

`<Layer>` (aliased as `<AbsoluteFill>`) creates a full-stage compositing
container filling the composition bounds `(0, 0, W, H)`. Stack multiple
`<Layer>` elements to compose background, hero content, HUD overlays, and
post-processing passes in painter order (later siblings draw on top):

```tsx
import { Layer, AbsoluteFill } from "@anonmotion/core";
import { vignette } from "@anonmotion/effects";

<Layer effects={[vignette({ amount: 0.35 })]}>
  <AbsoluteFill>
    <BackgroundCanvas />
  </AbsoluteFill>
  <AbsoluteFill>
    <HeroContent />
  </AbsoluteFill>
  <AbsoluteFill>
    <Subtitles />
  </AbsoluteFill>
</Layer>
```

### Stage stacking semantics

Inside a compositing stage (`<Layer>`, `<Sequence>`, `<Camera>`, or the
composition root, when no explicit flex layout props such as `gap`, `padding`,
`align`, or `justify` are set on the stage):

- Multiple direct `fill` children (for example, two stacked `<Canvas fill>`
  elements) overlay each other at `(0, 0, W, H)` rather than splitting column
  height.
- Non-absolute siblings placed after an absolute/overlay sibling stay in front
  of that earlier sibling in document order (for example, subtitles declared
  after a `<Sequence>` render above the sequence).
- Explicit `zIndex` values override document order within the same parent.

`<Layer>` also accepts `effects={[...]}` (or `effect={...}`), `opacity`,
transforms, and style props, making it the standard way to apply whole-scene
GPU post-processing effects.

## `<Camera>`

`<Camera>` wraps its children in a virtual 2D viewport transform for panning,
zooming, and rotating over large scenes or multi-board explainers:

```tsx
import { Camera, useFrame } from "@anonmotion/core";
import { interpolate } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";

function PanShot() {
  const f = useFrame();
  const zoom = interpolate(f.exact, [0, 60], [1.0, 1.8], {
    easing: Easing.inOut(Easing.cubic),
  });
  const camX = interpolate(f.exact, [0, 60], [0, 240], {
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <Camera x={camX} y={0} zoom={zoom} rotation={0} originX={0.5} originY={0.5}>
      <WorldBoard />
    </Camera>
  );
}
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `x`, `y` | `number` | `0`, `0` | Camera offset in DIPs (translates children by `(-x, -y)`). |
| `zoom` | `number` | `1` | Scale multiplier around `(originX, originY)`. Values `<= 0` are ignored. |
| `rotation` | `number` | `0` | Viewport rotation in degrees. |
| `originX`, `originY` | `number` | `0.5`, `0.5` | Normalized transform origin (`0..1` along width and height). |

`<Camera>` also accepts standard element props such as `zIndex`, `opacity`,
and `clip`.
