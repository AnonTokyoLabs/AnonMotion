import { Composition, AbsoluteFill, Box } from "anonmotion";

const Main = () => (
  <>
    <Box width={80} height={60} background="#ff0000" />
    <AbsoluteFill background="#0000ff" />
  </>
);

export default () => (
  <Composition
    id="order-before"
    component={Main}
    width={200}
    height={120}
    fps={30}
    durationInFrames={1}
    background="#000000"
  />
);
