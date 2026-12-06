import { defineComposition, audio } from "@anonmotion/core";
import { loadImages } from "../shared/assets";
import { PC_PALETTE, PaperClipBoard } from "./board";
import { buildPaperClipAudio } from "./audio";

export const paperclipComp = defineComposition({
  id: "paperclip",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: PC_PALETTE.bg,
  setup(assets) {
    return {
      bgm: buildPaperClipAudio(assets),
      imgs: loadImages(assets, "./paperclip/assets/stickers", {
        phone: "phone.png",
        battery: "battery.png",
        pcb: "pcb.png",
        cobalt: "cobalt.png",
        lithium: "lithium.png",
        tin: "tin.png",
        rareearth: "rareearth.png",
      }),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <PaperClipBoard imgs={res.imgs} />;
  },
});

export default paperclipComp;
