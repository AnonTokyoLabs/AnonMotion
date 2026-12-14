import { Composition, useFrame } from "anonmotion";
import { createVirtualCanvas } from "@anonmotion/canvas";
import {
  BoxGeometry,
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ThreeCanvas,
  SphereGeometry,
} from "@anonmotion/three";
import { dot, mix, normalize, shader, smoothstep, vec3, vec4 } from "@anonmotion/shader";

let _cached: {
  scene: Scene;
  camera: PerspectiveCamera;
  ball: Mesh;
  decalMat: MeshBasicMaterial;
  hiddenGroup: Group;
} | null = null;

function makeCelMat(r: number, g: number, b: number, shift: number) {
  const baseV = vec3(r, g, b);
  const shadeV = vec3(r * 0.45, g * 0.5, b * 0.65);
  const lo = Math.max(0, 0.45 - shift);
  const hi = Math.min(1, 0.55 - shift);
  const mat = shader.material({
    surface: (ctx) => {
      const N = normalize(ctx.worldNormal);
      const ndl = dot(N, ctx.keyLightDir) * 0.5 + 0.5;
      const band = smoothstep(lo, hi, ndl);
      const col = mix(shadeV, baseV, band);
      return vec4(col.mul(ctx.keyLightColor.mul(0.5).add(vec3(0.5, 0.5, 0.5))), 1.0);
    },
  });
  // Verify shared prototype HLSL accessors remain readable without per-object lazy closures.
  if (typeof mat.hlslSurface !== "string" || !mat.hlslSurface.includes("_user_surface")) {
    throw new Error("missing hlslSurface prototype accessor");
  }
  return mat;
}

function getStage() {
  if (_cached) return _cached;
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 50);
  camera.position.set(0, 0.5, 5.2);
  camera.lookAt(0, 0, 0);

  const hemi = new HemisphereLight("#ffffff", "#556688", 0.9);
  scene.add(hemi);
  const dir = new DirectionalLight("#fff4e6", 1.2);
  dir.position.set(3, 5, 6);
  dir.castShadow = true;
  scene.add(dir);

  // Static VirtualCanvas decal to exercise vcCmdCache + vcBitmapCache across frames.
  const vc = createVirtualCanvas(128, 128);
  const ctx = vc.getContext("2d");
  ctx.fillStyle = "#182238";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(16, 16, 96, 96);
  const decalTex = new CanvasTexture(vc);
  const decalMat = new MeshBasicMaterial({ map: decalTex });
  const wall = new Mesh(new PlaneGeometry(2.2, 2.2), decalMat);
  wall.position.set(-1.35, 0, -0.4);
  scene.add(wall);

  const ball = new Mesh(new SphereGeometry(0.95, 28, 20), makeCelMat(0.96, 0.42, 0.62, 0.05));
  ball.position.set(1.15, 0, 0);
  ball.castShadow = true;
  scene.add(ball);

  // Hidden subtree to verify visible-only matrixWorld sync skips invisible branches safely.
  const hiddenGroup = new Group();
  hiddenGroup.visible = false;
  hiddenGroup.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: "#ff0000" })));
  scene.add(hiddenGroup);

  _cached = { scene, camera, ball, decalMat, hiddenGroup };
  return _cached;
}

function SupersamplePrefetchDemo() {
  const f = useFrame();
  return (
    <ThreeCanvas
      fill
      msaa={4}
      supersample={2}
      sharpen={0.15}
      shadows={PCFSoftShadowMap}
      toneMapping={NeutralToneMapping}
      clearColor="#0b1020"
      render={({ aspect }) => {
        const st = getStage();
        st.camera.aspect = aspect;
        st.camera.updateProjectionMatrix();
        st.ball.rotation.y = f.exact * 0.2;
        st.ball.material = makeCelMat(0.96, 0.42 + (f.exact % 3) * 0.04, 0.62, 0.05);
        return { scene: st.scene, camera: st.camera };
      }}
    />
  );
}

export default () => (
  <Composition
    id="supersample-prefetch"
    component={SupersamplePrefetchDemo}
    width={320}
    height={180}
    fps={30}
    durationInFrames={8}
  />
);
