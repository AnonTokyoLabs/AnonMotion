import { Composition, AbsoluteFill, Box, spring, useCurrentFrame } from "anonmotion";

const SpringScene = () => {
  const frame = useCurrentFrame();

  // 1. Implicit frame/fps from useFrame() with config (tests bug fix)
  const implicit = spring({ config: { damping: 14, stiffness: 120 } });
  // 2. Delayed spring
  const delayed = spring({ frame, fps: 30, delay: 10, config: { damping: 20, stiffness: 180 } });
  // 3. Exact durationInFrames spring
  const timed = spring({ frame, fps: 30, durationInFrames: 20, config: { damping: 200 } });
  // 4. Reversed exact durationInFrames spring
  const revTimed = spring({ frame, fps: 30, durationInFrames: 20, reverse: true, config: { damping: 200 } });
  // 5. Reversed natural spring (1 -> 0)
  const revNat = spring({ frame, fps: 30, reverse: true, config: { damping: 200 } });

  const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Box absolute left={0} top={0} width={20} height={20} bg={`rgb(${clamp255(implicit)}, 0, 0)`} />
      <Box absolute left={20} top={0} width={20} height={20} bg={`rgb(0, ${clamp255(delayed)}, 0)`} />
      <Box absolute left={40} top={0} width={20} height={20} bg={`rgb(0, 0, ${clamp255(timed)})`} />
      <Box absolute left={60} top={0} width={20} height={20} bg={`rgb(${clamp255(revTimed)}, ${clamp255(revTimed)}, 0)`} />
      <Box absolute left={80} top={0} width={20} height={20} bg={`rgb(0, ${clamp255(revNat)}, ${clamp255(revNat)})`} />
    </AbsoluteFill>
  );
};

export default () => (
  <Composition
    id="spring-options"
    component={SpringScene}
    width={100}
    height={20}
    fps={30}
    durationInFrames={35}
  />
);
