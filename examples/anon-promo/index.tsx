// AnonMotion promo — 手书 (tegaki) MV in the style of MyGO!!!!!「影色舞 / Silhouette Dance」.
// BGM: MyGO!!!!! - 影色舞 (first 89 s, cut on the band stop at bar 60).
// Every frame, effect, caption and sound cue in this film is rendered by AnonMotion itself.
import { Composition, useAssets, useFrame, AbsoluteFill, Sequence, audio } from "anonmotion";
import { lightLeak, noise, vignette, chromaticAberration, glow } from "@anonmotion/effects";
import { W, H, FPS, DURATION, SCENES, fr, barT, beatT, beatPulse, STOP1, STOP2, END_SEC } from "./timing";
import { Captions, Flash, type Res } from "./ui";
import { OpenScene, TitleScene, PipelineScene, CompareScene, GpuScene } from "./scenes1";
import { TiersScene, EffectsScene, MotionScene } from "./scenes2";
import { SpeedScene, AudioScene, StudioScene, FinaleScene } from "./scenes3";
import { clamp } from "./sketch";

const SCENE_COMPONENTS: Record<string, any> = {
  open: OpenScene, title: TitleScene, pipeline: PipelineScene, compare: CompareScene, gpu: GpuScene,
  tiers: TiersScene, effects: EffectsScene, motion: MotionScene,
  speed: SpeedScene, audio: AudioScene, studio: StudioScene, finale: FinaleScene,
};

// MV-style hard cuts: white hits on the big downbeats, black frames on stops.
const WHITE_HITS = [barT(4), barT(18), barT(36), barT(40), barT(56)];
const BLACK_CUTS: [number, number][] = [[STOP1 + 0.2, barT(12)], [barT(27) - 0.08, barT(27) + 0.02]];

export function AnonPromo() {
  const f = useFrame();
  const R = useAssets<any>();
  const t = f.exact / FPS;
  // Fade the song out over the last bar so it is silent by the band stop (88.98 s):
  // the next verse that starts right after the stop never becomes audible.
  const fadeA = fr(barT(59)), fadeB = fr(STOP2);
  audio(R.bgm, {
    volume: (fi: number) => {
      if (fi <= fadeA) return 1;
      if (fi >= fadeB) return 0.0001; // (a literal 0 is treated as "unset" by the volume curve)
      const u = (fi - fadeA) / (fadeB - fadeA);
      return Math.max(0.0001, 0.5 + 0.5 * Math.cos(Math.PI * u));
    },
  });
  audio(R.sfx, { volume: 0.8 });

  const white = WHITE_HITS.reduce((a, h) => Math.max(a, t >= h ? clamp(1 - (t - h) / 0.22) : 0), 0);
  const black = BLACK_CUTS.some(([a, b]) => t >= a && t < b) ? 1 : 0;
  const pulse = beatPulse(t, 7);
  const res = R as Res;

  return (
    <AbsoluteFill
      effects={[
        glow({ radius: 16, intensity: 0.35, threshold: 0.78 }),
        lightLeak({ time: t * 0.6, intensity: 0.2, seed: 3 }),
        chromaticAberration({ intensity: 2.5 + pulse * 2.5 }),
        noise({ amount: 0.075, seed: Math.floor(t * 12) }),
        vignette({ amount: 0.6, radius: 0.42, softness: 0.65, color: "#05041A" }),
      ]}
    >
      {SCENES.map((s) => {
        const C = SCENE_COMPONENTS[s.id];
        const a = fr(s.from), d = Math.max(1, fr(s.to) - a);
        return (
          <Sequence key={s.id} name={s.id} from={a} duration={d}>
            <C R={res} from={a} />
          </Sequence>
        );
      })}
      <Captions F={res.F} />
      <Flash color="#FFFFFF" alpha={white * 0.85} />
      <Flash color="#000000" alpha={black} />
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="anon-promo"
    component={AnonPromo}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={DURATION}
    scale={1}
    dark={true}
    background="#0B0A26"
    setup={(assets) => {
      const img = (n: string) => assets.image(`./assets/${n}.png`);
      return {
        F: {
          title: assets.googleFont("ZCOOL QingKe HuangYou"),
          sub: assets.googleFont("Saira", { weight: 600, italic: true }),
          body: assets.googleFont("Zen Maru Gothic", 500),
          bold: assets.googleFont("Zen Maru Gothic", 700),
          mono: assets.googleFont("JetBrains Mono", 500),
          hand: assets.googleFont("Klee One", 600),
        },
        I: {
          hero: img("anon_hero"), play: img("anon_play"), face: img("anon_face"), jump: img("anon_jump"),
          hand: img("anon_hand"), back: img("anon_back"), lookback: img("anon_lookback"), tired: img("anon_tired"),
          laptop: img("anon_laptop"), guitar: img("guitar"),
        },
        bgm: assets.sound("./assets/kageiromai.mp3"),
        // a few synthesized accents (whooshes / sparkles) mixed under the song — the built-in synth at work
        sfx: assets.track(END_SEC, (tr) => {
          for (const s of [barT(4), barT(18), barT(36), barT(56)]) tr.whoosh(s - 0.35, 0.4, 0.18);
          for (let i = 0; i < 4; i++) tr.pop(beatT(28 + i), 880 + i * 110, 0.06);
          tr.sparkle(barT(57), 0.12);
          tr.sparkle(STOP2 + 0.15, 0.1);
        }),
      };
    }}
  />
);
