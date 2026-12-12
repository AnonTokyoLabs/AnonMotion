import {
  Composition,
  AbsoluteFill,
  Box,
  Particles,
  Spawner,
  Behavior,
  useCurrentFrame,
} from "anonmotion";
import {
  simulateParticles,
  createGravity,
  createDrag,
  createWiggle,
  createSpin,
  createScaleOverLife,
  createOpacityOverLife,
  type Particle,
} from "@anonmotion/particles";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function assertClose(actual: number, expected: number, tol: number, label: string) {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected} ±${tol}, got ${actual}`);
  }
}

function runPhysicsChecks() {
  // 1. Exact equivalence: O(1) closed-form fast path vs general step-by-step replay path
  const spawner = {
    id: "eq",
    burst: 4,
    position: [20, 30, -10] as const,
    area: { width: 40, height: 20, depth: 10 },
    velocity: { x: 4, y: -6, z: 2, varianceX: 1.5, varianceY: 1, varianceZ: 0.5 },
    lifespan: 60,
    scale: 1.2,
    scaleVariance: 0.2,
    rotation: 15,
    rotationVariance: 10,
  };
  const sharedBehaviors = [
    createGravity({ x: 0.08, y: 0.35, z: -0.1, varianceY: 0.08 }),
    createDrag(0.95, 0.02),
    createSpin({ x: 2, y: -3, z: 5, varianceZ: 1.5 }),
    createScaleOverLife([0.5, 1.5, 0], { startVariance: 0.1, endVariance: 0.05 }),
    createOpacityOverLife([0, 1, 1, 0], 0.05, 0.05),
  ];
  const noopCustom = () => {};

  for (const frame of [0, 1, 12, 12.5, 35]) {
    const fast = simulateParticles({ frame, fps: 30, spawners: [spawner], behaviors: sharedBehaviors });
    const replay = simulateParticles({
      frame,
      fps: 30,
      spawners: [spawner],
      behaviors: [...sharedBehaviors, noopCustom],
    });
    assert(fast.length === 4 && replay.length === 4, `frame ${frame}: expected 4 particles`);
    for (let i = 0; i < fast.length; i++) {
      const a = fast[i], b = replay[i];
      assertClose(a.position.x, b.position.x, 1e-6, `f=${frame}[${i}].pos.x`);
      assertClose(a.position.y, b.position.y, 1e-6, `f=${frame}[${i}].pos.y`);
      assertClose(a.position.z, b.position.z, 1e-6, `f=${frame}[${i}].pos.z`);
      assertClose(a.velocity.x, b.velocity.x, 1e-6, `f=${frame}[${i}].vel.x`);
      assertClose(a.velocity.y, b.velocity.y, 1e-6, `f=${frame}[${i}].vel.y`);
      assertClose(a.velocity.z, b.velocity.z, 1e-6, `f=${frame}[${i}].vel.z`);
      assertClose(a.rotation, b.rotation, 1e-6, `f=${frame}[${i}].rotation`);
      assertClose(a.rotateX, b.rotateX, 1e-6, `f=${frame}[${i}].rotateX`);
      assertClose(a.rotateY, b.rotateY, 1e-6, `f=${frame}[${i}].rotateY`);
      assertClose(a.scale, b.scale, 1e-6, `f=${frame}[${i}].scale`);
      assertClose(a.opacity, b.opacity, 1e-6, `f=${frame}[${i}].opacity`);
    }
  }

  // 2. Determinism across arbitrary frame order
  const runA = simulateParticles({ frame: 20, spawners: [spawner], behaviors: sharedBehaviors });
  simulateParticles({ frame: 5, spawners: [spawner], behaviors: sharedBehaviors });
  const runB = simulateParticles({ frame: 20, spawners: [spawner], behaviors: sharedBehaviors });
  for (let i = 0; i < runA.length; i++) {
    assert(runA[i].position.x === runB[i].position.x, "non-deterministic x");
    assert(runA[i].seed === runB[i].seed, "non-deterministic seed");
  }

  // 3. Emission controls: delay, duration, max, startFrame
  const beforeDelay = simulateParticles({ frame: 9, spawners: [{ id: "d", delay: 10, burst: 4, lifespan: 20 }] });
  const atDelay = simulateParticles({ frame: 10, spawners: [{ id: "d", delay: 10, burst: 4, lifespan: 20 }] });
  assert(beforeDelay.length === 0, `expected 0 before delay, got ${beforeDelay.length}`);
  assert(atDelay.length === 4 && atDelay[0].age === 0, "expected 4 at delay with age=0");

  const windowed = simulateParticles({ frame: 20, spawners: [{ id: "w", rate: 1, duration: 5, lifespan: 30 }] });
  assert(windowed.length === 5, `expected 5 particles within duration=5, got ${windowed.length}`);

  const capped = simulateParticles({ frame: 20, spawners: [{ id: "m", rate: 2, max: 6, lifespan: 40 }] });
  assert(capped.length === 6, `expected max=6 particles, got ${capped.length}`);

  const prewarmed = simulateParticles({ frame: 0, spawners: [{ id: "pw", rate: 1, startFrame: 15, lifespan: 20 }] });
  assert(prewarmed.length === 16, `expected 16 prewarmed particles, got ${prewarmed.length}`);

  // 4. Shapes & polar/radial velocities
  const ring = simulateParticles({
    frame: 0,
    spawners: [{ id: "ring", burst: 12, shape: "ring", area: { width: 100, height: 100 }, velocity: { radial: 4 } }],
  });
  for (const pt of ring) {
    assertClose(Math.hypot(pt.position.x, pt.position.y), 50, 1e-4, "ring radius");
    assertClose(Math.hypot(pt.velocity.x, pt.velocity.y), 4, 1e-4, "ring radial speed");
  }

  const circle = simulateParticles({
    frame: 0,
    spawners: [{ id: "circ", burst: 20, shape: "circle", area: { width: 80, height: 80 } }],
  });
  for (const pt of circle) {
    assert(Math.hypot(pt.position.x, pt.position.y) <= 40 + 1e-4, "circle point outside radius");
  }

  const sphere = simulateParticles({
    frame: 0,
    spawners: [{ id: "sph", burst: 20, shape: "sphere", area: { width: 60, height: 60, depth: 60 } }],
  });
  for (const pt of sphere) {
    assert(Math.hypot(pt.position.x, pt.position.y, pt.position.z) <= 30 + 1e-4, "sphere point outside radius");
  }

  const polar = simulateParticles({
    frame: 0,
    spawners: [{ id: "pol", burst: 1, velocity: { angle: 0, spread: 0, speed: 5 } }],
  });
  assertClose(polar[0].velocity.x, 5, 1e-6, "polar vx");
  assertClose(polar[0].velocity.y, 0, 1e-6, "polar vy");

  // 5. Wiggle determinism
  const wigSp = { id: "wig", burst: 3, lifespan: 40 };
  const wigBeh = [createWiggle(0.8, 0.7, 0.2), createDrag(0.96)];
  const w1 = simulateParticles({ frame: 18, spawners: [wigSp], behaviors: wigBeh });
  const w2 = simulateParticles({ frame: 18, spawners: [wigSp], behaviors: wigBeh });
  assert(w1.length === 3, "wiggle count");
  let moved = false;
  for (let i = 0; i < w1.length; i++) {
    assert(w1[i].position.x === w2[i].position.x && w1[i].position.y === w2[i].position.y, "wiggle non-deterministic");
    if (Math.abs(w1[i].position.x) > 1e-3 || Math.abs(w1[i].position.y) > 1e-3) moved = true;
  }
  assert(moved, "wiggle did not move particles");

  // 6. Depth sorting
  const depthSorted = simulateParticles({
    frame: 0,
    sortBy: "depth",
    spawners: [{ id: "dep", burst: 10, shape: "rect", area: { width: 10, height: 10, depth: 200 } }],
  });
  for (let i = 1; i < depthSorted.length; i++) {
    assert(depthSorted[i].position.z >= depthSorted[i - 1].position.z, "depth sort violated");
  }
}

function ParticlesScene() {
  const f = useCurrentFrame();
  if (f === 0) runPhysicsChecks();

  return (
    <AbsoluteFill bg="#0f172a">
      <Particles centered>
        <Spawner
          id="probe-ballistic"
          burst={1}
          position={[40, 40]}
          velocity={{ x: 8, y: 0 }}
          lifespan={40}
        >
          <Behavior gravity={{ y: 0.4 }} />
          <Box width={20} height={20} bg="#22c55e" />
        </Spawner>

        <Spawner
          id="variants"
          burst={6}
          position={{ x: 160, y: 100 }}
          shape="ring"
          area={{ width: 64, height: 64 }}
          velocity={{ radial: 1.2 }}
          lifespan={40}
        >
          <Behavior opacity={[1, 1, 0.3]} spin={4} />
          <Box width={10} height={10} bg="#38bdf8" />
          <Box width={10} height={10} bg="#f43f5e" />
        </Spawner>

        <Spawner id="render-fn" burst={1} position={[280, 40]} lifespan={40}>
          {(pt: Particle) => {
            assert(pt.id === "render-fn-0", `unexpected render-fn id: ${pt.id}`);
            assertClose(pt.age, f, 1e-4, "render-fn age");
            return <Box width={16} height={16} bg="#f59e0b" />;
          }}
        </Spawner>

        <Spawner
          id="stagger-life"
          burst={1}
          position={[40, 150]}
          lifespan={40}
          transition={{ scale: [0.6, 1.2], opacity: [0.5, 1] }}
        >
          <Box width={14} height={14} bg="#a855f7" />
        </Spawner>
      </Particles>

      <Particles
        container={false}
        renderParticle={(pt, child) => (
          <Box
            key={pt.id}
            absolute
            left={0}
            top={0}
            translateX={pt.position.x}
            translateY={pt.position.y}
            translatePercent={[-50, -50]}
          >
            {child}
          </Box>
        )}
      >
        <Spawner id="custom-wrap" burst={1} position={[280, 160]} lifespan={40}>
          <Box width={16} height={16} bg="#ec4899" />
        </Spawner>
      </Particles>
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="particles"
    component={ParticlesScene}
    width={320}
    height={200}
    fps={30}
    durationInFrames={40}
  />
);
