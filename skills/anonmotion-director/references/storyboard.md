# Storyboarding & Still Pre-Vis (`STORYBOARD.md`)

Use a storyboard whenever the user asks to approve shots before animation, or
when a multi-scene film has complex visual choreography worth locking as stills
before writing motion curves.

`SPEC.md` lists shots as one-line summaries; a storyboard turns each shot into
a **posed hero still** (`anonmotion still`) alongside what the viewer reads and
hears, so the user can critique composition, typography, and pacing at zero
animation cost.

## 1. The Storyboard File (`STORYBOARD.md`)

Keep `STORYBOARD.md` at the project root with one section per shot in film
order:

```markdown
# Storyboard — <Film Title>

## Frame 01: The Hook (0.0–3.0 s | f0–90)
- act: Act 1 · Hook
- still: out/storyboard/frame-01.png
- reads: "Zero browser. Pure Go + TSX."
- sound: dry mechanical click + sub thud on title lock
- move: solid + hollow wordmark drives up from clip mask
- handoff: angled shutter wipe right-to-left into Console
- status: posed
```

Use `- status: outline` before posing, `- status: posed` once its still is
rendered and visually verified, and `- status: approved` after user sign-off.

## 2. Posing & Reviewing Stills

1. **Pose every shot at its peak readable moment** — real words, real fonts,
   real palette, real data, and focal visuals large enough to read at phone
   width. Never pose gray placeholder boxes or "Lorem ipsum" unless a real
   screenshot is explicitly missing (then label the placeholder clearly).
2. **Batch-render all storyboard stills in a single session** with `anonmotion still -frames` (avoid per-frame loops):
   ```sh
   anonmotion still -frames 45,135,225 -o out/storyboard/ src/index.tsx
   # -> out/storyboard/f0045.png, out/storyboard/f0135.png, out/storyboard/f0225.png
   ```
3. **Inspect every still yourself first** (`review.md` §2): fix clipped text,
   weak contrast, or cluttered framing before showing the board to the user.
4. **Stop for approval** when the session is interactive. Present the stills
   and shot summaries in order and wait for go-ahead.

## 3. Selective Revision Discipline

When the user gives notes on specific frames (e.g., *"Frame 2 is too crowded;
Frame 4's contrast is weak"*):
- Re-pose and re-render **only** the flagged frames.
- Leave every approved frame untouched so the user never has to re-review work
  they already signed off on.
- Once approved, animate transitions and secondary choreography directly from
  the locked hero poses so the finished video preserves the approved framing.
