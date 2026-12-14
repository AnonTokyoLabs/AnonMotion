import { Canvas } from "@anonmotion/canvas";
import { clamp, prog } from "../shared/math";
import cues from "./cues.json";
import { expoOut2, quartOut } from "./sim";

const FONT_EN = "Inter";
const FONT_ZH = '"Microsoft YaHei"';

function drawOverlay(ctx: any, t: number, openGrade: number) {
  const T0 = cues.tagline; // 8.0

  // 1. Progressive foreground DoF blush haze below y=700 as tagline arrives
  const dofAlpha = quartOut(prog(t, T0 - 0.2, 1.2));
  if (dofAlpha > 0.005) {
    ctx.save();
    ctx.globalAlpha = dofAlpha * 0.36;
    const g = ctx.createLinearGradient(0, 700, 0, 1080);
    g.addColorStop(0, "rgba(239,230,248,0)");
    g.addColorStop(0.35, "rgba(239,230,248,0.65)");
    g.addColorStop(1, "rgba(239,230,248,0.92)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 700, 1920, 380);
    ctx.restore();
  }

  // 2. Soft lilac elliptical scrim behind tagline (400, 722, 1120x250)
  const scrimAlpha = quartOut(prog(t, T0 - 0.1, 1.0));
  if (scrimAlpha > 0.005) {
    ctx.save();
    ctx.globalAlpha = scrimAlpha;
    ctx.translate(960, 847);
    ctx.scale(600, 140);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, "rgba(239,230,248,0.78)");
    rg.addColorStop(0.58, "rgba(239,230,248,0.58)");
    rg.addColorStop(1, "rgba(239,230,248,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Tagline Lockup at y = 792 (exact port of 04-3d-render/index.html)
  if (t >= T0 - 0.02) {
    const words = ["SOFTNESS", "CARRIES", "WEIGHT"];
    ctx.save();
    ctx.font = `600 32px ${FONT_EN}`;
    ctx.fillStyle = "#4a2e4e";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    // Measure staggered words with animated tracking to keep line optically centered
    const wordData = words.map((w, k) => {
      const u = prog(t, T0 + 0.07 * k, 0.9);
      const e = expoOut2(u);
      const alpha = clamp(u * 2.2);
      const ls = (0.26 + (1 - e) * 0.2) * 32;
      ctx.letterSpacing = `${ls.toFixed(2)}px`;
      const width = ctx.measureText(w).width;
      return { w, e, alpha, ls, width };
    });
    const spaceW = 24;
    const totalW = wordData.reduce((s, d) => s + d.width, 0) + spaceW * (words.length - 1);
    let curX = 960 - totalW / 2;
    for (let k = 0; k < wordData.length; k++) {
      const d = wordData[k];
      if (d.alpha > 0.005) {
        ctx.save();
        ctx.globalAlpha = d.alpha;
        ctx.letterSpacing = `${d.ls.toFixed(2)}px`;
        ctx.fillText(d.w, curX, 792 + (1 - d.e) * 14);
        ctx.restore();
      }
      curX += d.width + spaceW;
    }
    ctx.letterSpacing = "0px";

    // Thin center rule (64 x 2 px, y = 792 + 32 + 22 = 846)
    const ur = expoOut2(prog(t, T0 + 0.22, 0.8));
    if (ur > 0.005) {
      ctx.save();
      ctx.globalAlpha = 0.55 * clamp(ur * 1.5);
      ctx.fillStyle = "#4a2e4e";
      const rw = 64 * ur;
      ctx.fillRect(960 - rw / 2, 846, rw, 2);
      ctx.restore();
    }

    // Chinese tagline: 柔软   自有分量 (y = 846 + 2 + 21 = 869)
    const uz = prog(t, T0 + 0.3, 0.9);
    const ez = expoOut2(uz);
    const zAlpha = clamp(uz * 2.0);
    if (zAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = zAlpha;
      ctx.font = `500 30px ${FONT_ZH}`;
      ctx.fillStyle = "#4a2e4e";
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.letterSpacing = `${(0.36 * 30).toFixed(2)}px`;
      const sL = "柔软";
      const sR = "自有分量";
      const wL = ctx.measureText(sL).width;
      const wR = ctx.measureText(sR).width;
      const gapW = 27;
      const totZ = wL + gapW + wR;
      const zx = 960 - totZ / 2;
      const zy = 869 + (1 - ez) * 10;
      ctx.fillText(sL, zx, zy);
      ctx.fillText(sR, zx + wL + gapW, zy);
      ctx.letterSpacing = "0px";
      ctx.restore();
    }
    ctx.restore();
  }

  // 4. Soft studio plum vignette (ellipse 72% 70% at 50% 47%, deeper during macro opening)
  {
    const vigInner = 0.55 - 0.08 * openGrade;
    const vigAlpha = 0.20 + 0.12 * openGrade;
    ctx.save();
    ctx.translate(960, 1080 * 0.47);
    ctx.scale(1920 * 0.72, 1080 * 0.70);
    const vg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    vg.addColorStop(0, "rgba(58,30,66,0)");
    vg.addColorStop(vigInner, "rgba(58,30,66,0)");
    vg.addColorStop(1, `rgba(58,30,66,${vigAlpha.toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(-1.5, -1.5, 3, 3);
    ctx.restore();
  }
}

export function Soft3DOverlay({ t, openGrade }: { t: number; openGrade: number }) {
  return <Canvas fill mode="2d" draw={(ctx) => drawOverlay(ctx, t, openGrade)} />;
}
