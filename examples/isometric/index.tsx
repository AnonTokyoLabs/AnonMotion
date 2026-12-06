import { defineComposition, useFrame, audio } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { W, H } from "./iso3d";
import { PAL, renderIsometricFrame } from "./world";
import { buildIsometricAudio } from "./audio";

function IsometricCityScene() {
  const f = useFrame();
  return (
    <Canvas
      fill
      mode="2d"
      draw={(ctx) => {
        renderIsometricFrame(ctx, f.seconds);
      }}
    />
  );
}

export const isometricComp = defineComposition({
  id: "isometric",
  width: W,
  height: H,
  fps: 30,
  durationInFrames: 300,
  scale: 1,
  dark: false,
  background: PAL.bgMid,
  setup(assets) {
    return { bgm: buildIsometricAudio(assets) };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <IsometricCityScene />;
  },
});

export default isometricComp;
