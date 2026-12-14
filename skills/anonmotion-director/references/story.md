# Story & Narrative Planning

Read before building any narrative film longer than ~15 s: a launch promo,
explainer, PR/changelog video, data story, or narrative music video. Most weak
programmatic videos are polished motion wrapped around no story — a list of
features, three cards in a row, a logo, and a URL.

Skip this file for small edits to an existing project, standalone captions or
overlays, or short single-idea clips where the user's prompt already is the
story. If the user supplied a script, storyboard, or reference video, follow
theirs.

## 1. Lock "The One Thing"

- **What it is** in one plain sentence: *"You can now…"* for a launch, the single
  idea the viewer must grasp for an explainer, or what changed and why it
  matters for a release video. A generic release title ("v2.0", "What's New") is
  not a thesis — pick its headline.
- **What the viewer remembers** after the video ends, phrased in the viewer's
  words rather than marketing slogans.
- **One spine**: one real viewer doing one real task from need to result (or one
  concrete worked example carried from hook to payoff). One real artifact (a
  command, query, file, metric, or visual) travels through the whole film.
- **Source fidelity**: keep verified facts (real numbers, real labels, real CLI
  output) separate from creative choices (angle, tone, style). Never fabricate
  benchmarks or derive unstated multiples (*"40 min to 2 min"* is not *"20×
  faster"* unless the source states it). Mark illustrative numbers clearly.

## 2. Three Storylines, Then Lock One

Before writing TSX for an open-ended brief, propose **three genuinely different
films** in words — not three titles on the same slide deck. Each storyline
differs in **world**, **device**, and **form**:

- Name, device + form, and 2 sentences on what the viewer sees and feels.
- The **first 2 seconds** (Frame 0 thumbnail + hook), concretely.
- Beat arc in one line (`hook → … → end card`).
- Look in one line (ground, typography, physical medium or `video-styles` aesthetic).
- Sound in one line (music tempo/character + tactile foley).

Put your recommendation first with a one-clause reason, and save all three in
`STORYLINES.md` so later iterations can pivot cleanly.
- **Interactive session**: present the three storylines and pause once for the
  user's pick (a blend like "A's hook with C's visual world" counts as one).
- **Autonomous / "just build it" request**: build your top recommendation and
  briefly mention the other two directions in your final note.

| Narrative Device | What the viewer sees |
|---|---|
| A moment of friction | a real situation or failure state creating immediate need |
| Result first | the finished output plays immediately, then pulls back to how it was built |
| Feature as hook | the core capability acting on a recognizable artifact in the first 0.5 s |
| Before and after | the old workflow churning on screen, then the new way resolving it calmly |
| One object across stages | one file, command, or frame traveling cleanly from input to output |
| A number lands | one real number earned by context, then given physical scale |
| The machine explains itself | a diagram or 3D model whose moving parts ARE the explanation |
| Type carries the argument | bold architectural typography and grids cutting cleanly on the beat |

| Visual Form | How camera & cuts carry it |
|---|---|
| One continuous take | `<Camera>` or `<ThreeCanvas>` glides smoothly from one area to the next without hard cuts |
| Object-to-object chain | every beat ends on the element that becomes the next scene (Magic Move `match`/`fly`) |
| Endless zoom | diving into a detail that expands into the next full frame |
| Cut on the beat | crisp hard cuts locked to musical bars and accents |
| Match cuts | one geometric anchor holds still while the surrounding world swaps |
| Split-screen to one | parallel panels compare states, then collapse onto the winner |
| One rebuilding frame | a single instrument/canvas rearranges itself in place across beats |

## 3. The Hook (Frame 0 Matters)

Frame 0 is the thumbnail on players and feeds — **never open on black or a lone
logo**. Open on the core capability already in motion, a recognizable problem,
a sharp visual contrast, or a real artifact. Typing into an empty prompt box as
the sole opening shot is a classic tell of generated video; use it only as a
middle step if the task genuinely requires it.

## 4. Beat Proportions (Baseline ~30 s Launch)

Scale proportions to fit the story (and consult `types/` for other genres):

| Beat | Share | Job |
|---|---|---|
| Hook | ~8% | establish the world, tension, or feature already working |
| Tension | ~12% | show the old bottleneck or problem concretely |
| Reveal | ~8% | name the product or core idea (around 20–30% in) |
| Proof | ~40% | 3–5 concrete action verbs in real UI/code/diagrams, one per beat |
| Payoff | ~20% | the finished output arrives at normal speed — biggest visual moment |
| Claim | ~8% | the one thing to remember, in one tight line |
| End card | ~8% | mark/name/CTA built onto screen (never faded still), held 2–3 s |

## 5. Worlds & Visual Continuity

A narrative film should visit **distinct visual worlds** (different ground,
scale, lighting, or framing — e.g., a desk/workspace, a tight isolated close-up,
a physical print/diagram plate, a dark finale stage) rather than floating tiny
cards over one monotonous dark canvas for 30 seconds:
- Enter each new world **through an object already on screen** (the clicked
  control, highlighted metric, or torn edge becomes the next scene).
- Keep **one home stage** to return to, one recognizable visual carrier the eye
  tracks across scenes, and one constant typography/color system across worlds.

## 6. Copy & Brand Discipline

- **Short, scannable lines**: ≤ 6–8 English words (or ~14–18 CJK chars) per
  title line; up to ~10 words for explainers. Hold readable lines for
  **`0.5 s + 0.3 s × words`** (last line ≥ `2.0 s`).
- **Show, don't list**: avoid bullet slides and identical 3-card rows. When
  related items repeat, give each its own visual idea and composition.
- **Test text and picture independently**: reading the on-screen copy alone
  should make the pitch clear to a stranger; watching muted pictures alone
  should tell the exact same story.
- **Ban marketing clichés**: never open with *"Introducing"* or *"Meet"*, and
  avoid *"unlock"*, *"seamless"*, *"supercharge"*, *"game-changer"*,
  *"revolutionize"*, *"effortless"*, or *"in seconds"* unless actually timed.
- **Brand restraint**: land the logo once with weight on the end card; never
  dock a tiny watermark logo in a corner throughout the film. Ration the accent
  color to one focal point per beat.

## 7. Tells of a Generated Story

Beyond visual defaults (`spec.md` "BANNED by default"), watch for these
directorial tells and cut them immediately:
- Every scene entering identically or repeating the same move beat after beat.
- Floating side-by-side cards or KPI boxes standing in for a real story beat.
- Titles that keep drifting, scaling, or breathing after landing (idle breath
  belongs to characters in `types/character.md`, never UI or titles).
- Voiceover repeating the exact words printed on screen word-for-word.
