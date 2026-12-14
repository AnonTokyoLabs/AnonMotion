import { Composition, AbsoluteFill, Sequence } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";

const Main = () => (
  <AbsoluteFill>
    <Sequence from={0} duration={10}>
      <AbsoluteFill background="#0000ff" />
    </Sequence>
    <Canvas
      fill
      mode="2d"
      draw={(ctx) => {
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(40, 80, 120, 24);
      }}
    />
  </AbsoluteFill>
);

export default () => (
  <Composition
    id="subtitles-after-seq"
    component={Main}
    width={200}
    height={120}
    fps={30}
    durationInFrames={10}
    background="#000000"
  />
);
