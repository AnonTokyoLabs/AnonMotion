// Per-element motion trail & local shutter blur components
// ("@anonmotion/motion-blur", "anonmotion/motion-blur", "anon:motion-blur").
import { Freeze, Layer, useFrame } from "./core";
import { jsx } from "./jsx-runtime";

function temporalLayers(children: any, prefix: string, count: number, sample: (i: number) => [number, number] | null) {
  const out: any[] = [];
  for (let i = 0; i < count; i++) {
    const s = sample(i);
    if (s) out.push(jsx(Layer, { opacity: s[1], children: Freeze({ frame: s[0], children }) }, `${prefix}-${i}`));
  }
  return jsx(Layer, { children: out });
}

export function Trail(props: any) {
  const p = props || {}, f = useFrame();
  const layers = Math.max(1, Math.min(24, Math.round(p.layers ?? 6))), lag = p.lagInFrames ?? 1;
  const baseOpacity = Math.max(0, Math.min(1, p.trailOpacity ?? 0.55));
  return temporalLayers(p.children, "trail", layers, (idx) => {
    const i = layers - 1 - idx;
    const op = i === 0 ? 1 : baseOpacity * Math.pow(1 - i / layers, 1.35);
    return op > 0.004 ? [Math.max(0, Math.round(f.index - i * lag)), op] : null;
  });
}

export function CameraMotionBlur(props: any) {
  const p = props || {}, f = useFrame();
  const samples = Math.max(1, Math.min(16, Math.round(p.samples ?? 4)));
  const shutter = Math.max(0, Math.min(360, p.shutterAngle ?? 180)) / 360;
  return temporalLayers(p.children, "cmb", samples, (i) => [
    Math.max(0, Math.round(f.index - (samples > 1 ? i / (samples - 1) : 0) * shutter * 2)),
    1 / (i + 1),
  ]);
}
