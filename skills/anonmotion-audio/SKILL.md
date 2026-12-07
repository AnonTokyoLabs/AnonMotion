---
name: anonmotion-audio
description: Procedural 48 kHz stereo audio synthesis, external audio files, audio()/<Audio> cues and envelopes, Pass-1 audio pruning hygiene, pure-Go FFT audio visualization (visualizeAudio, visualizeAudioWaveform), and audio-only WAV/MP3 export in AnonMotion. Use when scoring a composition, syncing SFX to motion cues, building audio-reactive visualizers, or diagnosing slow Pass-1 audio mixing or missing sound.
license: MIT
metadata:
  anonmotion: "0.1"
---

# Audio in AnonMotion

AnonMotion mixes a deterministic **48 kHz stereo** soundtrack in Pass 1 before
rendering video frames in Pass 2, and plays the same mixed soundtrack in sync
inside Studio and `player.Player`.

## Where the rest is

| Material | Reached for |
|---|---|
| `../anonmotion-usage/SKILL.md` | `setup(assets)` lifecycle, `cues.json` project structure, CLI export |
| `../anonmotion-motion/SKILL.md` | `<Sequence>` frame shifts that control audio cue start/stop |
| `../anonmotion-visuals/SKILL.md` | `<Video>` synced audio and Canvas/Path drawing for visualizers |
| `docs/audio.md` | full `TrackBuilder`, `AudioPlayOptions`, and `@anonmotion/media-utils` reference |

## Authoring soundtracks in `setup(assets)`

Synthesize or decode all audio once in `setup(assets)` — never inside `render()`:

```tsx
import type { AssetsLoader } from "@anonmotion/core";
import cues from "./cues.json";

export function buildSoundtrack(assets: AssetsLoader) {
  const foley = assets.sound("./assets/hit.wav"); // local or HTTP/HTTPS URL
  return assets.track(cues.durationInFrames / cues.fps, (t) => {
    t.chord(0.0, [261.63, 329.63, 392.0], { wave: "sine", duration: 2.2, gain: 0.16 });
    t.kick(0.0, 0.45);
    t.hat(0.25, 0.14);
    t.snare(0.5, 0.35, true);
    t.whoosh(cues.cut1 / cues.fps - 0.15, 0.35, 0.22);
    t.sample(cues.cut1 / cues.fps, foley, { gain: 0.75, pan: 0.1 });
    t.sparkle(cues.outro / cues.fps, 0.2);
    t.mute(cues.durationInFrames / cues.fps - 0.1, 0.1);
  });
}
```

### Synthesis & loading primitives

| Call | Purpose |
|---|---|
| `assets.sound(pathOrUrl)` | Decode WAV/MP3/Ogg natively in Go (other formats fall back to FFmpeg); HTTP(S) URLs are cached on disk. |
| `assets.pluck(opts?)` | Quick percussive mono 48 kHz pluck (`freq`, `duration`, `gain`). |
| `assets.track(durationSec, (t) => ...)` | 48 kHz stereo normalized mixer: `note`, `chord`, `kick`, `snare`, `hat`, `whoosh`, `pop`, `boing`, `click`, `sparkle`, `sample`, `mute`. |
| `assets.duck(target, sidechain, opts?)` | Pure sidechain auto-ducking & optional vocal-presence EQ carving returning a new `SoundHandle`. |

**Rule that bites**: Never save `t` (`TrackBuilder`) or call it after the
`assets.track` callback returns — the builder expires immediately and throws.

## Triggering audio in components

Use `audio(sound, opts?)` or `<Audio src={sound} ... />` from `@anonmotion/core`
(accepting either a `SoundHandle` from `useAssets()` or a string path such as
`staticFile("sfx.wav")`):

```tsx
import { Sequence, audio, Audio, staticFile, useAssets, type SoundHandle } from "@anonmotion/core";
import { interpolate } from "@anonmotion/animation";

const res = useAssets<{ bgm: SoundHandle }>();

// Full-composition soundtrack with click-free fade-in / fade-out envelope
audio(res.bgm, {
  volume: (frame) => interpolate(frame, [0, 15, 135, 150], [0, 0.9, 0.9, 0]),
});

// Sequence-scoped SFX: starts at frame 45 and stops at frame 90
<Sequence from={45} durationInFrames={45}>
  <Audio src={staticFile("assets/hit.wav")} volume={0.8} trimBefore={0} playbackRate={1.0} />
  <HeroReveal />
</Sequence>
```

- Consecutive frames interpolate `volume` linearly sample-by-sample, so
  per-frame envelope functions produce smooth, click-free fades.
- Trimming accepts frame units (`trimBefore`/`startFrom`, `trimAfter`/`endAt`)
  or time units (`startSeconds`/`startMs`, `endSeconds`), plus `playbackRate`
  and `loop`.
- `<Video>` clips with audio automatically emit synchronized `audio()` cues
  unless `muted` is set on `<Video>` or `noAudio: true` on `assets.video()`.
- **Auto-ducking / sidechain carving**: tag narration or `<Video>` clips with
  `bus="voice"` and pass `duck="voice"` or
  `duck={{ by: "voice", gainDb: -12, attackMs: 60, holdMs: 180, releaseMs: 320, carve: true }}`
  on background music `<Audio>` / `audio()` instead of hand-coding `interpolate()`
  volume keyframes.

## Pass-1 audio pruning hygiene

During video export and Studio soundtrack loading, Pass 1 walks every frame
on a headless VM to collect `audio()` cues. AnonMotion statically tags
imported files that never touch `audio`, `<Audio>`, or `<Video>` as
audio-free and **skips calling their components during Pass 1**.

Keep Pass 1 near-instant:
- **Separate audio triggers from heavy visual modules**: trigger `audio(...)`
  in `index.tsx` or a tiny `sfx.tsx` module instead of inside a heavy visual
  scene file.
- **Keep procedural drawing inside lazy callbacks**: `<Canvas draw={...}>`
  and `<PixelCanvas pixels={() => ...}>` are never executed during Pass 1.
  Never allocate huge pixel arrays or geometry at the top level of a module
  that also calls `audio()`.
- **Do not pass functions/callbacks into audio-free components** if you want
  Pass 1 to skip them (props containing callables conservatively disable
  skipping for that component call).

## Audio-reactive visualization (`@anonmotion/media-utils`)

```tsx
import { getAudioData, visualizeAudio, visualizeAudioWaveform, createSmoothSvgPath } from "@anonmotion/media-utils";

// In setup(assets):
const bgm = assets.sound("./music.mp3");
return { bgm, audioData: getAudioData(bgm) };

// Inside your component:
const res = useAssets<{ audioData: any }>();
const f = useFrame();
const spectrum = visualizeAudio({
  audioData: res.audioData,
  frame: f.index,
  fps: f.fps,
  numberOfSamples: 32, // must be a power of 2
  smoothing: true,
  minDb: -100,
  maxDb: -30,
});
const wave = visualizeAudioWaveform({
  audioData: res.audioData,
  frame: f.index,
  fps: f.fps,
  numberOfSamples: 64,
  windowInSeconds: 1 / f.fps,
  signed: true,
});
```

## Quick audio verification

Test the mix without paying for GPU video rendering by exporting `.wav`
(pure Go, zero FFmpeg needed) or `.mp3`:

```sh
anonmotion render -o out/check.wav path/to/index.tsx
anonmotion render -frames 30-120 -o out/slice.wav path/to/index.tsx
```

## Done when

- All sound decoding and `assets.track` synthesis happens in `setup(assets)`,
  aligned to the same `cues.json` timestamps as visual cuts.
- Heavy visual scene modules do not import/call `audio()` so Pass-1 pruning
  skips them cleanly.
- Fade-ins/fade-outs use per-frame `volume` envelopes or `t.mute(...)` so
  there are no abrupt boundary clicks.
