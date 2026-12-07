import { Composition, Folder, AbsoluteFill, useCurrentFrame, useAssets } from "anonmotion";

const AlphaScene = ({ label }: { label: string }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "crimson",
        color: "white",
        fontSize: 32,
      }}
    >
      {label} #{frame}
    </AbsoluteFill>
  );
};

const BetaScene = () => {
  const res = useAssets<{ tag: string }>();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "rebeccapurple",
        color: "white",
        fontSize: 28,
      }}
    >
      <span>{res.tag}</span>
    </AbsoluteFill>
  );
};

export default () => (
  <>
    <Composition
      id="alpha"
      component={AlphaScene}
      width={320}
      height={180}
      fps={30}
      durationInFrames={30}
      defaultProps={{ label: "Alpha" }}
    />
    <Folder name="Nested">
      <Composition
        id="beta"
        component={BetaScene}
        width={400}
        height={200}
        fps={24}
        durationInFrames={48}
        setup={() => ({ tag: "FromAssets" })}
      />
    </Folder>
  </>
);
