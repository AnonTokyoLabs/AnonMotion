import { Composition, audio } from "@anonmotion/core";
import { Gif } from "@anonmotion/gif";
import { Layer, Canvas } from "anonmotion";

const Main = (_props: any, res: any) => {
  if (res.anim.frameCount !== 3) {
    throw new Error("expected 3 gif frames, got " + res.anim.frameCount);
  }
  audio(res.sfx, { volume: 0.6 });
  return (
    <Layer bg="#0f172a">
      <Canvas
        fill
        mode="2d"
        draw={(ctx) => {
          ctx.drawImage(res.anim, 64, 64, 48, 48);
        }}
      />
      <Gif src={res.anim} x={8} y={8} width={48} height={48} />
    </Layer>
  );
};

export default () => (
  <Composition
    id="gif-test"
    component={Main}
    width={128}
    height={128}
    fps={10}
    durationInFrames={6}
    defaultProps={{
      gifPath: "",
    }}
    setup={(assets, props) => ({
      anim: assets.gif(props.gifPath),
      sfx: assets.pluck(440, 0.25, 0.3),
    })}
  />
);
