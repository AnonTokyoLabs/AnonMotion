# Compositions

A composition is the unit of rendering in AnonMotion: a TypeScript or TSX
module whose default export renders one or more `<Composition />` elements
(optionally grouped in `<Folder>`), or exports a component function directly.

## Defining a composition

```tsx
import {
  Composition,
  useFrame,
  useAssets,
  audio,
  type SoundHandle,
} from "@anonmotion/core";
import { Column, Text } from "@anonmotion/ui";

type Props = { title: string; accent: string };

function IntroCard(props: Props) {
  const f = useFrame();
  const res = useAssets<{ chime: SoundHandle }>();
  audio(res.chime, { volume: 0.85 });

  return (
    <Column fill align="center" justify="center">
      <Text fontSize={72} bold color={props.accent}>
        {props.title} — {f.index}
      </Text>
    </Column>
  );
}

export default () => (
  <Composition
    id="intro-card"
    component={IntroCard}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={150}
    scale={2}
    dark
    background="#0b1120"
    defaultProps={{ title: "ANON TOKYO", accent: "#f472b6" }}
    setup={(assets) => ({
      chime: assets.pluck({ freq: 523.25, duration: 0.45, gain: 0.25 }),
    })}
  />
);
```

### `<Composition />` props

| Prop | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | `"composition"` | Identifier shown in Studio, CLI output, and used by `-id` in multi-composition entries. |
| `component` | `(props: P, assets: A) => JSX.Element` | required | Pure component evaluated for every frame, returning the JSX element tree. Read `setup` assets via `useAssets<A>()` (in the root or any child component) or the second `assets` parameter. |
| `width`, `height` | `number` | `1920`, `1080` | Physical output resolution in pixels. |
| `fps` | `number` | `30` | Frames per second (fractional rates like `29.97` or `23.976` are mapped to exact rational fractions for encoders). |
| `durationInFrames` | `number` | `90` | Total number of frames (`0` through `durationInFrames - 1`). |
| `scale` | `number` | `1` | Device-independent pixel (DIP) scale factor. A `1920×1080` composition with `scale={2}` lays out in `960×540` DIPs so text and native widgets keep natural proportions while rendering at full 1080p resolution. |
| `dark` | `boolean` | `false` | Switches MyGo's native UI theme tokens to dark mode. |
| `background` | `string` | theme background | Background color (hex, `rgb()`, `rgba()`, `oklch()`, or CSS named color) painted behind the composition. Ignored when `transparent` is set. |
| `transparent` | `boolean` | `false` | Leaves unpainted pixels transparent. Preserved by PNGs, `prores4444`, `vp9`, `.gif`, and `.webp`. |
| `locale` | `string` | `""` | Optional BCP 47 locale passed to the native UI context. |
| `motionBlur` | `{ samples: number; shutter?: number }` | disabled | Composition-wide shutter-angle supersampling. Each frame averages `samples` sub-frames spread across `shutter` degrees (default `180`). |
| `defaultProps` | `P` | `{}` | Default JSON-serializable input props passed to `calculateMetadata`, `setup`, and `component`. |
| `calculateMetadata` | `({ props, defaultProps, assets }) => MetadataResult \| void` | — | Optional hook that computes dynamic dimensions, duration, FPS, or modified `props` from input props or probed media before `setup` runs. |
| `setup` | `(assets, props) => A` | — | Runs once at load time to preload media, compile shaders, register fonts, and synthesize audio tracks. Must return a JSON-serializable object of handles and plain data. |

## Pure component exports

For quick sketches or single-scene files, export a component function directly
without wrapping it in `<Composition />`:

```tsx
import { AbsoluteFill, useCurrentFrame } from "anonmotion";

export const MyComposition = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontSize: 100,
        backgroundColor: "white",
      }}
    >
      The current frame is {frame}.
    </AbsoluteFill>
  );
};
```

A pure component export (`export default MyVideo` or named `export const MyComposition = () => ...`)
uses the default spec (`1920×1080`, `30` fps, `90` frames, `scale: 1`) and derives
its `id` from the export or function name. You can optionally export a `config`
object (`export const config = { width: 1280, height: 720, fps: 30, durationInFrames: 120 }`)
alongside a pure component to customize its metadata.

## Lifecycle

When AnonMotion loads a composition (`engine.LoadFile`, `anonmotion render`,
`anonmotion still`, or `anonmotion preview`), it runs in four stages:

1. **Bundle and compile**: Relative `.tsx`, `.ts`, `.js`, and `.json` imports
   are discovered, transformed to ES2022 modules via `esbuild`, scanned for
   GPU shaders (`shader` / `"use gpu"`) with `moejs/syntax`, and linked against
   the embedded standard library in `moejs`.
2. **Metadata (`calculateMetadata`)**: Runs once on the boot VM with merged
   `props` (`defaultProps` overridden by CLI `-props` or `engine.Options.Props`),
   `defaultProps`, and `assets`. Any returned fields (`durationInFrames`,
   `width`, `height`, `fps`, `scale`, `dark`, `background`, `transparent`,
   `locale`, `props`) override the static `<Composition />` props before `setup`
   runs.
3. **Asset preload (`setup`)**: Runs once on the boot VM. Every handle
   returned by `assets.*` (`SoundHandle`, `ImageHandle`, `GifHandle`,
   `VideoHandle`, `ShaderHandle`, font family strings) is stored in the
   immutable, thread-safe `AssetRegistry`. The return value of `setup` is
   serialized to JSON once and deserialized into each worker VM, where any
   component can read it with `useAssets()`.
4. **Frame evaluation (`component`)**: Runs on isolated per-worker VMs. During
   video export, Pass 1 evaluates audio cues while pruning visual subtrees,
   and Pass 2 evaluates frames (with optional multi-core lookahead prefetch)
   and mounts them into MyGo's GPU renderer.

## Dynamic metadata (`calculateMetadata`)

Use `calculateMetadata` when a composition's duration, resolution, or props
depend on external media or runtime input props:

```tsx
import { Composition, useAssets, type VideoHandle } from "@anonmotion/core";
import { Video } from "@anonmotion/ui";

function ClipWrapper() {
  const res = useAssets<{ clip: VideoHandle }>();
  return <Video src={res.clip} fill fit="cover" />;
}

export default () => (
  <Composition
    id="clip-wrapper"
    component={ClipWrapper}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={90}
    defaultProps={{ clipPath: "./clip.mp4", title: "Demo" }}
    calculateMetadata={({ props, assets }) => {
      const clip = assets.video(props.clipPath);
      return {
        width: clip.width,
        height: clip.height,
        fps: clip.fps,
        durationInFrames: Math.max(1, Math.round(clip.durationInSeconds * clip.fps)),
        props: { title: props.title.toUpperCase() },
      };
    }}
    setup={(assets, props) => ({ clip: assets.video(props.clipPath) })}
  />
);
```

`calculateMetadata` may return `frames` as an alias for `durationInFrames`.
Returned `props` are shallow-merged on top of the active props before `setup`
and `component` execute.

## Loading assets in `setup(assets, props)` and reading via `useAssets()`

Heavy I/O, media decoding with options, font registration, raw shader
compilation, and procedural soundtrack synthesis belong in `setup(assets, props)`
— never inside your frame component. Handles are immutable and safe to share
across all concurrent worker VMs. Read the returned object anywhere inside your
component tree with `useAssets<MyAssets>()` (or via the second `assets`
parameter of the root `component`).

> For simple static images, audio, video, or GIFs without custom load options,
> `<Image>`, `<Img>`, `<img>`, `<Audio>`, `audio()`, `<Video>`, and `<Gif>` also
> accept string paths directly such as `src={staticFile("hero.png")}`, caching
> them automatically.

| Method | Returns | Purpose |
|---|---|---|
| `assets.sound(pathOrUrl)` | `SoundHandle` | Decode WAV/MP3/etc. audio file (local path or HTTP/HTTPS URL). |
| `assets.pluck(opts?)` | `SoundHandle` | Synthesize a percussive 48 kHz pluck tone (`freq`, `duration`, `gain`). |
| `assets.track(durationSec, build)` | `SoundHandle` | Synthesize a 48 kHz stereo soundtrack with `TrackBuilder`. |
| `assets.image(pathOrUrl)` | `ImageHandle` | Decode PNG/JPEG/WebP image into a reusable GPU bitmap. |
| `assets.gif(pathOrUrl)` | `GifHandle` | Decode animated GIF or animated WebP frames and delays. |
| `assets.video(pathOrUrl, opts?)` | `VideoHandle` | Open an FFmpeg streaming video decoder and optional audio track. |
| `assets.shader(kageSource)` | `ShaderHandle` | Compile raw Kage shader source strings. |
| `assets.shaderFile(path)` | `ShaderHandle` | Read and compile a Kage `.kage` shader file from disk. |
| `assets.font(pathOrUrl, family?)` | `string` | Load a `.ttf`/`.otf` font file and return its registered family name. |
| `assets.googleFont(family, opts?)` | `string` | Download, cache, and register a Google Font (`weight`, `italic`). |

Relative paths are resolved against the directory of the entry file. Because
`setup`'s return value is serialized across worker VMs, return plain objects,
arrays, primitives, and `assets.*` handles — do not return functions or class
instances from `setup`.

## Multi-composition projects (`<>` and `<Folder>`)

Group multiple compositions into one entry file by returning a fragment of
`<Composition />` elements (or imported composition components) and optional
`<Folder name="...">` groups:

```tsx
import { Composition, Folder } from "@anonmotion/core";
import IntroComp from "./intro/index";
import ShowcaseComp from "./showcase/index";
import { OutroScene } from "./outro/OutroScene";

export default () => (
  <>
    <IntroComp />
    <Folder name="Marketing">
      <ShowcaseComp />
      <Composition
        id="outro"
        component={OutroScene}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={90}
      />
    </Folder>
  </>
);
```

Inspect and select compositions from the CLI:

```sh
anonmotion list project.tsx
anonmotion preview -id showcase project.tsx
anonmotion render -id intro -o out/intro.mp4 project.tsx
```

When `-id` is given to `render`, `still`, or `preview`, AnonMotion's loader
scans the entry's relative imports and **prunes unrelated imported
compositions** before transforming or executing them, keeping startup fast
even in large multi-composition repositories like [`examples/project.tsx`](../examples/project.tsx).
In Studio (`anonmotion preview`), a dropdown in the header switches between
all compositions in the project on the fly.

## Live input props

Override `defaultProps` from the CLI with `-props`:

```sh
anonmotion render -props '{"title":"v2.0 Release","accent":"#38bdf8"}' -o out.mp4 intro.tsx
```

When embedding `player.Player` in a Go application, call
`p.SetInputProps(map[string]any{...})` to update props live on the next frame
without reloading the bundle.

## Determinism and purity rules

Worker VMs may evaluate frames out of order or in parallel across CPU cores,
and Studio seeks freely back and forth. Keep your composition `component`
strictly deterministic:

- **Derive all motion from frame time**: read `useFrame()` (`f.index`,
  `f.exact`, `f.seconds`, `f.progress`) or `spring()` / `interpolate()`.
  Never call `Date.now()` or `performance.now()`.
- **Use seeded randomness**: call `random("particle-" + i)`,
  `randomFloat(seed, min, max)`, `randomInt(seed, min, max)`, or
  `randomPick(seed, items)` from `@anonmotion/core`, or `noise2D` / `noise3D` /
  `noise4D` from `@anonmotion/noise`. Never call `Math.random()`.
- **No cross-frame mutable state**: do not accumulate counters, physics
  positions, or lazy caches in module-level variables inside your component;
  each worker VM has its own JS heap and evaluates a different subset of frames.
- **Keep heavy drawing lazy**: put Canvas and PixelCanvas generation inside
  `draw={(ctx) => ...}` and `pixels={() => rgba}` callbacks rather than
  top-level component code so Pass-1 audio pruning can skip them and Pass-2
  prefetch workers can parallelize them.
