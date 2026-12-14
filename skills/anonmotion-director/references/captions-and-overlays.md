# Directing Captions, Lower Thirds & Talking-Head Overlays

Placement, readability, and cadence rules for subtitles (`@anonmotion/captions`),
lower thirds, picture-in-picture, and graphic cards layered over live video
footage (`<Video>`).

## 1. Caption Grouping & Timing

- **Words per visible group**:
  - High energy / short-form: **`2–3` words** (`4–8` CJK chars)
  - Conversational explainer: **`3–5` words** (`8–14` CJK chars)
  - Calm documentary / editorial: **`4–6` words** (`12–18` CJK chars)
- Break groups at sentence endings, natural pauses (`≥ 150 ms`), or the word
  cap. Show **only one caption group at a time** (never leave a stale previous
  group lingering).
- Start the first caption `0.1–0.3 s` in rather than frame `0` (a caption
  already on Frame 0 reads as pre-existing UI rather than spoken words).
- **CJK & unspaced scripts**: if an SRT/VTT transcript packs a whole sentence
  into one block, split it into balanced short phrases and distribute duration
  proportionally by character count. Strip stray hallucinated filler ("Thank
  you.", trailing silence tokens, `♪` noise) before rendering.
- Parse SRT/VTT and build caption pages (`parseSrt`, `createTikTokStyleCaptions`)
  once at module scope or in `setup()`, then look up `getActivePage(pages, f.timeMs)`.

## 2. Caption Fit, Placement & Contrast

- Size every caption group dynamically with `fitText` (`@anonmotion/layout-utils`) so
  long words never wrap unpredictably or clip at edges. If an active karaoke
  word scales up (`1.15×`), divide `maxWidth` by that scale.
- Center captions inside a full-width absolute container (`left={0} width={W}`)
  with `textAlign="center"` and `overflow="visible"` so scaled highlights or
  strokes never clip.
- **Safe placement**:
  - Landscape (`1920×1080`): `80–120 px` (`40–60` DIP at `scale=2`) above the
    bottom edge, inside the 80% title-safe box.
  - Portrait (`1080×1920`): bottom edge **at or above `y = 1248 px`**
    (`624` DIP at `scale=2`), clear of platform UI (`types/vertical.md`).
  - Never place captions over the speaker's mouth/eyes or over pre-existing
    burned-in subtitles (inspect a few frames of the source `<Video>` first!).
- **Contrast over footage**: over bright or busy video, back plain captions
  with a compact text-sized dark scrim (`rgba(0,0,0,0.35–0.45)`) rather than a
  heavy full-width black banner.
- **Fade once, not twice**: fade either the group container OR individual
  words, never both simultaneously (multiplied opacities look like a harsh pop).

## 3. Talking-Head Split, PiP & Lower-Third Layouts

Reference coordinates for `1920×1080` and `1080×1920` (divide by `2` when
`scale={2}`):

| Layout | Landscape (`1920×1080`) | Portrait (`1080×1920`) |
|---|---|---|
| **Split (video + graphic)** | Video `960, 0, 960×1080` | Video `0, 960, 1080×960` |
| **Top stack** | Video `14, 14, 1892×548` | Video `0, 0, 1080×844` |
| **PiP (16:9 source, 28px inset)** | `1432, 28, 460×258` | `690, 28, 360×203` |
| **PiP (9:16 source, 28px inset)** | `1644, 28, 248×440` | `738, 28, 312×555` |

- **Card zones**: lower third occupies the bottom `30%`; side panel occupies
  the right `42%` (landscape) or bottom `40%` (portrait).
- **Match container aspect to source**: avoid forcing a portrait clip into a
  wide box with `fit="cover"`, which crops off the speaker's head.
- **Glass cards over bright footage**: pair `backdropBlur={22}` / `glass` with
  a dark glass base (`rgba(15, 16, 22, 0.78)`) and a subtle dark backdrop scrim
  so white text never washes out against bright clothing or windows.

## 4. Card Cadence & Depth Tricks

- **Card timing**: enter smoothly over `~0.4 s` (`12f`, `Easing.out(Easing.quad)`),
  exit over `~0.35 s` (`10f`, `Easing.in(Easing.quad)`). Only re-frame the
  speaker's `<Video>` during gaps between cards.
- **Anti-fatigue cadence**: a static graphic card goes stale after `~8 s`
  (past `15 s`, stage progressive reveals inside it). Aim for roughly 1 card
  every `6–8 s` in clips under 1 minute, `8–12 s` in 1–3 min videos.
- **Clamp to real footage duration**: clamp `durationInFrames` and final card
  exit frames to the video's exact `ffprobe` duration so the render never ends
  on a black tail frame.
- **Big title behind the speaker**: stack `<Video src={footage} />` → bold
  title `<AbsoluteFill>` → transparent foreground subject matte (`<Video>` or
  cutout PNG sequence). Target **`30–55%` occlusion** on big display words
  (under `15%` feels detached; over `65%` becomes unreadable).
