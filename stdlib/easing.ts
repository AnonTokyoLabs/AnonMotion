// Easing library ("@anonmotion/easing", "anonmotion/easing", "anon:easing").
export type EasingFunction = (t: number) => number;

const linear: EasingFunction = (t) => t;
const step0: EasingFunction = (t) => (t > 0 ? 1 : 0);
const step1: EasingFunction = (t) => (t >= 1 ? 1 : 0);
const quad: EasingFunction = (t) => t * t;
const cubic: EasingFunction = (t) => t * t * t;
const poly = (n: number): EasingFunction => (t) => Math.pow(t, n);
const quart: EasingFunction = (t) => t * t * t * t;
const quint: EasingFunction = (t) => t * t * t * t * t;
const sin: EasingFunction = (t) => 1 - Math.cos((t * Math.PI) / 2);
const circle: EasingFunction = (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t));
const exp: EasingFunction = (t) => (t <= 0 ? 0 : Math.pow(2, 10 * (t - 1)));
const back = (s = 1.70158): EasingFunction => (t) => t * t * ((s + 1) * t - s);
const elastic = (bounciness = 1): EasingFunction => {
  const p = bounciness * Math.PI;
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(Math.cos((t * Math.PI) / 2), 3) * Math.cos(t * p));
};

const bounce: EasingFunction = (t) => {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) { const t2 = t - 1.5 / 2.75; return 7.5625 * t2 * t2 + 0.75; }
  if (t < 2.5 / 2.75) { const t2 = t - 2.25 / 2.75; return 7.5625 * t2 * t2 + 0.9375; }
  const t2 = t - 2.625 / 2.75;
  return 7.5625 * t2 * t2 + 0.984375;
};

const easeInFn = (fn: EasingFunction): EasingFunction => fn;
const easeOutFn = (fn: EasingFunction): EasingFunction => (t) => 1 - fn(1 - t);
const easeInOutFn = (fn: EasingFunction): EasingFunction => (t) => (t < 0.5 ? fn(t * 2) / 2 : 1 - fn((1 - t) * 2) / 2);

// Analytic Newton-Raphson + bisection cubic-bezier(x1, y1, x2, y2) solver.
function bezier(x1: number, y1: number, x2: number, y2: number): EasingFunction {
  if (x1 === y1 && x2 === y2) return linear;
  const ax = 3 * x1 - 3 * x2 + 1, bx = 3 * x2 - 6 * x1, cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1, by = 3 * y2 - 6 * y1, cy = 3 * y1;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(u) - t;
      if (Math.abs(err) < 1e-6) return sampleY(u);
      const d = sampleDX(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    let lo = 0, hi = 1;
    u = t;
    for (let i = 0; i < 16; i++) {
      const x = sampleX(u);
      if (Math.abs(x - t) < 1e-6) break;
      if (t > x) lo = u; else hi = u;
      u = (lo + hi) * 0.5;
    }
    return sampleY(u);
  };
}

const easeInBezier = bezier(0.42, 0, 1, 1);
const easeOutBezier = bezier(0, 0, 0.58, 1);
const easeInOutBezier = bezier(0.42, 0, 0.58, 1);
const backDefault = back();
const easeInElastic: EasingFunction = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * ((2 * Math.PI) / 3));
};
const easeOutElastic = easeOutFn(easeInElastic);
const easeInOutElastic = easeInOutFn(easeInElastic);
const easeInBounce = easeOutFn(bounce);
const easeOutBounce = bounce;
const easeInOutBounce = easeInOutFn(easeInBounce);

const NAMED_CURVES = {
  linear,
  ease: easeInBezier,
  easeIn: easeInBezier,
  easeOut: easeOutBezier,
  easeInOut: easeInOutBezier,
  easeInQuad: quad,
  easeOutQuad: easeOutFn(quad),
  easeInOutQuad: easeInOutFn(quad),
  easeInCubic: cubic,
  easeOutCubic: easeOutFn(cubic),
  easeInOutCubic: easeInOutFn(cubic),
  easeInQuart: quart,
  easeOutQuart: easeOutFn(quart),
  easeInOutQuart: easeInOutFn(quart),
  easeInQuint: quint,
  easeOutQuint: easeOutFn(quint),
  easeInOutQuint: easeInOutFn(quint),
  easeInSine: sin,
  easeOutSine: easeOutFn(sin),
  easeInOutSine: easeInOutFn(sin),
  easeInExpo: exp,
  easeOutExpo: easeOutFn(exp),
  easeInOutExpo: easeInOutFn(exp),
  easeInCirc: circle,
  easeOutCirc: easeOutFn(circle),
  easeInOutCirc: easeInOutFn(circle),
  easeInBack: backDefault,
  easeOutBack: easeOutFn(backDefault),
  easeInOutBack: easeInOutFn(backDefault),
  easeInElastic,
  easeOutElastic,
  easeInOutElastic,
  easeInBounce,
  easeOutBounce,
  easeInOutBounce,
  bounce,
} as const;

export const Easing = {
  linear,
  step0,
  step1,
  ease: easeInBezier,
  quad,
  cubic,
  poly,
  sin,
  circle,
  exp,
  elastic,
  back,
  bounce,
  bezier,
  in: easeInFn,
  out: easeOutFn,
  inOut: easeInOutFn,
  ...NAMED_CURVES,
};

const NAMED_LOOKUP: Record<string, EasingFunction> = Object.create(null);
for (const [key, fn] of Object.entries(NAMED_CURVES)) {
  NAMED_LOOKUP[key] = fn;
  NAMED_LOOKUP[key.toLowerCase()] = fn;
}
NAMED_LOOKUP["ease-in"] = easeInBezier;
NAMED_LOOKUP["ease-out"] = easeOutBezier;
NAMED_LOOKUP["ease-in-out"] = easeInOutBezier;

export function resolveEasing(e: any): EasingFunction | null {
  if (!e) return null;
  if (typeof e === "function") return e;
  if (Array.isArray(e) && e.length >= 4) return bezier(Number(e[0]), Number(e[1]), Number(e[2]), Number(e[3]));
  const raw = String(e);
  return NAMED_LOOKUP[raw] ?? NAMED_LOOKUP[raw.toLowerCase().replace(/-/g, "")] ?? null;
}
