import { Composition, AbsoluteFill, Text } from "anonmotion";

const Main = () => (
  <AbsoluteFill>
    <Text>Silent</Text>
  </AbsoluteFill>
);

export default () => (
  <Composition
    id="silent"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={10}
  />
);
