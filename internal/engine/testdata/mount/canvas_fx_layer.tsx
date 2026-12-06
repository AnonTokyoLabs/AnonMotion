import { defineComposition, Layer, Canvas } from "anonmotion";
import { glow, shine } from "@anonmotion/effects";

export default defineComposition({
  id: "canvas-fx-align-layer",
  width: 320,
  height: 180,
  fps: 30,
  durationInFrames: 1,
  background: "#0B0A26",
  render() {
    return (
      <Layer>
        <Canvas
          fill
          mode="2d"
          draw={(ctx) => {
            ctx.fillStyle = "#111144";
            ctx.fillRect(0, 0, 320, 180);
          }}
        />
        <Layer
          effects={[
            glow({ radius: 14, intensity: 0.7, threshold: 0.5 }),
            shine({ progress: 0.5, width: 0.16, intensity: 0.8, angle: 20 }),
          ]}
        >
          <Canvas
            fill
            mode="2d"
            draw={(ctx) => {
              ctx.fillStyle = "#ff0000";
              ctx.fillRect(60, 40, 80, 50);
            }}
          />
        </Layer>
        <Canvas
          fill
          mode="2d"
          draw={(ctx) => {
            ctx.fillStyle = "#00ff00";
            ctx.fillRect(220, 120, 40, 30);
          }}
        />
      </Layer>
    );
  },
});
