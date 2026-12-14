import { Composition, useFrame } from "anonmotion";
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  HemisphereLight,
  LoopOnce,
  MeshToonMaterial,
  PerspectiveCamera,
  Quaternion,
  QuaternionKeyframeTrack,
  ThreeCanvas,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "@anonmotion/three";

let _barGeo: CylinderGeometry | null = null;
function getBarGeo(): CylinderGeometry {
  if (_barGeo) return _barGeo;
  const geo = new CylinderGeometry(0.42, 0.42, 4.0, 12, 8, false);
  geo.translate(0, 2.0, 0); // base at y=0, tip at y=4
  const pos = geo.getAttribute("position")!;
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = Math.max(0, Math.min(4, pos.getY(i)));
    if (y <= 1.6) {
      si[i * 4] = 0;
      sw[i * 4] = 1;
    } else if (y >= 2.4) {
      si[i * 4] = 1;
      sw[i * 4] = 1;
    } else {
      const w1 = (y - 1.6) / 0.8;
      si[i * 4] = 0;
      si[i * 4 + 1] = 1;
      sw[i * 4] = 1 - w1;
      sw[i * 4 + 1] = w1;
    }
  }
  geo.setAttribute("skinIndex", new Uint16BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new Float32BufferAttribute(sw, 4));
  _barGeo = geo;
  return geo;
}

function SkinnedScene() {
  const f = useFrame();
  const root = new Bone();
  root.name = "RootBone";
  const tip = new Bone();
  tip.name = "TipBone";
  tip.position.set(0, 2.0, 0);
  root.add(tip);

  const skeleton = new Skeleton([root, tip]);

  // Bend upper half -85 degrees around Z (to the right!) over 0..1s
  const q0 = new Quaternion();
  const q1 = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI * 0.47);
  const track = new QuaternionKeyframeTrack(
    "TipBone.quaternion",
    [0, 1.0],
    [q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w],
  );
  const clip = new AnimationClip("BendRight", 1.0, [track]);
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(f.exact / 15.0);
  root.updateMatrixWorld(true);

  return (
    <ThreeCanvas fill msaa={4} clearColor="#090d1a" toneMapping="none">
      <PerspectiveCamera makeDefault fov={40} position={[0, 2.0, 9.0]} lookAt={[0, 2.0, 0]} />
      <HemisphereLight color="#ffffff" groundColor="#334155" intensity={0.8} />
      <DirectionalLight position={[4, 8, 8]} intensity={1.2} />
      <SkinnedMesh geometry={getBarGeo()} skeleton={skeleton} cacheKey={4201}>
        <MeshToonMaterial color="#38bdf8" side={DoubleSide} />
      </SkinnedMesh>
    </ThreeCanvas>
  );
}

export default () => (
  <Composition
    id="skinning-and-toon"
    component={SkinnedScene}
    width={256}
    height={256}
    fps={30}
    durationInFrames={30}
  />
);
