// 07-liquid front typography overlay (Canvas 2D) — faithful port of type.js.
import { flung, inv, smooth, W, H, type LiquidState } from "./scene";
import wordMetrics from "./word_metrics.json";

const LINES = [
  {
    text: "万物始于一滴",
    font: '600 44px "Noto Serif SC", "Microsoft YaHei", serif',
    y: 958,
    track: 14,
    color: [255, 232, 240] as const,
    alpha: 0.96,
    dx: 0,
  },
  {
    text: "EVERYTHING BEGINS AS A DROP",
    font: '600 20px "Inter", "Segoe UI", sans-serif',
    y: 999,
    track: 5.5,
    color: [255, 200, 224] as const,
    alpha: 0.70,
    dx: -1,
  },
];

export function drawLiquidType(ctx: any, S: LiquidState) {
  ctx.clearRect(0, 0, W, H);
  const rip = S.rip;
  if (!rip || rip.amp <= 0) return;

  const xR = wordMetrics.letters[3].bbox[2] - 4;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  LINES.forEach((l, li) => {
    ctx.font = l.font;
    const chars = [...l.text];
    const ws = chars.map((ch) => ctx.measureText(ch).width);
    const total = ws.reduce((a, b) => a + b, 0) + l.track * (chars.length - 1);
    let cx = xR + l.dx - total;

    chars.forEach((ch, ci) => {
      const gw = ws[ci];
      const gx = cx;
      cx += gw + l.track;

      const midX = gx + gw / 2;
      const tPass = 0.02 + Math.abs(midX - rip.x) / 2000 + li * 0.06;
      const k = inv(tPass, tPass + 0.30, rip.age);
      const a = smooth(k);
      if (a <= 0.001) return;
      const dy = 8 * (1 - flung(k));
      const blur = 4 * (1 - smooth(inv(0, 0.7, k)));

      ctx.save();
      ctx.globalAlpha = a * l.alpha;
      if (blur > 0.3) {
        ctx.shadowColor = `rgba(${l.color[0]},${l.color[1]},${l.color[2]},${0.55 * (1 - k)})`;
        ctx.shadowBlur = blur * 2.2;
      }
      ctx.fillStyle = `rgb(${l.color[0]},${l.color[1]},${l.color[2]})`;
      ctx.fillText(ch, gx, l.y + dy);
      ctx.restore();
    });
  });
}
