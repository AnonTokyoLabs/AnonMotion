import { Composition, useAssets, useFrame } from "anonmotion";
import { ThreeCanvas, PerspectiveCamera, DirectionalLight, Model, NeutralToneMapping } from "@anonmotion/three";

function GLBAndHDRIScene() {
  const f = useFrame();
  const { prop, env } = useAssets<{ prop: any; env: any }>();

  if (!prop || prop.meshCount !== 1) {
    throw new Error("expected GLB model with 1 mesh part");
  }
  if (!env || env.width !== 16 || env.height !== 8) {
    throw new Error("expected 16x8 HDRI handle");
  }

  return (
    <ThreeCanvas
      fill
      msaa={4}
      toneMapping={NeutralToneMapping}
      environment={env}
      environmentIntensity={1.0}
      envBackground
      backgroundBlurriness={0.2}
    >
      <PerspectiveCamera fov={45} position={[0, 0, 5]} lookAt={[0, 0, 0]} />
      <DirectionalLight position={[2, 4, 6]} intensity={1.4} />
      <Model src={prop} position={[0, 0, 0]} rotation={[0, f.index * 0.05, 0]} />
    </ThreeCanvas>
  );
}

export default () => (
  <Composition
    id="glb-hdri-test"
    component={GLBAndHDRIScene}
    width={160}
    height={160}
    fps={30}
    durationInFrames={3}
    setup={(assets) => ({
      prop: assets.gltf("./test_prop.glb"),
      env: assets.hdri("./test_sky.hdr"),
    })}
  />
);
