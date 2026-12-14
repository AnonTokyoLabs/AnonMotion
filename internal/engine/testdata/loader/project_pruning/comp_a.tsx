import { Composition, AbsoluteFill, Text } from "anonmotion";

const Main = () => (
  <AbsoluteFill>
    <Text>A</Text>
  </AbsoluteFill>
);

export default () => (
  <Composition
    id="comp-a"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={10}
  />
);
