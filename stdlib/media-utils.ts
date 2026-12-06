// Media metadata, FFT audio spectrum, and waveform visualization utilities
// ("@anonmotion/media-utils", "anonmotion/media-utils", "anon:media-utils").
declare const globalThis: any;

export const getAudioData = (src: any) => globalThis.__am.getAudioData(src);
export const getVideoMetadata = (src: any) => globalThis.__am.getVideoMetadata(src);

export function visualizeAudio(opts: any): number[] {
  return globalThis.__am.visualizeAudio(
    opts?.audioData?.id ?? 0, opts.frame ?? 0, opts.fps ?? 30, opts.numberOfSamples ?? 64,
    opts.smoothing !== undefined ? opts.smoothing : true, opts.minDb ?? -100, opts.maxDb ?? -30,
  );
}

export function visualizeAudioWaveform(opts: any): number[] {
  return globalThis.__am.visualizeAudioWaveform(
    opts?.audioData?.id ?? 0, opts.frame ?? 0, opts.fps ?? 30,
    opts.windowInSeconds ?? 0.05, opts.numberOfSamples ?? 64, !!opts.signed,
  );
}

export function createSmoothSvgPath(opts: { points: { x: number; y: number }[]; tension?: number }): string {
  const pts = Array.isArray(opts?.points) ? opts.points : [];
  if (!pts.length) return "";
  const f = (n: number) => n.toFixed(2);
  if (pts.length === 1) return `M ${f(pts[0].x)} ${f(pts[0].y)}`;
  const t = opts.tension ?? 0.2;
  const parts: string[] = [`M ${f(pts[0].x)} ${f(pts[0].y)}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    parts.push(`C ${f(p1.x + (p2.x - p0.x) * t)} ${f(p1.y + (p2.y - p0.y) * t)}, ${f(p2.x - (p3.x - p1.x) * t)} ${f(p2.y - (p3.y - p1.y) * t)}, ${f(p2.x)} ${f(p2.y)}`);
  }
  return parts.join(" ");
}
