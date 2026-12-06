import { defineComposition, useFrame, Sequence, Column, Text, interpolate, spring, random } from "anonmotion";

function Inner() {
  const f = useFrame();
  if (f.index < 0 || f.index >= f.count) {
    throw new Error("out of range local frame: " + f.index + "/" + f.count);
  }
  const s = spring({ preset: "bouncy" });
  const a = interpolate(f.exact, [0, 9], [0.2, 1], { easing: "easeOut" });
  const r1 = random("seed-a");
  const r2 = random("seed-a");
  if (r1 !== r2) {
    throw new Error("random(seed) must be deterministic");
  }
  return (
    <Column fill align="center" justify="center" opacity={a}>
      <Text fontSize={42} bold scale={0.5 + 0.5 * s}>{`local:${f.index}`}</Text>
    </Column>
  );
}

export default defineComposition({
  id: "seq-test",
  width: 320,
  height: 180,
  fps: 30,
  durationInFrames: 25,
  dark: true,
  background: "#0b1120",
  defaultProps: { label: "default" },
  render(props) {
    return (
      <>
        <Sequence from={0} duration={10}>
          <Column fill align="center" justify="center">
            <Text fontSize={28} color="#22d3ee">{props.label}</Text>
          </Column>
        </Sequence>
        <Sequence from={10} duration={15}>
          <Inner />
        </Sequence>
      </>
    );
  },
});
