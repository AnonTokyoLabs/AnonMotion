// 12-aurora-glass — Wordmark ("Aurora" with glass ring replacing "o") + bilingual tagline.
// Lives BEHIND the frosted glass cards so the parting panes frost over the emerging letters!
import cues from "./cues.json";
import { W, H, WORD, WORD_SIZE, WORD_BASE, WC_Y, LETTER_X, LETTER_T, LETTER_CATCH, wordScale, riseA } from "./scene";

const FONT_WORD = '"Segoe UI Light", "Sora", "Inter", sans-serif';
const FONT_CN = '"Microsoft YaHei Light", "Microsoft YaHei", "HarmonyOS Sans SC", sans-serif';
const WHITE = (a: number) => `rgba(255,255,255,${a})`;

export function drawAuroraWordmark(ctx: any, t: number) {
  ctx.clearRect(0, 0, W, H);
  if (t < cues.word - 0.05) return;

  const ws = wordScale(t);
  ctx.save();
  ctx.setTransform(ws, 0, 0, ws, 960 * (1 - ws), WC_Y * (1 - ws));
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `200 ${WORD_SIZE}px ${FONT_WORD}`;

  for (let i = 0; i < WORD.length; i++) {
    const lt = LETTER_T[i];
    if (lt === null) continue; // the "o" is the live Liquid Glass ring lens
    const r = riseA(t, lt, 0.95);
    if (r.a <= 0) continue;

    ctx.globalAlpha = r.a;
    ctx.fillStyle = "#FFFFFF";
    const ck = Math.exp(-Math.pow((t - LETTER_CATCH[i]) / 0.055, 2));
    if (ck > 0.01) {
      ctx.shadowColor = `rgba(255,246,236,${0.9 * ck})`;
      ctx.shadowBlur = 22;
    } else {
      ctx.shadowBlur = 0;
      ctx.shadowColor = "rgba(0,0,0,0)";
    }
    ctx.fillText(WORD[i], LETTER_X[i], WORD_BASE + r.dy);
    if (ck > 0.01) {
      ctx.globalAlpha = r.a * 0.35 * ck;
      ctx.fillText(WORD[i], LETTER_X[i], WORD_BASE + r.dy);
      ctx.shadowBlur = 0;
      ctx.shadowColor = "rgba(0,0,0,0)";
    }
  }

  // Tagline: "Think in light. | 思考，自有光"
  const tg = riseA(t, cues.tagline, 0.95);
  if (tg.a > 0) {
    ctx.globalAlpha = tg.a;
    const y = 684 + tg.dy;
    const en = "Think in light.";
    ctx.font = `300 29px ${FONT_WORD}`;
    const ew = ctx.measureText(en).width;

    ctx.font = `300 28px ${FONT_CN}`;
    const TR = 2.5;
    const cnChars = [..."思考，自有光"];
    const cnPos: [string, number][] = [];
    let px = 0;
    for (const ch of cnChars) {
      cnPos.push([ch, px]);
      px += ctx.measureText(ch).width + TR;
    }
    const cw = px - TR;
    const gap = 28;
    const total = ew + gap * 2 + 1 + cw;
    const x0 = 960 - total / 2;

    ctx.font = `300 29px ${FONT_WORD}`;
    ctx.fillStyle = WHITE(0.88);
    ctx.fillText(en, x0, y);

    ctx.fillStyle = WHITE(0.32);
    ctx.fillRect(Math.round(x0 + ew + gap), y - 23, 1, 27);

    ctx.font = `300 28px ${FONT_CN}`;
    ctx.fillStyle = WHITE(0.88);
    const cx0 = x0 + ew + gap * 2 + 1;
    for (const [ch, dx] of cnPos) {
      ctx.fillText(ch, cx0 + dx, y - 1);
    }
  }

  ctx.restore();
}
