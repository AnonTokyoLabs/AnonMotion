// Deterministic declarative particle system
// ("@anonmotion/particles", "anonmotion/particles", "anon:particles").
import { Fragment, useFrame, useVideoConfig } from "./core";
import { interpolate } from "./animation";
import { StaggeredMotion } from "./motion";
import { resolveEasing } from "./easing";
import { Box } from "./ui";
import { jsx } from "./jsx-runtime";

const DEG2RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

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
  easing?: any;
  ease?: any;
}

export interface OpacityOverLifeOptions {
  values: readonly number[];
  startVariance?: number;
  endVariance?: number;
  easing?: any;
  ease?: any;
}

export interface SpawnerVelocityConfig {
  x?: number;
  y?: number;
  z?: number;
  varianceX?: number;
  varianceY?: number;
  varianceZ?: number;
  /** Cone/polar emission angle in degrees (0 = +X, -90 = up, 90 = down). */
  angle?: number;
  /** Cone spread angle in degrees around `angle` (360 = full circle). */
  spread?: number;
  /** Speed magnitude along `angle ± spread/2` in px/frame. */
  speed?: number;
  speedVariance?: number;
  /** Radial speed outward from spawner center in px/frame. */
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
  rate?: number;
  burst?: number;
  max?: number;
  startFrame?: number;
  delay?: number;
  duration?: number;
  position?: Vec3Input;
  shape?: SpawnerShape;
  area?: SpawnerAreaConfig;
  velocity?: SpawnerVelocityConfig;
  lifespan?: number;
  lifespanVariance?: number;
  scale?: number;
  scaleVariance?: number;
  rotation?: number;
  rotationVariance?: number;
  seed?: string | number;
  centered?: boolean;
  transition?: any;
  behaviors?: readonly (BehaviorConfig | ParticleBehaviorHandler)[];
  children?: any;
  childrenVariants?: readonly any[];
  render?: (particle: Particle) => any;
}

export interface SimulationOptions {
  frame: number;
  fps?: number;
  spawners: readonly SpawnerConfig[];
  behaviors?: readonly (BehaviorConfig | ParticleBehaviorHandler)[];
  sortBy?: ParticleSortMode;
}

// --- Pure-JS deterministic 32-bit hashing (zero mutable state, worker-safe) ---

function hashStr32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mix32(a: number, b: number): number {
  let x = ((a | 0) ^ Math.imul((b | 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function hash01(seedInt: number, channel: number): number {
  return mix32(seedInt, channel) / 4294967296;
}

function hashSigned(seedInt: number, channel: number): number {
  return hash01(seedInt, channel) * 2 - 1;
}

function hashStep01(seedInt: number, step: number, channel: number): number {
  let x = ((seedInt | 0) ^ Math.imul(step | 0, 0x9e3779b1) ^ Math.imul(channel | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function getParticleSeedInt(p: Particle): number {
  const internal = (p as any).__seedInt;
  if (typeof internal === "number") return internal;
  return mix32((p.seed * 4294967296) >>> 0, p.index + 1);
}

function getParticleBaseScale(p: Particle): number {
  const bs = (p as any).__baseScale;
  return typeof bs === "number" ? bs : 1;
}

function parseVec3(input?: Vec3Input): Vec3Object {
  if (!input) return { x: 0, y: 0, z: 0 };
  if (Array.isArray(input)) {
    return {
      x: Number(input[0]) || 0,
      y: Number(input[1]) || 0,
      z: Number(input[2]) || 0,
    };
  }
  const o = input as Partial<Vec3Object>;
  return {
    x: Number(o.x) || 0,
    y: Number(o.y) || 0,
    z: Number(o.z) || 0,
  };
}

// --- Internal behavior metadata for O(1) closed-form physics fast path ---

type BehaviorMeta =
  | { kind: "gravity"; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  | { kind: "drag"; factor: number; variance: number }
  | { kind: "wiggle"; magnitude: number; frequency: number; variance: number; z: boolean }
  | { kind: "spin"; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  | { kind: "scale"; values: number[]; startVar: number; endVar: number; easeFn: ((t: number) => number) | null }
  | { kind: "opacity"; values: number[]; startVar: number; endVar: number; easeFn: ((t: number) => number) | null };

function tagBehavior(fn: ParticleBehaviorHandler, meta: BehaviorMeta): ParticleBehaviorHandler {
  (fn as any).__amMeta = meta;
  return fn;
}

function getBehaviorMeta(fn: ParticleBehaviorHandler): BehaviorMeta | null {
  return (fn as any).__amMeta || null;
}

function evalCurve(
  values: readonly number[],
  t: number,
  easeFn: ((v: number) => number) | null,
  startOffset: number,
  endOffset: number,
): number {
  const n = values.length;
  if (n === 0) return 1;
  const p = easeFn ? easeFn(clamp01(t)) : clamp01(t);
  if (n === 1) return values[0] + startOffset;
  if (n === 2) {
    const a = values[0] + startOffset;
    const b = values[1] + endOffset;
    return a + (b - a) * p;
  }
  if (startOffset === 0 && endOffset === 0) {
    return interpolate(p, [0, 1], values as number[]);
  }
  const adjusted = values.slice();
  adjusted[0] += startOffset;
  adjusted[n - 1] += endOffset;
  return interpolate(p, [0, 1], adjusted);
}

// --- Public Behavior Factories ---

/** Standard Euler integration step: velocity += acceleration; position += velocity; acceleration = 0. */
export const movement: ParticleBehaviorHandler = (p) => {
  p.velocity.x += p.acceleration.x;
  p.velocity.y += p.acceleration.y;
  p.velocity.z += p.acceleration.z;
  p.position.x += p.velocity.x;
  p.position.y += p.velocity.y;
  p.position.z += p.velocity.z;
  p.acceleration.x = 0;
  p.acceleration.y = 0;
  p.acceleration.z = 0;
};

export function createGravity(force: GravityOptions | Vec3Tuple): ParticleBehaviorHandler {
  let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
  if (Array.isArray(force)) {
    x = Number(force[0]) || 0;
    y = Number(force[1]) || 0;
    z = Number(force[2]) || 0;
  } else if (force) {
    const f = force as GravityOptions;
    x = Number(f.x) || 0;
    y = Number(f.y) || 0;
    z = Number(f.z) || 0;
    vx = Math.abs(Number(f.varianceX) || 0);
    vy = Math.abs(Number(f.varianceY) || 0);
    vz = Math.abs(Number(f.varianceZ) || 0);
  }
  return tagBehavior((p) => {
    const s = getParticleSeedInt(p);
    p.acceleration.x += vx > 0 ? x + hashSigned(s, 101) * vx : x;
    p.acceleration.y += vy > 0 ? y + hashSigned(s, 102) * vy : y;
    p.acceleration.z += vz > 0 ? z + hashSigned(s, 103) * vz : z;
  }, { kind: "gravity", x, y, z, vx, vy, vz });
}

export function createDrag(factor: number, variance = 0): ParticleBehaviorHandler {
  const base = Number(factor);
  const f = isFinite(base) ? base : 1;
  const v = Math.abs(Number(variance) || 0);
  return tagBehavior((p) => {
    const d = v > 0 ? Math.max(0, f + hashSigned(getParticleSeedInt(p), 201) * v) : Math.max(0, f);
    p.velocity.x *= d;
    p.velocity.y *= d;
    p.velocity.z *= d;
  }, { kind: "drag", factor: f, variance: v });
}

export function createWiggle(
  magnitude: number,
  frequency = 0.5,
  variance = 0,
  options?: { z?: boolean },
): ParticleBehaviorHandler {
  const mag = Number(magnitude) || 0;
  const freq = clamp01(typeof frequency === "number" ? frequency : 0.5);
  const v = Math.abs(Number(variance) || 0);
  const useZ = options?.z !== false;
  return tagBehavior((p, step) => {
    const s = getParticleSeedInt(p);
    const stepInt = Math.floor(step);
    if (hashStep01(s, stepInt, 301) >= freq) return;
    const m = v > 0 ? mag + hashSigned(s, 302) * v : mag;
    p.velocity.x += (hashStep01(s, stepInt, 303) * 2 - 1) * m;
    p.velocity.y += (hashStep01(s, stepInt, 304) * 2 - 1) * m;
    if (useZ) {
      p.velocity.z += (hashStep01(s, stepInt, 305) * 2 - 1) * m;
    }
  }, { kind: "wiggle", magnitude: mag, frequency: freq, variance: v, z: useZ });
}

export function createSpin(spin: number | SpinOptions): ParticleBehaviorHandler {
  let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
  if (typeof spin === "number") {
    z = Number(spin) || 0;
  } else if (spin) {
    x = Number(spin.x) || 0;
    y = Number(spin.y) || 0;
    z = Number(spin.z) || 0;
    vx = Math.abs(Number(spin.varianceX) || 0);
    vy = Math.abs(Number(spin.varianceY) || 0);
    vz = Math.abs(Number(spin.varianceZ) || 0);
  }
  return tagBehavior((p) => {
    const s = getParticleSeedInt(p);
    p.rotateX += vx > 0 ? x + hashSigned(s, 401) * vx : x;
    p.rotateY += vy > 0 ? y + hashSigned(s, 402) * vy : y;
    p.rotation += vz > 0 ? z + hashSigned(s, 403) * vz : z;
  }, { kind: "spin", x, y, z, vx, vy, vz });
}

export function createScaleOverLife(
  startOrValues: number | readonly number[] | ScaleOverLifeOptions,
  end?: number,
  startVariance = 0,
  endVariance = 0,
  easing?: any,
): ParticleBehaviorHandler {
  let values: number[];
  let sVar = Math.abs(Number(startVariance) || 0);
  let eVar = Math.abs(Number(endVariance) || 0);
  let easeArg = easing;

  if (Array.isArray(startOrValues)) {
    values = startOrValues.map((n) => Number(n) || 0);
    if (end && typeof end === "object") {
      const o = end as ScaleOverLifeOptions;
      sVar = Math.abs(Number(o.startVariance) || 0);
      eVar = Math.abs(Number(o.endVariance) || 0);
      easeArg = o.easing ?? o.ease;
    }
  } else if (startOrValues && typeof startOrValues === "object") {
    const o = startOrValues as ScaleOverLifeOptions;
    values = Array.isArray(o.values) && o.values.length > 0
      ? o.values.map((n) => Number(n) || 0)
      : [o.start !== undefined ? Number(o.start) : 1, o.end !== undefined ? Number(o.end) : 0];
    sVar = Math.abs(Number(o.startVariance) || 0);
    eVar = Math.abs(Number(o.endVariance) || 0);
    easeArg = o.easing ?? o.ease;
  } else {
    values = [Number(startOrValues) || 0, end !== undefined ? Number(end) : 0];
  }
  if (values.length === 0) values = [1];
  const easeFn = resolveEasing(easeArg);

  return tagBehavior((p, age) => {
    const s = getParticleSeedInt(p);
    const sOff = sVar > 0 ? hashSigned(s, 501) * sVar : 0;
    const eOff = eVar > 0 ? hashSigned(s, 502) * eVar : 0;
    const t = p.lifespan > 0 ? clamp01(age / p.lifespan) : 1;
    const val = evalCurve(values, t, easeFn, sOff, eOff);
    p.scale = Math.max(0, getParticleBaseScale(p) * val);
  }, { kind: "scale", values, startVar: sVar, endVar: eVar, easeFn });
}

export function createOpacityOverLife(
  keyframesOrOpts: readonly number[] | OpacityOverLifeOptions,
  startVariance = 0,
  endVariance = 0,
  easing?: any,
): ParticleBehaviorHandler {
  let values: number[];
  let sVar = Math.abs(Number(startVariance) || 0);
  let eVar = Math.abs(Number(endVariance) || 0);
  let easeArg = easing;

  if (Array.isArray(keyframesOrOpts)) {
    values = keyframesOrOpts.map((n) => Number(n) || 0);
  } else if (keyframesOrOpts && typeof keyframesOrOpts === "object") {
    const o = keyframesOrOpts as OpacityOverLifeOptions;
    values = Array.isArray(o.values) ? o.values.map((n) => Number(n) || 0) : [1, 0];
    sVar = Math.abs(Number(o.startVariance) || 0);
    eVar = Math.abs(Number(o.endVariance) || 0);
    easeArg = o.easing ?? o.ease;
  } else {
    values = [1, 0];
  }
  if (values.length === 0) values = [1];
  const easeFn = resolveEasing(easeArg);

  return tagBehavior((p, age) => {
    const s = getParticleSeedInt(p);
    const sOff = sVar > 0 ? hashSigned(s, 601) * sVar : 0;
    const eOff = eVar > 0 ? hashSigned(s, 602) * eVar : 0;
    const t = p.lifespan > 0 ? clamp01(age / p.lifespan) : 1;
    p.opacity = clamp01(evalCurve(values, t, easeFn, sOff, eOff));
  }, { kind: "opacity", values, startVar: sVar, endVar: eVar, easeFn });
}

// --- Behavior normalization & compilation ---

interface CompiledBehaviors {
  handlers: ParticleBehaviorHandler[];
  canFastPath: boolean;
  hasCustom: boolean;
  gravities: Extract<BehaviorMeta, { kind: "gravity" }>[];
  drags: Extract<BehaviorMeta, { kind: "drag" }>[];
  wiggles: Extract<BehaviorMeta, { kind: "wiggle" }>[];
  spins: Extract<BehaviorMeta, { kind: "spin" }>[];
  scales: Extract<BehaviorMeta, { kind: "scale" }>[];
  opacities: Extract<BehaviorMeta, { kind: "opacity" }>[];
}

function normalizeBehaviorList(
  raw?: readonly (BehaviorConfig | ParticleBehaviorHandler)[],
): ParticleBehaviorHandler[] {
  if (!raw || raw.length === 0) return [];
  const out: ParticleBehaviorHandler[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (typeof item === "function") out.push(item);
    else if (item && typeof item.handler === "function") out.push(item.handler);
  }
  return out;
}

function compileBehaviors(handlers: ParticleBehaviorHandler[]): CompiledBehaviors {
  const gravities: Extract<BehaviorMeta, { kind: "gravity" }>[] = [];
  const drags: Extract<BehaviorMeta, { kind: "drag" }>[] = [];
  const wiggles: Extract<BehaviorMeta, { kind: "wiggle" }>[] = [];
  const spins: Extract<BehaviorMeta, { kind: "spin" }>[] = [];
  const scales: Extract<BehaviorMeta, { kind: "scale" }>[] = [];
  const opacities: Extract<BehaviorMeta, { kind: "opacity" }>[] = [];
  let hasCustom = false;

  for (let i = 0; i < handlers.length; i++) {
    const meta = getBehaviorMeta(handlers[i]);
    if (!meta) {
      hasCustom = true;
      continue;
    }
    switch (meta.kind) {
      case "gravity": gravities.push(meta); break;
      case "drag": drags.push(meta); break;
      case "wiggle": wiggles.push(meta); break;
      case "spin": spins.push(meta); break;
      case "scale": scales.push(meta); break;
      case "opacity": opacities.push(meta); break;
    }
  }

  return {
    handlers,
    canFastPath: !hasCustom && wiggles.length === 0,
    hasCustom,
    gravities,
    drags,
    wiggles,
    spins,
    scales,
    opacities,
  };
}

function resolveVisualBehaviors(p: Particle, pSeedInt: number, age: number, compiled: CompiledBehaviors) {
  const t = p.lifespan > 0 ? clamp01(age / p.lifespan) : 1;
  for (let bi = 0; bi < compiled.scales.length; bi++) {
    const sc = compiled.scales[bi];
    const salt = bi * 17;
    const sOff = sc.startVar > 0 ? hashSigned(pSeedInt, 501 + salt) * sc.startVar : 0;
    const eOff = sc.endVar > 0 ? hashSigned(pSeedInt, 502 + salt) * sc.endVar : 0;
    p.scale = Math.max(0, getParticleBaseScale(p) * evalCurve(sc.values, t, sc.easeFn, sOff, eOff));
  }
  for (let bi = 0; bi < compiled.opacities.length; bi++) {
    const op = compiled.opacities[bi];
    const salt = bi * 17;
    const sOff = op.startVar > 0 ? hashSigned(pSeedInt, 601 + salt) * op.startVar : 0;
    const eOff = op.endVar > 0 ? hashSigned(pSeedInt, 602 + salt) * op.endVar : 0;
    p.opacity = clamp01(evalCurve(op.values, t, op.easeFn, sOff, eOff));
  }
}

function resolveGravityDrag(pSeedInt: number, compiled: CompiledBehaviors): [number, number, number, number] {
  let gx = 0, gy = 0, gz = 0;
  for (let bi = 0; bi < compiled.gravities.length; bi++) {
    const g = compiled.gravities[bi];
    const salt = bi * 17;
    gx += g.vx > 0 ? g.x + hashSigned(pSeedInt, 101 + salt) * g.vx : g.x;
    gy += g.vy > 0 ? g.y + hashSigned(pSeedInt, 102 + salt) * g.vy : g.y;
    gz += g.vz > 0 ? g.z + hashSigned(pSeedInt, 103 + salt) * g.vz : g.z;
  }
  let d = 1;
  for (let bi = 0; bi < compiled.drags.length; bi++) {
    const dr = compiled.drags[bi];
    const salt = bi * 17;
    const df = dr.variance > 0 ? Math.max(0, dr.factor + hashSigned(pSeedInt, 201 + salt) * dr.variance) : Math.max(0, dr.factor);
    d *= df;
  }
  return [gx, gy, gz, d];
}

function applySpinClosedForm(p: Particle, pSeedInt: number, age: number, compiled: CompiledBehaviors) {
  for (let bi = 0; bi < compiled.spins.length; bi++) {
    const sp = compiled.spins[bi];
    const salt = bi * 17;
    const sx = sp.vx > 0 ? sp.x + hashSigned(pSeedInt, 401 + salt) * sp.vx : sp.x;
    const sy = sp.vy > 0 ? sp.y + hashSigned(pSeedInt, 402 + salt) * sp.vy : sp.y;
    const sz = sp.vz > 0 ? sp.z + hashSigned(pSeedInt, 403 + salt) * sp.vz : sp.z;
    p.rotateX += sx * age;
    p.rotateY += sy * age;
    p.rotation += sz * age;
  }
}

function advanceAxisClosedForm(p0: number, v0: number, g: number, d: number, n: number, frac: number): [number, number] {
  let pn: number, vn: number;
  if (n <= 0) {
    pn = p0;
    vn = v0;
  } else if (Math.abs(1 - d) < 1e-9) {
    vn = v0 + n * g;
    pn = p0 + n * v0 + (n * (n + 1) * 0.5) * g;
  } else {
    const dn = Math.pow(d, n);
    const sn = (1 - dn) / (1 - d);
    const dsn = d * sn;
    vn = dn * v0 + g * sn;
    pn = p0 + v0 * dsn + (g / (1 - d)) * (n - dsn);
  }
  if (frac > 1e-6) {
    const vNext = d * vn + g;
    pn += frac * vNext;
    vn = vn + frac * (vNext - vn);
  }
  return [pn, vn];
}

// --- Core Deterministic Particle Simulator ---

export function simulateParticles(options: SimulationOptions): Particle[] {
  const frame = Number(options.frame) || 0;
  const fps = typeof options.fps === "number" && options.fps > 0 ? options.fps : 30;
  const spawners = options.spawners || [];
  const globalHandlers = normalizeBehaviorList(options.behaviors);
  const globalCompiled = compileBehaviors(globalHandlers);
  const sortBy: ParticleSortMode = options.sortBy ?? "birth";
  const activeParticles: Particle[] = [];

  for (let si = 0; si < spawners.length; si++) {
    const spawner = spawners[si];
    if (!spawner) continue;

    const spawnerId = spawner.id || `spawner-${si}`;
    const delay = typeof spawner.delay === "number" ? spawner.delay : 0;
    const startFrame = typeof spawner.startFrame === "number" ? spawner.startFrame : 0;
    const spawnerFrame = frame - delay + startFrame;
    if (spawnerFrame < 0) continue;

    const burst = Math.max(0, Math.floor(spawner.burst || 0));
    const hasExplicitRate = spawner.rate !== undefined;
    const hasExplicitBurst = spawner.burst !== undefined;
    const rate = hasExplicitRate
      ? Math.max(0, Number(spawner.rate) || 0)
      : (hasExplicitBurst ? 0 : 1);

    let rateCount = 0;
    if (rate > 0) {
      const hasDur = typeof spawner.duration === "number";
      if (hasDur && spawner.duration! <= 0) {
        rateCount = 0;
      } else if (burst === 0) {
        const cur = Math.floor(spawnerFrame * rate) + 1;
        rateCount = hasDur ? Math.min(cur, Math.ceil(spawner.duration! * rate)) : cur;
      } else {
        const cur = Math.floor(spawnerFrame * rate);
        rateCount = hasDur ? Math.min(cur, Math.max(0, Math.ceil(spawner.duration! * rate) - 1)) : cur;
      }
    }

    const totalBorn = burst + rateCount;
    if (totalBorn <= 0) continue;

    const baseLifespan = typeof spawner.lifespan === "number" && spawner.lifespan > 0 ? spawner.lifespan : 60;
    const lifespanVar = Math.abs(Number(spawner.lifespanVariance) || 0);
    const maxPossibleLifespan = baseLifespan + lifespanVar;
    const maxLimit = typeof spawner.max === "number" && spawner.max >= 0 ? Math.floor(spawner.max) : undefined;
    if (maxLimit === 0) continue;

    const pos = parseVec3(spawner.position);
    const areaW = Number(spawner.area?.width) || 0;
    const areaH = Number(spawner.area?.height) || 0;
    const areaD = Number(spawner.area?.depth) || 0;
    const shape: SpawnerShape = spawner.shape ?? (areaW > 0 || areaH > 0 || areaD > 0 ? "rect" : "point");

    const vel = spawner.velocity;
    const velXBase = Number(vel?.x) || 0;
    const velYBase = Number(vel?.y) || 0;
    const velZBase = Number(vel?.z) || 0;
    const velVarX = Math.abs(Number(vel?.varianceX) || 0);
    const velVarY = Math.abs(Number(vel?.varianceY) || 0);
    const velVarZ = Math.abs(Number(vel?.varianceZ) || 0);
    const hasPolar = vel?.speed !== undefined || vel?.speedVariance !== undefined;
    const polarSpeed = Number(vel?.speed) || 0;
    const polarSpeedVar = Math.abs(Number(vel?.speedVariance) || 0);
    const polarAngle = Number(vel?.angle) || 0;
    const polarSpread = Number(vel?.spread) || 0;
    const hasRadial = vel?.radial !== undefined || vel?.radialVariance !== undefined;
    const radialBase = Number(vel?.radial) || 0;
    const radialVar = Math.abs(Number(vel?.radialVariance) || 0);

    const baseScale = typeof spawner.scale === "number" ? spawner.scale : 1;
    const scaleVar = Math.abs(Number(spawner.scaleVariance) || 0);
    const baseRot = typeof spawner.rotation === "number" ? spawner.rotation : 0;
    const rotVar = Math.abs(Number(spawner.rotationVariance) || 0);
    const variantCount = spawner.childrenVariants ? spawner.childrenVariants.length : 0;

    const seedKey = spawner.seed !== undefined ? `${spawner.seed}:${spawnerId}` : spawnerId;
    const spawnerSeedInt = hashStr32(seedKey);

    const compiled = spawner.behaviors && spawner.behaviors.length > 0
      ? compileBehaviors([...globalHandlers, ...normalizeBehaviorList(spawner.behaviors)])
      : globalCompiled;

    const ctx: ParticleSimulationContext = { frame: spawnerFrame, fps };
    let activeCount = 0;

    for (let i = totalBorn - 1; i >= 0; i--) {
      const birthFrame = i < burst ? 0 : (burst === 0 ? (i - burst) / rate : (i - burst + 1) / rate);
      const age = spawnerFrame - birthFrame;

      if (age > maxPossibleLifespan) break;
      if (age < 0) continue;

      const pSeedInt = mix32(spawnerSeedInt, i);
      const seed = pSeedInt / 4294967296;
      const actualLifespan = Math.max(1e-6, lifespanVar > 0 ? baseLifespan + hashSigned(pSeedInt, 1) * lifespanVar : baseLifespan);
      if (age >= actualLifespan) continue;

      // 1. Birth position according to shape & area
      let offX = 0, offY = 0, offZ = 0;
      if (shape === "rect") {
        if (areaW !== 0) offX = hashSigned(pSeedInt, 2) * 0.5 * areaW;
        if (areaH !== 0) offY = hashSigned(pSeedInt, 3) * 0.5 * areaH;
        if (areaD !== 0) offZ = hashSigned(pSeedInt, 4) * 0.5 * areaD;
      } else if (shape === "circle") {
        const a = hash01(pSeedInt, 2) * TAU;
        const r = Math.sqrt(hash01(pSeedInt, 3));
        offX = Math.cos(a) * r * 0.5 * areaW;
        offY = Math.sin(a) * r * 0.5 * areaH;
        if (areaD !== 0) offZ = hashSigned(pSeedInt, 4) * 0.5 * areaD;
      } else if (shape === "ring") {
        const a = hash01(pSeedInt, 2) * TAU;
        offX = Math.cos(a) * 0.5 * areaW;
        offY = Math.sin(a) * 0.5 * areaH;
        if (areaD !== 0) offZ = hashSigned(pSeedInt, 4) * 0.5 * areaD;
      } else if (shape === "sphere") {
        const cosT = hashSigned(pSeedInt, 2);
        const phi = hash01(pSeedInt, 3) * TAU;
        const r = Math.cbrt(hash01(pSeedInt, 4));
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        offX = r * sinT * Math.cos(phi) * 0.5 * areaW;
        offY = r * sinT * Math.sin(phi) * 0.5 * areaH;
        offZ = r * cosT * 0.5 * areaD;
      }

      // 2. Initial velocity (Cartesian + optional polar cone + optional radial outward)
      let vx = velVarX > 0 ? velXBase + hashSigned(pSeedInt, 5) * velVarX : velXBase;
      let vy = velVarY > 0 ? velYBase + hashSigned(pSeedInt, 6) * velVarY : velYBase;
      let vz = velVarZ > 0 ? velZBase + hashSigned(pSeedInt, 7) * velVarZ : velZBase;

      if (hasPolar) {
        const spd = polarSpeedVar > 0 ? polarSpeed + hashSigned(pSeedInt, 8) * polarSpeedVar : polarSpeed;
        const ang = (polarAngle + (polarSpread !== 0 ? hashSigned(pSeedInt, 9) * polarSpread * 0.5 : 0)) * DEG2RAD;
        vx += Math.cos(ang) * spd;
        vy += Math.sin(ang) * spd;
      }
      if (hasRadial) {
        const rSpd = radialVar > 0 ? radialBase + hashSigned(pSeedInt, 10) * radialVar : radialBase;
        const dist = Math.hypot(offX, offY, offZ);
        if (dist > 1e-6) {
          vx += (offX / dist) * rSpd;
          vy += (offY / dist) * rSpd;
          vz += (offZ / dist) * rSpd;
        } else {
          const ang = hash01(pSeedInt, 11) * TAU;
          vx += Math.cos(ang) * rSpd;
          vy += Math.sin(ang) * rSpd;
        }
      }

      const initScale = Math.max(0, scaleVar > 0 ? baseScale + hashSigned(pSeedInt, 12) * scaleVar : baseScale);
      const initRot = rotVar > 0 ? baseRot + hashSigned(pSeedInt, 13) * rotVar : baseRot;
      const variantIndex = variantCount > 1 ? Math.min(variantCount - 1, Math.floor(seed * variantCount)) : 0;

      const particle: Particle = {
        id: `${spawnerId}-${i}`,
        index: i,
        seed,
        birthFrame,
        age,
        progress: clamp01(age / actualLifespan),
        lifespan: actualLifespan,
        spawnerId,
        variantIndex,
        position: { x: pos.x + offX, y: pos.y + offY, z: pos.z + offZ },
        velocity: { x: vx, y: vy, z: vz },
        acceleration: { x: 0, y: 0, z: 0 },
        scale: initScale,
        rotation: initRot,
        rotateX: 0,
        rotateY: 0,
        opacity: 1,
      };
      (particle as any).__seedInt = pSeedInt;
      (particle as any).__baseScale = initScale;

      const steps = Math.floor(age);
      const frac = age - steps;

      if (compiled.canFastPath) {
        // O(1) exact analytic fast path for gravity + drag + spin + scale + opacity
        const [gx, gy, gz, d] = resolveGravityDrag(pSeedInt, compiled);
        const [px, nvx] = advanceAxisClosedForm(particle.position.x, particle.velocity.x, gx, d, steps, frac);
        const [py, nvy] = advanceAxisClosedForm(particle.position.y, particle.velocity.y, gy, d, steps, frac);
        const [pz, nvz] = advanceAxisClosedForm(particle.position.z, particle.velocity.z, gz, d, steps, frac);
        particle.position.x = px;
        particle.position.y = py;
        particle.position.z = pz;
        particle.velocity.x = nvx;
        particle.velocity.y = nvy;
        particle.velocity.z = nvz;
        applySpinClosedForm(particle, pSeedInt, age, compiled);
        resolveVisualBehaviors(particle, pSeedInt, age, compiled);
      } else if (!compiled.hasCustom) {
        // Built-in behaviors with wiggle: pre-resolve per-particle constants once, run lean physics loop
        const [gx, gy, gz, d] = resolveGravityDrag(pSeedInt, compiled);
        const wigMags = new Array<number>(compiled.wiggles.length);
        for (let bi = 0; bi < compiled.wiggles.length; bi++) {
          const w = compiled.wiggles[bi];
          wigMags[bi] = w.variance > 0 ? w.magnitude + hashSigned(pSeedInt, 302 + bi * 17) * w.variance : w.magnitude;
        }

        const stepPhysics = (stepIdx: number) => {
          for (let bi = 0; bi < compiled.wiggles.length; bi++) {
            const w = compiled.wiggles[bi];
            const salt = bi * 17;
            if (hashStep01(pSeedInt, stepIdx, 301 + salt) < w.frequency) {
              const m = wigMags[bi];
              particle.velocity.x += (hashStep01(pSeedInt, stepIdx, 303 + salt) * 2 - 1) * m;
              particle.velocity.y += (hashStep01(pSeedInt, stepIdx, 304 + salt) * 2 - 1) * m;
              if (w.z) {
                particle.velocity.z += (hashStep01(pSeedInt, stepIdx, 305 + salt) * 2 - 1) * m;
              }
            }
          }
          particle.velocity.x = particle.velocity.x * d + gx;
          particle.velocity.y = particle.velocity.y * d + gy;
          particle.velocity.z = particle.velocity.z * d + gz;
          particle.position.x += particle.velocity.x;
          particle.position.y += particle.velocity.y;
          particle.position.z += particle.velocity.z;
        };

        for (let t = 0; t < steps; t++) {
          stepPhysics(t);
        }
        if (frac > 1e-6) {
          const px0 = particle.position.x, py0 = particle.position.y, pz0 = particle.position.z;
          const vx0 = particle.velocity.x, vy0 = particle.velocity.y, vz0 = particle.velocity.z;
          stepPhysics(steps);
          particle.position.x = px0 + (particle.position.x - px0) * frac;
          particle.position.y = py0 + (particle.position.y - py0) * frac;
          particle.position.z = pz0 + (particle.position.z - pz0) * frac;
          particle.velocity.x = vx0 + (particle.velocity.x - vx0) * frac;
          particle.velocity.y = vy0 + (particle.velocity.y - vy0) * frac;
          particle.velocity.z = vz0 + (particle.velocity.z - vz0) * frac;
        }

        applySpinClosedForm(particle, pSeedInt, age, compiled);
        resolveVisualBehaviors(particle, pSeedInt, age, compiled);
      } else {
        // Full general step-by-step replay with custom user handlers
        const handlers = compiled.handlers;
        const runStep = (stepIdx: number) => {
          for (let hi = 0; hi < handlers.length; hi++) {
            const h = handlers[hi];
            const meta = getBehaviorMeta(h);
            // Lifecycle curves reflect post-step age (stepIdx + 1)
            const hAge = meta && (meta.kind === "scale" || meta.kind === "opacity") ? stepIdx + 1 : stepIdx;
            h(particle, hAge, ctx);
          }
          movement(particle, stepIdx, ctx);
        };

        if (steps === 0 && frac <= 1e-6) {
          // Birth frame: evaluate visual overrides without advancing position/velocity
          const px0 = particle.position.x, py0 = particle.position.y, pz0 = particle.position.z;
          const vx0 = particle.velocity.x, vy0 = particle.velocity.y, vz0 = particle.velocity.z;
          const r0 = particle.rotation, rx0 = particle.rotateX, ry0 = particle.rotateY;
          for (let hi = 0; hi < handlers.length; hi++) {
            const h = handlers[hi];
            const meta = getBehaviorMeta(h);
            if (meta && meta.kind !== "scale" && meta.kind !== "opacity") continue;
            h(particle, 0, ctx);
          }
          particle.position.x = px0; particle.position.y = py0; particle.position.z = pz0;
          particle.velocity.x = vx0; particle.velocity.y = vy0; particle.velocity.z = vz0;
          particle.acceleration.x = 0; particle.acceleration.y = 0; particle.acceleration.z = 0;
          if (compiled.spins.length > 0) {
            particle.rotation = r0; particle.rotateX = rx0; particle.rotateY = ry0;
          }
        } else {
          for (let t = 0; t < steps; t++) {
            runStep(t);
          }
          if (frac > 1e-6) {
            if (steps === 0) {
              // Ensure birth visuals are initialized before lerping toward step 1
              resolveVisualBehaviors(particle, pSeedInt, 0, compiled);
            }
            const px0 = particle.position.x, py0 = particle.position.y, pz0 = particle.position.z;
            const vx0 = particle.velocity.x, vy0 = particle.velocity.y, vz0 = particle.velocity.z;
            const r0 = particle.rotation, rx0 = particle.rotateX, ry0 = particle.rotateY;
            const sc0 = particle.scale, op0 = particle.opacity;
            runStep(steps);
            particle.position.x = px0 + (particle.position.x - px0) * frac;
            particle.position.y = py0 + (particle.position.y - py0) * frac;
            particle.position.z = pz0 + (particle.position.z - pz0) * frac;
            particle.velocity.x = vx0 + (particle.velocity.x - vx0) * frac;
            particle.velocity.y = vy0 + (particle.velocity.y - vy0) * frac;
            particle.velocity.z = vz0 + (particle.velocity.z - vz0) * frac;
            particle.rotation = r0 + (particle.rotation - r0) * frac;
            particle.rotateX = rx0 + (particle.rotateX - rx0) * frac;
            particle.rotateY = ry0 + (particle.rotateY - ry0) * frac;
            particle.scale = sc0 + (particle.scale - sc0) * frac;
            particle.opacity = op0 + (particle.opacity - op0) * frac;
          }
        }
      }

      activeParticles.push(particle);
      activeCount++;
      if (maxLimit !== undefined && activeCount >= maxLimit) break;
    }
  }

  if (sortBy === "birth") {
    activeParticles.sort((a, b) => a.birthFrame - b.birthFrame || a.index - b.index);
  } else if (sortBy === "depth") {
    activeParticles.sort((a, b) => a.position.z - b.position.z || a.birthFrame - b.birthFrame);
  }
  return activeParticles;
}

// --- Declarative JSX Components (<Particles>, <Spawner>, <Behavior>) ---

function flattenNodes(input: any, out: any[] = []): any[] {
  if (input == null || typeof input === "boolean") return out;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) flattenNodes(input[i], out);
  } else if (typeof input === "object" && input.type === Fragment) {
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

export function getBehaviorHandlersFromProps(props: any): ParticleBehaviorHandler[] {
  if (!props) return [];
  const handlers: ParticleBehaviorHandler[] = [];

  if (props.gravity !== undefined) {
    handlers.push(createGravity(props.gravity));
  }
  if (props.drag !== undefined) {
    handlers.push(createDrag(props.drag, props.dragVariance));
  }
  if (props.wiggle !== undefined) {
    if (typeof props.wiggle === "number") {
      handlers.push(createWiggle(props.wiggle, 0.5, props.wiggleVariance));
    } else if (props.wiggle) {
      handlers.push(createWiggle(
        props.wiggle.magnitude,
        props.wiggle.frequency,
        props.wiggle.variance ?? props.wiggleVariance,
        { z: props.wiggle.z },
      ));
    }
  }
  if (props.spin !== undefined) {
    handlers.push(createSpin(props.spin));
  }
  if (props.scale !== undefined) {
    if (Array.isArray(props.scale)) {
      handlers.push(createScaleOverLife(props.scale, {
        startVariance: props.scaleStartVariance,
        endVariance: props.scaleEndVariance,
      } as any));
    } else if (typeof props.scale === "object" && props.scale) {
      handlers.push(createScaleOverLife({
        ...props.scale,
        startVariance: props.scale.startVariance ?? props.scaleStartVariance,
        endVariance: props.scale.endVariance ?? props.scaleEndVariance,
      }));
    }
  }
  if (props.opacity !== undefined) {
    if (Array.isArray(props.opacity)) {
      handlers.push(createOpacityOverLife(props.opacity, props.opacityStartVariance, props.opacityEndVariance));
    } else if (typeof props.opacity === "object" && props.opacity) {
      handlers.push(createOpacityOverLife({
        ...props.opacity,
        startVariance: props.opacity.startVariance ?? props.opacityStartVariance,
        endVariance: props.opacity.endVariance ?? props.opacityEndVariance,
      }));
    }
  }
  if (typeof props.handler === "function") {
    handlers.push(props.handler);
  }
  return handlers;
}

/** Configuration child of `<Particles>` describing a particle emitter. */
export function Spawner(_props: any): any {
  return null;
}

/** Configuration child of `<Particles>` (or `<Spawner>`) describing particle physics or lifecycle animation. */
export function Behavior(_props: any): any {
  return null;
}

const PARTICLES_STRIP = [
  "startFrame", "frame", "perspective", "centered", "sortBy",
  "container", "renderParticle", "children", "key",
];

export function Particles(props: any) {
  const p = props || {};
  const f = useFrame();
  const cfg = useVideoConfig();
  const frame = typeof p.frame === "number" ? p.frame : f.exact;
  const fps = f.fps > 0 ? f.fps : (cfg.fps > 0 ? cfg.fps : 30);
  const defaultStartFrame = typeof p.startFrame === "number" ? p.startFrame : 0;
  const defaultCentered = !!p.centered;
  const perspective = typeof p.perspective === "number" && p.perspective > 0 ? p.perspective : 0;
  const sortBy: ParticleSortMode = p.sortBy ?? "birth";

  const flat = flattenNodes(p.children);
  const spawners: SpawnerConfig[] = [];
  const spawnerById = new Map<string, SpawnerConfig>();
  const globalBehaviors: ParticleBehaviorHandler[] = [];

  for (let i = 0; i < flat.length; i++) {
    const child = flat[i];
    if (!child || typeof child !== "object") continue;

    if (child.type === Spawner) {
      const sp = child.props || {};
      const id = sp.id !== undefined ? String(sp.id) : `spawner-${spawners.length}`;

      // Separate scoped <Behavior> children from visual particle templates
      let renderFn: ((particle: Particle) => any) | undefined;
      const visualChildren: any[] = [];
      const scopedBehaviors: ParticleBehaviorHandler[] = normalizeBehaviorList(sp.behaviors);

      if (typeof sp.children === "function") {
        renderFn = sp.children;
      } else {
        const innerFlat = flattenNodes(sp.children);
        for (let j = 0; j < innerFlat.length; j++) {
          const item = innerFlat[j];
          if (item && typeof item === "object" && item.type === Behavior) {
            const hs = getBehaviorHandlersFromProps(item.props);
            for (let k = 0; k < hs.length; k++) scopedBehaviors.push(hs[k]);
          } else {
            visualChildren.push(item);
          }
        }
      }

      const spawnerCfg: SpawnerConfig = {
        ...sp,
        id,
        startFrame: sp.startFrame !== undefined ? sp.startFrame : defaultStartFrame,
        centered: sp.centered !== undefined ? !!sp.centered : defaultCentered,
        behaviors: scopedBehaviors.length > 0 ? scopedBehaviors : undefined,
        render: renderFn,
        children: visualChildren.length === 1 ? visualChildren[0] : null,
        childrenVariants: visualChildren.length > 1 ? visualChildren : undefined,
      };
      spawners.push(spawnerCfg);
      spawnerById.set(id, spawnerCfg);
    } else if (child.type === Behavior) {
      const hs = getBehaviorHandlersFromProps(child.props);
      for (let k = 0; k < hs.length; k++) globalBehaviors.push(hs[k]);
    }
  }

  const activeParticles = simulateParticles({
    frame,
    fps,
    spawners,
    behaviors: globalBehaviors,
    sortBy,
  });

  const nodes: any[] = [];
  const customRender = typeof p.renderParticle === "function" ? p.renderParticle : null;

  for (let i = 0; i < activeParticles.length; i++) {
    const pt = activeParticles[i];
    const spawner = spawnerById.get(pt.spawnerId);
    if (!spawner) continue;

    if (!customRender && (pt.opacity <= 0.001 || Math.abs(pt.scale) <= 1e-4)) {
      continue;
    }

    let content: any;
    if (spawner.render) {
      content = spawner.render(pt);
    } else if (spawner.childrenVariants && spawner.childrenVariants.length > 0) {
      content = spawner.childrenVariants[pt.variantIndex];
    } else {
      content = spawner.children;
    }

    if (content == null || content === false) continue;

    if (typeof content === "object" && content.type === StaggeredMotion) {
      const cp = content.props || {};
      content = jsx(StaggeredMotion, {
        ...cp,
        transition: { duration: pt.lifespan, ...(cp.transition || {}), frame: pt.age },
      }, content.key);
    }

    if (spawner.transition) {
      content = jsx(StaggeredMotion, {
        transition: { duration: pt.lifespan, ...spawner.transition, frame: pt.age },
        children: content,
      });
    }

    if (customRender) {
      const customNode = customRender(pt, content);
      if (customNode != null && customNode !== false) nodes.push(customNode);
      continue;
    }

    const boxProps: Record<string, any> = {
      absolute: true,
      left: 0,
      top: 0,
      translateX: pt.position.x,
      translateY: pt.position.y,
      children: content,
    };
    if (spawner.centered) {
      boxProps.translatePercent = [-50, -50];
    }
    const has3D = Math.abs(pt.position.z) > 1e-6 || Math.abs(pt.rotateX) > 1e-6 || Math.abs(pt.rotateY) > 1e-6;
    if (Math.abs(pt.position.z) > 1e-6) boxProps.translateZ = pt.position.z;
    if (Math.abs(pt.rotation) > 1e-6) boxProps.rotate = pt.rotation;
    if (Math.abs(pt.rotateX) > 1e-6) boxProps.rotateX = pt.rotateX;
    if (Math.abs(pt.rotateY) > 1e-6) boxProps.rotateY = pt.rotateY;
    if (Math.abs(pt.scale - 1) > 1e-6) boxProps.scale = pt.scale;
    if (pt.opacity < 0.9999) boxProps.opacity = clamp01(pt.opacity);
    if (perspective > 0 && has3D) boxProps.perspective = perspective;
    if (sortBy === "depth") boxProps.zIndex = Math.round(pt.position.z);

    nodes.push(jsx(Box, boxProps, pt.id));
  }

  if (p.container === false) {
    return jsx(Fragment, { children: nodes }, p.key);
  }

  const rest = stripKeys(p, PARTICLES_STRIP);
  const autoFill = p.width === undefined && p.height === undefined && !p.style?.width && !p.style?.height;
  return jsx(Box, {
    absolute: true,
    ...(autoFill ? { fill: true } : null),
    ...rest,
    children: nodes,
  }, p.key);
}
