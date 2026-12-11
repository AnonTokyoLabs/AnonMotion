---
version: 1.0
name: Tactile Cutout Collage — Frame (video / frame layer)
description: >
  Hand-cut paper-collage, Dada/constructivist zine, and rostrum stop-motion look
  for AnonMotion Canvas 2D (<Canvas mode="2d">). Warm kraft & risograph paper
  stocks, charcoal letterpress ink, jagged hand-cut silhouettes, dual-pass warm
  sepia lift shadows, washi tape & brass brads, 12/6 fps quantized stop-motion,
  and dusty 90 BPM boom-bap + physical paper foley.
unit: the frame — 1920×1080 rendered at 30 fps, quantized to 12 fps / 6 fps clocks
principle: atoms are sacred · composition is free · numbers come from the script

colors:
  ink: "#16130F"
  cavity: "#0E0B08"
  cream: "#F2ECDF"
  bone: "#E3CFAE"
  kraft: "#C4A077"
  riso-red: "#C8281E"
  riso-bright: "#D2261C"
  shadow-tint: "rgba(34, 20, 8, 0.34)"
  washi-white: "rgba(242, 235, 218, 0.82)"
  washi-kraft: "rgba(202, 165, 114, 0.84)"
  brass: "#FFE9A6 → #D6A945 → #7A5516"

typography:
  display-band:  { fontFamily: "Impact / Anton / Oswald", upper: true, role: "diagonal constructivist bands, mastheads, bursts" }
  ransom-heiti:  { fontFamily: "Noto Sans SC", weight: 700, role: "alternating ransom chips, rubber stamps, roundels" }
  ransom-serif:  { fontFamily: "Noto Serif SC", weight: 900, fauxBoldStroke: "0.036×size", role: "alternating ransom chips, woodblock end titles" }
  plate-mono:    { fontFamily: "JetBrains Mono", weight: 600, letterSpacing: 3, role: "archival plate labels (PL. VI), colophons" }

clocks:
  renderFps: 30
  actionFps: 12
  boilFps: 6
  tempoBpm: 90

components:
  paper-stock-fill: "Clipped jagged polygon filled with tiled kraft/red/newsprint texture or warm paper tone + 12 fps monochrome noise."
  cut-quad-and-torn-strip: "Seeded irregular 4-corner quads (jitter ±5px) and multi-segment deckled/torn paper strips."
  silhouette-shadow: "Two-pass offset warm sepia silhouette fill (ox=3+22*lift, oy=5+30*lift) — never soft blurred black drop shadow."
  washi-tape: "Translucent cream/kraft torn strip with subtle sheen lines pinned across corners 2 steps after landing."
  brass-brad: "r=15 radial-gradient brass fastener with specular arc placed directly on hinged cutout pivots."
  ransom-chip: "Single character on outer 10px cream backing + inner alternating paper/ink quad tilted ±3°..6.5°."
  archival-finish: "12 fps monochrome GPU noise (0.14) + 6 fps seeded dust specks & hairlines + warm kraft vignette."
---

# Tactile Cutout Collage — Frame (video / frame layer)

## Overview

Cutout Collage turns the 1080p frame into a **physical rostrum animation desk**:
real paper stocks (kraft, newsprint, risograph crimson, bone cream), scissor-cut
imperfect edges, translucent masking tape, brass pivot brads, and hand-slapped
stop-motion timing. Complete working reference: `../../../../examples/collage/index.tsx`.

## The Frame

### Frame Craft Bar

- **Squint** — one hero cutout or ransom-note lockup owns the desk; diagonal
  constructivist bands and warm sepia lift shadows separate depth layers clearly.
- **Tactility** — every piece has a paper rim, irregular edge, warm sepia shadow,
  and deterministic boil; zero clean CSS boxes or smooth 60 fps tweens.
- **Restraint** — strictly analog print palette (charcoal `#16130F`, kraft
  `#C4A077`, cream `#F2ECDF`, riso red `#C8281E`); never pure `#000`/`#FFF` or neon.
- **Reference** — Monty Python / Terry Gilliam paper cutout animation, handmade
  indie zine cover, risograph print sheet.

## Colors & Typography

- Never use sterile `#000000`, `#FFFFFF`, or cool gray shadows — all shadows use
  warm sepia `rgba(34, 20, 8, 0.28–0.42)`.
- **Mixed-face ransom-note chips** (2–6 hero glyphs): alternate font voice
  (HeiTi ↔ heavy Serif or Condensed ↔ Serif), alternate paper stock & ink
  (`risoRed`/`#16130F`, newsprint/`#16130F`, `#16130F`/`#F2ECDF`, `#F2ECDF`/`#D2261C`),
  alternate tilt (`-6.5°`, `+4.5°`, `+3°`, `-4.5°`), backed by a `10px` cream rim,
  pinned by translucent washi tape 2 steps after landing.

## Depth, Surface & Canvas 2D Craft

Author scenes in `<Canvas fill mode="2d" draw={(ctx) => ...} />`:
- **True-silhouette lift shadow**: paint two offset warm-sepia silhouette passes
  (`ox = 3 + 22*lift`, `oy = 5 + 30*lift`, then `0.62×`) instead of `shadowBlur`.
- **Hand-cut edges**: jitter quad vertices deterministically with seeded `hash(seed, i)`
  (`±5px`); build torn strips with 24-segment top/bottom + 10-segment rough ends.
- **Impact flecks**: fire 6–10 curved off-white paper shreds (`#F3EDDF`) + dark
  ink crumbs on `k = 0..1` of every major `slap()` or hinge snap.
- **Archival finish stack**: GPU `noise({ amount: 0.14, seed: Math.floor(f.seconds * 12), monochrome: true })`
  + 24 dust specks & 4 curved hairlines re-seeded at `6 fps` + warm kraft vignette.

## Frame Treatments

1. **Desk Establishment** — kraft ground + diagonal constructivist red/ink band +
   mastheads slapped from off-frame (`slap()` with `lift` descent + radial flecks).
2. **Hinged Prop Reveal** — focal cutout pinned by a brass brad; dotted scissor
   cut line with 5 staggered scissor snips; hinged lid snaps open on `POP`.
3. **Cutout Spill Spread** — 4–6 objects emerge using distinct stop-motion
   archetypes (`launch` stepped smoke/flame, `lob` high arc + rock, `swoop`
   wing-flap, `grow` stem anchor, `flutter` wing-pinch weave).
4. **Cylindrical Page-Tear Transition** — freeze outgoing page into
   `createVirtualCanvas(W, H)`, stroke jagged 90-step tear seam (`2` steps), then
   cylindrically curl both halves (`fmap(d, R) = d <= πR ? R*sin(d/R) : πR - d`)
   revealing reversed kraft verso over the incoming risograph end-card.

## Motion & Sound (Stop-Motion Clocks)

- **Quantized clocks**: `K = floor(t*12)` (`12 fps` action), `Q6 = floor(t*6)/6`
  (`6 fps` idle boil & rostrum camera), locked to `90 BPM` (`1 sixteenth = 2 steps`).
- **Deterministic boil**: seeded micro-jitter `amp: 2, fps: 12` while moving;
  `amp: 1.1, fps: 6` while settled. Never smooth sine float or `Math.random()`.
- **`slap()` entrance**: 3 aerial approach steps (`s = 1 + 0.38u² + 0.05u`,
  offset `(+30u, -40u)`), `k=0` squash (`0.972`), `k=1` rebound (`1.01`), `k>=2` flat.
- **Rostrum camera**: `6 fps` gentle creep (`1.00→1.06`), 4-step punch-in + shake
  on climax `POP`, pull-back to `1.00`.
- **Sound (`assets.track`)**: dusty `90 BPM` boom-bap (`Fmaj7→Dm7→Gm7→C9`
  triangle chords + sine bass + kick/snare/hat) + compound paper slaps (`pages.wav`
  + `115→46 Hz` desk thud panned to piece X) + **two hard `t.mute()` dead-air
  silences**: `~1/3 s` right before climax `POP` and `~0.75 s` during the page tear.

## Composition Rules

- **Do**: quantize motion to `12/6 fps`; give every cutout a paper rim, sepia
  silhouette shadow, and boil; keep typography mixed-face and tactile; mute the
  music bed right before climax impacts and physical page tears.
- **Don't**: no smooth 30/60 fps easing, no `#000`/`#FFF`/neon, no CSS glass/blur/glow,
  no uniform rounded cards, no `Math.random()`.

## Aspect-Ratio Behavior

- **16:9**: horizontal desk spread with diagonal band and hinged focal cutout.
- **9:16**: vertical zine poster; stack masthead strip top, focal cutout middle,
  ransom chips & colophon bottom inside vertical safe zones.
- **1:1**: tight square print plate with centered focal cutout and corner washi tape.

## Numerals & Claims

Issue numbers (`Nº06`, `PL. VI`) are archival chrome; any data, quote, or copy
must come directly from the user's source.

## Pre-Render Self-Audit

- **Tactility**: paper stocks, deckled edges, sepia shadows, and 12 fps grain read clearly.
- **Clock**: motion steps crisply at `12/6 fps` with zero smooth digital drift.
- **Readability**: ransom chips and bands maintain crisp ink/paper contrast.
- **Audio**: paper slaps pan to screen X; pre-POP and page-tear silences are cleanly carved.
