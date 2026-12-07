import { Composition, useFrame } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";
import { Lottie, getLottieDurationInFrames } from "@anonmotion/lottie";
import { Trail } from "@anonmotion/motion-blur";
import { lightLeak } from "@anonmotion/effects";

const sampleLottie = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 30,
  w: 200,
  h: 200,
  layers: [
    {
      ind: 1,
      ty: 4,
      ip: 0,
      op: 30,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 1, k: [{ t: 0, s: [0], e: [90] }, { t: 30, s: [90] }] },
        p: { a: 1, k: [{ t: 0, s: [50, 100], e: [150, 100] }, { t: 30, s: [150, 100] }] },
        a: { a: 0, k: [0, 0] },
        s: { a: 0, k: [100, 100] },
      },
      shapes: [
        {
          ty: "gr",
          it: [
            { ty: "el", p: { a: 0, k: [0, 0] }, s: { a: 0, k: [64, 64] } },
            { ty: "fl", c: { a: 0, k: [0.22, 0.74, 0.97, 1] }, o: { a: 0, k: 100 } },
          ],
        },
      ],
    },
  ],
};

function MovingBadge() {
  const f = useFrame();
  return <Box x={20 + f.index * 10} y={40} width={32} height={32} radius={8} bg="#f43f5e" />;
}

const Main = () => {
  const f = useFrame();
  return (
    <Box fill bg="#0b1020" effects={[lightLeak({ time: f.seconds, seed: 3, intensity: 0.7 })]}>
      <Lottie animationData={sampleLottie} fill />
      <Trail layers={4} lagInFrames={1} trailOpacity={0.55}>
        <MovingBadge />
      </Trail>
    </Box>
  );
};

export default () => (
  <Composition
    id="lottie-trail-lightleak-test"
    component={Main}
    width={256}
    height={256}
    fps={30}
    durationInFrames={getLottieDurationInFrames(sampleLottie, 30)}
  />
);
