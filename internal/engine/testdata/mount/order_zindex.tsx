import { Composition, AbsoluteFill, Box } from "anonmotion";

const Main = () => (
  <>
    <AbsoluteFill zIndex={1} background="#0000ff" />
    <Box width={80} height={60} background="#ff0000" />
    <Box zIndex={2} width={40} height={30} background="#00ff00" />
  </>
);

export default () => (
  <Composition
    id="order-zindex"
    component={Main}
    width={200}
    height={120}
    fps={30}
    durationInFrames={1}
    background="#000000"
  />
);
