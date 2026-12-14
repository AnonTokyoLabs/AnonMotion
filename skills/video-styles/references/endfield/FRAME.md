---
version: 1.0
name: Endfield Industrial — Frame (video / frame layer)
description: >
  Endfield-flavoured industrial design manual for AnonMotion videos. Calm light
  paper ground (#F4F4F2), crisp charcoal ink (#161616), single high-contrast
  signal yellow (#FFFA00) fill accent, zero border-radius with 45° chamfered
  cuts, 1px hairline rules, 45° diagonal hatching, open corner contours, and
  zero-bounce mechanical motion.
unit: the frame — 1920×1080 (960×540 DIPs at scale=2); 9:16 and 1:1 supported
principle: atoms are sacred · composition is free · numbers come from the script

colors:
  # Light theme (primary default)
  paper: "#F4F4F2"
  panel: "#FFFFFF"
  ink: "#161616"
  ink2: "#5C5C5C"
  rule: "#D9D9D6"
  chip: "#E4E4E0"
  signal: "#FFFA00"
  on-signal: "#161616"
  trace: "#161616"
  tag-bg: "#161616"
  tag-fg: "#FFFFFF"
  danger: "#B3261E"
  # Dark theme (complete secondary theme)
  dark-paper: "#191919"
  dark-panel: "#222222"
  dark-ink: "#EDEDED"
  dark-ink2: "#A3A3A3"
  dark-rule: "#353535"
  dark-chip: "#2E2E2E"
  dark-trace: "#FFFA00"
  dark-tag-bg: "#3A3A3A"
  dark-danger: "#FF8A7A"
  # Constants
  command-bar: "#161616"
  command-bar-text: "#EDEDED"
  tri: ["#FF00F0", "#FFFA00", "#00FFA2"]

variants:
  standard:   { accent: "#FFFA00", paperTone: "neutral", cutK: 1.0, ground: "contours", defaultMode: "light" }
  coldstore:  { accent: "#7DE6FF", paperTone: "cool",    cutK: 0.6, ground: "grid",     defaultMode: "light" }
  site:       { accent: "#FFB31F", paperTone: "warm",    cutK: 1.6, ground: "hatch",    defaultMode: "light" }
  nightshift: { accent: "#B8FF3D", paperTone: "neutral", cutK: 1.0, ground: "plain",    defaultMode: "dark"  }

typography:
  wordmark-solid:  { fontFamily: "Saira", dip: 92, weight: 800, upper: true, scaleX: 1.18 }
  wordmark-hollow: { fontFamily: "Saira", dip: 44, weight: 800, upper: true, stroke: "2.4px ink", fill: "paper" }
  index-hollow:    { fontFamily: "Saira", dip: 72, weight: 800, stroke: "1.5px ink" }
  heading:         { fontFamily: "Noto Sans SC", dip: 32, weight: 700 }
  big-figure:      { fontFamily: "Saira", dip: 36, weight: 800, tabular: true }
  body:            { fontFamily: "Noto Sans SC", dip: 14, weight: 400 }
  meta:            { fontFamily: "Saira", dip: 11, weight: 600, separator: "│ or /" }
  eyebrow:         { fontFamily: "Saira", dip: 10, weight: 600, upper: true, letterSpacing: 1.5, color: "ink2" }
  mono:            { fontFamily: "JetBrains Mono", dip: 12, weight: 500, role: "code/CLI only" }

geometry:
  radius: 0
  cut: { small: 7, button: 8, panel: 26, frame: 52 }
  line: { hairline: 1, strip: 3, traceBar: 4, tab: 5 }
  hatch: { angle: "45deg /", stroke: 1.5, stepX: 9.2, alphaLight: 0.22, alphaDark: 0.18 }
  contourAlpha: 0.09

components:
  tri-strip: "3px height, 3 equal columns (#FF00F0 / accent / #00FFA2); ONLY at stage top or directly under hero title."
  command-bar: "Always dark (#161616 / #EDEDED) in both light & dark modes; hard-cuts in, never floats."
  stacked-wordmark: "Solid uppercase Saira 800 (1.18× horizontal stretch) over ~0.48× hollow outline line (+140ms delay)."
  highlighter-marker: "Single bold line with #FFFA00 rectangle wiping left-to-right; max 1 per scene."
  data-panel: "White chamfered plate (26px inward corner), 1px rule, 5px ink top tab extending 14%→100%, vertical clip power-on."
  radial-dial: "6 arc sectors (18°–50°, 6° gaps) around central readout; active sector solid ink/signal + outer bracket."
  segmented-progress: "24 discrete 0-radius vertical cells (gap 3px) + zero-padded readout (063%). Never spinning rings."
  record-row: "4 columns (chamfered No.001 tag · dotted date · CJK title · metric), 1px rule; active row shows 4px trace bar + 6px shift."
---

# Endfield Industrial — Frame (video / frame layer)

## Overview

Endfield at frame scale is a **bright, crisp industrial equipment manual**:
off-white paper (`#F4F4F2`), deep charcoal ink (`#161616`), hairline divisions,
45° chamfered corners, and a single surgical flash of signal yellow (`#FFFA00`).
It is **never** dark cyberpunk, neon HUD, or sci-fi terminal clutter — dark mode
(`#191919`) is an intentional secondary state, never the default.

## The Frame

### Frame Craft Bar

- **Squint** — one hero centerpiece dominates (stacked wordmark, radial dial, or
  chamfered schematic); `#FFFA00` occupies **≤ 8%** of frame area.
- **Silence** — calm negative space on `#F4F4F2` paper; open flowing corner
  contours sit at 9% ink only in top-right and bottom-left corners.
- **Restraint** — zero border-radius, zero soft shadows, zero glow/blur/rainbow
  gradients, zero bounce springs, zero fake telemetry (`0100101`, `SYS.INIT`).
- **Reference** — industrial hardware spec sheet / precision instrument manual;
  failure looks like a neon sci-fi HUD or shadowed dashboard card grid.

- **Primary:** `1920×1080` (`960×540` DIPs at `scale={2}`).
- **Note on `<Canvas>` text:** `ctx.text(str, x, y)` takes **top-left `y`**,
  not baseline. For hollow outline text, fill with `theme.paper` and stroke with
  `theme.ink` (`2.4` DIP).

## Colors & Variants

- `paper` (`#F4F4F2`) is the default stage ground; `panel` (`#FFFFFF`) lifts
  data plates with a `1px` `rule` (`#D9D9D6`) — never drop shadows.
- `signal` (`#FFFA00`) is **fill-only** with `on-signal` (`#161616`) text on top;
  never draw yellow lines or yellow text on light paper (`1.1:1` contrast).
- `trace` tracks active state: `#161616` on light, `#FFFA00` on dark (`15.8:1`).
- `danger` (`#B3261E`) is strictly for destructive delete — never alerts or charts.
- Optional paper tones: `warm` (`#F3F1EA` / `#1B1A17`) for `site`, `cool`
  (`#F0F3F5` / `#171A1C`) for `coldstore`.

## Typography

Load `Saira` (`600, 700, 800`) + `Noto Sans SC` (`400, 700`) + `JetBrains Mono`
(`500`, code/CLI only) in `setup(assets)`.
- Stretch uppercase Latin wordmarks `1.18×` horizontally on `<Canvas>` to match
  Saira Extended; **never** stretch CJK characters.
- Separate metadata fields with `│` or `/` (`2026.12.11 │ 77 Effects`), never
  middle dots (`·`). Zero-pad indices (`No.001`, `063%`).

## Depth, Surface & Shapes

- **0px radius globally**; cut corners at 45° (`small: 7`, `button: 8`,
  `panel: 26`, `frame: 52`, scaled by `cutK`).
- **Flat layers only**: separate with `1px` `rule` hairlines, `5px` solid ink
  tabs, and hard-edged 45° rising (`/`) ink hatching (`stroke 1.5`, `stepX 9.2`).
- **Corner contours**: render open, unclosed flowing slope-contour lines via
  `<ShaderFill>` (screen-space gradient anti-aliasing, masked to top-right and
  bottom-left corners at `9%` ink opacity).

## Frame Treatments

1. **Cover / Title Card** — `#F4F4F2` paper + corner contours + top `3px` tri-strip
   + dark command bar; left-anchored stacked wordmark (solid over hollow) + single
   yellow highlighter callout + bottom metadata strip.
2. **Radial Telemetry / Architecture** — asymmetric inward-cut white data panels
   orbiting a central 6-sector segmented radial dial with 270° inner gauges.
3. **Record Ledger** — full-width 4-column hairline rows (`No.001` chamfer tag,
   dotted date, CJK title, metric); active row shifts `+6px` with `4px` `trace` bar.
4. **Dark-Mode Reveal** — unfeathered circular mask (`420ms` `mech`) expanding
   from focal latch to flip `#F4F4F2` light paper into `#191919` dark mode with
   `#FFFA00` `trace` accents.

## Motion & Sound (Mechanical, Zero Bounce)

- **Three curves (`Easing` from `"anonmotion"`)**:
  - `snap`: `Easing.bezier(0.16, 1, 0.3, 1)` — entrances, rows, dial segments.
  - `mech`: `Easing.bezier(0.7, 0, 0.2, 1)` — shutters, wipes, fills, tabs, power-on, **all exits** (`60–70%` of enter duration).
  - `ease`: `Easing.bezier(0.2, 0.7, 0.1, 1)` — tri-strip sweep (`600ms`).
  - `linear`: **only** deterministic left-to-right readout scramble (`15 Hz` via `stepFrame(f.index, 2)` + `random()`).
- **Budgets (30 fps)**: micro-latch `3f`, row shift `6f`, wipe `8f`, shutter
  `11f`, tab/marker `12f`, panel power-on `16f`, wordmark drive `19f` (hollow
  `+4f`); stagger tiers `38ms` (row), `45ms` (segment), `100ms` (block); total
  opening choreography `≤ 30f`.
- **Sound (`assets.track`)**: dry switches, relays, and muted low thuds (`92→46 Hz`
  sine + `1600–2200 Hz` clicks, dry `120 BPM` sparse kick/closed-hat bed) — never
  arcade bleeps, `boing`, `sparkle`, or EDM booms.

## Composition Rules

- **Do**: default to light paper; keep `#FFFA00` compact (`≤ 8%`); use `1px`
  hairlines and chamfered plates; lock numbers to real source facts; use dry
  mechanical cuts and shutter wipes.
- **Don't**: no rounded corners, no soft shadows, no `glow()`/`scanlines()`/gradients,
  no yellow text/lines on light, no uniform 2×2 shadowed card grids, no bouncy
  springs, no internal jargon (`眉标`, `PAPER AND INK`) on screen.

## Aspect-Ratio Behavior

- **16:9**: asymmetric two-zone console (focal dial/wordmark + orbiting plates).
- **9:16**: stack hero upper half + vertical ledger/panels lower half inside safe zone.
- **1:1**: centered dial or top wordmark + compact 2-row ledger.

## Numerals & Claims

Never invent metrics, dates, or logs. Every count, version, and benchmark traces
to the user's source; chapter indices (`No.001`, `01`) are decorative only.

## Pre-Render Self-Audit

- **Squint**: one dominant focal piece; yellow `≤ 8%` area.
- **Geometry**: `0px` radius everywhere; clean 45° chamfers; zero glow/shadows.
- **Contrast**: zero yellow text/lines on light paper; `<Canvas>` text cleanly aligned.
- **Motion**: zero bounce; exits shorter on `mech`; opening settles within `≤ 1 s`.
- **Copy**: real domain facts only; `│` or `/` metadata separators; zero fake binary.
