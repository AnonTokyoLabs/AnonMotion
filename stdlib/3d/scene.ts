// Unified 2.5D + Hardware GPU 3D Scene Graph (Group, Scene, Mesh, InstancedMesh,
// Materials, Textures, Lights, Fog), R3F-style Declarative JSX, Step Camera
// Choreography, Element3D (zero-overhead 2.5D & Z-buffered 3D), and Zero-Copy
// Flat Go Encoder for "@anonmotion/three".
import { Box, createContext, useContext, useFrame, useVideoConfig } from "../core";
import { Easing, resolveEasing } from "../easing";
import { jsx } from "../jsx-runtime";
import {
  ACESFilmicToneMapping, AdditiveBlending, AgXToneMapping, BackSide, ClampToEdgeWrapping, Color,
  DEG2RAD, DoubleSide, Euler, FrontSide, LinearFilter, LinearSRGBColorSpace,
  Matrix4, MathUtils, MirroredRepeatWrapping, MultiplyBlending, NearestFilter, NeutralToneMapping,
  NoToneMapping, NormalBlending, PCFSoftShadowMap, Quaternion, RAD2DEG,
  RepeatWrapping, SRGBColorSpace, Transform3D, VSMShadowMap, Vector2, Vector3,
  parseColorLinear, parseColorSRGB4, toVec3,
  type ColorRepresentation, type Vec3, type Vec3Like,
} from "./math";
import {
  IDENT_MAT4, Object3D, resolveSpatial, resolveSpatialMatrix, resolveSpatialTransform,
  type SpatialProps,
} from "./object3d";
import {
  BufferGeometry, InstancedBufferAttribute, PlaneGeometry, resolveGeometryId,
  type GeometryData, type GeometryHandle,
} from "./geom";
import {
  Camera3DBase, OrthographicCamera, PerspectiveCamera, applyShakeToCamera,
  focalLengthToFov, projectToScreen, stepCameraPose,
  type CameraShakeOffset, type ProjectedPoint2D, type StepProps,
} from "./camera";
import { AttachedBindMode, Bone, Skeleton } from "./skinning";

declare const __am: any;

// Native Go batch TRS -> column-major 4x4 matrix composer for high-count InstancedMesh.
export function composeInstanceMatrices(
  positions: Float32Array,
  rotations?: Float32Array | null,
  scales?: Float32Array | null,
  out?: Float32Array,
): Float32Array {
  const count = Math.floor(positions.length / 3);
  const dst = out && out.length >= count * 16 ? out : new Float32Array(count * 16);
  if (count <= 0) return dst;
  if (typeof __am !== "undefined" && typeof __am.composeMatrices3D === "function") {
    __am.composeMatrices3D(positions, rotations || null, scales || null, count, dst);
    return dst;
  }
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3(1, 1, 1);
  const hasRot = !!rotations && rotations.length >= count * 3;
  const scaleStride = scales ? (scales.length >= count * 3 ? 3 : (scales.length >= count ? 1 : 0)) : 0;
  for (let i = 0; i < count; i++) {
    p.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    if (hasRot) q.setFromEuler(e.set(rotations![i * 3], rotations![i * 3 + 1], rotations![i * 3 + 2], "XYZ"), false);
    else q.identity();
    if (scaleStride === 3) s.set(scales![i * 3], scales![i * 3 + 1], scales![i * 3 + 2]);
    else if (scaleStride === 1) s.setScalar(scales![i]);
    else s.set(1, 1, 1);
    m.compose(p, q, s);
    dst.set(m.elements, i * 16);
  }
  return dst;
}

// ---------- Textures ----------

export class Texture {
  readonly isTexture = true;
  image: any;
  wrapS: number = ClampToEdgeWrapping;
  wrapT: number = ClampToEdgeWrapping;
  repeat = new Vector2(1, 1);
  offset = new Vector2(0, 0);
  center = new Vector2(0, 0);
  rotation = 0;
  flipY = true;
  colorSpace: string = SRGBColorSpace;
  magFilter: number = LinearFilter;
  minFilter: number = LinearFilter;
  anisotropy = 8;
  needsUpdate = true;
  _slot: any = null;

  constructor(image: any = null) {
    this.image = image;
  }

  dispose(): void {}
}

export class CanvasTexture extends Texture {
  constructor(canvas: any) { super(canvas); }
}

export class ImageTexture extends Texture {
  constructor(imageHandle: any) { super(imageHandle); }
}

// ---------- Materials ----------

export interface Material3D {
  type?: "basic" | "standard" | "physical" | "toon";
  color?: ColorRepresentation;
  emissive?: ColorRepresentation;
  emissiveIntensity?: number;
  specular?: ColorRepresentation;
  shininess?: number;
  gradientMap?: any;
  toonMap?: any;
  sphereMap?: any;
  matcap?: any;
  sphereMode?: "none" | "multiply" | "add" | number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  attenuationColor?: ColorRepresentation;
  attenuationDistance?: number;
  envMapIntensity?: number;
  normalScale?: number | [number, number];
  aoMapIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  alphaTest?: number;
  side?: number;
  blending?: number;
  vertexColors?: boolean;
  wireframe?: boolean;
  depthWrite?: boolean;
  depthTest?: boolean;
  flatShading?: boolean;
  toneMapped?: boolean;
  fog?: boolean;
  wrapS?: number;
  wrapT?: number;
  flipY?: boolean;
  map?: any;
  normalMap?: any;
  roughnessMap?: any;
  metalnessMap?: any;
  emissiveMap?: any;
  aoMap?: any;
  alphaMap?: any;
}

export class Material {
  readonly isMaterial = true;
  type: "basic" | "standard" | "physical" | "toon" = "standard";
  color = new Color(0xffffff);
  emissive = new Color(0x000000);
  emissiveIntensity = 1;
  specular = new Color(0x333333);
  shininess = 16;
  gradientMap: any = null;
  sphereMap: any = null;
  sphereMode: number = 0;
  roughness = 0.5;
  metalness = 0.0;
  clearcoat = 0.0;
  clearcoatRoughness = 0.1;
  transmission = 0.0;
  ior = 1.5;
  thickness = 0.0;
  attenuationColor = new Color(0xffffff);
  attenuationDistance = Infinity;
  envMapIntensity = 1.0;
  normalScale = new Vector2(1, 1);
  aoMapIntensity = 1.0;
  opacity = 1.0;
  transparent = false;
  alphaTest = 0;
  side: number = FrontSide;
  blending: number = NormalBlending;
  vertexColors = false;
  wireframe = false;
  depthWrite: boolean | undefined = undefined;
  depthTest = true;
  flatShading = false;
  toneMapped = true;
  fog = true;
  needsUpdate = true;
  wrapS?: number;
  wrapT?: number;
  flipY?: boolean;
  map: any = null;
  normalMap: any = null;
  roughnessMap: any = null;
  metalnessMap: any = null;
  emissiveMap: any = null;
  aoMap: any = null;
  alphaMap: any = null;
  _packBuf: Float32Array | null = null;
  _texList: any[] | null = null;

  constructor(params?: Material3D) {
    if (params) this.setValues(params);
  }

  setValues(p: Material3D): this {
    if (p.type !== undefined) this.type = p.type;
    if (p.color !== undefined) this.color.set(p.color);
    if (p.emissive !== undefined) this.emissive.set(p.emissive);
    if (p.emissiveIntensity !== undefined) this.emissiveIntensity = p.emissiveIntensity;
    if (p.specular !== undefined) this.specular.set(p.specular);
    if (p.shininess !== undefined) this.shininess = p.shininess;
    if (p.gradientMap !== undefined) this.gradientMap = p.gradientMap;
    if (p.toonMap !== undefined) this.gradientMap = p.toonMap;
    if (p.sphereMap !== undefined) this.sphereMap = p.sphereMap;
    if (p.matcap !== undefined) {
      this.sphereMap = p.matcap;
      if (this.sphereMode === 0) this.sphereMode = 1;
    }
    if (p.sphereMode !== undefined) {
      this.sphereMode = p.sphereMode === "multiply" ? 1 : (p.sphereMode === "add" ? 2 : Number(p.sphereMode) || 0);
    }
    if (p.roughness !== undefined) this.roughness = p.roughness;
    if (p.metalness !== undefined) this.metalness = p.metalness;
    if (p.clearcoat !== undefined) this.clearcoat = p.clearcoat;
    if (p.clearcoatRoughness !== undefined) this.clearcoatRoughness = p.clearcoatRoughness;
    if (p.transmission !== undefined) this.transmission = p.transmission;
    if (p.ior !== undefined) this.ior = p.ior;
    if (p.thickness !== undefined) this.thickness = p.thickness;
    if (p.attenuationColor !== undefined) this.attenuationColor.set(p.attenuationColor);
    if (p.attenuationDistance !== undefined) this.attenuationDistance = p.attenuationDistance;
    if (p.envMapIntensity !== undefined) this.envMapIntensity = p.envMapIntensity;
    if (p.normalScale !== undefined) {
      if (typeof p.normalScale === "number") this.normalScale.set(p.normalScale, p.normalScale);
      else this.normalScale.set(p.normalScale[0], p.normalScale[1]);
    }
    if (p.aoMapIntensity !== undefined) this.aoMapIntensity = p.aoMapIntensity;
    if (p.opacity !== undefined) this.opacity = p.opacity;
    if (p.transparent !== undefined) this.transparent = p.transparent;
    if (p.alphaTest !== undefined) this.alphaTest = p.alphaTest;
    if (p.side !== undefined) this.side = Number(p.side);
    if (p.blending !== undefined) this.blending = Number(p.blending);
    if (p.vertexColors !== undefined) this.vertexColors = p.vertexColors;
    if (p.wireframe !== undefined) this.wireframe = p.wireframe;
    if (p.depthWrite !== undefined) this.depthWrite = p.depthWrite;
    if (p.depthTest !== undefined) this.depthTest = p.depthTest;
    if (p.flatShading !== undefined) this.flatShading = p.flatShading;
    if (p.toneMapped !== undefined) this.toneMapped = p.toneMapped;
    if (p.fog !== undefined) this.fog = p.fog;
    if (p.wrapS !== undefined) this.wrapS = p.wrapS;
    if (p.wrapT !== undefined) this.wrapT = p.wrapT;
    if (p.flipY !== undefined) this.flipY = p.flipY;
    if (p.map !== undefined) this.map = p.map;
    if (p.normalMap !== undefined) this.normalMap = p.normalMap;
    if (p.roughnessMap !== undefined) this.roughnessMap = p.roughnessMap;
    if (p.metalnessMap !== undefined) this.metalnessMap = p.metalnessMap;
    if (p.emissiveMap !== undefined) this.emissiveMap = p.emissiveMap;
    if (p.aoMap !== undefined) this.aoMap = p.aoMap;
    if (p.alphaMap !== undefined) this.alphaMap = p.alphaMap;
    return this;
  }

  clone(): this {
    const Ctor = this.constructor as new () => this;
    const copy = new Ctor();
    copy.type = this.type;
    copy.color.copy(this.color);
    copy.emissive.copy(this.emissive);
    copy.emissiveIntensity = this.emissiveIntensity;
    copy.specular.copy(this.specular);
    copy.shininess = this.shininess;
    copy.gradientMap = this.gradientMap;
    copy.sphereMap = this.sphereMap;
    copy.sphereMode = this.sphereMode;
    copy.roughness = this.roughness;
    copy.metalness = this.metalness;
    copy.clearcoat = this.clearcoat;
    copy.clearcoatRoughness = this.clearcoatRoughness;
    copy.transmission = this.transmission;
    copy.ior = this.ior;
    copy.thickness = this.thickness;
    copy.attenuationColor.copy(this.attenuationColor);
    copy.attenuationDistance = this.attenuationDistance;
    copy.envMapIntensity = this.envMapIntensity;
    copy.normalScale.copy(this.normalScale);
    copy.aoMapIntensity = this.aoMapIntensity;
    copy.opacity = this.opacity;
    copy.transparent = this.transparent;
    copy.alphaTest = this.alphaTest;
    copy.side = this.side;
    copy.blending = this.blending;
    copy.vertexColors = this.vertexColors;
    copy.wireframe = this.wireframe;
    copy.depthWrite = this.depthWrite;
    copy.depthTest = this.depthTest;
    copy.flatShading = this.flatShading;
    copy.toneMapped = this.toneMapped;
    copy.fog = this.fog;
    copy.wrapS = this.wrapS;
    copy.wrapT = this.wrapT;
    copy.flipY = this.flipY;
    copy.map = this.map;
    copy.normalMap = this.normalMap;
    copy.roughnessMap = this.roughnessMap;
    copy.metalnessMap = this.metalnessMap;
    copy.emissiveMap = this.emissiveMap;
    copy.aoMap = this.aoMap;
    copy.alphaMap = this.alphaMap;
    return copy;
  }

  dispose(): void {}
}

export class MeshBasicMaterialClass extends Material {
  constructor(p?: Material3D) { super(p); this.type = "basic"; }
}
export class MeshStandardMaterialClass extends Material {
  constructor(p?: Material3D) { super({ roughness: 1.0, metalness: 0.0, ...p }); this.type = "standard"; }
}
export class MeshPhysicalMaterialClass extends Material {
  constructor(p?: Material3D) { super({ roughness: 1.0, metalness: 0.0, clearcoat: 0, clearcoatRoughness: 0.1, ...p }); this.type = "physical"; }
}
export class MeshToonMaterialClass extends Material {
  readonly isMeshToonMaterial = true;
  constructor(p?: Material3D) { super(p); this.type = "toon"; }
}
export class ShaderMaterialClass extends Material {
  displace?: any;
  surface?: any;
  __amShaderMat?: any;
  constructor(p?: Material3D & { displace?: any; surface?: any }) {
    super(p);
    this.type = "standard";
    if (p && (p.displace || p.surface)) {
      this.displace = p.displace;
      this.surface = p.surface;
      if (typeof __am !== "undefined" && typeof __am.buildMaterial3D === "function") {
        this.__amShaderMat = __am.buildMaterial3D(p);
      }
    }
  }
}

// ---------- Scene Graph Nodes ----------

export class GroupClass extends Object3D {
  readonly isGroup = true;
}

export class FogClass {
  readonly isFog = true;
  color: Color;
  near: number;
  far: number;
  constructor(color: ColorRepresentation = 0x000000, near = 1, far = 1000) {
    this.color = new Color(color);
    this.near = near;
    this.far = far;
  }
}

export class FogExp2Class {
  readonly isFogExp2 = true;
  color: Color;
  density: number;
  constructor(color: ColorRepresentation = 0x000000, density = 0.00025) {
    this.color = new Color(color);
    this.density = density;
  }
}

export class Scene extends Object3D {
  readonly isScene = true;
  background: ColorRepresentation | null = null;
  fog: FogClass | FogExp2Class | null = null;
  environment: any = null;
  environmentIntensity = 1;
  environmentRotation = 0;
  backgroundBlurriness = 0;
}

export class MeshClass extends Object3D {
  readonly isMesh = true;
  geometry: BufferGeometry | GeometryHandle | GeometryData | null;
  material: Material | Material3D;
  morphTargetInfluences: number[] = [];

  constructor(
    geometry: BufferGeometry | GeometryHandle | GeometryData | null = null,
    material: Material | Material3D = new MeshStandardMaterialClass(),
  ) {
    super();
    this.geometry = geometry;
    this.material = material;
  }
}

let _nextSkinCacheKey = 1;
const _skinTmpV = new Vector3();
const _skinTmpB = new Vector3();
const _skinTmpM = new Matrix4();

export class SkinnedMeshClass extends MeshClass {
  readonly isSkinnedMesh = true;
  bindMode: string = AttachedBindMode;
  bindMatrix = new Matrix4();
  bindMatrixInverse = new Matrix4();
  skeleton: Skeleton | null = null;
  _cacheKey: number;

  constructor(
    geometry: BufferGeometry | GeometryHandle | GeometryData | null = null,
    material: Material | Material3D = new MeshStandardMaterialClass(),
  ) {
    super(geometry, material);
    this._cacheKey = _nextSkinCacheKey++;
  }

  bind(skeleton: Skeleton, bindMatrix?: Matrix4): void {
    this.skeleton = skeleton;
    if (bindMatrix === undefined) {
      this.updateMatrixWorld(true);
      this.skeleton.calculateInverses();
      bindMatrix = this.matrixWorld;
    }
    this.bindMatrix.copy(bindMatrix);
    this.bindMatrixInverse.copy(bindMatrix).invert();
  }

  pose(): void {
    if (this.skeleton) this.skeleton.pose();
  }

  normalizeSkinWeights(): void {
    const geo = this.geometry;
    if (!(geo instanceof BufferGeometry)) return;
    const sw = geo.getAttribute("skinWeight");
    if (!sw) return;
    for (let i = 0; i < sw.count; i++) {
      const x = Math.abs(sw.getX(i));
      const y = Math.abs(sw.getY(i));
      const z = Math.abs(sw.getZ(i));
      const w = Math.abs(sw.getW(i));
      const sum = x + y + z + w;
      if (sum > 1e-6) {
        const inv = 1 / sum;
        sw.setXYZW(i, x * inv, y * inv, z * inv, w * inv);
      } else {
        sw.setXYZW(i, 1, 0, 0, 0);
      }
    }
    sw.needsUpdate = true;
  }

  applyBoneTransform(index: number, vector: Vector3): Vector3 {
    const geo = this.geometry;
    const sk = this.skeleton;
    if (!(geo instanceof BufferGeometry) || !sk) return vector;
    const si = geo.getAttribute("skinIndex");
    const sw = geo.getAttribute("skinWeight");
    if (!si || !sw) return vector;
    _skinTmpV.copy(vector).applyMatrix4(this.bindMatrix);
    vector.set(0, 0, 0);
    const idxs = [si.getX(index), si.getY(index), si.getZ(index), si.getW(index)];
    const wts = [sw.getX(index), sw.getY(index), sw.getZ(index), sw.getW(index)];
    for (let k = 0; k < 4; k++) {
      const w = wts[k];
      if (w === 0) continue;
      const bi = idxs[k];
      const bone = sk.bones[bi];
      if (!bone) continue;
      _skinTmpM.multiplyMatrices(bone.matrixWorld, sk.boneInverses[bi]);
      _skinTmpB.copy(_skinTmpV).applyMatrix4(_skinTmpM).multiplyScalar(w);
      vector.add(_skinTmpB);
    }
    return vector.applyMatrix4(this.bindMatrixInverse);
  }
}

export class InstancedMeshClass extends MeshClass {
  readonly isInstancedMesh = true;
  count: number;
  instanceMatrix: InstancedBufferAttribute;
  instanceColor: InstancedBufferAttribute | null = null;
  instanceEmissive: InstancedBufferAttribute | null = null;

  constructor(geometry: BufferGeometry | GeometryHandle | GeometryData, material: Material | Material3D, count: number) {
    super(geometry, material);
    this.count = Math.max(0, Math.floor(count));
    const arr = new Float32Array(this.count * 16);
    for (let i = 0; i < this.count; i++) {
      arr[i * 16] = 1; arr[i * 16 + 5] = 1; arr[i * 16 + 10] = 1; arr[i * 16 + 15] = 1;
    }
    this.instanceMatrix = new InstancedBufferAttribute(arr, 16);
  }

  setMatrixAt(index: number, matrix: Matrix4): void {
    (this.instanceMatrix.array as Float32Array).set(matrix.elements, index * 16);
    this.instanceMatrix.needsUpdate = true;
  }

  getMatrixAt(index: number, matrix: Matrix4): void {
    const src = this.instanceMatrix.array as Float32Array;
    const o = index * 16;
    const dst = matrix.elements;
    for (let i = 0; i < 16; i++) dst[i] = src[o + i];
  }

  setColorAt(index: number, color: ColorRepresentation): void {
    if (!this.instanceColor) {
      const arr = new Float32Array(this.count * 4);
      arr.fill(1);
      this.instanceColor = new InstancedBufferAttribute(arr, 4);
    }
    const [r, g, b] = parseColorLinear(color);
    const dst = this.instanceColor.array as Float32Array;
    const o = index * 4;
    dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = 1;
    this.instanceColor.needsUpdate = true;
  }

  getColorAt(index: number, color: Color): void {
    if (!this.instanceColor) {
      color.setRGB(1, 1, 1);
      return;
    }
    const src = this.instanceColor.array as Float32Array;
    const o = index * 4;
    color.setRGB(src[o], src[o + 1], src[o + 2]);
  }
}

// ---------- Lights ----------

export interface LightShadow {
  camera: OrthographicCamera;
  bias: number;
  normalBias: number;
  radius: number;
  mapSize: Vector2;
}

export class Light extends Object3D {
  readonly isLight = true;
  color: Color;
  intensity: number;
  constructor(color: ColorRepresentation = 0xffffff, intensity = 1) {
    super();
    this.color = new Color(color);
    this.intensity = intensity;
  }
}

export class AmbientLightClass extends Light {
  readonly isAmbientLight = true;
}

export class HemisphereLightClass extends Light {
  readonly isHemisphereLight = true;
  groundColor: Color;
  constructor(color: ColorRepresentation = 0xffffff, groundColor: ColorRepresentation = 0x444444, intensity = 1) {
    super(color, intensity);
    this.groundColor = new Color(groundColor);
    this.position.set(0, 1, 0);
  }
}

export class DirectionalLightClass extends Light {
  readonly isDirectionalLight = true;
  target = new Object3D();
  shadow: LightShadow = {
    mapSize: new Vector2(1024, 1024),
    radius: 2.5,
    bias: 0.001,
    normalBias: 0.02,
    camera: new OrthographicCamera(-10, 10, 10, -10, 0.5, 50),
  };
  constructor(color: ColorRepresentation = 0xffffff, intensity = 1) {
    super(color, intensity);
    this.position.set(0, 1, 0);
  }
}

export class PointLightClass extends Light {
  readonly isPointLight = true;
  distance: number;
  decay: number;
  constructor(color: ColorRepresentation = 0xffffff, intensity = 1, distance = 0, decay = 2) {
    super(color, intensity);
    this.distance = distance;
    this.decay = decay;
  }
}

export class SpotLightClass extends Light {
  readonly isSpotLight = true;
  target = new Object3D();
  distance: number;
  angle: number;
  penumbra: number;
  decay: number;
  constructor(color: ColorRepresentation = 0xffffff, intensity = 1, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity);
    this.distance = distance;
    this.angle = angle;
    this.penumbra = penumbra;
    this.decay = decay;
  }
}

// ---------- Dual Class + JSX Wrappers ----------

function make3DTag(kind: string): any {
  const fn: any = (props: any) => ({ __am: true, __am3D: kind, type: kind, props: props || {} });
  fn.__am3DTag = kind;
  return fn;
}

function makeDualClass<T extends new (...args: any[]) => any>(Ctor: T, tag: string): any {
  const fn: any = function (this: any, ...args: any[]) {
    if (new.target) return new Ctor(...args);
    return { __am: true, __am3D: tag, type: tag, props: args[0] || {} };
  };
  fn.prototype = Ctor.prototype;
  Object.setPrototypeOf(fn, Ctor);
  fn.__am3DTag = tag;
  return fn;
}

export const Model = make3DTag("Model");
export const RenderTexture = make3DTag("RenderTexture");

export const Group = makeDualClass(GroupClass, "Group");
export const Mesh = makeDualClass(MeshClass, "Mesh");
export const SkinnedMesh = makeDualClass(SkinnedMeshClass, "SkinnedMesh");
export const InstancedMesh = makeDualClass(InstancedMeshClass, "InstancedMesh");
export const PerspectiveCameraDual = makeDualClass(PerspectiveCamera, "PerspectiveCamera");
export const OrthographicCameraDual = makeDualClass(OrthographicCamera, "OrthographicCamera");
export const AmbientLight = makeDualClass(AmbientLightClass, "AmbientLight");
export const HemisphereLight = makeDualClass(HemisphereLightClass, "HemisphereLight");
export const DirectionalLight = makeDualClass(DirectionalLightClass, "DirectionalLight");
export const PointLight = makeDualClass(PointLightClass, "PointLight");
export const SpotLight = makeDualClass(SpotLightClass, "SpotLight");
export const Fog = makeDualClass(FogClass, "Fog");
export const FogExp2 = makeDualClass(FogExp2Class, "FogExp2");
export const MeshBasicMaterial = makeDualClass(MeshBasicMaterialClass, "MeshBasicMaterial");
export const MeshStandardMaterial = makeDualClass(MeshStandardMaterialClass, "MeshStandardMaterial");
export const MeshPhysicalMaterial = makeDualClass(MeshPhysicalMaterialClass, "MeshPhysicalMaterial");
export const MeshToonMaterial = makeDualClass(MeshToonMaterialClass, "MeshToonMaterial");
export const ShaderMaterial = makeDualClass(ShaderMaterialClass, "ShaderMaterial");

// ---------- Unified Scene3D Context (Shared by 2.5D & Hardware 3D) ----------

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

export interface ThreeContextValue {
  readonly perspective: number;
  readonly camera: Camera3DBase;
  readonly cameraTransform: Transform3D;
  readonly steps: readonly StepInfo[];
  readonly activeStep: ActiveStepInfo | null;
  readonly activeStepIndex: number;
  readonly transitionProgress: number;
  readonly frame: number;
  readonly projectToScreen: (worldPos: Vec3Like) => ProjectedPoint2D;
}

const DEFAULT_CAM = new PerspectiveCamera(45, 16 / 9, 0.1, 2000);
const DEFAULT_SCENE_CTX: ThreeContextValue = {
  perspective: 1000,
  camera: DEFAULT_CAM,
  cameraTransform: Transform3D.identity(),
  steps: [],
  activeStep: null,
  activeStepIndex: -1,
  transitionProgress: 1,
  frame: 0,
  projectToScreen: (pos: Vec3Like) => projectToScreen(pos, DEFAULT_CAM, { width: 1920, height: 1080 }),
};

const ThreeContext = createContext<ThreeContextValue>(DEFAULT_SCENE_CTX);

export function useThree(): ThreeContextValue {
  return useContext(ThreeContext);
}

// ---------- 2.5D Projected Element3D & Step Helpers ----------

function stripKeys(src: any, set: Record<string, 1>): Record<string, any> {
  const out: Record<string, any> = {};
  if (!src) return out;
  for (const k of Object.keys(src)) {
    if (!set[k]) out[k] = src[k];
  }
  return out;
}

const SPATIAL_STRIP: Record<string, 1> = {
  position: 1, rotation: 1, quaternion: 1, scale: 1, lookAt: 1, up: 1,
  x: 1, y: 1, z: 1, rotateX: 1, rotateY: 1, rotateZ: 1, transform: 1,
  visible: 1, castShadow: 1, receiveShadow: 1, renderOrder: 1,
  centered: 1, backfaceHidden: 1, pixelsPerUnit: 1, children: 1, key: 1,
};

const STEP_STRIP: Record<string, 1> = {
  ...SPATIAL_STRIP,
  id: 1, duration: 1, transitionDuration: 1, easing: 1,
  fov: 1, focalLength: 1, roll: 1, cameraOffset: 1,
};

function renderProjected25D(
  world: Transform3D,
  scene: ThreeContextValue,
  centered: boolean,
  backfaceHidden: boolean | undefined,
  extraBoxProps: Record<string, any>,
  children: any,
  key: any,
) {
  const rel = scene.cameraTransform.invert().multiply(world);
  const P = scene.perspective;
  if (P > 0 && rel.position[2] >= P * 0.92) return null;

  const props3d = rel.toProps({ perspective: P, backfaceHidden });
  const depthZ = Math.round(rel.position[2]);
  const inner = jsx(Box, { ...extraBoxProps, ...props3d, children });

  if (!centered) {
    return jsx(Box, { absolute: true, top: 0, left: 0, zIndex: depthZ, children: inner }, key);
  }
  return jsx(Box, {
    absolute: true, fill: true, align: "center", justify: "center",
    zIndex: depthZ, children: inner,
  }, key);
}

export interface Element3DProps extends SpatialProps {
  centered?: boolean;
  backfaceHidden?: boolean;
  pixelsPerUnit?: number;
  [k: string]: any;
}

export function Element3D(props: Element3DProps): any {
  const p = props || {};
  if (p.visible === false) return null;
  const scene = useThree();
  const world = resolveSpatialTransform(p, false);
  return renderProjected25D(
    world, scene, p.centered !== false, p.backfaceHidden,
    stripKeys(p, SPATIAL_STRIP), p.children, p.key,
  );
}
(Element3D as any).__am3DTag = "Element3D";

export function Step(props: StepProps): any {
  const p = props || {};
  if (p.visible === false || p.children === undefined || p.children === null) return null;
  const scene = useThree();
  const world = resolveSpatialTransform(p, false);
  return renderProjected25D(
    world, scene, p.centered !== false, (p as any).backfaceHidden,
    stripKeys(p, STEP_STRIP), p.children, p.key ?? p.id,
  );
}
(Step as any).__am3DTag = "Step";

// ---------- Flat Hardware 3D Encoder (Zero-Copy TypedArrays) ----------

function resolveToneMapping(tm: any): number {
  if (typeof tm === "number") return tm;
  if (tm === "none") return NoToneMapping;
  if (tm === "aces") return ACESFilmicToneMapping;
  if (tm === "agx") return AgXToneMapping;
  return NeutralToneMapping;
}

function resolveWrap(w: any): number {
  if (typeof w === "number") return w;
  if (w === "repeat") return RepeatWrapping;
  if (w === "mirror") return MirroredRepeatWrapping;
  return ClampToEdgeWrapping;
}

function serializeTexSlot(raw: any, defaultSRGB: boolean, matWrapS?: number, matWrapT?: number, matFlipY?: boolean): any {
  if (raw === null || raw === undefined) return null;
  if (raw && raw.__amRenderTextureSlot !== undefined) {
    return {
      rtSlot: raw.__amRenderTextureSlot,
      wrapS: resolveWrap(raw.wrapS ?? matWrapS),
      wrapT: resolveWrap(raw.wrapT ?? matWrapT),
      repeat: raw.repeat ? [raw.repeat[0], raw.repeat[1]] : [1, 1],
      offset: raw.offset ? [raw.offset[0], raw.offset[1]] : [0, 0],
      center: [0, 0],
      rotation: raw.rotation || 0,
      flipY: raw.flipY !== undefined ? !!raw.flipY : (matFlipY !== undefined ? !!matFlipY : true),
      srgb: defaultSRGB,
      nearest: raw.nearest ? true : false,
    };
  }
  let tex: Texture | null = null;
  let src = raw;
  if (raw instanceof Texture || raw.isTexture) {
    tex = raw;
    src = raw.image;
  }
  if (!src) return null;
  if (tex) {
    let out = tex._slot;
    if (!out) {
      out = {
        wrapS: 0,
        wrapT: 0,
        repeat: [1, 1],
        offset: [0, 0],
        center: [0, 0],
        rotation: 0,
        flipY: true,
        srgb: true,
        nearest: false,
      };
      tex._slot = out;
    }
    out.wrapS = resolveWrap(tex.wrapS);
    out.wrapT = resolveWrap(tex.wrapT);
    out.repeat[0] = tex.repeat.x; out.repeat[1] = tex.repeat.y;
    out.offset[0] = tex.offset.x; out.offset[1] = tex.offset.y;
    out.center[0] = tex.center.x; out.center[1] = tex.center.y;
    out.rotation = tex.rotation;
    out.flipY = !!tex.flipY;
    out.srgb = tex.colorSpace === SRGBColorSpace;
    out.nearest = tex.magFilter === NearestFilter;
    if (src.__amAsset === "image" || src.__amAsset === "gif" || src.__amAsset === "video") {
      out.assetKind = src.__amAsset;
      out.assetId = src.id;
      out.virtualCanvas = undefined;
    } else if (src.__amVirtualCanvas && src._enc) {
      out.assetKind = undefined;
      out.assetId = 0;
      let vc = out.virtualCanvas;
      if (!vc) {
        vc = { width: src.width, height: src.height, buf: src._enc.buf, len: src._enc.len, objs: src._enc.objs };
        out.virtualCanvas = vc;
      } else {
        vc.width = src.width; vc.height = src.height;
        vc.buf = src._enc.buf; vc.len = src._enc.len; vc.objs = src._enc.objs;
      }
    } else {
      return null;
    }
    return out;
  }
  const out: any = {
    wrapS: resolveWrap(matWrapS),
    wrapT: resolveWrap(matWrapT),
    repeat: [1, 1],
    offset: [0, 0],
    center: [0, 0],
    rotation: 0,
    flipY: matFlipY !== undefined ? !!matFlipY : true,
    srgb: defaultSRGB,
    nearest: false,
  };
  if (src.__amAsset === "image") { out.assetKind = "image"; out.assetId = src.id; }
  else if (src.__amAsset === "gif") { out.assetKind = "gif"; out.assetId = src.id; }
  else if (src.__amAsset === "video") { out.assetKind = "video"; out.assetId = src.id; }
  else if (src.__amVirtualCanvas && src._enc) {
    out.virtualCanvas = { width: src.width, height: src.height, buf: src._enc.buf, len: src._enc.len, objs: src._enc.objs };
  } else {
    return null;
  }
  return out;
}

const MAT_KIND_MAP: Record<string, number> = { basic: 0, standard: 1, physical: 1, toon: 2, edge: 3 };
const WHITE_LIN: [number, number, number] = [1, 1, 1];
const BLACK_LIN: [number, number, number] = [0, 0, 0];

function packMaterialFast(rawMat: Material | Material3D | undefined): { matBuf: Float32Array; textures?: any[]; shaderMat?: any } {
  if (rawMat && (rawMat as any).__amMaterial3D) {
    const cached = (rawMat as any).__amPacked;
    if (cached) return cached;
  }
  if (rawMat instanceof Material) {
    const m = rawMat;
    let buf = m._packBuf;
    if (!buf || buf.length < 28) {
      buf = new Float32Array(28);
      m._packBuf = buf;
    }
    let opacity = m.opacity;
    if (m.transmission > 0 && opacity >= 0.999) {
      opacity = Math.max(0.18, 1 - m.transmission * 0.72);
    }
    const transparent = !!m.transparent || m.transmission > 0 || opacity < 0.999;
    const depthWrite = m.depthWrite !== undefined ? !!m.depthWrite : !transparent;
    let flags = 0;
    if (transparent) flags |= 1;
    if (depthWrite) flags |= 2;
    if (m.depthTest !== false) flags |= 4;
    if (m.flatShading) flags |= 8;
    if (m.toneMapped !== false) flags |= 16;
    if (m.wireframe) flags |= 32;
    if (m.fog === false) flags |= 64;

    buf[0] = MAT_KIND_MAP[m.type] ?? 1;
    buf[1] = m.color.r; buf[2] = m.color.g; buf[3] = m.color.b; buf[4] = opacity;
    buf[5] = m.emissive.r; buf[6] = m.emissive.g; buf[7] = m.emissive.b; buf[8] = m.emissiveIntensity;
    buf[9] = m.roughness; buf[10] = m.metalness;
    buf[11] = m.clearcoat; buf[12] = m.clearcoatRoughness;
    buf[13] = m.envMapIntensity;
    buf[14] = m.normalScale.x; buf[15] = m.normalScale.y;
    buf[16] = m.aoMapIntensity; buf[17] = m.alphaTest;
    buf[18] = m.side; buf[19] = flags;
    buf[20] = m.blending === AdditiveBlending ? 1 : (m.blending === MultiplyBlending ? 2 : 0);
    buf[21] = m.specular.r; buf[22] = m.specular.g; buf[23] = m.specular.b;
    buf[24] = m.shininess;
    buf[25] = m.sphereMode;
    buf[26] = 0;

    let textures: any[] | undefined;
    if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.emissiveMap || m.aoMap || m.alphaMap || m.gradientMap || m.sphereMap) {
      let list = m._texList;
      if (!list) { list = []; m._texList = list; }
      else list.length = 0;
      const pushMatTex = (ch: number, raw: any, srgb: boolean) => {
        if (raw === null || raw === undefined) return;
        const slot = serializeTexSlot(raw, srgb, m.wrapS, m.wrapT, m.flipY);
        if (slot) list!.push(ch, slot);
      };
      pushMatTex(0, m.map, true);
      pushMatTex(1, m.normalMap, false);
      pushMatTex(2, m.roughnessMap, false);
      pushMatTex(3, m.metalnessMap, false);
      pushMatTex(4, m.emissiveMap, true);
      pushMatTex(5, m.aoMap, false);
      pushMatTex(6, m.alphaMap, false);
      pushMatTex(7, m.gradientMap, true);
      pushMatTex(8, m.sphereMap, true);
      if (list.length > 0) textures = list;
    }
    const shaderMat = (m as any).__amShaderMat || undefined;
    return { matBuf: buf, textures, shaderMat };
  }

  const buf = new Float32Array(28);
  let textures: any[] | undefined;
  const pushTex = (ch: number, raw: any, srgb: boolean, ws?: number, wt?: number, fy?: boolean) => {
    if (raw === null || raw === undefined) return;
    const slot = serializeTexSlot(raw, srgb, ws, wt, fy);
    if (slot) {
      if (!textures) textures = [];
      textures.push(ch, slot);
    }
  };

  const p: any = rawMat || {};
  const kind = p.type ? (MAT_KIND_MAP[p.type] ?? 1) : 1;
  const col = p.color !== undefined ? parseColorLinear(p.color, WHITE_LIN) : WHITE_LIN;
  const em = p.emissive !== undefined ? parseColorLinear(p.emissive, BLACK_LIN) : BLACK_LIN;

  const transmission = p.transmission ?? 0;
  let opacity = p.opacity ?? 1;
  if (transmission > 0 && opacity >= 0.999) {
    opacity = Math.max(0.18, 1 - transmission * 0.72);
  }
  const transparent = !!p.transparent || transmission > 0 || opacity < 0.999;
  const depthWrite = p.depthWrite !== undefined ? !!p.depthWrite : !transparent;
  let flags = 0;
  if (transparent) flags |= 1;
  if (depthWrite) flags |= 2;
  if (p.depthTest !== false) flags |= 4;
  if (p.flatShading) flags |= 8;
  if (p.toneMapped !== false) flags |= 16;
  if (p.wireframe) flags |= 32;
  if (p.fog === false) flags |= 64;

  let nsx = 1, nsy = 1;
  if (p.normalScale !== undefined) {
    if (typeof p.normalScale === "number") { nsx = p.normalScale; nsy = p.normalScale; }
    else { nsx = p.normalScale[0]; nsy = p.normalScale[1]; }
  }

  buf[0] = kind;
  buf[1] = col[0]; buf[2] = col[1]; buf[3] = col[2]; buf[4] = opacity;
  buf[5] = em[0]; buf[6] = em[1]; buf[7] = em[2]; buf[8] = p.emissiveIntensity ?? 1;
  buf[9] = p.roughness ?? (kind >= 1 ? 1.0 : 0.5);
  buf[10] = p.metalness ?? 0;
  buf[11] = p.clearcoat ?? 0;
  buf[12] = p.clearcoatRoughness ?? 0.1;
  buf[13] = p.envMapIntensity ?? 1;
  buf[14] = nsx; buf[15] = nsy;
  buf[16] = p.aoMapIntensity ?? 1;
  buf[17] = p.alphaTest ?? 0;
  buf[18] = p.side !== undefined ? Number(p.side) : FrontSide;
  buf[19] = flags;
  buf[20] = p.blending === AdditiveBlending ? 1 : (p.blending === MultiplyBlending ? 2 : 0);
  const spec = p.specular !== undefined ? parseColorLinear(p.specular, [0.03, 0.03, 0.03]) : [0.03, 0.03, 0.03];
  buf[21] = spec[0]; buf[22] = spec[1]; buf[23] = spec[2];
  buf[24] = p.shininess ?? 16;
  const spModeRaw = p.sphereMode !== undefined ? p.sphereMode : (p.matcap ? 1 : 0);
  buf[25] = spModeRaw === "multiply" ? 1 : (spModeRaw === "add" ? 2 : Number(spModeRaw) || 0);
  buf[26] = 0;

  pushTex(0, p.map, true, p.wrapS, p.wrapT, p.flipY);
  pushTex(1, p.normalMap, false, p.wrapS, p.wrapT, p.flipY);
  pushTex(2, p.roughnessMap, false, p.wrapS, p.wrapT, p.flipY);
  pushTex(3, p.metalnessMap, false, p.wrapS, p.wrapT, p.flipY);
  pushTex(4, p.emissiveMap, true, p.wrapS, p.wrapT, p.flipY);
  pushTex(5, p.aoMap, false, p.wrapS, p.wrapT, p.flipY);
  pushTex(6, p.alphaMap, false, p.wrapS, p.wrapT, p.flipY);
  pushTex(7, p.gradientMap ?? p.toonMap, true, ClampToEdgeWrapping, ClampToEdgeWrapping, false);
  pushTex(8, p.sphereMap ?? p.matcap, true, ClampToEdgeWrapping, ClampToEdgeWrapping, false);
  const shaderMat = p.__amMaterial3D ? p : (p.__amShaderMat || undefined);
  const packed = { matBuf: buf, textures, shaderMat };
  if (p.__amMaterial3D) {
    p.__amPacked = packed;
  }
  return packed;
}

// ---------- Hardware 3D Detection & Unified Step Evaluation ----------

const HARDWARE_3D_TAGS: Record<string, 1> = {
  Group: 1, Mesh: 1, SkinnedMesh: 1, InstancedMesh: 1, Model: 1, RenderTexture: 1,
  PerspectiveCamera: 1, OrthographicCamera: 1,
  AmbientLight: 1, HemisphereLight: 1, DirectionalLight: 1, PointLight: 1, SpotLight: 1,
  Fog: 1, FogExp2: 1,
  MeshBasicMaterial: 1, MeshStandardMaterial: 1, MeshPhysicalMaterial: 1, MeshToonMaterial: 1, ShaderMaterial: 1,
};

function hasHardware3DChild(node: any): boolean {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) if (hasHardware3DChild(node[i])) return true;
    return false;
  }
  const tag = node.__am3D || (typeof node.type === "function" ? node.type.__am3DTag : node.type);
  if (typeof tag === "string" && HARDWARE_3D_TAGS[tag]) return true;
  if (node.props && node.props.children) return hasHardware3DChild(node.props.children);
  return false;
}

function isHardware3DScene(props: any): boolean {
  if (!props) return false;
  if (typeof props.render === "function") return true;
  if (
    props.msaa !== undefined ||
    props.supersample !== undefined ||
    props.sharpen !== undefined ||
    props.shadows !== undefined ||
    props.toneMapping !== undefined ||
    props.toneMappingExposure !== undefined ||
    props.environment !== undefined ||
    props.envBackground !== undefined ||
    props.clearColor !== undefined ||
    props.fog !== undefined
  ) {
    return true;
  }
  if (props.camera instanceof Camera3DBase) return true;
  return hasHardware3DChild(props.children);
}

function flatten3DChildren(input: any, out: any[] = []): any[] {
  if (input === null || input === undefined || typeof input === "boolean") return out;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) flatten3DChildren(input[i], out);
  } else if (typeof input === "object") {
    if (input.type === "__Fragment" || input.type === "Fragment") {
      flatten3DChildren(input.props?.children, out);
    } else if (typeof input.type === "function") {
      if (input.type.__am3DTag) {
        out.push({ __am: true, __am3D: input.type.__am3DTag, type: input.type.__am3DTag, props: input.props || {} });
      } else {
        flatten3DChildren(input.type(input.props || {}), out);
      }
    } else {
      out.push(input);
    }
  }
  return out;
}

interface EvaluatedStep extends StepInfo {
  readonly easing: any;
  readonly fov: number;
  readonly camPos: Vector3;
  readonly camQuat: Quaternion;
}

function hasNonEmptyChildren(children: any): boolean {
  if (children === null || children === undefined || typeof children === "boolean") return false;
  if (Array.isArray(children)) return children.some(hasNonEmptyChildren);
  return true;
}

function collectAndEvaluateSteps(
  children: any,
  frameExact: number,
  defaultStepDur: number,
  defaultTransDur: number,
  defaultEase: any,
  aspect: number,
  isHardware3D: boolean,
): {
  steps: StepInfo[];
  activeStep: ActiveStepInfo | null;
  activeStepIndex: number;
  transitionProgress: number;
  stepCameraTransform: Transform3D | null;
  stepCameraPose: { pos: Vector3; quat: Quaternion; fov: number } | null;
} {
  const flat = flatten3DChildren(children);
  const evalSteps: EvaluatedStep[] = [];
  let cursor = 0;

  for (let i = 0; i < flat.length; i++) {
    const node = flat[i];
    if (!node || typeof node !== "object") continue;
    const tag = node.__am3D || (typeof node.type === "function" ? node.type.__am3DTag : node.type);
    if (tag !== "Step") continue;
    const sp: StepProps = node.props || {};
    const dur = typeof sp.duration === "number" && sp.duration > 0 ? sp.duration : defaultStepDur;
    const tdur = typeof sp.transitionDuration === "number" && sp.transitionDuration >= 0 ? sp.transitionDuration : defaultTransDur;
    const idx = evalSteps.length;
    const hasKids = hasNonEmptyChildren(sp.children);

    let stepXf: Transform3D;
    let camPos: Vector3;
    let camQuat: Quaternion;
    const fov = sp.focalLength !== undefined ? focalLengthToFov(sp.focalLength, 35, aspect) : (sp.fov ?? 45);

    if (hasKids) {
      // Anchor mode: Step positions its children; camera backs out along anchor normal by cameraOffset.
      stepXf = resolveSpatialTransform(sp, false);
      const offset = sp.cameraOffset !== undefined ? sp.cameraOffset : (isHardware3D ? 4 : 0);
      if (sp.lookAt !== undefined) {
        const pose = stepCameraPose(sp, aspect);
        camPos = pose.pos;
        camQuat = pose.quat;
      } else if (Math.abs(offset) > 1e-6) {
        const basis = stepXf.basis();
        const anchorPos = new Vector3(stepXf.position[0], stepXf.position[1], stepXf.position[2]);
        const upVec = new Vector3(basis.V[0], basis.V[1], basis.V[2]);
        camPos = new Vector3(
          anchorPos.x + basis.N[0] * offset,
          anchorPos.y + basis.N[1] * offset,
          anchorPos.z + basis.N[2] * offset,
        );
        const lm = new Matrix4().lookAt(camPos, anchorPos, upVec);
        camQuat = new Quaternion().setFromRotationMatrix(lm);
        if (sp.roll) camQuat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), sp.roll));
      } else {
        camPos = new Vector3(stepXf.position[0], stepXf.position[1], stepXf.position[2]);
        camQuat = new Quaternion(stepXf.quaternion[0], stepXf.quaternion[1], stepXf.quaternion[2], stepXf.quaternion[3]);
        if (sp.roll) camQuat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), sp.roll));
      }
    } else {
      // Pure camera keyframe mode
      const pose = stepCameraPose(sp, aspect);
      camPos = pose.pos;
      camQuat = pose.quat;
      stepXf = new Transform3D([camPos.x, camPos.y, camPos.z], [camQuat.x, camQuat.y, camQuat.z, camQuat.w], [1, 1, 1]);
    }

    evalSteps.push({
      id: sp.id !== undefined ? String(sp.id) : `step-${idx}`,
      index: idx,
      transform: stepXf,
      startFrame: cursor,
      endFrame: cursor + dur,
      duration: dur,
      transitionDuration: Math.min(tdur, dur),
      easing: sp.easing ?? defaultEase,
      fov,
      camPos,
      camQuat,
    });
    cursor += dur;
  }

  if (evalSteps.length === 0) {
    return {
      steps: [],
      activeStep: null,
      activeStepIndex: -1,
      transitionProgress: 1,
      stepCameraTransform: null,
      stepCameraPose: null,
    };
  }

  let activeIdx = evalSteps.length - 1;
  for (let i = 0; i < evalSteps.length; i++) {
    if (frameExact < evalSteps[i].endFrame) { activeIdx = i; break; }
  }
  const cur = evalSteps[activeIdx];
  const localFrame = Math.max(0, frameExact - cur.startFrame);
  const stepProgress = cur.duration > 0 ? MathUtils.clamp(localFrame / cur.duration, 0, 1) : 1;

  let transitionProgress = 1;
  let isTransitioning = false;
  const outPos = cur.camPos.clone();
  const outQuat = cur.camQuat.clone();
  let outFov = cur.fov;

  if (activeIdx > 0 && cur.transitionDuration > 0 && localFrame < cur.transitionDuration) {
    const prev = evalSteps[activeIdx - 1];
    transitionProgress = MathUtils.clamp(localFrame / cur.transitionDuration, 0, 1);
    const easeFn = resolveEasing(cur.easing);
    const t = easeFn ? easeFn(transitionProgress) : transitionProgress;
    outPos.lerpVectors(prev.camPos, cur.camPos, t);
    outQuat.copy(prev.camQuat).slerp(cur.camQuat, t);
    outFov = MathUtils.lerp(prev.fov, cur.fov, t);
    isTransitioning = true;
  }

  const stepCameraTransform = new Transform3D(
    [outPos.x, outPos.y, outPos.z],
    [outQuat.x, outQuat.y, outQuat.z, outQuat.w],
    [1, 1, 1],
  );
  const steps: StepInfo[] = evalSteps.map((s) => ({
    id: s.id, index: s.index, transform: s.transform,
    startFrame: s.startFrame, endFrame: s.endFrame,
    duration: s.duration, transitionDuration: s.transitionDuration,
  }));
  const activeStep: ActiveStepInfo = {
    ...steps[activeIdx],
    progress: stepProgress,
    isTransitioning,
  };

  return {
    steps,
    activeStep,
    activeStepIndex: activeIdx,
    transitionProgress,
    stepCameraTransform,
    stepCameraPose: { pos: outPos, quat: outQuat, fov: outFov },
  };
}

// ---------- Hardware 3D JSX Tree Collector ----------

interface CollectState {
  draws: any[];
  renderTextures: any[];
  camera: Camera3DBase | null;
  cameraIsDefault: boolean;
  ambient: [number, number, number, number];
  hemiSky: [number, number, number, number];
  hemiGround: [number, number, number, number];
  hemiDir: [number, number, number];
  dirs: any[];
  points: any[];
  spots: any[];
  shadow: any;
  fog: any;
  aspect: number;
  shadowsEnabled: boolean;
  shadowType: string;
}

let _unitPlaneMeshId = 0;
function getUnitPlaneMeshId(): number {
  if (_unitPlaneMeshId <= 0) {
    _unitPlaneMeshId = resolveGeometryId(new PlaneGeometry(1, 1));
  }
  return _unitPlaneMeshId;
}

function isIdentElements(e: Float32Array): boolean {
  return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[15] === 1 &&
    e[1] === 0 && e[2] === 0 && e[3] === 0 &&
    e[4] === 0 && e[6] === 0 && e[7] === 0 &&
    e[8] === 0 && e[9] === 0 && e[11] === 0 &&
    e[12] === 0 && e[13] === 0 && e[14] === 0;
}

function childWorldMatrix(parentWorld: Matrix4, p: any): Matrix4 {
  const local = resolveSpatialMatrix(p, false);
  if (local === IDENT_MAT4) return parentWorld;
  if (parentWorld === IDENT_MAT4) return local;
  return new Matrix4().multiplyMatrices(parentWorld, local);
}

const CHILD_MAT_TAG_MAP: Record<string, string> = {
  MeshBasicMaterial: "basic",
  MeshStandardMaterial: "standard",
  MeshPhysicalMaterial: "physical",
  MeshToonMaterial: "toon",
};

function resolveChildMaterial(st: CollectState, props: any): Material | Material3D {
  let mat: any = props.material;
  const kids = flatten3DChildren(props.children);
  for (const child of kids) {
    if (!child || typeof child !== "object") continue;
    const tag = child.__am3D || child.type;
    if (CHILD_MAT_TAG_MAP[tag] || tag === "ShaderMaterial") {
      const mp: any = { ...(child.props || {}) };
      if (CHILD_MAT_TAG_MAP[tag]) mp.type = CHILD_MAT_TAG_MAP[tag];
      for (const mk of flatten3DChildren(mp.children)) {
        if (mk && (mk.__am3D === "RenderTexture" || mk.type === "RenderTexture")) {
          const rtp = mk.props || {};
          const slot = st.renderTextures.length;
          st.renderTextures.push(jsx("__RenderTexture", {
            slot,
            width: Math.max(1, Math.round(rtp.width ?? 512)),
            height: Math.max(1, Math.round(rtp.height ?? 512)),
            children: rtp.children,
          }, `rt-${slot}`));
          const attach = rtp.attach || "map";
          const nearest = rtp.magFilter === NearestFilter || rtp.minFilter === NearestFilter;
          mp[attach] = {
            __amRenderTextureSlot: slot,
            wrapS: rtp.wrapS,
            wrapT: rtp.wrapT,
            repeat: rtp.repeat ? (Array.isArray(rtp.repeat) ? rtp.repeat : [rtp.repeat.x, rtp.repeat.y]) : undefined,
            offset: rtp.offset ? (Array.isArray(rtp.offset) ? rtp.offset : [rtp.offset.x, rtp.offset.y]) : undefined,
            flipY: rtp.flipY,
            nearest,
          };
        }
      }
      if (tag === "ShaderMaterial" && (mp.displace || mp.surface) && typeof __am !== "undefined" && typeof __am.buildMaterial3D === "function") {
        mat = __am.buildMaterial3D(mp);
      } else {
        mat = mp;
      }
    }
  }
  return mat || { type: "standard" };
}

function buildDirShadowVP(pos: Vector3, target: Vector3, sh: any): Float32Array {
  const world = new Matrix4().lookAt(pos, target, new Vector3(0, 1, 0));
  world.elements[12] = pos.x; world.elements[13] = pos.y; world.elements[14] = pos.z;
  const view = new Matrix4().copy(world).invert();
  const camSpec = sh?.camera;
  const left = camSpec?.left ?? -12;
  const right = camSpec?.right ?? 12;
  const top = camSpec?.top ?? 12;
  const bottom = camSpec?.bottom ?? -12;
  const near = camSpec?.near ?? 0.5;
  const far = camSpec?.far ?? 50;
  const proj = new Matrix4().makeOrthographic(left, right, top, bottom, near, far);
  return new Matrix4().multiplyMatrices(proj, view).elements;
}

function emitElement3DAsPlane(p: any, world: Matrix4, st: CollectState): void {
  if (!hasNonEmptyChildren(p.children)) return;
  const rtW = Math.max(1, Math.round(typeof p.width === "number" ? p.width : (typeof p.w === "number" ? p.w : 512)));
  const rtH = Math.max(1, Math.round(typeof p.height === "number" ? p.height : (typeof p.h === "number" ? p.h : 512)));
  const ppu = typeof p.pixelsPerUnit === "number" && p.pixelsPerUnit > 0 ? p.pixelsPerUnit : 200;
  const worldW = rtW / ppu;
  const worldH = rtH / ppu;

  const slot = st.renderTextures.length;
  const extraProps = stripKeys(p, STEP_STRIP);
  st.renderTextures.push(jsx("__RenderTexture", {
    slot,
    width: rtW,
    height: rtH,
    children: jsx(Box, { ...extraProps, fill: true, children: p.children }),
  }, `rt-el3d-${slot}`));

  const scaledWorld = new Matrix4().multiplyMatrices(world, new Matrix4().makeScale(worldW, worldH, 1));
  const mat = packMaterialFast({
    type: "basic",
    map: { __amRenderTextureSlot: slot, flipY: true },
    side: p.backfaceHidden ? FrontSide : DoubleSide,
    transparent: true,
    depthWrite: true,
    toneMapped: false,
  });
  st.draws.push({
    meshId: getUnitPlaneMeshId(),
    count: 1,
    matrices: scaledWorld.elements,
    renderOrder: p.renderOrder || 0,
    castShadow: !!p.castShadow,
    receiveShadow: !!p.receiveShadow,
    matBuf: mat.matBuf,
    textures: mat.textures,
  });
}

function walkJSX3D(node: any, parentWorld: Matrix4, st: CollectState): void {
  const flat = flatten3DChildren(node);
  for (const el of flat) {
    if (!el || typeof el !== "object") continue;
    const tag = el.__am3D || (typeof el.type === "function" ? el.type.__am3DTag : el.type);
    const p = el.props || {};
    if (p.visible === false) continue;

    switch (tag) {
      case "Group": {
        const world = childWorldMatrix(parentWorld, p);
        walkJSX3D(p.children, world, st);
        break;
      }
      case "Mesh": {
        const meshId = resolveGeometryId(p.geometry);
        if (meshId <= 0) break;
        const world = childWorldMatrix(parentWorld, p);
        const mat = packMaterialFast(resolveChildMaterial(st, p));
        st.draws.push({
          meshId,
          count: 1,
          matrices: world.elements,
          renderOrder: p.renderOrder || 0,
          castShadow: !!p.castShadow,
          receiveShadow: !!p.receiveShadow,
          matBuf: mat.matBuf,
          textures: mat.textures,
          shaderMat: mat.shaderMat,
        });
        if (p.children) walkJSX3D(p.children, world, st);
        break;
      }
      case "InstancedMesh": {
        const meshId = resolveGeometryId(p.geometry);
        const count = Math.max(0, Math.floor(p.count ?? (p.matrices ? p.matrices.length / 16 : 0)));
        if (meshId <= 0 || count <= 0 || !p.matrices) break;
        const baseWorld = childWorldMatrix(parentWorld, p);
        const mats: Float32Array = p.matrices instanceof Float32Array ? p.matrices : new Float32Array(p.matrices);
        const cols = p.colors ? (p.colors instanceof Float32Array ? p.colors : new Float32Array(p.colors)) : null;
        const emis = p.emissives ? (p.emissives instanceof Float32Array ? p.emissives : new Float32Array(p.emissives)) : null;
        const mat = packMaterialFast(resolveChildMaterial(st, p));
        st.draws.push({
          meshId,
          count,
          parentWorld: baseWorld === IDENT_MAT4 || isIdentElements(baseWorld.elements) ? null : baseWorld.elements,
          matrices: mats,
          colors: cols,
          emissives: emis,
          renderOrder: p.renderOrder || 0,
          castShadow: !!p.castShadow,
          receiveShadow: !!p.receiveShadow,
          matBuf: mat.matBuf,
          textures: mat.textures,
          shaderMat: mat.shaderMat,
        });
        break;
      }
      case "SkinnedMesh": {
        const meshId = resolveGeometryId(p.geometry);
        if (meshId <= 0) break;
        const world = childWorldMatrix(parentWorld, p);
        const mat = packMaterialFast(resolveChildMaterial(st, p));
        const sk: Skeleton | null = p.skeleton || null;
        if (sk) {
          for (let bi = 0; bi < sk.bones.length; bi++) sk.bones[bi]?.updateWorldMatrix(true, false);
          sk.update();
        }
        const geo = p.geometry instanceof BufferGeometry ? p.geometry : null;
        const si = p.skinIndex || (geo ? geo.getAttribute("skinIndex")?.array : null);
        const sw = p.skinWeight || (geo ? geo.getAttribute("skinWeight")?.array : null);
        st.draws.push({
          meshId,
          count: 1,
          matrices: world.elements,
          skinIndices: si || null,
          skinWeights: sw || null,
          boneMatrices: sk ? sk.boneMatrices : (p.boneMatrices || null),
          bindMatrix: p.bindMatrix ? p.bindMatrix.elements : null,
          bindMatrixInverse: p.bindMatrixInverse ? p.bindMatrixInverse.elements : null,
          cacheKey: p.cacheKey || (meshId * 1315423911),
          renderOrder: p.renderOrder || 0,
          castShadow: !!p.castShadow,
          receiveShadow: !!p.receiveShadow,
          matBuf: mat.matBuf,
          textures: mat.textures,
          shaderMat: mat.shaderMat,
        });
        if (p.children) walkJSX3D(p.children, world, st);
        break;
      }
      case "Model": {
        const src = p.src;
        if (!src || src.__amAsset !== "gltf") break;
        const world = childWorldMatrix(parentWorld, p);
        st.draws.push({
          modelId: src.id,
          count: 1,
          matrices: world.elements,
          animation: p.animation,
          time: p.time ?? 0,
          loop: p.loop !== false,
          morphWeights: p.morphWeights || p.morphs || null,
          cacheKey: p.cacheKey || (src.id * 2654435761),
          renderOrder: p.renderOrder || 0,
          castShadow: !!p.castShadow,
          receiveShadow: !!p.receiveShadow,
        });
        break;
      }
      case "Element3D": {
        const world = childWorldMatrix(parentWorld, p);
        emitElement3DAsPlane(p, world, st);
        break;
      }
      case "Step": {
        if (!hasNonEmptyChildren(p.children)) break;
        const world = childWorldMatrix(parentWorld, p);
        if (hasHardware3DChild(p.children)) {
          walkJSX3D(p.children, world, st);
        } else {
          emitElement3DAsPlane(p, world, st);
        }
        break;
      }
      case "PerspectiveCamera": {
        if (st.cameraIsDefault && !p.makeDefault) break;
        const cam = new PerspectiveCamera(p.fov ?? 45, p.aspect ?? st.aspect, p.near ?? 0.1, p.far ?? 500);
        if (p.focalLength !== undefined) cam.setFocalLength(p.focalLength);
        const sp = resolveSpatial(p, true, 1);
        cam.position.copy(sp.position);
        cam.quaternion.copy(sp.quaternion);
        if (p.zoom) { cam.zoom = p.zoom; cam.updateProjectionMatrix(); }
        if (p.roll) cam.applyRoll(p.roll);
        applyShakeToCamera(cam, p.shake);
        cam.updateMatrixWorld();
        st.camera = cam;
        if (p.makeDefault) st.cameraIsDefault = true;
        break;
      }
      case "OrthographicCamera": {
        if (st.cameraIsDefault && !p.makeDefault) break;
        const halfH = 5;
        const halfW = halfH * (p.aspect ?? st.aspect);
        const cam = new OrthographicCamera(p.left ?? -halfW, p.right ?? halfW, p.top ?? halfH, p.bottom ?? -halfH, p.near ?? 0.1, p.far ?? 500);
        const sp = resolveSpatial(p, true, 1);
        cam.position.copy(sp.position);
        cam.quaternion.copy(sp.quaternion);
        if (p.zoom) { cam.zoom = p.zoom; cam.updateProjectionMatrix(); }
        if (p.roll) cam.applyRoll(p.roll);
        applyShakeToCamera(cam, p.shake);
        cam.updateMatrixWorld();
        st.camera = cam;
        if (p.makeDefault) st.cameraIsDefault = true;
        break;
      }
      case "AmbientLight": {
        const [r, g, b] = parseColorLinear(p.color, [1, 1, 1]);
        const inten = p.intensity ?? 1;
        st.ambient = [st.ambient[0] + r * inten, st.ambient[1] + g * inten, st.ambient[2] + b * inten, 1];
        break;
      }
      case "HemisphereLight": {
        const [sr, sg, sb] = parseColorLinear(p.color, [1, 1, 1]);
        const [gr, gg, gb] = parseColorLinear(p.groundColor, [0.25, 0.25, 0.25]);
        const inten = p.intensity ?? 1;
        st.hemiSky = [sr, sg, sb, inten];
        st.hemiGround = [gr, gg, gb, 0];
        if (p.position) {
          const d = toVec3(p.position).normalize();
          st.hemiDir = [d.x, d.y, d.z];
        }
        break;
      }
      case "DirectionalLight": {
        if (st.dirs.length >= 4) break;
        const pos = toVec3(p.position ?? [5, 10, 7]).applyMatrix4(parentWorld);
        const tgt = toVec3(p.target ?? [0, 0, 0]).applyMatrix4(parentWorld);
        const dir = pos.clone().sub(tgt).normalize();
        const [r, g, b] = parseColorLinear(p.color, [1, 1, 1]);
        const idx = st.dirs.length;
        st.dirs.push({ dir: [dir.x, dir.y, dir.z], color: [r, g, b, p.intensity ?? 1] });
        if (p.castShadow && st.shadowsEnabled && !st.shadow) {
          const sh = p.shadow || {};
          const mapSize = Array.isArray(sh.mapSize) ? sh.mapSize[0] : (sh.mapSize ?? 1024);
          st.shadow = {
            enabled: true,
            type: st.shadowType,
            lightIndex: idx,
            mapSize,
            radius: sh.radius ?? 2.5,
            bias: sh.bias ?? 0.001,
            normalBias: sh.normalBias ?? 0.02,
            lightViewProj: buildDirShadowVP(pos, tgt, sh),
            glDepth: true,
          };
        }
        break;
      }
      case "PointLight": {
        if (st.points.length >= 8) break;
        const pos = toVec3(p.position ?? [0, 2, 0]).applyMatrix4(parentWorld);
        const [r, g, b] = parseColorLinear(p.color, [1, 1, 1]);
        st.points.push({
          pos: [pos.x, pos.y, pos.z],
          color: [r, g, b, p.intensity ?? 1],
          distance: p.distance ?? 0,
          decay: p.decay ?? 2,
        });
        break;
      }
      case "SpotLight": {
        if (st.spots.length >= 4) break;
        const pos = toVec3(p.position ?? [0, 5, 0]).applyMatrix4(parentWorld);
        const tgt = toVec3(p.target ?? [0, 0, 0]).applyMatrix4(parentWorld);
        const dir = tgt.clone().sub(pos).normalize();
        const [r, g, b] = parseColorLinear(p.color, [1, 1, 1]);
        const angle = p.angle ?? Math.PI / 3;
        const penumbra = Math.max(0, Math.min(1, p.penumbra ?? 0));
        st.spots.push({
          pos: [pos.x, pos.y, pos.z],
          dir: [dir.x, dir.y, dir.z],
          color: [r, g, b, p.intensity ?? 1],
          distance: p.distance ?? 0,
          decay: p.decay ?? 2,
          cosInner: Math.cos(angle * (1 - penumbra)),
          cosOuter: Math.cos(angle),
        });
        break;
      }
      case "Fog": {
        st.fog = { mode: 1, color: parseColorLinear(p.color, [0, 0, 0]), near: p.near ?? 1, far: p.far ?? 100, density: 0 };
        break;
      }
      case "FogExp2": {
        st.fog = { mode: 2, color: parseColorLinear(p.color, [0, 0, 0]), near: 0, far: 0, density: p.density ?? 0.02 };
        break;
      }
    }
  }
}

const _walkV0 = new Vector3();
const _walkV1 = new Vector3();
const _walkV2 = new Vector3();

function walkImperativeScene(obj: Object3D, st: CollectState, parentDirty = false): void {
  if (!obj.visible) return;
  const dirty = obj._syncMatrixWorld(parentDirty);
  if ((obj as any).isInstancedMesh) {
    const im = obj as InstancedMeshClass;
    const meshId = resolveGeometryId(im.geometry);
    if (meshId > 0 && im.count > 0) {
      const mat = packMaterialFast(im.material);
      st.draws.push({
        meshId,
        count: im.count,
        parentWorld: im._isIdentWorld || isIdentElements(im.matrixWorld.elements) ? null : im.matrixWorld.elements,
        matrices: im.instanceMatrix.array as Float32Array,
        colors: im.instanceColor ? (im.instanceColor.array as Float32Array) : null,
        emissives: im.instanceEmissive ? (im.instanceEmissive.array as Float32Array) : null,
        renderOrder: im.renderOrder,
        castShadow: im.castShadow,
        receiveShadow: im.receiveShadow,
        matBuf: mat.matBuf,
        textures: mat.textures,
        shaderMat: mat.shaderMat,
      });
    }
  } else if ((obj as any).isSkinnedMesh) {
    const sm = obj as SkinnedMeshClass;
    const meshId = resolveGeometryId(sm.geometry);
    if (meshId > 0) {
      if (sm.skeleton) {
        for (let bi = 0; bi < sm.skeleton.bones.length; bi++) {
          sm.skeleton.bones[bi]?.updateWorldMatrix(true, false);
        }
        sm.skeleton.update();
      }
      const geo = sm.geometry instanceof BufferGeometry ? sm.geometry : null;
      const mat = packMaterialFast(sm.material);
      st.draws.push({
        meshId,
        count: 1,
        matrices: sm.matrixWorld.elements,
        skinIndices: geo ? (geo.getAttribute("skinIndex")?.array ?? null) : null,
        skinWeights: geo ? (geo.getAttribute("skinWeight")?.array ?? null) : null,
        boneMatrices: sm.skeleton ? sm.skeleton.boneMatrices : null,
        bindMatrix: sm.bindMatrix.elements,
        bindMatrixInverse: sm.bindMatrixInverse.elements,
        cacheKey: sm._cacheKey,
        renderOrder: sm.renderOrder,
        castShadow: sm.castShadow,
        receiveShadow: sm.receiveShadow,
        matBuf: mat.matBuf,
        textures: mat.textures,
        shaderMat: mat.shaderMat,
      });
    }
  } else if ((obj as any).isMesh) {
    const m = obj as MeshClass;
    const meshId = resolveGeometryId(m.geometry);
    if (meshId > 0) {
      const mat = packMaterialFast(m.material);
      st.draws.push({
        meshId,
        count: 1,
        matrices: m.matrixWorld.elements,
        renderOrder: m.renderOrder,
        castShadow: m.castShadow,
        receiveShadow: m.receiveShadow,
        matBuf: mat.matBuf,
        textures: mat.textures,
        shaderMat: mat.shaderMat,
      });
    }
  } else if ((obj as any).isAmbientLight) {
    const l = obj as AmbientLightClass;
    st.ambient = [st.ambient[0] + l.color.r * l.intensity, st.ambient[1] + l.color.g * l.intensity, st.ambient[2] + l.color.b * l.intensity, 1];
  } else if ((obj as any).isHemisphereLight) {
    const l = obj as HemisphereLightClass;
    st.hemiSky = [l.color.r, l.color.g, l.color.b, l.intensity];
    st.hemiGround = [l.groundColor.r, l.groundColor.g, l.groundColor.b, 0];
    const d = _walkV0.setFromMatrixPosition(l.matrixWorld).normalize();
    if (d.lengthSq() > 1e-6) st.hemiDir = [d.x, d.y, d.z];
  } else if ((obj as any).isDirectionalLight) {
    if (st.dirs.length < 4) {
      const l = obj as DirectionalLightClass;
      l.target.updateWorldMatrix(true, false);
      const pos = _walkV0.setFromMatrixPosition(l.matrixWorld);
      const tgt = _walkV1.setFromMatrixPosition(l.target.matrixWorld);
      const dir = _walkV2.subVectors(pos, tgt).normalize();
      const idx = st.dirs.length;
      st.dirs.push({ dir: [dir.x, dir.y, dir.z], color: [l.color.r, l.color.g, l.color.b, l.intensity] });
      if (l.castShadow && st.shadowsEnabled && !st.shadow) {
        st.shadow = {
          enabled: true,
          type: st.shadowType,
          lightIndex: idx,
          mapSize: l.shadow.mapSize.x || 1024,
          radius: l.shadow.radius,
          bias: l.shadow.bias,
          normalBias: l.shadow.normalBias,
          lightViewProj: buildDirShadowVP(pos, tgt, { camera: l.shadow.camera }),
          glDepth: true,
        };
      }
    }
  } else if ((obj as any).isPointLight) {
    if (st.points.length < 8) {
      const l = obj as PointLightClass;
      const pos = _walkV0.setFromMatrixPosition(l.matrixWorld);
      st.points.push({ pos: [pos.x, pos.y, pos.z], color: [l.color.r, l.color.g, l.color.b, l.intensity], distance: l.distance, decay: l.decay });
    }
  } else if ((obj as any).isSpotLight) {
    if (st.spots.length < 4) {
      const l = obj as SpotLightClass;
      l.target.updateWorldMatrix(true, false);
      const pos = _walkV0.setFromMatrixPosition(l.matrixWorld);
      const tgt = _walkV1.setFromMatrixPosition(l.target.matrixWorld);
      const dir = _walkV2.subVectors(tgt, pos).normalize();
      st.spots.push({
        pos: [pos.x, pos.y, pos.z],
        dir: [dir.x, dir.y, dir.z],
        color: [l.color.r, l.color.g, l.color.b, l.intensity],
        distance: l.distance,
        decay: l.decay,
        cosInner: Math.cos(l.angle * (1 - l.penumbra)),
        cosOuter: Math.cos(l.angle),
      });
    }
  }
  const kids = obj.children;
  for (let i = 0; i < kids.length; i++) walkImperativeScene(kids[i], st, dirty);
}

// ---------- Unified <Scene3D> Container (Auto-Routing 2.5D & Hardware 3D) ----------

const SCENE3D_STRIP: Record<string, 1> = {
  perspective: 1, stepDuration: 1, transitionDuration: 1, easing: 1, shake: 1,
  msaa: 1, supersample: 1, sharpen: 1, shadows: 1, toneMapping: 1, toneMappingExposure: 1,
  environment: 1, environmentIntensity: 1, environmentRotation: 1,
  envBackground: 1, backgroundBlurriness: 1, clearColor: 1, fog: 1,
  camera: 1, render: 1, children: 1, key: 1,
};

function hasEagerScene3DChild(node: any): boolean {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) if (hasEagerScene3DChild(node[i])) return true;
    return false;
  }
  if (node.type === "__Fragment" || node.type === "Fragment") {
    return hasEagerScene3DChild(node.props?.children);
  }
  if (typeof node.type === "function" && !node.type.__am3DTag) {
    // Custom component inside <Scene3D> may call useScene3D() or yield <RenderTexture>/<Element3D>.
    return true;
  }
  const tag = node.__am3D || (typeof node.type === "function" ? node.type.__am3DTag : node.type);
  if (tag === "RenderTexture" || tag === "Element3D") return true;
  if (tag === "Step" && hasNonEmptyChildren(node.props?.children)) return true;
  if (node.props && node.props.children) return hasEagerScene3DChild(node.props.children);
  return false;
}

function buildHardwareScene3DPacket(
  p: any,
  f: any,
  width: number,
  height: number,
  aspect: number,
  defaultStepDur: number,
  defaultTransDur: number,
  defaultEase: any,
) {
  const shadowsEnabled = p.shadows !== false && p.shadows !== undefined;
  const shadowType = p.shadows === VSMShadowMap ? VSMShadowMap : PCFSoftShadowMap;

  const stepEval = collectAndEvaluateSteps(
    p.children, f.exact, defaultStepDur, defaultTransDur, defaultEase, aspect, true,
  );

  const st: CollectState = {
    draws: [],
    renderTextures: [],
    camera: p.camera instanceof Camera3DBase ? p.camera : null,
    cameraIsDefault: p.camera instanceof Camera3DBase,
    ambient: [0, 0, 0, 0],
    hemiSky: [0, 0, 0, 0],
    hemiGround: [0, 0, 0, 0],
    hemiDir: [0, 1, 0],
    dirs: [],
    points: [],
    spots: [],
    shadow: null,
    fog: null,
    aspect,
    shadowsEnabled,
    shadowType,
  };

  let sceneObj: Scene | null = null;
  if (typeof p.render === "function") {
    const res = p.render({ width, height, aspect, frame: f });
    if (res?.camera instanceof Camera3DBase) st.camera = res.camera;
    if (res?.scene instanceof Object3D) {
      if (res.scene instanceof Scene) sceneObj = res.scene;
      walkImperativeScene(res.scene, st, false);
    }
  } else {
    walkJSX3D(p.children, IDENT_MAT4, st);
  }

  // Camera resolution: explicit/JSX camera -> Transform3D camera -> Step camera -> default PerspectiveCamera
  let cam = st.camera;
  if (!cam && p.camera instanceof Transform3D) {
    const c = new PerspectiveCamera(45, aspect, 0.1, 500);
    c.position.set(p.camera.position[0], p.camera.position[1], p.camera.position[2]);
    c.quaternion.set(p.camera.quaternion[0], p.camera.quaternion[1], p.camera.quaternion[2], p.camera.quaternion[3]);
    cam = c;
  } else if (!cam && stepEval.stepCameraPose) {
    const pose = stepEval.stepCameraPose;
    const c = new PerspectiveCamera(pose.fov, aspect, 0.1, 500);
    c.position.copy(pose.pos);
    c.quaternion.copy(pose.quat);
    cam = c;
  } else if (!cam) {
    const c = new PerspectiveCamera(45, aspect, 0.1, 500);
    c.position.set(0, 0, 5);
    c.lookAt(0, 0, 0);
    cam = c;
  }
  if (p.shake) applyShakeToCamera(cam, p.shake);
  cam.updateProjectionMatrix();
  cam.updateWorldMatrix(true, false);

  const clearColor = parseColorSRGB4(
    p.clearColor ?? p.background ?? p.bg ?? sceneObj?.background,
    [0, 0, 0, 0],
  );
  const envSpec = p.environment !== undefined ? p.environment : (sceneObj?.environment ?? "room");
  let envPreset = 1;
  let envMapId = 0;
  if (envSpec === null || envSpec === false || envSpec === "none") envPreset = 0;
  else if (envSpec === "studio") envPreset = 2;
  else if (envSpec === "room") envPreset = 1;
  else if (envSpec && envSpec.__amAsset === "hdri") { envPreset = 3; envMapId = envSpec.id; }

  let fog = st.fog;
  if (!fog && (p.fog || sceneObj?.fog)) {
    const fg = p.fog || sceneObj?.fog;
    if (fg instanceof FogExp2Class || fg.density !== undefined) {
      fog = { mode: 2, color: parseColorLinear(fg.color, [0, 0, 0]), near: 0, far: 0, density: fg.density ?? 0.02 };
    } else {
      fog = { mode: 1, color: parseColorLinear(fg.color, [0, 0, 0]), near: fg.near ?? 1, far: fg.far ?? 100, density: 0 };
    }
  }

  // Flat zero-copy header (22 floats) & camera (38 floats) buffers.
  const hdr = new Float32Array(22);
  hdr[0] = p.msaa ?? 4;
  hdr[1] = clearColor[0]; hdr[2] = clearColor[1]; hdr[3] = clearColor[2]; hdr[4] = clearColor[3];
  hdr[5] = resolveToneMapping(p.toneMapping ?? NeutralToneMapping);
  hdr[6] = p.toneMappingExposure ?? 1.0;
  hdr[7] = envPreset;
  hdr[8] = envMapId;
  hdr[9] = p.environmentIntensity ?? sceneObj?.environmentIntensity ?? 1.0;
  hdr[10] = p.environmentRotation ?? sceneObj?.environmentRotation ?? 0.0;
  hdr[11] = p.envBackground ? 1 : 0;
  hdr[12] = p.backgroundBlurriness ?? sceneObj?.backgroundBlurriness ?? 0.0;
  if (fog) {
    hdr[13] = fog.mode;
    hdr[14] = fog.color[0]; hdr[15] = fog.color[1]; hdr[16] = fog.color[2];
    hdr[17] = fog.near; hdr[18] = fog.far; hdr[19] = fog.density;
  }
  hdr[20] = p.supersample ?? 1;
  hdr[21] = p.sharpen ?? 0;

  const camBuf = new Float32Array(38);
  camBuf.set(cam.matrixWorldInverse.elements, 0);
  camBuf.set(cam.projectionMatrix.elements, 16);
  const camWorldPos = _walkV0.setFromMatrixPosition(cam.matrixWorld);
  camBuf[32] = camWorldPos.x; camBuf[33] = camWorldPos.y; camBuf[34] = camWorldPos.z;
  camBuf[35] = cam.near; camBuf[36] = cam.far; camBuf[37] = 1;

  const scene3d = {
    hdr,
    cam: camBuf,
    lights: {
      ambient: st.ambient,
      hemiSky: st.hemiSky,
      hemiGround: st.hemiGround,
      hemiDir: st.hemiDir,
      dirs: st.dirs,
      points: st.points,
      spots: st.spots,
      shadow: st.shadow,
    },
    draws: st.draws,
  };
  return { scene3d, cam, stepEval, renderTextures: st.renderTextures };
}

function renderHardwareScene3D(p: any) {
  const f = useFrame();
  const cfg = useVideoConfig();
  const width = typeof p.width === "number" ? p.width : cfg.width;
  const height = typeof p.height === "number" ? p.height : cfg.height;
  const aspect = width / Math.max(height, 1);
  const perspective = typeof p.perspective === "number" && p.perspective > 0 ? p.perspective : 1000;
  const defaultStepDur = typeof p.stepDuration === "number" && p.stepDuration > 0 ? p.stepDuration : 60;
  const defaultTransDur = typeof p.transitionDuration === "number" && p.transitionDuration >= 0 ? p.transitionDuration : 20;
  const defaultEase = p.easing ?? Easing.inOut(Easing.cubic);
  const layoutProps = stripKeys(p, SCENE3D_STRIP);

  // Lazy evaluation path: when no child can emit <RenderTexture>, <Element3D>,
  // or read useScene3D(), defer 3D scene construction into __scene3dEval so
  // Pass-1 audio pruning skips 3D JS completely and Pass-2 prefetch workers
  // evaluate 3D in parallel without duplicating work on the GPU thread.
  const canLazy = (typeof p.render === "function" && !hasNonEmptyChildren(p.children)) || !hasEagerScene3DChild(p.children);
  if (canLazy) {
    return jsx("__Canvas3D", {
      ...layoutProps,
      __scene3dEval: () =>
        buildHardwareScene3DPacket(
          p, f, width, height, aspect, defaultStepDur, defaultTransDur, defaultEase,
        ).scene3d,
    }, p.key);
  }

  const { scene3d, cam, stepEval, renderTextures } = buildHardwareScene3DPacket(
    p, f, width, height, aspect, defaultStepDur, defaultTransDur, defaultEase,
  );

  const ctxVal: ThreeContextValue = {
    perspective,
    camera: cam,
    cameraTransform: Transform3D.fromMatrix4(cam.matrixWorld),
    steps: stepEval.steps,
    activeStep: stepEval.activeStep,
    activeStepIndex: stepEval.activeStepIndex,
    transitionProgress: stepEval.transitionProgress,
    frame: f.exact,
    projectToScreen: (worldPos: Vec3Like) => projectToScreen(worldPos, cam!, { width, height }),
  };

  return jsx(ThreeContext.Provider, {
    value: ctxVal,
    children: jsx("__Canvas3D", {
      ...layoutProps,
      __scene3d: scene3d,
      children: renderTextures.length > 0 ? renderTextures : undefined,
    }, p.key),
  });
}

function renderProjectedScene25D(p: any) {
  const f = useFrame();
  const cfg = useVideoConfig();
  const width = typeof p.width === "number" ? p.width : cfg.width;
  const height = typeof p.height === "number" ? p.height : cfg.height;
  const aspect = width / Math.max(height, 1);
  const perspective = typeof p.perspective === "number" && p.perspective > 0 ? p.perspective : 1000;
  const defaultStepDur = typeof p.stepDuration === "number" && p.stepDuration > 0 ? p.stepDuration : 60;
  const defaultTransDur = typeof p.transitionDuration === "number" && p.transitionDuration >= 0 ? p.transitionDuration : 20;
  const defaultEase = p.easing ?? Easing.inOut(Easing.cubic);

  const stepEval = collectAndEvaluateSteps(
    p.children, f.exact, defaultStepDur, defaultTransDur, defaultEase, aspect, false,
  );

  let cameraTransform: Transform3D =
    p.camera instanceof Transform3D
      ? p.camera
      : (stepEval.stepCameraTransform ?? Transform3D.identity());

  // Build synchronized PerspectiveCamera matching the 2.5D perspective plane.
  const fovDeg = 2 * Math.atan(height / (2 * perspective)) * RAD2DEG;
  const cam = new PerspectiveCamera(fovDeg, aspect, 1, perspective * 10);
  cam.position.set(cameraTransform.position[0], cameraTransform.position[1], cameraTransform.position[2]);
  cam.quaternion.set(
    cameraTransform.quaternion[0], cameraTransform.quaternion[1],
    cameraTransform.quaternion[2], cameraTransform.quaternion[3],
  );
  if (p.shake) {
    applyShakeToCamera(cam, p.shake);
    cam.updateMatrixWorld(true);
    cameraTransform = Transform3D.fromMatrix4(cam.matrixWorld);
  } else {
    cam.updateMatrixWorld(true);
  }

  const ctxVal: ThreeContextValue = {
    perspective,
    camera: cam,
    cameraTransform,
    steps: stepEval.steps,
    activeStep: stepEval.activeStep,
    activeStepIndex: stepEval.activeStepIndex,
    transitionProgress: stepEval.transitionProgress,
    frame: f.exact,
    projectToScreen: (worldPos: Vec3Like) => projectToScreen(worldPos, cam, { width, height }),
  };

  return jsx(ThreeContext.Provider, {
    value: ctxVal,
    children: jsx(Box, {
      fill: true,
      clip: true,
      ...stripKeys(p, SCENE3D_STRIP),
      children: p.children,
    }),
  }, p.key);
}

export function ThreeCanvas(props: any) {
  const p = props || {};
  if (isHardware3DScene(p)) {
    return renderHardwareScene3D(p);
  }
  return renderProjectedScene25D(p);
}
