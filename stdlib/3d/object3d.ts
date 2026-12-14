// Three.js-compatible Object3D scene graph base class and unified SpatialProps
// transform resolver shared across 2.5D and Hardware 3D nodes in "@anonmotion/three".
import {
  DEG2RAD, Euler, Matrix4, Quaternion, Transform3D, Vector3, toVec3,
  type QuatLike, type Vec3Like,
} from "./math";

export interface SpatialProps {
  // Three.js / R3F standard (rotation in radians)
  position?: Vec3Like;
  rotation?: Vec3Like;
  quaternion?: QuatLike;
  scale?: number | Vec3Like;
  lookAt?: Vec3Like;
  up?: Vec3Like;
  // Remotion Bits / CSS shorthand (rotateX/Y/Z in degrees)
  x?: number;
  y?: number;
  z?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  // Transform3D bridge
  transform?: Transform3D;
  visible?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  children?: any;
  key?: any;
}

const _axisX = new Vector3(1, 0, 0);
const _axisY = new Vector3(0, 1, 0);
const _axisZ = new Vector3(0, 0, 1);
const _tmpObjQ = new Quaternion();
const _tmpObjV = new Vector3();
const _tmpObjS = new Vector3();
const _tmpObjM = new Matrix4();

export class Object3D {
  readonly isObject3D = true;
  name = "";
  parent: Object3D | null = null;
  children: Object3D[] = [];
  position = new Vector3();
  rotation = new Euler();
  quaternion = new Quaternion();
  scale = new Vector3(1, 1, 1);
  up = new Vector3(0, 1, 0);
  matrix = new Matrix4();
  matrixWorld = new Matrix4();
  visible = true;
  castShadow = false;
  receiveShadow = false;
  renderOrder = 0;
  frustumCulled = true;
  userData: Record<string, any> = {};
  // Internal transform dirty-tracking for fast visible-only scene graph sync.
  _lx = NaN; _ly = NaN; _lz = NaN;
  _qx = NaN; _qy = NaN; _qz = NaN; _qw = NaN;
  _sx = NaN; _sy = NaN; _sz = NaN;
  _mwVer = 0;
  _lastParent: Object3D | null = null;
  _lastParentVer = -1;
  _isIdentLocal = false;
  _isIdentWorld = false;

  constructor() {
    this.rotation._onChange(() => this.quaternion.setFromEuler(this.rotation, false));
    this.quaternion._onChange(() => this.rotation.setFromQuaternion(this.quaternion, undefined, false));
  }

  add(...objs: Object3D[]): this {
    for (const o of objs) {
      if (!o || o === this) continue;
      if (o.parent) o.parent.remove(o);
      o.parent = this;
      this.children.push(o);
    }
    return this;
  }

  remove(...objs: Object3D[]): this {
    for (const o of objs) {
      const i = this.children.indexOf(o);
      if (i >= 0) {
        o.parent = null;
        this.children.splice(i, 1);
      }
    }
    return this;
  }

  clear(): this {
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].parent = null;
    }
    this.children.length = 0;
    return this;
  }

  traverse(callback: (object: Object3D) => void): void {
    callback(this);
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].traverse(callback);
    }
  }

  getObjectByName(name: string): Object3D | undefined {
    if (this.name === name) return this;
    for (let i = 0; i < this.children.length; i++) {
      const found = this.children[i].getObjectByName(name);
      if (found) return found;
    }
    return undefined;
  }

  copy(source: Object3D, recursive = true): this {
    this.name = source.name;
    this.up.copy(source.up);
    this.position.copy(source.position);
    this.rotation.order = source.rotation.order;
    this.quaternion.copy(source.quaternion);
    this.scale.copy(source.scale);
    this.matrix.copy(source.matrix);
    this.matrixWorld.copy(source.matrixWorld);
    this._lx = NaN;
    this._lastParent = null;
    this._lastParentVer = -1;
    this.visible = source.visible;
    this.castShadow = source.castShadow;
    this.receiveShadow = source.receiveShadow;
    this.renderOrder = source.renderOrder;
    this.frustumCulled = source.frustumCulled;
    this.userData = { ...source.userData };
    if (recursive) {
      for (let i = 0; i < source.children.length; i++) {
        this.add(source.children[i].clone(true));
      }
    }
    return this;
  }

  clone(recursive = true): this {
    const Ctor = this.constructor as new () => this;
    return new Ctor().copy(this, recursive);
  }

  rotateOnAxis(axis: Vector3, angle: number): this {
    _tmpObjQ.setFromAxisAngle(axis, angle);
    this.quaternion.multiply(_tmpObjQ);
    return this;
  }

  rotateX(rad: number): this { return this.rotateOnAxis(_axisX, rad); }
  rotateY(rad: number): this { return this.rotateOnAxis(_axisY, rad); }
  rotateZ(rad: number): this { return this.rotateOnAxis(_axisZ, rad); }

  translateOnAxis(axis: Vector3, distance: number): this {
    _tmpObjV.copy(axis).applyQuaternion(this.quaternion);
    this.position.addScaledVector(_tmpObjV, distance);
    return this;
  }

  translateX(distance: number): this { return this.translateOnAxis(_axisX, distance); }
  translateY(distance: number): this { return this.translateOnAxis(_axisY, distance); }
  translateZ(distance: number): this { return this.translateOnAxis(_axisZ, distance); }

  lookAt(x: number | Vec3Like, y?: number, z?: number): this {
    const target = typeof x === "number" ? new Vector3(x, y || 0, z || 0) : toVec3(x);
    this.updateWorldMatrix(true, false);
    const pos = _tmpObjV.setFromMatrixPosition(this.matrixWorld);
    _tmpObjM.lookAt(target, pos, this.up);
    this.quaternion.setFromRotationMatrix(_tmpObjM);
    return this;
  }

  getWorldPosition(target = new Vector3()): Vector3 {
    this.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(this.matrixWorld);
  }

  getWorldQuaternion(target = new Quaternion()): Quaternion {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(_tmpObjV, target, _tmpObjS);
    return target;
  }

  getWorldScale(target = new Vector3()): Vector3 {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(_tmpObjV, _tmpObjQ, target);
    return target;
  }

  getWorldDirection(target = new Vector3()): Vector3 {
    this.updateWorldMatrix(true, false);
    const e = this.matrixWorld.elements;
    return target.set(e[8], e[9], e[10]).normalize();
  }

  _updateLocalMatrix(): boolean {
    const px = this.position.x, py = this.position.y, pz = this.position.z;
    const qx = this.quaternion._x, qy = this.quaternion._y, qz = this.quaternion._z, qw = this.quaternion._w;
    const sx = this.scale.x, sy = this.scale.y, sz = this.scale.z;
    if (
      px === this._lx && py === this._ly && pz === this._lz &&
      qx === this._qx && qy === this._qy && qz === this._qz && qw === this._qw &&
      sx === this._sx && sy === this._sy && sz === this._sz
    ) {
      return false;
    }
    this._lx = px; this._ly = py; this._lz = pz;
    this._qx = qx; this._qy = qy; this._qz = qz; this._qw = qw;
    this._sx = sx; this._sy = sy; this._sz = sz;
    const isId = px === 0 && py === 0 && pz === 0 &&
      qx === 0 && qy === 0 && qz === 0 && (qw === 1 || qw === -1) &&
      sx === 1 && sy === 1 && sz === 1;
    this._isIdentLocal = isId;
    if (isId) this.matrix.identity();
    else this.matrix.compose(this.position, this.quaternion, this.scale);
    return true;
  }

  _syncMatrixWorld(parentDirty: boolean): boolean {
    const localChanged = this._updateLocalMatrix();
    const par = this.parent;
    const parVer = par ? par._mwVer : 0;
    if (!localChanged && !parentDirty && this._lastParent === par && this._lastParentVer === parVer) {
      return false;
    }
    if (!par) {
      this.matrixWorld.copy(this.matrix);
      this._isIdentWorld = this._isIdentLocal;
    } else if (par._isIdentWorld) {
      this.matrixWorld.copy(this.matrix);
      this._isIdentWorld = this._isIdentLocal;
    } else if (this._isIdentLocal) {
      this.matrixWorld.copy(par.matrixWorld);
      this._isIdentWorld = false;
    } else {
      this.matrixWorld.multiplyMatrices(par.matrixWorld, this.matrix);
      this._isIdentWorld = false;
    }
    this._lastParent = par;
    this._lastParentVer = parVer;
    this._mwVer++;
    return true;
  }

  updateMatrix(): void {
    this._updateLocalMatrix();
  }

  updateWorldMatrix(updateParents: boolean, updateChildren: boolean): void {
    if (updateParents && this.parent) {
      this.parent.updateWorldMatrix(true, false);
    }
    const changed = this._syncMatrixWorld(false);
    if (updateChildren) {
      for (let i = 0; i < this.children.length; i++) {
        this.children[i].updateWorldMatrix(false, true);
      }
    }
    void changed;
  }

  updateMatrixWorld(force = false): void {
    const dirty = this._syncMatrixWorld(force);
    const childForce = force || dirty;
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].updateMatrixWorld(childForce);
    }
  }
}

// ---------- Unified SpatialProps Resolver ----------

export const IDENT_MAT4 = new Matrix4();
const _spPos = new Vector3();
const _spQuat = new Quaternion();
const _spEuler = new Euler();
const _spScl = new Vector3();
const _spUp = new Vector3();
const _spLook = new Matrix4();
const _spTarget = new Vector3();

export interface ResolvedSpatial {
  isIdentity: boolean;
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
}

export function hasSpatialProps(p: any): boolean {
  if (!p) return false;
  return (
    p.transform !== undefined ||
    p.position !== undefined ||
    p.x !== undefined || p.y !== undefined || p.z !== undefined ||
    p.quaternion !== undefined ||
    p.rotation !== undefined ||
    p.rotateX !== undefined || p.rotateY !== undefined || p.rotateZ !== undefined ||
    p.scale !== undefined ||
    p.lookAt !== undefined
  );
}

/**
 * Resolves unified SpatialProps into position, quaternion, and scale:
 * Priority: transform -> position + x/y/z -> quaternion / rotation(rad) + rotateX/Y/Z(deg) -> scale -> lookAt.
 */
export function resolveSpatial(p: any, isCamera = false, defaultUpY = 1): ResolvedSpatial {
  if (!hasSpatialProps(p)) {
    return {
      isIdentity: true,
      position: new Vector3(0, 0, 0),
      quaternion: new Quaternion(0, 0, 0, 1),
      scale: new Vector3(1, 1, 1),
    };
  }

  const pos = new Vector3(0, 0, 0);
  const quat = new Quaternion(0, 0, 0, 1);
  const scl = new Vector3(1, 1, 1);

  if (p.transform instanceof Transform3D) {
    const xf = p.transform;
    pos.set(xf.position[0], xf.position[1], xf.position[2]);
    quat.set(xf.quaternion[0], xf.quaternion[1], xf.quaternion[2], xf.quaternion[3]);
    scl.set(xf.scaling[0], xf.scaling[1], xf.scaling[2]);
  }

  if (p.position !== undefined) {
    const pv = p.position;
    if (Array.isArray(pv)) pos.set(pv[0] ?? 0, pv[1] ?? 0, pv[2] ?? 0);
    else pos.set(pv.x ?? 0, pv.y ?? 0, pv.z ?? 0);
  }
  if (typeof p.x === "number") pos.x += p.x;
  if (typeof p.y === "number") pos.y += p.y;
  if (typeof p.z === "number") pos.z += p.z;

  if (p.quaternion !== undefined) {
    const qv = p.quaternion;
    if (Array.isArray(qv)) quat.set(qv[0] ?? 0, qv[1] ?? 0, qv[2] ?? 0, qv[3] ?? 1).normalize();
    else quat.set(qv.x ?? 0, qv.y ?? 0, qv.z ?? 0, qv.w ?? 1).normalize();
  } else if (
    p.rotation !== undefined ||
    p.rotateX !== undefined || p.rotateY !== undefined || p.rotateZ !== undefined
  ) {
    let rx = 0, ry = 0, rz = 0;
    let order: any = "XYZ";
    if (p.rotation !== undefined) {
      const rv = p.rotation;
      if (Array.isArray(rv)) {
        rx = rv[0] ?? 0; ry = rv[1] ?? 0; rz = rv[2] ?? 0;
      } else {
        rx = rv.x ?? 0; ry = rv.y ?? 0; rz = rv.z ?? 0;
        if (rv.order) order = rv.order;
      }
    }
    if (typeof p.rotateX === "number") rx += p.rotateX * DEG2RAD;
    if (typeof p.rotateY === "number") ry += p.rotateY * DEG2RAD;
    if (typeof p.rotateZ === "number") rz += p.rotateZ * DEG2RAD;
    _spEuler.set(rx, ry, rz, order);
    quat.setFromEuler(_spEuler, false);
  }

  if (typeof p.scale === "number") {
    scl.set(p.scale, p.scale, p.scale);
  } else if (p.scale !== undefined) {
    const sv = p.scale;
    if (Array.isArray(sv)) scl.set(sv[0] ?? 1, sv[1] ?? sv[0] ?? 1, sv[2] ?? sv[0] ?? 1);
    else scl.set(sv.x ?? 1, sv.y ?? 1, sv.z ?? 1);
  }

  if (p.lookAt !== undefined) {
    const lv = p.lookAt;
    if (Array.isArray(lv)) _spTarget.set(lv[0] ?? 0, lv[1] ?? 0, lv[2] ?? 0);
    else _spTarget.set(lv.x ?? 0, lv.y ?? 0, lv.z ?? 0);
    if (p.up !== undefined) {
      const uv = p.up;
      if (Array.isArray(uv)) _spUp.set(uv[0] ?? 0, uv[1] ?? defaultUpY, uv[2] ?? 0);
      else _spUp.set(uv.x ?? 0, uv.y ?? defaultUpY, uv.z ?? 0);
    } else {
      _spUp.set(0, defaultUpY, 0);
    }
    if (isCamera) _spLook.lookAt(pos, _spTarget, _spUp);
    else _spLook.lookAt(_spTarget, pos, _spUp);
    quat.setFromRotationMatrix(_spLook);
  }

  return { isIdentity: false, position: pos, quaternion: quat, scale: scl };
}

export function resolveSpatialMatrix(p: any, isCamera = false): Matrix4 {
  if (!hasSpatialProps(p)) return IDENT_MAT4;
  // Fast zero-alloc path using module scratch vectors into a single result Matrix4.
  const sp = resolveSpatial(p, isCamera, 1);
  _spPos.copy(sp.position);
  _spQuat.copy(sp.quaternion);
  _spScl.copy(sp.scale);
  return new Matrix4().compose(_spPos, _spQuat, _spScl);
}

export function resolveSpatialTransform(p: any, isCamera = false): Transform3D {
  if (!hasSpatialProps(p)) return Transform3D.identity();
  const sp = resolveSpatial(p, isCamera, 1);
  return new Transform3D(
    [sp.position.x, sp.position.y, sp.position.z],
    [sp.quaternion.x, sp.quaternion.y, sp.quaternion.z, sp.quaternion.w],
    [sp.scale.x, sp.scale.y, sp.scale.z],
  );
}
