// Three.js-compatible Skeletal Animation System for "@anonmotion/three":
// Bone, Skeleton, KeyframeTracks (Vector, Quaternion, Number, Boolean),
// AnimationClip, AnimationAction, and deterministic AnimationMixer.
import { Matrix4, Quaternion, Vector3 } from "./math";
import { Object3D } from "./object3d";

export const LoopOnce = 2200;
export const LoopRepeat = 2201;
export const LoopPingPong = 2202;

export const InterpolateDiscrete = 2300;
export const InterpolateLinear = 2301;
export const InterpolateSmooth = 2302;

export const AttachedBindMode = "attached";
export const DetachedBindMode = "detached";

// ---------- Bone & Skeleton ----------

export class Bone extends Object3D {
  readonly isBone = true;
  readonly type = "Bone";
}

const _offsetMat = new Matrix4();
const _identMat = new Matrix4();

export class Skeleton {
  readonly isSkeleton = true;
  bones: Bone[];
  boneInverses: Matrix4[];
  boneMatrices: Float32Array;

  constructor(bones: Bone[] = [], boneInverses: Matrix4[] = []) {
    this.bones = bones.slice(0);
    this.boneInverses = boneInverses.slice(0);
    this.boneMatrices = new Float32Array(Math.max(1, this.bones.length) * 16);
    if (this.boneInverses.length === 0) {
      this.calculateInverses();
    } else if (this.bones.length !== this.boneInverses.length) {
      this.boneInverses.length = 0;
      for (let i = 0; i < this.bones.length; i++) {
        this.boneInverses.push(new Matrix4());
      }
    }
  }

  calculateInverses(): void {
    this.boneInverses.length = 0;
    for (let i = 0; i < this.bones.length; i++) {
      const inv = new Matrix4();
      const b = this.bones[i];
      if (b) {
        b.updateWorldMatrix(true, false);
        inv.copy(b.matrixWorld).invert();
      }
      this.boneInverses.push(inv);
    }
  }

  pose(): void {
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      if (b) b.matrixWorld.copy(this.boneInverses[i]).invert();
    }
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      if (!b) continue;
      if (b.parent && (b.parent as any).isBone) {
        b.matrix.copy(b.parent.matrixWorld).invert().multiply(b.matrixWorld);
      } else {
        b.matrix.copy(b.matrixWorld);
      }
      b.matrix.decompose(b.position, b.quaternion, b.scale);
      b.rotation.setFromQuaternion(b.quaternion, b.rotation.order);
    }
  }

  update(): void {
    const bones = this.bones;
    const invs = this.boneInverses;
    if (this.boneMatrices.length < bones.length * 16) {
      this.boneMatrices = new Float32Array(bones.length * 16);
    }
    const mats = this.boneMatrices;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      const world = b ? b.matrixWorld : _identMat;
      _offsetMat.multiplyMatrices(world, invs[i] || _identMat);
      mats.set(_offsetMat.elements, i * 16);
    }
  }

  getBoneByName(name: string): Bone | undefined {
    for (let i = 0; i < this.bones.length; i++) {
      if (this.bones[i] && this.bones[i].name === name) return this.bones[i];
    }
    return undefined;
  }

  clone(): Skeleton {
    return new Skeleton(
      this.bones.slice(),
      this.boneInverses.map((m) => m.clone()),
    );
  }

  dispose(): void {}
}

// ---------- KeyframeTracks ----------

export class KeyframeTrack {
  name: string;
  times: Float32Array;
  values: Float32Array;
  interpolation: number;
  ValueTypeName = "number";

  constructor(
    name: string,
    times: ArrayLike<number>,
    values: ArrayLike<number>,
    interpolation: number = InterpolateLinear,
  ) {
    this.name = name;
    this.times = times instanceof Float32Array ? times : new Float32Array(times);
    this.values = values instanceof Float32Array ? values : new Float32Array(values);
    this.interpolation = interpolation;
  }

  getValueSize(): number {
    return this.times.length > 0 ? Math.max(1, Math.round(this.values.length / this.times.length)) : 1;
  }

  setInterpolation(interp: number): this {
    this.interpolation = interp;
    return this;
  }

  getInterpolation(): number {
    return this.interpolation;
  }

  clone(): KeyframeTrack {
    const Ctor = this.constructor as new (n: string, t: Float32Array, v: Float32Array, i: number) => KeyframeTrack;
    return new Ctor(this.name, new Float32Array(this.times), new Float32Array(this.values), this.interpolation);
  }

  evaluate(t: number, out?: Float32Array): Float32Array {
    const times = this.times;
    const values = this.values;
    const n = times.length;
    const stride = this.getValueSize();
    const dst = out && out.length >= stride ? out : new Float32Array(stride);
    if (n === 0) return dst;
    if (n === 1 || t <= times[0]) {
      for (let k = 0; k < stride; k++) dst[k] = values[k];
      return dst;
    }
    if (t >= times[n - 1]) {
      const o = (n - 1) * stride;
      for (let k = 0; k < stride; k++) dst[k] = values[o + k];
      return dst;
    }
    // Binary search i1 where times[i1] > t
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    const i1 = lo;
    const i0 = i1 - 1;
    if (this.interpolation === InterpolateDiscrete) {
      const o = i0 * stride;
      for (let k = 0; k < stride; k++) dst[k] = values[o + k];
      return dst;
    }
    const dt = times[i1] - times[i0];
    const alpha = dt > 1e-7 ? (t - times[i0]) / dt : 1;
    this._interpolate(i0, i1, alpha, stride, dst);
    return dst;
  }

  protected _interpolate(i0: number, i1: number, alpha: number, stride: number, dst: Float32Array): void {
    const vals = this.values;
    const times = this.times;
    const n = times.length;
    const o0 = i0 * stride;
    const o1 = i1 * stride;
    if (this.interpolation === InterpolateSmooth && n >= 2) {
      const ip = Math.max(0, i0 - 1);
      const in2 = Math.min(n - 1, i1 + 1);
      const dt = times[i1] - times[i0];
      const dtPrev = times[i1] - times[ip];
      const dtNext = times[in2] - times[i0];
      const s = alpha;
      const s2 = s * s;
      const s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1;
      const h10 = s3 - 2 * s2 + s;
      const h01 = -2 * s3 + 3 * s2;
      const h11 = s3 - s2;
      for (let k = 0; k < stride; k++) {
        const v0 = vals[o0 + k];
        const v1 = vals[o1 + k];
        const m0 = dtPrev > 1e-7 ? ((v1 - vals[ip * stride + k]) / dtPrev) * dt : v1 - v0;
        const m1 = dtNext > 1e-7 ? ((vals[in2 * stride + k] - v0) / dtNext) * dt : v1 - v0;
        dst[k] = h00 * v0 + h10 * m0 + h01 * v1 + h11 * m1;
      }
      return;
    }
    for (let k = 0; k < stride; k++) {
      dst[k] = vals[o0 + k] + (vals[o1 + k] - vals[o0 + k]) * alpha;
    }
  }
}

export class VectorKeyframeTrack extends KeyframeTrack {
  ValueTypeName = "vector";
}

export class NumberKeyframeTrack extends KeyframeTrack {
  ValueTypeName = "number";
}

export class BooleanKeyframeTrack extends KeyframeTrack {
  ValueTypeName = "bool";
  constructor(name: string, times: ArrayLike<number>, values: ArrayLike<number | boolean>) {
    const num = new Float32Array(values.length);
    for (let i = 0; i < values.length; i++) num[i] = values[i] ? 1 : 0;
    super(name, times, num, InterpolateDiscrete);
  }
}

const _qa = new Quaternion();
const _qb = new Quaternion();

export class QuaternionKeyframeTrack extends KeyframeTrack {
  ValueTypeName = "quaternion";

  protected _interpolate(i0: number, i1: number, alpha: number, stride: number, dst: Float32Array): void {
    if (stride !== 4) {
      super._interpolate(i0, i1, alpha, stride, dst);
      return;
    }
    const vals = this.values;
    const o0 = i0 * 4;
    const o1 = i1 * 4;
    _qa.set(vals[o0], vals[o0 + 1], vals[o0 + 2], vals[o0 + 3]);
    _qb.set(vals[o1], vals[o1 + 1], vals[o1 + 2], vals[o1 + 3]);
    _qa.slerp(_qb, alpha);
    dst[0] = _qa.x;
    dst[1] = _qa.y;
    dst[2] = _qa.z;
    dst[3] = _qa.w;
  }
}

// ---------- AnimationClip, AnimationAction, AnimationMixer ----------

export class AnimationClip {
  name: string;
  duration: number;
  tracks: KeyframeTrack[];

  constructor(name = "", duration = -1, tracks: KeyframeTrack[] = []) {
    this.name = name;
    this.tracks = tracks;
    this.duration = duration;
    if (this.duration < 0) this.resetDuration();
  }

  resetDuration(): this {
    let maxT = 0;
    for (let i = 0; i < this.tracks.length; i++) {
      const ts = this.tracks[i].times;
      if (ts.length > 0 && ts[ts.length - 1] > maxT) maxT = ts[ts.length - 1];
    }
    this.duration = maxT;
    return this;
  }

  clone(): AnimationClip {
    return new AnimationClip(
      this.name,
      this.duration,
      this.tracks.map((t) => t.clone()),
    );
  }

  static findByName(clips: readonly AnimationClip[], name: string): AnimationClip | null {
    for (let i = 0; i < clips.length; i++) {
      if (clips[i].name === name) return clips[i];
    }
    return null;
  }
}

interface ParsedBinding {
  nodeName: string;
  prop: string;
  index: number; // >= 0 for morphTargetInfluences[i]
}

function parseTrackBinding(trackName: string): ParsedBinding {
  let clean = trackName;
  if (clean.startsWith(".")) clean = clean.slice(1);
  const dot = clean.lastIndexOf(".");
  let nodeName = "";
  let prop = clean;
  if (dot >= 0) {
    nodeName = clean.slice(0, dot);
    prop = clean.slice(dot + 1);
  }
  let index = -1;
  const br = prop.indexOf("[");
  if (br >= 0 && prop.endsWith("]")) {
    index = parseInt(prop.slice(br + 1, -1), 10);
    prop = prop.slice(0, br);
  }
  return { nodeName, prop, index };
}

export class AnimationAction {
  readonly mixer: AnimationMixer;
  readonly clip: AnimationClip;
  readonly localRoot: Object3D | null;
  time = 0;
  timeScale = 1;
  weight = 1;
  loop: number = LoopRepeat;
  repetitions = Infinity;
  clampWhenFinished = false;
  enabled = true;
  paused = false;
  private _playing = false;

  constructor(mixer: AnimationMixer, clip: AnimationClip, localRoot: Object3D | null = null) {
    this.mixer = mixer;
    this.clip = clip;
    this.localRoot = localRoot;
  }

  play(): this {
    this._playing = true;
    this.paused = false;
    return this;
  }

  stop(): this {
    this._playing = false;
    this.time = 0;
    return this;
  }

  reset(): this {
    this.paused = false;
    this.enabled = true;
    this.time = 0;
    return this;
  }

  isRunning(): boolean {
    return this._playing && this.enabled && !this.paused;
  }

  setLoop(mode: number, repetitions: number): this {
    this.loop = mode;
    this.repetitions = repetitions;
    return this;
  }

  setEffectiveWeight(weight: number): this {
    this.weight = weight;
    return this;
  }

  getEffectiveWeight(): number {
    return this.enabled ? this.weight : 0;
  }

  setEffectiveTimeScale(scale: number): this {
    this.timeScale = scale;
    return this;
  }

  setDuration(duration: number): this {
    if (duration > 0 && this.clip.duration > 0) {
      this.timeScale = this.clip.duration / duration;
    }
    return this;
  }

  _evalClipTime(globalTime: number): number {
    const dur = this.clip.duration;
    if (dur <= 1e-6) return 0;
    const raw = globalTime * this.timeScale;
    if (this.loop === LoopOnce) {
      if (raw >= dur) return this.clampWhenFinished ? dur : dur;
      if (raw < 0) return 0;
      return raw;
    }
    if (this.loop === LoopPingPong) {
      const cycle = Math.floor(raw / dur);
      if (cycle >= this.repetitions) return this.repetitions % 2 === 1 ? dur : 0;
      const rem = ((raw % dur) + dur) % dur;
      return (cycle & 1) === 1 ? dur - rem : rem;
    }
    // LoopRepeat
    const cycle = Math.floor(raw / dur);
    if (cycle >= this.repetitions) return dur;
    return ((raw % dur) + dur) % dur;
  }
}

const _tmpV = new Vector3();
const _tmpQ = new Quaternion();

export class AnimationMixer {
  readonly root: Object3D;
  time = 0;
  timeScale = 1;
  private _actions: AnimationAction[] = [];

  constructor(root: Object3D) {
    this.root = root;
  }

  clipAction(clip: AnimationClip, optionalRoot?: Object3D): AnimationAction {
    const targetRoot = optionalRoot || null;
    for (let i = 0; i < this._actions.length; i++) {
      const a = this._actions[i];
      if (a.clip === clip && a.localRoot === targetRoot) return a;
    }
    const act = new AnimationAction(this, clip, targetRoot);
    this._actions.push(act);
    return act;
  }

  existingAction(clip: AnimationClip, optionalRoot?: Object3D): AnimationAction | null {
    const targetRoot = optionalRoot || null;
    for (let i = 0; i < this._actions.length; i++) {
      const a = this._actions[i];
      if (a.clip === clip && a.localRoot === targetRoot) return a;
    }
    return null;
  }

  stopAllAction(): this {
    for (let i = 0; i < this._actions.length; i++) this._actions[i].stop();
    return this;
  }

  // Deterministic absolute-time evaluation (ideal for useFrame(): mixer.setTime(f.exact / f.fps)).
  setTime(timeInSeconds: number): this {
    this.time = timeInSeconds;
    this._applyAt(this.time * this.timeScale);
    return this;
  }

  update(deltaTime: number): this {
    this.time += deltaTime * this.timeScale;
    this._applyAt(this.time);
    return this;
  }

  private _applyAt(globalTime: number): void {
    const active: AnimationAction[] = [];
    for (let i = 0; i < this._actions.length; i++) {
      const a = this._actions[i];
      if (a.isRunning() && a.weight > 0) active.push(a);
    }
    if (active.length === 0) return;

    // Accumulate weighted track evaluations per (targetObject, prop).
    interface Accum {
      obj: any;
      prop: string;
      index: number;
      isQuat: boolean;
      isBool: boolean;
      wSum: number;
      val: Float32Array;
    }
    const accums = new Map<string, Accum>();
    const scratch = new Float32Array(16);

    for (let ai = 0; ai < active.length; ai++) {
      const act = active[ai];
      const clipT = act._evalClipTime(globalTime);
      act.time = clipT;
      const root = act.localRoot || this.root;
      const tracks = act.clip.tracks;
      const w = act.weight;

      for (let ti = 0; ti < tracks.length; ti++) {
        const tr = tracks[ti];
        const bind = parseTrackBinding(tr.name);
        const obj: any = bind.nodeName ? root.getObjectByName(bind.nodeName) : root;
        if (!obj) continue;
        const stride = tr.getValueSize();
        const res = tr.evaluate(clipT, scratch);
        const key = `${bind.nodeName}|${bind.prop}|${bind.index}`;
        const isQuat = bind.prop === "quaternion" || tr.ValueTypeName === "quaternion";
        const isBool = bind.prop === "visible" || tr.ValueTypeName === "bool";

        let acc = accums.get(key);
        if (!acc) {
          const v = new Float32Array(stride);
          for (let k = 0; k < stride; k++) v[k] = res[k];
          acc = { obj, prop: bind.prop, index: bind.index, isQuat, isBool, wSum: w, val: v };
          accums.set(key, acc);
        } else {
          const newSum = acc.wSum + w;
          const blend = w / newSum;
          if (isQuat && stride === 4) {
            _qa.set(acc.val[0], acc.val[1], acc.val[2], acc.val[3]);
            _qb.set(res[0], res[1], res[2], res[3]);
            _qa.slerp(_qb, blend);
            acc.val[0] = _qa.x; acc.val[1] = _qa.y; acc.val[2] = _qa.z; acc.val[3] = _qa.w;
          } else if (isBool) {
            if (blend >= 0.5) acc.val[0] = res[0];
          } else {
            for (let k = 0; k < stride; k++) {
              acc.val[k] = acc.val[k] + (res[k] - acc.val[k]) * blend;
            }
          }
          acc.wSum = newSum;
        }
      }
    }

    accums.forEach((acc) => {
      const { obj, prop, index, val } = acc;
      if (prop === "position" && obj.position) {
        obj.position.set(val[0], val[1], val[2]);
      } else if (prop === "scale" && obj.scale) {
        obj.scale.set(val[0], val[1], val[2]);
      } else if (prop === "quaternion" && obj.quaternion) {
        _tmpQ.set(val[0], val[1], val[2], val[3]).normalize();
        obj.quaternion.copy(_tmpQ);
        if (obj.rotation) obj.rotation.setFromQuaternion(_tmpQ, obj.rotation.order);
      } else if (prop === "rotation" && obj.rotation) {
        obj.rotation.set(val[0], val[1], val[2]);
        if (obj.quaternion) obj.quaternion.setFromEuler(obj.rotation);
      } else if (prop === "visible") {
        obj.visible = val[0] >= 0.5;
      } else if (prop === "morphTargetInfluences" && Array.isArray(obj.morphTargetInfluences) && index >= 0) {
        obj.morphTargetInfluences[index] = val[0];
      } else if (prop in obj && typeof obj[prop] === "number") {
        obj[prop] = val[0];
      } else if (obj[prop] && typeof obj[prop].set === "function" && val.length >= 3) {
        _tmpV.set(val[0], val[1], val[2]);
        obj[prop].copy(_tmpV);
      }
    });
  }
}
