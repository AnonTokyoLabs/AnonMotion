import { defineComposition, useFrame, audio } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { vignette, noise } from "@anonmotion/effects";
import { C, W, H, FPS } from "./math";
import { renderMorphFrame } from "./film";
import { buildMorphAudio } from "./audio";

function MorphFilm() {
  const f = useFrame();
  return (
    <Canvas
      fill
      mode="2d"
      effects={[
        vignette({ amount: 0.13, radius: 0.35, softness: 0.7 }),
        noise({ amount: 0.025, seed: f.index }),
      ]}
      draw={(ctx) => {
        renderMorphFrame(ctx, f.seconds);
      }}
    />
  );
}

export const morphComp = defineComposition({
  id: "morph",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: C.cream,
  motionBlur: { samples: 4, shutter: 0.5 },
  setup(assets) {
    return {
      bgm: buildMorphAudio(assets),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <MorphFilm />;
  },
});

export default morphComp;
