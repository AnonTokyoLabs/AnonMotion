import { loadImages } from "../shared/assets";
import { Composition, useAssets, useFrame, audio, type SoundHandle } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";
import { noise } from "@anonmotion/effects";
import { PAL } from "./engine";
import { renderCelFrame, drawing, W, H, FPS, type CelImages } from "./scene";
import { buildCelBoilAudio } from "./audio";

function CelBoilFilm({ imgs }: { imgs: CelImages }) {
  const f = useFrame();
  const D = drawing(f.index);
  const boilFps = D.step === 3 ? 8 : D.step === 1 ? 24 : 12;

  return (
    <Canvas
      fill
      mode="2d"
      effect={noise({ amount: 0.075, seed: Math.floor(f.seconds * boilFps), monochrome: true })}
      draw={(ctx) => {
        renderCelFrame(ctx, f.index, imgs);
      }}
    />
  );
}

export function CelBoil() {
  const res = useAssets<{ bgm: SoundHandle; imgs: CelImages }>();
  audio(res.bgm, { volume: 0.9 });
  return <CelBoilFilm imgs={res.imgs} />;
}

export default () => (
  <Composition
    id="cel-boil"
    component={CelBoil}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={240}
    scale={1}
    dark={false}
    background={PAL.cream}
    setup={(assets) => {
      const raw = loadImages(assets, "./cel-boil/assets", {
        paper: "paper_base.jpg",
        tooth: "paper_tooth.png",
        dust0: "dust_ink_01.png",
        dust1: "dust_ink_02.png",
        dust2: "dust_ink_03.png",
        dust3: "dust_ink_04.png",
      });
      return {
        bgm: buildCelBoilAudio(assets),
        imgs: { paper: raw.paper, tooth: raw.tooth, dust: [raw.dust0, raw.dust1, raw.dust2, raw.dust3] } as CelImages,
      };
    }}
  />
);
