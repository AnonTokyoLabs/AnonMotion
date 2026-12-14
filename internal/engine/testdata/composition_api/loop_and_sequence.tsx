import {
  Composition,
  AbsoluteFill,
  Box,
  Loop,
  Sequence,
  Series,
  Row,
  audio,
  useAssets,
  useCurrentFrame,
} from "anonmotion";

const LoopBlock = () => {
  const f = useCurrentFrame();
  const intensity = Math.round(((f + 1) / 5) * 255);
  return <Box absolute left={0} top={0} width={40} height={40} bg={`rgb(${intensity}, 0, 0)`} />;
};

const PremountBlock = () => {
  const f = useCurrentFrame();
  const res = useAssets();
  audio(res.beep, { volume: 0.9 });
  // Paint green when mounted (during premount/postmount it must be hidden visually & muted).
  const g = f >= 0 ? 240 : 200;
  return <Box absolute left={40} top={0} width={40} height={40} bg={`rgb(0, ${g}, 0)`} />;
};

const LoopAndSequenceScene = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Loop durationInFrames={5} times={2}>
        <LoopBlock />
      </Loop>
      <Sequence from={10} durationInFrames={6} premountFor={3} postmountFor={2} name="gated">
        <PremountBlock />
      </Sequence>
      <Row absolute left={0} top={40} width={80} height={40}>
        <Series>
          <Series.Sequence durationInFrames={10} layout="none" name="part-1">
            <Box width={40} height={40} bg="blue" />
          </Series.Sequence>
          <Series.Sequence durationInFrames={10} layout="none" name="part-2">
            <Box width={40} height={40} bg="yellow" />
          </Series.Sequence>
        </Series>
      </Row>
    </AbsoluteFill>
  );
};

export default () => (
  <Composition
    id="loop-seq"
    component={LoopAndSequenceScene}
    width={80}
    height={80}
    fps={30}
    durationInFrames={24}
    setup={(assets) => ({
      beep: assets.pluck({ freq: 440, duration: 0.15, gain: 0.5 }),
    })}
  />
);
