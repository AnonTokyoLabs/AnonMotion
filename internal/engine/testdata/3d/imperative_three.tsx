import { Composition } from "anonmotion";
import {
  ThreeCanvas,
  Scene,
  PerspectiveCamera,
  Mesh,
  InstancedMesh,
  InstancedBufferAttribute,
  Matrix4,
  Vector3,
  Color,
  DirectionalLight,
  HemisphereLight,
  SphereGeometry,
  BoxGeometry,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
} from "@anonmotion/three";

const sphereGeo = new SphereGeometry(1.1, 32, 24);
const boxGeo = new BoxGeometry(0.25, 0.25, 0.25);

function ImperativeThreeScene() {
  return (
    <ThreeCanvas
      fill
      msaa={4}
      shadows="pcf"
      toneMapping={NeutralToneMapping}
      environment="room"
      clearColor="#0f172a"
      render={({ aspect, frame }) => {
        const scene = new Scene();
        const camera = new PerspectiveCamera(42, aspect, 0.1, 100);
        camera.position.set(0, 1.2, 5.5);
        camera.lookAt(0, 0, 0);

        scene.add(new HemisphereLight(0xfff8f0, 0x1e293b, 0.6));
        const dir = new DirectionalLight(0xffffff, 1.5);
        dir.position.set(4, 7, 6);
        dir.castShadow = true;
        scene.add(dir);

        const baseMat = new MeshPhysicalMaterial({ color: 0xf472b6, roughness: 0.1, metalness: 0.2, clearcoat: 1.0 });
        const ball = new Mesh(sphereGeo, baseMat.clone());
        ball.rotation.y = frame.seconds;
        ball.castShadow = true;
        scene.add(ball);

        const inst = new InstancedMesh(boxGeo, new MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.8, roughness: 0.2 }), 8);
        if (!(inst.instanceMatrix instanceof InstancedBufferAttribute)) {
          throw new Error("InstancedMesh.instanceMatrix must be an InstancedBufferAttribute");
        }
        const m = new Matrix4();
        const checkM = new Matrix4();
        const checkC = new Color();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + frame.seconds;
          m.makeTranslation(Math.cos(a) * 2.1, Math.sin(a) * 0.4, Math.sin(a) * 2.1);
          inst.setMatrixAt(i, m);
          inst.setColorAt(i, 0x38bdf8);
        }
        inst.getMatrixAt(0, checkM);
        inst.getColorAt(0, checkC);
        if (Math.abs(checkM.elements[15] - 1) > 1e-4 || checkC.b < 0.5) {
          throw new Error("InstancedMesh.getMatrixAt / getColorAt roundtrip failed");
        }
        scene.add(inst);
        void Vector3;
        return { scene, camera };
      }}
    />
  );
}

export default () => (
  <Composition id="imperative-three" component={ImperativeThreeScene} width={200} height={200} fps={30} durationInFrames={5} />
);
