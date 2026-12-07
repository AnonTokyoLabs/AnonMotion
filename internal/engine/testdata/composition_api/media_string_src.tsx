import { Composition, AbsoluteFill, Audio, staticFile } from "anonmotion";

const MediaPathScene = ({ imgPath, wavPath }: { imgPath: string; wavPath: string }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Audio src={staticFile(wavPath)} volume={0.8} />
      <img
        src={staticFile(imgPath)}
        style={{ width: 120, height: 120, objectFit: "fill" }}
      />
    </AbsoluteFill>
  );
};

export default () => (
  <Composition
    id="media-path"
    component={MediaPathScene}
    width={160}
    height={160}
    fps={30}
    durationInFrames={12}
    defaultProps={{ imgPath: "", wavPath: "" }}
  />
);
