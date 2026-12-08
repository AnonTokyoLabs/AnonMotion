import { Composition, AbsoluteFill, useVideoConfig } from "anonmotion";
import { useVideoConfig as useVideoConfigCore } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

function assertClose(actual: number, expected: number, label: string) {
  if (Math.abs(actual - expected) > 1e-6) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

function LandscapeScene() {
  const cfg = useVideoConfig();
  const cfgCore = useVideoConfigCore();
  const rect = cfg.viewport;

  assertClose(cfg.width, 640, "landscape physical width");
  assertClose(cfg.height, 360, "landscape physical height");
  assertClose(cfg.scale, 1, "landscape scale");
  assertClose(rect.width, 640, "landscape viewport width");
  assertClose(rect.height, 360, "landscape viewport height");
  assertClose(rect.x, 0, "landscape x");
  assertClose(rect.y, 0, "landscape y");
  assertClose(rect.left, 0, "landscape left");
  assertClose(rect.top, 0, "landscape top");
  assertClose(rect.right, 640, "landscape right");
  assertClose(rect.bottom, 360, "landscape bottom");
  assertClose(rect.cx, 320, "landscape cx");
  assertClose(rect.cy, 180, "landscape cy");
  assertClose(rect.vw, 6.4, "landscape vw");
  assertClose(rect.vh, 3.6, "landscape vh");
  assertClose(rect.vmin, 3.6, "landscape vmin");
  assertClose(rect.vmax, 6.4, "landscape vmax");
  assertClose(rect.aspectRatio, 640 / 360, "landscape aspectRatio");
  assertClose(cfgCore.viewport.vmin, rect.vmin, "core alias parity");

  const boxSize = rect.vmin * 20; // 72x72 centered
  return (
    <AbsoluteFill bg="#102030">
      <Box
        absolute
        left={rect.cx - boxSize / 2}
        top={rect.cy - boxSize / 2}
        width={boxSize}
        height={boxSize}
        bg="#22c55e"
      />
    </AbsoluteFill>
  );
}

function PortraitScaledScene() {
  const cfg = useVideoConfig();
  const rect = cfg.viewport;

  // Physical 240x400 with scale=2 => logical 120x200 DIPs
  assertClose(cfg.width, 240, "portrait physical width");
  assertClose(cfg.height, 400, "portrait physical height");
  assertClose(cfg.scale, 2, "portrait scale");
  assertClose(rect.width, 120, "portrait viewport width");
  assertClose(rect.height, 200, "portrait viewport height");
  assertClose(rect.x, 0, "portrait x");
  assertClose(rect.y, 0, "portrait y");
  assertClose(rect.left, 0, "portrait left");
  assertClose(rect.top, 0, "portrait top");
  assertClose(rect.right, 120, "portrait right");
  assertClose(rect.bottom, 200, "portrait bottom");
  assertClose(rect.cx, 60, "portrait cx");
  assertClose(rect.cy, 100, "portrait cy");
  assertClose(rect.vw, 1.2, "portrait vw");
  assertClose(rect.vh, 2.0, "portrait vh");
  assertClose(rect.vmin, 1.2, "portrait vmin");
  assertClose(rect.vmax, 2.0, "portrait vmax");
  assertClose(rect.aspectRatio, 0.6, "portrait aspectRatio");

  // Place a 20x20 DIP box centered at (cx, cy) => occupies DIP [50..70, 90..110] => physical [100..140, 180..220]
  const size = rect.vmin * (20 / 1.2);
  return (
    <AbsoluteFill bg="#0f172a">
      <Box
        absolute
        left={rect.cx - size / 2}
        top={rect.cy - size / 2}
        width={size}
        height={size}
        bg="#f43f5e"
      />
    </AbsoluteFill>
  );
}

export default () => (
  <>
    <Composition
      id="landscape"
      component={LandscapeScene}
      width={640}
      height={360}
      fps={30}
      durationInFrames={10}
    />
    <Composition
      id="portrait-scaled"
      component={PortraitScaledScene}
      width={240}
      height={400}
      scale={2}
      fps={30}
      durationInFrames={10}
    />
  </>
);
