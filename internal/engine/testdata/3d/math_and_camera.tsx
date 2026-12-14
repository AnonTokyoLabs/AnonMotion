import { Composition, useFrame } from "anonmotion";
import {
  Vector2,
  Vector3,
  Euler,
  Quaternion,
  Matrix4,
  Color,
  Box3,
  CatmullRomCurve3,
  SplineCurve,
  Shape,
  BoxGeometry,
  PlaneGeometry,
  SphereGeometry,
  CylinderGeometry,
  ConeGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  CircleGeometry,
  RingGeometry,
  CapsuleGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  TetrahedronGeometry,
  DodecahedronGeometry,
  LatheGeometry,
  TubeGeometry,
  ExtrudeGeometry,
  mergeGeometries,
  Object3D,
  Scene,
  Group,
  Mesh,
  PerspectiveCamera,
  focalLengthToFov,
  fovToFocalLength,
  dollyZoomFov,
  orbitCamera,
  pathCamera,
  cameraShake,
  interpolateCamera,
  projectToScreen,
  ThreeCanvas,
  DirectionalLight,
} from "@anonmotion/three";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("assertion failed: " + msg);
}
function assertClose(a: number, b: number, tol: number, label: string) {
  if (Math.abs(a - b) > tol) throw new Error(`${label}: got ${a}, want ${b} ±${tol}`);
}

function MathCameraGeoTest() {
  const f = useFrame();

  // 1. Math, Color & Box3
  const v = new Vector3(1, 2, 3).add(new Vector3(3, 2, 1));
  assertClose(v.x, 4, 1e-5, "v.x");
  assertClose(v.y, 4, 1e-5, "v.y");
  const q = new Quaternion().setFromEuler(new Euler(0.3, 0.7, -0.2, "YXZ"));
  const qUnit = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const vRot = new Vector3(1, 0, 0).applyQuaternion(qUnit);
  assertClose(vRot.y, 1, 1e-4, "setFromUnitVectors");
  const qSlerped = new Quaternion().slerpQuaternions(new Quaternion(), qUnit, 0.5);
  assert(Math.abs(qSlerped.w) > 0.5, "slerpQuaternions");

  const m = new Matrix4().compose(new Vector3(1, 2, 3), q, new Vector3(2, 1, 0.5));
  const dp = new Vector3(), dq = new Quaternion(), ds = new Vector3();
  m.decompose(dp, dq, ds);
  assertClose(dp.x, 1, 1e-4, "decompose px");
  assertClose(ds.x, 2, 1e-4, "decompose sx");
  assertClose(ds.z, 0.5, 1e-4, "decompose sz");
  const inv = m.clone().invert();
  const ident = m.clone().multiply(inv);
  assertClose(ident.elements[0], 1, 1e-4, "mat inv 0");
  assertClose(ident.elements[12], 0, 1e-4, "mat inv tx");
  const c = new Color("#ff8000");
  assert(c.r > 0.99 && c.g > 0.2 && c.g < 0.25 && c.b === 0, "Color sRGB->Linear");
  c.offsetHSL(0.1, 0, 0);
  assert(c.r >= 0 && c.g >= 0 && c.b >= 0, "Color.offsetHSL");

  // 2. Unified Object3D scene graph (Camera3DBase extends Object3D!)
  const scn = new Scene();
  const baseObj = new Object3D();
  baseObj.name = "root-node";
  baseObj.userData.tag = "hero";
  const grp = new Group();
  grp.position.set(1, 0, 0);
  const mesh = new Mesh(new BoxGeometry(1, 1, 1));
  mesh.name = "hero-cube";
  mesh.translateX(2);
  mesh.rotateY(0.5);
  const testCam = new PerspectiveCamera(45, 1, 0.1, 100);
  assert(baseObj instanceof Object3D, "new Object3D instanceof Object3D");
  assert(grp instanceof Object3D, "new Group instanceof Object3D");
  assert(mesh instanceof Object3D, "new Mesh instanceof Object3D");
  assert(testCam instanceof Object3D, "PerspectiveCamera instanceof Object3D");
  grp.add(mesh);
  scn.add(baseObj, grp, testCam);
  assert(scn.getObjectByName("hero-cube") === mesh, "getObjectByName");
  let visited = 0;
  scn.traverse(() => { visited++; });
  assert(visited === 5, `traverse expected 5, got ${visited}`);
  const wp = mesh.getWorldPosition(new Vector3());
  assertClose(wp.x, 3, 1e-4, "getWorldPosition x");
  const box = new Box3().setFromObject(grp);
  assert(box.max.x > 3.2 && box.min.x < 2.8, "Box3.setFromObject");
  const cloned = grp.clone(true);
  assert(cloned.children.length === 1 && cloned !== grp, "Object3D.clone");
  cloned.clear();
  assert(cloned.children.length === 0, "Object3D.clear");

  // 3. Curves, Shape (Vector2[] + absellipse), SplineCurve & all 17 geometries
  const curve = new CatmullRomCurve3([[0, 0, 0], [1, 1, 0], [2, 0, 1]]);
  const sp2d = new SplineCurve([[0, 0], [1, 2], [2, 0]]);
  assert(sp2d.getPoints(4).length === 5 && sp2d.getPoint(0.5) instanceof Vector2, "SplineCurve");
  const shape = new Shape([[0, 0], [1, 0], [1, 1], [0, 1]]);
  const sPts = shape.getPoints();
  assert(sPts.length === 4 && sPts[0] instanceof Vector2, "Shape.getPoints returns Vector2[]");
  const oval = new Shape().absellipse(0, 0, 0.5, 0.3, 0, Math.PI * 2, false, 0.2);
  assert(oval.getPoints().length > 10, "Shape.absellipse");

  const geos = [
    new BoxGeometry(1, 1, 1),
    new PlaneGeometry(2, 2),
    new SphereGeometry(1, 16, 12),
    new CylinderGeometry(0.5, 0.5, 2, 16),
    new ConeGeometry(0.6, 1.5, 16),
    new TorusGeometry(1, 0.3, 8, 16),
    new TorusKnotGeometry(1, 0.25, 32, 6),
    new CircleGeometry(1, 16),
    new RingGeometry(0.4, 1, 16),
    new CapsuleGeometry(0.5, 1, 4, 12),
    new IcosahedronGeometry(1, 0),
    new OctahedronGeometry(1, 0),
    new TetrahedronGeometry(1, 0),
    new DodecahedronGeometry(1, 0),
    new LatheGeometry([[0.2, 0], [0.5, 0.5], [0.3, 1]], 12),
    new TubeGeometry(curve, 16, 0.1, 6),
    new ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: true }),
  ];
  for (let i = 0; i < geos.length; i++) {
    const d = geos[i].toGeometryData();
    assert(d.positions.length >= 9, `geo[${i}] positions`);
    assert(d.normals.length === d.positions.length, `geo[${i}] normals`);
    assert(d.indices.length >= 3, `geo[${i}] indices`);
  }
  const merged = mergeGeometries([geos[0], geos[1]]);
  assert(merged.toGeometryData().indices.length === geos[0].toGeometryData().indices.length + geos[1].toGeometryData().indices.length, "mergeGeometries");

  // 4. 3D Cinematography
  const fov50 = focalLengthToFov(50, 35, 16 / 9);
  assertClose(fovToFocalLength(fov50, 35, 16 / 9), 50, 1e-3, "focal roundtrip");
  const dzFov = dollyZoomFov(45, 10, 5);
  assert(dzFov > 75 && dzFov < 85, "dollyZoom widens FOV when moving closer");

  const oCam = orbitCamera({ target: [0, 0, 0], radius: 5, azimuth: 0, polar: Math.PI / 2, aspect: 16 / 9 });
  assertClose(oCam.position.z, 5, 1e-3, "orbit z");
  const projCenter = projectToScreen([0, 0, 0], oCam, { width: 320, height: 180 });
  assertClose(projCenter.x, 160, 1e-2, "project center x");
  assertClose(projCenter.y, 90, 1e-2, "project center y");
  assert(projCenter.visible, "project center visible");

  const pCam = pathCamera({ curve, progress: 0.5, lookAt: [0, 0, 0], aspect: 16 / 9 });
  assert(pCam.position.y > 0.5, "pathCamera mid y");

  const s1 = cameraShake({ time: 1.25, seed: "det", amplitude: 0.1 });
  const s2 = cameraShake({ time: 1.25, seed: "det", amplitude: 0.1 });
  assertClose(s1.positionOffset[0], s2.positionOffset[0], 1e-9, "cameraShake deterministic");

  const iCam = interpolateCamera(0.5, [0, 1], [
    { position: [0, 0, 10], lookAt: [0, 0, 0], fov: 40 },
    { position: [10, 0, 0], lookAt: [0, 0, 0], fov: 60 },
  ]);
  assertClose(iCam.position.x, 5, 1e-3, "interpolateCamera x");
  assertClose(iCam.fov, 50, 1e-3, "interpolateCamera fov");

  return (
    <ThreeCanvas fill msaa={4} clearColor="#0f172a">
      <PerspectiveCamera fov={45} position={[0, 0, 5]} lookAt={[0, 0, 0]} />
      <DirectionalLight position={[4, 6, 8]} intensity={1.5} />
      <Mesh geometry={geos[0]} rotation={[0, f.seconds, 0]} material={{ type: "standard", color: "#38bdf8", roughness: 0.3 }} />
    </ThreeCanvas>
  );
}

export default () => (
  <Composition id="math-cam-geo" component={MathCameraGeoTest} width={160} height={160} fps={30} durationInFrames={5} />
);
