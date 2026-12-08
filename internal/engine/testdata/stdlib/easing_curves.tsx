import { Composition, AbsoluteFill, Box, useCurrentFrame, Easing, interpolate, interpolateColor } from "anonmotion";
import { resolveEasing, type EasingName } from "@anonmotion/easing";

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

const NAMED: EasingName[] = ["linear", "ease", "easeIn", "easeOut", "easeInOut", "bounce"];

function EasingScene() {
  const f = useCurrentFrame();

  for (const name of NAMED) {
    const resolved = resolveEasing(name);
    if (!resolved) throw new Error(`resolveEasing("${name}") returned null`);
    assertClose(resolved(0), 0, 1e-4, `${name}(0)`);
    assertClose(resolved(1), 1, 1e-4, `${name}(1)`);
  }

  // Verify Remotion combinator composition
  assertClose(Easing.out(Easing.cubic)(0.5), 0.875, 1e-6, "out(cubic)(0.5)");
  assertClose(Easing.inOut(Easing.quad)(0.5), 0.5, 1e-6, "inOut(quad)(0.5)");
  assertClose(Easing.in(Easing.sin)(0), 0, 1e-6, "in(sin)(0)");
  assertClose(Easing.out(Easing.exp)(1), 1, 1e-6, "out(exp)(1)");
  assertClose(Easing.out(Easing.circle)(1), 1, 1e-6, "out(circle)(1)");
  assertClose(Easing.out(Easing.back())(1), 1, 1e-6, "out(back())(1)");
  assertClose(Easing.poly(4)(0.5), 0.0625, 1e-6, "poly(4)(0.5)");

  // Verify kebab-case / case-insensitive lookup, bezier tuple, and unknown fallback
  if (!resolveEasing("ease-in")) throw new Error("kebab ease-in failed");
  if (!resolveEasing("ease-out")) throw new Error("kebab ease-out failed");
  if (!resolveEasing("ease-in-out")) throw new Error("kebab ease-in-out failed");
  const bez = resolveEasing([0.22, 1, 0.36, 1]);
  if (!bez || !(bez(0.5) > 0.5 && bez(0.5) < 1)) throw new Error("bezier tuple resolveEasing failed");
  if (resolveEasing("notAnEasing") !== null) throw new Error("unknown easing should return null");

  // Verify interpolate and interpolateColor with named and composed easings
  const v = interpolate(15, [0, 30], [0, 100], { easing: Easing.out(Easing.cubic) });
  assertClose(v, 87.5, 1e-4, "interpolate out(cubic) midpoint");
  const cEaseOut = interpolateColor(15, [0, 30], ["#000000", "#ffffff"], { easing: "easeOut" });
  const cLinear = interpolateColor(15, [0, 30], ["#000000", "#ffffff"], { easing: "linear" });
  if (cEaseOut === cLinear) throw new Error("interpolateColor ignored named easing easeOut");

  return (
    <AbsoluteFill bg="#0f172a">
      <Box
        key="motion-box"
        absolute
        top={40}
        width={40}
        height={40}
        bg={cEaseOut}
        motion={(el) => {
          const tl = el.timeline("slide");
          const x = tl.tween({ from: 0, to: 100, durationMs: 1000, ease: "easeOut" });
          if (f === 15 && !(x > 50 && x < 100)) {
            throw new Error(`expected easeOut midpoint in (50, 100), got ${x}`);
          }
          return { left: x };
        }}
      />
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="easing-curves"
    component={EasingScene}
    width={320}
    height={180}
    fps={30}
    durationInFrames={31}
  />
);
