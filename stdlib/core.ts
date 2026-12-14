// Core AnonMotion composition, timeline, and host bridge primitives.
declare const globalThis: any;
import { jsx } from "./jsx-runtime";

export const Fragment = "__Fragment", Sequence = "__Sequence", Loop = "__Loop", AbsoluteFill = "__Layer", Camera = "__Camera";
export const Composition = "__Composition", Folder = "__Folder";
export const Column = "Column", Row = "Row", Box = "Box", Text = "Text", Spacer = "Spacer";
export const Img = "Img";

export function Still(props: any) {
  return jsx(Composition, Object.assign({ durationInFrames: 1, fps: 1 }, props));
}

export const Series = Object.assign(
  function Series(props: any) { return jsx("__Series", props || null, props?.key); },
  { Sequence: "__SeriesSequence" },
);

export function Freeze(props: { frame: number; active?: boolean; children?: any }) {
  const p = props || { frame: 0 };
  if (p.active === false) return p.children ?? null;
  const outer = useFrame(), target = Math.round(p.frame || 0);
  return jsx(Sequence, { from: outer.index - target, duration: Math.max(outer.count, Math.abs(target) + 2, 1000000), layout: "none", children: p.children });
}

let nextCtxId = 1;
export function createContext<T>(defaultValue: T) {
  const id = nextCtxId++;
  function Provider(props: { value: T; children?: any }) {
    return jsx("__ContextProvider", { id, value: props?.value, children: props?.children });
  }
  return Object.assign(Provider, { id, defaultValue, Provider });
}

export function useContext<T>(ctx: any): T {
  return globalThis.__am.useContext(ctx.id, ctx.defaultValue);
}

export const useFrame = () => globalThis.__am.useFrame();
export const useCurrentFrame = (): number => globalThis.__am.useFrame().index;

export function useVideoConfig() {
  const cfg = globalThis.__am.useVideoConfig();
  const scale = cfg.scale > 0 ? cfg.scale : 1;
  const width = cfg.width / scale;
  const height = cfg.height / scale;
  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);
  cfg.viewport = {
    width,
    height,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    cx: width / 2,
    cy: height / 2,
    vw: width / 100,
    vh: height / 100,
    vmin: minDim / 100,
    vmax: maxDim / 100,
    aspectRatio: height > 0 ? width / height : 0,
  };
  return cfg;
}

export const useCurrentScale = (): number => globalThis.__am.useVideoConfig().scale || 1;
export const useAssets = () => globalThis.__am.useAssets();
export const getInputProps = () => globalThis.__am.getInputProps();
export const getStaticFiles = (subDir?: string) => globalThis.__am.getStaticFiles(subDir);
export const cancelRender = (reason: unknown): never => globalThis.__am.cancelRender(reason);
export const audio = (sound: any, options?: any) => globalThis.__am.audio(sound, options);

export function prefetch(src: string, options?: { kind?: "auto" | "image" | "audio" | "video" | "gif"; muted?: boolean }) {
  const res = globalThis.__am.prefetch(src, options || null);
  const free = () => {};
  const handle: any = {
    src: res.src,
    kind: res.kind,
    ready: !!res.ready,
    error: res.error || undefined,
    waitUntilDone: () => (res.error ? Promise.reject(new Error(res.error)) : Promise.resolve()),
    free,
  };
  if (typeof Symbol !== "undefined" && (Symbol as any).dispose) {
    handle[(Symbol as any).dispose] = free;
  }
  return handle;
}

export function Audio(props: any) {
  if (!props?.src || props.muted) return null;
  globalThis.__am.audio(props.src, props);
  return null;
}

export function Video(props: any) {
  const f = useFrame();
  if (props?.src?.audio && !props.muted) {
    audio(props.src.audio, {
      volume: props.volume, trimBefore: props.trimBefore, trimAfter: props.trimAfter,
      startFrom: props.startFrom, endAt: props.endAt, playbackRate: props.playbackRate, loop: props.loop,
      bus: props.bus, duck: props.duck,
    });
  }
  return jsx("__Video", Object.assign({}, props, { frame: props?.frame !== undefined ? props.frame : f.index }), props?.key ?? null);
}

export const OffthreadVideo = Video;

export const random = (seed?: string | number): number => globalThis.__am.random(seed);

export function randomFloat(seed: string | number, min: number, max: number): number {
  const lo = Math.min(min, max), hi = Math.max(min, max);
  return lo + random(seed) * (hi - lo);
}

export function randomInt(seed: string | number, min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max)), hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return Math.min(hi, Math.floor(lo + random(seed) * (hi - lo + 1)));
}

export function randomPick<T>(seed: string | number, items: readonly T[]): T {
  if (!items || items.length === 0) throw new Error("randomPick requires a non-empty array");
  return items[Math.floor(random(seed) * items.length)];
}

export const staticFile = (relPath: string): string => (!relPath ? "./" : "./" + String(relPath).replace(/^\/+/, ""));
