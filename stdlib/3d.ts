// 3D transforms (Three.js-style position/rotation/scale/lookAt/lerp with quaternion SLERP)
// and virtual camera stage ("@anonmotion/3d", "anonmotion/3d", "anon:3d").
import { createContext, useContext, useFrame } from "./core";
import { Easing, resolveEasing } from "./easing";
import { interpolate } from "./animation";
import { Box } from "./ui";
import { jsx } from "./jsx-runtime";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len < 1e-12) return [0, 0, 0, 1];
  const inv = 1 / len;
  return [q[0] * inv, q[1] * inv, q[2] * inv, q[3] * inv];
}

function quatMul(a: Quat, b: Quat): Quat {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatConj(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

function quatAxisAngle(ax: number, ay: number, az: number, deg: number): Quat {
  const half = deg * DEG2RAD * 0.5;
  const s = Math.sin(half);
  return [ax * s, ay * s, az * s, Math.cos(half)];
}

function quatRotateVec(q: Quat, v: Vec3): Vec3 {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    return quatNormalize([
      a[0] + (bx - a[0]) * t,
      a[1] + (by - a[1]) * t,
      a[2] + (bz - a[2]) * t,
      a[3] + (bw - a[3]) * t,
    ]);
  }
  const theta = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinTheta = Math.sin(theta);
  const w0 = Math.sin((1 - t) * theta) / sinTheta;
  const w1 = Math.sin(t * theta) / sinTheta;
  return [
    a[0] * w0 + bx * w1,
    a[1] * w0 + by * w1,
    a[2] * w0 + bz * w1,
    a[3] * w0 + bw * w1,
  ];
}

function quatFromBasis(u: Vec3, v: Vec3, n: Vec3): Quat {
  // Columns: U = (m00,m10,m20), V = (m01,m11,m21), N = (m02,m12,m22)
  const m00 = u[0], m10 = u[1], m20 = u[2];
  const m01 = v[0], m11 = v[1], m21 = v[2];
  const m02 = n[0], m12 = n[1], m22 = n[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return quatNormalize([(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return quatNormalize([0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return quatNormalize([(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return quatNormalize([(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]);
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function vecNorm(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

// Decompose unit quaternion into ZYX intrinsic (Rz * Ry * Rx) Euler degrees.
function quatToEulerDeg(q: Quat): Vec3 {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const m00 = 1 - 2 * (y * y + z * z);
  const m10 = 2 * (x * y + z * w);
  const m20 = 2 * (x * z - y * w);
  const m21 = 2 * (y * z + x * w);
  const m22 = 1 - 2 * (x * x + y * y);
  const m01 = 2 * (x * y - z * w);
  const m11 = 1 - 2 * (x * x + z * z);

  const sy = Math.max(-1, Math.min(1, -m20));
  const ry = Math.asin(sy);
  let rx: number, rz: number;
  if (Math.abs(sy) < 0.999999) {
    rx = Math.atan2(m21, m22);
    rz = Math.atan2(m10, m00);
  } else {
    rx = Math.atan2(-m01, m11);
    rz = 0;
  }
  return [rx * RAD2DEG, ry * RAD2DEG, rz * RAD2DEG];
}

function quatFromEulerDeg(rx: number, ry: number, rz: number): Quat {
  let q: Quat = [0, 0, 0, 1];
  if (rz !== 0) q = quatMul(q, quatAxisAngle(0, 0, 1, rz));
  if (ry !== 0) q = quatMul(q, quatAxisAngle(0, 1, 0, ry));
  if (rx !== 0) q = quatMul(q, quatAxisAngle(1, 0, 0, rx));
  return q;
}

export class Transform3D {
  readonly position: Vec3;
  readonly quaternion: Quat;
  readonly scaling: Vec3;

  constructor(position: Vec3 = [0, 0, 0], quaternion: Quat = [0, 0, 0, 1], scaling: Vec3 = [1, 1, 1]) {
    this.position = [position[0], position[1], position[2]];
    this.quaternion = quatNormalize(quaternion);
    this.scaling = [scaling[0], scaling[1], scaling[2]];
  }

  static identity(): Transform3D {
    return new Transform3D();
  }

  static from(spec?: any): Transform3D {
    if (!spec) return Transform3D.identity();
    if (spec instanceof Transform3D) return spec;
    const pos: Vec3 = Array.isArray(spec.position)
      ? [Number(spec.position[0]) || 0, Number(spec.position[1]) || 0, Number(spec.position[2]) || 0]
      : [0, 0, 0];
    const rot: Quat = Array.isArray(spec.quaternion)
      ? [Number(spec.quaternion[0]) || 0, Number(spec.quaternion[1]) || 0, Number(spec.quaternion[2]) || 0, Number(spec.quaternion[3]) ?? 1]
      : Array.isArray(spec.rotation)
        ? quatFromEulerDeg(Number(spec.rotation[0]) || 0, Number(spec.rotation[1]) || 0, Number(spec.rotation[2]) || 0)
        : [0, 0, 0, 1];
    let scl: Vec3 = [1, 1, 1];
    if (typeof spec.scale === "number") {
      scl = [spec.scale, spec.scale, spec.scale];
    } else if (Array.isArray(spec.scale)) {
      const sx = Number(spec.scale[0]) || 1;
      scl = [sx, Number(spec.scale[1] ?? sx), Number(spec.scale[2] ?? sx)];
    }
    const xf = new Transform3D(pos, rot, scl);
    return Array.isArray(spec.lookAt) ? xf.lookAt(spec.lookAt as Vec3, spec.up) : xf;
  }

  translate(x: number, y = 0, z = 0): Transform3D {
    return this.multiply(new Transform3D([x, y, z]));
  }

  rotateX(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisAngle(1, 0, 0, deg)));
  }

  rotateY(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisAngle(0, 1, 0, deg)));
  }

  rotateZ(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisAngle(0, 0, 1, deg)));
  }

  scale(sx: number, sy = sx, sz = sx): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], [0, 0, 0, 1], [sx, sy, sz]));
  }

  // Aim local -Z at `target` in CSS/MyGo Y-down right-handed screen space (default screen-up = [0, -1, 0]).
  lookAt(target: Vec3, up: Vec3 = [0, -1, 0]): Transform3D {
    const zAxis = vecNorm([
      this.position[0] - target[0],
      this.position[1] - target[1],
      this.position[2] - target[2],
    ]);
    let xRaw = vecCross(zAxis, up);
    if (Math.hypot(xRaw[0], xRaw[1], xRaw[2]) < 1e-6) {
      xRaw = vecCross(zAxis, [0, 0, 1]);
    }
    const xAxis = vecNorm(xRaw);
    const yAxis = vecCross(zAxis, xAxis);
    return new Transform3D(this.position, quatFromBasis(xAxis, yAxis, zAxis), this.scaling);
  }

  multiply(other: Transform3D): Transform3D {
    const scaled: Vec3 = [
      this.scaling[0] * other.position[0],
      this.scaling[1] * other.position[1],
      this.scaling[2] * other.position[2],
    ];
    const rotated = quatRotateVec(this.quaternion, scaled);
    return new Transform3D(
      [this.position[0] + rotated[0], this.position[1] + rotated[1], this.position[2] + rotated[2]],
      quatMul(this.quaternion, other.quaternion),
      [this.scaling[0] * other.scaling[0], this.scaling[1] * other.scaling[1], this.scaling[2] * other.scaling[2]],
    );
  }

  invert(): Transform3D {
    const invQ = quatConj(this.quaternion);
    const invS: Vec3 = [
      Math.abs(this.scaling[0]) > 1e-9 ? 1 / this.scaling[0] : 0,
      Math.abs(this.scaling[1]) > 1e-9 ? 1 / this.scaling[1] : 0,
      Math.abs(this.scaling[2]) > 1e-9 ? 1 / this.scaling[2] : 0,
    ];
    const negRot = quatRotateVec(invQ, [-this.position[0], -this.position[1], -this.position[2]]);
    return new Transform3D(
      [negRot[0] * invS[0], negRot[1] * invS[1], negRot[2] * invS[2]],
      invQ,
      invS,
    );
  }

  lerp(target: Transform3D, alpha: number): Transform3D {
    const t = clamp01(alpha);
    return new Transform3D(
      [
        this.position[0] + (target.position[0] - this.position[0]) * t,
        this.position[1] + (target.position[1] - this.position[1]) * t,
        this.position[2] + (target.position[2] - this.position[2]) * t,
      ],
      quatSlerp(this.quaternion, target.quaternion, t),
      [
        this.scaling[0] + (target.scaling[0] - this.scaling[0]) * t,
        this.scaling[1] + (target.scaling[1] - this.scaling[1]) * t,
        this.scaling[2] + (target.scaling[2] - this.scaling[2]) * t,
      ],
    );
  }

  apply(point: Vec3): Vec3 {
    const rot = quatRotateVec(this.quaternion, [
      point[0] * this.scaling[0],
      point[1] * this.scaling[1],
      point[2] * this.scaling[2],
    ]);
    return [rot[0] + this.position[0], rot[1] + this.position[1], rot[2] + this.position[2]];
  }

  applyDirection(v: Vec3): Vec3 {
    return quatRotateVec(this.quaternion, v);
  }

  basis(): { U: Vec3; V: Vec3; N: Vec3 } {
    return {
      U: quatRotateVec(this.quaternion, [1, 0, 0]),
      V: quatRotateVec(this.quaternion, [0, 1, 0]),
      N: quatRotateVec(this.quaternion, [0, 0, 1]),
    };
  }

  toEuler(): Vec3 {
    return quatToEulerDeg(this.quaternion);
  }

  toProps(opts?: { perspective?: number; backfaceHidden?: boolean }): Record<string, any> {
    const [rx, ry, rz] = this.toEuler();
    const out: Record<string, any> = {};
    if (Math.abs(this.position[0]) > 1e-6) out.translateX = this.position[0];
    if (Math.abs(this.position[1]) > 1e-6) out.translateY = this.position[1];
    if (Math.abs(this.position[2]) > 1e-6) out.translateZ = this.position[2];
    if (Math.abs(rx) > 1e-6) out.rotateX = rx;
    if (Math.abs(ry) > 1e-6) out.rotateY = ry;
    if (Math.abs(rz) > 1e-6) out.rotate = rz;
    if (Math.abs(this.scaling[0] - 1) > 1e-6 || Math.abs(this.scaling[1] - 1) > 1e-6) {
      out.scale = Math.abs(this.scaling[0] - this.scaling[1]) < 1e-6
        ? this.scaling[0]
        : [this.scaling[0], this.scaling[1]];
    }
    if (opts && typeof opts.perspective === "number" && opts.perspective > 0) out.perspective = opts.perspective;
    if (opts && opts.backfaceHidden !== undefined) out.backfaceHidden = opts.backfaceHidden;
    return out;
  }
}

export function interpolateTransform(
  value: number,
  inputRange: number[],
  transforms: readonly Transform3D[],
  options?: { easing?: any; ease?: any },
): Transform3D {
  const n = transforms.length;
  if (n === 0) throw new Error("interpolateTransform requires a non-empty transforms array");
  if (n === 1) return transforms[0];
  const indices = new Array<number>(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  const p = interpolate(value, inputRange, indices, { easing: options?.easing ?? options?.ease, extrapolate: "clamp" });
  const seg = Math.max(0, Math.min(n - 2, Math.floor(p)));
  return transforms[seg].lerp(transforms[seg + 1], p - seg);
}

export interface StepInfo {
  readonly id: string;
  readonly index: number;
  readonly transform: Transform3D;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly duration: number;
  readonly transitionDuration: number;
}

export interface ActiveStepInfo extends StepInfo {
  readonly progress: number;
  readonly isTransitioning: boolean;
}

export interface Scene3DContextValue {
  readonly perspective: number;
  readonly camera: Transform3D;
  readonly cameraInverse: Transform3D;
  readonly steps: readonly StepInfo[];
  readonly activeStep: ActiveStepInfo | null;
  readonly transitionProgress: number;
  readonly frame: number;
}

const DEFAULT_SCENE_CTX: Scene3DContextValue = {
  perspective: 1000,
  camera: Transform3D.identity(),
  cameraInverse: Transform3D.identity(),
  steps: [],
  activeStep: null,
  transitionProgress: 1,
  frame: 0,
};

const Scene3DContext = createContext<Scene3DContextValue>(DEFAULT_SCENE_CTX);

export function useScene3D(): Scene3DContextValue {
  return useContext(Scene3DContext);
}

function flattenNodes(input: any, out: any[] = []): any[] {
  if (input == null || typeof input === "boolean") return out;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) flattenNodes(input[i], out);
  } else if (typeof input === "object" && input.type === "__Fragment") {
    flattenNodes(input.props?.children, out);
  } else {
    out.push(input);
  }
  return out;
}

function stripKeys(src: any, keys: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  if (!src) return out;
  for (const k of Object.keys(src)) {
    if (keys.indexOf(k) < 0) out[k] = src[k];
  }
  return out;
}

function resolveWorldTransform(p: any): Transform3D {
  return p?.transform instanceof Transform3D ? p.transform : Transform3D.from(p);
}

function renderProjected(
  world: Transform3D,
  scene: Scene3DContextValue,
  centered: boolean,
  backfaceHidden: boolean | undefined,
  extraBoxProps: Record<string, any>,
  children: any,
  key: any,
) {
  const rel = scene.cameraInverse.multiply(world);
  const P = scene.perspective;
  if (P > 0 && rel.position[2] >= P * 0.92) return null;

  const props3d = rel.toProps({ perspective: P, backfaceHidden });
  const depthZ = Math.round(rel.position[2]);
  const inner = jsx(Box, { ...extraBoxProps, ...props3d, children });

  if (!centered) {
    return jsx(Box, { absolute: true, top: 0, left: 0, zIndex: depthZ, children: inner }, key);
  }
  return jsx(Box, {
    absolute: true,
    fill: true,
    align: "center",
    justify: "center",
    zIndex: depthZ,
    children: inner,
  }, key);
}

const OBJECT3D_STRIP = [
  "position", "rotation", "quaternion", "scale", "lookAt", "up", "transform",
  "centered", "backfaceHidden", "children", "key",
];

export function Object3D(props: any) {
  const p = props || {};
  const scene = useScene3D();
  const world = resolveWorldTransform(p);
  return renderProjected(world, scene, p.centered !== false, p.backfaceHidden, stripKeys(p, OBJECT3D_STRIP), p.children, p.key);
}

const STEP_STRIP = [...OBJECT3D_STRIP, "id", "duration", "transitionDuration", "easing", "ease"];

export function Step(props: any) {
  const p = props || {};
  const scene = useScene3D();
  const world = resolveWorldTransform(p);
  return renderProjected(world, scene, p.centered !== false, p.backfaceHidden, stripKeys(p, STEP_STRIP), p.children, p.key ?? p.id);
}

const SCENE_STRIP = ["perspective", "stepDuration", "transitionDuration", "easing", "ease", "camera", "children", "key"];

export function Scene3D(props: any) {
  const p = props || {};
  const f = useFrame();
  const perspective = typeof p.perspective === "number" && p.perspective > 0 ? p.perspective : 1000;
  const defaultStepDur = typeof p.stepDuration === "number" && p.stepDuration > 0 ? p.stepDuration : 60;
  const defaultTransDur = typeof p.transitionDuration === "number" && p.transitionDuration >= 0 ? p.transitionDuration : 20;
  const defaultEase = p.easing ?? p.ease ?? Easing.inOut(Easing.cubic);

  const flat = flattenNodes(p.children);
  const steps: (StepInfo & { easing: any })[] = [];
  let cursor = 0;

  for (let i = 0; i < flat.length; i++) {
    const node = flat[i];
    if (!node || typeof node !== "object" || node.type !== Step) continue;
    const sp = node.props || {};
    const dur = typeof sp.duration === "number" && sp.duration > 0 ? sp.duration : defaultStepDur;
    const tdur = typeof sp.transitionDuration === "number" && sp.transitionDuration >= 0 ? sp.transitionDuration : defaultTransDur;
    const idx = steps.length;
    steps.push({
      id: sp.id !== undefined ? String(sp.id) : `step-${idx}`,
      index: idx,
      transform: resolveWorldTransform(sp),
      startFrame: cursor,
      endFrame: cursor + dur,
      duration: dur,
      transitionDuration: Math.min(tdur, dur),
      easing: sp.easing ?? sp.ease ?? defaultEase,
    });
    cursor += dur;
  }

  let camera: Transform3D = p.camera instanceof Transform3D ? p.camera : Transform3D.identity();
  let activeStep: ActiveStepInfo | null = null;
  let transitionProgress = 1;

  if (steps.length > 0) {
    let activeIdx = steps.length - 1;
    for (let i = 0; i < steps.length; i++) {
      if (f.exact < steps[i].endFrame) { activeIdx = i; break; }
    }
    const cur = steps[activeIdx];
    const localFrame = Math.max(0, f.exact - cur.startFrame);
    const stepProgress = cur.duration > 0 ? clamp01(localFrame / cur.duration) : 1;
    let isTransitioning = false;

    if (p.camera instanceof Transform3D) {
      camera = p.camera;
    } else if (activeIdx > 0 && cur.transitionDuration > 0 && localFrame < cur.transitionDuration) {
      const prev = steps[activeIdx - 1];
      transitionProgress = clamp01(localFrame / cur.transitionDuration);
      const easeFn = resolveEasing(cur.easing);
      camera = prev.transform.lerp(cur.transform, easeFn ? easeFn(transitionProgress) : transitionProgress);
      isTransitioning = true;
    } else {
      camera = cur.transform;
      transitionProgress = 1;
    }

    activeStep = {
      id: cur.id,
      index: cur.index,
      transform: cur.transform,
      startFrame: cur.startFrame,
      endFrame: cur.endFrame,
      duration: cur.duration,
      transitionDuration: cur.transitionDuration,
      progress: stepProgress,
      isTransitioning,
    };
  }

  const ctxVal: Scene3DContextValue = {
    perspective,
    camera,
    cameraInverse: camera.invert(),
    steps,
    activeStep,
    transitionProgress,
    frame: f.exact,
  };

  return jsx(Scene3DContext.Provider, {
    value: ctxVal,
    children: jsx(Box, { fill: true, clip: true, ...stripKeys(p, SCENE_STRIP), children: p.children }),
  }, p.key);
}
