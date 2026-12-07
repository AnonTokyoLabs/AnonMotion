# Built-in GPU effects

`@anonmotion/effects` ships **77 composable GPU effects** across 7
categories. Each effect function returns a lightweight `EffectDescriptor`
whose Kage shader is compiled lazily on first use and cached process-wide.

## Applying and chaining effects

Pass one effect via `effect={...}` or an ordered array via `effects={[...]}`
on any element or `<Layer>`:

```tsx
import { Layer } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";
import { glow, shine, chromaticAberration, vignette } from "@anonmotion/effects";

<Layer
  effects={[
    chromaticAberration({ intensity: 3.0, radial: true }),
    vignette({ amount: 0.35, radius: 0.55, softness: 0.65 }),
  ]}
>
  <Text
    fontSize={84}
    bold
    color="#f8fafc"
    effects={[
      glow({ radius: 18, intensity: 0.5, threshold: 0.45, color: "#f472b6" }),
      shine({ progress: f.progress, width: 0.2, intensity: 0.85 }),
    ]}
  >
    ANON MOTION
  </Text>
</Layer>
```

- **Execution order**: `effects={[first, second, third]}` applies `first` to
  the element's rendered pixels, feeds that result into `second`, and then
  into `third`.
- **Conditional toggling**: every effect accepts `enabled?: boolean` (default
  `true`), and `effects` ignores `false`, `null`, and `undefined` entries so
  you can toggle passes cleanly without changing tree structure.
- **Color parameters**: every `ColorInput` accepts a hex string (`#rgb`,
  `#rrggbb`), `rgb(...)`, or normalized/0–255 `[r, g, b]` tuple.
  `ColorAlphaInput` additionally accepts `#rgba`, `#rrggbbaa`, `rgba(...)`,
  or `[r, g, b, a]`.
- **Category sub-imports**: you can import from `@anonmotion/effects` or a
  specific category such as `@anonmotion/effects/color` or
  `@anonmotion/effects/blur`.

---

## 1. Color & Gradient (21)

| Effect | Options | Description |
|---|---|---|
| `brightness` | `{ amount? }` | Adjusts overall luminance. |
| `contrast` | `{ amount? }` | Expands or compresses tonal contrast around midpoint. |
| `saturation` | `{ amount? }` | Scales chroma intensity (`0` = grayscale, `1` = original, `>1` = vivid). |
| `grayscale` | `{ amount? }` | Desaturates toward Rec. 709 luminance (`0..1`). |
| `invert` | `{ amount? }` | Inverts RGB channels (`0..1`). |
| `vibrance` | `{ amount? }` | Boosts muted colors more strongly than already-saturated tones. |
| `exposure` | `{ exposure?, stops? }` | Photographic EV exposure shift (`2^stops`). |
| `hue` | `{ angle?, degrees?, hue? }` | Rotates hue in degrees. |
| `tint` | `{ color?, amount? }` | Blends a solid color tint over the element. |
| `duotone` | `{ dark?, light?, shadows?, highlights?, amount? }` | Maps luminance onto a two-color shadow/highlight ramp. |
| `colorCorrection` | `{ brightness?, contrast?, saturation?, exposure?, gamma?, hue? }` | Combined single-pass grading control. |
| `colorKey` | `{ color?, threshold?, smoothness?, spill? }` | Chroma key / green-screen removal with edge smoothing and spill suppression. |
| `curves` | `{ shadows?, midtones?, highlights? }` | Three-zone tonal curve adjustment. |
| `levels` | `{ inputBlack?, inputWhite?, gamma?, outputBlack?, outputWhite? }` | Input/output black & white point remapping with gamma. |
| `shadowsHighlights` | `{ shadows?, highlights? }` | Lifts dark shadows or recovers bright highlights independently. |
| `whiteBalance` | `{ temperature?, tint? }` | Warm/cool temperature and green/magenta tint correction. |
| `lut` | `{ preset?, intensity?, shadowTint?, highlightTint? }` | Cinematic color look presets: `"tealOrange"`, `"warmFilm"`, `"coolNoir"`, `"fadedVintage"`, `"cyberpunk"`. |
| `thermalVision` | `{ amount?, contrast? }` | False-color infrared / thermal palette mapping. |
| `linearGradient` | `{ from?, to?, angle?, opacity? }` | Overlays a directional linear gradient across the element. |
| `linearGradientTint` | `{ from?, to?, angle?, amount? }` | Tints the element's luminance with a directional gradient. |
| `repeatingLinearGradient` | `{ from?, to?, angle?, repeat?, opacity? }` | Repeating striped linear gradient overlay. |

## 2. Blur & Shadow (11)

| Effect | Options | Description |
|---|---|---|
| `blur` | `{ radius? }` | Smooth isotropic GPU blur. |
| `lensBlur` | `{ radius?, highlightBoost?, samples? }` | Bokeh-style disc blur with bright highlight blooming. |
| `linearProgressiveBlur` | `{ radius?, angle?, start?, end? }` | Depth-of-field blur ramping linearly along `angle`. |
| `radialProgressiveBlur` | `{ radius?, centerX?, centerY?, innerRadius?, outerRadius? }` | Sharp center transitioning smoothly to blurred periphery. |
| `regionBlur` | `{ x?, y?, width?, height?, radius?, feather? }` | Blurs only a normalized rectangular region (privacy/focus mask). |
| `zoomBlur` | `{ centerX?, centerY?, strength?, samples? }` | Radial motion/zoom blur streaming outward from a focal point. |
| `dropShadow` | `{ offsetX?, offsetY?, blur?, color? }` | Alpha-aware GPU drop shadow following arbitrary shapes and text. |
| `longShadows` | `{ angle?, length?, color?, steps? }` | Flat-design extruded directional long shadow. |
| `glow` | `{ radius?, intensity?, threshold?, color? }` | Bloom/glow extracted from pixels brighter than `threshold`. |
| `outline` | `{ width?, color? }` | Alpha-silhouette outer stroke around any element or text. |
| `lightTrail` | `{ angle?, length?, threshold?, intensity?, steps? }` | Directional bright-pixel light streaks. |

## 3. Reveal (6)

| Effect | Options | Description |
|---|---|---|
| `evolve` | `{ progress?, scale?, softness? }` | Organic FBM noise dissolve reveal (`progress`: `0..1`). |
| `tear` | `{ progress?, angle?, roughness?, edgeColor? }` | Ripped-paper reveal with jagged fibrous edge. |
| `filmBurn` | `{ progress?, scale?, glow? }` | Hot glowing celluloid burn-through transition. |
| `radialWipe` | `{ progress?, centerX?, centerY?, feather?, startAngle? }` | Clock/radar angular sweep reveal. |
| `irisWipe` | `{ progress?, centerX?, centerY?, feather? }` | Circular expanding/contracting iris mask. |
| `venetianBlinds` | `{ progress?, count?, angle?, feather? }` | Repeating slatted blind reveal. |

## 4. Distort (13)

| Effect | Options | Description |
|---|---|---|
| `barrelDistortion` | `{ strength?, zoom? }` | Optical barrel or pincushion lens warp. |
| `chromaticAberration` | `{ intensity?, angle?, radial? }` | RGB channel separation (directional or radial lens fringing). |
| `fisheye` | `{ strength? }` | Wide-angle spherical fisheye distortion. |
| `magnify` | `{ centerX?, centerY?, radius?, zoom?, feather?, shape? }` | Magnifying loupe (`"circle"` or `"square"`). |
| `cornerPin` | `{ topLeft?, topRight?, bottomLeft?, bottomRight? }` | Four-corner projective/bilinear warp (normalized coordinates). |
| `pageTurn` | `{ progress?, radius?, backOpacity? }` | Curling paper page-turn effect with backside shading. |
| `sphere` | `{ radius?, rotation?, shading? }` | Maps the element onto a rotating 3D sphere. |
| `cylinder` | `{ radius?, rotation?, shading? }` | Wraps the element around a rotating 3D cylinder. |
| `wave` | `{ amplitude?, wavelength?, phase?, direction? }` | Sinusoidal ripple (`"horizontal"` or `"vertical"`). |
| `skew` | `{ skewX?, skewY? }` | Post-process shear distortion. |
| `turbulentDisplace` | `{ amount?, size?, evolution? }` | Animated FBM turbulence displacement. |
| `noiseDisplacement` | `{ amount?, scale?, seed? }` | Procedural hash/value-noise pixel displacement. |
| `glitch` | `{ intensity?, seed?, slices? }` | Horizontal slice tearing + RGB glitch shift. |

## 5. Stylize (12)

| Effect | Options | Description |
|---|---|---|
| `pixelate` | `{ blockSize?, size? }` | Mosaic block pixelation. |
| `halftone` | `{ dotSize?, shape?, inkColor?, paperColor?, preserveColor? }` | Print halftone screen (`"circle"`, `"square"`, or `"line"`). |
| `vignette` | `{ amount?, radius?, softness?, color? }` | Edge darkening / cinematic vignette. |
| `scanlines` | `{ spacing?, opacity?, offset? }` | CRT horizontal scanline overlay. |
| `speckle` | `{ density?, amount?, seed? }` | Film dust / organic paper speckles. |
| `noise` | `{ amount?, seed?, monochrome? }` | Film grain overlay (color or monochrome). |
| `emboss` | `{ angle?, depth?, strength?, blend? }` | Directional relief emboss shading. |
| `bevelAlpha` | `{ thickness?, angle?, strength? }` | Lit 3D bevel along alpha edges. |
| `roughenEdges` | `{ border?, scale?, evolution? }` | Hand-drawn/inked roughened alpha silhouette. |
| `shatter` | `{ progress?, scale?, spread? }` | Fractures and scatters Voronoi shards outward. |
| `shine` | `{ progress?, width?, intensity?, angle?, color? }` | Sweeping specular light glint across opaque pixels. |
| `shrinkwrap` | `{ highlight?, contrast? }` | Glossy plastic/foil specular highlight sheen. |

## 6. Generate (11)

| Effect | Options | Description |
|---|---|---|
| `fractalNoise` | `{ scale?, evolution?, colorA?, colorB?, opacity? }` | Animated multi-octave FBM cloud/mist texture. |
| `whiteNoise` | `{ seed?, opacity? }` | High-frequency TV static / white noise. |
| `lightning` | `{ time?, color?, thickness?, intensity? }` | Procedural electric lightning bolt overlay. |
| `rainFall` | `{ time?, density?, opacity?, slant?, layers? }` | Animated slanted rain streaks. |
| `snowFall` | `{ time?, density?, opacity?, layers? }` | Animated drifting snow particles. |
| `gridlines` | `{ spacing?, lineWidth?, color?, opacity? }` | Blueprint / HUD coordinate grid overlay. |
| `checkerboard` | `{ size?, colorA?, colorB?, opacity? }` | Procedural two-tone checkerboard pattern. |
| `contourLines` | `{ scale?, levels?, thickness?, evolution?, color?, opacity? }` | Topographic elevation contour lines. |
| `liquidContours` | `{ scale?, time?, colorA?, colorB?, opacity? }` | Flowing organic liquid-marble color bands. |
| `tvSignal` | `{ time?, strength? }` | Analog broadcast interference, tracking bars, and static. |
| `lightLeak` | `{ time?, progress?, seed?, hueShift?, intensity? }` | Warm cinematic optical light-leak wash. |

## 7. Transform (3)

| Effect | Options | Description |
|---|---|---|
| `transform` | `{ x?, y?, scale?, scaleX?, scaleY?, rotation?, anchorX?, anchorY? }` | Post-process UV translate, scale, and rotation inside the element box. |
| `mirror` | `{ horizontal?, vertical? }` | Kaleidoscopic horizontal and/or vertical mirroring. |
| `tile` | `{ columns?, rows?, offsetX?, offsetY? }` | Repeats the element into a `columns × rows` tiled grid. |

See [`examples/effects-showcase.tsx`](../../examples/effects-showcase.tsx)
for a runnable visual contact sheet covering all seven categories.
