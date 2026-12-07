import { Composition, AbsoluteFill } from "anonmotion";

const HtmlAndStyleScene = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "white", padding: 20 }}>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <div
          style={{
            width: 80,
            height: 80,
            backgroundColor: "red",
            borderRadius: 8,
          }}
        />
        <div
          style={{
            width: 80,
            height: 80,
            backgroundColor: "blue",
            transform: "scale(1)",
          }}
        />
      </div>
      <div style={{ marginTop: 20, color: "darkgreen" }}>
        <h1>Heading</h1>
        <p>
          Inline <strong>bold</strong> text
        </p>
      </div>
    </AbsoluteFill>
  );
};

export default () => (
  <Composition
    id="html-style"
    component={HtmlAndStyleScene}
    width={320}
    height={200}
    fps={30}
    durationInFrames={10}
  />
);
