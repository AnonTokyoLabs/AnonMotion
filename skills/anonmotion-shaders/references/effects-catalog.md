# Built-in GPU effects catalog (77)

Import from `@anonmotion/effects` (or `@anonmotion/effects/<category>`).
Every effect also accepts `enabled?: boolean`. Color inputs accept `#rgb`,
`#rrggbb`, `rgb(...)`, or `[r, g, b]` (plus alpha variants for shadow/outline).

## 1. Color & Gradient (`color`, 21)

- `brightness({ amount? })`
- `contrast({ amount? })`
- `saturation({ amount? })`
- `grayscale({ amount? })`
- `invert({ amount? })`
- `vibrance({ amount? })`
- `exposure({ exposure?, stops? })`
- `hue({ angle?, degrees?, hue? })`
- `tint({ color?, amount? })`
- `duotone({ dark?, light?, shadows?, highlights?, amount? })`
- `colorCorrection({ brightness?, contrast?, saturation?, exposure?, gamma?, hue? })`
- `colorKey({ color?, threshold?, smoothness?, spill? })`
- `curves({ shadows?, midtones?, highlights? })`
- `levels({ inputBlack?, inputWhite?, gamma?, outputBlack?, outputWhite? })`
- `shadowsHighlights({ shadows?, highlights? })`
- `whiteBalance({ temperature?, tint? })`
- `lut({ preset?: "tealOrange" | "warmFilm" | "coolNoir" | "fadedVintage" | "cyberpunk", intensity?, shadowTint?, highlightTint? })`
- `thermalVision({ amount?, contrast? })`
- `linearGradient({ from?, to?, angle?, opacity? })`
- `linearGradientTint({ from?, to?, angle?, amount? })`
- `repeatingLinearGradient({ from?, to?, angle?, repeat?, opacity? })`

## 2. Blur & Shadow (`blur`, 11)

- `blur({ radius? })`
- `lensBlur({ radius?, highlightBoost? })`
- `linearProgressiveBlur({ radius?, angle?, start?, end? })`
- `radialProgressiveBlur({ radius?, centerX?, centerY?, innerRadius?, outerRadius? })`
- `regionBlur({ x?, y?, width?, height?, radius?, feather? })`
- `zoomBlur({ centerX?, centerY?, strength? })`
- `dropShadow({ offsetX?, offsetY?, blur?, color? })`
- `longShadows({ angle?, length?, color? })`
- `glow({ radius?, intensity?, threshold?, color? })`
- `outline({ width?, color? })`
- `lightTrail({ angle?, length?, threshold?, intensity? })`

## 3. Reveal (`reveal`, 6)

- `evolve({ progress?, scale?, softness? })`
- `tear({ progress?, angle?, roughness?, edgeColor? })`
- `filmBurn({ progress?, scale?, glow? })`
- `radialWipe({ progress?, centerX?, centerY?, feather?, startAngle? })`
- `irisWipe({ progress?, centerX?, centerY?, feather? })`
- `venetianBlinds({ progress?, count?, angle?, feather? })`

## 4. Distort (`distort`, 13)

- `barrelDistortion({ strength?, zoom? })`
- `chromaticAberration({ intensity?, angle?, radial? })`
- `fisheye({ strength? })`
- `magnify({ centerX?, centerY?, radius?, zoom?, feather?, shape?: "circle" | "square" })`
- `cornerPin({ topLeft?, topRight?, bottomLeft?, bottomRight? })`
- `pageTurn({ progress?, radius?, backOpacity? })`
- `sphere({ radius?, rotation?, shading? })`
- `cylinder({ radius?, rotation?, shading? })`
- `wave({ amplitude?, wavelength?, phase?, direction?: "horizontal" | "vertical" })`
- `skew({ skewX?, skewY? })`
- `turbulentDisplace({ amount?, size?, evolution? })`
- `noiseDisplacement({ amount?, scale?, seed? })`
- `glitch({ intensity?, seed?, slices? })`

## 5. Stylize (`stylize`, 12)

- `pixelate({ blockSize?, size? })`
- `halftone({ dotSize?, shape?: "circle" | "square" | "line", inkColor?, paperColor?, preserveColor? })`
- `vignette({ amount?, radius?, softness?, color? })`
- `scanlines({ spacing?, opacity?, offset? })`
- `speckle({ density?, amount?, seed? })`
- `noise({ amount?, seed?, monochrome? })`
- `emboss({ angle?, depth?, strength?, blend? })`
- `bevelAlpha({ thickness?, angle?, strength? })`
- `roughenEdges({ border?, scale?, evolution? })`
- `shatter({ progress?, scale?, spread? })`
- `shine({ progress?, width?, intensity?, angle?, color? })`
- `shrinkwrap({ highlight?, contrast? })`

## 6. Generate (`generate`, 11)

- `fractalNoise({ scale?, evolution?, colorA?, colorB?, opacity? })`
- `whiteNoise({ seed?, opacity? })`
- `lightning({ time?, color?, thickness?, intensity? })`
- `rainFall({ time?, density?, opacity?, slant? })`
- `snowFall({ time?, density?, opacity? })`
- `gridlines({ spacing?, lineWidth?, color?, opacity? })`
- `checkerboard({ size?, colorA?, colorB?, opacity? })`
- `contourLines({ scale?, levels?, thickness?, evolution?, color?, opacity? })`
- `liquidContours({ scale?, time?, colorA?, colorB?, opacity? })`
- `tvSignal({ time?, strength? })`
- `lightLeak({ time?, progress?, seed?, hueShift?, intensity? })`

## 7. Transform (`transform`, 3)

- `transform({ x?, y?, scale?, scaleX?, scaleY?, rotation?, anchorX?, anchorY? })`
- `mirror({ horizontal?, vertical? })`
- `tile({ columns?, rows?, offsetX?, offsetY? })`
