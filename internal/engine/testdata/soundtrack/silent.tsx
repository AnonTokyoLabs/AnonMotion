import { Composition, AbsoluteFill } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";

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
