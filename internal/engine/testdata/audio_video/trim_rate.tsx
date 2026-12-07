import { Composition, Audio } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

const Main = (_props: any, res: any) => (
  <Box fill background="#000">
    <Audio src={res.tone} trimBefore={15} trimAfter={27} playbackRate={2.0} volume={0.8} />
  </Box>
);

export default () => (
  <Composition
    id="audio-trim-rate-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={30}
    setup={(assets) => {
      const tone = assets.track(1.2, (tr) => {
        tr.note(0.5, { wave: "sine", freq: 500, duration: 0.6, gain: 0.8, env: "sustain" });
      });
      return { tone };
    }}
  />
);
