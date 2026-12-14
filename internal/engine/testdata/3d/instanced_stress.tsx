import { Composition, useFrame, useAssets } from "anonmotion";
import {
  ThreeCanvas,
  Group,
  Mesh,
  InstancedMesh,
  HemisphereLight,
  DirectionalLight,
  BoxGeometry,
  SphereGeometry,
  TorusKnotGeometry,
  CatmullRomCurve3,
  Vector3,
  pathCamera,
  mergeGeometries,
  composeInstanceMatrices,
} from "@anonmotion/three";

const INSTANCE_COUNT = 2000;

function Stress3D() {
  const f = useFrame();
  const { cubeGeo, mergedGeo } = useAssets<{ cubeGeo: any; mergedGeo: any }>();
  const t = f.seconds;

  const positions = new Float32Array(INSTANCE_COUNT * 3);
  const rotations = new Float32Array(INSTANCE_COUNT * 3);
  const scales = new Float32Array(INSTANCE_COUNT);
  const colors = new Float32Array(INSTANCE_COUNT * 4);

  for (let i = 0; i < INSTANCE_COUNT; i++) {
    const frac = i / INSTANCE_COUNT;
    const angle = frac * Math.PI * 16 + t * 0.6;
    const r = 1.8 + frac * 5.2;
    const p = i * 3;
    positions[p] = Math.cos(angle) * r;
    positions[p + 1] = Math.sin(frac * Math.PI * 10 + t * 1.4) * 1.6;
    positions[p + 2] = Math.sin(angle) * r;
    rotations[p] = angle * 0.5;
    rotations[p + 1] = angle + t;
    scales[i] = 0.14 + 0.08 * Math.sin(frac * Math.PI * 4);
    const c = i * 4;
    colors[c] = 0.2 + 0.75 * frac;
    colors[c + 1] = 0.55;
    colors[c + 2] = 0.95 - 0.5 * frac;
    colors[c + 3] = 1.0;
  }
  const matrices = composeInstanceMatrices(positions, rotations, scales);

  const curve: [number, number, number][] = [
    [-5, 2.5, 9],
    [0, 3.2, 8.5],
    [5, 2.2, 9],
  ];
  const cam = pathCamera({ curve, progress: f.progress, lookAt: [0, 0, 0], fov: 42, aspect: 640 / 360 });

  return (
    <ThreeCanvas fill msaa={4} shadows="pcf" environment="room" clearColor="#080c18" camera={cam}>
      <HemisphereLight color="#fff8f0" groundColor="#1e293b" intensity={0.7} />
      <DirectionalLight position={[6, 9, 8]} intensity={1.6} castShadow />

      <Group position={[0, 0, 0]} rotation={[0, t * 0.5, 0]}>
        <Mesh
          geometry={mergedGeo}
          castShadow
          receiveShadow
          material={{ type: "physical", color: "#38bdf8", roughness: 0.15, metalness: 0.4, clearcoat: 1.0 }}
        />
        <InstancedMesh
          geometry={cubeGeo}
          count={INSTANCE_COUNT}
          matrices={matrices}
          colors={colors}
          material={{ type: "standard", roughness: 0.3, metalness: 0.75 }}
        />
      </Group>
    </ThreeCanvas>
  );
}

export default (
  <Composition
    id="stress-3d"
    width={640}
    height={360}
    fps={30}
    durationInFrames={15}
    component={Stress3D}
    setup={(assets) => {
      // Verify lazy JS hydration on Go-built BufferGeometry still works when inspected:
      const sphere = new SphereGeometry(0.9, 24, 16);
      sphere.computeBoundingBox();
      if (!sphere.boundingBox || sphere.boundingBox.max.y < 0.85) {
        throw new Error("lazy BufferGeometry.computeBoundingBox failed");
      }
      if (!sphere.attributes.position || sphere.attributes.position.count < 100) {
        throw new Error("lazy BufferGeometry.attributes.position hydration failed");
      }
      // Verify native Go mergeGeometries fast path:
      const knot = new TorusKnotGeometry(0.55, 0.16, 48, 8);
      const merged = mergeGeometries([sphere, knot]);
      // Verify Go-accelerated CatmullRomCurve3 directly:
      const c = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(5, 0, 0), new Vector3(10, 0, 0)]);
      const mid = c.getPointAt(0.5);
      if (Math.abs(mid.x - 5) > 0.1 || Math.abs(c.getLength() - 10) > 0.1) {
        throw new Error(`CatmullRomCurve3 mismatch: mid=${mid.x}, len=${c.getLength()}`);
      }
      return {
        cubeGeo: assets.geometry(new BoxGeometry(1, 1, 1)),
        mergedGeo: assets.geometry(merged),
      };
    }}
  />
);
