import { loadImages } from "../shared/assets";
import { Composition, useAssets, useFrame, audio, type SoundHandle } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { noise } from "@anonmotion/effects";
import { W, H, FPS, type HanaziImages } from "./helpers";
import { renderHanaziFrame } from "./scene";
import { buildHanaziAudio } from "./audio";

function HanaziVlogFilm({ imgs }: { imgs: HanaziImages }) {
  const f = useFrame();
  return (
    <Canvas
      fill
      mode="2d"
      effect={noise({ amount: 0.055, seed: f.index, monochrome: true })}
      draw={(ctx) => {
        renderHanaziFrame(ctx, f.index, imgs);
      }}
    />
  );
}

export function Hanazi() {
  const res = useAssets<{ bgm: SoundHandle; imgs: HanaziImages }>();
  audio(res.bgm, { volume: 0.9 });
  return <HanaziVlogFilm imgs={res.imgs} />;
}

export default () => (
  <Composition
    id="hanazi"
    component={Hanazi}
    width={W}
    height={H} // 9:16 VERTICAL (1080x1920)
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={false}
    background="#1B1B22"
    setup={(assets) => ({
      bgm: buildHanaziAudio(assets),
      imgs: loadImages(assets, "./hanazi/assets", {
        i1: "white_dof.jpg",
        e6: "white_ear6.png",
        e11: "white_ear11.png",
        e16: "white_ear16.png",
        i2: "grey_r2.jpg",
        i3: "tux_r1.jpg",
        hL06: "hero_L06.png",
        hL12: "hero_L12.png",
        hB0: "hero_B0.png",
        hB1: "hero_B1.png",
        hB2: "hero_B2.png",
        hL135: "hero_L135.png",
      }) as HanaziImages,
    })}
  />
);
