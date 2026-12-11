# Visual & Motion Review (`REVIEW.md`)

You wrote the TSX, so your brain automatically fills in what you *meant* to
show. A first-time viewer sees the video once at full speed — often on a phone.
Run this review pass as a harsh motion director on every new film and any
timing/layout revision before final handoff.

## 1. Measure & Render Stills First

Render and visually inspect (via `read_file`) a disciplined set of PNG stills
in a **single batch invocation** of `anonmotion still -frames ...` (never spawn
a separate `anonmotion still` process per frame in a `for` loop — batch mode
reuses one bundle load, `setup(assets)`, and GPU session):

```sh
# Hero beats + cut-seam pairs + motion-arc range in one command -> out/stills/f0000.png, ...
anonmotion still -frames 0,45,118,122,180-183,240 -o out/stills/ src/index.tsx
```

1. **Frame 0 (thumbnail check)**: must NEVER be blank black or an empty fade-in.
2. **Hero beat frames**: opening hook settled, middle proof/climax, payoff, and
   final end-card hold (at least 1–2 settled frames per scene).
3. **Cut-seam pairs**: render **`cut - 2f`** and **`cut + 2f`** (or midpoint of
   transitions) to verify handoffs don't jump, flash blank, or clip mid-wipe.
4. **Motion arc check** (for fast hero moves): render 3–4 consecutive frames
   across the peak move to verify trajectory, spacing, and overlap.
5. **Audio check** (when soundtrack exists): run
   `anonmotion render -o out/check.wav <entry.tsx>` to verify zero JS errors in
   Pass 1 and non-empty 48 kHz audio mix. Note honestly in `REVIEW.md` that
   audio was verified programmatically/structurally, not listened to.

## 2. Seven Director's Questions

First describe each hero still in one plain sentence as a stranger would. If an
object requires explanation (*"that rectangle is supposed to be a server"*), it
is a **P0**. Then audit every rendered PNG against these seven checks:

| Check | What it catches |
|---|---|
| **1. Object & text legibility** | Clipped glyphs, `<Canvas>` top-left `y` baseline misalignment, text colliding with borders/chamfers, font size below 28 px at 1080p |
| **2. Figure-ground separation** | Low-contrast text on light/dark ground (e.g., yellow ink on white), competing focal points, cluttered overlaps |
| **3. Framing & safe margins** | Elements touching edges, vertical 9:16 copy hidden under TikTok/Reels/Shorts UI safe-zone (`types/vertical.md`), accidental clipping |
| **4. Reading time & pacing** | Line held shorter than `0.5 s + 0.3 s/word`, dead stretches `> 3 s` with nothing changing, abrupt unmotivated pops |
| **5. Transition seams** | Blank frames between `<Sequence>` bounds, mismatched speeds across a cut, partial-radius wipes leaving unmasked corners |
| **6. Generated tells** | Any item from `spec.md` ("BANNED by default") sneaking in — floating cards, idle title drift, decorative glows, fake tech filler |
| **7. Pictures alone** | Covering the text mentally, do the hero frames still communicate the storyline and visual hierarchy? |

## 3. Triage & Minimal Fixes

Log each concrete issue in one line:
`f=130 (4.3s) · Console panel 1 · big figure overlaps unit label -> shift ctx.text y from +116 to +72 · keep panel layout`

Rank strictly:
- **P0** — Breaks readability, accuracy, or the contract (clipped text, wrong
  data, broken shader, blank Frame 0, major visual tell in hero frame). **Must
  fix every P0 before handoff.**
- **P1** — Weakens craft (flat timing, soft payoff, cramped margins, noisy seam).
  Fix the high-impact P1s.
- **P2** — Minor polish.

Fix in order: **text/legibility → timing/seams → visual polish**. Re-render
only the affected stills in one batch (`anonmotion still -frames ... -o out/stills/ <entry.tsx>`)
and **wait until you have inspected the revised stills with `read` and confirmed
every fix before running `anonmotion render` — never call `anonmotion render` in
parallel with reading unverified stills**. If a
frame feels busy, remove a third of the motion and keep only the move that
guides the eye. Never "score the video 9/10" — scores hide real defects.

## 4. Concise Delivery Note (`REVIEW.md`)

For multi-scene films, write a brief `REVIEW.md` (and summarize key points in
your reply):
- Creative direction chosen (and alternate storylines not built, if any).
- Exact frames inspected via `anonmotion still` and what was fixed.
- What was verified vs. not heard (audio mix exported cleanly, not auditioned).
- Weakest remaining shot and what you would refine next with more time.
