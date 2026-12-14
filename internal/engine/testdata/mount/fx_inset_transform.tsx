import { Composition, AbsoluteFill, Box } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { brightness, contrast } from "@anonmotion/effects";

const Main = () => (
  <AbsoluteFill>
    <Canvas
      absolute
      top={20}
      left={40}
      right={200}
      bottom={100}
      mode="2d"
      effects={[brightness({ amount: 1 }), contrast({ amount: 1 })]}
      draw={(ctx) => {
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(0, 0, 80, 60);
      }}
    />
    <Box
      absolute
      left={40}
      top={110}
      width={40}
      height={40}
      translate={[160, 0]}
      background="#00ff00"
      effects={[brightness({ amount: 1 }), contrast({ amount: 1 })]}
    />
  </AbsoluteFill>
);

export default () => (
  <Composition
    id="fx-inset"
    component={Main}
    width={320}
    height={180}
    fps={30}
    durationInFrames={1}
    background="#000000"
  />
);
