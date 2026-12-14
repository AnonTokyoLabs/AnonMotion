import { Composition, Box, Text, Easing, useCurrentFrame } from "anonmotion";
import {
  DEG2RAD,
  Transform3D,
  interpolateTransform,
  Object3D,
  Matrix4,
  ThreeCanvas,
  Step,
  Element3D,
  useThree,
} from "@anonmotion/three";

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

function StepProbe({ expectIndex }: { expectIndex: number }) {
  const f = useCurrentFrame();
  const { camera, cameraTransform, activeStep, activeStepIndex, steps, transitionProgress, projectToScreen } = useThree();

  if (!activeStep) throw new Error("activeStep null inside ThreeCanvas");
  if (steps.length !== 2) throw new Error(`expected 2 steps, got ${steps.length}`);
  if (activeStepIndex !== activeStep.index) throw new Error("activeStepIndex mismatch");
  if (!(camera instanceof Object3D)) throw new Error("camera must be a Camera3DBase extending Object3D");
  const proj = projectToScreen([0, 0, -500]);
  if (!Number.isFinite(proj.x) || !Number.isFinite(proj.y)) throw new Error("projectToScreen non-finite");

  if (f === 0 && expectIndex === 0) {
    if (activeStep.index !== 0 || activeStep.id !== "intro" || activeStep.isTransitioning) {
      throw new Error(`frame 0 unexpected activeStep: ${JSON.stringify(activeStep)}`);
    }
    assertClose(cameraTransform.position[0], 0, 1e-4, "frame 0 cam.x");
    assertClose(cameraTransform.position[2], 0, 1e-4, "frame 0 cam.z");
  }
  if (f === 40 && expectIndex === 1) {
    if (activeStep.index !== 1 || !activeStep.isTransitioning) {
      throw new Error(`frame 40 expected transitioning step 1, got ${JSON.stringify(activeStep)}`);
    }
    assertClose(transitionProgress, 0.5, 1e-4, "frame 40 transitionProgress");
    assertClose(cameraTransform.position[0], 200, 1e-3, "frame 40 cam.x");
  }
  if (f === 55 && expectIndex === 1) {
    if (activeStep.index !== 1 || activeStep.id !== "second" || activeStep.isTransitioning) {
      throw new Error(`frame 55 expected settled step 1, got ${JSON.stringify(activeStep)}`);
    }
    assertClose(cameraTransform.position[0], 400, 1e-4, "frame 55 cam.x");
    assertClose(cameraTransform.position[2], -200, 1e-4, "frame 55 cam.z");
  }

  return <Text fontSize={14} color="#ffffff">{activeStep.id}</Text>;
}

function Scene3DTest() {
  // 1. Transform3D algebra: compose, invert, apply, basis, toEuler, toMatrix4/fromMatrix4/fromObject3D
  const t1 = Transform3D.identity().translate(100, -40, 200).rotateY(35).rotateX(-15).scale(2);
  const ident = t1.multiply(t1.invert());
  assertClose(ident.position[0], 0, 1e-4, "inv x");
  assertClose(ident.position[1], 0, 1e-4, "inv y");
  assertClose(ident.position[2], 0, 1e-4, "inv z");
  assertClose(ident.scaling[0], 1, 1e-4, "inv scale");
  const [irx, iry, irz] = ident.toEuler();
  assertClose(irx, 0, 1e-3, "inv rx");
  assertClose(iry, 0, 1e-3, "inv ry");
  assertClose(irz, 0, 1e-3, "inv rz");

  const mat = t1.toMatrix4(new Matrix4());
  const round = Transform3D.fromMatrix4(mat);
  assertClose(round.position[0], t1.position[0], 1e-3, "fromMatrix4 px");
  assertClose(round.scaling[0], 2, 1e-3, "fromMatrix4 sx");

  const node = new Object3D();
  node.position.set(12, 34, 56);
  node.scale.set(2, 2, 2);
  const fromObj = Transform3D.fromObject3D(node);
  assertClose(fromObj.position[0], 12, 1e-4, "fromObject3D x");
  assertClose(fromObj.scaling[1], 2, 1e-4, "fromObject3D sy");

  const pt = t1.apply([10, 20, -5]);
  const ptBack = t1.invert().apply(pt);
  assertClose(ptBack[0], 10, 1e-4, "apply inv x");
  assertClose(ptBack[1], 20, 1e-4, "apply inv y");
  assertClose(ptBack[2], -5, 1e-4, "apply inv z");

  // 2. Three.js-style lookAt: camera at (400, 0, 400) aiming at origin places origin at (0, 0, -565.685)
  const camAim = Transform3D.from({ position: [400, 0, 400], lookAt: [0, 0, 0] });
  const originInCam = camAim.invert().apply([0, 0, 0]);
  assertClose(originInCam[0], 0, 1e-3, "lookAt centered x");
  assertClose(originInCam[1], 0, 1e-3, "lookAt centered y");
  assertClose(originInCam[2], -Math.hypot(400, 400), 1e-3, "lookAt depth -Z");

  // 3. Quaternion SLERP via .lerp(): rotation in radians (-170 deg -> +170 deg passes through 180 deg)
  const qA = Transform3D.from({ rotation: [0, -170 * DEG2RAD, 0] });
  const qB = Transform3D.from({ rotation: [0, 170 * DEG2RAD, 0] });
  const qMid = qA.lerp(qB, 0.5);
  assertClose(qMid.applyDirection([0, 0, 1])[2], -1, 1e-4, "SLERP shortest path");

  // 4. Single interpolateTransform with two-endpoint span [0, 60]
  const k0 = Transform3D.from({ position: [0, 0, 0], rotation: [0, 0, 0] });
  const k1 = Transform3D.from({ position: [100, 0, 0], rotation: [0, 0, Math.PI / 2] });
  const k2 = Transform3D.from({ position: [200, 0, 0], rotation: [0, 0, Math.PI] });
  const kMid = interpolateTransform(30, [0, 60], [k0, k1, k2]);
  assertClose(kMid.position[0], 100, 1e-4, "interpolateTransform mid x");
  assertClose(kMid.toEuler()[2], 90, 1e-3, "interpolateTransform mid rz");

  return (
    <ThreeCanvas
      perspective={1000}
      stepDuration={30}
      transitionDuration={20}
      easing={Easing.inOut(Easing.cubic)}
      background="#0f172a"
    >
      <Element3D x={0} y={-90} z={-150} rotateY={12}>
        <Box width={40} height={20} bg="#38bdf8" />
      </Element3D>

      <Step id="intro" position={[0, 0, 0]} duration={30}>
        <Box width={80} height={80} bg="#22c55e" align="center" justify="center">
          <StepProbe expectIndex={0} />
        </Box>
      </Step>

      <Step id="second" position={[400, 0, -200]} duration={40} transitionDuration={20}>
        <Box width={80} height={80} bg="#f43f5e" align="center" justify="center">
          <StepProbe expectIndex={1} />
        </Box>
      </Step>
    </ThreeCanvas>
  );
}

export default () => (
  <Composition
    id="scene-3d"
    component={Scene3DTest}
    width={320}
    height={200}
    fps={30}
    durationInFrames={70}
  />
);
