declare module "@anonmotion/3d" {
  import type { EasingName } from "@anonmotion/easing";
  import type { BaseElementProps, StyleProps } from "@anonmotion/ui";

  export type Vec3 = [number, number, number];
  export type Quat = [number, number, number, number];

  export interface Transform3DSpec {
    position?: Vec3;
    /** Euler angles `[rx, ry, rz]` in degrees (applied in `Rz * Ry * Rx` order). */
    rotation?: Vec3;
    quaternion?: Quat;
    scale?: number | Vec3;
    /** Aim local `-Z` toward target point `[x, y, z]`. */
    lookAt?: Vec3;
    /** Screen-up hint for `lookAt` (default `[0, -1, 0]` in Y-down screen space). */
    up?: Vec3;
  }

  export class Transform3D {
    readonly position: Vec3;
    readonly quaternion: Quat;
    readonly scaling: Vec3;

    constructor(position?: Vec3, quaternion?: Quat, scaling?: Vec3);
    static identity(): Transform3D;
    static from(spec?: Transform3DSpec | Transform3D): Transform3D;

    translate(x: number, y?: number, z?: number): Transform3D;
    rotateX(deg: number): Transform3D;
    rotateY(deg: number): Transform3D;
    rotateZ(deg: number): Transform3D;
    scale(sx: number, sy?: number, sz?: number): Transform3D;
    lookAt(target: Vec3, up?: Vec3): Transform3D;
    multiply(other: Transform3D): Transform3D;
    invert(): Transform3D;
    /** Position/scale LERP + shortest-path quaternion SLERP. */
    lerp(target: Transform3D, alpha: number): Transform3D;
    apply(point: Vec3): Vec3;
    applyDirection(v: Vec3): Vec3;
    basis(): { U: Vec3; V: Vec3; N: Vec3 };
    toEuler(): Vec3;
    toProps(opts?: { perspective?: number; backfaceHidden?: boolean }): StyleProps;
  }

  export function interpolateTransform(
    value: number,
    inputRange: number[],
    transforms: readonly Transform3D[],
    options?: { easing?: EasingName; ease?: EasingName },
  ): Transform3D;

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

  export interface Scene3DProps extends BaseElementProps {
    perspective?: number;
    stepDuration?: number;
    transitionDuration?: number;
    easing?: EasingName;
    ease?: EasingName;
    camera?: Transform3D;
  }

  export interface Object3DProps extends Omit<BaseElementProps, "scale" | "position" | "transform">, Transform3DSpec {
    transform?: Transform3D;
    centered?: boolean;
    backfaceHidden?: boolean;
  }

  export interface StepProps extends Object3DProps {
    id?: string;
    duration?: number;
    transitionDuration?: number;
    easing?: EasingName;
    ease?: EasingName;
  }

  export function Scene3D(props: Scene3DProps): any;
  export function Step(props: StepProps): any;
  export function Object3D(props: Object3DProps): any;
  export function useScene3D(): Scene3DContextValue;
}

declare module "anonmotion/3d" { export * from "@anonmotion/3d"; }
declare module "anon:3d" { export * from "@anonmotion/3d"; }
