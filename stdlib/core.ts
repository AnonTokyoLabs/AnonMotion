// Core AnonMotion composition, timeline, and host bridge primitives.
declare const globalThis: any;
import { jsx } from "./jsx-runtime";

export const Fragment = "__Fragment", Sequence = "__Sequence", Loop = "__Loop", Layer = "__Layer", Camera = "__Camera";
export const AbsoluteFill = "__Layer";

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

export function defineComposition(def: any) {
  if (!def || typeof def !== "object") throw new TypeError("defineComposition expects an object");
  if (typeof def.render !== "function") throw new TypeError("defineComposition requires a render(props, assets) function");
  return def;
}

export function defineProject(compositions: any[]) {
  if (!Array.isArray(compositions) || !compositions.length) throw new TypeError("defineProject expects a non-empty array of compositions");
  return { $$amProject: true, compositions };
}

export const useFrame = () => globalThis.__am.useFrame();
export const useCurrentFrame = (): number => globalThis.__am.useFrame().index;
export const useVideoConfig = () => globalThis.__am.useVideoConfig();
export const audio = (sound: any, options?: any) => globalThis.__am.audio(sound, options);

export function Audio(props: any) {
  if (!props?.src || props.muted) return null;
  globalThis.__am.audio(props.src, props);
  return null;
}

export const random = (seed?: string | number): number => globalThis.__am.random(seed);
export const staticFile = (relPath: string): string => (!relPath ? "./" : "./" + String(relPath).replace(/^\/+/, ""));
