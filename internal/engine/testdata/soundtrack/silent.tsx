import { defineComposition, AbsoluteFill } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";

export default defineComposition({
  id: "silent",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 10,
  render() {
    return (
      <AbsoluteFill>
        <Text>Silent</Text>
      </AbsoluteFill>
    );
  },
});
