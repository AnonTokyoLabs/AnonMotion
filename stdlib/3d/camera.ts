// Three.js-compatible Cameras (inheriting Object3D) and deterministic 3D
// Cinematography helpers (Orbit, Path, Multi-Step Interpolation, Dolly Zoom,
// Camera Shake, and 3D->2D Screen Projection) for "@anonmotion/three".
import { noise2D } from "../noise";
import { Easing, resolveEasing } from "../easing";
import {
  CatmullRomCurve3, Curve3, DEG2RAD, Euler, Matrix4, MathUtils, Quaternion,
  RAD2DEG, Vector3, Vector4, toVec3, type Vec3, type Vec3Like,
} from "./math";
import { Object3D, resolveSpatial, type SpatialProps } from "./object3d";

// Full-frame 35mm sensor height = 24mm (matches Three.js PerspectiveCamera.getFilmHeight).
export function focalLengthToFov(focalLengthMm: number, filmGaugeMm = 35, aspect = 16 / 9): number {
  const filmHeight = filmGaugeMm / Math.max(aspect, 1);
  return 2 * Math.atan(filmHeight / (2 * Math.max(focalLengthMm, 1))) * RAD2DEG;
}

export function fovToFocalLength(fovDeg: number, filmGaugeMm = 35, aspect = 16 / 9): number {
  const filmHeight = filmGaugeMm / Math.max(aspect, 1);
  return filmHeight / (2 * Math.tan(fovDeg * DEG2RAD * 0.5));
}

// Hitchcock Vertigo / Dolly Zoom: preserves apparent subject size at initialDistance
// when the camera moves to currentDistance.
export function dollyZoomFov(initialFovDeg: number, initialDistance: number, currentDistance: number): number {
  const halfHeight = Math.tan(initialFovDeg * DEG2RAD * 0.5) * Math.max(initialDistance, 1e-4);
  return 2 * Math.atan(halfHeight / Math.max(currentDistance, 1e-4)) * RAD2DEG;
}

const _camLookM = new Matrix4();
const _camWorldPos = new Vector3();

export class Camera3DBase extends Object3D {
  readonly isCamera = true;
  matrixWorldInverse = new Matrix4();
  projectionMatrix = new Matrix4();
  projectionMatrixInverse = new Matrix4();
  near = 0.1;
  far = 1000;
  zoom = 1;

  constructor() {
    super();
    this.position.set(0, 0, 5);
  }

  override lookAt(x: number | Vec3Like, y?: number, z?: number): this {
    const target = typeof x === "number" ? new Vector3(x, y || 0, z || 0) : toVec3(x);
    this.updateMatrixWorld(false);
    _camWorldPos.setFromMatrixPosition(this.matrixWorld);
    _camLookM.lookAt(_camWorldPos, target, this.up);
    this.quaternion.setFromRotationMatrix(_camLookM);
    return this;
  }

  override getWorldDirection(target = new Vector3()): Vector3 {
    this.updateMatrixWorld(true);
    const e = this.matrixWorld.elements;
    return target.set(-e[8], -e[9], -e[10]).normalize();
  }

  applyRoll(rollRad: number): this {
    if (Math.abs(rollRad) > 1e-7) {
      const qRoll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rollRad);
      this.quaternion.multiply(qRoll);
    }
    return this;
  }

  override updateWorldMatrix(updateParents: boolean, updateChildren: boolean): void {
    super.updateWorldMatrix(updateParents, updateChildren);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  override updateMatrixWorld(force = false): void {
    super.updateMatrixWorld(force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  updateProjectionMatrix(): void {}
}

export class PerspectiveCamera extends Camera3DBase {
  readonly isPerspectiveCamera = true;
  fov: number;
  aspect: number;
  filmGauge = 35;
  filmOffset = 0;
  view: { fullWidth: number; fullHeight: number; offsetX: number; offsetY: number; width: number; height: number } | null = null;

  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super();
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this.updateProjectionMatrix();
  }

  setFocalLength(focalLengthMm: number): void {
    this.fov = focalLengthToFov(focalLengthMm, this.filmGauge, this.aspect);
    this.updateProjectionMatrix();
  }

  getFocalLength(): number {
    return fovToFocalLength(this.fov, this.filmGauge, this.aspect);
  }

  setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): this {
    this.aspect = fullWidth / fullHeight;
    this.view = { fullWidth, fullHeight, offsetX: x, offsetY: y, width, height };
    this.updateProjectionMatrix();
    return this;
  }

  clearViewOffset(): this {
    this.view = null;
    this.updateProjectionMatrix();
    return this;
  }

  override updateProjectionMatrix(): void {
    const near = this.near;
    let top = (near * Math.tan(DEG2RAD * 0.5 * this.fov)) / Math.max(this.zoom, 1e-4);
    let height = 2 * top;
    let width = this.aspect * height;
    let left = -0.5 * width;
    if (this.view) {
      const v = this.view;
      left += (v.offsetX * width) / v.fullWidth;
      top -= (v.offsetY * height) / v.fullHeight;
      width *= v.width / v.fullWidth;
      height *= v.height / v.fullHeight;
    }
    this.projectionMatrix.makePerspective(left, left + width, top, top - height, near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

export class OrthographicCamera extends Camera3DBase {
  readonly isOrthographicCamera = true;
  left: number;
  right: number;
  top: number;
  bottom: number;

  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super();
    this.left = left;
    this.right = right;
    this.top = top;
    this.bottom = bottom;
    this.near = near;
    this.far = far;
    this.updateProjectionMatrix();
  }

  override updateProjectionMatrix(): void {
    const dx = (this.right - this.left) / (2 * Math.max(this.zoom, 1e-4));
    const dy = (this.top - this.bottom) / (2 * Math.max(this.zoom, 1e-4));
    const cx = (this.right + this.left) / 2;
    const cy = (this.top + this.bottom) / 2;
    this.projectionMatrix.makeOrthographic(cx - dx, cx + dx, cy + dy, cy - dy, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

// ---------- Deterministic Camera Shake ----------

export interface CameraShakeOptions {
  time?: number;
  frame?: number;
  fps?: number;
  seed?: string | number;
  amplitude?: number;
  frequency?: number;
  rotation?: number; // radians
  octaves?: number;
}

export interface CameraShakeOffset {
  positionOffset: Vec3;
  rotationOffset: Vec3;
}

export function cameraShake(opts: CameraShakeOptions = {}): CameraShakeOffset {
  const fps = opts.fps ?? 30;
  const t = opts.time !== undefined ? opts.time : (opts.frame ?? 0) / fps;
  const seed = String(opts.seed ?? "cam-shake");
  const amp = opts.amplitude ?? 0.05;
  const freq = opts.frequency ?? 1.5;
  const rotAmp = opts.rotation ?? amp * 0.35;
  const octaves = Math.max(1, Math.min(4, Math.floor(opts.octaves ?? 2)));

  const sample = (ch: string) => {
    let sum = 0, a = 1, f = freq, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise2D(seed + ch, t * f, o * 17.3) * a;
      norm += a;
      a *= 0.5;
      f *= 2.07;
    }
    return sum / norm;
  };
  return {
    positionOffset: [sample("_px") * amp, sample("_py") * amp, sample("_pz") * amp * 0.5],
    rotationOffset: [sample("_rx") * rotAmp, sample("_ry") * rotAmp, sample("_rz") * rotAmp],
  };
}

export function applyShakeToCamera(cam: Camera3DBase, shake?: CameraShakeOffset | null): void {
  if (!shake) return;
  const po = shake.positionOffset;
  if (po) {
    cam.position.x += po[0] || 0;
    cam.position.y += po[1] || 0;
    cam.position.z += po[2] || 0;
  }
  const ro = shake.rotationOffset;
  if (ro && (ro[0] || ro[1] || ro[2])) {
    const q = new Quaternion().setFromEuler(new Euler(ro[0] || 0, ro[1] || 0, ro[2] || 0, "YXZ"), false);
    cam.quaternion.multiply(q);
  }
}

// ---------- Orbit & Path Camera Helpers ----------

export interface OrbitCameraOptions {
  target?: Vec3Like;
  radius?: number;
  azimuth?: number;
  polar?: number;
  elevation?: number;
  fov?: number;
  focalLength?: number;
  roll?: number;
  aspect?: number;
  near?: number;
  far?: number;
  shake?: CameraShakeOffset;
}

export function orbitCamera(opts: OrbitCameraOptions = {}): PerspectiveCamera {
  const target = opts.target ? toVec3(opts.target) : new Vector3(0, 0, 0);
  const radius = opts.radius ?? 6;
  const azimuth = opts.azimuth ?? 0;
  const polar = opts.elevation !== undefined
    ? MathUtils.clamp(Math.PI * 0.5 - opts.elevation, 0.02, Math.PI - 0.02)
    : MathUtils.clamp(opts.polar ?? Math.PI * 0.42, 0.02, Math.PI - 0.02);
  const aspect = opts.aspect ?? 16 / 9;
  const cam = new PerspectiveCamera(opts.fov ?? 45, aspect, opts.near ?? 0.1, opts.far ?? 500);
  if (opts.focalLength !== undefined) cam.setFocalLength(opts.focalLength);
  cam.position.setFromSphericalCoords(radius, polar, azimuth).add(target);
  cam.lookAt(target);
  if (opts.roll) cam.applyRoll(opts.roll);
  applyShakeToCamera(cam, opts.shake);
  cam.updateMatrixWorld();
  return cam;
}

export interface PathCameraOptions {
  curve: Curve3 | Vec3Like[];
  progress: number;
  lookAt?: Vec3Like;
  targetCurve?: Curve3 | Vec3Like[];
  lookAhead?: number;
  up?: Vec3Like;
  fov?: number;
  focalLength?: number;
  roll?: number;
  aspect?: number;
  near?: number;
  far?: number;
  closed?: boolean;
  shake?: CameraShakeOffset;
}

export function pathCamera(opts: PathCameraOptions): PerspectiveCamera {
  const curve = opts.curve instanceof Curve3 ? opts.curve : new CatmullRomCurve3(opts.curve, !!opts.closed);
  const u = MathUtils.clamp(opts.progress, 0, 1);
  const aspect = opts.aspect ?? 16 / 9;
  const cam = new PerspectiveCamera(opts.fov ?? 45, aspect, opts.near ?? 0.1, opts.far ?? 500);
  if (opts.focalLength !== undefined) cam.setFocalLength(opts.focalLength);
  if (opts.up) cam.up.copy(toVec3(opts.up));
  curve.getPointAt(u, cam.position);

  let target: Vector3;
  if (opts.targetCurve) {
    const tc = opts.targetCurve instanceof Curve3 ? opts.targetCurve : new CatmullRomCurve3(opts.targetCurve, !!opts.closed);
    target = tc.getPointAt(u);
  } else if (opts.lookAt) {
    target = toVec3(opts.lookAt);
  } else {
    const ahead = Math.min(1, u + (opts.lookAhead ?? 0.05));
    if (ahead > u + 1e-5) {
      target = curve.getPointAt(ahead);
    } else {
      const tan = curve.getTangentAt(u);
      target = cam.position.clone().add(tan);
    }
  }
  cam.lookAt(target);
  if (opts.roll) cam.applyRoll(opts.roll);
  applyShakeToCamera(cam, opts.shake);
  cam.updateMatrixWorld();
  return cam;
}

// ---------- Multi-Step Camera Interpolation ----------

export interface StepProps extends SpatialProps {
  id?: string;
  duration?: number;
  transitionDuration?: number;
  easing?: any;
  fov?: number;
  focalLength?: number;
  roll?: number;
  cameraOffset?: number;
  centered?: boolean;
}

export function stepCameraPose(spec: StepProps, aspect: number): { pos: Vector3; quat: Quaternion; fov: number } {
  const sp = resolveSpatial(spec, true, 1);
  const quat = sp.quaternion.clone();
  if (spec.roll) {
    quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spec.roll));
  }
  const fov = spec.focalLength !== undefined ? focalLengthToFov(spec.focalLength, 35, aspect) : (spec.fov ?? 45);
  return { pos: sp.position, quat, fov };
}

export function interpolateCamera(
  value: number,
  inputRange: number[],
  shots: readonly StepProps[],
  options?: { easing?: any; aspect?: number; near?: number; far?: number; shake?: CameraShakeOffset },
): PerspectiveCamera {
  const aspect = options?.aspect ?? 16 / 9;
  const cam = new PerspectiveCamera(45, aspect, options?.near ?? 0.1, options?.far ?? 500);
  if (shots.length === 0) { cam.updateMatrixWorld(); return cam; }
  if (shots.length === 1) {
    const p = stepCameraPose(shots[0], aspect);
    cam.position.copy(p.pos); cam.quaternion.copy(p.quat); cam.fov = p.fov;
    applyShakeToCamera(cam, options?.shake);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return cam;
  }

  let seg = 0;
  let localT = 0;
  const n = Math.min(inputRange.length, shots.length);
  if (value <= inputRange[0]) { seg = 0; localT = 0; }
  else if (value >= inputRange[n - 1]) { seg = n - 2; localT = 1; }
  else {
    for (let i = 0; i < n - 1; i++) {
      if (value >= inputRange[i] && value <= inputRange[i + 1]) {
        seg = i;
        const span = inputRange[i + 1] - inputRange[i];
        localT = span > 1e-9 ? (value - inputRange[i]) / span : 1;
        break;
      }
    }
  }
  const easeFn = resolveEasing(options?.easing ?? Easing.inOut(Easing.cubic));
  const t = easeFn ? easeFn(MathUtils.clamp(localT, 0, 1)) : MathUtils.clamp(localT, 0, 1);

  const a = stepCameraPose(shots[seg], aspect);
  const b = stepCameraPose(shots[seg + 1], aspect);
  cam.position.lerpVectors(a.pos, b.pos, t);
  cam.quaternion.copy(a.quat).slerp(b.quat, t);
  cam.fov = MathUtils.lerp(a.fov, b.fov, t);
  applyShakeToCamera(cam, options?.shake);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  return cam;
}

// ---------- 3D World -> 2D Screen Projection ----------

export interface ProjectedPoint2D {
  x: number;
  y: number;
  ndcX: number;
  ndcY: number;
  depth: number;
  visible: boolean;
}

export function projectToScreen(
  worldPos: Vec3Like,
  camera: Camera3DBase,
  viewport: { width: number; height: number },
): ProjectedPoint2D {
  camera.updateMatrixWorld();
  const v = toVec3(worldPos);
  const clip = new Vector4(v.x, v.y, v.z, 1);
  clip.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  if (clip.w <= 1e-6) {
    return { x: -9999, y: -9999, ndcX: 0, ndcY: 0, depth: 1, visible: false };
  }
  const ndcX = clip.x / clip.w;
  const ndcY = clip.y / clip.w;
  const ndcZ = clip.z / clip.w;
  const x = (ndcX * 0.5 + 0.5) * viewport.width;
  const y = (0.5 - ndcY * 0.5) * viewport.height;
  const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.2 && ndcX <= 1.2 && ndcY >= -1.2 && ndcY <= 1.2;
  return { x, y, ndcX, ndcY, depth: ndcZ * 0.5 + 0.5, visible };
}
