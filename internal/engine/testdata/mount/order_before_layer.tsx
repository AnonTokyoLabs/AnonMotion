import { defineComposition, Layer, Box } from "anonmotion";

export default defineComposition({
  id: "order-before",
  width: 200,
  height: 120,
  fps: 30,
  durationInFrames: 1,
  background: "#000000",
  render() {
    return (
      <>
        <Box width={80} height={60} background="#ff0000" />
        <Layer background="#0000ff" />
      </>
    );
  },
});
