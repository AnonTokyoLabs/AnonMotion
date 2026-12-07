# Layout, styling, and widgets

All Tier-0 primitives live in `@anonmotion/ui` (and the umbrella `anonmotion`
module) and map directly to MyGo's GPU-accelerated native UI elements.

## Layout containers

```tsx
import { Column, Row, Box, Spacer, Text } from "@anonmotion/ui";

<Column fill padding={48} gap={24} justify="center" align="center" background="#0b1120">
  <Row fillWidth align="center" gap={16}>
    <Text fontSize={40} bold color="#f8fafc">Release 2.0</Text>
    <Spacer />
    <Badge>NEW</Badge>
  </Row>
  <Box width={640} padding={[24, 32]} radius={20} glass={{ style: "regular", clarity: 0.7 }}>
    <Text fontSize={20} color="#e2e8f0">Zero-browser native GPU rendering.</Text>
  </Box>
</Column>
```

| Element | Purpose |
|---|---|
| `<Column>` | Vertical flex container. |
| `<Row>` | Horizontal flex container. |
| `<Box>` | General container for styling, borders, backgrounds, glass, clipping, or custom overlays. |
| `<Spacer>` | Flexible empty space that pushes siblings apart in a `Row` or `Column`. |
| `<Text>` | Shaped typography with font weights, stroke, shadow, and `contentTransition` morph/numeric animations. |

## HTML tags and `style={{ ... }}` objects

In addition to `@anonmotion/ui` primitives and direct props, AnonMotion supports
basic HTML elements and CSS-style `style={{ ... }}` objects natively on the GPU:

```tsx
<AbsoluteFill style={{ backgroundColor: "white", padding: 24 }}>
  <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
    <div style={{ width: 80, height: 80, backgroundColor: "crimson", borderRadius: 12 }} />
    <img src={staticFile("logo.png")} style={{ width: 80, height: 80, objectFit: "contain" }} />
  </div>
  <div style={{ marginTop: 20, color: "darkgreen" }}>
    <h1>Heading</h1>
    <p>
      Inline <strong>bold</strong> and <span>styled</span> text
    </p>
  </div>
</AbsoluteFill>
```

- **HTML tags**: container tags (`div`, `section`, `main`, `article`, `header`,
  `footer`, `nav`, `aside`), text tags (`span`, `p`, `h1`–`h6`, `strong`, `b`,
  `em`, `i`, `label`, `code`, `pre`, `br`), and `img` (equivalent to
  `<Image>` / `<Img>`).
- **`style={{ ... }}` objects**: accepted on every native and HTML element
  alongside or instead of direct props, including CSS aliases such as
  `backgroundColor`, `borderRadius`, `flexDirection`, `justifyContent`,
  `alignItems`, `marginTop` / `paddingLeft`, `position: "absolute"`,
  `overflow: "hidden"`, `objectFit`, and `transform: "scale(1) rotate(12deg)"`.
- **Inherited text styles**: `fontSize`, `color`, `fontWeight`, `fontFamily`,
  and `fontStyle` set on a parent container (`<AbsoluteFill>`, `<div>`, etc.)
  flow down to nested text nodes and `<Text>` / `<span>` / `<p>` / `<h1>`–`<h6>`.

### Sizing and flex props

Dimensions are expressed in **DIPs** (composition `width / scale` by
`height / scale`):

| Prop | Type | Description |
|---|---|---|
| `fill` | `boolean` | Expand to fill both axes of the parent. |
| `fillWidth`, `fillHeight` | `boolean` | Expand along one axis. |
| `width`, `height` | `number` | Fixed size in DIPs. |
| `size` | `number \| [number, number]` | Shorthand for equal `width`/`height` or `[w, h]`. |
| `widthPercent`, `heightPercent` | `number` | Percentage of parent axis (`0..100`). |
| `minWidth`, `maxWidth`, `minHeight`, `maxHeight` | `number` | Layout clamping bounds. |
| `grow` | `number` | Flex grow factor along the parent's main axis. |
| `gap` | `number` | Spacing between children in a `Row` or `Column`. |
| `padding`, `margin` | `number \| number[]` | Uniform `[all]`, `[v, h]`, or `[top, right, bottom, left]`. |
| `align` / `alignItems` | `"start" \| "center" \| "end" \| "stretch"` | Cross-axis alignment of children. |
| `alignSelf` | `"start" \| "center" \| "end" \| "stretch"` | Per-child cross-axis override. |
| `justify` | `"start" \| "center" \| "end" \| "between" \| "around" \| "evenly"` | Main-axis distribution of children. |

### Absolute positioning, clipping, and stacking

| Prop | Type | Description |
|---|---|---|
| `absolute` | `boolean` | Remove element from flex flow and position relative to parent bounds. |
| `top`, `right`, `bottom`, `left` | `number` | Edge insets in DIPs. |
| `zIndex` | `number` | Explicit paint order within the same parent. |
| `clip` | `boolean` | Clip children to the element's bounds (respecting `radius`). |

## Appearance, shadows, and Liquid Glass

| Prop | Type | Description |
|---|---|---|
| `background` / `bg` / `backgroundColor` | `string` | Fill color (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(...)`, `rgba(...)`, `oklch(...)`, `transparent`, or any standard CSS named color such as `"white"`, `"crimson"`, `"rebeccapurple"`). |
| `gradient` | `{ from: string; to: string; angle?: number; oklab?: boolean }` | Linear gradient background (supports perceptually uniform Oklab blending). |
| `opacity` | `number` | Element opacity (`0..1`). |
| `radius` | `number \| number[]` | Corner radius (uniform or per-corner `[tl, tr, br, bl]`). |
| `border` | `{ width: number; color: string }` | Solid border stroke. |
| `shadow` | `{ x?: number; y?: number; blur?: number; spread?: number; color: string }` | Box drop shadow. |
| `blur` | `number` | Element blur radius in DIPs. |
| `backdropBlur` | `number` | Blurs everything painted behind the element. |
| `glass` | `boolean \| { style?: "regular" \| "clear"; tint?: string; clarity?: number }` | Native MyGo Liquid Glass refraction and frosted surface over the backdrop. |
| `effect` / `effects` | `EffectSpec` / `EffectSpec[]` | One or more chained GPU post-processing effects (see [Built-in GPU effects](../shaders/effects.md)). |

## Typography (`<Text>`)

| Prop | Type | Description |
|---|---|---|
| `fontSize` | `number` | Font size in DIPs. |
| `bold` / `fontWeight` | `boolean \| number` | Weight (`100..900`; `bold` sets `700`). |
| `italic` | `boolean` | Italic face. |
| `font` / `fontFamily` | `string` | System font family or family name returned by `assets.font` / `assets.googleFont`. |
| `color` / `textColor` | `string` | Text fill color. |
| `letterSpacing` | `number` | Extra tracking in DIPs. |
| `lineHeight` | `number` | Line height multiplier or spacing. |
| `textAlign` | `"start" \| "center" \| "end"` | Horizontal alignment of multi-line text. |
| `textStroke` | `{ width: number; color: string }` | GPU text outline stroke. |
| `textShadow` | `{ x?: number; y?: number; blur?: number; color: string }` | Text drop shadow. |

See [Motion and transitions](../motion.md#content-transitions-contenttransition)
for `<Text contentTransition={{ morph: true }}>` and rolling numeric
counters.

## 2D and 3D transforms

Every element supports GPU transforms without triggering layout recalculation:

| Prop | Type | Description |
|---|---|---|
| `translate` | `[number, number]` | `[tx, ty]` in DIPs. |
| `translateX`, `translateY`, `translateZ` | `number` | Per-axis translation. |
| `translatePercent` | `[number, number]` | Translation as fractions of the element's own size. |
| `scale` | `number \| [number, number]` | Uniform scale or `[sx, sy]`. |
| `rotate` | `number` | 2D rotation in degrees. |
| `rotateX`, `rotateY` | `number` | 3D rotation in degrees. |
| `skew` | `[number, number]` | `[kx, ky]` skew in degrees. |
| `perspective` | `number` | 3D perspective distance in DIPs. |
| `transformOrigin` | `[number, number]` | Normalized pivot `[ox, oy]` (`[0.5, 0.5]` = center). |
| `backfaceHidden` | `boolean` | Hide the element when rotated past 90° in 3D. |

## Native widgets

Product demos and UI walkthroughs can animate real MyGo native controls
directly on the timeline:

```tsx
import { Row, Switch, Slider, Progress, Badge, Button, PrimaryButton } from "@anonmotion/ui";

<Row align="center" gap={16}>
  <Switch checked={f.index >= 30} />
  <Slider value={interpolate(f.exact, [0, 60], [0.2, 0.9])} min={0} max={1} width={180} />
  <Progress value={f.progress} width={160} />
  <Badge>GPU</Badge>
  <Button>Cancel</Button>
  <PrimaryButton>Export</PrimaryButton>
</Row>
```

Because widgets follow MyGo's deterministic video clock, toggling `checked`
on `<Switch>` at frame 30 animates the switch thumb smoothly across the
subsequent frames automatically.
