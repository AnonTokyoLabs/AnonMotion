import { Composition, useAssets, useFrame, AbsoluteFill, audio, type ImageHandle, type SoundHandle } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { ShaderFill } from "@anonmotion/shader";
import { glow } from "@anonmotion/effects";

import { W, H, FPS, liquidFilmState, packLiquidUniforms } from "./scene";
import { liquidSceneShader } from "./shaders";
import { drawLiquidType } from "./type";
import { buildLiquidAudio } from "./audio";

function LiquidFilm({
  sdfDRO,
  sdfP,
}: {
  sdfDRO: ImageHandle;
  sdfP: ImageHandle;
}) {
  const f = useFrame();
  const S = liquidFilmState(f.seconds);
  const uniforms = packLiquidUniforms(S);

  return (
    <AbsoluteFill>
      <ShaderFill
        fill
        shader={liquidSceneShader(sdfDRO, sdfP, uniforms)}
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
    </AbsoluteFill>
  );
}

export function Liquid() {
  const res = useAssets<{ bgm: SoundHandle; sdfDRO: ImageHandle; sdfP: ImageHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <LiquidFilm sdfDRO={res.sdfDRO} sdfP={res.sdfP} />;
}

export default () => (
  <Composition
    id="liquid"
    component={Liquid}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={true}
    background="#120417"
    setup={(assets) => ({
      bgm: buildLiquidAudio(assets),
      sdfDRO: assets.image("./liquid/assets/drop_sdf_dro.png"),
      sdfP: assets.image("./liquid/assets/drop_sdf_p.png"),
    })}
  />
);
