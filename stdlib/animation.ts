// Animation, interpolation, spring physics, and transform utilities
// ("@anonmotion/animation", "anonmotion/animation", "anon:animation").
declare const globalThis: any;
import { resolveEasing } from "./easing";

function resolveInputRange(inputRange: number[], outLen: number, fnName: string): number[] {
  const inLen = inputRange.length;
  if (outLen === 0 || inLen === 0) {
    throw new Error(`${fnName} requires non-empty inputRange and outputRange`);
  }
  if (outLen === 1 || inLen === outLen) return inputRange;
  if (inLen === 2) {
    const start = inputRange[0], span = inputRange[1] - start;
    const out = new Array<number>(outLen);
    for (let i = 0; i < outLen; i++) out[i] = start + (span * i) / (outLen - 1);
    return out;
  }
  throw new Error(`${fnName} requires inputRange of length 2 or equal to outputRange length (${outLen}), got ${inLen}`);
}

export function interpolate(input: number, inputRange: number[], outputRange: number[], options?: any): number {
  const range = resolveInputRange(inputRange, outputRange.length, "interpolate");
  const n = outputRange.length;
  if (n === 1) return outputRange[0];

  const opt = options || {};
  const left = opt.extrapolateLeft || opt.extrapolate || "clamp";
  const right = opt.extrapolateRight || opt.extrapolate || "clamp";
  const easeFn = resolveEasing(opt.easing ?? opt.ease);
  const last = n - 1;
  const desc = range[0] > range[last];

  if (desc ? input > range[0] : input < range[0]) {
    if (left === "clamp") return outputRange[0];
    if (left === "identity") return input;
  }
  if (desc ? input < range[last] : input > range[last]) {
    if (right === "clamp") return outputRange[last];
    if (right === "identity") return input;
  }

  let i = 0;
  if (desc) {
    while (i < last - 1 && input < range[i + 1]) i++;
  } else {
    while (i < last - 1 && input > range[i + 1]) i++;
  }
  const span = range[i + 1] - range[i];
  let t = span === 0 ? 0 : (input - range[i]) / span;
  if (easeFn && t >= 0 && t <= 1) t = easeFn(t);
  return outputRange[i] + t * (outputRange[i + 1] - outputRange[i]);
}

export function interpolateColor(value: number, inputRange: number[], outputColors: string[], options?: any): string {
  const range = resolveInputRange(inputRange, outputColors.length, "interpolateColor");
  const n = outputColors.length;
  if (n === 1) {
    return globalThis.__am.interpolateColor(0, [0, 1], [outputColors[0], outputColors[0]], { oklab: false });
  }
  const opt = options || {};
  const indices = new Array<number>(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  const p = interpolate(value, range, indices, { easing: opt.easing ?? opt.ease, extrapolate: "clamp" });
  return globalThis.__am.interpolateColor(p, indices, outputColors, { oklab: !!opt.oklab });
}

export const interpolateColors = interpolateColor;

function getCurrentFrameSafe(): any {
  try {
    return globalThis.__am?.useFrame ? globalThis.__am.useFrame() : null;
  } catch {
    return null;
  }
}

function closedFormSpring(frame: number, fps: number, from: number, to: number, cfg: any): number {
  if (frame <= 0) return from;
  const c = typeof cfg.damping === "number" && cfg.damping > 0 ? cfg.damping : 10;
  const m = typeof cfg.mass === "number" && cfg.mass > 0 ? cfg.mass : 1;
  const k = typeof cfg.stiffness === "number" && cfg.stiffness > 0 ? cfg.stiffness : 100;
  const t = frame / (fps > 0 ? fps : 30), zeta = c / (2 * Math.sqrt(k * m)), omega0 = Math.sqrt(k / m), x0 = to - from;
  let val: number;
  if (zeta < 1) {
    const omega1 = omega0 * Math.sqrt(1 - zeta * zeta), env = Math.exp(-zeta * omega0 * t);
    if (env < 1e-4) return to;
    val = to - env * (Math.sin(omega1 * t) * ((zeta * omega0 * x0) / omega1) + x0 * Math.cos(omega1 * t));
  } else {
    const delta = Math.exp(-omega0 * t) * (x0 + omega0 * x0 * t);
    if (Math.abs(delta) <= Math.abs(x0) * 1e-4) return to;
    val = to - delta;
  }
  return cfg.overshootClamping ? Math.max(Math.min(from, to), Math.min(Math.max(from, to), val)) : val;
}

const springDurCache = new Map<string, number>();

function measureSpringNatural(fps: number, options: any, threshold: number): number {
  const cfg = options?.config;
  const key = cfg
    ? `c|${fps}|${cfg.damping ?? 10}|${cfg.mass ?? 1}|${cfg.stiffness ?? 100}|${!!cfg.overshootClamping}|${threshold}`
    : `h|${fps}|${options?.preset ?? ""}|${options?.durationMs ?? ""}|${options?.bounce ?? ""}|${options?.damping ?? ""}|${options?.mass ?? ""}|${options?.stiffness ?? ""}|${threshold}`;
  const cached = springDurCache.get(key);
  if (cached !== undefined) return cached;
  const maxFrames = Math.ceil(fps * 15);
  let res = maxFrames;
  for (let f = 0, settled = 0; f <= maxFrames; f++) {
    const v = cfg
      ? closedFormSpring(f, fps, 0, 1, cfg)
      : globalThis.__am.spring({ ...options, frame: f, fps, from: 0, to: 1 });
    if (Math.abs(1 - v) < threshold) {
      if (++settled >= 3) { res = Math.max(1, f - 2); break; }
    } else {
      settled = 0;
    }
  }
  if (springDurCache.size >= 512) springDurCache.clear();
  springDurCache.set(key, res);
  return res;
}

export function spring(options?: any): number {
  if (!options || typeof options !== "object") {
    return globalThis.__am.spring(options);
  }
  const hasConfig = !!(options.config && typeof options.config === "object");
  const delay = typeof options.delay === "number" ? options.delay : 0;
  const durFrames = typeof options.durationInFrames === "number" && options.durationInFrames > 0 ? options.durationInFrames : 0;
  const reverse = !!options.reverse;

  if (!hasConfig && delay === 0 && durFrames === 0 && !reverse) {
    return globalThis.__am.spring(options);
  }

  const needCur = typeof options.frame !== "number" || !(options.fps > 0);
  const cur = needCur ? getCurrentFrameSafe() : null;
  const rawFrame = typeof options.frame === "number" ? options.frame : (cur ? cur.exact : 0);
  const fps = typeof options.fps === "number" && options.fps > 0 ? options.fps : (cur && cur.fps > 0 ? cur.fps : 30);
  const from = typeof options.from === "number" ? options.from : 0;
  const to = typeof options.to === "number" ? options.to : 1;
  const threshold = typeof options.durationRestThreshold === "number" && options.durationRestThreshold > 0 ? options.durationRestThreshold : 0.005;

  const evalAt = (tFrame: number, lo: number, hi: number): number =>
    hasConfig
      ? closedFormSpring(tFrame, fps, lo, hi, options.config)
      : globalThis.__am.spring({ ...options, frame: tFrame, fps, from: lo, to: hi });

  let f = rawFrame - delay;
  if (durFrames > 0) {
    if (reverse) f = durFrames - f;
    if (f <= 0) return from;
    if (f >= durFrames) return to;
    const nat = measureSpringNatural(fps, options, threshold);
    return evalAt(f * (nat / durFrames), from, to);
  }
  if (reverse) return evalAt(f, to, from);
  return evalAt(f, from, to);
}

export const springIn = (frames: number, options?: any): number => globalThis.__am.springIn(frames, options);

export function measureSpring(opts?: any): number {
  const fps = opts?.fps > 0 ? opts.fps : 30;
  const threshold = opts?.threshold ?? opts?.durationRestThreshold ?? 0.005;
  return measureSpringNatural(fps, { config: opts?.config || {} }, threshold);
}

export const stepFrame = (frame: number, step: number): number => (!step || step <= 1 ? Math.floor(frame) : Math.floor(frame / step) * step);

const unit = (v: number | string, u: string) => (typeof v === "number" ? `${v}${u}` : v);
export const makeTransform = (transforms: string[]) => transforms.filter(Boolean).join(" ");
export const translate = (x: number | string, y: number | string) => `translate(${unit(x, "px")}, ${unit(y, "px")})`;
export const translateX = (x: number | string) => `translateX(${unit(x, "px")})`;
export const translateY = (y: number | string) => `translateY(${unit(y, "px")})`;
export const scale = (s: number) => `scale(${s})`;
export const scaleX = (s: number) => `scaleX(${s})`;
export const scaleY = (s: number) => `scaleY(${s})`;
export const rotate = (deg: number | string) => `rotate(${unit(deg, "deg")})`;
export const skew = (x: number | string, y: number | string) => `skew(${unit(x, "deg")}, ${unit(y, "deg")})`;
export const skewX = (x: number | string) => `skewX(${unit(x, "deg")})`;
export const skewY = (y: number | string) => `skewY(${unit(y, "deg")})`;

export {
  useMotionTiming,
  StaggeredMotion,
  AnimatedText,
  TypeWriter,
  AnimatedCounter,
  GradientTransition,
} from "./motion";
