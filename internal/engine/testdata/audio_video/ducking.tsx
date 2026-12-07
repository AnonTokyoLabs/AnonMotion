import { Composition, Sequence, Audio, audio, useAssets, type SoundHandle } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

type Props = {
  mode: "shorthand" | "options" | "carve" | "chained" | "assets_duck";
};

function DuckScene({ mode }: Props) {
  const res = useAssets<{
    bgm: SoundHandle;
    midBgm: SoundHandle;
    voice: SoundHandle;
    sfx: SoundHandle;
    duckedBgm: SoundHandle;
  }>();

  if (mode === "assets_duck") {
    return (
      <Box fill background="#0f172a">
        <Audio src={res.duckedBgm} volume={1.0} />
      </Box>
    );
  }

  if (mode === "carve") {
    // Pure spectral carving (gain: 1.0, carve -12 dB at 2200 Hz) on a 2200 Hz tone.
    return (
      <Box fill background="#0f172a">
        <Audio
          src={res.midBgm}
          volume={1.0}
          duck={{
            by: "voice",
            gain: 1.0,
            thresholdDb: -34,
            attackMs: 15,
            holdMs: 30,
            releaseMs: 30,
            lookaheadMs: 10,
            carve: { freqHz: 2200, q: 1.0, gainDb: -12 },
          }}
        />
        <Sequence from={20} durationInFrames={20}>
          <Audio src={res.voice} bus="voice" volume={0.08} />
        </Sequence>
      </Box>
    );
  }

  if (mode === "chained") {
    // Voice ducks SFX; both voice and SFX duck BGM.
    audio(res.bgm, {
      volume: 1.0,
      duck: {
        by: ["voice", "sfx"],
        gain: 0.15,
        thresholdDb: -34,
        attackMs: 15,
        holdMs: 20,
        releaseMs: 30,
        lookaheadMs: 10,
      },
    });
    return (
      <Box fill background="#0f172a">
        <Sequence from={15} durationInFrames={15}>
          <Audio src={res.voice} bus="voice" volume={0.08} />
        </Sequence>
        <Sequence from={40} durationInFrames={15}>
          <Audio
            src={res.sfx}
            bus="sfx"
            volume={0.08}
            duck={{ by: "voice", gain: 0.2 }}
          />
        </Sequence>
      </Box>
    );
  }

  return (
    <Box fill background="#0f172a">
      {mode === "shorthand" ? (
        <Audio src={res.bgm} volume={1.0} duck="voice" />
      ) : (
        <Audio
          src={res.bgm}
          volume={1.0}
          duck={{
            by: "voice",
            gainDb: -14,
            thresholdDb: -34,
            attackMs: 20,
            holdMs: 40,
            releaseMs: 50,
            lookaheadMs: 10,
            carve: true,
          }}
        />
      )}
      <Sequence from={20} durationInFrames={20}>
        <Audio src={res.voice} bus="voice" volume={0.08} />
      </Sequence>
    </Box>
  );
}

export default () => (
  <Composition
    id="audio-ducking-test"
    component={DuckScene}
    width={160}
    height={90}
    fps={30}
    durationInFrames={70}
    defaultProps={{ mode: "shorthand" as Props["mode"] }}
    setup={(assets) => {
      const bgm = assets.track(2.5, (t) => {
        t.note(0, { wave: "sine", freq: 440, duration: 2.5, gain: 0.8, env: "sustain" });
      });
      const midBgm = assets.track(2.5, (t) => {
        t.note(0, { wave: "sine", freq: 2200, duration: 2.5, gain: 0.8, env: "sustain" });
      });
      const voice = assets.track(1.0, (t) => {
        t.note(0, { wave: "sine", freq: 300, duration: 1.0, gain: 0.9, env: "sustain" });
      });
      const sfx = assets.track(1.0, (t) => {
        t.note(0, { wave: "sine", freq: 660, duration: 1.0, gain: 0.9, env: "sustain" });
      });
      const voicePlaced = assets.track(2.5, (t) => {
        t.note(0.7, { wave: "sine", freq: 300, duration: 0.7, gain: 0.6, env: "sustain" });
      });
      const duckedBgm = assets.duck(bgm, voicePlaced, {
        gain: 0.2,
        thresholdDb: -30,
        attackMs: 20,
        holdMs: 40,
        releaseMs: 50,
        lookaheadMs: 10,
      });
      return { bgm, midBgm, voice, sfx, duckedBgm };
    }}
  />
);
