// Declarative motion timing & animation components re-exported by "@anonmotion/animation" and "anonmotion".
import { random, useFrame, useVideoConfig } from "./core";
import { resolveEasing } from "./easing";
import { interpolate, interpolateColor } from "./animation";
import { Box, Canvas, Column, Row, Text } from "./ui";
import { jsx } from "./jsx-runtime";

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

function flattenChildren(input: any, out: any[] = []): any[] {
  if (input == null || typeof input === "boolean") return out;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) flattenChildren(input[i], out);
  } else {
    out.push(input);
  }
  return out;
}

function extractPlainText(input: any): string {
  if (input == null || typeof input === "boolean") return "";
  if (typeof input === "string" || typeof input === "number") return String(input);
  if (Array.isArray(input)) return input.map(extractPlainText).join("");
  if (typeof input === "object" && input.props && input.props.children !== undefined) {
    return extractPlainText(input.props.children);
  }
  return "";
}

function staggerSlot(index: number, count: number, direction: string, seed: string | number): number {
  if (count <= 1) return 0;
  switch (direction) {
    case "reverse":
      return count - 1 - index;
    case "center":
      return Math.abs(index - (count - 1) / 2);
    case "random":
      return random(`${seed}-${index}`) * (count - 1);
    default:
      return index;
  }
}

export function useMotionTiming(options?: any) {
  const opt = options || {};
  const f = useFrame();
  const baseFrame = typeof opt.frame === "number" ? opt.frame : f.exact;
  const effectiveFrame = baseFrame + (typeof opt.cycleOffset === "number" ? opt.cycleOffset : 0);

  let baseStart = typeof opt.delay === "number" ? opt.delay : 0;
  let duration = typeof opt.duration === "number" ? opt.duration : 30;
  if (Array.isArray(opt.frames) && opt.frames.length >= 2) {
    baseStart = Number(opt.frames[0]) || 0;
    duration = Math.max(0, (Number(opt.frames[1]) || 0) - baseStart);
  }

  const stagger = typeof opt.stagger === "number" && opt.stagger > 0 ? opt.stagger : 0;
  const index = typeof opt.index === "number" ? opt.index : 0;
  const count = typeof opt.count === "number" && opt.count > 0 ? opt.count : 1;
  const dir = opt.staggerDirection || "forward";
  const seed = opt.seed !== undefined ? opt.seed : "stagger";

  const startFrame = baseStart + staggerSlot(index, count, dir, seed) * stagger;
  const endFrame = startFrame + duration;
  const localFrame = effectiveFrame - startFrame;
  const progress = duration <= 0 ? (localFrame >= 0 ? 1 : 0) : clamp01(localFrame / duration);
  const easeFn = resolveEasing(opt.easing ?? opt.ease);
  const eased = easeFn ? easeFn(progress) : progress;

  return {
    frame: localFrame,
    progress,
    eased,
    startFrame,
    endFrame,
    duration,
    started: localFrame >= 0,
    finished: effectiveFrame >= endFrame,
  };
}

function evalNumKeyframes(val: any, t: number): number | undefined {
  if (val === undefined || val === null) return undefined;
  if (typeof val === "number") return val;
  if (Array.isArray(val) && val.length > 0) return interpolate(t, [0, 1], val);
  return undefined;
}

function evalColorKeyframes(val: any, t: number, oklab: boolean): string | undefined {
  if (val === undefined || val === null) return undefined;
  if (typeof val === "string") return val;
  if (Array.isArray(val) && val.length > 0) return interpolateColor(t, [0, 1], val, { oklab });
  return undefined;
}

function computeMotionStyle(transition: any, t: number): Record<string, any> {
  if (!transition) return {};
  const oklab = transition.oklab !== false;
  const out: Record<string, any> = {};

  const x = evalNumKeyframes(transition.x, t);
  const y = evalNumKeyframes(transition.y, t);
  const z = evalNumKeyframes(transition.z, t);
  if (x !== undefined) out.translateX = x;
  if (y !== undefined) out.translateY = y;
  if (z !== undefined) out.translateZ = z;

  const sc = evalNumKeyframes(transition.scale, t);
  const sx = evalNumKeyframes(transition.scaleX, t);
  const sy = evalNumKeyframes(transition.scaleY, t);
  if (sx !== undefined || sy !== undefined) {
    out.scale = [sx ?? sc ?? 1, sy ?? sc ?? 1];
  } else if (sc !== undefined) {
    out.scale = sc;
  }

  const rot = evalNumKeyframes(transition.rotate, t);
  const rotX = evalNumKeyframes(transition.rotateX, t);
  const rotY = evalNumKeyframes(transition.rotateY, t);
  if (rot !== undefined) out.rotate = rot;
  if (rotX !== undefined) out.rotateX = rotX;
  if (rotY !== undefined) out.rotateY = rotY;

  const kx = evalNumKeyframes(transition.skewX, t);
  const ky = evalNumKeyframes(transition.skewY, t);
  if (kx !== undefined || ky !== undefined) out.skew = [kx ?? 0, ky ?? 0];

  const opacity = evalNumKeyframes(transition.opacity, t);
  if (opacity !== undefined) out.opacity = opacity;

  const blur = evalNumKeyframes(transition.blur, t);
  if (blur !== undefined) out.blur = Math.max(0, blur);

  const color = evalColorKeyframes(transition.color, t, oklab);
  if (color !== undefined) out.color = color;

  const bg = evalColorKeyframes(transition.backgroundColor, t, oklab);
  if (bg !== undefined) out.backgroundColor = bg;

  if (typeof transition.perspective === "number") out.perspective = transition.perspective;
  return out;
}

function stripProps(src: any, keys: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  if (!src) return out;
  for (const k of Object.keys(src)) {
    if (keys.indexOf(k) < 0) out[k] = src[k];
  }
  return out;
}

const TEXT_PROP_KEYS = new Set([
  "fontSize", "bold", "fontWeight", "font", "fontFamily",
  "italic", "fontStyle", "textDecoration",
  "color", "textColor", "letterSpacing", "lineHeight", "textAlign",
  "textStroke", "textShadow",
]);

function splitTextAndBoxProps(src: any): { textProps: Record<string, any>; boxProps: Record<string, any> } {
  const textProps: Record<string, any> = {};
  const boxProps: Record<string, any> = {};
  const merged = Object.assign({}, src?.style || null, src || null);
  delete merged.style;
  for (const k of Object.keys(merged)) {
    if (TEXT_PROP_KEYS.has(k)) textProps[k] = merged[k];
    else boxProps[k] = merged[k];
  }
  return { textProps, boxProps };
}

function parseNumericSize(val: any, fallback: number): number {
  if (typeof val === "number" && isFinite(val) && val > 0) return val;
  if (typeof val === "string") {
    const n = parseFloat(val);
    if (isFinite(n) && n > 0) return n;
  }
  return fallback;
}

export function StaggeredMotion(props: any) {
  const p = props || {};
  const tr = p.transition || {};
  const containerProps = stripProps(p, ["transition", "cycleOffset", "direction", "children", "key"]);
  const baseCycle = (typeof tr.cycleOffset === "number" ? tr.cycleOffset : 0) +
    (typeof p.cycleOffset === "number" ? p.cycleOffset : 0);

  const items = flattenChildren(p.children);
  const stagger = typeof tr.stagger === "number" && tr.stagger > 0 ? tr.stagger : 0;

  if (stagger > 0 && items.length > 1) {
    if (p.direction && !containerProps.flexDirection) containerProps.flexDirection = p.direction;
    const wrapped = items.map((child, idx) => {
      const timing = useMotionTiming({ ...tr, cycleOffset: baseCycle, index: idx, count: items.length });
      const animStyle = computeMotionStyle(tr, timing.eased);
      const childKey = child && typeof child === "object" && child.key != null ? child.key : idx;
      return jsx(Box, { ...animStyle, children: child }, childKey);
    });
    return jsx(Box, { ...containerProps, children: wrapped }, p.key);
  }

  const timing = useMotionTiming({ ...tr, cycleOffset: baseCycle, index: 0, count: 1 });
  const animStyle = computeMotionStyle(tr, timing.eased);
  return jsx(Box, { ...containerProps, ...animStyle, children: p.children }, p.key);
}

export function AnimatedText(props: any) {
  const p = props || {};
  const tr = p.transition || {};
  const f = useFrame();
  const rest = stripProps(p, ["text", "children", "transition", "key"]);
  const { textProps, boxProps } = splitTextAndBoxProps(rest);
  const fontSize = parseNumericSize(textProps.fontSize, 32);

  let rawText = p.text !== undefined ? String(p.text) : extractPlainText(p.children);
  let frameOverride = tr.frame;

  if (tr.cycle && Array.isArray(tr.cycle.texts) && tr.cycle.texts.length > 0) {
    const texts = tr.cycle.texts;
    const itemDur = Math.max(1, Math.round(tr.cycle.itemDuration || 60));
    const activeFrame = Math.max(0, typeof tr.frame === "number" ? tr.frame : f.exact);
    const rawIdx = Math.floor(activeFrame / itemDur);
    const idx = tr.cycle.loop === false ? Math.min(texts.length - 1, rawIdx) : rawIdx % texts.length;
    rawText = String(texts[idx]);
    frameOverride = activeFrame - rawIdx * itemDur;
  }

  const split = tr.split || "none";
  const stagger = typeof tr.splitStagger === "number" ? tr.splitStagger : (typeof tr.stagger === "number" ? tr.stagger : 0);

  if (split === "none") {
    const timing = useMotionTiming({ ...tr, frame: frameOverride, stagger: 0, index: 0, count: 1 });
    const animStyle = computeMotionStyle(tr, timing.eased);
    return jsx(Text, { ...boxProps, ...textProps, ...animStyle, children: rawText }, p.key);
  }

  const lines = rawText.split(/\r?\n/);

  if (split === "line") {
    const lineNodes = lines.map((line, i) => {
      const timing = useMotionTiming({ ...tr, frame: frameOverride, stagger, index: i, count: lines.length });
      const animStyle = computeMotionStyle(tr, timing.eased);
      return jsx(Text, { ...textProps, ...animStyle, children: line }, i);
    });
    return jsx(Column, { gap: boxProps.gap ?? Math.round(fontSize * 0.15), ...boxProps, children: lineNodes }, p.key);
  }

  if (split === "word") {
    const tokensByLine = lines.map((line) => line.split(/\s+/).filter(Boolean));
    const total = tokensByLine.reduce((acc, arr) => acc + arr.length, 0);
    let cursor = 0;
    const wordGap = Math.max(2, Math.round(fontSize * 0.28));
    const justify = textProps.textAlign === "center" ? "center" : textProps.textAlign === "end" ? "end" : boxProps.justify;

    const lineRows = tokensByLine.map((words, li) => {
      const nodes = words.map((word, wi) => {
        const idx = cursor++;
        const timing = useMotionTiming({ ...tr, frame: frameOverride, stagger, index: idx, count: Math.max(1, total) });
        const animStyle = computeMotionStyle(tr, timing.eased);
        return jsx(Text, { ...textProps, ...animStyle, children: word }, `${li}-${wi}`);
      });
      return jsx(Row, { flexWrap: "wrap", gap: wordGap, justify, children: nodes }, li);
    });
    if (lineRows.length === 1) {
      return jsx(Row, { flexWrap: "wrap", gap: wordGap, justify, ...boxProps, children: lineRows[0].props.children }, p.key);
    }
    return jsx(Column, { gap: boxProps.gap ?? Math.round(fontSize * 0.15), ...boxProps, children: lineRows }, p.key);
  }

  // split === "character"
  const charsByLine = lines.map((line) => Array.from(line));
  const total = charsByLine.reduce((acc, arr) => acc + arr.length, 0);
  let cursor = 0;
  const spaceWidth = Math.max(3, Math.round(fontSize * 0.3));
  const justify = textProps.textAlign === "center" ? "center" : textProps.textAlign === "end" ? "end" : boxProps.justify;

  const lineRows = charsByLine.map((chars, li) => {
    const nodes = chars.map((ch, ci) => {
      const idx = cursor++;
      const timing = useMotionTiming({ ...tr, frame: frameOverride, stagger, index: idx, count: Math.max(1, total) });
      const animStyle = computeMotionStyle(tr, timing.eased);
      if (ch === " ") {
        return jsx(Box, { width: spaceWidth, height: 1, opacity: animStyle.opacity }, `${li}-${ci}`);
      }
      return jsx(Text, { ...textProps, ...animStyle, children: ch }, `${li}-${ci}`);
    });
    return jsx(Row, { flexWrap: "wrap", justify, children: nodes }, li);
  });
  if (lineRows.length === 1) {
    return jsx(Row, { flexWrap: "wrap", justify, ...boxProps, children: lineRows[0].props.children }, p.key);
  }
  return jsx(Column, { gap: boxProps.gap ?? Math.round(fontSize * 0.15), ...boxProps, children: lineRows }, p.key);
}

const TYPO_ALPHABET = "abcdefghijklmnopqrstuvwxyz";

function buildTypeWriterTimeline(
  texts: readonly string[],
  typeSpeed: number,
  deleteSpeed: number,
  pauseAfterType: number,
  pauseAfterDelete: number,
  loop: boolean,
  errorRate: number,
  errorCorrectDelay: number,
  variance: number,
  seed: string | number,
) {
  const steps: { at: number; text: string; active: boolean }[] = [{ at: 0, text: "", active: false }];
  let t = 0;
  let stepId = 0;
  const clampedVar = Math.max(0, Math.min(0.8, variance));

  for (let ti = 0; ti < texts.length; ti++) {
    const chars = Array.from(String(texts[ti] ?? ""));
    let cur = "";
    for (let ci = 0; ci < chars.length; ci++) {
      const ch = chars[ci];
      const jitter = clampedVar > 0 ? 1 + (random(`${seed}-v-${stepId}`) * 2 - 1) * clampedVar : 1;
      const dur = Math.max(1, Math.round(typeSpeed * jitter));

      if (errorRate > 0 && ch.trim().length > 0 && random(`${seed}-e-${stepId}`) < errorRate) {
        let wrong = TYPO_ALPHABET[Math.floor(random(`${seed}-w-${stepId}`) * TYPO_ALPHABET.length)];
        if (wrong === ch.toLowerCase()) wrong = wrong === "z" ? "a" : String.fromCharCode(wrong.charCodeAt(0) + 1);
        t += dur;
        steps.push({ at: t, text: cur + wrong, active: true });
        t += Math.max(1, Math.round(errorCorrectDelay));
        steps.push({ at: t, text: cur, active: true });
      }

      t += dur;
      cur += ch;
      steps.push({ at: t, text: cur, active: true });
      stepId++;
    }

    const shouldDelete = ti < texts.length - 1 || loop;
    if (shouldDelete) {
      steps.push({ at: t, text: cur, active: false });
      t += Math.max(0, Math.round(pauseAfterType));
      for (let ci = chars.length - 1; ci >= 0; ci--) {
        t += Math.max(1, Math.round(deleteSpeed));
        cur = chars.slice(0, ci).join("");
        steps.push({ at: t, text: cur, active: true });
      }
      steps.push({ at: t, text: "", active: false });
      t += Math.max(0, Math.round(pauseAfterDelete));
    } else {
      steps.push({ at: t, text: cur, active: false });
    }
  }
  return { steps, totalFrames: Math.max(1, t) };
}

export function TypeWriter(props: any) {
  const p = props || {};
  const f = useFrame();
  const texts = Array.isArray(p.text) ? p.text : [p.text !== undefined ? String(p.text) : extractPlainText(p.children)];
  const delay = typeof p.delay === "number" ? p.delay : 0;
  const typeSpeed = typeof p.typeSpeed === "number" && p.typeSpeed > 0 ? p.typeSpeed : 2;
  const deleteSpeed = typeof p.deleteSpeed === "number" && p.deleteSpeed > 0 ? p.deleteSpeed : 1;
  const pauseAfterType = typeof p.pauseAfterType === "number" ? p.pauseAfterType : 30;
  const pauseAfterDelete = typeof p.pauseAfterDelete === "number" ? p.pauseAfterDelete : 10;
  const loop = p.loop !== undefined ? !!p.loop : false;
  const errorRate = typeof p.errorRate === "number" ? Math.max(0, Math.min(1, p.errorRate)) : 0;
  const errorCorrectDelay = typeof p.errorCorrectDelay === "number" ? p.errorCorrectDelay : 4;
  const variance = typeof p.variance === "number" ? p.variance : 0;
  const seed = p.seed !== undefined ? p.seed : "typewriter";

  const { steps, totalFrames } = buildTypeWriterTimeline(
    texts, typeSpeed, deleteSpeed, pauseAfterType, pauseAfterDelete,
    loop, errorRate, errorCorrectDelay, variance, seed,
  );

  const rawLocal = f.exact - delay;
  const localFrame = rawLocal < 0 ? -1 : (loop ? rawLocal % totalFrames : rawLocal);

  let visibleText = "";
  let activeTyping = false;
  if (localFrame >= 0) {
    let lo = 0, hi = steps.length - 1, best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (steps[mid].at <= localFrame) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    visibleText = steps[best].text;
    activeTyping = steps[best].active;
  }

  const rest = stripProps(p, [
    "text", "children", "delay", "typeSpeed", "deleteSpeed", "pauseAfterType", "pauseAfterDelete",
    "loop", "cursor", "cursorBlinkFrames", "cursorColor", "errorRate", "errorCorrectDelay",
    "seed", "variance", "key",
  ]);
  const { textProps, boxProps } = splitTextAndBoxProps(rest);

  const showCursor = p.cursor !== false;
  if (!showCursor) {
    return jsx(Text, { ...boxProps, ...textProps, children: visibleText }, p.key);
  }

  const cursorChar = typeof p.cursor === "string" ? p.cursor : "|";
  const blink = typeof p.cursorBlinkFrames === "number" && p.cursorBlinkFrames > 0 ? p.cursorBlinkFrames : 15;
  const cursorVisible = activeTyping || Math.floor(Math.max(0, f.exact) / blink) % 2 === 0;
  const cursorColor = p.cursorColor ?? textProps.color ?? textProps.textColor;

  return jsx(Row, {
    align: "center",
    ...boxProps,
    children: [
      jsx(Text, { ...textProps, children: visibleText }, "text"),
      jsx(Text, { ...textProps, color: cursorColor, opacity: cursorVisible ? 1 : 0, children: cursorChar }, "cursor"),
    ],
  }, p.key);
}

function formatGrouped(numStr: string, sep: string): string {
  const parts = numStr.split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return parts.join(".");
}

export function AnimatedCounter(props: any) {
  const p = props || {};
  const values = Array.isArray(p.values) && p.values.length > 0 ? p.values : [0];
  const timing = useMotionTiming({
    frame: p.frame,
    frames: p.frames,
    delay: p.delay,
    duration: p.duration,
    easing: p.easing ?? p.ease,
  });

  const val = interpolate(timing.eased, [0, 1], values);
  let formatted: string;
  if (typeof p.format === "function") {
    formatted = String(p.format(val));
  } else {
    const decimals = typeof p.toFixed === "number" && p.toFixed >= 0 ? Math.round(p.toFixed) : 0;
    formatted = val.toFixed(decimals);
    if (p.separator) {
      formatted = formatGrouped(formatted, typeof p.separator === "string" ? p.separator : ",");
    }
  }

  const prefix = p.prefix !== undefined ? String(p.prefix) : "";
  const postfix = p.postfix !== undefined ? String(p.postfix) : "";
  const rest = stripProps(p, [
    "values", "frame", "frames", "delay", "duration", "easing", "ease",
    "toFixed", "separator", "format", "prefix", "postfix", "children", "key",
  ]);
  return jsx(Text, { ...rest, children: `${prefix}${formatted}${postfix}` }, p.key);
}

interface NormalizedGradient {
  type: "linear" | "radial" | "conic";
  angle: number;
  centerX: number;
  centerY: number;
  radius: number;
  stops: { color: string; at: number }[];
}

function normalizeGradient(g: any): NormalizedGradient {
  const type = g?.type === "radial" || g?.type === "conic" ? g.type : "linear";
  let stops: { color: string; at: number }[];
  if (Array.isArray(g?.stops) && g.stops.length > 0) {
    stops = g.stops.map((st: any) => ({ color: String(st.color), at: Number(st.at) || 0 }));
    if (stops.length === 1) stops.push({ color: stops[0].color, at: 1 });
  } else if (Array.isArray(g?.colors) && g.colors.length > 0) {
    const n = g.colors.length;
    stops = g.colors.map((c: string, i: number) => ({ color: String(c), at: n > 1 ? i / (n - 1) : 0 }));
    if (stops.length === 1) stops.push({ color: stops[0].color, at: 1 });
  } else {
    const from = String(g?.from ?? "#000000");
    const to = String(g?.to ?? from);
    stops = [{ color: from, at: 0 }, { color: to, at: 1 }];
  }
  stops.sort((a, b) => a.at - b.at);
  return {
    type,
    angle: typeof g?.angle === "number" ? g.angle : 0,
    centerX: typeof g?.centerX === "number" ? g.centerX : 0.5,
    centerY: typeof g?.centerY === "number" ? g.centerY : 0.5,
    radius: typeof g?.radius === "number" ? g.radius : 0,
    stops,
  };
}

function resampleStops(stops: { color: string; at: number }[], count: number, oklab: boolean) {
  if (stops.length === count) return stops;
  const positions = stops.map((s) => s.at);
  const colors = stops.map((s) => s.color);
  const out: { color: string; at: number }[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const at = count > 1 ? i / (count - 1) : 0;
    out[i] = { color: interpolateColor(at, positions, colors, { oklab }), at };
  }
  return out;
}

export function GradientTransition(props: any) {
  const p = props || {};
  const cfg = useVideoConfig();
  const vp = cfg.viewport;
  const rawList = Array.isArray(p.gradients) && p.gradients.length > 0 ? p.gradients : [{ from: "#000000", to: "#000000" }];
  const grads = rawList.map(normalizeGradient);

  const defaultDur = Math.max(1, (cfg.durationInFrames || 30) - (typeof p.delay === "number" ? p.delay : 0));
  const timing = useMotionTiming({
    frame: p.frame,
    frames: p.frames,
    delay: p.delay,
    duration: p.duration !== undefined ? p.duration : defaultDur,
    easing: p.easing ?? p.ease,
  });

  const oklab = p.oklab !== false;
  let active: NormalizedGradient;
  if (grads.length === 1) {
    active = grads[0];
  } else {
    const scaled = timing.eased * (grads.length - 1);
    const seg = Math.max(0, Math.min(grads.length - 2, Math.floor(scaled)));
    const localT = clamp01(scaled - seg);
    const a = grads[seg], b = grads[seg + 1];
    const count = Math.max(a.stops.length, b.stops.length);
    const sA = resampleStops(a.stops, count, oklab);
    const sB = resampleStops(b.stops, count, oklab);
    const stops = new Array<{ color: string; at: number }>(count);
    for (let i = 0; i < count; i++) {
      stops[i] = {
        color: interpolateColor(localT, [0, 1], [sA[i].color, sB[i].color], { oklab }),
        at: sA[i].at + (sB[i].at - sA[i].at) * localT,
      };
    }
    active = {
      type: localT < 0.5 ? a.type : b.type,
      angle: a.angle + (b.angle - a.angle) * localT,
      centerX: a.centerX + (b.centerX - a.centerX) * localT,
      centerY: a.centerY + (b.centerY - a.centerY) * localT,
      radius: a.radius + (b.radius - a.radius) * localT,
      stops,
    };
  }

  const w = parseNumericSize(p.width ?? p.style?.width, vp.width);
  const h = parseNumericSize(p.height ?? p.style?.height, vp.height);
  const cornerRad = typeof p.cornerRadius === "number"
    ? p.cornerRadius
    : (typeof p.radius === "number" ? p.radius : (typeof p.borderRadius === "number" ? p.borderRadius : 0));

  const draw = (ctx: any) => {
    if (active.type === "radial") {
      ctx.fillRadialGradient(0, 0, w, h, {
        centerX: active.centerX,
        centerY: active.centerY,
        radius: active.radius,
        oklab,
        stops: active.stops,
      }, cornerRad);
    } else if (active.type === "conic") {
      ctx.fillConicGradient(0, 0, w, h, {
        angle: active.angle,
        centerX: active.centerX,
        centerY: active.centerY,
        oklab,
        stops: active.stops,
      }, cornerRad);
    } else {
      ctx.fillGradient(0, 0, w, h, {
        angle: active.angle,
        oklab,
        stops: active.stops,
      }, cornerRad);
    }
  };

  const rest = stripProps(p, [
    "gradients", "frame", "frames", "delay", "duration", "easing", "ease",
    "oklab", "cornerRadius", "children", "key",
  ]);
  const hasChildren = flattenChildren(p.children).length > 0;
  if (!hasChildren) {
    return jsx(Canvas, { fill: p.width === undefined && p.height === undefined && !p.style?.width && !p.style?.height, ...rest, draw }, p.key);
  }
  return jsx(Box, {
    fill: p.width === undefined && p.height === undefined && !p.style?.width && !p.style?.height,
    ...rest,
    children: [
      jsx(Canvas, { absolute: true, top: 0, left: 0, width: w, height: h, draw }, "__grad_bg"),
      p.children,
    ],
  }, p.key);
}
