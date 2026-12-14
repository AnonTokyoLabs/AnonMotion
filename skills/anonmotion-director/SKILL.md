---
name: anonmotion-director
description: Creative director and read-first entry skill for making, editing, animating, and reviewing videos in AnonMotion. Holds the engine contract, filmmaking workflow, genre playbooks, and routing to CLI and style skills.
license: MIT
metadata:
  anonmotion: "0.3"
---

# AnonMotion Director

A new video defaults to `1920×1080` at `30 fps` (`scale={2}` → `960×540` DIPs).
Build what was asked: no voiceover, captions, or alternate aspect ratio unless
the request or source calls for them. Any narrative film over ~15 s gets
intentional music and tactile SFX locked to visible actions unless silence was
requested. Show real product screens, real code, real numbers, and real copy
from the source — never invent claims or fake dashboards.

## Contract (10 unbreakable rules)

1. **`setup(assets, props)` runs once and freezes to JSON**: Preload images,
   videos, GIFs, fonts, raw shaders, and synthesized `assets.track()` audio in
   `setup()`. Return only plain JSON-serializable data and `assets.*` handles —
   never functions, classes, `Map`, or `Set`. Read inside components via
   `useAssets()`.
2. **Strict determinism across parallel worker VMs**: Derive every visual
   property from `useFrame()` (`f.exact`, `f.index`, `f.seconds`, `f.progress`),
   `props`, and seeded `random` / `randomFloat` / `randomInt` / `randomPick`
   (`anonmotion`), `noise2D/3D/4D` (`@anonmotion/noise`), or
   `@anonmotion/particles` (`<Particles>` / `simulateParticles`). Never call
   `Math.random()`, `Date.now()`, `performance.now()`, or mutate module-level
   state across frames.
3. **Sub-frame time for smooth motion**: Drive continuous curves from `f.exact`
   (or `f.seconds`), not integer `f.index`, so `motionBlur` and
   `<CameraMotionBlur>` supersample smoothly.
4. **Pass-1 audio pruning hygiene**: Trigger `audio()` / `<Audio>` in
   `index.tsx` or a tiny `sfx.tsx` module — keep heavy visual scene files free
   of `audio()` imports so Pass 1 skips them completely.
5. **Lazy heavy drawing**: Keep `<Canvas>` drawing inside `draw={(ctx) => ...}`
   and `<PixelCanvas>` pixel generation inside `pixels={() => rgba}` or
   `draw={(px) => ...}` so Pass 1 skips them and Pass 2 parallelizes across CPU
   cores.
6. **DIP coordinate consistency**: Match layout, typography, and `<Canvas>`
   coordinates to `width / scale` × `height / scale` (or `useVideoConfig().viewport`).
   Note: `<Canvas>` `ctx.text(str, x, y)` takes **top-left `y`**, not baseline.
7. **Stable `key` on stateful motion**: Any element using `contentTransition`,
   `transition` (Magic Move), or imperative `motion={(el) => ...}` must carry
   an explicit stable `key`.
8. **Single timing source (`cues.json`)**: Store `fps`, `durationInFrames`, and
   scene/beat cue frames in `cues.json` and import it from both `audio.ts` and
   scene modules so visuals and sound never drift.
9. **Embedded stdlib + relative imports only**: Import from `anonmotion`,
   `@anonmotion/*`, and relative `.tsx` / `.ts` / `.js` / `.json` files. Never import npm
   packages or Node built-ins. Always query exact modules, exports, and `.d.ts`
   signatures live via the CLI instead of guessing:
   - `anonmotion stdlib -ls [path]` — list files in the embedded virtual stdlib FS (`types/*.d.ts` and `src/*.ts`)
   - `anonmotion stdlib <path-or-module>` — read a virtual file (`types/anonmotion.d.ts`, `src/easing.ts`, `src/effects/blur.ts`) or module short name (`anonmotion`, `effects`, `three`, `particles`, `layout-utils`); add `-lines A-B` to slice
   - `anonmotion stdlib -search <keyword> [scope]` — search across virtual stdlib files (default scope `types/`, pass `src` or `.` for implementation)
10. **Cross-GPU shader portability**: Custom `@anonmotion/shader` code must
    return premultiplied RGBA, avoid Go keywords as identifiers, use constant
    or `comptime(...)` loop bounds, and never combine `discard()` with
    `ctx.backdrop`.

## Project layout

Scaffold new multi-file films with `anonmotion init <dir>` or mirror this
modular structure:

```text
my-film/
├── STORYLINES.md          # Optional: 3 distinct pitches before locking direction
├── SPEC.md                # Director's numerical spec (every adjective -> number)
├── STORYBOARD.md          # Optional: posed stills approved before animating
├── REVIEW.md              # Visual still review & delivery notes
└── src/
    ├── index.tsx          # <Composition />, <Still />, <Folder>, top-level audio()
    ├── cues.json          # Single source of truth for fps, duration, scene & beat cues
    ├── theme.ts           # Single-source palette, fonts, spacing, easing tokens
    ├── audio.ts           # Procedural 48 kHz soundtrack reading cues.json
    └── scenes/            # Pure-visual scene modules (1 scene per file, Pass-1 pruned)
        ├── 01-hook.tsx
        └── 02-payoff.tsx
```

Consolidate all palette, font, size, spacing, and easing tokens into a **single
`export const theme = { ... }` object** in `theme.ts` (never a dozen scattered
loose exports that invite missing-import `ReferenceError`s and complicate
re-theming). Share it via `createContext` / `useContext`, expose customizable
copy and brand overrides through `defaultProps` (overridable via `-props '{...}'`
and `player.SetInputProps`), and export a poster `<Still />` alongside the
animated `<Composition />` when thumbnails or key art are useful.

## Work loop

1. **Inspect environment & existing project**: Run `anonmotion doctor` before
   rendering on a fresh machine; on an existing project run `anonmotion list`
   and read `cues.json` + `SPEC.md` / `REVIEW.md` first.
2. **Story, look, sound & numerical spec (for any new narrative film > ~15 s)**:
   - Read the matching genre playbook in `references/types/` +
     `references/story.md` (and `references/film.md` when adapting a script,
     website, PR, map, or music track).
   - Propose **3 genuinely different storylines** in words (different device,
     form, world, and sound) and pause for the user's pick unless they asked
     for no stops or already supplied a script/storyboard.
   - Lock the chosen direction into `SPEC.md` (`references/spec.md`,
     `references/look.md`, `references/sound.md`): replace every vague
     adjective with concrete numbers and list `BANNED` AI defaults.
   - Optional pre-vis: when the user wants still sign-off before animating,
     pose and render shot stills first (`references/storyboard.md`).
3. **Build modularly**: Author `cues.json`, `theme.ts`, `audio.ts`, and
   pure-visual `scenes/*.tsx`. For complex multi-scene films, verify the
   opening hook + Scene 1 first before writing all remaining scenes.
4. **Visual review pass (`references/review.md`)**: Batch-render hero beat stills
   and cut-seam stills in a **single** command (`anonmotion still -frames 0,45,118,122,... -o out/stills/ src/index.tsx` — never loop per-frame processes),
   inspect every rendered PNG directly as a harsh motion director, fix every P0/P1
   issue (text clipping, contrast, wrong timing, generated tells), and write a
   short `REVIEW.md` delivery note.
5. **Preview & export**: Launch `anonmotion preview` for interactive 250 ms
   hot-reload review or export the final file via `anonmotion render -ffmpeg`
   (see `../anonmotion-cli/SKILL.md`).

## What to read

| The request | Read |
|---|---|
| Narrative planning (> 15 s film, 3 storylines, worlds, beats) | `references/story.md` |
| Turning creative adjectives into numbers & banning defaults | `references/spec.md` |
| Art direction, brand tokens, H.264 look physics & re-branding | `references/look.md` |
| Still pre-vis & user-approved shot storyboarding | `references/storyboard.md` |
| Director's sound spotting, clock ownership & SFX discipline | `references/sound.md` |
| Directing from a script, website, PR, map, or music track | `references/film.md` |
| Captions, lower thirds & cards over talking-head footage | `references/captions-and-overlays.md` |
| Visual still inspection, cut-seam checks & P0/P1 triage | `references/review.md` |
| Launch, promo, or feature announcement | `references/types/launch.md` |
| Explainer, tutorial, or "how it works" | `references/types/explainer.md` |
| Numbers, charts, or data stories | `references/types/data.md` |
| Vertical / social clips (9:16, TikTok/Reels/Shorts) | `references/types/vertical.md` |
| Music video or beat-synced edit | `references/types/music.md` |
| Character, mascot, rig, or animated story short | `references/types/character.md` |
| CLI, virtual stdlib FS, render flags & headless CI | `../anonmotion-cli/SKILL.md` |
| Visual tiers, Canvas, PixelCanvas, media, fonts & captions | `../anonmotion-cli/references/visuals.md` |
| Timeline staging, animation, transitions, 3D & motion craft | `../anonmotion-cli/references/motion.md` |
| Built-in GPU effects & custom TypeScript GPU shaders | `../anonmotion-cli/references/shaders.md` |
| Procedural 48 kHz audio, ducking & FFT visualizers | `../anonmotion-cli/references/audio.md` |
| Rebuilding or reverse-engineering a reference video | `../reverse-video/SKILL.md` |
| Visual styles & presets (Endfield, Collage, Editorial, 13 Frame Presets) | `../video-styles/SKILL.md` |
