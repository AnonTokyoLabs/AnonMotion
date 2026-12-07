import { Composition, useFrame } from "@anonmotion/core";
import { Box, Text } from "@anonmotion/ui";

const Main = (props: any, res: any) => {
  const f = useFrame();
  if (props.computedTag !== "override-title:36") {
    throw new Error("render missing computedTag");
  }
  if (res.banner !== "SETUP:override-title:36") {
    throw new Error("render missing setup banner");
  }
  if (f.count !== 36 || f.fps !== 24) {
    throw new Error("unexpected frame spec: " + f.count + " @ " + f.fps);
  }
  return (
    <Box fill background="#0f172a" align="center" justify="center">
      <Text text={res.banner} color="#ffffff" fontSize={18} />
    </Box>
  );
};

export default () => (
  <Composition
    id="meta-test"
    component={Main}
    width={100}
    height={100}
    fps={30}
    durationInFrames={10}
    defaultProps={{
      title: "default-title",
      scaleFactor: 1,
    }}
    calculateMetadata={({ props, defaultProps, assets }) => {
      if (defaultProps.title !== "default-title") {
        throw new Error("unexpected defaultProps.title: " + defaultProps.title);
      }
      const track = assets.track(1.5, (tr) => {
        tr.note(0, { wave: "sine", freq: 440, duration: 1.5, gain: 0.4, env: "sustain" });
      });
      const nextFps = 24;
      const frames = Math.round(track.durationInSeconds * nextFps);
      return {
        width: 320,
        height: 180,
        fps: nextFps,
        durationInFrames: frames,
        props: {
          computedTag: props.title + ":" + frames,
          trackDuration: track.durationInSeconds,
        },
      };
    }}
    setup={(_assets, props) => {
      if (!props || props.computedTag !== "override-title:36") {
        throw new Error("setup did not receive merged props: " + JSON.stringify(props));
      }
      return {
        banner: "SETUP:" + props.computedTag,
        resolvedProps: props,
      };
    }}
  />
);
