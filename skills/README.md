# AnonMotion Agent Skills (`skills/`)

Structured skills for AI coding agents directing, authoring, reverse-engineering,
and rendering programmatic videos in AnonMotion.

Start with [`anonmotion-director/SKILL.md`](./anonmotion-director/SKILL.md) — it
holds the engine contract, director's work loop (`story → spec → build → review`),
and the master routing table.

## 1. Creative Director & Playbooks

| Skill / Reference | Purpose |
|---|---|
| [`anonmotion-director`](./anonmotion-director/SKILL.md) | **Read first**: engine contract, project layout, director's work loop, and master routing table |
| └ [`references/story.md`](./anonmotion-director/references/story.md) | Narrative planning: "the one thing", 3 distinct storylines, worlds, hook & beat discipline |
| └ [`references/spec.md`](./anonmotion-director/references/spec.md) | Turning vague adjectives into concrete numbers (`SPEC.md`) + `BANNED` AI defaults |
| └ [`references/look.md`](./anonmotion-director/references/look.md) | Art direction hierarchy, brand-vs-video scaling, H.264 compression physics & re-brandable `theme.ts` |
| └ [`references/storyboard.md`](./anonmotion-director/references/storyboard.md) | Posing & approving key shot stills (`STORYBOARD.md`) before animating |
| └ [`references/sound.md`](./anonmotion-director/references/sound.md) | Sound & music spotting, clock ownership, 1-frame-late SFX rule & mix discipline |
| └ [`references/film.md`](./anonmotion-director/references/film.md) | Measured directing facts from real sources: scripts (2.2 wps), websites, PRs, music hits & maps |
| └ [`references/captions-and-overlays.md`](./anonmotion-director/references/captions-and-overlays.md) | Caption grouping/scrims, talking-head split/PiP/lower-third geometry & text-behind-speaker depth |
| └ [`references/review.md`](./anonmotion-director/references/review.md) | Harsh motion-director still review, cut-seam checks, P0/P1 triage & `REVIEW.md` |
| └ [`references/types/`](./anonmotion-director/references/types/) | 6 genre playbooks: `launch`, `explainer`, `data`, `vertical`, `music`, `character` |

## 2. CLI, Virtual Stdlib FS & Engine References

| Skill / Reference | Covers |
|---|---|
| [`anonmotion-cli`](./anonmotion-cli/SKILL.md) | CLI commands, virtual stdlib FS (`anonmotion stdlib -ls/-search/-lines`), render flags & headless CI |
| └ [`references/visuals.md`](./anonmotion-cli/references/visuals.md) | Visual tiers (Native UI/Glass, Canvas/Canvas 2D/SVG/Lottie, PixelCanvas), media, fonts & captions |
| └ [`references/motion.md`](./anonmotion-cli/references/motion.md) | Timeline staging, 3 motion layers, `@anonmotion/three`, `@anonmotion/particles`, motion blur, motion craft & causal transitions |
| └ [`references/shaders.md`](./anonmotion-cli/references/shaders.md) | Built-in GPU effects (`@anonmotion/effects`) & custom TypeScript GPU shaders (`@anonmotion/shader`) |
| └ [`references/audio.md`](./anonmotion-cli/references/audio.md) | Procedural 48 kHz soundtracks, sidechain ducking, Pass-1 pruning & FFT visualizers |

## 3. Specialized Workflow Skills

| Skill | Covers |
|---|---|
| [`reverse-video`](./reverse-video/SKILL.md) | Probing, analyzing, and rebuilding reference videos as editable AnonMotion compositions |

## 4. Visual Styles & Presets (16 `FRAME.md` Folders)

| Skill / Reference | Covers |
|---|---|
| [`video-styles`](./video-styles/SKILL.md) | 16 self-contained visual design systems (`references/<style>/FRAME.md`) |
| └ [`endfield`](./video-styles/references/endfield/FRAME.md) · [`collage`](./video-styles/references/collage/FRAME.md) · [`editorial`](./video-styles/references/editorial/FRAME.md) | 3 AnonMotion signature styles (Endfield industrial, tactile cutout collage, publication editorial + 11 themes) |
| └ 13 Frame Presets (`references/<preset>/FRAME.md`) | `biennale-yellow`, `blockframe`, `blue-professional`, `bold-poster`, `broadside`, `capsule`, `cartesian`, `cobalt-grid`, `code-editorial`, `coral`, `creative-mode`, `daisy-days`, `editorial-forest` |
