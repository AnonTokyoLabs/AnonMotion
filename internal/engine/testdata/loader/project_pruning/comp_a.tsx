import { defineComposition, AbsoluteFill } from "@anonmotion/core";
import { Text } from "@anonmotion/ui";

export default defineComposition({
  id: "comp-a",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 10,
  render() {
    return (
      <AbsoluteFill>
        <Text>A</Text>
      </AbsoluteFill>
    );
  },
});
