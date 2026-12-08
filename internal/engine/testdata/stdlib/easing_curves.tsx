import { Composition, AbsoluteFill, Box, useCurrentFrame, Easing, resolveEasing, interpolate, interpolateColor } from "anonmotion";
import type { NamedEasing } from "@anonmotion/easing";

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

const ALL_NAMED: NamedEasing[] = [
  "linear", "ease", "easeIn", "easeOut", "easeInOut", "bounce",
  "easeInQuad", "easeOutQuad", "easeInOutQuad",
  "easeInCubic", "easeOutCubic", "easeInOutCubic",
  "easeInQuart", "easeOutQuart", "easeInOutQuart",
  "easeInQuint", "easeOutQuint", "easeInOutQuint",
  "easeInSine", "easeOutSine", "easeInOutSine",
  "easeInExpo", "easeOutExpo", "easeInOutExpo",
  "easeInCirc", "easeOutCirc", "easeInOutCirc",
  "easeInBack", "easeOutBack", "easeInOutBack",
  "easeInElastic", "easeOutElastic", "easeInOutElastic",
  "easeInBounce", "easeOutBounce", "easeInOutBounce",
];

function EasingScene() {
  const f = useCurrentFrame();

  for (const name of ALL_NAMED) {
    const fn = Easing[name];
    if (typeof fn !== "function") throw new Error(`Easing.${name} is not a function`);
    const resolved = resolveEasing(name);
    if (!resolved) throw new Error(`resolveEasing("${name}") returned null`);
    assertClose(fn(0), 0, 1e-4, `${name}(0)`);
    assertClose(fn(1), 1, 1e-4, `${name}(1)`);
    assertClose(resolved(0.4), fn(0.4), 1e-6, `resolveEasing("${name}")(0.4)`);
  }

  // Verify Remotion combinator parity
  assertClose(Easing.easeOutCubic(0.5), Easing.out(Easing.cubic)(0.5), 1e-6, "easeOutCubic === out(cubic)");
  assertClose(Easing.easeInOutQuad(0.3), Easing.inOut(Easing.quad)(0.3), 1e-6, "easeInOutQuad === inOut(quad)");
  assertClose(Easing.easeInSine(0.5), Easing.in(Easing.sin)(0.5), 1e-6, "easeInSine === in(sin)");
  assertClose(Easing.easeOutExpo(0.5), Easing.out(Easing.exp)(0.5), 1e-6, "easeOutExpo === out(exp)");
  assertClose(Easing.easeOutCirc(0.5), Easing.out(Easing.circle)(0.5), 1e-6, "easeOutCirc === out(circle)");
  assertClose(Easing.easeOutBack(0.5), Easing.out(Easing.back())(0.5), 1e-6, "easeOutBack === out(back())");
  assertClose(Easing.easeOutBounce(0.5), Easing.bounce(0.5), 1e-6, "easeOutBounce === bounce");
  assertClose(Easing.easeInBounce(0.5), 1 - Easing.bounce(0.5), 1e-6, "easeInBounce === 1 - bounce(1-t)");
  assertClose(Easing.easeInOutBounce(0.5), 0.5, 1e-6, "easeInOutBounce(0.5)");

  // Verify kebab-case / case-insensitive lookup & unknown fallback
  if (!resolveEasing("ease-out-cubic")) throw new Error("kebab ease-out-cubic failed");
  if (!resolveEasing("ease-in-out")) throw new Error("kebab ease-in-out failed");
  if (resolveEasing("notAnEasing") !== null) throw new Error("unknown easing should return null");

  // Verify interpolate and interpolateColor with named curves
  const v = interpolate(15, [0, 30], [0, 100], { easing: "easeOutCubic" });
  assertClose(v, 87.5, 1e-4, "interpolate easeOutCubic midpoint");
  const cCubic = interpolateColor(15, [0, 30], ["#000000", "#ffffff"], { easing: "easeOutCubic" });
  const cLinear = interpolateColor(15, [0, 30], ["#000000", "#ffffff"], { easing: "linear" });
  if (cCubic === cLinear) throw new Error("interpolateColor ignored named easing easeOutCubic");

  return (
    <AbsoluteFill bg="#0f172a">
      <Box
        key="motion-box"
        absolute
        top={40}
        width={40}
        height={40}
        bg={cCubic}
        motion={(el) => {
          const tl = el.timeline("slide");
          const x = tl.tween({ from: 0, to: 100, durationMs: 1000, ease: "easeOutCubic" });
          if (f === 15) {
            // At 500ms / 1000ms, easeOutCubic(0.5) = 0.875 => x = 87.5
            assertClose(x, 87.5, 1.0, "Go timeline easeOutCubic midpoint");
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
