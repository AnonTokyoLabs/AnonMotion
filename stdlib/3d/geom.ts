// Three.js-compatible BufferGeometry and 17 built-in procedural 3D geometries
// backed by compiled pure-Go builders with lazy JS TypedArray hydration.
import {
  Box3, CatmullRomCurve3, Curve3, Matrix4, Shape, Sphere, Vector3,
  type Vec2Like, type Vec3Like,
} from "./math";

declare const __am: any;

export interface GeometryData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tangents?: Float32Array;
  indices: Uint32Array;
}

export interface GeometryHandle {
  readonly __amAsset: "geometry";
  readonly id: number;
  readonly vertexCount: number;
  readonly indexCount: number;
}

export class BufferAttribute {
  array: Float32Array | Uint32Array | Uint16Array;
  itemSize: number;
  count: number;
  needsUpdate = false;
  constructor(array: Float32Array | Uint32Array | Uint16Array | number[], itemSize: number) {
    this.array = Array.isArray(array) ? new Float32Array(array) : array;
    this.itemSize = itemSize;
    this.count = Math.floor(this.array.length / itemSize);
  }
  getX(i: number): number { return this.array[i * this.itemSize]; }
  getY(i: number): number { return this.array[i * this.itemSize + 1]; }
  getZ(i: number): number { return this.array[i * this.itemSize + 2]; }
  getW(i: number): number { return this.array[i * this.itemSize + 3]; }
  setXYZ(i: number, x: number, y: number, z: number): this {
    const o = i * this.itemSize;
    this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z;
    return this;
  }
  setXYZW(i: number, x: number, y: number, z: number, w: number): this {
    const o = i * this.itemSize;
    this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z; this.array[o + 3] = w;
    return this;
  }
  clone(): BufferAttribute {
    const copy = this.array instanceof Uint32Array
      ? new Uint32Array(this.array)
      : this.array instanceof Uint16Array
        ? new Uint16Array(this.array)
        : new Float32Array(this.array);
    return new BufferAttribute(copy, this.itemSize);
  }
}

export class Float32BufferAttribute extends BufferAttribute {
  constructor(array: Float32Array | number[], itemSize: number) {
    super(array instanceof Float32Array ? array : new Float32Array(array), itemSize);
  }
}

export class Uint16BufferAttribute extends BufferAttribute {
  constructor(array: Uint16Array | number[], itemSize = 1) {
    super(array instanceof Uint16Array ? array : new Uint16Array(array), itemSize);
  }
}

export class Uint32BufferAttribute extends BufferAttribute {
  constructor(array: Uint32Array | number[], itemSize = 1) {
    super(array instanceof Uint32Array ? array : new Uint32Array(array), itemSize);
  }
}

export class InstancedBufferAttribute extends BufferAttribute {}

// Geometry kind constants matching internal/engine/three/geom.go.
const GEOM_PLANE = 0;
const GEOM_BOX = 1;
const GEOM_SPHERE = 2;
const GEOM_CYLINDER = 3;
const GEOM_TORUS = 4;
const GEOM_TORUS_KNOT = 5;
const GEOM_CIRCLE = 6;
const GEOM_RING = 7;
const GEOM_LATHE = 8;
const GEOM_CAPSULE = 9;
const GEOM_ICOSAHEDRON = 10;
const GEOM_OCTAHEDRON = 11;
const GEOM_TETRAHEDRON = 12;
const GEOM_DODECAHEDRON = 13;
const GEOM_EXTRUDE = 14;
const GEOM_TUBE = 15;

export class BufferGeometry {
  _attrs: Record<string, BufferAttribute> = {};
  _index: BufferAttribute | null = null;
  boundingBox: Box3 | null = null;
  boundingSphere: Sphere | null = null;
  _meshId = 0;
  _vertexCount = 0;
  _indexCount = 0;
  _nativePending = false;

  _initNative(kind: number, params: number[], extra?: Float32Array | null): void {
    const res = __am.buildGeometry3D(kind, new Float32Array(params), extra || null);
    this._meshId = res.id;
    this._vertexCount = res.vertexCount;
    this._indexCount = res.indexCount;
    this._nativePending = true;
  }

  _hydrate(): void {
    if (!this._nativePending || this._meshId <= 0) return;
    this._nativePending = false;
    const raw = __am.readGeometry3D(this._meshId);
    if (!raw) return;
    this._attrs.position = new Float32BufferAttribute(new Float32Array(raw.positions), 3);
    this._attrs.normal = new Float32BufferAttribute(new Float32Array(raw.normals), 3);
    this._attrs.uv = new Float32BufferAttribute(new Float32Array(raw.uvs), 2);
    this._index = new Uint32BufferAttribute(new Uint32Array(raw.indices), 1);
  }

  get attributes(): Record<string, BufferAttribute> {
    if (this._nativePending) this._hydrate();
    return this._attrs;
  }
  set attributes(v: Record<string, BufferAttribute>) {
    this._nativePending = false;
    this._attrs = v;
    this._meshId = 0;
  }

  get index(): BufferAttribute | null {
    if (this._nativePending) this._hydrate();
    return this._index;
  }
  set index(v: BufferAttribute | null) {
    if (this._nativePending) this._hydrate();
    this._index = v;
    this._meshId = 0;
  }

  setAttribute(name: string, attr: BufferAttribute): this {
    if (this._nativePending) this._hydrate();
    this._attrs[name] = attr;
    this._meshId = 0;
    return this;
  }
  getAttribute(name: string): BufferAttribute | undefined {
    if (this._nativePending) this._hydrate();
    return this._attrs[name];
  }
  deleteAttribute(name: string): this {
    if (this._nativePending) this._hydrate();
    delete this._attrs[name];
    this._meshId = 0;
    return this;
  }
  setIndex(indices: BufferAttribute | Uint32Array | number[] | null): this {
    if (this._nativePending) this._hydrate();
    if (indices === null) this._index = null;
    else if (indices instanceof BufferAttribute) this._index = indices;
    else this._index = new Uint32BufferAttribute(indices, 1);
    this._meshId = 0;
    return this;
  }
  getIndex(): BufferAttribute | null {
    if (this._nativePending) this._hydrate();
    return this._index;
  }

  applyMatrix4(m: Matrix4): this {
    if (this._nativePending) this._hydrate();
    const pos = this._attrs.position;
    if (pos) {
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
    }
    const norm = this._attrs.normal;
    if (norm) {
      const inv = m.clone().invert();
      const e = inv.elements;
      const v = new Vector3();
      for (let i = 0; i < norm.count; i++) {
        const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
        v.set(e[0] * nx + e[1] * ny + e[2] * nz, e[4] * nx + e[5] * ny + e[6] * nz, e[8] * nx + e[9] * ny + e[10] * nz).normalize();
        norm.setXYZ(i, v.x, v.y, v.z);
      }
    }
    this._meshId = 0;
    this.boundingBox = null;
    return this;
  }

  translate(x: number, y: number, z: number): this { return this.applyMatrix4(new Matrix4().makeTranslation(x, y, z)); }
  rotateX(rad: number): this { return this.applyMatrix4(new Matrix4().makeRotationX(rad)); }
  rotateY(rad: number): this { return this.applyMatrix4(new Matrix4().makeRotationY(rad)); }
  rotateZ(rad: number): this { return this.applyMatrix4(new Matrix4().makeRotationZ(rad)); }
  scale(x: number, y: number, z: number): this { return this.applyMatrix4(new Matrix4().makeScale(x, y, z)); }

  center(): this {
    const box = this.computeBoundingBox();
    const c = box.getCenter(new Vector3());
    return this.translate(-c.x, -c.y, -c.z);
  }

  dispose(): void {}

  computeBoundingBox(): Box3 {
    if (this._nativePending) this._hydrate();
    const box = new Box3();
    const pos = this._attrs.position;
    if (pos) {
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        box.expandByPoint(v.set(pos.getX(i), pos.getY(i), pos.getZ(i)));
      }
    }
    this.boundingBox = box;
    return box;
  }

  computeBoundingSphere(): Sphere {
    const box = this.boundingBox || this.computeBoundingBox();
    const center = box.getCenter(new Vector3());
    let maxR2 = 0;
    const pos = this._attrs.position;
    if (pos) {
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        const d2 = center.distanceToSquared(v);
        if (d2 > maxR2) maxR2 = d2;
      }
    }
    this.boundingSphere = new Sphere(center, Math.sqrt(maxR2));
    return this.boundingSphere;
  }

  center(): this {
    const box = this.computeBoundingBox();
    const c = box.getCenter(new Vector3());
    return this.translate(-c.x, -c.y, -c.z);
  }

  computeVertexNormals(): this {
    if (this._nativePending) this._hydrate();
    const pos = this._attrs.position;
    if (!pos) return this;
    const posArr = pos.array instanceof Float32Array ? pos.array : new Float32Array(pos.array);
    const idxArr = this._index ? (this._index.array instanceof Uint32Array ? this._index.array : new Uint32Array(this._index.array)) : null;
    if (typeof __am !== "undefined" && typeof __am.computeNormals3D === "function") {
      const ab = __am.computeNormals3D(posArr, idxArr);
      this.setAttribute("normal", new Float32BufferAttribute(new Float32Array(ab), 3));
      return this;
    }
    const norms = new Float32Array(pos.count * 3);
    const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = idxArr ? idxArr[t * 3] : t * 3;
      const i1 = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
      const i2 = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
      const ax = posArr[i0 * 3], ay = posArr[i0 * 3 + 1], az = posArr[i0 * 3 + 2];
      const bx = posArr[i1 * 3], by = posArr[i1 * 3 + 1], bz = posArr[i1 * 3 + 2];
      const cx = posArr[i2 * 3], cy = posArr[i2 * 3 + 1], cz = posArr[i2 * 3 + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      norms[i0 * 3] += nx; norms[i0 * 3 + 1] += ny; norms[i0 * 3 + 2] += nz;
      norms[i1 * 3] += nx; norms[i1 * 3 + 1] += ny; norms[i1 * 3 + 2] += nz;
      norms[i2 * 3] += nx; norms[i2 * 3 + 1] += ny; norms[i2 * 3 + 2] += nz;
    }
    for (let i = 0; i < pos.count; i++) {
      const o = i * 3;
      const l = Math.hypot(norms[o], norms[o + 1], norms[o + 2]);
      if (l > 1e-8) { norms[o] /= l; norms[o + 1] /= l; norms[o + 2] /= l; }
      else { norms[o + 1] = 1; }
    }
    this.setAttribute("normal", new Float32BufferAttribute(norms, 3));
    return this;
  }

  clone(): BufferGeometry {
    if (this._nativePending && this._meshId > 0) {
      const g = new BufferGeometry();
      g._meshId = this._meshId;
      g._vertexCount = this._vertexCount;
      g._indexCount = this._indexCount;
      g._nativePending = true;
      return g;
    }
    const g = new BufferGeometry();
    for (const k of Object.keys(this._attrs)) g._attrs[k] = this._attrs[k].clone();
    if (this._index) g._index = this._index.clone();
    return g;
  }

  dispose(): void { this._meshId = 0; this._nativePending = false; }

  toGeometryData(): GeometryData {
    if (this._nativePending) this._hydrate();
    const posAttr = this._attrs.position;
    if (!posAttr) throw new Error("BufferGeometry missing position attribute");
    const count = posAttr.count;
    const positions = posAttr.array instanceof Float32Array ? posAttr.array : new Float32Array(posAttr.array);
    if (!this._attrs.normal) this.computeVertexNormals();
    const normAttr = this._attrs.normal;
    const normals = normAttr.array instanceof Float32Array ? normAttr.array : new Float32Array(normAttr.array);
    const uvAttr = this._attrs.uv;
    const uvs = uvAttr
      ? (uvAttr.array instanceof Float32Array ? uvAttr.array : new Float32Array(uvAttr.array))
      : new Float32Array(count * 2);
    const tanAttr = this._attrs.tangent;
    const tangents = tanAttr
      ? (tanAttr.array instanceof Float32Array ? tanAttr.array : new Float32Array(tanAttr.array))
      : undefined;
    let indices: Uint32Array;
    if (this._index) {
      indices = this._index.array instanceof Uint32Array ? this._index.array : new Uint32Array(this._index.array);
    } else {
      indices = new Uint32Array(count);
      for (let i = 0; i < count; i++) indices[i] = i;
    }
    return { positions, normals, uvs, tangents, indices };
  }

  _ensureMeshId(): number {
    if (this._meshId > 0) return this._meshId;
    if (typeof __am !== "undefined" && typeof __am.registerGeometry3D === "function") {
      const d = this.toGeometryData();
      this._meshId = __am.registerGeometry3D(d.positions, d.normals, d.uvs, d.tangents || null, d.indices);
      this._vertexCount = d.positions.length / 3;
      this._indexCount = d.indices.length;
    }
    return this._meshId;
  }
}

export function resolveGeometryId(geo: GeometryHandle | BufferGeometry | GeometryData | null | undefined): number {
  if (!geo) return 0;
  if ((geo as GeometryHandle).__amAsset === "geometry") return (geo as GeometryHandle).id;
  if (geo instanceof BufferGeometry) return geo._ensureMeshId();
  if ((geo as GeometryData).positions && (geo as GeometryData).indices) {
    const d = geo as GeometryData;
    if (typeof __am !== "undefined" && typeof __am.registerGeometry3D === "function") {
      return __am.registerGeometry3D(d.positions, d.normals, d.uvs, d.tangents || null, d.indices);
    }
  }
  return 0;
}

export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super();
    this._initNative(GEOM_PLANE, [width, height, widthSegments, heightSegments]);
  }
}

export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1, ws = 1, hs = 1, ds = 1) {
    super();
    this._initNative(GEOM_BOX, [width, height, depth, ws, hs, ds]);
  }
}

export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, ws = 32, hs = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
    super();
    this._initNative(GEOM_SPHERE, [radius, ws, hs, phiStart, phiLength, thetaStart, thetaLength]);
  }
}

export class CylinderGeometry extends BufferGeometry {
  constructor(rt = 1, rb = 1, height = 1, radSeg = 32, hSeg = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this._initNative(GEOM_CYLINDER, [rt, rb, height, radSeg, hSeg, openEnded ? 1 : 0, thetaStart, thetaLength]);
  }
}

export class ConeGeometry extends CylinderGeometry {
  constructor(radius = 1, height = 1, radSeg = 32, hSeg = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2) {
    super(0, radius, height, radSeg, hSeg, openEnded, thetaStart, thetaLength);
  }
}

export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, radSeg = 16, tubSeg = 48, arc = Math.PI * 2) {
    super();
    this._initNative(GEOM_TORUS, [radius, tube, radSeg, tubSeg, arc]);
  }
}

export class TorusKnotGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, tubSeg = 64, radSeg = 8, p = 2, q = 3) {
    super();
    this._initNative(GEOM_TORUS_KNOT, [radius, tube, tubSeg, radSeg, p, q]);
  }
}

export class CircleGeometry extends BufferGeometry {
  constructor(radius = 1, segments = 32, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this._initNative(GEOM_CIRCLE, [radius, segments, thetaStart, thetaLength]);
  }
}

export class RingGeometry extends BufferGeometry {
  constructor(innerRadius = 0.5, outerRadius = 1, thetaSeg = 32, phiSeg = 1, thetaStart = 0, thetaLength = Math.PI * 2) {
    super();
    this._initNative(GEOM_RING, [innerRadius, outerRadius, thetaSeg, phiSeg, thetaStart, thetaLength]);
  }
}

export class LatheGeometry extends BufferGeometry {
  constructor(points: Vec2Like[], segments = 16, phiStart = 0, phiLength = Math.PI * 2) {
    super();
    const flat = new Float32Array(points.length * 2);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (Array.isArray(p)) { flat[i * 2] = p[0]; flat[i * 2 + 1] = p[1]; }
      else { flat[i * 2] = p.x; flat[i * 2 + 1] = p.y; }
    }
    this._initNative(GEOM_LATHE, [segments, phiStart, phiLength], flat);
  }
}

export class CapsuleGeometry extends BufferGeometry {
  constructor(radius = 1, length = 1, capSegments = 8, radialSegments = 16) {
    super();
    this._initNative(GEOM_CAPSULE, [radius, length, capSegments, radialSegments]);
  }
}

export class TubeGeometry extends BufferGeometry {
  constructor(curveOrPoints: Curve3 | Vec3Like[], tubularSegments = 64, radius = 1, radialSegments = 8, closed = false) {
    super();
    let flat: Float32Array;
    let isCatmull = 0;
    let tension = 0.5;
    if (curveOrPoints instanceof CatmullRomCurve3) {
      isCatmull = 1;
      tension = curveOrPoints.tension;
      const pts = curveOrPoints.points;
      flat = new Float32Array(pts.length * 3);
      for (let i = 0; i < pts.length; i++) {
        flat[i * 3] = pts[i].x; flat[i * 3 + 1] = pts[i].y; flat[i * 3 + 2] = pts[i].z;
      }
      closed = closed || curveOrPoints.closed;
    } else if (curveOrPoints instanceof Curve3) {
      const n = Math.max(4, Math.floor(tubularSegments));
      flat = new Float32Array((n + 1) * 3);
      const tmp = new Vector3();
      for (let i = 0; i <= n; i++) {
        curveOrPoints.getPointAt(i / n, tmp);
        flat[i * 3] = tmp.x; flat[i * 3 + 1] = tmp.y; flat[i * 3 + 2] = tmp.z;
      }
    } else {
      flat = new Float32Array(curveOrPoints.length * 3);
      for (let i = 0; i < curveOrPoints.length; i++) {
        const p = curveOrPoints[i];
        if (Array.isArray(p)) { flat[i * 3] = p[0]; flat[i * 3 + 1] = p[1]; flat[i * 3 + 2] = p[2]; }
        else { flat[i * 3] = p.x; flat[i * 3 + 1] = p.y; flat[i * 3 + 2] = p.z; }
      }
    }
    this._initNative(GEOM_TUBE, [tubularSegments, radius, radialSegments, closed ? 1 : 0, isCatmull, tension], flat);
  }
}

export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) { super(); this._initNative(GEOM_ICOSAHEDRON, [radius, detail]); }
}
export class OctahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) { super(); this._initNative(GEOM_OCTAHEDRON, [radius, detail]); }
}
export class TetrahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) { super(); this._initNative(GEOM_TETRAHEDRON, [radius, detail]); }
}
export class DodecahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) { super(); this._initNative(GEOM_DODECAHEDRON, [radius, detail]); }
}

export interface ExtrudeGeometryOptions {
  depth?: number;
  steps?: number;
  curveSegments?: number;
  bevelEnabled?: boolean;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
  extrudePath?: Curve3;
}

export class ExtrudeGeometry extends BufferGeometry {
  constructor(shapeOrPoints: Shape | Vec2Like[], opts: ExtrudeGeometryOptions = {}) {
    super();
    const rawPts: [number, number][] = shapeOrPoints instanceof Shape
      ? shapeOrPoints.getPoints(opts.curveSegments).map((v) => [v.x, v.y] as [number, number])
      : shapeOrPoints.map((p) => Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]);

    if (opts.extrudePath instanceof Curve3 && rawPts.length >= 2) {
      const steps = Math.max(2, Math.floor(opts.steps ?? 16));
      const frames = opts.extrudePath.computeFrenetFrames(steps, false);
      const ringN = rawPts.length;
      const pos: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      const p = new Vector3();
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        opts.extrudePath.getPointAt(u, p);
        const N = frames.normals[s], B = frames.binormals[s];
        for (let i = 0; i < ringN; i++) {
          const sx = rawPts[i][0], sy = rawPts[i][1];
          pos.push(p.x + N.x * sx + B.x * sy, p.y + N.y * sx + B.y * sy, p.z + N.z * sx + B.z * sy);
          uvs.push(i / ringN, u);
        }
      }
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i < ringN; i++) {
          const iNext = (i + 1) % ringN;
          const a = s * ringN + i, b = s * ringN + iNext;
          const c = (s + 1) * ringN + iNext, d = (s + 1) * ringN + i;
          idx.push(a, b, c, a, c, d);
        }
      }
      this.setAttribute("position", new Float32BufferAttribute(new Float32Array(pos), 3));
      this.setAttribute("uv", new Float32BufferAttribute(new Float32Array(uvs), 2));
      this.setIndex(new Uint32BufferAttribute(new Uint32Array(idx), 1));
      this.computeVertexNormals();
      return;
    }

    const flat = new Float32Array(rawPts.length * 2);
    for (let i = 0; i < rawPts.length; i++) {
      flat[i * 2] = rawPts[i][0];
      flat[i * 2 + 1] = rawPts[i][1];
    }
    const depth = opts.depth ?? 1;
    const bevelOn = opts.bevelEnabled ?? false;
    const bThick = opts.bevelThickness !== undefined ? opts.bevelThickness : -1;
    const bSize = opts.bevelSize !== undefined ? opts.bevelSize : -1;
    this._initNative(GEOM_EXTRUDE, [depth, bevelOn ? 1 : 0, bThick, bSize], flat);
  }
}

export function mergeGeometries(geometries: BufferGeometry[]): BufferGeometry {
  if (typeof __am !== "undefined" && typeof __am.mergeGeometries3D === "function") {
    const ids = geometries.map((g) => g._ensureMeshId()).filter((id) => id > 0);
    const res = __am.mergeGeometries3D(ids);
    const out = new BufferGeometry();
    out._meshId = res.id;
    out._vertexCount = res.vertexCount;
    out._indexCount = res.indexCount;
    out._nativePending = true;
    return out;
  }
  const out = new BufferGeometry();
  return out;
}
