---
version: 1.0
name: Publication Editorial — Frame (article-to-video & 11 classic themes)
description: >
  Publication-grade article-to-video design system for AnonMotion. Decouples
  6 editorial video structures (briefing, explainer, visual-essay, tutorial,
  review, dialogue) from 11 classic print/editorial themes (tufte, press,
  shannon, vignelli, knuth, bodoni, bayer, fuller, freddie, andy, sottsass).
unit: the frame — 1920×1080 (960×540 DIPs at scale=2); 9:16 and 1:1 supported
principle: edit the argument first · decouple structure from theme · every visual earns its keep

structures:
  briefing:     { retention: "40–50%", arc: "Verdict → 2–3 proofs → Trade-offs → Next action" }
  explainer:    { retention: "70–80%", arc: "Problem hook → Core mechanism → Diagram → Example → Pitfall" }
  visual-essay: { retention: "40–60%", arc: "Opening tension → Thesis → 2–3 illustrative beats → Turn → Resonance" }
  tutorial:     { retention: "80–90%", arc: "Goal & result → Numbered steps (01..0N) → Live output → Recap" }
  review:       { retention: "60–75%", arc: "Context → Key findings → Impact/metrics → Recommendations" }
  dialogue:     { retention: "60–75%", arc: "Guest intro → 3–4 highlighted Q&A exchanges → Takeaway" }

covers:
  A: "Top Title + Bottom Visual (classic book-cover split — explainers, tutorials, reports)"
  B: "Oversized Type Over Visual (full-bleed artwork + dramatic serif — bodoni, press)"
  C: "Split Horizontal Band (tinted header band + 1px hairline + lower stage — tufte, shannon)"
  D: "Geometric Color-Block Collage (bold structural blocks + embedded type — bayer, sottsass)"
  E: "Minimal Framed Anchor (wide margins, hairline frame, centered title, one mark — tufte, knuth, vignelli)"
---

# Publication Editorial — Frame (article-to-video)

## Overview

Turns written sources (articles, papers, specs, essays, RFCs) into edited,
publication-grade visual explainers. Always choose **Video Structure** (arc &
compression) independently from **Editorial Theme** (voice, palette, typography,
diagram style, motion restraint).

## The Frame

### Frame Craft Bar

- **Squint** — one clear thesis headline + one argumentative diagram/visual per
  beat; viewers never pause to read walls of prose.
- **Pacing floor** — cap on-screen copy at **1 headline + ≤ 18–25 words (or ~35
  CJK characters) per beat**; let diagrams and narration/audio carry detail.
- **Line-over-card** — divide sections with `1px` hairlines and generous margins
  rather than boxed cards or drop shadows (except playful `sottsass`/`freddie`).
- **Source fidelity** — every statistic, quote, and code excerpt comes verbatim
  from the source; zero invented numbers, zero translationese.

## Eleven Classic Editorial Themes

Define all tokens once in `theme.ts` (`bg`, `surface`, `ink`, `inkMuted`, `rule`,
`accent`, `fonts`, `motion`) — never hardcode rogue hex values in scene files:

| Theme | Reference & Mood | Ground / Ink / Accent | Typography | Diagram & Motion Character |
|---|---|---|---|---|
| **`tufte`** | Data-Ink restraint | Warm off-white / deep charcoal / muted rust-slate | `Source Serif 4` + small sans labels (`Noto Serif SC`) | Hairlines, sparklines, slopegraphs, margin callouts; zero cards; quiet linear/cubic fades |
| **`press`** | Book / Stripe Press | Warm cream / dark ink / oxidized crimson | `Newsreader` (`Noto Serif SC`), scale over bold | Editorial columns, captioned diagrams, wide margins; calm deliberate reveals |
| **`shannon`** | Dark engineering | Warm graphite `#161614` / warm white / single amber | `IBM Plex Sans` (`Noto Sans SC`) + mono readouts | Hairline telemetry plots, timelines, log excerpts; zero neon glow; crisp snaps |
| **`vignelli`** | Swiss clarity | Cool off-white / black / disciplined Swiss red or blue | `Inter` (`Noto Sans SC`) on strict column grid | Aligned tables, ruled lists, grid diagrams; taut linear slides & hard cuts |
| **`knuth`** | Academic preprint | Crisp white / pure black / restrained navy-slate | Formal book serif + monospace math/code | Numbered theorems, clean plots, step-by-step derivations; minimal motion |
| **`bodoni`** | Broadsheet / fashion | Stark white & black high contrast | `Playfair Display` (`Noto Serif SC`) + tracked caps | Full-bleed monochrome plates, oversized chapter numerals; slow stately cuts |
| **`bayer`** | Bauhaus primary | Crisp paper / ink / structural Red-Blue-Yellow (yellow fill-only) | `Jost` (`Noto Sans SC`), lowercase kickers | Primary geometry, blue circle chapter badges, tri-color masthead; zero-bounce snaps |
| **`fuller`** | Blueprint drafting | Deep blueprint navy / pale cyan-white / drafting cyan + orange risk | `IBM Plex Sans` + `IBM Plex Mono` | Faint graph grid, orthographic schematics, dimension arrows; `<Path trim>` stroke draw |
| **`freddie`** | Warm human guide | Warm white / charcoal / yellow highlighter | Expressive serif + friendly sans | Hand-picked callouts, clean step frames, nimble conversational rhythm |
| **`andy`** | Calm & reassuring | Warm cream / soft charcoal / muted warm orange | Soft rounded sans, generous line height | Gentle rounded forms, slow pacing, calm crossfades; zero sharp flashes |
| **`sottsass`** | 1980s Memphis pop | Warm cream / black / coral, teal, sun-yellow, cobalt | `Space Grotesk` (`Noto Sans SC`) | Hard offset zero-blur shadows, color-blocked pills, wavy underlines; bouncy springs allowed |

## Frame Treatments

1. **Opening Cover (`<Still />` + Intro Beat)** — never text-only; pick **one**
   cover template (A–E) pairing a topic-faithful visual subject with concise
   title + kicker.
2. **Thesis / Verdict Beat** — single crisp headline + supporting evidence metric
   or comparison table grounded in the source.
3. **Mechanism / Diagram Beat** — animated `<Canvas>` or `<Path trim>` schematic
   that directly proves the beat's claim (flow, threshold, or before/after).
4. **Evidence / Quote / Code Beat** — pulled quote, benchmark slopegraph, or
   syntax-highlighted excerpt with focused line callout.
5. **Synthesis / Closing Beat** — numbered takeaway list or closing resonance
   matching the cover's visual motif.

## Motion & Sound Restraint

- **Zero-bounce default**: use `Easing.out(Easing.cubic)` or
  `Easing.bezier(0.2, 0.8, 0.2, 1)` for `tufte`, `press`, `shannon`, `vignelli`,
  `knuth`, `bodoni`, `bayer`, `fuller`; reserve `spring({ preset: "bouncy" })`
  strictly for `sottsass` / `freddie`.
- **Audio**: sparse warm piano/triangle chords or soft page turns for print
  themes (`tufte`, `press`, `knuth`, `bodoni`); crisp minimal ticks and low
  pulses for engineering themes (`shannon`, `fuller`, `vignelli`).

## Composition Rules

- **Do**: confirm Structure + Theme + Cover Template (A–E) + Language before
  building; validate Cover + Scene 01 via `anonmotion still` first; keep chapter
  numbers strictly monotonic (`01, 02, 03...`).
- **Don't**: no decorative filler diagrams, no AI-slop purple gradients or emoji
  bullet lists, no multi-paragraph walls of text, no mixing atoms from two themes.

## Aspect-Ratio Behavior

- **16:9**: classic book spread (headline/copy left, diagram right; or top band + lower stage).
- **9:16**: vertical monograph (title upper third, focal diagram center, single caption below inside safe zone).
- **1:1**: framed square plate with generous margins and stacked title + diagram.

## Pre-Render Self-Audit

- **Editorial**: source facts accurate, ≤ 25 words per beat, zero translationese.
- **Visual**: chosen theme unmistakable across cover, type, and diagrams; zero clipping.
- **Technical**: monotonic chapter indices, deterministic frames, audio synced to `cues.json`.
