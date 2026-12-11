# Numerical Director's Spec (`SPEC.md`)

Vague adjectives ("premium", "modern", "clean", "cinematic") leave gaps that
collapse straight into generic AI defaults: a dark navy void, neon glow, tiny
centered text, and everything fading + sliding up at once. Every adjective you
convert into a concrete number reclaims a real creative decision.

Before building scenes for a new multi-scene video, write `SPEC.md` at the
project root and build `cues.json` and `theme.ts` directly from it.

## Template

```text
GOAL:    one sentence — what the viewer understands, feels, or does at the end
OUTPUT:  1920x1080 (scale=2 -> 960x540 DIPs), 30 fps  [or 1080x1920 vertical]
TIME:    seconds x fps = durationInFrames; BPM & frames/beat if music-driven
STYLE:   chosen video-skill (if any) + medium rules (paper/ink, industrial, collage, 3D, UI)
LOOK:    ground hex + texture/opacity, primary & secondary ink hex, ONE accent hex & allowed uses;
         display font + weight + DIP size + tracking, body/CJK font + weight + DIP size;
         lighting/depth numbers (hairline px, shadow offset/alpha or 0, grain %, vignette %)
OBJECTS: recognizable real things the story needs (real terminal, pipeline schematic, chart, prop)
         described by concrete visual anatomy — never abstract boxes with labels
MOTION:  named curves by role (enter, move, exit, camera); durations & staggers in frames
SHOTS:   one line per scene: frame range, hero move, on-screen copy (with hold frames),
         audio cue, and exact handoff transition to the next scene
BANNED:  default tells below plus any project-specific anti-patterns
QA:      exact frame numbers to inspect via `anonmotion still` and what each must prove
```

## Turning Adjectives Into Numbers

| Vague word | Concrete AnonMotion numbers |
|---|---|
| `premium` | satin light paper `#F4F4F2` or deep slate `#0E1116`, subtle `2–4%` grain, single accent rationed to 1 focal element/shot, generous `40–48` DIP outer margins |
| `modern` | display type at `8–10%` of frame height (`44–56` DIP at `scale=2`), `-2%` tight display tracking, smooth `24–30f` camera glide on one cubic curve |
| `clean` | explicit column grid, `1px` hairlines (`#D9D9D6`), zero soft box-shadows, max 2 focal groups per frame |
| `dynamic` | cuts locked to musical beats (`Math.round(beat * fps * 60 / bpm)`), layout change every bar, 1 primary hero move per shot |
| `playful` | `spring({ config: { stiffness: 220, damping: 14 } })` on position/scale only (never opacity/color), staggered arrivals `2–4f` apart |
| `cinematic` | warm key / cool rim contrast, `0.25–0.35` vignette, `CameraMotionBlur` on fast pans, deliberate `2.5–4 s` shot holds |

## Composition Numbers

- **Hero dominance**: the hero element occupies **≥ 40%** of frame width or
  height. Never float a tiny card in the middle of an empty void.
- **One hero move per shot**: secondary elements travel `50–70%` as far, enter
  `3–6f` (`100–200 ms`) after the hero, and everything else stays still.
- **Minimum readable type**: at least **`28 px` at 1080p (`14` DIP at `scale=2`)**
  for any body/caption line meant to be read; **cut words instead of shrinking
  fonts**.
- **Novelty rhythm**: introduce a meaningful visual shift every **2–4 s**
  across the film; for information cards, land all readable content within
  `~2.5 s` so any paused frame reads cleanly as a poster.
- **H.264 compression reality**: full-screen dark linear gradients band under
  8-bit H.264 — prefer solid grounds, subtle grain (`noise({ amount: 0.03–0.06 })`),
  or radial/Oklab gradients (`oklab: true`). Low-opacity accents (`< 10%`)
  vanish after encoding; use `15–25%` for subtle atmosphere and full contrast
  for focal marks.

## BANNED by Default

Reject these unless the user's brand, reference, or explicit style skill
specifically calls for them:

- Dark navy/black void with tiny floating UI cards in the middle.
- Gratuitous `glow()`, bloom, neon borders, lens flares, glowing orbs/rings, or
  aimless floating particles.
- Generic purple-pink or blue-purple mesh gradients and frosted glass cards.
- Everything centered; everything fading + sliding up identically on every cut.
- Titles that keep drifting, scaling, or "breathing" after they land.
- Fake HUD brackets, random binary strings, barcodes, or decorative corner
  coordinates with zero real meaning.
- Three identical feature cards in a row, generic KPI grids, or a title over a
  dimmed full-page screenshot.
- A tiny brand logo docked permanently in a corner.

When visual review catches any banned tell, add it to the project's `BANNED`
line and fix it immediately.

## Build a Look from a Physical Medium

A cohesive look obeys the rules of **one medium**, not just a hex palette:
- **Industrial manual** (`../../video-styles/references/endfield/FRAME.md`): off-white paper, deep
  ink, single fill-only yellow signal, zero radius + chamfered interactive cuts,
  45° hatching, hard mechanical shutters.
- **Cutout zine** (`../../video-styles/references/collage/FRAME.md`): kraft & risograph stocks,
  off-white scissor rims, lift-driven silhouette shadows, `12 fps` / `6 fps`
  stepped boil & aerial `slap()` landings, cylindrical page tears.
- **Print / publication** (`../../video-styles/references/editorial/FRAME.md`): generous margins,
  hairline dividers, serif/sans hierarchy, data-ink diagrams that clarify one
  claim per beat.
