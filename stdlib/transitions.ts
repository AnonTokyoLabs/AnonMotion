// Scene transition engine in pure JS ("@anonmotion/transitions", "anonmotion/transitions", "anon:transitions").
import { Layer, Sequence, useFrame, useVideoConfig } from "./core";
import { interpolate, measureSpring, spring } from "./animation";
import { resolveEasing } from "./easing";
import { jsx } from "./jsx-runtime";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function linearTiming(opts: { durationInFrames: number; easing?: any }) {
  const dur = Math.max(1, Math.round(opts.durationInFrames || 15));
  const easeFn = resolveEasing(opts.easing);
  return {
    getDurationInFrames: () => dur,
    getProgress: ({ frame }: { frame: number }) => {
      const raw = clamp01(frame / Math.max(1, dur - 1));
      return easeFn ? easeFn(raw) : raw;
    },
  };
}

export function springTiming(opts?: any) {
  const cfg = opts?.config || { damping: 200 };
  const explicitDur = opts?.durationInFrames;
  const threshold = opts?.durationRestThreshold || 0.005;
  return {
    getDurationInFrames: ({ fps }: { fps: number }) =>
      explicitDur ? Math.max(1, Math.round(explicitDur)) : measureSpring({ fps, config: cfg, threshold }),
    getProgress: ({ frame, fps }: { frame: number; fps: number }) => spring({ frame, fps, config: cfg }),
  };
}

export const none = () => ({ name: "none", entering: () => ({}), exiting: () => ({}) });

export function fade(opts?: { shouldFadeOutExitingScene?: boolean }) {
  const fadeOut = opts?.shouldFadeOutExitingScene !== false;
  return {
    name: "fade",
    entering: (p: number) => ({ opacity: clamp01(p) }),
    exiting: (p: number) => (fadeOut ? { opacity: clamp01(1 - p) } : {}),
  };
}

// [prop, dimKey, enterSign]
const SLIDE_DIRS: Record<string, [string, "width" | "height", number]> = {
  "from-left": ["translateX", "width", -1],
  "from-right": ["translateX", "width", 1],
  "from-top": ["translateY", "height", -1],
  "from-bottom": ["translateY", "height", 1],
};

export function slide(opts?: { direction?: string }) {
  const [prop, dim, sign] = SLIDE_DIRS[opts?.direction || "from-right"] || SLIDE_DIRS["from-right"];
  return {
    name: "slide",
    entering: (p: number, dims: any) => ({ [prop]: sign * dims[dim] * (1 - p) }),
    exiting: (p: number, dims: any) => ({ [prop]: -sign * dims[dim] * p }),
  };
}

export function wipe(opts?: { direction?: string }) {
  const [prop, dim, sign] = SLIDE_DIRS[opts?.direction || "from-left"] || SLIDE_DIRS["from-left"];
  return {
    name: "wipe",
    entering: (p: number, dims: any) => ({ [prop]: sign * dims[dim] * (1 - p), clip: true }),
    exiting: (p: number) => ({ opacity: interpolate(p, [0.7, 1], [1, 0]) }),
  };
}

export function flip(opts?: { direction?: string; perspective?: number }) {
  const dir = opts?.direction || "from-left";
  const perspective = opts?.perspective || 1000;
  const axis = dir === "from-top" || dir === "from-bottom" ? "rotateX" : "rotateY";
  const sign = dir === "from-right" || dir === "from-bottom" ? -1 : 1;
  return {
    name: "flip",
    entering: (p: number) => ({ [axis]: sign * (1 - p) * 180, perspective, backfaceHidden: true, opacity: p >= 0.5 ? 1 : 0 }),
    exiting: (p: number) => ({ [axis]: -sign * p * 180, perspective, backfaceHidden: true, opacity: p < 0.5 ? 1 : 0 }),
  };
}

export const clockWipe = () => ({
  name: "clockWipe",
  entering: (p: number) => ({ scale: 0.92 + 0.08 * p, rotate: (1 - p) * -12, opacity: clamp01(p * 1.4) }),
  exiting: (p: number) => ({ scale: 1 + 0.05 * p, opacity: clamp01(1 - p) }),
});

const TS_SEQ = "__TransitionSeriesSequence", TS_TRANS = "__TransitionSeriesTransition", TS_OVERLAY = "__TransitionSeriesOverlay";

function flattenChildren(input: any): any[] {
  if (input == null || typeof input === "boolean") return [];
  return Array.isArray(input) ? input.flatMap(flattenChildren) : [input];
}

function TransitionSeriesRoot(props: { children?: any }) {
  const items = flattenChildren(props?.children);
  const frameInfo = useFrame(), cfg = useVideoConfig();
  const fps = frameInfo.fps || cfg.fps || 30, dipScale = cfg.scale > 0 ? cfg.scale : 1;
  const dims = { width: cfg.width / dipScale, height: cfg.height / dipScale };
  const seqs: any[] = [], overlays: any[] = [];
  let cursor = 0;

  for (let i = 0; i < items.length; i++) {
    const node = items[i];
    if (!node || typeof node !== "object") continue;
    const p = node.props || {};
    if (node.type === TS_SEQ) {
      const dur = Math.max(1, Math.round(p.durationInFrames ?? p.duration ?? 30));
      const from = Math.max(0, cursor + Math.round(p.offset || 0));
      seqs.push({ from, duration: dur, children: p.children, enterTrans: node.__amPendingEnter });
      delete node.__amPendingEnter;
      cursor = from + dur;
    } else if (node.type === TS_TRANS) {
      const timing = p.timing || linearTiming({ durationInFrames: 15 });
      const presentation = p.presentation || fade();
      const dur = Math.max(1, timing.getDurationInFrames({ fps }));
      const trans = { from: Math.max(0, cursor - dur), dur, timing, presentation };
      if (seqs.length) seqs[seqs.length - 1].exitTrans = trans;
      cursor = trans.from;
      const next = items.slice(i + 1).find((n) => n && typeof n === "object" && n.type === TS_SEQ);
      if (next) next.__amPendingEnter = trans;
    } else if (node.type === TS_OVERLAY) {
      const dur = Math.max(1, Math.round(p.durationInFrames ?? p.duration ?? 15));
      overlays.push({ from: Math.max(0, cursor - Math.floor(dur / 2)), duration: dur, children: p.children });
    }
  }

  const cur = frameInfo.index;
  const applyTrans = (dst: any, tr: any, mode: "entering" | "exiting") => {
    if (tr && cur >= tr.from && cur < tr.from + tr.dur) {
      Object.assign(dst, tr.presentation[mode](tr.timing.getProgress({ frame: cur - tr.from, fps }), dims));
    }
  };

  return [
    ...seqs.map((s, i) => {
      const style: any = { children: s.children };
      applyTrans(style, s.enterTrans, "entering");
      applyTrans(style, s.exitTrans, "exiting");
      return jsx(Sequence, { from: s.from, duration: s.duration, children: jsx(Layer, style) }, "ts-seq-" + i);
    }),
    ...overlays.map((ov, i) => jsx(Sequence, { from: ov.from, duration: ov.duration, children: ov.children }, "ts-ov-" + i)),
  ];
}

export const TransitionSeries = Object.assign(TransitionSeriesRoot, {
  Sequence: TS_SEQ,
  Transition: TS_TRANS,
  Overlay: TS_OVERLAY,
});
