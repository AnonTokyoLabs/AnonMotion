# Media and fonts

AnonMotion supports preloading images, video clips, animated GIFs/WebPs, and
custom fonts during `setup(assets)` (read via `useAssets()`), as well as
passing string paths directly (`src={staticFile("...")}`) to `<Image>`, `<Img>`,
`<img>`, `<Video>`, `<Gif>`, and `<Audio>` for automatic on-demand loading and
caching.

## Images

Pass a string path (`staticFile(...)`) directly to `<Image>`, `<Img>`, or
`<img>`, or preload with `assets.image(pathOrUrl)` in `setup(assets)` when you
need handle dimensions (`width`, `height`) or `<Canvas>` / shader sampling:

```tsx
import {
  Composition,
  useAssets,
  staticFile,
  type ImageHandle,
} from "@anonmotion/core";
import { Image, Img } from "@anonmotion/ui";

function PhotoCard() {
  const res = useAssets<{ photo: ImageHandle }>();
  return (
    <>
      <Image src={res.photo} fill fit="cover" radius={24} />
      <Img
        src={staticFile("assets/badge.png")}
        style={{ position: "absolute", top: 24, right: 24, width: 96, height: 96, objectFit: "contain" }}
      />
    </>
  );
}

export default () => (
  <Composition
    id="photo-card"
    component={PhotoCard}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={90}
    setup={(assets) => ({
      photo: assets.image("./assets/hero.png"),
      remote: assets.image("https://example.com/banner.webp"),
    })}
  />
);
```

- `ImageHandle` exposes `{ width, height }`.
- `fit` (or `style={{ objectFit: ... }}`) accepts `"cover"`, `"contain"`, `"fill"`, or `"none"`.
- `<Image>`, `<Img>`, and lowercase `<img>` all accept either an `ImageHandle`
  or a string path/URL (`src={staticFile("...")}`).
- Inside `<Canvas mode="2d">`, `ctx.drawImage(img, ...)` supports the 3-, 5-,
  and 9-argument HTML5 forms for cropping and sprite sheets.

## Video (`assets.video` and `<Video>`)

`assets.video(pathOrUrl, opts?)` opens an asynchronous streaming FFmpeg
decoder (backed by `ffprobe` + `ffmpeg` on `PATH`) with a bounded LRU frame
cache (up to 280 MiB per clip) and optional synchronized audio extraction.
`<Video>` also accepts a string path (`src={staticFile("footage/demo.mp4")}`)
directly when no custom `VideoLoadOptions` are needed.

```tsx
import {
  Composition,
  Sequence,
  useAssets,
  type VideoHandle,
} from "@anonmotion/core";
import { Video } from "@anonmotion/ui";

function VideoComp() {
  const res = useAssets<{ clip: VideoHandle }>();
  return (
    <Sequence from={15} durationInFrames={120}>
      <Video
        src={res.clip}
        fill
        fit="cover"
        trimBefore={30}
        playbackRate={1.0}
        volume={0.85}
      />
    </Sequence>
  );
}

export default () => (
  <Composition
    id="video-comp"
    component={VideoComp}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={150}
    setup={(assets) => ({
      clip: assets.video("./footage/demo.mp4", {
        fps: 30,
        maxWidth: 1920,
        maxHeight: 1080,
      }),
    })}
  />
);
```

### `VideoLoadOptions`

| Option | Type | Description |
|---|---|---|
| `fps` | `number` | Target decode frame rate (defaults to source stream rate). |
| `width`, `height` | `number` | Exact decode dimensions. |
| `maxWidth`, `maxHeight` | `number` | Fit decoded frames within a bounding box while preserving aspect ratio. |
| `crop` | `[top, right, bottom, left]` | Normalized crop fractions in `[0, 1)`. |
| `muted` / `noAudio` | `boolean` | Skip extracting the clip's audio stream into a `SoundHandle`. |

`VideoHandle` exposes `{ width, height, fps, duration, durationInSeconds, hasAudio, audio? }`.
Videos whose source pixel format carries an alpha channel (`yuva*`, `rgba`,
`bgra`, etc.) decode as RGBA with transparency preserved; opaque streams
decode as compact NV12 and convert on demand.

### `<Video>` props

`<Video>` accepts all `BaseElementProps`, `fit` (`"cover" | "contain" | "fill" | "none"`),
all [`AudioPlayOptions`](audio.md#audioplayoptions) (`volume`, `muted`,
`trimBefore`/`startFrom`, `trimAfter`/`endAt`, `playbackRate`, `loop`), plus
an optional explicit `frame` override (defaults to `useFrame().index`).

When `res.clip.audio` is present and `muted` is not set, `<Video>`
automatically registers the synchronized audio cue so sound stays locked to
the video frames across trims and `<Sequence>` shifts.

Use `getVideoMetadata(src)` from `@anonmotion/media-utils` to read
`{ width, height, fps, durationInSeconds, aspectRatio, hasAudio }` from a
`VideoHandle` or path string.

## Animated GIF and WebP (`@anonmotion/gif`)

Decode animated GIF and animated WebP files purely in Go with `assets.gif()`
and render frame-accurate animations with `<Gif>`:

```tsx
import { staticFile } from "@anonmotion/core";
import { Gif, getGifFrameIndex } from "@anonmotion/gif";

// Preload in setup(assets) when you need GifHandle metadata:
const sticker = assets.gif("./assets/dance.gif");

// Inside your component (accepts a GifHandle or a string path):
<Gif src={staticFile("assets/dance.gif")} width={320} height={320} fit="contain" loop playbackRate={1.0} />
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `src` | `GifHandle \| string` | required | Handle from `assets.gif(...)` (`{ width, height, frameCount, durationInSeconds, loopCount }`) or a string path/URL (`staticFile(...)`). |
| `fit` | `"contain" \| "cover" \| "fill" \| "none" \| "scaleDown"` | `"contain"` | Scaling mode inside the box. |
| `loop` | `boolean` | `true` | Loop when reaching the end of the GIF timeline. |
| `playbackRate` | `number` | `1` | Speed multiplier. |
| `startFrom` | `number` | `0` | Composition frame offset before playback starts. |
| `frame` / `gifFrame` | `number` | auto | Explicit composition frame or direct GIF frame index override. |

`getGifFrameIndex(gif, seconds, { loop?, playbackRate? })` returns the exact
GIF frame index at a given timestamp.

## Lottie JSON (`@anonmotion/lottie`)

Play vector Lottie animations directly on AnonMotion's GPU Canvas 2D backend
using the pure-TypeScript `@anonmotion/lottie` player:

```tsx
import { Lottie, getLottieDurationInFrames } from "@anonmotion/lottie";
import badgeAnim from "./assets/badge.json";

const total = getLottieDurationInFrames(badgeAnim, 30);

<Lottie
  animationData={badgeAnim}
  width={400}
  height={400}
  loop
  playbackRate={1}
  direction="forward"
/>
```

Because `.json` files can be imported directly with standard ES `import`
statements, Lottie animations require no `assets.*` call in `setup`.

## Fonts (`@anonmotion/fonts` and `assets`)

Register local `.ttf`/`.otf` files, remote font URLs, or Google Fonts once
in `setup(assets)` and reference the returned family name via `font` or
`fontFamily` on `<Text>` or `<Canvas>`:

```tsx
import { loadFont, loadGoogleFont } from "@anonmotion/fonts";

// In setup(assets):
const display = loadGoogleFont({ assets, family: "Space Grotesk", weight: 700 });
const mono = loadFont({ assets, family: "JetBrains Mono", url: "./fonts/JetBrainsMono-Regular.ttf" });
// Equivalent shorthand directly on assets:
const serif = assets.googleFont("Playfair Display", { weight: 600, italic: true });
const custom = assets.font("./fonts/Brand.otf", "BrandDisplay");

// Inside your component:
const res = useAssets<{ display: string }>();
<Text font={res.display} fontSize={72} bold>
  Sharp Typography
</Text>
```

`loadGoogleFont` / `assets.googleFont` queries the Google Fonts CSS API for a
TTF/OTF face, caches the downloaded font file on disk, and registers it with
MyGo's text shaper (`go-text/typesetting`). Fonts are registered once per
process.

## Paths (`staticFile`) and remote cache

- `staticFile(relPath)` from `@anonmotion/core` normalizes a relative path
  string (`"./" + relPath`) for use with `assets.*` loaders or direct string
  `src={staticFile("...")}` props on `<Image>`, `<Img>`, `<img>`, `<Audio>`,
  `<Video>`, and `<Gif>`.
- Every `assets.*` loader (`sound`, `image`, `gif`, `video`, `font`) resolves
  relative paths against the entry file's directory and accepts `http://` and
  `https://` URLs directly.
- Remote downloads are cached deterministically by SHA-256 of the URL under
  `<UserCacheDir>/anonmotion/remote` (using atomic `.part` writes and per-file
  locking), so subsequent renders and Studio reloads reuse the cached file
  offline without re-downloading.
