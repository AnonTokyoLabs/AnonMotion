# Audio

AnonMotion includes a built-in 48 kHz stereo procedural audio synthesizer,
pure-Go WAV/audio mixing, FFT spectrum and waveform analysis, and automatic
Pass-1 audio pruning during video export.

## Loading and synthesizing sounds in `setup(assets)`

All sounds are created or decoded once during `setup(assets)` and returned as
immutable `SoundHandle` values:

```tsx
import {
  Composition,
  useAssets,
  audio,
  type SoundHandle,
} from "@anonmotion/core";

function ScoredFilm() {
  const res = useAssets<{ bgm: SoundHandle; chime: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <MainScene chime={res.chime} />;
}

export default () => (
  <Composition
    id="scored-film"
    component={ScoredFilm}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={180}
    setup={(assets) => {
      const foley = assets.sound("./assets/whoosh.wav");
      const chime = assets.pluck({ freq: 523.25, duration: 0.5, gain: 0.28 });

      const bgm = assets.track(6.0, (t) => {
        t.chord(0.0, [261.63, 329.63, 392.0], { wave: "sine", duration: 2.4, gain: 0.16 });
        t.kick(0.0, 0.45);
        t.hat(0.25, 0.14);
        t.snare(0.5, 0.35, true);
        t.whoosh(1.8, 0.35, 0.22);
        t.sample(2.0, foley, { gain: 0.7, rate: 1.0, pan: -0.2 });
        t.sparkle(3.0, 0.22);
        t.mute(5.5, 0.5);
      });

      return { bgm, chime };
    }}
  />
);
```

### External audio files (`assets.sound`)

`assets.sound(pathOrUrl)` loads a local path (resolved relative to the entry
file) or an `http://` / `https://` URL (cached on disk). WAV, MP3, and Ogg
Vorbis decode natively in pure Go; other container/codec formats fall back to
`ffmpeg` (`48 kHz` stereo PCM) if `ffmpeg` is on `PATH`.

### Procedural pluck (`assets.pluck`)

`assets.pluck(opts?)` generates a single percussive mono 48 kHz pluck tone.
Accepts a frequency number or `{ freq?: number; duration?: number; gain?: number }`
(defaults: `440 Hz`, `0.5 s`, `0.28`).

### Procedural 48 kHz stereo track builder (`assets.track`)

`assets.track(durationSec, (t) => ...)` runs the callback once during `setup`
and mixes all synthesized events and sampled clips into a normalized 48 kHz
stereo `SoundHandle`.

| Method | Signature | Description |
|---|---|---|
| `t.note` | `(timeSec, { wave?, freq?, freqEnd?, duration?, gain?, attack?, pan?, duty?, env? })` | General oscillator: `wave` is `"sine"`, `"triangle"`, `"square"`, `"pulse"`, `"saw"`, or `"noise"`; optional pitch sweep to `freqEnd`, stereo `pan` (`-1..1`), pulse `duty` (`0..1`), and envelope `"decay"` or `"sustain"`. |
| `t.chord` | `(timeSec, freqs, { wave?, duration?, gain?, attack? })` | Layered polyphonic chord across an array of frequencies in Hz. |
| `t.kick` | `(timeSec, gain?)` | Synthesized punchy kick drum. |
| `t.snare` | `(timeSec, gain?, gated?)` | Synthesized snare (set `gated: true` for 80s gated reverb tail). |
| `t.hat` | `(timeSec, gain?, open?)` | Closed or open hi-hat. |
| `t.whoosh` | `(timeSec, duration?, gain?)` | Filtered noise transition whoosh. |
| `t.pop` | `(timeSec, freq?, gain?)` | UI pop / bubble accent. |
| `t.boing` | `(timeSec, freq?, gain?)` | Elastic pitch-bent boing. |
| `t.click` | `(timeSec, freq?, gain?)` | Crisp mechanical tick / shutter click. |
| `t.sparkle` | `(timeSec, gain?)` | Shimmering arpeggiated high-frequency sparkle. |
| `t.sample` | `(timeSec, sound, { gain?, rate?, startSec?, durationSec?, pan? })` | Mixes an existing `SoundHandle` (such as a WAV foley recording) into the track at `timeSec` with resampling and panning. |
| `t.mute` | `(timeSec, durationSec)` | Silences the track buffer across `[timeSec, timeSec + durationSec)`. |

Do not save or call the `TrackBuilder` (`t`) after the `assets.track` callback
returns; the builder expires immediately when the callback finishes.

## Playing audio in components

Use either the `audio()` function or the `<Audio>` component (both from
`@anonmotion/core`, `<Audio>` also re-exported from `@anonmotion/ui`). Both
accept either a preloaded `SoundHandle` from `setup(assets)` or a string
path / URL (such as `staticFile("sfx.wav")`):

```tsx
import { Sequence, audio, Audio, staticFile } from "@anonmotion/core";
import { interpolate } from "@anonmotion/animation";

// Imperative call inside a component
audio(res.bgm, {
  volume: (frame) => interpolate(frame, [0, 15, 160, 180], [0, 0.9, 0.9, 0]),
});

// Declarative component scoped to a <Sequence> (handle or string path)
<Sequence from={30} durationInFrames={45}>
  <Audio src={staticFile("assets/whoosh.wav")} volume={0.8} playbackRate={1.1} />
  <TitleCard />
</Sequence>
```

Audio cues inherit the origin frame of their enclosing `<Sequence>` or
`<Series.Sequence>`: calling `audio(res.sfx)` inside `<Sequence from={30}>`
starts playback at frame `30` of the composition and stops when the sequence
ends.

### `AudioPlayOptions`

| Option | Type | Default | Description |
|---|---|---|---|
| `volume` | `number \| ((frame: number) => number)` | `1` | Static gain or per-frame envelope function receiving the local frame index. Consecutive frames interpolate volume smoothly sample-by-sample to prevent clicks. |
| `muted` | `boolean` | `false` | Silences the cue. |
| `trimBefore` / `startFrom` | `number` | `0` | Start offset into the source sound in frames. |
| `trimAfter` / `endAt` | `number` | full length | End offset into the source sound in frames. |
| `startSeconds` / `startMs` | `number` | `0` | Start offset into the source sound in seconds or milliseconds. |
| `endSeconds` | `number` | full length | End offset into the source sound in seconds. |
| `playbackRate` | `number` | `1` | Speed/pitch multiplier (linear resampling). |
| `loop` | `boolean` | `false` | Loops the trimmed `[start, end)` region while mounted. |
| `bus` | `string` | `""` | Named audio bus this cue feeds for sidechain routing (e.g. `"voice"`, `"sfx"`). |
| `duck` | `string \| string[] \| AudioDuckOptions` | none | Automatically attenuates (and optionally spectrally carves) this track whenever the referenced bus(es) have audio signal above threshold. |

`<Video>` clips with embedded audio tracks automatically emit matching
`audio()` cues unless `muted` is set on `<Video>` or `noAudio: true` /
`muted: true` is passed to `assets.video()`. Both `bus` and `duck` work
directly on `<Video>` as well (e.g. `<Video src={talkingHead} bus="voice" />`).

## Sidechain auto-ducking and spectral carving

Tag narration, dialogue, or talking-head tracks with a named `bus` and pass
`duck` to background music so music smoothly dips during speech and recovers
during pauses — with zero manual `interpolate()` keyframes:

```tsx
import { Sequence, Audio } from "@anonmotion/core";
import { Video } from "@anonmotion/ui";

// Feed the "voice" bus from one or more <Audio> / <Video> clips:
<Sequence from={30} durationInFrames={150}>
  <Audio src={res.voiceover} bus="voice" />
</Sequence>
<Video src={res.speaker} bus="voice" />

// Shorthand: duck music with broadcast defaults whenever "voice" is active
<Audio src={res.bgm} volume={0.85} duck="voice" />

// Full options with lookahead, hold, and vocal-presence spectral carving:
<Audio
  src={res.bgm}
  volume={0.85}
  duck={{
    by: ["voice", "sfx"],
    gainDb: -12,        // or linear `gain: 0.25`
    thresholdDb: -32,
    kneeDb: 6,
    attackMs: 60,
    holdMs: 180,
    releaseMs: 320,
    lookaheadMs: 25,
    carve: true,        // or { freqHz: 2200, q: 0.85, gainDb: -6 }
  }}
/>
```

### `AudioDuckOptions`

| Option | Type | Default | Description |
|---|---|---|---|
| `by` | `string \| string[]` | required | Sidechain bus name(s) whose summed signal drives ducking. |
| `gain` | `number` | `0.25` | Target linear gain multiplier in `[0, 1]` while fully ducked. |
| `gainDb` | `number` | unset | Target attenuation in dB (e.g. `-12`); overrides `gain` when set. |
| `thresholdDb` | `number` | `-32` | Sidechain RMS detector threshold in dBFS. |
| `kneeDb` | `number` | `6` | Soft-knee transition width in dB around `thresholdDb`. |
| `attackMs` | `number` | `60` | Exponential fade-down time constant in milliseconds. |
| `holdMs` | `number` | `180` | Hold duration in milliseconds across brief pauses between words. |
| `releaseMs` | `number` | `320` | Exponential recovery time constant in milliseconds. |
| `lookaheadMs` | `number` | `25` | Lookahead window in milliseconds so music begins dipping just before speech starts. |
| `carve` | `boolean \| { freqHz?, q?, gainDb? }` | `false` | Dynamic peaking-EQ notch centered in the vocal presence band (`2200 Hz`, `Q=0.85`, `-6 dB`) blended proportionally with ducking depth. |

You can also apply sidechain ducking functionally to preloaded handles inside
`setup(assets)` using `assets.duck(target, sidechain, opts?)`:

```tsx
const duckedBgm = assets.duck(bgm, voice, {
  gainDb: -12,
  carve: { freqHz: 2400, q: 0.9, gainDb: -6 },
});
```

## Audio-pass pruning (Pass 1)

During video rendering and Studio soundtrack mixing, AnonMotion evaluates the
composition in two passes:

- **Pass 1 (audio collection)**: walks every frame in `[from, to)` on a
  headless VM with no GPU context, recording `audio()` cues to mix the
  48 kHz stereo soundtrack.
- **Pass 2 (visual rendering)**: mounts elements and renders frames on the
  GPU while streaming them to the video encoder.

At load time, AnonMotion's loader performs static reachability analysis over
your module graph. Any imported file that never calls `audio`, `<Audio>`, or
`<Video>` (directly or transitively) is tagged as audio-free, so Pass 1 skips
calling those pure-visual components completely. Likewise, lazy callbacks on
`<Canvas draw={...}>` and `<PixelCanvas pixels={...}>` are never executed
during Pass 1.

To keep Pass 1 instant:

- Separate heavy visual scene modules from soundtrack/SFX trigger modules.
- Put procedural drawing inside `<Canvas draw={...}>` or
  `<PixelCanvas pixels={() => ...}>` instead of computing pixel arrays at the
  top level of a component that also calls `audio()`.

## Audio visualization (`@anonmotion/media-utils`)

Inspect audio metadata and drive audio-reactive motion graphics using pure-Go
Radix-2 FFT and waveform analysis:

```tsx
import {
  getAudioData,
  visualizeAudio,
  visualizeAudioWaveform,
  createSmoothSvgPath,
} from "@anonmotion/media-utils";

// In setup(assets):
const bgm = assets.sound("./music.mp3");
const audioData = getAudioData(bgm);

// Inside your component:
const res = useAssets<{ audioData: any }>();
const f = useFrame();
const bars = visualizeAudio({
  audioData: res.audioData,
  frame: f.index,
  fps: f.fps,
  numberOfSamples: 32, // power of 2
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

- `getAudioData(src)` accepts a `SoundHandle` (or path string) and returns
  `{ id, sampleRate, channelCount, sampleCount, durationInSeconds, sound }`.
- `visualizeAudio` returns `numberOfSamples` normalized magnitudes in
  `[0, 1]` using a pure-Go Radix-2 FFT.
- `visualizeAudioWaveform` returns peak amplitudes across the window
  (`[-1, 1]` when `signed: true`, `[0, 1]` otherwise).
- `createSmoothSvgPath({ points, tension? })` converts `{ x, y }[]` points
  into a smooth cubic Bézier SVG path string for `<Path>` or `<Canvas>`.

## Audio-only export

Export the mixed soundtrack without running the GPU renderer by targeting
`.wav` or `.mp3`:

```sh
# Pure-Go 48 kHz stereo 16-bit RIFF WAV (no FFmpeg required)
anonmotion render -o out/soundtrack.wav examples/promo.tsx

# MP3 via FFmpeg libmp3lame
anonmotion render -o out/soundtrack.mp3 examples/promo.tsx

# Slice a specific frame range
anonmotion render -frames 30-150 -o out/clip.wav examples/promo.tsx
```
