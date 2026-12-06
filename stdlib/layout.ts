// Text measurement, glyph rasterization, and timing utilities
// ("@anonmotion/layout", "anonmotion/layout", "anon:layout").
declare const globalThis: any;

export function measureText(opts: any): { width: number; height: number } {
  const text = String(opts.text ?? ""), size = opts.fontSize > 0 ? opts.fontSize : 16;
  const fw = opts.fontWeight;
  const weight = typeof fw === "number" ? fw : fw === "bold" ? 700 : (typeof fw === "string" && !isNaN(parseInt(fw, 10)) ? parseInt(fw, 10) : 400);
  const m = globalThis.__am.measureText(text, size, weight, !!opts.italic, opts.fontFamily || "");
  const ls = opts.letterSpacing || 0;
  return { width: m.width + (ls && text.length > 1 ? ls * (text.length - 1) : 0), height: m.height };
}

export function fitText(opts: any): { fontSize: number; width: number; height: number } {
  const target = Math.max(1, opts.withinWidth);
  let lo = opts.minFontSize ?? 6, hi = opts.maxFontSize ?? 512, bestSize = lo;
  let best = measureText({ ...opts, fontSize: lo });
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5, m = measureText({ ...opts, fontSize: mid });
    if (m.width <= target) { bestSize = mid; best = m; lo = mid; } else hi = mid;
  }
  return { fontSize: Number(bestSize.toFixed(2)), width: best.width, height: best.height };
}

export function fillTextBox(opts: any) {
  const maxW = Math.max(1, opts.maxBoxWidth), maxLines = opts.maxLines ?? Infinity, lines: string[] = [];
  let exceedsBox = false;
  const add = (word: string) => {
    if (!lines.length) { lines.push(word); return { newLine: false, exceedsBox: lines.length > maxLines }; }
    const last = lines[lines.length - 1], candidate = last ? `${last} ${word}` : word;
    if (measureText({ text: candidate, fontSize: opts.fontSize, fontFamily: opts.fontFamily, fontWeight: opts.fontWeight }).width <= maxW) {
      lines[lines.length - 1] = candidate;
      return { newLine: false, exceedsBox };
    }
    lines.push(word);
    if (lines.length > maxLines) exceedsBox = true;
    return { newLine: true, exceedsBox };
  };
  if (opts.text) for (const word of opts.text.split(/\s+/).filter(Boolean)) add(word);
  return { lines, exceedsBox, add };
}

export function rasterizeGlyph(ch: string, size = 12, font = "", threshold = 105) {
  const g = globalThis.__am.rasterizeGlyph(ch, size, font, threshold);
  return { w: g.w, h: g.h, adv: g.adv, minY: g.minY, maxY: g.maxY, m: new Uint8Array(g.maskBuffer) };
}

export const framesFromSeconds = (seconds: number): number => Math.round(seconds * globalThis.__am.useVideoConfig().fps);
