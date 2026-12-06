# Canvas, paths, and geometry

Tier-1 primitives render resolution-independent vector graphics, charts,
procedural diagrams, and trimmed SVG strokes directly on the GPU.

## Vector `<Canvas>`

`<Canvas draw={(ctx) => ...}>` provides a direct, zero-boilerplate vector
API backed by MyGo's GPU painter:

```tsx
import { useFrame } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";

function RadialGauge() {
  const f = useFrame();
  return (
    <Canvas
      fill
      draw={(ctx) => {
        ctx.clear("#0f172a");
        ctx.fillGradient(80, 80, 400, 220, {
          from: "#0ea5e9",
          to: "#ec4899",
          angle: 35,
          oklab: true,
        }, 20);
        ctx.strokeCircle(640, 270, 110, "#1e293b", 14);
        ctx.arc(640, 270, 110, -90, -90 + 360 * f.progress, "#38bdf8", 14);
        ctx.text(`${Math.round(f.progress * 100)}%`, 640, 270, {
          fontSize: 42,
          bold: true,
          color: "#f8fafc",
          align: "center",
        });
      }}
    />
  );
}
```

### `CanvasContext` methods

- **Fills & strokes**: `clear(color)`, `fillRect(x, y, w, h, color, radius?)`,
  `strokeRect(x, y, w, h, color, width?, radius?)`, `shadow(...)`,
  `fillCircle`, `strokeCircle`, `fillEllipse`,
  `arc(cx, cy, r, startDeg, endDeg, color, widthOrFill?, fillSector?)`,
  `line`, `polyline(points, color, width?, closed?)`, `fillPolygon`,
  `strokePolygon`
- **Gradients**: `fillGradient`, `fillRadialGradient`, `fillConicGradient`
  (all support `{ oklab: true }` and multi-stop `stops: [{ color, at }]`)
- **Paths**: `fillPath(dOrPoints, color, { trim?, close?, fillRule? })`,
  `strokePath(dOrPoints, color, width?, { trim?, close?, cap?, join?, dash?, dashOffset? })`
- **Text & images**: `text(str, x, y, opts?)`,
  `image(imgHandle, x, y, w, h, fit?)`
- **State & transforms**: `save()`, `restore()`, `translate(x, y)`,
  `rotate(deg, ox?, oy?)`, `scale(sx, sy?, ox?, oy?)`, `skew(kx, ky)`,
  `clipRect(x, y, w, h, radius?)`

## HTML5 `<Canvas mode="2d">`

Set `mode="2d"` to get an HTML5 `CanvasRenderingContext2D`-compatible API
running in pure Go on the GPU (`@anonmotion/canvas` is loaded automatically
when `mode="2d"` is used):

```tsx
import { Canvas } from "@anonmotion/ui";
import { Path2D, createVirtualCanvas } from "@anonmotion/canvas";

<Canvas
  mode="2d"
  fill
  draw={(ctx) => {
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, 960, 540);

    const grad = ctx.createLinearGradient(100, 100, 500, 300);
    grad.addColorStop(0, "#22d3ee");
    grad.addColorStop(1, "#a855f7");

    const shape = new Path2D();
    shape.roundRect(120, 120, 360, 200, 24);
    ctx.fillStyle = grad;
    ctx.fill(shape);

    ctx.font = "bold 36px sans-serif";
    const metrics = ctx.measureText("Canvas 2D on GPU");
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Canvas 2D on GPU", 300 - metrics.width / 2, 232);
  }}
/>
```

Supported HTML5 Canvas 2D features include:

- Path construction (`beginPath`, `moveTo`, `lineTo`, `quadraticCurveTo`,
  `bezierCurveTo`, `arc`, `ellipse`, `arcTo`, `rect`, `roundRect`,
  `closePath`) and reusable `Path2D` (including `new Path2D(svgD)` and
  `addPath`).
- `save()` / `restore()`, `translate`, `rotate`, `scale`, `transform`,
  `setTransform`, `clip`, `globalAlpha`, `lineCap`, `lineJoin`, `miterLimit`,
  `setLineDash`, `lineDashOffset`.
- `createLinearGradient`, `createRadialGradient`, `createConicGradient`.
- `measureText`, `fillText`, `strokeText`, `textAlign`, `textBaseline`,
  `shadowColor` / `shadowBlur` / `shadowOffsetX` / `shadowOffsetY`.
- 3-, 5-, and 9-argument `drawImage` with `ImageHandle` bitmaps or
  offscreen canvases created via `createVirtualCanvas(w, h)`.

All commands serialize into a flat `Float32Array` buffer and execute on GPU
triangle and stroke-ribbon shaders. Keep drawing inside the `draw` callback
so Pass-1 audio pruning skips it and Pass-2 prefetch workers parallelize it
across cores.

## Declarative `<Path>`

Render and trim an SVG path string directly as a UI element (cached in Go so
the path is parsed only once):

```tsx
import { Path } from "@anonmotion/ui";

<Path
  width={320}
  height={320}
  d="M 20 160 C 100 20, 220 300, 300 160"
  stroke="#38bdf8"
  strokeWidth={6}
  trim={[0, f.progress]}
  pathScale={1}
/>
```

`trim` accepts a single number `to` (drawing `[0, to]`) or a `[from, to]`
tuple in `[0, 1]`. Both `stroke` and `fillColor` may be specified together.

## Shapes and SVG path utilities

### `@anonmotion/shapes`

Procedural SVG path generators returning `{ path, width, height, transformOrigin }`:

- `makeRect({ width, height, cornerRadius? })`
- `makeCircle({ radius })`
- `makeEllipse({ rx, ry })`
- `makeTriangle({ length, direction?: "up" | "down" | "left" | "right" })`
- `makePolygon({ points, radius })`
- `makeStar({ points, innerRadius, outerRadius })`
- `makePie({ radius, progress, closePath?, counterClockwise?, rotationOffset? })`
- Geometry helpers: `projectIso(x, y, z, tileW?, tileH?)` (isometric
  projection) and `morphPolygon(polyA, polyB, t, samples?)` (polygon morphing).

### `@anonmotion/paths`

Inspect, transform, and morph SVG path `d` strings:

- `getLength(d)`
- `getPointAtLength(d, length)` → `{ x, y }`
- `getTangentAtLength(d, length)` → `{ x, y }`
- `evolvePath(progress, d)` → `{ strokeDasharray, strokeDashoffset, length }`
- `getBoundingBox(d)` → `{ x1, y1, x2, y2, width, height }`
- `reversePath(d)`, `translatePath(d, dx, dy)`, `scalePath(d, sx, sy?)`
- `interpolatePath(t, pathA, pathB, samples?)`

## Deterministic Simplex noise (`@anonmotion/noise`)

Generate smooth, repeatable procedural motion, cel-boil wobble, or terrain
from any string or numeric seed:

```tsx
import { noise2D, noise3D, noise4D } from "@anonmotion/noise";

const wobbleX = noise2D("boil-x", i * 0.3, stepFrame(f.index, 3) * 0.4) * 4;
const drift = noise3D("cloud", x * 0.01, y * 0.01, f.seconds * 0.5);
```

All three functions return values in `[-1, 1]` and are strictly deterministic
across worker VMs.

## Text measurement and layout (`@anonmotion/layout`)

Measure shaped text accurately using Go's font metrics before laying out
kinetic typography or word-wrapped boxes:

```tsx
import { measureText, fitText, fillTextBox, framesFromSeconds } from "@anonmotion/layout";

const size = measureText({ text: "ANON TOKYO", fontSize: 64, fontFamily: res.display });
const fitted = fitText({
  text: props.headline,
  withinWidth: 720,
  minFontSize: 24,
  maxFontSize: 96,
  fontWeight: 700,
});

const box = fillTextBox({ maxBoxWidth: 500, maxLines: 3, fontSize: 28 });
for (const word of words) {
  box.add(word);
}
// box.lines -> string[], box.exceedsBox -> boolean
```

`framesFromSeconds(seconds)` converts seconds to rounded frames using the
active composition's FPS.
