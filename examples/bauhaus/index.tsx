import { defineComposition, useFrame, audio } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import type { ShaderHandle } from "@anonmotion/core";
import { W, H, FPS, PAPER, registration, renderBauhausFrame } from "./plates";
import { bauhausPressShaderSrc } from "./shader";
import { buildBauhausAudio } from "./audio";

function BauhausFilm({ pressShader }: { pressShader: ShaderHandle }) {
  const f = useFrame();
  const [, dens] = registration(f.seconds);
  return (
    <Canvas
      fill
      mode="2d"
      effect={{ shader: pressShader, Time: f.seconds, Dens: dens }}
      draw={(ctx) => {
        renderBauhausFrame(ctx, f.seconds);
      }}
    />
  );
}

export const bauhausComp = defineComposition({
  id: "bauhaus",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: false,
  background: PAPER,
  motionBlur: { samples: 6, shutter: 0.5 },
  setup(assets) {
    return {
      bgm: buildBauhausAudio(assets),
      pressShader: assets.shader(bauhausPressShaderSrc),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <BauhausFilm pressShader={res.pressShader} />;
  },
});

export default bauhausComp;
