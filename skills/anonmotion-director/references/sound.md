# Director's Sound & Music Spotting

Sound is half of how a film feels — viewers notice awkward silence or robotic
SFX before they notice a 2-pixel alignment error. Plan sound intentionally in
`STORYLINES.md`, `SPEC.md`, and `cues.json`, not as a last-minute afterthought.

For the Go synthesis & mixing API (`assets.track`, `assets.sound`, `audio()`,
`bus`/`duck`, FFT visualizers), see `../../anonmotion-cli/references/audio.md`.

## 1. When a Film Gets Sound

- **Narrative films > ~15 s** (launch, explainer, PR video, recap): score a
  music bed + spotted SFX on key visible actions, unless the user requested
  silence or explicitly targets muted autoplay (then typography and visuals
  must carry 100% of the story alone).
- **Voiceover**: add narration only when the user or source calls for it.
- **Short pieces (< 10 s)** or overlays on footage with existing sound: follow
  the source audio rather than layering competing music.

## 2. Who Owns the Clock

- **Narrated**: **the voice is the clock.** Anchor each scene and visual reveal
  to the spoken phrase that names it; never make the visuals wait in frozen
  silence or race ahead of the speaker.
- **Music-driven**: **the music is the clock.** Land the reveal, payoff, and
  end-card mark on strong downbeats (`Math.round(beatIdx * fps * 60 / bpm)`),
  while letting cuts follow on-screen motion rather than cutting mindlessly on
  every single drum hit.
- **Dramatic arc in sound**: let audio act out the story — near-silence or
  sparse tension during the "old problem", music opening cleanly on the reveal,
  and a deliberate **`0.25–0.5 s` dead-air mute (`t.mute`)** right before the
  main climax/payoff so the drop lands twice as hard.

## 3. Music Selection & Pacing

- Use the user's supplied audio track first (`assets.sound(...)`).
- If a track opens with a slow ambient intro that drains a short promo, trim
  straight into its strongest bar (`startSeconds` / `trimBefore`).
- Loop short music beds cleanly with a `~0.4 s` fade-in and `~1.5 s` fade-out
  on a bar line under the end card.
- Beware bass-only beds: music whose energy lives mostly below `150 Hz` sounds
  nearly silent on laptop and phone speakers. Keep clean mid-range presence.

## 4. Spotted SFX Discipline (Few & Exact)

Every sound effect must have a **visible physical cause on screen**. Overusing
SFX on every text fade reads immediately as a cheap template:

| Sound | Reserve strictly for |
|---|---|
| `click` / dry latch | a real UI click, toggle, switch, or mechanical lock |
| `whoosh` | a scene transition, shutter wipe, or large object sweeping fast |
| soft key tick | text arriving letter-by-letter (`<TypeWriter>`) or row-by-row |
| `pop` | a crisp badge, chip, or hero number landing |
| riser → impact | the main payoff or final brand mark — **at most once per film** |

### Synchronization & Craft Rules

- **Light arrives before sound**: place a hit's primary transient **1 frame
  after** the visual impact (`+1/fps`). A sound that fires 1 frame *early*
  feels noticeably broken; 1 frame late feels natural and physical. (Exception:
  a riser peaks *into* the impact frame.)
- **Vary repeated takes**: rotate `2–3` slight pitch/timbre/sample variations
  across cuts (`whoosh` / `click` / `pages`). Identical recycled whooshes on
  every cut are an instant template tell.
- **Keep hits legible over music**: sit SFX `3–6 dB` above the bed. Over a
  loud rhythmic track, drop redundant micro-clicks during fast typing.

## 5. Levels, Ducking & Verification

- Keep background music under narration quiet (`~0.14–0.22` linear gain) or use
  AnonMotion's automatic sidechain ducking + vocal presence EQ carving:
  `bus="voice"` on narration and `duck={{ by: "voice", gainDb: -12, carve: true }}`
  on BGM.
- Verify the complete mix without waiting for GPU video encoding via
  `anonmotion render -o out/check.wav <entry.tsx>` and inspect alignment
  against `cues.json`. In `REVIEW.md`, state honestly that audio presence and
  cue alignment were verified programmatically, not auditioned by ear.
