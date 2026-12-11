# Music Videos & Beat-Synced Edits

In a music-driven film, **the track's song structure is the edit structure**

## 1. Exact Beat Grid Without Drift

Store `bpm`, `fps`, and section timestamps (`intro`, `verse`, `chorus`,
`bridge`, `stop`, `outro`) in `cues.json` or `timing.ts`. Always compute beat
frames from the beat index directly — never accumulate rounded durations:

```ts
const beatSec = (beatIdx: number) => beatIdx * (60 / bpm);
const beatFrame = (beatIdx: number) => Math.round(beatSec(beatIdx) * fps);
```

## 2. Energy Dictates Cut Density

- Map song sections to visual chapters: calmer holds in verses, high-energy
  cuts (`0.5–1.5 s`) on strong downbeats in the chorus, dramatic held frames or
  hard black/white accent hits on band stops.
- Return to one recognizable **home stage** on each chorus and escalate it each
  time; rhyme the ending visually with the opening.
- Use transitions native to the film's visual medium (e.g., paper tear, ink
  brush wipe, hard flash cut, mechanical shutter) at section boundaries.

## 3. Pictures Over Bare Visualizers

- Give each musical phrase or lyric beat its own visual idea (`1.5–4 s`) — show
  what the phrase *means* rather than relying on a lone FFT spectrum bar as the
  entire video (`visualizeAudio` works best as a reactive accent or instrument
  layer inside a real scene).
- A tactile physical medium (hand-drawn `stepFrame` cel boil, cutout collage,
  halftone print, risograph grain) carries a music video far better than raw
  glowing lines.
- Only render lyrics on screen when asked; set them as expressive kinetic
  typography timed to musical phrases rather than tiny utility subtitles.

## Tells to Avoid

Repeating the exact same visual treatment for `> 6 s`; a bare audio spectrum
filling the screen; cutting mindlessly on every single beat regardless of song
dynamics.
