import { Composition, AbsoluteFill, Box } from "anonmotion";

const Main = () => (
  <>
    <AbsoluteFill background="#0000ff" />
    <Box width={80} height={60} background="#ff0000" />
  </>
);

export default () => (
  <Composition
    id="order-after"
    component={Main}
    width={200}
    height={120}
    fps={30}
    durationInFrames={1}
    background="#000000"
  />
);
