// AnonMotion promo — 手书 (tegaki) MV in the style of MyGO!!!!!「影色舞 / Silhouette Dance」.
// BGM: MyGO!!!!! - 影色舞 (first 89 s, cut on the band stop at bar 60).
// Every frame, effect, caption and sound cue in this film is rendered by AnonMotion itself.
import { defineComposition, useFrame, Layer, Sequence, audio } from "@anonmotion/core";
import { lightLeak, noise, vignette, chromaticAberration, glow } from "@anonmotion/effects";
import { defineShader, t as T, vec3, vec4, sin, cos, atan2, length, mix, smoothstep, rectSize } from "@anonmotion/shader";
import { W, H, FPS, DURATION, SCENES, fr, barT, beatT, beatPulse, STOP1, STOP2, END_SEC } from "./timing";
import { Captions, Flash, type Res } from "./ui";
import { OpenScene, TitleScene, PipelineScene, CompareScene, GpuScene } from "./scenes1";
import { TiersScene, EffectsScene, MotionScene } from "./scenes2";
import { SpeedScene, AudioScene, StudioScene, FinaleScene } from "./scenes3";
import { clamp } from "./sketch";

// Custom shader demo: a fragment shader written in TypeScript, compiled natively on GPU.
const ANON_SHADER = defineShader({
  uniforms: { Time: T.float, Beat: T.float },
  fragment(pos, u) {
    const sz = rectSize();
    const uv = (pos - sz * 0.5) / sz.y;
    const r = length(uv);
    const a = atan2(uv.y, uv.x);
    const rings = sin(r * 38.0 - u.Time * 6.0 + sin(a * 6.0) * 1.4);
    const petals = cos(a * 5.0 + u.Time * 1.5);
    const m = smoothstep(0.0, 0.12, rings * 0.5 + petals * 0.35);
    const pink = vec3(1.0, 0.55, 0.75);
    const mint = vec3(0.5, 0.95, 0.85);
    const night = vec3(0.04, 0.03, 0.14);
    const tint = mix(pink, mint, 0.5 + 0.5 * sin(a * 3.0 + u.Time));
    const col = mix(night, tint, m * smoothstep(0.75, 0.05, r));
    return vec4(col + vec3(u.Beat * 0.18), 1.0);
  },
});

const SCENE_COMPONENTS: Record<string, any> = {
  open: OpenScene, title: TitleScene, pipeline: PipelineScene, compare: CompareScene, gpu: GpuScene,
  tiers: TiersScene, effects: EffectsScene, motion: MotionScene,
  speed: SpeedScene, audio: AudioScene, studio: StudioScene, finale: FinaleScene,
};

// MV-style hard cuts: white hits on the big downbeats, black frames on stops.
const WHITE_HITS = [barT(4), barT(18), barT(36), barT(40), barT(56)];
const BLACK_CUTS: [number, number][] = [[STOP1 + 0.2, barT(12)], [barT(27) - 0.08, barT(27) + 0.02]];

export default defineComposition({
  id: "anon-promo",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: DURATION,
  scale: 1,
  dark: true,
  background: "#0B0A26",

  setup(assets) {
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
      shader: assets.shader(ANON_SHADER),
    };
  },

  render(_props, R: any) {
    const f = useFrame();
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
      <Layer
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
            <Sequence key={s.id} from={a} duration={d}>
              <C R={res} from={a} shader={R.shader} />
            </Sequence>
          );
        })}
        <Captions F={res.F} />
        <Flash color="#FFFFFF" alpha={white * 0.85} />
        <Flash color="#000000" alpha={black} />
      </Layer>
    );
  },
});
