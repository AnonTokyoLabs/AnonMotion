import { Still, AbsoluteFill, Img, Box, getStaticFiles, prefetch } from "anonmotion";

function GalleryScene() {
  const png = getStaticFiles().find((e) => e.isFile && e.name.endsWith(".png"));
  const bad = prefetch("./missing-asset.png");
  const ok = png ? prefetch(png.src) : null;
  const ready = ok && ok.ready && ok.kind === "image" && !bad.ready && !!bad.error;

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {png ? <Img src={png.src} style={{ width: 64, height: 64, objectFit: "fill" }} /> : null}
      <Box absolute left={64} top={0} width={64} height={64} bg={ready ? "blue" : "red"} />
    </AbsoluteFill>
  );
}

export default () => (
  <Still id="gallery" component={GalleryScene} width={128} height={64} />
);
