import { defineComposition, AbsoluteFill, Sequence } from "@anonmotion/core";
import { HeavyVisual, VisualWrapper } from "./visual";
import { SfxCue } from "./sfx";

export default defineComposition({
  id: "audio-prune-test",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 20,
  scale: 1,
  setup(assets) {
    return { beep: assets.pluck({ freq: 440, duration: 0.2, gain: 0.5 }) };
  },
  render(_props, res) {
    return (
      <AbsoluteFill>
        <Sequence from={0} durationInFrames={20}>
          <VisualWrapper>
            <HeavyVisual label="pruned" />
          </VisualWrapper>
        </Sequence>
        <Sequence from={5} durationInFrames={10}>
          <VisualWrapper>
            <SfxCue sound={res.beep} />
          </VisualWrapper>
        </Sequence>
      </AbsoluteFill>
    );
  },
});
