// Three.js-compatible 3D math, curves, shapes, color management, Transform3D,
// and constants for "@anonmotion/three".
import { interpolate } from "../animation";
declare const __am: any;

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const FrontSide = 0;
export const BackSide = 1;
export const DoubleSide = 2;

export const NormalBlending = 1;
export const AdditiveBlending = 2;
export const MultiplyBlending = 3;

export const ClampToEdgeWrapping = 0;
export const RepeatWrapping = 1;
export const MirroredRepeatWrapping = 2;

export const LinearFilter = 0;
export const NearestFilter = 1;

export const NoToneMapping = 0;
export const NeutralToneMapping = 1;
export const ACESFilmicToneMapping = 2;
export const AgXToneMapping = 3;

export const SRGBColorSpace = "srgb";
export const LinearSRGBColorSpace = "srgb-linear";

export const PCFSoftShadowMap = "pcf";
export const VSMShadowMap = "vsm";

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Vec2Like = [number, number] | { x: number; y: number };
export type Vec3Like = [number, number, number] | { x: number; y: number; z: number };
export type QuatLike = Quat | { x: number; y: number; z: number; w: number };
export type ColorRepresentation = Color | string | number | [number, number, number];
export type EulerOrder = "XYZ" | "YXZ" | "ZXY" | "ZYX" | "YZX" | "XZY";

export const MathUtils = {
  DEG2RAD,
  RAD2DEG,
  clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
  },
  lerp(x: number, y: number, t: number): number {
    return (1 - t) * x + t * y;
  },
  inverseLerp(x: number, y: number, value: number): number {
    return x !== y ? (value - x) / (y - x) : 0;
  },
  damp(x: number, y: number, lambda: number, dt: number): number {
    return MathUtils.lerp(x, y, 1 - Math.exp(-lambda * dt));
  },
  smoothstep(x: number, min: number, max: number): number {
    if (x <= min) return 0;
    if (x >= max) return 1;
    x = (x - min) / (max - min);
    return x * x * (3 - 2 * x);
  },
  degToRad(deg: number): number {
    return deg * DEG2RAD;
  },
  radToDeg(rad: number): number {
    return rad * RAD2DEG;
  },
  euclideanModulo(n: number, m: number): number {
    return ((n % m) + m) % m;
  },
  mapLinear(x: number, a1: number, a2: number, b1: number, b2: number): number {
    return b1 + ((x - a1) * (b2 - b1)) / (a2 - a1);
  },
};

// Precomputed 8-bit sRGB -> linear LUT eliminates per-color Math.pow() calls in hot paths.
const SRGB_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
const _colorLinearCache = new Map<string, [number, number, number]>();

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSRGB(c: number): number {
  if (c <= 0) return 0;
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export class Vector2 {
  x: number;
  y: number;
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x: number, y: number): this { this.x = x; this.y = y; return this; }
  setScalar(s: number): this { this.x = s; this.y = s; return this; }
  copy(v: { x: number; y: number }): this { this.x = v.x; this.y = v.y; return this; }
  clone(): Vector2 { return new Vector2(this.x, this.y); }
  add(v: { x: number; y: number }): this { this.x += v.x; this.y += v.y; return this; }
  sub(v: { x: number; y: number }): this { this.x -= v.x; this.y -= v.y; return this; }
  multiplyScalar(s: number): this { this.x *= s; this.y *= s; return this; }
  dot(v: { x: number; y: number }): number { return this.x * v.x + this.y * v.y; }
  lengthSq(): number { return this.x * this.x + this.y * this.y; }
  length(): number { return Math.hypot(this.x, this.y); }
  normalize(): this { const l = this.length(); return l > 0 ? this.multiplyScalar(1 / l) : this; }
  distanceTo(v: { x: number; y: number }): number { return Math.hypot(this.x - v.x, this.y - v.y); }
  lerp(v: { x: number; y: number }, alpha: number): this {
    this.x += (v.x - this.x) * alpha; this.y += (v.y - this.y) * alpha; return this;
  }
  fromArray(a: ArrayLike<number>, offset = 0): this { this.x = a[offset]; this.y = a[offset + 1]; return this; }
  toArray(out: number[] = [], offset = 0): number[] { out[offset] = this.x; out[offset + 1] = this.y; return out; }
}

export class Vector3 {
  x: number;
  y: number;
  z: number;
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s: number): this { this.x = s; this.y = s; this.z = s; return this; }
  copy(v: { x: number; y: number; z: number }): this { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone(): Vector3 { return new Vector3(this.x, this.y, this.z); }
  add(v: { x: number; y: number; z: number }): this { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addVectors(a: Vector3, b: Vector3): this { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
  addScaledVector(v: { x: number; y: number; z: number }, s: number): this {
    this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this;
  }
  sub(v: { x: number; y: number; z: number }): this { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): this {
    this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this;
  }
  multiply(v: { x: number; y: number; z: number }): this { this.x *= v.x; this.y *= v.y; this.z *= v.z; return this; }
  multiplyScalar(s: number): this { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s: number): this { return s !== 0 ? this.multiplyScalar(1 / s) : this.set(0, 0, 0); }
  negate(): this { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  dot(v: { x: number; y: number; z: number }): number { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v: { x: number; y: number; z: number }): this { return this.crossVectors(this, v); }
  crossVectors(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): this {
    const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by; this.y = az * bx - ax * bz; this.z = ax * by - ay * bx;
    return this;
  }
  lengthSq(): number { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length(): number { return Math.hypot(this.x, this.y, this.z); }
  normalize(): this { const l = this.length(); return l > 0 ? this.multiplyScalar(1 / l) : this; }
  distanceTo(v: { x: number; y: number; z: number }): number { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  distanceToSquared(v: { x: number; y: number; z: number }): number {
    const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  lerp(v: { x: number; y: number; z: number }, alpha: number): this {
    this.x += (v.x - this.x) * alpha; this.y += (v.y - this.y) * alpha; this.z += (v.z - this.z) * alpha; return this;
  }
  lerpVectors(v1: Vector3, v2: Vector3, alpha: number): this {
    this.x = v1.x + (v2.x - v1.x) * alpha;
    this.y = v1.y + (v2.y - v1.y) * alpha;
    this.z = v1.z + (v2.z - v1.z) * alpha;
    return this;
  }
  applyQuaternion(q: Quaternion): this {
    const x = this.x, y = this.y, z = this.z;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }
  applyAxisAngle(axis: Vector3, angle: number): this {
    return this.applyQuaternion(_tmpQ.setFromAxisAngle(axis, angle));
  }
  applyMatrix4(m: Matrix4): this {
    const x = this.x, y = this.y, z = this.z, e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }
  transformDirection(m: Matrix4): this {
    const x = this.x, y = this.y, z = this.z, e = m.elements;
    this.x = e[0] * x + e[4] * y + e[8] * z;
    this.y = e[1] * x + e[5] * y + e[9] * z;
    this.z = e[2] * x + e[6] * y + e[10] * z;
    return this.normalize();
  }
  setFromMatrixPosition(m: Matrix4): this {
    const e = m.elements;
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    return this;
  }
  setFromSphericalCoords(radius: number, phi: number, theta: number): this {
    const sp = Math.sin(phi);
    this.x = radius * sp * Math.sin(theta);
    this.y = radius * Math.cos(phi);
    this.z = radius * sp * Math.cos(theta);
    return this;
  }
  fromArray(a: ArrayLike<number>, offset = 0): this {
    this.x = a[offset]; this.y = a[offset + 1]; this.z = a[offset + 2]; return this;
  }
  toArray(out: number[] = [], offset = 0): number[] {
    out[offset] = this.x; out[offset + 1] = this.y; out[offset + 2] = this.z; return out;
  }
}

export class Vector4 {
  x: number; y: number; z: number; w: number;
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x: number, y: number, z: number, w: number): this { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(v: Vector4): this { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this; }
  clone(): Vector4 { return new Vector4(this.x, this.y, this.z, this.w); }
  applyMatrix4(m: Matrix4): this {
    const x = this.x, y = this.y, z = this.z, w = this.w, e = m.elements;
    this.x = e[0] * x + e[4] * y + e[8] * z + e[12] * w;
    this.y = e[1] * x + e[5] * y + e[9] * z + e[13] * w;
    this.z = e[2] * x + e[6] * y + e[10] * z + e[14] * w;
    this.w = e[3] * x + e[7] * y + e[11] * z + e[15] * w;
    return this;
  }
}

export class Euler {
  _x: number;
  _y: number;
  _z: number;
  _order: EulerOrder;
  _onChangeCallback: () => void;

  constructor(x = 0, y = 0, z = 0, order: EulerOrder = "XYZ") {
    this._x = x; this._y = y; this._z = z; this._order = order;
    this._onChangeCallback = () => {};
  }
  get x(): number { return this._x; }
  set x(v: number) { this._x = v; this._onChangeCallback(); }
  get y(): number { return this._y; }
  set y(v: number) { this._y = v; this._onChangeCallback(); }
  get z(): number { return this._z; }
  set z(v: number) { this._z = v; this._onChangeCallback(); }
  get order(): EulerOrder { return this._order; }
  set order(v: EulerOrder) { this._order = v; this._onChangeCallback(); }

  set(x: number, y: number, z: number, order: EulerOrder = this._order): this {
    this._x = x; this._y = y; this._z = z; this._order = order;
    this._onChangeCallback();
    return this;
  }
  copy(e: Euler): this { return this.set(e._x, e._y, e._z, e._order); }
  clone(): Euler { return new Euler(this._x, this._y, this._z, this._order); }
  _onChange(cb: () => void): this { this._onChangeCallback = cb; return this; }

  setFromRotationMatrix(m: Matrix4, order: EulerOrder = this._order, update = true): this {
    const te = m.elements;
    const m11 = te[0], m12 = te[4], m13 = te[8];
    const m21 = te[1], m22 = te[5], m23 = te[9];
    const m31 = te[2], m32 = te[6], m33 = te[10];
    const clamp = MathUtils.clamp;
    switch (order) {
      case "XYZ":
        this._y = Math.asin(clamp(m13, -1, 1));
        if (Math.abs(m13) < 0.9999999) {
          this._x = Math.atan2(-m23, m33); this._z = Math.atan2(-m12, m11);
        } else {
          this._x = Math.atan2(m32, m22); this._z = 0;
        }
        break;
      case "YXZ":
        this._x = Math.asin(-clamp(m23, -1, 1));
        if (Math.abs(m23) < 0.9999999) {
          this._y = Math.atan2(m13, m33); this._z = Math.atan2(m21, m22);
        } else {
          this._y = Math.atan2(-m31, m11); this._z = 0;
        }
        break;
      case "ZXY":
        this._x = Math.asin(clamp(m32, -1, 1));
        if (Math.abs(m32) < 0.9999999) {
          this._y = Math.atan2(-m31, m33); this._z = Math.atan2(-m12, m22);
        } else {
          this._y = 0; this._z = Math.atan2(m21, m11);
        }
        break;
      case "ZYX":
        this._y = Math.asin(-clamp(m31, -1, 1));
        if (Math.abs(m31) < 0.9999999) {
          this._x = Math.atan2(m32, m33); this._z = Math.atan2(m21, m11);
        } else {
          this._x = 0; this._z = Math.atan2(-m12, m22);
        }
        break;
      case "YZX":
        this._z = Math.asin(clamp(m21, -1, 1));
        if (Math.abs(m21) < 0.9999999) {
          this._x = Math.atan2(-m23, m22); this._y = Math.atan2(-m31, m11);
        } else {
          this._x = 0; this._y = Math.atan2(m13, m33);
        }
        break;
      case "XZY":
        this._z = Math.asin(-clamp(m12, -1, 1));
        if (Math.abs(m12) < 0.9999999) {
          this._x = Math.atan2(m32, m22); this._y = Math.atan2(m13, m11);
        } else {
          this._x = Math.atan2(-m23, m33); this._y = 0;
        }
        break;
    }
    this._order = order;
    if (update) this._onChangeCallback();
    return this;
  }

  setFromQuaternion(q: Quaternion, order: EulerOrder = this._order, update = true): this {
    _tmpM.makeRotationFromQuaternion(q);
    return this.setFromRotationMatrix(_tmpM, order, update);
  }
}

export class Quaternion {
  _x: number;
  _y: number;
  _z: number;
  _w: number;
  _onChangeCallback: () => void;

  constructor(x = 0, y = 0, z = 0, w = 1) {
    this._x = x; this._y = y; this._z = z; this._w = w;
    this._onChangeCallback = () => {};
  }
  get x(): number { return this._x; }
  set x(v: number) { this._x = v; this._onChangeCallback(); }
  get y(): number { return this._y; }
  set y(v: number) { this._y = v; this._onChangeCallback(); }
  get z(): number { return this._z; }
  set z(v: number) { this._z = v; this._onChangeCallback(); }
  get w(): number { return this._w; }
  set w(v: number) { this._w = v; this._onChangeCallback(); }

  _onChange(cb: () => void): this { this._onChangeCallback = cb; return this; }
  set(x: number, y: number, z: number, w: number): this {
    this._x = x; this._y = y; this._z = z; this._w = w;
    this._onChangeCallback();
    return this;
  }
  copy(q: Quaternion): this { return this.set(q._x, q._y, q._z, q._w); }
  clone(): Quaternion { return new Quaternion(this._x, this._y, this._z, this._w); }
  identity(): this { return this.set(0, 0, 0, 1); }

  setFromEuler(euler: Euler, update = true): this {
    const x = euler._x, y = euler._y, z = euler._z, order = euler._order;
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    switch (order) {
      case "XYZ":
        this._x = s1 * c2 * c3 + c1 * s2 * s3; this._y = c1 * s2 * c3 - s1 * c2 * s3;
        this._z = c1 * c2 * s3 + s1 * s2 * c3; this._w = c1 * c2 * c3 - s1 * s2 * s3; break;
      case "YXZ":
        this._x = s1 * c2 * c3 + c1 * s2 * s3; this._y = c1 * s2 * c3 - s1 * c2 * s3;
        this._z = c1 * c2 * s3 - s1 * s2 * c3; this._w = c1 * c2 * c3 + s1 * s2 * s3; break;
      case "ZXY":
        this._x = s1 * c2 * c3 - c1 * s2 * s3; this._y = c1 * s2 * c3 + s1 * c2 * s3;
        this._z = c1 * c2 * s3 + s1 * s2 * c3; this._w = c1 * c2 * c3 - s1 * s2 * s3; break;
      case "ZYX":
        this._x = s1 * c2 * c3 - c1 * s2 * s3; this._y = c1 * s2 * c3 + s1 * c2 * s3;
        this._z = c1 * c2 * s3 - s1 * s2 * c3; this._w = c1 * c2 * c3 + s1 * s2 * s3; break;
      case "YZX":
        this._x = s1 * c2 * c3 + c1 * s2 * s3; this._y = c1 * s2 * c3 + s1 * c2 * s3;
        this._z = c1 * c2 * s3 - s1 * s2 * c3; this._w = c1 * c2 * c3 - s1 * s2 * s3; break;
      case "XZY":
        this._x = s1 * c2 * c3 - c1 * s2 * s3; this._y = c1 * s2 * c3 - s1 * c2 * s3;
        this._z = c1 * c2 * s3 + s1 * s2 * c3; this._w = c1 * c2 * c3 + s1 * s2 * s3; break;
    }
    if (update) this._onChangeCallback();
    return this;
  }

  setFromAxisAngle(axis: { x: number; y: number; z: number }, angle: number): this {
    const half = angle / 2, s = Math.sin(half);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(half));
  }

  setFromUnitVectors(vFrom: Vector3, vTo: Vector3): this {
    let r = vFrom.dot(vTo) + 1;
    if (r < 1e-6) {
      r = 0;
      if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
        return this.set(-vFrom.y, vFrom.x, 0, r).normalize();
      }
      return this.set(0, -vFrom.z, vFrom.y, r).normalize();
    }
    return this.set(
      vFrom.y * vTo.z - vFrom.z * vTo.y,
      vFrom.z * vTo.x - vFrom.x * vTo.z,
      vFrom.x * vTo.y - vFrom.y * vTo.x,
      r,
    ).normalize();
  }

  setFromRotationMatrix(m: Matrix4): this {
    const te = m.elements;
    const m11 = te[0], m12 = te[4], m13 = te[8];
    const m21 = te[1], m22 = te[5], m23 = te[9];
    const m31 = te[2], m32 = te[6], m33 = te[10];
    const trace = m11 + m22 + m33;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    }
    if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    }
    if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }

  multiply(q: Quaternion): this { return this.multiplyQuaternions(this, q); }
  premultiply(q: Quaternion): this { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a: Quaternion, b: Quaternion): this {
    const qax = a._x, qay = a._y, qaz = a._z, qaw = a._w;
    const qbx = b._x, qby = b._y, qbz = b._z, qbw = b._w;
    return this.set(
      qax * qbw + qaw * qbx + qay * qbz - qaz * qby,
      qay * qbw + qaw * qby + qaz * qbx - qax * qbz,
      qaz * qbw + qaw * qbz + qax * qby - qay * qbx,
      qaw * qbw - qax * qbx - qay * qby - qaz * qbz,
    );
  }
  invert(): this { return this.set(-this._x, -this._y, -this._z, this._w); }
  normalize(): this {
    let l = Math.hypot(this._x, this._y, this._z, this._w);
    if (l === 0) return this.identity();
    l = 1 / l;
    return this.set(this._x * l, this._y * l, this._z * l, this._w * l);
  }
  slerp(qb: Quaternion, t: number): this {
    if (t <= 0) return this;
    if (t >= 1) return this.copy(qb);
    let x = this._x, y = this._y, z = this._z, w = this._w;
    let bx = qb._x, by = qb._y, bz = qb._z, bw = qb._w;
    let cosHalf = w * bw + x * bx + y * by + z * bz;
    if (cosHalf < 0) {
      cosHalf = -cosHalf; bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    if (cosHalf >= 0.9999) {
      return this.set(x + (bx - x) * t, y + (by - y) * t, z + (bz - z) * t, w + (bw - w) * t).normalize();
    }
    const halfTheta = Math.acos(Math.min(1, cosHalf));
    const sinHalf = Math.sqrt(1 - cosHalf * cosHalf);
    const ratioA = Math.sin((1 - t) * halfTheta) / sinHalf;
    const ratioB = Math.sin(t * halfTheta) / sinHalf;
    return this.set(
      x * ratioA + bx * ratioB,
      y * ratioA + by * ratioB,
      z * ratioA + bz * ratioB,
      w * ratioA + bw * ratioB,
    );
  }
  slerpQuaternions(qa: Quaternion, qb: Quaternion, t: number): this {
    return this.copy(qa).slerp(qb, t);
  }
  fromArray(a: ArrayLike<number>, offset = 0): this {
    return this.set(a[offset], a[offset + 1], a[offset + 2], a[offset + 3]);
  }
  toArray(out: number[] = [], offset = 0): number[] {
    out[offset] = this._x; out[offset + 1] = this._y; out[offset + 2] = this._z; out[offset + 3] = this._w;
    return out;
  }
}

export class Matrix4 {
  elements: Float32Array;

  constructor() {
    this.elements = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
  }
  identity(): this {
    return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }
  set(
    n11: number, n12: number, n13: number, n14: number,
    n21: number, n22: number, n23: number, n24: number,
    n31: number, n32: number, n33: number, n34: number,
    n41: number, n42: number, n43: number, n44: number,
  ): this {
    const te = this.elements;
    te[0] = n11; te[4] = n12; te[8] = n13; te[12] = n14;
    te[1] = n21; te[5] = n22; te[9] = n23; te[13] = n24;
    te[2] = n31; te[6] = n32; te[10] = n33; te[14] = n34;
    te[3] = n41; te[7] = n42; te[11] = n43; te[15] = n44;
    return this;
  }
  copy(m: Matrix4): this { this.elements.set(m.elements); return this; }
  clone(): Matrix4 { return new Matrix4().copy(this); }
  multiply(m: Matrix4): this { return this.multiplyMatrices(this, m); }
  premultiply(m: Matrix4): this { return this.multiplyMatrices(m, this); }
  multiplyMatrices(a: Matrix4, b: Matrix4): this {
    const ae = a.elements, be = b.elements, te = this.elements;
    const a11 = ae[0], a12 = ae[4], a13 = ae[8], a14 = ae[12];
    const a21 = ae[1], a22 = ae[5], a23 = ae[9], a24 = ae[13];
    const a31 = ae[2], a32 = ae[6], a33 = ae[10], a34 = ae[14];
    const a41 = ae[3], a42 = ae[7], a43 = ae[11], a44 = ae[15];
    const b11 = be[0], b12 = be[4], b13 = be[8], b14 = be[12];
    const b21 = be[1], b22 = be[5], b23 = be[9], b24 = be[13];
    const b31 = be[2], b32 = be[6], b33 = be[10], b34 = be[14];
    const b41 = be[3], b42 = be[7], b43 = be[11], b44 = be[15];
    te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
    te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
    te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
    te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
    te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
    te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
    te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
    te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
    te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
    te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
    te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
    te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
    te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
    te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
    te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
    te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
    return this;
  }
  makeTranslation(x: number, y: number, z: number): this {
    return this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1);
  }
  makeRotationX(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1);
  }
  makeRotationY(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1);
  }
  makeRotationZ(theta: number): this {
    const c = Math.cos(theta), s = Math.sin(theta);
    return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }
  makeRotationAxis(axis: Vector3, angle: number): this {
    const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    const x = axis.x, y = axis.y, z = axis.z;
    const tx = t * x, ty = t * y;
    return this.set(
      tx * x + c, tx * y - s * z, tx * z + s * y, 0,
      tx * y + s * z, ty * y + c, ty * z - s * x, 0,
      tx * z - s * y, ty * z + s * x, t * z * z + c, 0,
      0, 0, 0, 1,
    );
  }
  makeScale(x: number, y: number, z: number): this {
    return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
  }
  makeRotationFromQuaternion(q: Quaternion): this {
    return this.compose(_zeroV, q, _oneV);
  }
  makeRotationFromEuler(e: Euler): this {
    return this.makeRotationFromQuaternion(_tmpQ.setFromEuler(e, false));
  }
  compose(pos: Vector3, quat: Quaternion, scale: Vector3): this {
    const te = this.elements;
    const x = quat._x, y = quat._y, z = quat._z, w = quat._w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = scale.x, sy = scale.y, sz = scale.z;
    te[0] = (1 - (yy + zz)) * sx; te[1] = (xy + wz) * sx; te[2] = (xz - wy) * sx; te[3] = 0;
    te[4] = (xy - wz) * sy; te[5] = (1 - (xx + zz)) * sy; te[6] = (yz + wx) * sy; te[7] = 0;
    te[8] = (xz + wy) * sz; te[9] = (yz - wx) * sz; te[10] = (1 - (xx + yy)) * sz; te[11] = 0;
    te[12] = pos.x; te[13] = pos.y; te[14] = pos.z; te[15] = 1;
    return this;
  }
  decompose(pos: Vector3, quat: Quaternion, scale: Vector3): this {
    const te = this.elements;
    let sx = Math.hypot(te[0], te[1], te[2]);
    const sy = Math.hypot(te[4], te[5], te[6]);
    const sz = Math.hypot(te[8], te[9], te[10]);
    // Check negative determinant
    const det =
      te[0] * (te[5] * te[10] - te[6] * te[9]) -
      te[4] * (te[1] * te[10] - te[2] * te[9]) +
      te[8] * (te[1] * te[6] - te[2] * te[5]);
    if (det < 0) sx = -sx;
    pos.x = te[12]; pos.y = te[13]; pos.z = te[14];
    const m = _tmpDecompM.copy(this);
    const invSX = sx !== 0 ? 1 / sx : 0;
    const invSY = sy !== 0 ? 1 / sy : 0;
    const invSZ = sz !== 0 ? 1 / sz : 0;
    m.elements[0] *= invSX; m.elements[1] *= invSX; m.elements[2] *= invSX;
    m.elements[4] *= invSY; m.elements[5] *= invSY; m.elements[6] *= invSY;
    m.elements[8] *= invSZ; m.elements[9] *= invSZ; m.elements[10] *= invSZ;
    quat.setFromRotationMatrix(m);
    scale.x = sx; scale.y = sy; scale.z = sz;
    return this;
  }
  setPosition(x: number | Vector3, y?: number, z?: number): this {
    const te = this.elements;
    if (x instanceof Vector3) {
      te[12] = x.x; te[13] = x.y; te[14] = x.z;
    } else {
      te[12] = x; te[13] = y || 0; te[14] = z || 0;
    }
    return this;
  }
  lookAt(eye: Vector3, target: Vector3, up: Vector3): this {
    const te = this.elements;
    _zV.subVectors(eye, target);
    if (_zV.lengthSq() === 0) _zV.z = 1;
    _zV.normalize();
    _xV.crossVectors(up, _zV);
    if (_xV.lengthSq() === 0) {
      if (Math.abs(up.z) === 1) _zV.x += 0.0001;
      else _zV.z += 0.0001;
      _zV.normalize();
      _xV.crossVectors(up, _zV);
    }
    _xV.normalize();
    _yV.crossVectors(_zV, _xV);
    te[0] = _xV.x; te[4] = _yV.x; te[8] = _zV.x;
    te[1] = _xV.y; te[5] = _yV.y; te[9] = _zV.y;
    te[2] = _xV.z; te[6] = _yV.z; te[10] = _zV.z;
    return this;
  }
  makePerspective(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    const te = this.elements;
    const x = (2 * near) / (right - left);
    const y = (2 * near) / (top - bottom);
    const a = (right + left) / (right - left);
    const b = (top + bottom) / (top - bottom);
    const c = -(far + near) / (far - near);
    const d = (-2 * far * near) / (far - near);
    te[0] = x; te[4] = 0; te[8] = a; te[12] = 0;
    te[1] = 0; te[5] = y; te[9] = b; te[13] = 0;
    te[2] = 0; te[6] = 0; te[10] = c; te[14] = d;
    te[3] = 0; te[7] = 0; te[11] = -1; te[15] = 0;
    return this;
  }
  makeOrthographic(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    const te = this.elements;
    const w = 1 / (right - left), h = 1 / (top - bottom), p = 1 / (far - near);
    const x = (right + left) * w, y = (top + bottom) * h, z = (far + near) * p;
    te[0] = 2 * w; te[4] = 0; te[8] = 0; te[12] = -x;
    te[1] = 0; te[5] = 2 * h; te[9] = 0; te[13] = -y;
    te[2] = 0; te[6] = 0; te[10] = -2 * p; te[14] = -z;
    te[3] = 0; te[7] = 0; te[11] = 0; te[15] = 1;
    return this;
  }
  invert(): this {
    const te = this.elements;
    const n11 = te[0], n21 = te[1], n31 = te[2], n41 = te[3];
    const n12 = te[4], n22 = te[5], n32 = te[6], n42 = te[7];
    const n13 = te[8], n23 = te[9], n33 = te[10], n43 = te[11];
    const n14 = te[12], n24 = te[13], n34 = te[14], n44 = te[15];
    const t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43 - n23 * n32 * n44 + n22 * n33 * n44;
    const t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43 + n13 * n32 * n44 - n12 * n33 * n44;
    const t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43 - n13 * n22 * n44 + n12 * n23 * n44;
    const t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34;
    const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
    if (det === 0) return this.identity();
    const inv = 1 / det;
    te[0] = t11 * inv;
    te[1] = (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43 + n23 * n31 * n44 - n21 * n33 * n44) * inv;
    te[2] = (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42 - n22 * n31 * n44 + n21 * n32 * n44) * inv;
    te[3] = (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42 + n22 * n31 * n43 - n21 * n32 * n43) * inv;
    te[4] = t12 * inv;
    te[5] = (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43 - n13 * n31 * n44 + n11 * n33 * n44) * inv;
    te[6] = (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42 + n12 * n31 * n44 - n11 * n32 * n44) * inv;
    te[7] = (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42 - n12 * n31 * n43 + n11 * n32 * n43) * inv;
    te[8] = t13 * inv;
    te[9] = (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43 + n13 * n21 * n44 - n11 * n23 * n44) * inv;
    te[10] = (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42 - n12 * n21 * n44 + n11 * n22 * n44) * inv;
    te[11] = (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42 + n12 * n21 * n43 - n11 * n22 * n43) * inv;
    te[12] = t14 * inv;
    te[13] = (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33 - n13 * n21 * n34 + n11 * n23 * n34) * inv;
    te[14] = (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32 + n12 * n21 * n34 - n11 * n22 * n34) * inv;
    te[15] = (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32 - n12 * n21 * n33 + n11 * n22 * n33) * inv;
    return this;
  }
  fromArray(a: ArrayLike<number>, offset = 0): this {
    for (let i = 0; i < 16; i++) this.elements[i] = a[offset + i];
    return this;
  }
  toArray(out: number[] | Float32Array = [], offset = 0): number[] | Float32Array {
    for (let i = 0; i < 16; i++) out[offset + i] = this.elements[i];
    return out;
  }
}

const NAMED_COLORS: Record<string, number> = {
  white: 0xffffff, black: 0x000000, red: 0xff0000, green: 0x008000, blue: 0x0000ff,
  yellow: 0xffff00, cyan: 0x00ffff, magenta: 0xff00ff, gray: 0x808080, grey: 0x808080,
  silver: 0xc0c0c0, orange: 0xffa500, pink: 0xffc0cb, purple: 0x800080, gold: 0xffd700,
  navy: 0x000080, teal: 0x008080, lime: 0x00ff00, coral: 0xff7f50, skyblue: 0x87ceeb,
};

// Three.js-compatible linear-sRGB Color (r, g, b stored in working linear space).
export class Color {
  r = 1;
  g = 1;
  b = 1;

  constructor(r?: ColorRepresentation, g?: number, b?: number) {
    if (g !== undefined && b !== undefined && typeof r === "number") {
      this.setRGB(r, g, b);
    } else if (r !== undefined) {
      this.set(r);
    }
  }

  set(v: ColorRepresentation): this {
    if (v instanceof Color) { this.r = v.r; this.g = v.g; this.b = v.b; return this; }
    if (typeof v === "number") return this.setHex(v);
    if (typeof v === "string") return this.setStyle(v);
    if (Array.isArray(v) && v.length >= 3) { this.r = v[0]; this.g = v[1]; this.b = v[2]; }
    return this;
  }

  setHex(hex: number): this {
    const h = hex | 0;
    this.r = SRGB_LUT[(h >> 16) & 255];
    this.g = SRGB_LUT[(h >> 8) & 255];
    this.b = SRGB_LUT[h & 255];
    return this;
  }

  setRGB(r: number, g: number, b: number, colorSpace = LinearSRGBColorSpace): this {
    if (colorSpace === SRGBColorSpace) {
      this.r = srgbToLinear(r); this.g = srgbToLinear(g); this.b = srgbToLinear(b);
    } else {
      this.r = r; this.g = g; this.b = b;
    }
    return this;
  }

  setHSL(h: number, s: number, l: number): this {
    h = MathUtils.euclideanModulo(h, 1);
    s = MathUtils.clamp(s, 0, 1);
    l = MathUtils.clamp(l, 0, 1);
    if (s === 0) {
      const v = srgbToLinear(l);
      this.r = this.g = this.b = v;
      return this;
    }
    const q = l <= 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t);
      return p;
    };
    this.r = srgbToLinear(hue2rgb(h + 1 / 3));
    this.g = srgbToLinear(hue2rgb(h));
    this.b = srgbToLinear(hue2rgb(h - 1 / 3));
    return this;
  }

  offsetHSL(dh: number, ds: number, dl: number): this {
    const r = linearToSRGB(this.r), g = linearToSRGB(this.g), b = linearToSRGB(this.b);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (min + max) * 0.5;
    if (min !== max) {
      const d = max - min;
      s = l <= 0.5 ? d / (max + min) : d / (2 - max - min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return this.setHSL(h + dh, s + ds, l + dl);
  }

  convertSRGBToLinear(): this {
    this.r = srgbToLinear(this.r); this.g = srgbToLinear(this.g); this.b = srgbToLinear(this.b);
    return this;
  }

  convertLinearToSRGB(): this {
    this.r = linearToSRGB(this.r); this.g = linearToSRGB(this.g); this.b = linearToSRGB(this.b);
    return this;
  }

  setStyle(style: string): this {
    const cached = _colorLinearCache.get(style);
    if (cached) {
      this.r = cached[0]; this.g = cached[1]; this.b = cached[2];
      return this;
    }
    const s = style.trim().toLowerCase();
    if (NAMED_COLORS[s] !== undefined) {
      this.setHex(NAMED_COLORS[s]);
    } else if (s.startsWith("#")) {
      const hex = s.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16) & 255;
        const g = parseInt(hex[1] + hex[1], 16) & 255;
        const b = parseInt(hex[2] + hex[2], 16) & 255;
        this.r = SRGB_LUT[r]; this.g = SRGB_LUT[g]; this.b = SRGB_LUT[b];
      } else if (hex.length === 6 || hex.length === 8) {
        this.setHex(parseInt(hex.slice(0, 6), 16));
      }
    } else {
      const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(s);
      if (m) {
        this.setRGB(parseFloat(m[1]) / 255, parseFloat(m[2]) / 255, parseFloat(m[3]) / 255, SRGBColorSpace);
      }
    }
    if (_colorLinearCache.size < 1024) {
      _colorLinearCache.set(style, [this.r, this.g, this.b]);
    }
    return this;
  }

  clone(): Color { return new Color().copy(this); }
  copy(c: Color): this { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  multiplyScalar(s: number): this { this.r *= s; this.g *= s; this.b *= s; return this; }
  lerp(c: Color, alpha: number): this {
    this.r += (c.r - this.r) * alpha; this.g += (c.g - this.g) * alpha; this.b += (c.b - this.b) * alpha;
    return this;
  }
  getHex(): number {
    const r = Math.round(MathUtils.clamp(linearToSRGB(this.r), 0, 1) * 255);
    const g = Math.round(MathUtils.clamp(linearToSRGB(this.g), 0, 1) * 255);
    const b = Math.round(MathUtils.clamp(linearToSRGB(this.b), 0, 1) * 255);
    return (r << 16) | (g << 8) | b;
  }
  toArray(out: number[] = [], offset = 0): number[] {
    out[offset] = this.r; out[offset + 1] = this.g; out[offset + 2] = this.b; return out;
  }
}

export function parseColorLinear(v: ColorRepresentation | undefined, fallback: [number, number, number] = [1, 1, 1]): [number, number, number] {
  if (v === undefined || v === null) return fallback;
  if (v instanceof Color) return [v.r, v.g, v.b];
  if (typeof v === "string") {
    const cached = _colorLinearCache.get(v);
    if (cached) return cached;
  } else if (typeof v === "number") {
    const h = v | 0;
    return [SRGB_LUT[(h >> 16) & 255], SRGB_LUT[(h >> 8) & 255], SRGB_LUT[h & 255]];
  } else if (Array.isArray(v) && v.length >= 3) {
    return [v[0], v[1], v[2]];
  }
  const c = new Color(v);
  return [c.r, c.g, c.b];
}

export function parseColorSRGB4(v: ColorRepresentation | undefined, fallback: [number, number, number, number] = [0, 0, 0, 0]): [number, number, number, number] {
  if (v === undefined || v === null || v === "transparent") return fallback;
  if (v instanceof Color) return [linearToSRGB(v.r), linearToSRGB(v.g), linearToSRGB(v.b), 1];
  if (typeof v === "number") {
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 1];
  }
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "transparent" || s === "none") return [0, 0, 0, 0];
    if (s.startsWith("#")) {
      const hex = s.slice(1);
      if (hex.length === 8) {
        return [
          parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255, parseInt(hex.slice(6, 8), 16) / 255,
        ];
      }
      if (hex.length === 4) {
        return [
          parseInt(hex[0] + hex[0], 16) / 255, parseInt(hex[1] + hex[1], 16) / 255,
          parseInt(hex[2] + hex[2], 16) / 255, parseInt(hex[3] + hex[3], 16) / 255,
        ];
      }
    }
    const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(s);
    if (m) {
      return [parseFloat(m[1]) / 255, parseFloat(m[2]) / 255, parseFloat(m[3]) / 255, parseFloat(m[4])];
    }
    const c = new Color(s);
    return [linearToSRGB(c.r), linearToSRGB(c.g), linearToSRGB(c.b), 1];
  }
  if (Array.isArray(v)) {
    return [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, (v as any)[3] ?? 1];
  }
  return fallback;
}

export class Box3 {
  min: Vector3;
  max: Vector3;
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) {
    this.min = min; this.max = max;
  }
  makeEmpty(): this {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    return this;
  }
  expandByPoint(p: Vector3): this {
    if (p.x < this.min.x) this.min.x = p.x;
    if (p.y < this.min.y) this.min.y = p.y;
    if (p.z < this.min.z) this.min.z = p.z;
    if (p.x > this.max.x) this.max.x = p.x;
    if (p.y > this.max.y) this.max.y = p.y;
    if (p.z > this.max.z) this.max.z = p.z;
    return this;
  }
  setFromObject(object: any): this {
    this.makeEmpty();
    if (!object) return this;
    if (typeof object.updateMatrixWorld === "function") object.updateMatrixWorld(true);
    const v = new Vector3();
    const visit = (o: any) => {
      const geo = o.geometry;
      if (geo && geo.attributes && geo.attributes.position) {
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          if (o.matrixWorld) v.applyMatrix4(o.matrixWorld);
          this.expandByPoint(v);
        }
      }
      if (Array.isArray(o.children)) {
        for (let i = 0; i < o.children.length; i++) visit(o.children[i]);
      }
    };
    visit(object);
    return this;
  }
  getCenter(target = new Vector3()): Vector3 {
    return target.addVectors(this.min, this.max).multiplyScalar(0.5);
  }
  getSize(target = new Vector3()): Vector3 {
    return target.subVectors(this.max, this.min);
  }
}

export class Sphere {
  center: Vector3;
  radius: number;
  constructor(center = new Vector3(), radius = -1) {
    this.center = center; this.radius = radius;
  }
}

// ---------- Curves & 2D Shapes (Three.js compatible) ----------

export function toVec3(v: Vec3Like): Vector3 {
  if (v instanceof Vector3) return v.clone();
  if (Array.isArray(v)) return new Vector3(v[0] || 0, v[1] || 0, v[2] || 0);
  return new Vector3(v.x || 0, v.y || 0, v.z || 0);
}

export class Curve3 {
  arcLengthDivisions = 200;
  _cacheArcLengths: number[] | null = null;

  getPoint(_t: number, target = new Vector3()): Vector3 { return target; }

  getLengths(divisions = this.arcLengthDivisions): number[] {
    if (this._cacheArcLengths && this._cacheArcLengths.length === divisions + 1) {
      return this._cacheArcLengths;
    }
    const cache: number[] = [0];
    let last = this.getPoint(0);
    let sum = 0;
    for (let p = 1; p <= divisions; p++) {
      const cur = this.getPoint(p / divisions);
      sum += cur.distanceTo(last);
      cache.push(sum);
      last = cur;
    }
    this._cacheArcLengths = cache;
    return cache;
  }

  getLength(): number {
    const lens = this.getLengths();
    return lens[lens.length - 1];
  }

  getUtoTmapping(u: number): number {
    const lens = this.getLengths();
    const n = lens.length;
    const target = MathUtils.clamp(u, 0, 1) * lens[n - 1];
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lens[mid] < target) lo = mid + 1;
      else if (lens[mid] > target) hi = mid - 1;
      else { hi = mid; break; }
    }
    const i = Math.max(0, Math.min(n - 2, hi));
    const segLen = lens[i + 1] - lens[i];
    const frac = segLen > 1e-9 ? (target - lens[i]) / segLen : 0;
    return (i + frac) / (n - 1);
  }

  getPointAt(u: number, target = new Vector3()): Vector3 {
    return this.getPoint(this.getUtoTmapping(u), target);
  }

  getTangent(t: number, target = new Vector3()): Vector3 {
    const d = 1e-4;
    const t1 = Math.max(0, t - d), t2 = Math.min(1, t + d);
    const p1 = this.getPoint(t1), p2 = this.getPoint(t2);
    return target.subVectors(p2, p1).normalize();
  }

  getTangentAt(u: number, target = new Vector3()): Vector3 {
    return this.getTangent(this.getUtoTmapping(u), target);
  }

  getPoints(divisions = 5): Vector3[] {
    const pts: Vector3[] = [];
    for (let d = 0; d <= divisions; d++) pts.push(this.getPoint(d / divisions));
    return pts;
  }

  computeFrenetFrames(segments: number, closed = false): { tangents: Vector3[]; normals: Vector3[]; binormals: Vector3[] } {
    const tangents: Vector3[] = [];
    const normals: Vector3[] = [];
    const binormals: Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      tangents.push(this.getTangentAt(i / segments).normalize());
    }
    const normal = new Vector3();
    let minC = Infinity;
    const tx = Math.abs(tangents[0].x), ty = Math.abs(tangents[0].y), tz = Math.abs(tangents[0].z);
    if (tx <= minC) { minC = tx; normal.set(1, 0, 0); }
    if (ty <= minC) { minC = ty; normal.set(0, 1, 0); }
    if (tz <= minC) { normal.set(0, 0, 1); }
    const vec = new Vector3().crossVectors(tangents[0], normal).normalize();
    normals[0] = new Vector3().crossVectors(tangents[0], vec).normalize();
    binormals[0] = new Vector3().crossVectors(tangents[0], normals[0]).normalize();

    const mat = new Matrix4();
    for (let i = 1; i <= segments; i++) {
      normals[i] = normals[i - 1].clone();
      const axis = new Vector3().crossVectors(tangents[i - 1], tangents[i]);
      if (axis.length() > 1e-6) {
        axis.normalize();
        const theta = Math.acos(MathUtils.clamp(tangents[i - 1].dot(tangents[i]), -1, 1));
        normals[i].applyQuaternion(_tmpQ.setFromAxisAngle(axis, theta));
      }
      binormals[i] = new Vector3().crossVectors(tangents[i], normals[i]).normalize();
    }
    if (closed) {
      let theta = Math.acos(MathUtils.clamp(normals[0].dot(normals[segments]), -1, 1)) / segments;
      if (tangents[0].dot(new Vector3().crossVectors(normals[0], normals[segments])) > 0) theta = -theta;
      for (let i = 1; i <= segments; i++) {
        normals[i].applyQuaternion(_tmpQ.setFromAxisAngle(tangents[i], theta * i));
        binormals[i].crossVectors(tangents[i], normals[i]).normalize();
      }
    }
    void mat;
    return { tangents, normals, binormals };
  }
}

export class LineCurve3 extends Curve3 {
  v1: Vector3;
  v2: Vector3;
  constructor(v1: Vec3Like, v2: Vec3Like) {
    super();
    this.v1 = toVec3(v1);
    this.v2 = toVec3(v2);
  }
  getPoint(t: number, target = new Vector3()): Vector3 {
    return target.lerpVectors(this.v1, this.v2, t);
  }
}

export class CubicBezierCurve3 extends Curve3 {
  v0: Vector3; v1: Vector3; v2: Vector3; v3: Vector3;
  constructor(v0: Vec3Like, v1: Vec3Like, v2: Vec3Like, v3: Vec3Like) {
    super();
    this.v0 = toVec3(v0); this.v1 = toVec3(v1); this.v2 = toVec3(v2); this.v3 = toVec3(v3);
  }
  getPoint(t: number, target = new Vector3()): Vector3 {
    const k = 1 - t;
    const b0 = k * k * k, b1 = 3 * k * k * t, b2 = 3 * k * t * t, b3 = t * t * t;
    return target.set(
      b0 * this.v0.x + b1 * this.v1.x + b2 * this.v2.x + b3 * this.v3.x,
      b0 * this.v0.y + b1 * this.v1.y + b2 * this.v2.y + b3 * this.v3.y,
      b0 * this.v0.z + b1 * this.v1.z + b2 * this.v2.z + b3 * this.v3.z,
    );
  }
}

export class CatmullRomCurve3 extends Curve3 {
  points: Vector3[];
  closed: boolean;
  tension: number;
  _flatPts: Float32Array | null = null;

  constructor(points: Vec3Like[] = [], closed = false, _curveType = "centripetal", tension = 0.5) {
    super();
    this.points = points.map(toVec3);
    this.closed = closed;
    this.tension = tension;
  }

  _packedPoints(): Float32Array {
    if (this._flatPts && this._flatPts.length === this.points.length * 3) return this._flatPts;
    const flat = new Float32Array(this.points.length * 3);
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      flat[i * 3] = p.x; flat[i * 3 + 1] = p.y; flat[i * 3 + 2] = p.z;
    }
    this._flatPts = flat;
    return flat;
  }

  override getPointAt(u: number, target = new Vector3()): Vector3 {
    if (typeof __am !== "undefined" && typeof __am.evalCatmullRom3D === "function" && this.points.length >= 2) {
      const r = __am.evalCatmullRom3D(this._packedPoints(), this.closed, this.tension, u);
      return target.set(r[0], r[1], r[2]);
    }
    return super.getPointAt(u, target);
  }

  override getTangentAt(u: number, target = new Vector3()): Vector3 {
    if (typeof __am !== "undefined" && typeof __am.evalCatmullRom3D === "function" && this.points.length >= 2) {
      const r = __am.evalCatmullRom3D(this._packedPoints(), this.closed, this.tension, u);
      return target.set(r[3], r[4], r[5]);
    }
    return super.getTangentAt(u, target);
  }

  override getLength(): number {
    if (typeof __am !== "undefined" && typeof __am.evalCatmullRom3D === "function" && this.points.length >= 2) {
      const r = __am.evalCatmullRom3D(this._packedPoints(), this.closed, this.tension, 0);
      return r[6];
    }
    return super.getLength();
  }

  getPoint(t: number, target = new Vector3()): Vector3 {
    const pts = this.points;
    const l = pts.length;
    if (l === 0) return target.set(0, 0, 0);
    if (l === 1) return target.copy(pts[0]);

    const p = (l - (this.closed ? 0 : 1)) * MathUtils.clamp(t, 0, 1);
    let intPoint = Math.floor(p);
    let weight = p - intPoint;
    if (this.closed) {
      intPoint += intPoint > 0 ? 0 : (Math.floor(Math.abs(intPoint) / l) + 1) * l;
    } else if (weight === 0 && intPoint === l - 1) {
      intPoint = l - 2;
      weight = 1;
    }

    const p0 = pts[(intPoint - 1 + l) % l];
    const p1 = pts[intPoint % l];
    const p2 = pts[(intPoint + 1) % l];
    const p3 = pts[(intPoint + 2) % l];

    const a0 = !this.closed && intPoint === 0 ? p1.clone().sub(p2).add(p1) : p0;
    const a3 = !this.closed && intPoint + 2 >= l ? p2.clone().sub(p1).add(p2) : p3;

    const w2 = weight * weight, w3 = w2 * weight;
    const catmull = (v0: number, v1: number, v2: number, v3: number) => {
      const m0 = (v2 - v0) * this.tension;
      const m1 = (v3 - v1) * this.tension;
      return (2 * v1 - 2 * v2 + m0 + m1) * w3 + (-3 * v1 + 3 * v2 - 2 * m0 - m1) * w2 + m0 * weight + v1;
    };
    return target.set(
      catmull(a0.x, p1.x, p2.x, a3.x),
      catmull(a0.y, p1.y, p2.y, a3.y),
      catmull(a0.z, p1.z, p2.z, a3.z),
    );
  }
}

export class SplineCurve {
  points: Vector2[];
  constructor(points: Vec2Like[] = []) {
    this.points = points.map((p) => Array.isArray(p) ? new Vector2(p[0] || 0, p[1] || 0) : new Vector2(p.x || 0, p.y || 0));
  }
  getPoint(t: number, target = new Vector2()): Vector2 {
    const pts = this.points;
    const l = pts.length;
    if (l === 0) return target.set(0, 0);
    if (l === 1) return target.copy(pts[0]);
    const p = (l - 1) * MathUtils.clamp(t, 0, 1);
    const intPt = Math.floor(p);
    const w = p - intPt;
    const p0 = pts[intPt === 0 ? 0 : intPt - 1];
    const p1 = pts[intPt];
    const p2 = pts[intPt > l - 2 ? l - 1 : intPt + 1];
    const p3 = pts[intPt > l - 3 ? l - 1 : intPt + 2];
    const w2 = w * w, w3 = w2 * w;
    const cr = (v0: number, v1: number, v2: number, v3: number) => {
      const m0 = (v2 - v0) * 0.5, m1 = (v3 - v1) * 0.5;
      return (2 * v1 - 2 * v2 + m0 + m1) * w3 + (-3 * v1 + 3 * v2 - 2 * m0 - m1) * w2 + m0 * w + v1;
    };
    return target.set(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y));
  }
  getPoints(divisions = 5): Vector2[] {
    const out: Vector2[] = [];
    for (let d = 0; d <= divisions; d++) out.push(this.getPoint(d / divisions));
    return out;
  }
}

export class Shape {
  _pts: [number, number][] = [];
  _cx = 0;
  _cy = 0;
  holes: Shape[] = [];

  constructor(points?: Vec2Like[]) {
    if (points && points.length > 0) {
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const x = Array.isArray(pt) ? pt[0] : pt.x;
        const y = Array.isArray(pt) ? pt[1] : pt.y;
        if (i === 0) this.moveTo(x, y);
        else this.lineTo(x, y);
      }
    }
  }
  moveTo(x: number, y: number): this { this._cx = x; this._cy = y; this._pts.push([x, y]); return this; }
  lineTo(x: number, y: number): this { this._cx = x; this._cy = y; this._pts.push([x, y]); return this; }
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number, segs = 12): this {
    const x0 = this._cx, y0 = this._cy;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs, k = 1 - t;
      this._pts.push([k * k * x0 + 2 * k * t * cpx + t * t * x, k * k * y0 + 2 * k * t * cpy + t * t * y]);
    }
    this._cx = x; this._cy = y;
    return this;
  }
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number, segs = 16): this {
    const x0 = this._cx, y0 = this._cy;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs, k = 1 - t;
      this._pts.push([
        k * k * k * x0 + 3 * k * k * t * cp1x + 3 * k * t * t * cp2x + t * t * t * x,
        k * k * k * y0 + 3 * k * k * t * cp1y + 3 * k * t * t * cp2y + t * t * t * y,
      ]);
    }
    this._cx = x; this._cy = y;
    return this;
  }
  absarc(ax: number, ay: number, r: number, startAng: number, endAng: number, ccw = false, segs = 24): this {
    return this.absellipse(ax, ay, r, r, startAng, endAng, ccw, 0, segs);
  }
  absellipse(ax: number, ay: number, xRadius: number, yRadius: number, startAng: number, endAng: number, ccw = false, rotation = 0, segs = 24): this {
    let sweep = endAng - startAng;
    if (ccw && sweep > 0) sweep -= Math.PI * 2;
    if (!ccw && sweep < 0) sweep += Math.PI * 2;
    const cosR = rotation !== 0 ? Math.cos(rotation) : 1;
    const sinR = rotation !== 0 ? Math.sin(rotation) : 0;
    for (let i = 0; i <= segs; i++) {
      const a = startAng + (sweep * i) / segs;
      const lx = Math.cos(a) * xRadius;
      const ly = Math.sin(a) * yRadius;
      const x = ax + lx * cosR - ly * sinR;
      const y = ay + lx * sinR + ly * cosR;
      this._pts.push([x, y]);
      this._cx = x; this._cy = y;
    }
    return this;
  }
  closePath(): this { return this; }
  getPoints(_divisions?: number): Vector2[] {
    const out: Vector2[] = new Array(this._pts.length);
    for (let i = 0; i < this._pts.length; i++) {
      out[i] = new Vector2(this._pts[i][0], this._pts[i][1]);
    }
    return out;
  }
}

// ---------- Immutable Spatial Transform (2.5D & 3D Bridge) ----------

function quatNorm4(q: Quat): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len < 1e-12) return [0, 0, 0, 1];
  const inv = 1 / len;
  return [q[0] * inv, q[1] * inv, q[2] * inv, q[3] * inv];
}

function quatMul4(a: Quat, b: Quat): Quat {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatAxisDeg(ax: number, ay: number, az: number, deg: number): Quat {
  const half = deg * DEG2RAD * 0.5;
  const s = Math.sin(half);
  return [ax * s, ay * s, az * s, Math.cos(half)];
}

function quatRotVec(q: Quat, v: Vec3): Vec3 {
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

function quatSlerp4(a: Quat, b: Quat, t: number): Quat {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (dot > 0.9995) {
    return quatNorm4([
      a[0] + (bx - a[0]) * t, a[1] + (by - a[1]) * t,
      a[2] + (bz - a[2]) * t, a[3] + (bw - a[3]) * t,
    ]);
  }
  const theta = Math.acos(Math.min(1, Math.max(-1, dot)));
  const sinT = Math.sin(theta);
  const w0 = Math.sin((1 - t) * theta) / sinT;
  const w1 = Math.sin(t * theta) / sinT;
  return [a[0] * w0 + bx * w1, a[1] * w0 + by * w1, a[2] * w0 + bz * w1, a[3] * w0 + bw * w1];
}

function quatToEulerDeg4(q: Quat): Vec3 {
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

export interface Transform3DSpec {
  position?: Vec3;
  rotation?: Vec3; // radians (Three.js XYZ Euler)
  quaternion?: Quat;
  scale?: number | Vec3;
  lookAt?: Vec3;
  up?: Vec3;
}

export class Transform3D {
  readonly position: Vec3;
  readonly quaternion: Quat;
  readonly scaling: Vec3;

  constructor(position: Vec3 = [0, 0, 0], quaternion: Quat = [0, 0, 0, 1], scaling: Vec3 = [1, 1, 1]) {
    this.position = [position[0], position[1], position[2]];
    this.quaternion = quatNorm4(quaternion);
    this.scaling = [scaling[0], scaling[1], scaling[2]];
  }

  static identity(): Transform3D {
    return new Transform3D();
  }

  static from(spec?: Transform3DSpec | Transform3D): Transform3D {
    if (!spec) return Transform3D.identity();
    if (spec instanceof Transform3D) return spec;
    const pos: Vec3 = Array.isArray(spec.position)
      ? [Number(spec.position[0]) || 0, Number(spec.position[1]) || 0, Number(spec.position[2]) || 0]
      : [0, 0, 0];
    let rot: Quat = [0, 0, 0, 1];
    if (Array.isArray(spec.quaternion)) {
      rot = [Number(spec.quaternion[0]) || 0, Number(spec.quaternion[1]) || 0, Number(spec.quaternion[2]) || 0, Number(spec.quaternion[3]) ?? 1];
    } else if (Array.isArray(spec.rotation)) {
      // Three.js standard: rotation is in radians (XYZ Euler)
      const q = new Quaternion().setFromEuler(
        new Euler(Number(spec.rotation[0]) || 0, Number(spec.rotation[1]) || 0, Number(spec.rotation[2]) || 0, "XYZ"),
        false,
      );
      rot = [q.x, q.y, q.z, q.w];
    }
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

  static fromMatrix4(m: Matrix4): Transform3D {
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    m.decompose(p, q, s);
    return new Transform3D([p.x, p.y, p.z], [q.x, q.y, q.z, q.w], [s.x, s.y, s.z]);
  }

  static fromObject3D(obj: any): Transform3D {
    if (typeof obj.updateMatrixWorld === "function") obj.updateMatrixWorld(true);
    return Transform3D.fromMatrix4(obj.matrixWorld);
  }

  translate(x: number, y = 0, z = 0): Transform3D {
    return this.multiply(new Transform3D([x, y, z]));
  }

  rotateX(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisDeg(1, 0, 0, deg)));
  }

  rotateY(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisDeg(0, 1, 0, deg)));
  }

  rotateZ(deg: number): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], quatAxisDeg(0, 0, 1, deg)));
  }

  scale(sx: number, sy = sx, sz = sx): Transform3D {
    return this.multiply(new Transform3D([0, 0, 0], [0, 0, 0, 1], [sx, sy, sz]));
  }

  lookAt(target: Vec3, up: Vec3 = [0, 1, 0]): Transform3D {
    const m = new Matrix4().lookAt(
      new Vector3(this.position[0], this.position[1], this.position[2]),
      new Vector3(target[0], target[1], target[2]),
      new Vector3(up[0], up[1], up[2]),
    );
    const q = new Quaternion().setFromRotationMatrix(m);
    return new Transform3D(this.position, [q.x, q.y, q.z, q.w], this.scaling);
  }

  multiply(other: Transform3D): Transform3D {
    const scaled: Vec3 = [
      this.scaling[0] * other.position[0],
      this.scaling[1] * other.position[1],
      this.scaling[2] * other.position[2],
    ];
    const rotated = quatRotVec(this.quaternion, scaled);
    return new Transform3D(
      [this.position[0] + rotated[0], this.position[1] + rotated[1], this.position[2] + rotated[2]],
      quatMul4(this.quaternion, other.quaternion),
      [this.scaling[0] * other.scaling[0], this.scaling[1] * other.scaling[1], this.scaling[2] * other.scaling[2]],
    );
  }

  invert(): Transform3D {
    const invQ: Quat = [-this.quaternion[0], -this.quaternion[1], -this.quaternion[2], this.quaternion[3]];
    const invS: Vec3 = [
      Math.abs(this.scaling[0]) > 1e-9 ? 1 / this.scaling[0] : 0,
      Math.abs(this.scaling[1]) > 1e-9 ? 1 / this.scaling[1] : 0,
      Math.abs(this.scaling[2]) > 1e-9 ? 1 / this.scaling[2] : 0,
    ];
    const negRot = quatRotVec(invQ, [-this.position[0], -this.position[1], -this.position[2]]);
    return new Transform3D([negRot[0] * invS[0], negRot[1] * invS[1], negRot[2] * invS[2]], invQ, invS);
  }

  lerp(target: Transform3D, alpha: number): Transform3D {
    const t = MathUtils.clamp(alpha, 0, 1);
    return new Transform3D(
      [
        this.position[0] + (target.position[0] - this.position[0]) * t,
        this.position[1] + (target.position[1] - this.position[1]) * t,
        this.position[2] + (target.position[2] - this.position[2]) * t,
      ],
      quatSlerp4(this.quaternion, target.quaternion, t),
      [
        this.scaling[0] + (target.scaling[0] - this.scaling[0]) * t,
        this.scaling[1] + (target.scaling[1] - this.scaling[1]) * t,
        this.scaling[2] + (target.scaling[2] - this.scaling[2]) * t,
      ],
    );
  }

  apply(point: Vec3): Vec3 {
    const rot = quatRotVec(this.quaternion, [
      point[0] * this.scaling[0], point[1] * this.scaling[1], point[2] * this.scaling[2],
    ]);
    return [rot[0] + this.position[0], rot[1] + this.position[1], rot[2] + this.position[2]];
  }

  applyDirection(v: Vec3): Vec3 {
    return quatRotVec(this.quaternion, v);
  }

  basis(): { U: Vec3; V: Vec3; N: Vec3 } {
    return {
      U: quatRotVec(this.quaternion, [1, 0, 0]),
      V: quatRotVec(this.quaternion, [0, 1, 0]),
      N: quatRotVec(this.quaternion, [0, 0, 1]),
    };
  }

  toEuler(): Vec3 {
    return quatToEulerDeg4(this.quaternion);
  }

  toMatrix4(target = new Matrix4()): Matrix4 {
    return target.compose(
      new Vector3(this.position[0], this.position[1], this.position[2]),
      new Quaternion(this.quaternion[0], this.quaternion[1], this.quaternion[2], this.quaternion[3]),
      new Vector3(this.scaling[0], this.scaling[1], this.scaling[2]),
    );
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
  options?: { easing?: any },
): Transform3D {
  const n = transforms.length;
  if (n === 0) throw new Error("interpolateTransform requires a non-empty transforms array");
  if (n === 1) return transforms[0];
  const indices = new Array<number>(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  const p = interpolate(value, inputRange, indices, { easing: options?.easing, extrapolate: "clamp" });
  const seg = Math.max(0, Math.min(n - 2, Math.floor(p)));
  return transforms[seg].lerp(transforms[seg + 1], p - seg);
}

const _zeroV = new Vector3(0, 0, 0);
const _oneV = new Vector3(1, 1, 1);
const _xV = new Vector3();
const _yV = new Vector3();
const _zV = new Vector3();
const _tmpQ = new Quaternion();
const _tmpM = new Matrix4();
const _tmpDecompM = new Matrix4();
