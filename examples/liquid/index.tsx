import { defineComposition, useFrame, Layer, audio, type ShaderHandle, type ImageHandle } from "@anonmotion/core";
import { ShaderFill, Canvas } from "@anonmotion/ui";
import { glow } from "@anonmotion/effects";
import { W, H, FPS, liquidFilmState, packLiquidUniforms } from "./scene";
import { LIQUID_SCENE_SHADER } from "./shaders";
import { drawLiquidType } from "./type";
import { buildLiquidAudio } from "./audio";

function LiquidFilm({
  sceneShader,
  sdfDRO,
  sdfP,
}: {
  sceneShader: ShaderHandle;
  sdfDRO: ImageHandle;
  sdfP: ImageHandle;
}) {
  const f = useFrame();
  const S = liquidFilmState(f.seconds);
  const uniforms = packLiquidUniforms(S);

  return (
    <Layer>
      <ShaderFill
        fill
        shader={sceneShader}
        images={[sdfDRO, sdfP]}
        uniforms={uniforms}
        effects={[
          glow({
            radius: 19.5,
            intensity: S.bloom * 0.55,
            threshold: 0.68,
            enabled: S.bloom > 0.001,
          }),
        ]}
      />
      <Canvas
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        mode="2d"
        draw={(ctx) => {
          drawLiquidType(ctx, S);
        }}
      />
    </Layer>
  );
}

export const liquidComp = defineComposition({
  id: "liquid",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: "#120417",
  setup(assets) {
    return {
      bgm: buildLiquidAudio(assets),
      sceneShader: assets.shader(LIQUID_SCENE_SHADER),
      sdfDRO: assets.image("./liquid/assets/drop_sdf_dro.png"),
      sdfP: assets.image("./liquid/assets/drop_sdf_p.png"),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return (
      <LiquidFilm
        sceneShader={res.sceneShader}
        sdfDRO={res.sdfDRO}
        sdfP={res.sdfP}
      />
    );
  },
});

export default liquidComp;
