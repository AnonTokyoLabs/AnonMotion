declare module "@anonmotion/three" {
  import type { BaseElementProps, EasingName, GifHandle, ImageHandle, StyleProps, VideoHandle } from "anonmotion";
  import type {
    Material3DShaderDescriptor, Surface3DContext, Vec2, Vec3 as ShaderVec3, Vec4, Vertex3DContext,
  } from "@anonmotion/shader";

  export type Vec3 = [number, number, number];
  export type Quat = [number, number, number, number];
  export type Vec2Like = [number, number] | { x: number; y: number };
  export type Vec3Like = [number, number, number] | { x: number; y: number; z: number };
  export type QuatLike = Quat | { x: number; y: number; z: number; w: number };
  export type ColorRepresentation = Color | string | number | [number, number, number];
  export type EulerOrder = "XYZ" | "YXZ" | "ZXY" | "ZYX" | "YZX" | "XZY";

  // ---------- Constants (Three.js Standard) ----------
  export const DEG2RAD: number;
  export const RAD2DEG: number;
  export const FrontSide: number;
  export const BackSide: number;
  export const DoubleSide: number;
  export const NormalBlending: number;
  export const AdditiveBlending: number;
  export const MultiplyBlending: number;
  export const ClampToEdgeWrapping: number;
  export const RepeatWrapping: number;
  export const MirroredRepeatWrapping: number;
  export const LinearFilter: number;
  export const NearestFilter: number;
  export const NoToneMapping: number;
  export const NeutralToneMapping: number;
  export const ACESFilmicToneMapping: number;
  export const AgXToneMapping: number;
  export const SRGBColorSpace: string;
  export const LinearSRGBColorSpace: string;
  export const PCFSoftShadowMap: "pcf";
  export const VSMShadowMap: "vsm";

  export const MathUtils: {
    readonly DEG2RAD: number;
    readonly RAD2DEG: number;
    clamp(v: number, min: number, max: number): number;
    lerp(x: number, y: number, t: number): number;
    inverseLerp(x: number, y: number, value: number): number;
    damp(x: number, y: number, lambda: number, dt: number): number;
    smoothstep(x: number, min: number, max: number): number;
    degToRad(deg: number): number;
    radToDeg(rad: number): number;
    euclideanModulo(n: number, m: number): number;
    mapLinear(x: number, a1: number, a2: number, b1: number, b2: number): number;
  };

  // ---------- Math & Curves ----------
  export class Vector2 {
    x: number; y: number;
    constructor(x?: number, y?: number);
    set(x: number, y: number): this;
    setScalar(s: number): this;
    copy(v: { x: number; y: number }): this;
    clone(): Vector2;
    add(v: { x: number; y: number }): this;
    sub(v: { x: number; y: number }): this;
    multiplyScalar(s: number): this;
    dot(v: { x: number; y: number }): number;
    length(): number;
    lengthSq(): number;
    normalize(): this;
    distanceTo(v: { x: number; y: number }): number;
    lerp(v: { x: number; y: number }, alpha: number): this;
    fromArray(a: ArrayLike<number>, offset?: number): this;
    toArray(out?: number[], offset?: number): number[];
  }

  export class Vector3 {
    x: number; y: number; z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    setScalar(s: number): this;
    copy(v: { x: number; y: number; z: number }): this;
    clone(): Vector3;
    add(v: { x: number; y: number; z: number }): this;
    addVectors(a: Vector3, b: Vector3): this;
    addScaledVector(v: { x: number; y: number; z: number }, s: number): this;
    sub(v: { x: number; y: number; z: number }): this;
    subVectors(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): this;
    multiply(v: { x: number; y: number; z: number }): this;
    multiplyScalar(s: number): this;
    divideScalar(s: number): this;
    negate(): this;
    dot(v: { x: number; y: number; z: number }): number;
    cross(v: { x: number; y: number; z: number }): this;
    crossVectors(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): this;
    length(): number;
    lengthSq(): number;
    normalize(): this;
    distanceTo(v: { x: number; y: number; z: number }): number;
    distanceToSquared(v: { x: number; y: number; z: number }): number;
    lerp(v: { x: number; y: number; z: number }, alpha: number): this;
    lerpVectors(v1: Vector3, v2: Vector3, alpha: number): this;
    applyQuaternion(q: Quaternion): this;
    applyAxisAngle(axis: Vector3, angle: number): this;
    applyMatrix4(m: Matrix4): this;
    transformDirection(m: Matrix4): this;
    setFromMatrixPosition(m: Matrix4): this;
    setFromSphericalCoords(radius: number, phi: number, theta: number): this;
    fromArray(a: ArrayLike<number>, offset?: number): this;
    toArray(out?: number[], offset?: number): number[];
  }

  export class Vector4 {
    x: number; y: number; z: number; w: number;
    constructor(x?: number, y?: number, z?: number, w?: number);
    set(x: number, y: number, z: number, w: number): this;
    copy(v: Vector4): this;
    clone(): Vector4;
    applyMatrix4(m: Matrix4): this;
  }

  export class Euler {
    x: number; y: number; z: number; order: EulerOrder;
    constructor(x?: number, y?: number, z?: number, order?: EulerOrder);
    set(x: number, y: number, z: number, order?: EulerOrder): this;
    copy(e: Euler): this;
    clone(): Euler;
    setFromRotationMatrix(m: Matrix4, order?: EulerOrder): this;
    setFromQuaternion(q: Quaternion, order?: EulerOrder): this;
  }

  export class Quaternion {
    x: number; y: number; z: number; w: number;
    constructor(x?: number, y?: number, z?: number, w?: number);
    set(x: number, y: number, z: number, w: number): this;
    copy(q: Quaternion): this;
    clone(): Quaternion;
    identity(): this;
    setFromEuler(euler: Euler): this;
    setFromAxisAngle(axis: { x: number; y: number; z: number }, angle: number): this;
    setFromUnitVectors(from: Vector3, to: Vector3): this;
    setFromRotationMatrix(m: Matrix4): this;
    multiply(q: Quaternion): this;
    premultiply(q: Quaternion): this;
    multiplyQuaternions(a: Quaternion, b: Quaternion): this;
    invert(): this;
    normalize(): this;
    slerp(qb: Quaternion, t: number): this;
    slerpQuaternions(qa: Quaternion, qb: Quaternion, t: number): this;
    fromArray(a: ArrayLike<number>, offset?: number): this;
    toArray(out?: number[], offset?: number): number[];
  }

  export class Matrix4 {
    elements: Float32Array;
    constructor();
    identity(): this;
    set(...n: number[]): this;
    copy(m: Matrix4): this;
    clone(): Matrix4;
    multiply(m: Matrix4): this;
    premultiply(m: Matrix4): this;
    multiplyMatrices(a: Matrix4, b: Matrix4): this;
    makeTranslation(x: number, y: number, z: number): this;
    makeRotationX(theta: number): this;
    makeRotationY(theta: number): this;
    makeRotationZ(theta: number): this;
    makeRotationAxis(axis: Vector3, angle: number): this;
    makeScale(x: number, y: number, z: number): this;
    makeRotationFromQuaternion(q: Quaternion): this;
    makeRotationFromEuler(e: Euler): this;
    compose(pos: Vector3, quat: Quaternion, scale: Vector3): this;
    decompose(pos: Vector3, quat: Quaternion, scale: Vector3): this;
    setPosition(x: number | Vector3, y?: number, z?: number): this;
    lookAt(eye: Vector3, target: Vector3, up: Vector3): this;
    makePerspective(left: number, right: number, top: number, bottom: number, near: number, far: number): this;
    makeOrthographic(left: number, right: number, top: number, bottom: number, near: number, far: number): this;
    invert(): this;
    fromArray(a: ArrayLike<number>, offset?: number): this;
    toArray(out?: number[] | Float32Array, offset?: number): number[] | Float32Array;
  }

  export class Color {
    r: number; g: number; b: number;
    constructor(r?: ColorRepresentation, g?: number, b?: number);
    set(v: ColorRepresentation): this;
    setHex(hex: number): this;
    setRGB(r: number, g: number, b: number, colorSpace?: string): this;
    setHSL(h: number, s: number, l: number): this;
    offsetHSL(h: number, s: number, l: number): this;
    setStyle(style: string): this;
    convertSRGBToLinear(): this;
    convertLinearToSRGB(): this;
    clone(): Color;
    copy(c: Color): this;
    multiplyScalar(s: number): this;
    lerp(c: Color, alpha: number): this;
    getHex(): number;
    toArray(out?: number[], offset?: number): number[];
  }

  export class Box3 {
    min: Vector3; max: Vector3;
    constructor(min?: Vector3, max?: Vector3);
    makeEmpty(): this;
    expandByPoint(p: Vector3): this;
    setFromObject(object: Object3D): this;
    getCenter(target?: Vector3): Vector3;
    getSize(target?: Vector3): Vector3;
  }

  export class Sphere {
    center: Vector3; radius: number;
    constructor(center?: Vector3, radius?: number);
  }

  export class Curve3 {
    getPoint(t: number, target?: Vector3): Vector3;
    getPointAt(u: number, target?: Vector3): Vector3;
    getTangent(t: number, target?: Vector3): Vector3;
    getTangentAt(u: number, target?: Vector3): Vector3;
    getLength(): number;
    getPoints(divisions?: number): Vector3[];
  }
  export class LineCurve3 extends Curve3 { constructor(v1: Vec3Like, v2: Vec3Like); }
  export class CubicBezierCurve3 extends Curve3 { constructor(v0: Vec3Like, v1: Vec3Like, v2: Vec3Like, v3: Vec3Like); }
  export class CatmullRomCurve3 extends Curve3 { constructor(points?: Vec3Like[], closed?: boolean, curveType?: string, tension?: number); }

  export class SplineCurve {
    points: Vector2[];
    constructor(points?: Vec2Like[]);
    getPoint(t: number, target?: Vector2): Vector2;
    getPoints(divisions?: number): Vector2[];
  }

  export class Shape {
    holes: Shape[];
    constructor(points?: Vec2Like[]);
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number, segs?: number): this;
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number, segs?: number): this;
    absarc(ax: number, ay: number, r: number, startAng: number, endAng: number, ccw?: boolean, segs?: number): this;
    absellipse(ax: number, ay: number, xRadius: number, yRadius: number, startAng: number, endAng: number, ccw?: boolean, rotation?: number): this;
    closePath(): this;
    getPoints(divisions?: number): Vector2[];
  }

  // ---------- Immutable Spatial Transform ----------
  export interface Transform3DSpec {
    position?: Vec3;
    rotation?: Vec3;     // radians
    quaternion?: Quat;
    scale?: number | Vec3;
    lookAt?: Vec3;
    up?: Vec3;
  }

  export class Transform3D {
    readonly position: Vec3;
    readonly quaternion: Quat;
    readonly scaling: Vec3;
    constructor(position?: Vec3, quaternion?: Quat, scaling?: Vec3);
    static identity(): Transform3D;
    static from(spec?: Transform3DSpec | Transform3D): Transform3D;
    static fromMatrix4(m: Matrix4): Transform3D;
    static fromObject3D(obj: Object3D): Transform3D;
    translate(x: number, y?: number, z?: number): Transform3D;
    rotateX(deg: number): Transform3D;
    rotateY(deg: number): Transform3D;
    rotateZ(deg: number): Transform3D;
    scale(sx: number, sy?: number, sz?: number): Transform3D;
    lookAt(target: Vec3, up?: Vec3): Transform3D;
    multiply(other: Transform3D): Transform3D;
    invert(): Transform3D;
    lerp(target: Transform3D, alpha: number): Transform3D;
    apply(point: Vec3): Vec3;
    applyDirection(v: Vec3): Vec3;
    basis(): { U: Vec3; V: Vec3; N: Vec3 };
    toEuler(): Vec3;
    toMatrix4(target?: Matrix4): Matrix4;
    toProps(opts?: { perspective?: number; backfaceHidden?: boolean }): StyleProps;
  }

  export function interpolateTransform(
    value: number,
    inputRange: number[],
    transforms: readonly Transform3D[],
    options?: { easing?: EasingName }
  ): Transform3D;

  // ---------- Asset Handles & Geometries ----------
  export interface GeometryHandle {
    readonly __amAsset: "geometry";
    readonly id: number;
    readonly vertexCount: number;
    readonly indexCount: number;
  }
  export interface ModelHandle {
    readonly __amAsset: "gltf";
    readonly id: number;
    readonly meshCount: number;
    readonly bounds: { min: Vec3; max: Vec3 };
    readonly animations: readonly string[];
    readonly isRigged: boolean;
  }
  export interface HDRIHandle {
    readonly __amAsset: "hdri";
    readonly id: number;
    readonly width: number;
    readonly height: number;
  }
  export interface GeometryData {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array;
    tangents?: Float32Array;
    indices: Uint32Array;
  }

  export class BufferAttribute {
    array: Float32Array | Uint32Array | Uint16Array;
    itemSize: number;
    count: number;
    needsUpdate: boolean;
    constructor(array: Float32Array | Uint32Array | Uint16Array | number[], itemSize: number);
    getX(i: number): number;
    getY(i: number): number;
    getZ(i: number): number;
    getW(i: number): number;
    setXYZ(i: number, x: number, y: number, z: number): this;
    setXYZW(i: number, x: number, y: number, z: number, w: number): this;
    clone(): BufferAttribute;
  }
  export class Float32BufferAttribute extends BufferAttribute { constructor(array: Float32Array | number[], itemSize: number); }
  export class Uint16BufferAttribute extends BufferAttribute { constructor(array: Uint16Array | number[], itemSize?: number); }
  export class Uint32BufferAttribute extends BufferAttribute { constructor(array: Uint32Array | number[], itemSize?: number); }
  export class InstancedBufferAttribute extends BufferAttribute {}

  export class BufferGeometry {
    attributes: Record<string, BufferAttribute>;
    index: BufferAttribute | null;
    boundingBox: Box3 | null;
    boundingSphere: Sphere | null;
    setAttribute(name: string, attr: BufferAttribute): this;
    getAttribute(name: string): BufferAttribute | undefined;
    setIndex(indices: BufferAttribute | Uint32Array | number[] | null): this;
    applyMatrix4(m: Matrix4): this;
    translate(x: number, y: number, z: number): this;
    rotateX(rad: number): this;
    rotateY(rad: number): this;
    rotateZ(rad: number): this;
    scale(x: number, y: number, z: number): this;
    center(): this;
    computeVertexNormals(): this;
    computeBoundingBox(): Box3;
    computeBoundingSphere(): Sphere;
    clone(): BufferGeometry;
    dispose(): void;
    toGeometryData(): GeometryData;
  }

  export class PlaneGeometry extends BufferGeometry { constructor(w?: number, h?: number, ws?: number, hs?: number); }
  export class BoxGeometry extends BufferGeometry { constructor(w?: number, h?: number, d?: number, ws?: number, hs?: number, ds?: number); }
  export class SphereGeometry extends BufferGeometry { constructor(r?: number, ws?: number, hs?: number, phiStart?: number, phiLen?: number, thetaStart?: number, thetaLen?: number); }
  export class CylinderGeometry extends BufferGeometry { constructor(rt?: number, rb?: number, h?: number, radSeg?: number, hSeg?: number, openEnded?: boolean); }
  export class ConeGeometry extends CylinderGeometry { constructor(r?: number, h?: number, radSeg?: number, hSeg?: number, openEnded?: boolean); }
  export class TorusGeometry extends BufferGeometry { constructor(r?: number, tube?: number, radSeg?: number, tubSeg?: number, arc?: number); }
  export class TorusKnotGeometry extends BufferGeometry { constructor(r?: number, tube?: number, tubSeg?: number, radSeg?: number, p?: number, q?: number); }
  export class CircleGeometry extends BufferGeometry { constructor(r?: number, seg?: number); }
  export class RingGeometry extends BufferGeometry { constructor(innerR?: number, outerR?: number, thetaSeg?: number, phiSeg?: number); }
  export class CapsuleGeometry extends BufferGeometry { constructor(r?: number, len?: number, capSeg?: number, radSeg?: number); }
  export class IcosahedronGeometry extends BufferGeometry { constructor(r?: number, detail?: number); }
  export class OctahedronGeometry extends BufferGeometry { constructor(r?: number, detail?: number); }
  export class TetrahedronGeometry extends BufferGeometry { constructor(r?: number, detail?: number); }
  export class DodecahedronGeometry extends BufferGeometry { constructor(r?: number, detail?: number); }
  export class LatheGeometry extends BufferGeometry { constructor(points: Vec2Like[], seg?: number); }
  export class TubeGeometry extends BufferGeometry { constructor(curve: Curve3 | Vec3Like[], tubSeg?: number, radius?: number, radSeg?: number, closed?: boolean); }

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
  export class ExtrudeGeometry extends BufferGeometry { constructor(shape: Shape | Vec2Like[], opts?: ExtrudeGeometryOptions); }

  export function mergeGeometries(geos: BufferGeometry[]): BufferGeometry;
  export function composeInstanceMatrices(
    positions: Float32Array,
    rotations?: Float32Array | null,
    scales?: Float32Array | null,
    out?: Float32Array,
  ): Float32Array;

  // ---------- Textures & Materials ----------
  export type TextureSource3D = Texture | ImageHandle | GifHandle | VideoHandle;

  export class Texture {
    image: any;
    wrapS: number;
    wrapT: number;
    repeat: Vector2;
    offset: Vector2;
    center: Vector2;
    rotation: number;
    flipY: boolean;
    colorSpace: string;
    magFilter: number;
    minFilter: number;
    anisotropy: number;
    needsUpdate: boolean;
    constructor(image?: any);
    sample(uv: Vec2): Vec4;
    sampleRaw(uv: Vec2): Vec4;
    at(px: Vec2): Vec4;
    readonly size: Vec2;
    dispose(): void;
  }
  export class CanvasTexture extends Texture { constructor(canvas: any); }
  export class ImageTexture extends Texture { constructor(imageHandle: ImageHandle); }

  export interface Material3D {
    type?: "basic" | "standard" | "physical" | "toon";
    color?: ColorRepresentation;
    emissive?: ColorRepresentation;
    emissiveIntensity?: number;
    specular?: ColorRepresentation;
    shininess?: number;
    gradientMap?: TextureSource3D;
    toonMap?: TextureSource3D;
    sphereMap?: TextureSource3D;
    matcap?: TextureSource3D;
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
    map?: TextureSource3D;
    normalMap?: TextureSource3D;
    roughnessMap?: TextureSource3D;
    metalnessMap?: TextureSource3D;
    emissiveMap?: TextureSource3D;
    aoMap?: TextureSource3D;
    alphaMap?: TextureSource3D;
  }

  export class Material {
    type: string;
    color: Color;
    emissive: Color;
    emissiveIntensity: number;
    roughness: number;
    metalness: number;
    clearcoat: number;
    clearcoatRoughness: number;
    transmission: number;
    ior: number;
    opacity: number;
    transparent: boolean;
    alphaTest: number;
    side: number;
    blending: number;
    depthWrite: boolean;
    depthTest: boolean;
    fog: boolean;
    needsUpdate: boolean;
    map: TextureSource3D | null;
    normalMap: TextureSource3D | null;
    roughnessMap: TextureSource3D | null;
    metalnessMap: TextureSource3D | null;
    emissiveMap: TextureSource3D | null;
    aoMap: TextureSource3D | null;
    alphaMap: TextureSource3D | null;
    constructor(params?: Material3D);
    setValues(params: Material3D): this;
    clone(): this;
    dispose(): void;
  }

  // ---------- Unified Scene Graph Base ----------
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

  export class Object3D {
    name: string;
    parent: Object3D | null;
    children: Object3D[];
    position: Vector3;
    rotation: Euler;
    quaternion: Quaternion;
    scale: Vector3;
    up: Vector3;
    matrix: Matrix4;
    matrixWorld: Matrix4;
    visible: boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    frustumCulled: boolean;
    userData: Record<string, any>;
    add(...objs: Object3D[]): this;
    remove(...objs: Object3D[]): this;
    clear(): this;
    traverse(callback: (object: Object3D) => void): void;
    getObjectByName(name: string): Object3D | undefined;
    clone(recursive?: boolean): this;
    rotateX(rad: number): this;
    rotateY(rad: number): this;
    rotateZ(rad: number): this;
    translateX(distance: number): this;
    translateY(distance: number): this;
    translateZ(distance: number): this;
    lookAt(x: number | Vec3Like, y?: number, z?: number): this;
    getWorldPosition(target: Vector3): Vector3;
    getWorldQuaternion(target: Quaternion): Quaternion;
    getWorldScale(target: Vector3): Vector3;
    getWorldDirection(target: Vector3): Vector3;
    updateMatrix(): void;
    updateMatrixWorld(force?: boolean): void;
  }

  export class Scene extends Object3D {
    background: ColorRepresentation | null;
    fog: Fog | FogExp2 | null;
    environment: HDRIHandle | "room" | "studio" | null;
    environmentIntensity: number;
    environmentRotation: number;
    backgroundBlurriness: number;
  }

  export class Light extends Object3D {
    color: Color;
    intensity: number;
    constructor(color?: ColorRepresentation, intensity?: number);
  }

  export interface LightShadow {
    camera: OrthographicCamera;
    bias: number;
    normalBias: number;
    radius: number;
    mapSize: Vector2;
  }

  export class Camera3DBase extends Object3D {
    matrixWorldInverse: Matrix4;
    projectionMatrix: Matrix4;
    near: number;
    far: number;
    zoom: number;
    applyRoll(rollRad: number): this;
    updateProjectionMatrix(): void;
  }

  // ---------- Cinematography Helpers ----------
  export interface CameraShakeOptions { time?: number; frame?: number; fps?: number; seed?: string | number; amplitude?: number; frequency?: number; rotation?: number; octaves?: number; }
  export interface CameraShakeOffset { positionOffset: Vec3; rotationOffset: Vec3; }
  export interface OrbitCameraOptions { target?: Vec3Like; radius?: number; azimuth?: number; polar?: number; elevation?: number; fov?: number; focalLength?: number; roll?: number; aspect?: number; near?: number; far?: number; shake?: CameraShakeOffset; }
  export interface PathCameraOptions { curve: Curve3 | Vec3Like[]; progress: number; lookAt?: Vec3Like; targetCurve?: Curve3 | Vec3Like[]; lookAhead?: number; up?: Vec3Like; fov?: number; focalLength?: number; roll?: number; aspect?: number; near?: number; far?: number; closed?: boolean; shake?: CameraShakeOffset; }
  export interface ProjectedPoint2D { x: number; y: number; ndcX: number; ndcY: number; depth: number; visible: boolean; }

  export function focalLengthToFov(focalLengthMm: number, filmGaugeMm?: number, aspect?: number): number;
  export function fovToFocalLength(fovDeg: number, filmGaugeMm?: number, aspect?: number): number;
  export function dollyZoomFov(initialFovDeg: number, initialDistance: number, currentDistance: number): number;
  export function cameraShake(opts?: CameraShakeOptions): CameraShakeOffset;
  export function orbitCamera(opts?: OrbitCameraOptions): PerspectiveCamera;
  export function pathCamera(opts: PathCameraOptions): PerspectiveCamera;
  export function interpolateCamera(
    value: number,
    inputRange: number[],
    shots: readonly StepProps[],
    options?: { easing?: EasingName; aspect?: number; near?: number; far?: number; shake?: CameraShakeOffset }
  ): PerspectiveCamera;
  export function projectToScreen(worldPos: Vec3Like, camera: Camera3DBase, viewport: { width: number; height: number }): ProjectedPoint2D;

  // ---------- Dual Class + JSX Nodes (Value + Type merged) ----------
  export interface PerspectiveCamera extends Camera3DBase {
    fov: number;
    aspect: number;
    setFocalLength(mm: number): void;
    getFocalLength(): number;
  }
  export const PerspectiveCamera: {
    new (fov?: number, aspect?: number, near?: number, far?: number): PerspectiveCamera;
    (props: SpatialProps & { makeDefault?: boolean; fov?: number; focalLength?: number; aspect?: number; near?: number; far?: number; zoom?: number; roll?: number; shake?: CameraShakeOffset }): any;
  };

  export interface OrthographicCamera extends Camera3DBase {
    left: number; right: number; top: number; bottom: number;
  }
  export const OrthographicCamera: {
    new (left?: number, right?: number, top?: number, bottom?: number, near?: number, far?: number): OrthographicCamera;
    (props: SpatialProps & { makeDefault?: boolean; left?: number; right?: number; top?: number; bottom?: number; near?: number; far?: number; zoom?: number; roll?: number; shake?: CameraShakeOffset }): any;
  };

  export interface Group extends Object3D {}
  export const Group: {
    new (): Group;
    (props: SpatialProps): any;
  };

  export type MeshMaterial3D = Material | Material3D | Material3DShaderDescriptor;

  export interface Mesh extends Object3D {
    geometry: BufferGeometry | GeometryHandle | GeometryData | null;
    material: MeshMaterial3D;
    morphTargetInfluences: number[];
  }
  export const Mesh: {
    new (geometry?: BufferGeometry | GeometryHandle | GeometryData | null, material?: MeshMaterial3D): Mesh;
    (props: SpatialProps & { geometry?: BufferGeometry | GeometryHandle | GeometryData; material?: MeshMaterial3D }): any;
  };

  // ---------- Three.js Skeletal Animation ----------
  export const LoopOnce: number;
  export const LoopRepeat: number;
  export const LoopPingPong: number;
  export const InterpolateDiscrete: number;
  export const InterpolateLinear: number;
  export const InterpolateSmooth: number;
  export const AttachedBindMode: string;
  export const DetachedBindMode: string;

  export class Bone extends Object3D {
    readonly isBone: true;
    readonly type: "Bone";
  }

  export class Skeleton {
    readonly isSkeleton: true;
    bones: Bone[];
    boneInverses: Matrix4[];
    boneMatrices: Float32Array;
    constructor(bones?: Bone[], boneInverses?: Matrix4[]);
    calculateInverses(): void;
    pose(): void;
    update(): void;
    getBoneByName(name: string): Bone | undefined;
    clone(): Skeleton;
    dispose(): void;
  }

  export interface SkinnedMesh extends Mesh {
    readonly isSkinnedMesh: true;
    bindMode: string;
    bindMatrix: Matrix4;
    bindMatrixInverse: Matrix4;
    skeleton: Skeleton | null;
    bind(skeleton: Skeleton, bindMatrix?: Matrix4): void;
    pose(): void;
    normalizeSkinWeights(): void;
    applyBoneTransform(index: number, vector: Vector3): Vector3;
  }
  export const SkinnedMesh: {
    new (geometry?: BufferGeometry | GeometryHandle | GeometryData | null, material?: MeshMaterial3D): SkinnedMesh;
    (props: SpatialProps & {
      geometry?: BufferGeometry | GeometryHandle | GeometryData;
      material?: MeshMaterial3D;
      skeleton?: Skeleton | null;
      skinIndex?: Uint16Array | Uint32Array | Float32Array | number[];
      skinWeight?: Float32Array | number[];
      boneMatrices?: Float32Array;
      bindMatrix?: Matrix4;
      bindMatrixInverse?: Matrix4;
      cacheKey?: number;
    }): any;
  };

  export class KeyframeTrack {
    name: string;
    times: Float32Array;
    values: Float32Array;
    interpolation: number;
    constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number>, interpolation?: number);
    getValueSize(): number;
    setInterpolation(interp: number): this;
    getInterpolation(): number;
    evaluate(t: number, out?: Float32Array): Float32Array;
    clone(): KeyframeTrack;
  }
  export class VectorKeyframeTrack extends KeyframeTrack {}
  export class QuaternionKeyframeTrack extends KeyframeTrack {}
  export class NumberKeyframeTrack extends KeyframeTrack {}
  export class BooleanKeyframeTrack extends KeyframeTrack {
    constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number | boolean>);
  }

  export class AnimationClip {
    name: string;
    duration: number;
    tracks: KeyframeTrack[];
    constructor(name?: string, duration?: number, tracks?: KeyframeTrack[]);
    resetDuration(): this;
    clone(): AnimationClip;
    static findByName(clips: readonly AnimationClip[], name: string): AnimationClip | null;
  }

  export class AnimationAction {
    readonly mixer: AnimationMixer;
    readonly clip: AnimationClip;
    time: number;
    timeScale: number;
    weight: number;
    loop: number;
    repetitions: number;
    clampWhenFinished: boolean;
    enabled: boolean;
    paused: boolean;
    play(): this;
    stop(): this;
    reset(): this;
    isRunning(): boolean;
    setLoop(mode: number, repetitions: number): this;
    setEffectiveWeight(weight: number): this;
    getEffectiveWeight(): number;
    setEffectiveTimeScale(scale: number): this;
    setDuration(duration: number): this;
  }

  export class AnimationMixer {
    readonly root: Object3D;
    time: number;
    timeScale: number;
    constructor(root: Object3D);
    clipAction(clip: AnimationClip, optionalRoot?: Object3D): AnimationAction;
    existingAction(clip: AnimationClip, optionalRoot?: Object3D): AnimationAction | null;
    stopAllAction(): this;
    setTime(timeInSeconds: number): this;
    update(deltaTime: number): this;
  }

  export interface InstancedMesh extends Object3D {
    geometry: BufferGeometry | GeometryHandle | GeometryData;
    material: MeshMaterial3D;
    count: number;
    instanceMatrix: InstancedBufferAttribute;
    instanceColor: InstancedBufferAttribute | null;
    setMatrixAt(index: number, matrix: Matrix4): void;
    getMatrixAt(index: number, matrix: Matrix4): void;
    setColorAt(index: number, color: ColorRepresentation): void;
    getColorAt(index: number, color: Color): void;
  }
  export const InstancedMesh: {
    new (geometry: BufferGeometry | GeometryHandle | GeometryData, material: MeshMaterial3D, count: number): InstancedMesh;
    (props: SpatialProps & { geometry: BufferGeometry | GeometryHandle | GeometryData; count?: number; matrices: Float32Array | number[]; colors?: Float32Array | number[]; emissives?: Float32Array | number[]; material?: MeshMaterial3D }): any;
  };

  export interface AmbientLight extends Light {}
  export const AmbientLight: {
    new (color?: ColorRepresentation, intensity?: number): AmbientLight;
    (props: { color?: ColorRepresentation; intensity?: number }): any;
  };

  export interface HemisphereLight extends Light { groundColor: Color; }
  export const HemisphereLight: {
    new (color?: ColorRepresentation, groundColor?: ColorRepresentation, intensity?: number): HemisphereLight;
    (props: { color?: ColorRepresentation; groundColor?: ColorRepresentation; intensity?: number; position?: Vec3Like }): any;
  };

  export interface DirectionalLight extends Light {
    target: Object3D;
    shadow: LightShadow;
  }
  export const DirectionalLight: {
    new (color?: ColorRepresentation, intensity?: number): DirectionalLight;
    (props: {
      color?: ColorRepresentation;
      intensity?: number;
      position?: Vec3Like;
      target?: Vec3Like;
      castShadow?: boolean;
      shadow?: {
        mapSize?: number | [number, number];
        radius?: number;
        bias?: number;
        normalBias?: number;
        camera?: { left?: number; right?: number; top?: number; bottom?: number; near?: number; far?: number };
      };
    }): any;
  };

  export interface PointLight extends Light { distance: number; decay: number; }
  export const PointLight: {
    new (color?: ColorRepresentation, intensity?: number, distance?: number, decay?: number): PointLight;
    (props: { color?: ColorRepresentation; intensity?: number; position?: Vec3Like; distance?: number; decay?: number }): any;
  };

  export interface SpotLight extends Light { target: Object3D; distance: number; angle: number; penumbra: number; decay: number; }
  export const SpotLight: {
    new (color?: ColorRepresentation, intensity?: number, distance?: number, angle?: number, penumbra?: number, decay?: number): SpotLight;
    (props: { color?: ColorRepresentation; intensity?: number; position?: Vec3Like; target?: Vec3Like; distance?: number; angle?: number; penumbra?: number; decay?: number }): any;
  };

  export interface Fog { color: Color; near: number; far: number; }
  export const Fog: {
    new (color?: ColorRepresentation, near?: number, far?: number): Fog;
    (props: { color?: ColorRepresentation; near?: number; far?: number }): any;
  };

  export interface FogExp2 { color: Color; density: number; }
  export const FogExp2: {
    new (color?: ColorRepresentation, density?: number): FogExp2;
    (props: { color?: ColorRepresentation; density?: number }): any;
  };

  export interface MeshBasicMaterial extends Material {}
  export const MeshBasicMaterial: { new (p?: Material3D): MeshBasicMaterial; (props: Material3D & { attach?: string; children?: any }): any; };
  export interface MeshStandardMaterial extends Material {}
  export const MeshStandardMaterial: { new (p?: Material3D): MeshStandardMaterial; (props: Material3D & { attach?: string; children?: any }): any; };
  export interface MeshPhysicalMaterial extends Material {}
  export const MeshPhysicalMaterial: { new (p?: Material3D): MeshPhysicalMaterial; (props: Material3D & { attach?: string; children?: any }): any; };
  export interface MeshToonMaterial extends Material {
    readonly isMeshToonMaterial: true;
    gradientMap: TextureSource3D | null;
    sphereMap: TextureSource3D | null;
    specular: Color;
    shininess: number;
  }
  export const MeshToonMaterial: { new (p?: Material3D): MeshToonMaterial; (props: Material3D & { attach?: string; children?: any }): any; };
  export interface ShaderMaterialProps extends Material3D {
    displace?: (v: Vertex3DContext) => ShaderVec3;
    surface?: (ctx: Surface3DContext) => Vec4;
    attach?: string;
    children?: any;
  }
  export interface ShaderMaterial extends Material {
    displace?: (v: Vertex3DContext) => ShaderVec3;
    surface?: (ctx: Surface3DContext) => Vec4;
  }
  export const ShaderMaterial: {
    new (p?: Omit<ShaderMaterialProps, "attach" | "children">): ShaderMaterial;
    (props: ShaderMaterialProps): any;
  };

  // ---------- Unified 2.5D + 3D JSX Components ----------
  export function Model(props: SpatialProps & {
    src: ModelHandle;
    animation?: string | number | boolean;
    time?: number;
    loop?: boolean;
    morphWeights?: Float32Array | number[];
    cacheKey?: number;
  }): any;

  export function RenderTexture(props: {
    attach?: string;
    width?: number;
    height?: number;
    wrapS?: number;
    wrapT?: number;
    repeat?: Vec2Like;
    offset?: Vec2Like;
    flipY?: boolean;
    minFilter?: number;
    magFilter?: number;
    children?: any;
  }): any;

  export interface Element3DProps extends Omit<BaseElementProps, "scale" | "position" | "transform">, SpatialProps {
    centered?: boolean;
    backfaceHidden?: boolean;
    pixelsPerUnit?: number;
  }
  export function Element3D(props: Element3DProps): any;

  export interface StepProps extends SpatialProps {
    id?: string;
    duration?: number;
    transitionDuration?: number;
    easing?: EasingName;
    fov?: number;
    focalLength?: number;
    roll?: number;
    cameraOffset?: number;
    centered?: boolean;
  }
  export function Step(props: StepProps): any;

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

  export interface ThreeCanvasProps extends BaseElementProps {
    // 2.5D pixel camera & Step choreography
    perspective?: number;
    stepDuration?: number;
    transitionDuration?: number;
    easing?: EasingName;
    shake?: CameraShakeOffset;
    // Hardware 3D pipeline configuration
    msaa?: number;
    /** Internal 3D render scale in `[1..2]` downsampled to output via GPU Mitchell-Netravali (B=1/3, C=1/3) cubic filter (e.g. `2` + `msaa={4}` = 16x effective AA at 1080p). */
    supersample?: number;
    /** Optional pure-spatial RCAS contrast-adaptive sharpening in `[0..1]` applied after resolve/downsample (zero temporal ghosting). */
    sharpen?: number;
    shadows?: boolean | "pcf" | "vsm";
    toneMapping?: number | "none" | "neutral" | "aces" | "agx";
    toneMappingExposure?: number;
    environment?: "room" | "studio" | "none" | false | null | HDRIHandle;
    environmentIntensity?: number;
    environmentRotation?: number;
    envBackground?: boolean;
    backgroundBlurriness?: number;
    clearColor?: ColorRepresentation;
    fog?: Fog | FogExp2 | null;
    // Manual camera or imperative Three.js render callback
    camera?: Transform3D | Camera3DBase;
    render?: (ctx: { width: number; height: number; aspect: number; frame: any }) => { scene: Object3D; camera: Camera3DBase } | void;
  }

  export function ThreeCanvas(props: ThreeCanvasProps): any;
  export function useThree(): ThreeContextValue;
}
