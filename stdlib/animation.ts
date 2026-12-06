// Animation, interpolation, spring physics, and transform utilities
// ("@anonmotion/animation", "anonmotion/animation", "anon:animation").
declare const globalThis: any;
import { resolveEasing } from "./easing";

export function interpolate(input: number, inputRange: number[], outputRange: number[], options?: any): number {
  const n = inputRange.length;
  if (n < 2 || n !== outputRange.length) throw new Error("interpolate requires inputRange and outputRange of equal length >= 2");
  const opt = options || {};
  const left = opt.extrapolateLeft || opt.extrapolate || "clamp";
  const right = opt.extrapolateRight || opt.extrapolate || "clamp";
  const easeFn = resolveEasing(opt.easing ?? opt.ease);
  const last = n - 1;
  if (input < inputRange[0]) { if (left === "clamp") return outputRange[0]; if (left === "identity") return input; }
  if (input > inputRange[last]) { if (right === "clamp") return outputRange[last]; if (right === "identity") return input; }
  let i = 0;
  while (i < last - 1 && input > inputRange[i + 1]) i++;
  const span = inputRange[i + 1] - inputRange[i];
  let t = span === 0 ? 0 : (input - inputRange[i]) / span;
  if (easeFn && t >= 0 && t <= 1) t = easeFn(t);
  return outputRange[i] + t * (outputRange[i + 1] - outputRange[i]);
}

export function interpolateColor(value: number, inputRange: number[], outputColors: string[], options?: any): string {
  const opt = options || {}, rawEase = opt.easing ?? opt.ease;
  if (typeof rawEase === "function") {
    const indices = inputRange.map((_, idx) => idx);
    return globalThis.__am.interpolateColor(interpolate(value, inputRange, indices, { easing: rawEase }), indices, outputColors, { oklab: !!opt.oklab });
  }
  return globalThis.__am.interpolateColor(value, inputRange, outputColors, opt);
}

export const interpolateColors = interpolateColor;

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

export function spring(options?: any): number {
  if (options && typeof options === "object" && options.config && typeof options.config === "object") {
    const cur = globalThis.__am?.currentFrame ? globalThis.__am.currentFrame() : null;
    const frame = typeof options.frame === "number" ? options.frame : cur ? cur.exact : 0;
    const fps = typeof options.fps === "number" && options.fps > 0 ? options.fps : cur ? cur.fps : 30;
    return closedFormSpring(frame, fps, typeof options.from === "number" ? options.from : 0, typeof options.to === "number" ? options.to : 1, options.config);
  }
  return globalThis.__am.spring(options);
}

export const springIn = (frames: number, options?: any): number => globalThis.__am.springIn(frames, options);

export function measureSpring(opts?: any): number {
  const fps = opts?.fps || 30, threshold = opts?.threshold || 0.005, cfg = opts?.config || {}, maxFrames = Math.ceil(fps * 15);
  for (let f = 0, settled = 0; f <= maxFrames; f++) {
    if (Math.abs(1 - spring({ frame: f, fps, config: cfg })) < threshold) {
      if (++settled >= 3) return Math.max(1, f - 2);
    } else settled = 0;
  }
  return maxFrames;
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
