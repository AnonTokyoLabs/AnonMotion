import { defineComposition, Layer, Box } from "anonmotion";

export default defineComposition({
  id: "order-after",
  width: 200,
  height: 120,
  fps: 30,
  durationInFrames: 1,
  background: "#000000",
  render() {
    return (
      <>
        <Layer background="#0000ff" />
        <Box width={80} height={60} background="#ff0000" />
      </>
    );
  },
});
