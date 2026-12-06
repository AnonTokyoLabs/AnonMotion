import { defineComposition, AbsoluteFill, Sequence } from "@anonmotion/core";
import { Canvas } from "@anonmotion/ui";

export default defineComposition({
  id: "prefetch-seq-iso",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 6,
  scale: 1,
  background: "#000000",
  render() {
    return (
      <AbsoluteFill>
        <Sequence from={0} durationInFrames={3}>
          <Canvas
            fill
            mode="2d"
            draw={(ctx) => {
              ctx.fillStyle = "#ff0000";
              ctx.fillRect(0, 0, 64, 64);
            }}
          />
        </Sequence>
        <Sequence from={3} durationInFrames={3}>
          <Canvas
            fill
            mode="2d"
            draw={(ctx) => {
              ctx.fillStyle = "#00ff00";
              ctx.fillRect(0, 0, 64, 64);
              ctx.fillRect(10, 10, 20, 20);
            }}
          />
        </Sequence>
      </AbsoluteFill>
    );
  },
});
