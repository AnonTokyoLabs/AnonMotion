import { Composition, AbsoluteFill, Box, useFrame, Easing, interpolate, interpolateColor, interpolateColors } from "anonmotion";

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

function assertThrows(fn: () => void, label: string) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(`${label}: expected throw`);
}

function KeyframesScene() {
  const f = useFrame();

  // 1. Two-endpoint [start, end] span auto-distributing multi-keyframe outputRange
  assertClose(interpolate(0, [0, 90], [0, 100, 0]), 0, 1e-6, "span start");
  assertClose(interpolate(22.5, [0, 90], [0, 100, 0]), 50, 1e-6, "span quarter");
  assertClose(interpolate(45, [0, 90], [0, 100, 0]), 100, 1e-6, "span peak");
  assertClose(interpolate(67.5, [0, 90], [0, 100, 0]), 50, 1e-6, "span three-quarter");
  assertClose(interpolate(90, [0, 90], [0, 100, 0]), 0, 1e-6, "span end");
  assertClose(interpolate(0.5, [0, 1], [42]), 42, 1e-6, "single-element output");
  assertClose(interpolate(0.5, [0, 1], [0, 100], { easing: Easing.out(Easing.cubic) }), 87.5, 1e-4, "span eased");
  assertClose(interpolate(45, [90, 0], [0, 100, 0]), 100, 1e-6, "descending span peak");
  assertThrows(() => interpolate(15, [0, 30, 60], [0, 100, 50, 0]), "mismatched multi-point length");

  // 2. Repeated input points (hold / step)
  assertClose(interpolate(15, [0, 30, 30, 60], [0, 100, 100, 200]), 50, 1e-6, "hold before");
  assertClose(interpolate(30, [0, 30, 30, 60], [0, 100, 100, 200]), 100, 1e-6, "hold at boundary");
  assertClose(interpolate(45, [0, 30, 30, 60], [0, 100, 100, 200]), 150, 1e-6, "hold after");
  assertClose(interpolate(30, [0, 30, 30, 60], [0, 100, 200, 300]), 100, 1e-6, "step left");
  assertClose(interpolate(45, [0, 30, 30, 60], [0, 100, 200, 300]), 250, 1e-6, "step right");

  // 3. Descending input ranges (including extrapolate clamp/identity/extend)
  assertClose(interpolate(60, [60, 0], [0, 100]), 0, 1e-6, "desc start");
  assertClose(interpolate(30, [60, 0], [0, 100]), 50, 1e-6, "desc mid");
  assertClose(interpolate(0, [60, 0], [0, 100]), 100, 1e-6, "desc end");
  assertClose(interpolate(75, [60, 0], [0, 100]), 0, 1e-6, "desc clamp left");
  assertClose(interpolate(-15, [60, 0], [0, 100]), 100, 1e-6, "desc clamp right");
  assertClose(interpolate(75, [60, 0], [0, 100], { extrapolate: "extend" }), -25, 1e-6, "desc extend left");
  assertClose(interpolate(-15, [60, 0], [0, 100], { extrapolate: "extend" }), 125, 1e-6, "desc extend right");
  assertClose(interpolate(75, [60, 0], [0, 100], { extrapolateLeft: "identity" }), 75, 1e-6, "desc identity left");

  // 4. Two-endpoint span & descending & single-element color keyframes
  const cMid = interpolateColor(45, [0, 90], ["#ff0000", "#00ff00", "#0000ff"]);
  const cMidExplicit = interpolateColors(45, [0, 45, 90], ["#ff0000", "#00ff00", "#0000ff"]);
  if (cMid !== cMidExplicit) throw new Error(`span color mismatch: ${cMid} vs ${cMidExplicit}`);

  const cSingle = interpolateColor(15, [0, 30], ["#22c55e"]);
  if (cSingle !== "#22c55eff") throw new Error(`single color mismatch: ${cSingle}`);

  const cDesc = interpolateColor(30, [60, 0], ["#000000", "#ffffff"]);
  const cAsc = interpolateColor(30, [0, 60], ["#000000", "#ffffff"]);
  if (cDesc !== cAsc) throw new Error(`descending color mismatch: ${cDesc} vs ${cAsc}`);

  const cOklab = interpolateColor(22.5, [0, 90], ["#ff0000", "#00ff00", "#0000ff"], { oklab: true });
  const cSrgb = interpolateColor(22.5, [0, 90], ["#ff0000", "#00ff00", "#0000ff"], { oklab: false });
  if (cOklab === cSrgb) throw new Error("oklab span color matched sRGB");
  assertThrows(() => interpolateColor(15, [0, 30, 60], ["#f00", "#0f0", "#00f", "#fff"]), "mismatched color length");

  const bg = interpolateColor(f.exact, [0, 30], ["#1e293b", "#22c55e", "#3b82f6"], { oklab: true });
  const size = interpolate(f.exact, [0, 30], [40, 100, 60], { easing: Easing.out(Easing.cubic) });

  return (
    <AbsoluteFill bg="#0f172a">
      <Box absolute left={20} top={20} width={size} height={size} bg={bg} />
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="interpolate-keyframes"
    component={KeyframesScene}
    width={200}
    height={160}
    fps={30}
    durationInFrames={31}
  />
);
