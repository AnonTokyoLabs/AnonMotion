import { AbsoluteFill, Audio, useCurrentFrame } from "anonmotion";

export default function LazyGoodScene({ accent }: { accent: string }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: accent,
        justifyContent: "center",
        alignItems: "center",
        color: "white",
        fontSize: 32,
      }}
    >
      <Audio src={null} />
      Lazy frame {frame}
    </AbsoluteFill>
  );
}
