# Audio in AnonMotion

AnonMotion mixes a deterministic **48 kHz stereo** soundtrack in Pass 1 before
rendering video frames in Pass 2, and plays the same mixed soundtrack in sync
inside Studio and `player.Player`.

## Discovering exact audio APIs via CLI

Inspect exact `TrackBuilder`, `AssetsLoader`, `AudioPlayOptions`, ducking, and
FFT visualizer signatures live from the virtual stdlib FS:

```sh
anonmotion stdlib anonmotion     # AssetsLoader, TrackBuilder, audio(), Audio, ducking options
anonmotion stdlib media-utils    # getAudioData, visualizeAudio, visualizeAudioWaveform
anonmotion stdlib -search duck   # search specific audio/ducking types
```

## Where the rest is

| Material | Reached for |
|---|---|
| `../SKILL.md` | CLI audio-only WAV export (`anonmotion render -o out/check.wav`) |
| `motion.md` | `<Sequence>` frame shifts that control audio cue start/stop |
| `../../anonmotion-director/SKILL.md` | `setup(assets)` lifecycle and `cues.json` structure |
| `../../anonmotion-director/references/sound.md` | directorial sound spotting, clock ownership, 1-frame-late SFX rule & mix levels |

## Authoring soundtracks in `setup(assets)`

Synthesize (`assets.track`, `assets.pluck`) or decode (`assets.sound`) all
audio once in `setup(assets)` — never inside frame components:

```tsx
import type { AssetsLoader } from "anonmotion";
import cues from "./cues.json";

export function buildSoundtrack(assets: AssetsLoader) {
  const foley = assets.sound("./assets/hit.wav"); // local or HTTP(S) URL
  return assets.track(cues.durationInFrames / cues.fps, (t) => {
    t.chord(0.0, [261.63, 329.63, 392.0], { wave: "sine", duration: 2.2, gain: 0.16 });
    t.kick(0.0, 0.45);
    t.whoosh(cues.cut1 / cues.fps - 0.15, 0.35, 0.22);
    t.sample(cues.cut1 / cues.fps, foley, { gain: 0.75, pan: 0.1 });
    t.mute(cues.durationInFrames / cues.fps - 0.1, 0.1);
  });
}
```

- **Rule that bites**: Never save `t` (`TrackBuilder`) or call it after the
  `assets.track` callback returns — the builder expires immediately and throws.
- Check `anonmotion stdlib anonmotion` for all `TrackBuilder` synthesis methods and
  `assets.duck(...)` options.

## Triggering audio & sidechain ducking in components

Trigger sounds with `audio(sound, opts?)` or `<Audio src={sound} ... />`
(accepting a `SoundHandle` from `useAssets()` or a string path such as
`staticFile("sfx.wav")`):

- **Click-free volume envelopes**: Consecutive frames interpolate `volume`
  linearly sample-by-sample, so per-frame `volume: (frame) => interpolate(...)`
  callbacks produce smooth fades.
- **Trimming & speed**: Supports frame or time trim bounds, `playbackRate`, and
  `loop` (see `AudioPlayOptions` via `anonmotion stdlib anonmotion`).
- **`<Video>` synced audio**: Videos with audio automatically emit synced
  `audio()` cues unless `muted` is set on `<Video>` or `noAudio: true` on
  `assets.video()`.
- **Auto-ducking / sidechain carving**: Tag narration or `<Video>` clips with
  `bus="voice"` and pass `duck="voice"` (or a detailed `duck={{ by: "voice", gainDb: -12, carve: true }}`
  config) on background music instead of hand-coding volume keyframes.

## Pass-1 audio pruning hygiene

During export and Studio loading, Pass 1 walks every frame on a headless VM to
collect `audio()` cues. AnonMotion statically tags imported files that never
touch `audio`, `<Audio>`, or `<Video>` as audio-free and **skips calling their
components during Pass 1**.

Keep Pass 1 near-instant:
- **Separate audio triggers from heavy visual modules**: Call `audio(...)` in
  `index.tsx` or a tiny `sfx.tsx` module instead of inside visual scene files.
- **Keep procedural drawing inside lazy callbacks**: `<Canvas draw={...}>` and
  `<PixelCanvas pixels={() => ...}>` never execute during Pass 1. Never
  allocate large pixel/geometry buffers at the top level of a module that also
  calls `audio()`.
- **Avoid passing function props into audio-free components** if you want Pass
  1 to skip them (callable props conservatively disable pruning for that call).

## Audio-reactive visualization (`@anonmotion/media-utils`)

Decode FFT metadata once in `setup()` (`getAudioData(bgm)`), return it from
`setup()`, and sample `visualizeAudio(...)` / `visualizeAudioWaveform(...)` per
frame inside your component (`numberOfSamples` must be a power of 2). Run
`anonmotion stdlib media-utils` for exact parameter options.

## Quick audio verification

Test the mix without paying for GPU video rendering by exporting `.wav`
(pure Go, zero FFmpeg needed):

```sh
anonmotion render -o out/check.wav path/to/index.tsx
anonmotion render -frames 30-120 -o out/slice.wav path/to/index.tsx
```

## Done when

- All sound decoding and `assets.track` synthesis happens in `setup(assets)`,
  aligned to `cues.json`.
- Heavy visual scene modules do not import/call `audio()` so Pass-1 pruning
  skips them cleanly.
- Fade-ins/fade-outs use per-frame `volume` envelopes or `t.mute(...)` so there
  are no boundary clicks.
