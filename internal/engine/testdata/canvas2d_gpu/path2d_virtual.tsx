import { Composition, useFrame } from "anonmotion";
import { Canvas, Path2D, createVirtualCanvas } from "@anonmotion/canvas";

const Main = () => {
  const f = useFrame();
  return (
    <Canvas
      fill
      mode="2d"
      draw={(ctx) => {
          const g = ctx.createLinearGradient(0, 0, 320, 180);
          g.addColorStop(0, "#1e293b");
          g.addColorStop(1, "#0f172a");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 320, 180);

          ctx.save();
          ctx.translate(160, 90);
          ctx.rotate(f.index * 0.15);
          ctx.beginPath();
          ctx.roundRect(-80, -45, 160, 90, 16);
          ctx.clip();
          const rg = ctx.createRadialGradient(0, 0, 5, 0, 0, 90);
          rg.addColorStop(0, "#38bdf8");
          rg.addColorStop(1, "#6366f1");
          ctx.fillStyle = rg;
          ctx.fillRect(-100, -60, 200, 120);
          ctx.restore();

          const p = new Path2D();
          p.moveTo(20, 150);
          p.bezierCurveTo(100, 110, 220, 190, 300, 150);
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.setLineDash([8, 4]);
          ctx.stroke(p);
          ctx.setLineDash([]);

          ctx.font = "700 22px sans-serif";
          const m = ctx.measureText("CANVAS 2D");
          if (!(m.width > 20)) throw new Error("measureText failed: " + m.width);
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("CANVAS 2D", 160, 90);

          const vc = createVirtualCanvas(40, 40);
          const vctx = vc.getContext("2d");
          vctx.fillStyle = "#f43f5e";
          vctx.beginPath();
          vctx.arc(20, 20, 16, 0, Math.PI * 2);
          vctx.fill();
          ctx.globalAlpha = 0.8;
          ctx.drawImage(vc, 12, 12, 32, 32);
      }}
    />
  );
};

export default () => (
  <Composition
    id="canvas2d-test"
    component={Main}
    width={320}
    height={180}
    fps={30}
    durationInFrames={4}
    scale={1}
  />
);
