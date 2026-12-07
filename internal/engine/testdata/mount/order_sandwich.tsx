import { Composition, Layer, Sequence, Column, Box } from "anonmotion";

const Main = () => (
  <Layer>
    <Sequence from={0} duration={10}>
      <Layer background="#0000ff" />
    </Sequence>
    <Column fill align="center" justify="center">
      <Box width={80} height={60} background="#ff0000" />
    </Column>
    <Layer background="rgba(0, 255, 0, 0.5)" />
  </Layer>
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
