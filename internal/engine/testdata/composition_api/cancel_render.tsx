import { Composition, AbsoluteFill, cancelRender, useCurrentFrame } from "anonmotion";

function AbortScene() {
  if (useCurrentFrame() >= 2) {
    cancelRender(new Error("missing required frame payload"));
  }
  return <AbsoluteFill style={{ backgroundColor: "green" }} />;
}

export default () => (
  <Composition id="abort-scene" component={AbortScene} width={64} height={64} fps={30} durationInFrames={5} />
);
