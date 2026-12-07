import { Composition, AbsoluteFill, Sequence } from "@anonmotion/core";
import { HeavyVisual, VisualWrapper } from "./visual";
import { SfxCue } from "./sfx";

const Main = (_props: any, res: any) => (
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

export default () => (
  <Composition
    id="audio-prune-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={20}
    scale={1}
    setup={(assets) => ({ beep: assets.pluck({ freq: 440, duration: 0.2, gain: 0.5 }) })}
  />
);
