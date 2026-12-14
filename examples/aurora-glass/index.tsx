import { Composition, useAssets, useFrame, AbsoluteFill, audio, type SoundHandle } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { ShaderFill } from "@anonmotion/shader";
import { glow, vignette, noise } from "@anonmotion/effects";

import {
  W, H, FPS, CARDS, camera, camO,
  cardState, lensState, packAuroraUniforms, packCardUniforms, packLensUniforms,
} from "./scene";
import { auroraBgShader, cardGlassShader, lensGlassShader } from "./shaders";
import { drawCardUI } from "./cards";
import { drawAuroraWordmark } from "./wordmark";
import { buildAuroraAudio } from "./audio";

function AuroraGlassFilm() {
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
    <AbsoluteFill
      effects={[
        glow({ radius: 24, intensity: 0.22, threshold: 0.62 }),
        vignette({ amount: 0.18, radius: 0.45, softness: 0.65 }),
        noise({ amount: 0.06, seed: f.index }),
      ]}
    >
      {/* Pass 1: Aurora light field + silk curtains + bokeh motes + perspective card drop shadows */}
      <ShaderFill fill shader={auroraBgShader(auroraU)} />

      {/* Pass 2: Wordmark + tagline (BEHIND the glass cards so parting panes genuinely frost them) */}
      <Canvas
        absolute top={0} left={0} right={0} bottom={0}
        mode="2d"
        draw={(ctx) => {
          drawAuroraWordmark(ctx, t);
        }}
      />

      {/* Pass 3: Perspective frosted glass cards (back to front), each with true GPU backdrop + UI */}
      {visibleCards.map(({ c, s }) => (
        <>
          <ShaderFill
            key={`glass-${c.id}`}
            absolute top={0} left={0} right={0} bottom={0}
            shader={cardGlassShader(packCardUniforms(c, s, O))}
          />
          <Canvas
            key={`ui-${c.id}`}
            absolute top={0} left={0} right={0} bottom={0}
            mode="2d"
            draw={(ctx) => {
              drawCardUI(ctx, c, s, O, t);
            }}
          />
        </>
      ))}

      {/* Pass 4: Liquid Glass refractive lens (metaball knob -> gold magnifier -> glass ring "o") */}
      {lens.on > 0 ? (
        <ShaderFill
          absolute top={0} left={0} right={0} bottom={0}
          shader={lensGlassShader(packLensUniforms(t, lens))}
        />
      ) : null}
    </AbsoluteFill>
  );
}

export function AuroraGlass() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <AuroraGlassFilm />;
}

export default () => (
  <Composition
    id="aurora-glass"
    component={AuroraGlass}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={true}
    background="#040312"
    setup={(assets) => ({
      bgm: buildAuroraAudio(assets),
    })}
  />
);
