declare module "@anonmotion/particles" {
  import type { EasingName } from "@anonmotion/easing";
  import type { MotionTransition } from "@anonmotion/animation";
  import type { BaseElementProps } from "@anonmotion/ui";

  export interface Vec3Object {
    x: number;
    y: number;
    z: number;
  }

  export type Vec3Tuple = readonly [number, number] | readonly [number, number, number];
  export type Vec3Input = Partial<Vec3Object> | Vec3Tuple;
  export type SpawnerShape = "point" | "rect" | "circle" | "ring" | "sphere";
  export type ParticleSortMode = "birth" | "depth" | "none";

  export interface Particle {
    readonly id: string;
    readonly index: number;
    readonly seed: number;
    readonly birthFrame: number;
    readonly age: number;
    readonly progress: number;
    readonly lifespan: number;
    readonly spawnerId: string;
    readonly variantIndex: number;
    position: Vec3Object;
    velocity: Vec3Object;
    acceleration: Vec3Object;
    scale: number;
    rotation: number;
    rotateX: number;
    rotateY: number;
    opacity: number;
  }

  export interface ParticleSimulationContext {
    readonly frame: number;
    readonly fps: number;
  }

  export type ParticleBehaviorHandler = (
    particle: Particle,
    age: number,
    ctx: ParticleSimulationContext,
  ) => void;

  export interface BehaviorConfig {
    id?: string;
    handler: ParticleBehaviorHandler;
  }

  export interface GravityOptions {
    x?: number;
    y?: number;
    z?: number;
    varianceX?: number;
    varianceY?: number;
    varianceZ?: number;
  }

  export interface WiggleOptions {
    magnitude: number;
    frequency?: number;
    variance?: number;
    z?: boolean;
  }

  export interface SpinOptions {
    x?: number;
    y?: number;
    z?: number;
    varianceX?: number;
    varianceY?: number;
    varianceZ?: number;
  }

  export interface ScaleOverLifeOptions {
    start?: number;
    end?: number;
    values?: readonly number[];
    startVariance?: number;
    endVariance?: number;
    easing?: EasingName;
    ease?: EasingName;
  }

  export interface OpacityOverLifeOptions {
    values: readonly number[];
    startVariance?: number;
    endVariance?: number;
    easing?: EasingName;
    ease?: EasingName;
  }

  export interface SpawnerVelocityConfig {
    x?: number;
    y?: number;
    z?: number;
    varianceX?: number;
    varianceY?: number;
    varianceZ?: number;
    /** Polar cone angle in degrees (0 = +X, -90 = up, 90 = down). */
    angle?: number;
    /** Angular spread in degrees centered around `angle` (360 = full circle). */
    spread?: number;
    /** Speed along `angle ± spread/2` in px/frame. */
    speed?: number;
    speedVariance?: number;
    /** Radial speed outward from the spawner center in px/frame. */
    radial?: number;
    radialVariance?: number;
  }

  export interface SpawnerAreaConfig {
    width?: number;
    height?: number;
    depth?: number;
  }

  export interface SpawnerConfig {
    id?: string;
    /** Particles emitted per frame. Defaults to `1` when neither `rate` nor `burst` is set. */
    rate?: number;
    /** Particles emitted instantaneously at spawner frame 0. */
    burst?: number;
    /** Maximum simultaneously active particles kept from this spawner. */
    max?: number;
    /** Pre-warm offset in frames so frame 0 renders as if already running for `startFrame` frames. */
    startFrame?: number;
    /** Delay in frames before this spawner starts emitting. */
    delay?: number;
    /** Optional emission window in frames; already-born particles finish their lifespan naturally. */
    duration?: number;
    /** Emitter center position `{ x?, y?, z? }` or `[x, y, z?]`. */
    position?: Vec3Input;
    /** Emission volume shape (`"point" | "rect" | "circle" | "ring" | "sphere"`). */
    shape?: SpawnerShape;
    /** Emission volume dimensions `{ width?, height?, depth? }`. */
    area?: SpawnerAreaConfig;
    /** Initial particle velocity (Cartesian, polar cone, and/or radial). */
    velocity?: SpawnerVelocityConfig;
    /** Particle lifetime in frames (default `60`). */
    lifespan?: number;
    lifespanVariance?: number;
    /** Initial particle scale (default `1`). */
    scale?: number;
    scaleVariance?: number;
    /** Initial 2D rotation in degrees (default `0`). */
    rotation?: number;
    rotationVariance?: number;
    /** Optional deterministic seed namespace. */
    seed?: string | number;
    /** Center each particle element at `(p.position.x, p.position.y)` via `translatePercent: [-50, -50]`. */
    centered?: boolean;
    /** Per-particle lifecycle `StaggeredMotion` transition driven by particle age. */
    transition?: MotionTransition;
    /** Scoped behaviors that apply only to particles from this spawner. */
    behaviors?: readonly (BehaviorConfig | ParticleBehaviorHandler)[];
    /** Single visual element, multiple variant elements, or a `(particle: Particle) => any` render function. */
    children?: any;
    childrenVariants?: readonly any[];
    render?: (particle: Particle) => any;
  }

  export interface SpawnerProps extends Omit<SpawnerConfig, "childrenVariants" | "render"> {
    children?: any | ((particle: Particle) => any);
  }

  export interface BehaviorProps {
    /** Constant acceleration force per frame (`{ x?, y?, z?, variance*? }` or `[x, y, z?]`). */
    gravity?: GravityOptions | Vec3Tuple;
    /** Per-frame velocity damping multiplier (`0.95` = 5% speed loss per frame). */
    drag?: number;
    dragVariance?: number;
    /** Deterministic velocity turbulence (number = magnitude, or `{ magnitude, frequency?, variance?, z? }`). */
    wiggle?: number | WiggleOptions;
    wiggleVariance?: number;
    /** Angular velocity in degrees per frame (number = Z spin, or `{ x?, y?, z?, variance*? }`). */
    spin?: number | SpinOptions;
    /** Scale curve over lifetime: keyframe array `[0, 1, 0]` or `{ start, end, values?, startVariance?, endVariance?, easing? }`. */
    scale?: readonly number[] | ScaleOverLifeOptions;
    scaleStartVariance?: number;
    scaleEndVariance?: number;
    /** Opacity curve over lifetime: keyframe array `[0, 1, 1, 0]` or `{ values, startVariance?, endVariance?, easing? }`. */
    opacity?: readonly number[] | OpacityOverLifeOptions;
    opacityStartVariance?: number;
    opacityEndVariance?: number;
    /** Custom per-step physics/visual behavior handler. */
    handler?: ParticleBehaviorHandler;
  }

  export interface ParticlesProps extends BaseElementProps {
    /** Default pre-warm offset in frames inherited by child `<Spawner>` elements. */
    startFrame?: number;
    /** Override simulation frame (defaults to `useFrame().exact`). */
    frame?: number;
    /** Optional 3D perspective distance in px applied to particles with non-zero Z or 3D rotation. */
    perspective?: number;
    /** Default `centered` mode for child `<Spawner>` elements (default `false`). */
    centered?: boolean;
    /** Painting order: `"birth"` (newest on top, default), `"depth"` (back-to-front by Z), or `"none"`. */
    sortBy?: ParticleSortMode;
    /** Wrap output in a full-bleed `<Box>` container (default `true`). Pass `false` inside `<Scene3D>`. */
    container?: boolean;
    /** Optional custom wrapper renderer per active particle (e.g. `<Object3D>` inside `<Scene3D>`). */
    renderParticle?: (particle: Particle, child: any) => any;
  }

  export interface SimulationOptions {
    frame: number;
    fps?: number;
    spawners: readonly SpawnerConfig[];
    behaviors?: readonly (BehaviorConfig | ParticleBehaviorHandler)[];
    sortBy?: ParticleSortMode;
  }

  /** Standard Euler integration step (`velocity += acceleration; position += velocity; acceleration = 0`). */
  export const movement: ParticleBehaviorHandler;
  export function createGravity(force: GravityOptions | Vec3Tuple): ParticleBehaviorHandler;
  export function createDrag(factor: number, variance?: number): ParticleBehaviorHandler;
  export function createWiggle(magnitude: number, frequency?: number, variance?: number, options?: { z?: boolean }): ParticleBehaviorHandler;
  export function createSpin(spin: number | SpinOptions): ParticleBehaviorHandler;
  export function createScaleOverLife(
    startOrValues: number | readonly number[] | ScaleOverLifeOptions,
    end?: number | ScaleOverLifeOptions,
    startVariance?: number,
    endVariance?: number,
    easing?: EasingName,
  ): ParticleBehaviorHandler;
  export function createOpacityOverLife(
    keyframesOrOpts: readonly number[] | OpacityOverLifeOptions,
    startVariance?: number,
    endVariance?: number,
    easing?: EasingName,
  ): ParticleBehaviorHandler;
  export function getBehaviorHandlersFromProps(props: BehaviorProps): ParticleBehaviorHandler[];

  /** Deterministically simulate all active particles at `options.frame` with O(1) closed-form fast path when possible. */
  export function simulateParticles(options: SimulationOptions): Particle[];

  export function Particles(props: ParticlesProps): any;
  export function Spawner(props: SpawnerProps): any;
  export function Behavior(props: BehaviorProps): any;
}
declare module "anonmotion/particles" { export * from "@anonmotion/particles"; }
declare module "anon:particles" { export * from "@anonmotion/particles"; }
