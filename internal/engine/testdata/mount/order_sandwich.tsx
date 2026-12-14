import { Composition, AbsoluteFill, Sequence, Column, Box } from "anonmotion";

const Main = () => (
  <AbsoluteFill>
    <Sequence from={0} duration={10}>
      <AbsoluteFill background="#0000ff" />
    </Sequence>
    <Column fill align="center" justify="center">
      <Box width={80} height={60} background="#ff0000" />
    </Column>
    <AbsoluteFill background="rgba(0, 255, 0, 0.5)" />
  </AbsoluteFill>
);

export default () => (
  <Composition
    id="order-sandwich"
    component={Main}
    width={200}
    height={120}
    fps={30}
    durationInFrames={10}
    background="#000000"
  />
);
