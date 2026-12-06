import { defineComposition, useFrame, Layer, audio, type ShaderHandle } from "@anonmotion/core";
import { ShaderFill, Canvas } from "@anonmotion/ui";
import { glow, vignette, noise } from "@anonmotion/effects";
import {
  W,
  H,
  FPS,
  F,
  CARDS,
  lerp,
  camera,
  camO,
  project,
  cardState,
  lensState,
  packAuroraUniforms,
  packLensUniforms,
} from "./scene";
import { AURORA_BG_SHADER, CARD_GLASS_SHADER, LENS_GLASS_SHADER } from "./shaders";
import { drawCardUI } from "./cards";
import { drawAuroraWordmark } from "./wordmark";
import { buildAuroraAudio } from "./audio";

function AuroraGlassFilm({
  auroraShader,
  cardShader,
  lensShader,
}: {
  auroraShader: ShaderHandle;
  cardShader: ShaderHandle;
  lensShader: ShaderHandle;
}) {
  const f = useFrame();
  const t = f.seconds;
  const cam = camera(t);
  const O = camO(cam);
  const lens = lensState(t);
  const states = CARDS.map((c) => ({ c, s: cardState(c, t, lens) }));
  const auroraU = packAuroraUniforms(t, cam, O, states);
  const visibleCards = states
    .filter(({ s }) => s.op > 0.001)
    .sort((a, b) => b.s.C[2] - a.s.C[2]); // back to front

  return (
    <Layer
      effects={[
        glow({ radius: 24, intensity: 0.22, threshold: 0.62 }),
        vignette({ amount: 0.18, radius: 0.45, softness: 0.65 }),
        noise({ amount: 0.06, seed: f.index }),
      ]}
    >
      {/* Pass 1: Aurora light field + silk curtains + bokeh motes + perspective card drop shadows */}
      <ShaderFill fill shader={auroraShader} uniforms={auroraU} />

      {/* Pass 2: Wordmark + tagline (BEHIND the glass cards so parting panes genuinely frost them) */}
      <Canvas
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        mode="2d"
        draw={(ctx) => {
          drawAuroraWordmark(ctx, t);
        }}
      />

      {/* Pass 3: Perspective frosted glass cards (back to front), each with true GPU backdropBlur + UI */}
      {visibleCards.map(({ c, s }) => {
        const projScale = project(s.C, O)[2];
        const blurPx = s.thin > 0 ? lerp(24, 8, s.thin) : 24;
        const cardU = {
          Res: [W, H],
          CamO: [O[0], O[1], O[2], 0],
          Focal: F,
          C: [s.C[0], s.C[1], s.C[2], 0],
          U: [s.U[0], s.U[1], s.U[2], 0],
          V: [s.V[0], s.V[1], s.V[2], 0],
          N: [s.N[0], s.N[1], s.N[2], 0],
          Half: [c.w / 2, c.h / 2],
          Rad: c.r,
          Opacity: s.op,
          Frost: s.frost,
          Defocus: s.defocus,
          Light: [-0.55, -0.83],
          Sheen: s.sheen,
          Glint: [s.glint[0], s.glint[1]],
          Edge: s.edge,
          Catch: [s.catchL[0], s.catchL[1]],
          ProjScale: projScale,
          BlurPx: blurPx,
        };
        return (
          <>
            <ShaderFill
              key={`glass-${c.id}`}
              absolute
              top={0}
              left={0}
              right={0}
              bottom={0}
              shader={cardShader}
              uniforms={cardU}
            />
            <Canvas
              key={`ui-${c.id}`}
              absolute
              top={0}
              left={0}
              right={0}
              bottom={0}
              mode="2d"
              draw={(ctx) => {
                drawCardUI(ctx, c, s, O, t);
              }}
            />
          </>
        );
      })}

      {/* Pass 4: Liquid Glass refractive lens (metaball knob -> gold magnifier -> glass ring "o") */}
      {lens.on > 0 ? (
        <ShaderFill
          absolute
          top={0}
          left={0}
          right={0}
          bottom={0}
          shader={lensShader}
          uniforms={packLensUniforms(t, lens)}
        />
      ) : null}
    </Layer>
  );
}

export const auroraGlassComp = defineComposition({
  id: "aurora-glass",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: "#040312",
  setup(assets) {
    return {
      bgm: buildAuroraAudio(assets),
      auroraShader: assets.shader(AURORA_BG_SHADER),
      cardShader: assets.shader(CARD_GLASS_SHADER),
      lensShader: assets.shader(LENS_GLASS_SHADER),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return (
      <AuroraGlassFilm
        auroraShader={res.auroraShader}
        cardShader={res.cardShader}
        lensShader={res.lensShader}
      />
    );
  },
});

export default auroraGlassComp;
