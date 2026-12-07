# AnonMotion standard library inventory

Every `@anonmotion/<name>` module is embedded inside the Go binary via
`//go:embed` and accepts the aliases `anonmotion/<name>` and `anon:<name>`.
Run `anonmotion stdlib` to verify against the installed binary.

| Module | Key exports |
|---|---|
| `anonmotion` | Umbrella barrel re-exporting `core`, `easing`, `animation`, `ui`, `player`, `canvas`, `shader`, `shapes`, `layout` |
| `@anonmotion/core` | `Composition`, `Folder`, `useFrame`, `useCurrentFrame`, `useVideoConfig`, `useAssets`, `Sequence`, `Series` (`Series.Sequence`), `Loop`, `Layer`, `AbsoluteFill`, `Freeze`, `Camera`, `Fragment`, `audio`, `Audio`, `random`, `staticFile` |
| `@anonmotion/ui` | `Column`, `Row`, `Box`, `Text`, `Spacer`, `Image`, `Img`, `Video`, `Audio`, `Gif`, `Path`, `Canvas`, `PixelCanvas`, `ShaderFill`, `Switch`, `Slider`, `Progress`, `Badge`, `Button`, `PrimaryButton` (plus native HTML tags `div`, `span`, `p`, `h1`–`h6`, `img`) |
| `@anonmotion/animation` | `interpolate`, `interpolateColor`, `interpolateColors`, `spring`, `springIn`, `measureSpring`, `stepFrame`, `makeTransform`, `translate`, `translateX`, `translateY`, `scale`, `scaleX`, `scaleY`, `rotate`, `skew`, `skewX`, `skewY` |
| `@anonmotion/easing` | `Easing` (`linear`, `step0`, `step1`, `ease`, `quad`, `cubic`, `sin`, `circle`, `exp`, `bounce`, `poly`, `elastic`, `back`, `bezier`, `in`, `out`, `inOut`) |
| `@anonmotion/transitions` | `TransitionSeries` (`.Sequence`, `.Transition`, `.Overlay`), `linearTiming`, `springTiming`, `none`, `fade`, `slide`, `wipe`, `flip`, `clockWipe` |
| `@anonmotion/motion-blur` | `Trail`, `CameraMotionBlur` |
| `@anonmotion/canvas` | `Path2D`, `createVirtualCanvas` (+ automatic Canvas 2D runtime for `<Canvas mode="2d">`) |
| `@anonmotion/shapes` | `makeRect`, `makeCircle`, `makeEllipse`, `makeTriangle`, `makePolygon`, `makeStar`, `makePie`, `projectIso`, `morphPolygon` |
| `@anonmotion/paths` | `getLength`, `getPointAtLength`, `getTangentAtLength`, `evolvePath`, `getBoundingBox`, `reversePath`, `translatePath`, `scalePath`, `interpolatePath` |
| `@anonmotion/noise` | `noise2D`, `noise3D`, `noise4D` |
| `@anonmotion/layout` | `measureText`, `fitText`, `fillTextBox`, `rasterizeGlyph`, `framesFromSeconds` |
| `@anonmotion/shader` | `shader`, `shader.color`, `shader.layer`, `shader.distort`, `comptime`, `"use gpu"` helpers, unified `Sampler` (`layer`, `ctx.backdrop`, `ctx.source`, `ctx.image0..3`, `ImageHandle`), vector/matrix constructors (`vec2..4`, `ivec2..4`, `uvec2..4`, `mat2..4`) & math builtins (`sin..smoothstep`, `discard`) |
| `@anonmotion/effects` | 77 composable GPU effects across 7 categories (also importable per category: `@anonmotion/effects/color`, `blur`, `reveal`, `distort`, `stylize`, `generate`, `transform`) |
| `@anonmotion/gif` | `Gif`, `getGifFrameIndex` |
| `@anonmotion/lottie` | `Lottie`, `getLottieDurationInFrames` |
| `@anonmotion/fonts` | `loadFont`, `loadGoogleFont` |
| `@anonmotion/media-utils` | `getAudioData`, `getVideoMetadata`, `visualizeAudio`, `visualizeAudioWaveform`, `createSmoothSvgPath` |
| `@anonmotion/captions` | `parseSrt`, `parseVtt`, `serializeSrt`, `serializeVtt`, `createTikTokStyleCaptions`, `getActiveCaption`, `getActivePage` |
| `@anonmotion/player` | `Player` (nested TSX composition preview component) |
