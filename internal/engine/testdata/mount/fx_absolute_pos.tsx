import { defineComposition, Layer, Box } from "anonmotion";
import { brightness, contrast } from "@anonmotion/effects";

export default defineComposition({
  id: "fx-pos",
  width: 320,
  height: 180,
  fps: 30,
  durationInFrames: 1,
  background: "#000000",
  render() {
    return (
      <Layer>
        <Box
          absolute
          left={120}
          top={60}
          width={60}
          height={60}
          background="#ff0000"
          effects={[brightness({ amount: 1 }), contrast({ amount: 1 })]}
        />
      </Layer>
    );
  },
});
