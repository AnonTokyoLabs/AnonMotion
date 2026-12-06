import { defineComposition } from "@anonmotion/core";
import { Path2D } from "@anonmotion/canvas";
import { Canvas } from "@anonmotion/ui";

export default defineComposition({
  id: "canvas2d-gpu-showcase",
  width: 320,
  height: 220,
  fps: 30,
  durationInFrames: 1,
  render() {
    return (
      <Canvas
        fill
        mode="2d"
        draw={(ctx) => {
          // Dark slate background
          ctx.fillStyle = "#0b1020";
          ctx.fillRect(0, 0, 320, 220);

          // 1. Multi-hole polygon (outer rect + 2 inner cutout holes, evenodd) -> GPU multi-hole bridging
          ctx.fillStyle = "#334155";
          ctx.beginPath();
          ctx.rect(12, 12, 110, 62);
          ctx.rect(24, 24, 34, 38);
          ctx.rect(74, 24, 34, 38);
          ctx.fill("evenodd");

          // 2. 5-stop Linear Gradient polygon fill -> GPU triGradShader (mode=0)
          const lg = ctx.createLinearGradient(132, 12, 222, 74);
          lg.addColorStop(0.0, "#38bdf8");
          lg.addColorStop(0.25, "#818cf8");
          lg.addColorStop(0.5, "#c084fc");
          lg.addColorStop(0.75, "#f472b6");
          lg.addColorStop(1.0, "#fb923c");
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(132, 74);
          ctx.lineTo(177, 12);
          ctx.lineTo(222, 74);
          ctx.closePath();
          ctx.fill();

          // 3. Two-circle Radial Gradient curved path fill -> GPU triGradShader (mode=1)
          const rg = ctx.createRadialGradient(262, 36, 4, 270, 44, 36);
          rg.addColorStop(0, "#fef08a");
          rg.addColorStop(0.5, "#f97316");
          rg.addColorStop(1, "#7c2d12");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(234, 44);
          ctx.bezierCurveTo(234, 14, 306, 14, 306, 44);
          ctx.bezierCurveTo(306, 74, 234, 74, 234, 44);
          ctx.closePath();
          ctx.fill();

          // 4. Conic Gradient 5-point star fill -> GPU triGradShader (mode=2)
          const cg = ctx.createConicGradient(0, 56, 122);
          cg.addColorStop(0.0, "#ef4444");
          cg.addColorStop(0.33, "#22c55e");
          cg.addColorStop(0.66, "#3b82f6");
          cg.addColorStop(1.0, "#ef4444");
          ctx.fillStyle = cg;
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? 34 : 15;
            const a = -Math.PI / 2 + (i * Math.PI) / 5;
            const px = 56 + Math.cos(a) * r;
            const py = 122 + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();

          // 5. Translucent thick polyline with miter/round/bevel joins & caps -> GPU Stroke Ribbon
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = "#22d3ee";
          ctx.lineWidth = 14;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(106, 146);
          ctx.lineTo(132, 98);
          ctx.lineTo(160, 146);
          ctx.lineTo(188, 98);
          ctx.stroke();

          ctx.strokeStyle = "#f43f5e";
          ctx.lineCap = "square";
          ctx.lineJoin = "miter";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(106, 166);
          ctx.lineTo(148, 124);
          ctx.lineTo(190, 166);
          ctx.stroke();
          ctx.restore();

          // 6. Linear-gradient dashed curved stroke -> GPU Stroke Ribbon Grad
          const sg = ctx.createLinearGradient(204, 96, 308, 152);
          sg.addColorStop(0, "#4ade80");
          sg.addColorStop(1, "#38bdf8");
          ctx.save();
          ctx.strokeStyle = sg;
          ctx.lineWidth = 7;
          ctx.lineCap = "butt";
          ctx.setLineDash([14, 7]);
          ctx.beginPath();
          ctx.moveTo(204, 146);
          ctx.quadraticCurveTo(256, 78, 308, 146);
          ctx.stroke();
          ctx.restore();

          // 7. SVG Path2D("M ... A ... Z") filled & stroked -> 100% GPU SVG stream
          const badge = new Path2D("M 218 168 L 288 168 A 14 14 0 0 1 288 196 L 218 196 A 14 14 0 0 1 218 168 Z");
          ctx.fillStyle = "#1d4ed8";
          ctx.fill(badge);
          ctx.strokeStyle = "#93c5fd";
          ctx.lineWidth = 3;
          ctx.stroke(badge);

          // 8. GPU thick-stroked + drop-shadowed text
          ctx.save();
          ctx.font = "900 32px sans-serif";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
          ctx.shadowOffsetX = 4;
          ctx.shadowOffsetY = 4;
          ctx.shadowBlur = 6;
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#f43f5e";
          ctx.strokeText("GPU 2D", 16, 190);
          ctx.shadowColor = "rgba(0,0,0,0)";
          ctx.shadowBlur = 0;
          ctx.fillStyle = "#ffffff";
          ctx.fillText("GPU 2D", 16, 190);
          ctx.restore();
        }}
      />
    );
  },
});
