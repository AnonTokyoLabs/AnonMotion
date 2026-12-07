import { loadImages } from "../shared/assets";
import { Composition, useAssets, useFrame, audio, type SoundHandle } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { noise } from "@anonmotion/effects";
import { W, H, FPS } from "./layout";
import type { CollageImages } from "./helpers";
import { renderCollageFrame } from "./scenes";
import { buildCollageAudio } from "./audio";

function CollageFilm({ imgs }: { imgs: CollageImages }) {
  const f = useFrame();
  return (
    <Canvas
      fill
      mode="2d"
      effect={noise({ amount: 0.14, seed: Math.floor(f.seconds * 12), monochrome: true })}
      draw={(ctx) => {
        renderCollageFrame(ctx, f.index, imgs);
      }}
    />
  );
}

export function Collage() {
  const res = useAssets<{ bgm: SoundHandle; imgs: CollageImages }>();
  audio(res.bgm, { volume: 0.9 });
  return <CollageFilm imgs={res.imgs} />;
}

export default () => (
  <Composition
    id="collage"
    component={Collage}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={false}
    background="#16130F"
    setup={(assets) => ({
      bgm: buildCollageAudio(assets),
      imgs: loadImages(assets, "./collage/assets/gen", {
        p_lid: "p_lid.png",
        p_jaw: "p_jaw.png",
        p_face: "p_face.png",
        space_wedge: "space_wedge.png",
        earth: "earth.png",
        bird_hawk: "bird_hawk.png",
        rose_purple: "rose_purple.png",
        rose_centi: "rose_centi.png",
        bfly_a: "bfly_a.png",
        bfly_b: "bfly_b.png",
        rocket: "rocket.png",
        flame0: "flame0.png",
        flame1: "flame1.png",
        news_a: "news_a.png",
        news_b: "news_b.png",
        manicule: "manicule.png",
        kraft: "page_kraft.jpg",
        red: "page_red.jpg",
      }) as CollageImages,
    })}
  />
);
