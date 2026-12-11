---
name: video-styles
description: Choose and apply 16 curated visual styles and frame presets in AnonMotion — Endfield industrial, tactile cutout collage, publication editorial, and 13 individual frame presets. Use when a video needs a distinct visual world, design system, or named aesthetic preset.
license: MIT
metadata:
  anonmotion: "0.3"
---

# Video Styles & Frame Presets (`video-styles`)

Sixteen self-contained visual design systems layered on top of AnonMotion's
director and engine skills (`../anonmotion-director/SKILL.md`,
`../anonmotion-cli/SKILL.md`). Each style lives in its own folder under
`references/<style>/FRAME.md`.

> **Core rule:** *Atoms are sacred · composition is free · numbers come from the
> script.* Pick **one** style per video and never mix atoms across styles. When
> a project already has a real brand kit, follow the real brand instead
> (`../anonmotion-director/references/look.md`).

## Style Router (16 Styles, 1 Folder Each)

### AnonMotion Signature Styles (3)

| Style | Folder | Signature Look | Best For |
|---|---|---|---|
| `endfield` | `references/endfield/FRAME.md` | Off-white paper `#F4F4F2`, ink `#161616`, signal yellow `#FFFA00` fill-only (`≤8%`), `0px` radius + 45° chamfers, `Saira` + `Noto Sans SC`, zero-bounce mechanical motion | Tech launches, architecture explainers, telemetry consoles, dev-tool promos |
| `collage` | `references/collage/FRAME.md` | Kraft & risograph paper stocks, charcoal ink, jagged hand-cut silhouettes, warm sepia lift shadows, washi tape & brass brads, `12/6 fps` stop-motion + `90 BPM` boom-bap | Editorial zine promos, surreal cutout stories, expressive typographic reels |
| `editorial` | `references/editorial/FRAME.md` | 6 editorial structures decoupled from 11 classic print themes (`tufte`, `press`, `shannon`, `vignelli`, `knuth`, `bodoni`, `bayer`, `fuller`, `freddie`, `andy`, `sottsass`) | Article-to-video adaptations, briefings, essays, tutorials, RFC/PR reviews |

### 13 Frame Presets (Adapted from `heygen-com/hyperframes`)

| Style | Folder | Signature Look | Best For |
|---|---|---|---|
| `biennale-yellow` | `references/biennale-yellow/FRAME.md` | Warm parchment, single deep indigo ink, radial solar-yellow bloom, `Instrument Serif` + `Archivo` + `JetBrains Mono`, 1px hairlines | Exhibition catalogues, cultural explainers, slow literary reels |
| `cartesian` | `references/cartesian/FRAME.md` | Five warm stones + ink, `Playfair Display 400` + `Inter`, 1px taupe hairlines, compass-drafted rings, zero accent color | Quiet museum reports, architecture/design studies, luxury minimalism |
| `cobalt-grid` | `references/cobalt-grid/FRAME.md` | Strictly two-color risograph (cream + electric cobalt), permanent graph-paper grid, `Newsreader 400`, pixel-glitch column & QR mosaic | Trend reports, research briefings, data-led monographs |
| `code-editorial` | `references/code-editorial/FRAME.md` | Warm cream + half-step tile, scarce terracotta coral (1× per frame) + `✱` spike, `EB Garamond` + `Inter` + warm-navy `JetBrains Mono` code window | PR recaps, dev-tool launches, engineering essays, changelogs |
| `editorial-forest` | `references/editorial-forest/FRAME.md` | Forest green / dusty rose / oat cream triad, `Source Serif 4` weight 500 + `JetBrains Mono` topbar, flat 2px rules, monogram circle | Annual reports, essays, literary brand stories |
| `broadside` | `references/broadside/FRAME.md` | Two flat registers (ink-black / fire-orange), massive lowercase `Barlow 900`, uppercase `IBM Plex Mono` chrome, zero shadow/radius | Manifestos, protest-poster statements, bold launch announcements |
| `bold-poster` | `references/bold-poster/FRAME.md` | White / brown-black / tomato red, tilted `Shrikhand` display (`-6°..+2°`), `Libre Baskerville` body, 3px+1.5px double-border grids | Sports-magazine covers, punchy stat reels, retro print promos |
| `coral` | `references/coral/FRAME.md` | Hard-edge coral / ink / cream region splits, uppercase tracked `Bebas Neue`, 45° 6% hatch + 12% wallpaper numerals, 5px coral top borders | High-energy promos, campaign posters, catalog/timeline reels |
| `creative-mode` | `references/creative-mode/FRAME.md` | Sparse neobrutalist: warm cream + 4px ink borders, `Archivo Black` tight caps, green/pink/orange/yellow collisions, rotated stamp seals | Creative studio decks, product launches, comparison breakdowns |
| `blue-professional` | `references/blue-professional/FRAME.md` | Consulting restraint: warm cream + single saturated cobalt, `Space Grotesk` + `Inter`, 4% cobalt-tinted cards (`10–14px` radius), zero shadow | Executive briefings, investor/metrics decks, SaaS summaries |
| `blockframe` | `references/blockframe/FRAME.md` | Maximalist neobrutalist: cycling 5 candy pastel grounds, coupled `4px` black borders + `8px` zero-blur shadows, tilted stickers & starbursts | Punchy product intros, feature grids, upbeat social explainers |
| `capsule` | `references/capsule/FRAME.md` | Every container is a 2px-stroked pill (`9999px` / `2rem`), cream + 9 candy accents, `Bodoni Moda` + `Space Grotesk`, floating pill confetti | Friendly consumer launches, lifestyle/culture explainers |
| `daisy-days` | `references/daisy-days/FRAME.md` | Picture-book kawaii: 3px charcoal outlines + hard offset shadows, `Fredoka One` + `Quicksand`, 20–28px radii, hand-drawn corner ornaments | Playful tutorials, onboarding clips, cheerful community reels |

## Applying Any `FRAME.md` in AnonMotion

1. **Map `cqw` directly to AnonMotion DIPs**: `1 cqw = 1% of viewport width`
   (`9.6 DIP` on `1920×1080` at `scale={2}`, `5.4 DIP` on `1080×1920` at
   `scale={2}`). Keep every readable line `≥ 14 DIP` (`1.45 cqw` at 1080p) and
   obey vertical safe zones (`../anonmotion-director/references/types/vertical.md`).
2. **Single source of truth (`theme.ts`)**: Consolidate the chosen `FRAME.md`'s
   exact hex palette, font families, type ramp, border/shadow/radius numbers,
   and CJK fallbacks into one `export const theme = { ... }` object in
   `theme.ts` (never scattered loose exports; share via `createContext` /
   `useContext` for safe imports and clean re-theming).
3. **Load real fonts once in `setup(assets)`**: Use `assets.googleFont(...)` or
   `assets.font(...)` with the exact weights required (plus the CJK companion
   listed in `FRAME.md` when rendering Chinese copy).
4. **Render geometric motifs natively**: Translate CSS-described blooms, grids,
   hatches, rings, chamfers, and pills cleanly using `<Box>`, `<Canvas>`,
   `<Path>`, or `@anonmotion/shader` (`../anonmotion-cli/references/visuals.md`).
5. **Visual Craft Gate (`anonmotion still -frames`)**: Batch-render and inspect
   at least 4 hero stills in a single invocation
   (`anonmotion still -frames 0,45,120,240 -o out/stills/ src/index.tsx`)
   against the chosen `FRAME.md`'s **Frame Craft Bar** and **Pre-Render Self-Audit**
   before running `anonmotion render`.
