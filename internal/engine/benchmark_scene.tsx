import { Composition, Layer, useFrame } from "@anonmotion/core";
import { Column, Row, Box, Text, Canvas } from "@anonmotion/ui";
import { interpolate, spring } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";
import { glow, vignette } from "@anonmotion/effects";

function BenchmarkScene(props: { width: number; height: number; frames: number; fps: number }) {
  const f = useFrame();
  const t = f.exact / Math.max(f.fps, 1);
  const s = spring({ preset: "snappy" });
  const sweep = interpolate(f.exact, [0, Math.max(f.frames - 1, 1)], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
  });

  return (
    <Layer effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}>
      <Canvas
        fill
        mode="2d"
        draw={(ctx, w, h) => {
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, "#0b1120");
          grad.addColorStop(1, "#1e1b4b");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          for (let i = 0; i < 16; i++) {
            const angle = (i / 16) * Math.PI * 2 + t * 0.9;
            const r = Math.min(w, h) * (0.22 + 0.08 * Math.sin(t * 2 + i));
            const cx = w * 0.5 + Math.cos(angle) * r;
            const cy = h * 0.5 + Math.sin(angle) * r;
            ctx.beginPath();
            ctx.arc(cx, cy, 18 + (i % 4) * 6, 0, Math.PI * 2);
            ctx.fillStyle = i % 2 === 0 ? "rgba(56, 189, 248, 0.28)" : "rgba(244, 114, 182, 0.28)";
            ctx.fill();
          }
        }}
      />
      <Column fill align="center" justify="center" gap={18}>
        <Text
          fontSize={72}
          bold
          color="#f8fafc"
          scale={0.85 + 0.15 * s}
          effects={[glow({ radius: 14, intensity: 0.38, threshold: 0.55, color: "#38bdf8" })]}
        >
          AnonMotion Benchmark
        </Text>
        <Row gap={14} align="center">
          <Box padding={[8, 18]} radius={999} background="rgba(15, 23, 42, 0.72)">
            <Text fontSize={20} color="#38bdf8">
              {`Frame ${f.index + 1} / ${f.frames}`}
            </Text>
          </Box>
          <Box width={280} height={12} radius={6} background="rgba(148, 163, 184, 0.25)">
            <Box width={Math.max(12, Math.round(280 * sweep))} height={12} radius={6} background="#f472b6" />
          </Box>
        </Row>
      </Column>
    </Layer>
  );
}

export default () => (
  <Composition
    id="anonmotion-benchmark"
    component={BenchmarkScene}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={60}
    scale={2}
    dark
    background="#0b1120"
    defaultProps={{ width: 1920, height: 1080, frames: 60, fps: 30 }}
    calculateMetadata={({ props }) => ({
      width: Number(props.width) || 1920,
      height: Number(props.height) || 1080,
      fps: Number(props.fps) || 30,
      durationInFrames: Number(props.frames) || 60,
    })}
  />
);
