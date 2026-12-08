import {
  Composition,
  AbsoluteFill,
  Box,
  Column,
  Row,
  Text,
  Easing,
  useCurrentFrame,
  useMotionTiming,
  StaggeredMotion,
  AnimatedText,
  TypeWriter,
  AnimatedCounter,
  GradientTransition,
} from "anonmotion";
import {
  useMotionTiming as useMotionTimingSub,
  StaggeredMotion as StaggeredMotionSub,
  AnimatedText as AnimatedTextSub,
  TypeWriter as TypeWriterSub,
  AnimatedCounter as AnimatedCounterSub,
  GradientTransition as GradientTransitionSub,
} from "@anonmotion/animation";

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

function ShowcaseScene() {
  const f = useCurrentFrame();

  // Verify subpath & umbrella export identity
  if (
    useMotionTiming !== useMotionTimingSub ||
    StaggeredMotion !== StaggeredMotionSub ||
    AnimatedText !== AnimatedTextSub ||
    TypeWriter !== TypeWriterSub ||
    AnimatedCounter !== AnimatedCounterSub ||
    GradientTransition !== GradientTransitionSub
  ) {
    throw new Error("subpath and umbrella exports diverged");
  }

  // 1. useMotionTiming assertions
  const tBasic = useMotionTiming({ frame: 15, delay: 0, duration: 30, easing: Easing.out(Easing.cubic) });
  assertClose(tBasic.progress, 0.5, 1e-6, "tBasic.progress");
  assertClose(tBasic.eased, 0.875, 1e-4, "tBasic.eased");
  if (!tBasic.started || tBasic.finished) throw new Error("tBasic started/finished mismatch");

  const tFrames = useMotionTiming({ frame: 40, frames: [10, 40] });
  assertClose(tFrames.progress, 1, 1e-6, "tFrames.progress");
  if (!tFrames.finished) throw new Error("tFrames should be finished");

  const tFwd = useMotionTiming({ frame: 20, delay: 0, duration: 20, stagger: 5, index: 2, count: 4, staggerDirection: "forward" });
  assertClose(tFwd.startFrame, 10, 1e-6, "tFwd startFrame");
  assertClose(tFwd.progress, 0.5, 1e-6, "tFwd progress");

  const tRev = useMotionTiming({ frame: 20, delay: 0, duration: 20, stagger: 5, index: 0, count: 4, staggerDirection: "reverse" });
  assertClose(tRev.startFrame, 15, 1e-6, "tRev startFrame");
  assertClose(tRev.progress, 0.25, 1e-6, "tRev progress");

  const tCenterMid = useMotionTiming({ frame: 10, delay: 0, duration: 20, stagger: 10, index: 1, count: 3, staggerDirection: "center" });
  const tCenterEdge = useMotionTiming({ frame: 10, delay: 0, duration: 20, stagger: 10, index: 0, count: 3, staggerDirection: "center" });
  assertClose(tCenterMid.startFrame, 0, 1e-6, "tCenterMid startFrame");
  assertClose(tCenterEdge.startFrame, 10, 1e-6, "tCenterEdge startFrame");

  const tRandA = useMotionTiming({ frame: 10, stagger: 10, index: 1, count: 5, staggerDirection: "random", seed: "s1" });
  const tRandB = useMotionTiming({ frame: 10, stagger: 10, index: 1, count: 5, staggerDirection: "random", seed: "s1" });
  if (tRandA.startFrame !== tRandB.startFrame) throw new Error("random stagger not deterministic");

  return (
    <GradientTransition
      fill
      duration={30}
      gradients={[
        { type: "linear", angle: 0, colors: ["#1d4ed8", "#0f172a"] },
        { type: "linear", angle: 90, stops: [{ color: "#f97316", at: 0 }, { color: "#ec4899", at: 0.5 }, { color: "#7c3aed", at: 1 }] },
      ]}
    >
      <Column fill padding={20} gap={12}>
        <AnimatedText
          fontSize={24}
          bold
          color="#ffffff"
          transition={{
            split: "word",
            splitStagger: 4,
            duration: 15,
            y: [16, 0],
            opacity: [0, 1],
            easing: Easing.out(Easing.cubic),
          }}
        >
          Hello AnonMotion World
        </AnimatedText>

        <AnimatedText
          fontSize={18}
          color="#e2e8f0"
          transition={{
            split: "character",
            splitStagger: 2,
            duration: 12,
            opacity: [0, 1],
            scale: [0.7, 1],
          }}
        >
          你好 Motion
        </AnimatedText>

        <AnimatedText
          fontSize={16}
          color="#38bdf8"
          transition={{
            split: "none",
            duration: 10,
            opacity: [0, 1],
            cycle: { texts: ["First", "Second"], itemDuration: 15 },
          }}
        />

        <AnimatedText
          fontSize={14}
          color="#cbd5e1"
          transition={{ split: "line", splitStagger: 5, duration: 10, opacity: [0, 1] }}
          text={"Line One\nLine Two"}
        />

        <Row gap={16} align="center">
          <TypeWriter
            text={["Build fast.", "Render pure Go."]}
            typeSpeed={1}
            deleteSpeed={1}
            pauseAfterType={6}
            pauseAfterDelete={2}
            errorRate={0.2}
            variance={0.2}
            seed="tw-test"
            fontSize={16}
            color="#f8fafc"
            cursorColor="#38bdf8"
          />
          <AnimatedCounter
            values={[0, 12500]}
            duration={30}
            easing={Easing.out(Easing.quad)}
            prefix="$"
            postfix="+"
            separator=","
            fontSize={18}
            bold
            color="#4ade80"
          />
          <AnimatedCounter
            values={[0, 99.5]}
            duration={30}
            toFixed={1}
            postfix="%"
            fontSize={16}
            color="#fbbf24"
          />
        </Row>

        <StaggeredMotion
          direction="row"
          gap={10}
          transition={{
            stagger: 4,
            duration: 16,
            y: [20, 0],
            opacity: [0, 1],
            scale: [0.8, 1],
            backgroundColor: ["#334155", "#22c55e"],
            easing: Easing.out(Easing.cubic),
          }}
        >
          <Box key="a" width={36} height={36} radius={6} />
          <Box key="b" width={36} height={36} radius={6} />
          <Box key="c" width={36} height={36} radius={6} />
        </StaggeredMotion>

        <Row gap={10}>
          <GradientTransition
            width={80}
            height={40}
            cornerRadius={8}
            duration={30}
            gradients={[
              { type: "radial", centerX: 0.3, centerY: 0.5, from: "#38bdf8", to: "#020617" },
              { type: "radial", centerX: 0.7, centerY: 0.5, from: "#f43f5e", to: "#020617" },
            ]}
          />
          <GradientTransition
            width={80}
            height={40}
            cornerRadius={8}
            duration={30}
            gradients={[
              { type: "conic", angle: 0, colors: ["#f59e0b", "#10b981", "#f59e0b"] },
              { type: "conic", angle: 180, colors: ["#ec4899", "#6366f1", "#ec4899"] },
            ]}
          />
        </Row>

        {f >= 0 && (
          <StaggeredMotion
            transition={{
              duration: 30,
              x: [0, 40],
              opacity: [0.4, 1],
              blur: [4, 0],
              rotate: [-6, 0],
            }}
          >
            <Text fontSize={14} color="#f1f5f9">Single StaggeredMotion</Text>
          </StaggeredMotion>
        )}
      </Column>
    </GradientTransition>
  );
}

export default () => (
  <Composition
    id="motion-components"
    component={ShowcaseScene}
    width={480}
    height={320}
    fps={30}
    durationInFrames={31}
  />
);
