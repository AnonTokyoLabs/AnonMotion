# Directing From Real Sources (Measured Facts)

Practical pacing, extraction, and fidelity rules when turning a script,
website, pull request, music track, map, or short motion brief into an
AnonMotion video.

## 1. Voiceover Script & Pacing

- Spoken narration / TTS averages **`~2.2` words/second** (~`4–4.5` CJK chars/s).
  - Keep a standard scene to **`~19` English words (`~9 s`)**; at most two
    scenes should reach `~26` words (`12 s`).
  - A `30–90 s` explainer holds **`≤ 155` words**; a full multi-minute film
    rarely exceeds `400` words.
- **Never pad visuals for a bloated script**: if the voiceover runs longer than
  the visual action, cut the script rather than adding idle floating drift.
- **Pace reveals across the whole scene**: dumping all graphics in the first
  25% and holding still feels like a slideshow. Break the script into distinct
  phrases and reveal each visual piece across the middle and back half as it is
  named.

## 2. From a Website or App

- Show real captured screenshots (`assets.image`) when proving the real product
  exists — hand-rebuilding an entire complex webpage in TSX drifts from the
  real UI. Rebuild only the specific interactive widget/region that animates,
  or zoom/pan over a crisp high-resolution (`2×`) capture with `<Camera>`.
- Never trust auto-extracted colors or fonts blindly: verify the true brand
  accent visually on the screenshot, ignore link blue `#0000EE` and icon fonts,
  and check that every visible screen element matches today's live product.

## 3. From a Pull Request or Software Release

- **Credit real people accurately**: credit actual commit authors (by commit
  count, excluding bots, lockfiles, and `dist/`), and use display names rather
  than `@handles` in narration or title cards.
- **Never invent a version number**: use the published release tag if one
  exists, otherwise mark it clearly as `"unreleased"` or cite the PR/commit.
- **Size film length to real diff scope (as a ceiling)**:
  - `≲ 50` changed lines → `20–40 s`
  - `50–200` lines → `40–70 s`
  - `200–600` lines → `70–110 s`
  - `≳ 600` lines or `25+` files → `110–180 s`
- **Show focused code, not walls of diff**: display `2–4` crisp hunks of
  `4–12` lines each with line highlights (`<TypeWriter>` or staged reveal); put
  `+N / −M` totals on a compact stat badge rather than reading diff counts aloud.

## 4. Directing on Music

- **Hit timing asymmetry**:
  - A motion that *lands* on a musical hit starts **`40–190 ms` (`1–6f`) early**
    so its arrival locks onto the beat.
  - A *reaction* (flash, recoil, ripple) starts **`0–45 ms` (`0–1f`) after**
    the beat.
  - The hit itself must be an instant frame snap — easing across a hit dulls it.
- **Anti-staleness rule (`~6 s` ceiling)**: any single visual treatment goes
  stale after `~6 s`. Lengthen a musical section with a new framing, cutaway,
  or deliberate dramatic hold — never by stretching tweens into syrupy slow
  motion.
- **Rhythmic vs. calm passages**: cut to strong beats during energetic
  choruses; switch to calm, steady moves (e.g., slow `1.00 → 1.08` `<Camera>`
  push) during quiet verses/bridges.

## 5. Maps & Real Geography

- A real city, route, or globe-to-street dive reads convincingly on **real
  satellite/cartographic imagery** (pre-rendered video plate or high-res map
  tile image), not bare low-poly vector coastlines.
- Layer crisp `<Canvas>` / `<Path trim>` borders, routes, pins, and callouts on
  top of the map plate, animating pins and labels primarily while the camera
  holds so labels stay legible.
- Credit map/imagery providers cleanly in small legible type over a soft dark
  backing strip.

## 6. Short Kinetic Motion Pieces

- Keep kinetic-type beats punchy: **`3–7` English words** or **`4–12` CJK
  characters** per beat.
- Count-ups (`<AnimatedCounter>`) run **`1.2–1.6 s`** and land cleanly on a
  downbeat or hard stop, followed by a dead-still hold.
- For pixel-accurate annotation anchors on imported screenshots/photos, render
  a temporary grid overlay still via `anonmotion still` to measure exact `(x, y)`
  coordinates instead of guessing by eye (blind guesses miss by `15–25%`).
