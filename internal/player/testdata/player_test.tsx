import {
  Composition,
  Column,
  Text,
  Sequence,
  audio,
  useAssets,
  useCurrentFrame,
  useFrame,
  interpolate,
} from "anonmotion";

const PlayerTestScene = (props: { title: string }) => {
  const frame = useCurrentFrame();
  const f = useFrame();
  const res = useAssets();
  const op = interpolate(f.exact, [0, 10], [0.2, 1]);
  return (
    <Column fill align="center" justify="center" gap={8} opacity={op}>
      <Sequence from={0} duration={15}>
        {audio(res.ding, { volume: 0.8 })}
      </Sequence>
      <Text fontSize={28} bold color="#f8fafc">{props.title}</Text>
      <Text fontSize={18} color="#38bdf8">{"Frame:" + frame}</Text>
    </Column>
  );
};

export default () => (
  <Composition
    id="player-test"
    component={PlayerTestScene}
    width={640}
    height={360}
    fps={30}
    durationInFrames={60}
    background="#0f172a"
    defaultProps={{ title: "Initial Title" }}
    setup={(assets) => ({
      ding: assets.pluck({ freq: 520, duration: 0.2, gain: 0.3 }),
    })}
  />
);
