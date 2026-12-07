// Animated GIF & WebP component ("@anonmotion/gif", "anonmotion/gif", "anon:gif").
import { useFrame } from "./core";
import { jsx } from "./jsx-runtime";

export function Gif(props: any) {
  const f = useFrame();
  return jsx("__Gif", Object.assign({}, props, { frame: props?.frame !== undefined ? props.frame : f.index }), props?.key ?? null);
}

export const AnimatedImage = Gif;

export function getGifFrameIndex(gif: any, seconds: number, opts?: { loop?: boolean; playbackRate?: number }): number {
  const count = Math.max(1, gif.frameCount || 1), dur = gif.durationInSeconds || 0;
  if (count <= 1 || dur <= 0) return 0;
  const raw = seconds * (opts?.playbackRate > 0 ? opts.playbackRate : 1);
  const t = opts?.loop !== false ? ((raw % dur) + dur) % dur : Math.max(0, Math.min(dur - 1e-6, raw));
  return Math.min(count - 1, Math.floor((t / dur) * count));
}
