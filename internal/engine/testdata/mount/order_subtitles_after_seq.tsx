import { defineComposition, Layer, Sequence, Canvas } from "anonmotion";

export default defineComposition({
  id: "subtitles-after-seq",
  width: 200,
  height: 120,
  fps: 30,
  durationInFrames: 10,
  background: "#000000",
  render() {
    return (
      <Layer>
        <Sequence from={0} duration={10}>
          <Layer background="#0000ff" />
        </Sequence>
        <Canvas
          fill
          mode="2d"
          draw={(ctx) => {
            ctx.fillStyle = "#ff0000";
            ctx.fillRect(40, 80, 120, 24);
          }}
        />
      </Layer>
    );
  },
});
