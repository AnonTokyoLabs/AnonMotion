import { defineComposition, useFrame, Column, Box, Text } from "anonmotion";

export default defineComposition({
  id: "motion-test",
  width: 320,
  height: 180,
  fps: 30,
  durationInFrames: 20,
  dark: true,
  background: "#0b1120",
  render() {
    const f = useFrame();
    return (
      <Column fill align="center" justify="center">
        <Box
          key="card"
          width={160}
          height={80}
          radius={14}
          motion={(el) => {
            const tl = el.timeline("intro");
            const x = tl.tween({ from: -40, to: 0, durationMs: 250, ease: "easeOut" });
            const pop = el.keyframes("pop", [
              { atMs: 0, value: 0.8 },
              { atMs: 120, value: 1.1, ease: "easeOut" },
              { atMs: 240, value: 1.0, ease: "easeInOut" },
            ]);
            const bg = el.animateColor("bg", f.index >= 8 ? "#22d3ee" : "#6366f1", {
              durationMs: 200,
              oklab: true,
            });
            return { translateX: x, scale: pop, background: bg };
          }}
        >
          <Text fontSize={20} bold contentTransition={{ morph: true }}>
            {f.index < 10 ? "Alpha" : "Omega"}
          </Text>
        </Box>
      </Column>
    );
  },
});
