import { Composition, Audio } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

const Main = (_props: any, res: any) => (
  <Box fill background="#000">
    <Audio src={res.tone} volume={(f) => (f < 15 ? 0.9 : 0)} />
  </Box>
);

export default () => (
  <Composition
    id="audio-envelope-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={30}
    setup={(assets) => {
      const tone = assets.track(1.2, (tr) => {
        tr.note(0, { wave: "sine", freq: 440, duration: 1.2, gain: 0.8, env: "sustain" });
      });
      return { tone };
    }}
  />
);
