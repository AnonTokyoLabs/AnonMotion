import { defineComposition, Audio } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

export default defineComposition({
  id: "audio-trim-rate-test",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 30,
  setup(assets) {
    const tone = assets.track(1.2, (tr) => {
      tr.note(0.5, { wave: "sine", freq: 500, duration: 0.6, gain: 0.8, env: "sustain" });
    });
    return { tone };
  },
  render(_props, res) {
    return (
      <Box fill background="#000">
        <Audio src={res.tone} trimBefore={15} trimAfter={27} playbackRate={2.0} volume={0.8} />
      </Box>
    );
  },
});
