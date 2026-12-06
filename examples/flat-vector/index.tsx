import { audio, defineComposition, useFrame } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { buildFlatVectorAudio } from "./audio";
import { renderFilm } from "./film";
import { C, DURATION_FRAMES, FPS } from "./theme";

function FlatVectorScene() {
  const f = useFrame();
  return <Canvas fill mode="2d" draw={(ctx) => renderFilm(ctx, f.seconds, f.index)} />;
}

export const flatVectorComp = defineComposition({
  id: "flat-vector",
  width: 1920,
  height: 1080,
  fps: FPS,
  durationInFrames: DURATION_FRAMES,
  scale: 1,
  dark: true,
  background: C.U,
  setup(assets) {
    return { bgm: buildFlatVectorAudio(assets) };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <FlatVectorScene />;
  },
});

export default flatVectorComp;
