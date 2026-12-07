import { audio, Composition, useAssets, useFrame, type SoundHandle } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { buildFlatVectorAudio } from "./audio";
import { renderFilm } from "./film";
import { C, DURATION_FRAMES, FPS } from "./theme";

function FlatVectorScene() {
  const f = useFrame();
  return <Canvas fill mode="2d" draw={(ctx) => renderFilm(ctx, f.seconds, f.index)} />;
}

export function FlatVector() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <FlatVectorScene />;
}

export default () => (
  <Composition
    id="flat-vector"
    component={FlatVector}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={DURATION_FRAMES}
    scale={1}
    dark={true}
    background={C.U}
    setup={(assets) => ({ bgm: buildFlatVectorAudio(assets) })}
  />
);
