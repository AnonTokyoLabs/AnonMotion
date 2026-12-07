import { Composition, AbsoluteFill } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";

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
