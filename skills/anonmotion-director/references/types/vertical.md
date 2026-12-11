# Vertical & Social Clips (9:16)

Compose natively at **`1080×1920`** (`scale={2}` → `540×960` DIPs). Never
letterbox or shrink a 16:9 composition into vertical — rebuild layouts as a
vertical stack.

## 1. Platform UI Safe Zone (`1080×1920` px / `540×960` DIP)

TikTok, Instagram Reels, and YouTube Shorts draw search bars, handles,
captions, and right-side action rails directly over the video. Keep **all
readable text, focal visuals, and captions** inside the shared safe box:

| Bound | Pixels (`1080×1920`) | DIPs (`scale={2}`, `540×960`) |
|---|---|---|
| Top clear | `y ≥ 288` | `y ≥ 144` |
| Bottom clear | `y ≤ 1248` | `y ≤ 624` |
| Left clear | `x ≥ 120` | `x ≥ 60` |
| Right clear (upper) | `x ≤ 888` | `x ≤ 444` |
| Right clear (`y > 840 px`) | `x ≤ 780` (action rail) | `x ≤ 390` (`y > 420`) |

Place only background texture, imagery, or non-essential bleed outside this
box. Anchor karaoke/word-level captions (`@anonmotion/captions`) cleanly near
the bottom of the safe zone (`y ≈ 520–600` DIP).

## 2. First-Second Hook & Muted Viewing

- Frame 0 is the feed thumbnail and the hook: land the subject, result, or one
  bold headline immediately (zero black lead-in, zero logo intro).
- Assume muted autoplay: visuals and crisp captions/titles must deliver the
  hook without requiring audio.

## 3. Vertical Typography & Pacing

- Scale headlines `~1.35×` larger than landscape equivalents; keep all body
  text `≥ 28 px` (`14` DIP at `scale=2`). Limit headline claims to `~5` English
  words or `~8` CJK characters per line — cut words instead of shrinking type.
- Stack one focal subject vertically per beat; convert side-by-side comparisons
  into top/bottom splits or sequential cuts.
- Pace faster than landscape: `1–2 s` shots, a fresh visual shift every
  `2–3.5 s`, payoff landed well before viewers swipe away.
