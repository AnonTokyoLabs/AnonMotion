// 12-aurora-glass — Frosted glass card UI renderers (Card A Chat, Card B Voice, Card C Focus/Glow)
// Faithful 1:1 port of drawChat, drawVoice, drawModes from main.js.
import cues from "./cues.json";
import {
  W,
  H,
  TAU,
  clamp,
  lerp,
  inv,
  seg,
  riseA,
  eSine,
  eInOutCubic,
  envAt,
  TOG,
  KNOB_R,
  toggleP,
  knobLocal,
  knobVis,
  project,
  type CardDef,
  type CardState,
} from "./scene";

const FONT_UI = '"Segoe UI", "Inter", sans-serif';
const WHITE = (a: number) => `rgba(255,255,255,${clamp(a, 0, 1).toFixed(4)})`;

function rr(g: any, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function setFont(g: any, weight: number, size: number) {
  g.font = `${weight} ${size}px ${FONT_UI}`;
}

function orbIcon(g: any, x: number, y: number, r: number) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, "#E9E4FF");
  gr.addColorStop(0.35, "#9A7CFF");
  gr.addColorStop(0.75, "#3F55F0");
  gr.addColorStop(1, "#35C8EE");
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.strokeStyle = WHITE(0.5);
  g.lineWidth = 1;
  g.beginPath();
  g.arc(x, y, r - 0.5, 0, TAU);
  g.stroke();
}

const REPLY = [
  "Slow breakfast at ten.",
  "The lake path at four,",
  "when the light turns gold.",
  "I\u2019ve cleared the rest.",
];

function drawChat(g: any, c: CardDef, t: number, masterA: number) {
  g.textBaseline = "alphabetic";
  const P0 = 38;

  // Header
  const hA = riseA(t, cues.cardA_in + 0.35, 0.9);
  g.globalAlpha = masterA * hA.a;
  orbIcon(g, P0 + 16, P0 + 16 + hA.dy, 16);
  setFont(g, 600, 20);
  g.fillStyle = WHITE(0.95);
  g.textAlign = "left";
  g.fillText("Aurora", P0 + 44, P0 + 23 + hA.dy);

  const thinking =
    inv(cues.typing - 0.1, cues.typing + 0.15, t) *
    (1 - inv(cues.reply[0] - 0.05, cues.reply[0] + 0.35, t));
  setFont(g, 400, 16);
  g.fillStyle = WHITE(0.5);
  g.textAlign = "right";
  g.globalAlpha = masterA * hA.a * (1 - thinking);
  g.fillText("now", c.w - P0, P0 + 22 + hA.dy);
  g.globalAlpha = masterA * hA.a * thinking;
  g.fillText("thinking", c.w - P0, P0 + 22 + hA.dy);
  g.textAlign = "left";
  g.globalAlpha = masterA;

  // User bubble (right aligned)
  const ub = riseA(t, cues.user_bubble - 0.25, 0.7);
  if (ub.a > 0) {
    setFont(g, 400, 21);
    const txt = "Plan a slow Sunday for me.";
    const tw = g.measureText(txt).width;
    const bw = tw + 44;
    const bh = 50;
    const bx = c.w - P0 - bw;
    const by = 100 + ub.dy;
    g.globalAlpha = masterA * ub.a;
    rr(g, bx, by, bw, bh, 25);
    g.fillStyle = WHITE(0.16);
    g.fill();
    g.strokeStyle = WHITE(0.22);
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = WHITE(0.96);
    g.fillText(txt, bx + 22, by + 32);
    g.globalAlpha = masterA;
  }

  // Typing indicator
  const ty =
    inv(cues.typing, cues.typing + 0.3, t) *
    (1 - inv(cues.reply[0] - 0.1, cues.reply[0] + 0.2, t));
  if (ty > 0.001) {
    g.globalAlpha = masterA * eSine(ty);
    rr(g, P0, 178, 76, 40, 20);
    g.fillStyle = WHITE(0.12);
    g.fill();
    for (let i = 0; i < 3; i++) {
      const ph = 0.5 + 0.5 * Math.sin(t * 7.5 - i * 0.9);
      g.fillStyle = WHITE(0.35 + 0.5 * ph);
      g.beginPath();
      g.arc(P0 + 22 + i * 16, 198 - 2 * ph, 4, 0, TAU);
      g.fill();
    }
    g.globalAlpha = masterA;
  }

  // Reply: streamed word by word
  setFont(g, 400, 25);
  const LH = 40;
  const Y0 = 212;
  REPLY.forEach((line, li) => {
    const t0 = cues.reply[Math.min(li, cues.reply.length - 1)] + (li >= cues.reply.length ? 0.375 : 0);
    const words = line.split(" ");
    let x = P0;
    words.forEach((wd, wi) => {
      const r = riseA(t, t0 + wi * 0.06, 0.7);
      const ww = g.measureText(wd + " ").width;
      if (r.a > 0) {
        g.globalAlpha = masterA * r.a;
        g.fillStyle = li === 2 ? WHITE(1) : WHITE(0.9);
        g.fillText(wd, x, Y0 + li * LH + r.dy);
      }
      x += ww;
    });
  });

  // Action chips
  setFont(g, 500, 16);
  let cx = P0 + 48;
  ["Add to calendar", "Remind me at 3:30"].forEach((txt, i) => {
    const r = riseA(t, cues.chips + i * 0.12, 0.75);
    const tw = g.measureText(txt).width;
    const bw = tw + 36;
    if (r.a > 0) {
      g.globalAlpha = masterA * r.a;
      rr(g, cx, c.h - P0 - 40 + r.dy, bw, 40, 20);
      g.fillStyle = WHITE(i === 0 ? 0.2 : 0.1);
      g.fill();
      g.strokeStyle = WHITE(0.24);
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = WHITE(0.92);
      g.fillText(txt, cx + 18, c.h - P0 - 14 + r.dy);
    }
    cx += bw + 12;
  });
  g.globalAlpha = masterA;
}

function drawVoice(g: any, c: CardDef, t: number, masterA: number) {
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const P0 = 30;
  const hA = riseA(t, cues.cardB_in + 0.35, 0.9);
  g.globalAlpha = masterA * hA.a;
  setFont(g, 500, 19);
  g.fillStyle = WHITE(0.95);
  g.fillText("Listening", P0, P0 + 18 + hA.dy);
  const secs = Math.max(0, Math.floor(t - cues.voice_on + 3));
  const lw = g.measureText("Listening").width;
  setFont(g, 400, 17);
  g.fillStyle = WHITE(0.5);
  g.fillText(`0:${String(secs).padStart(2, "0")}`, P0 + lw + 12, P0 + 18 + hA.dy);
  g.globalAlpha = masterA;

  // Waveform radiating from the orb at OX = 178 driven by out/env.json
  const OX = 178;
  const cy = 122;
  const maxH = 80;
  const bw = 6;
  const step = 11.5;
  const on = seg(t, cues.voice_on, cues.voice_on + 0.8);

  const drawBar = (x: number, dist: number, a: number) => {
    const tt = t - dist * 0.0042;
    const e = clamp(envAt(Math.max(0, tt)));
    const shape = Math.exp(-Math.pow(dist / 150, 2)) * 0.8 + 0.2;
    const jitter = 0.72 + 0.28 * Math.sin(x * 0.37 + tt * 3.1);
    const h = Math.max(5, maxH * on * (0.1 + 0.9 * Math.pow(e, 0.75) * shape * jitter));
    const gr = g.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    gr.addColorStop(0, `rgba(170,238,255,${a})`);
    gr.addColorStop(0.5, `rgba(255,255,255,${a})`);
    gr.addColorStop(1, `rgba(196,176,255,${a})`);
    g.fillStyle = gr;
    rr(g, x - bw / 2, cy - h / 2, bw, h, bw / 2);
    g.fill();
  };

  for (let x = OX - 34, i = 0; x > P0; x -= step, i++) {
    drawBar(x, OX - x, 0.5 + 0.45 * Math.exp(-i / 6));
  }
  for (let x = OX + 34; x < c.w - P0; x += step) {
    drawBar(x, x - OX, 0.95);
  }

  const e0 = clamp(envAt(t));
  const pr = 20 * (0.92 + 0.14 * e0) * (0.3 + 0.7 * on);
  const halo = g.createRadialGradient(OX, cy, 0, OX, cy, pr * 4.6);
  halo.addColorStop(0, `rgba(120,228,255,${0.95 * on})`);
  halo.addColorStop(0.28, `rgba(67,211,242,${0.64 * on})`);
  halo.addColorStop(0.6, `rgba(67,211,242,${0.26 * on})`);
  halo.addColorStop(1, "rgba(67,211,242,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(OX, cy, pr * 4.6, 0, TAU);
  g.fill();

  const core = g.createRadialGradient(OX - pr * 0.3, cy - pr * 0.35, 0, OX, cy, pr);
  core.addColorStop(0, "#FFFFFF");
  core.addColorStop(0.35, "#BFF4FF");
  core.addColorStop(1, "#43D3F2");
  g.globalAlpha = masterA * on;
  g.fillStyle = core;
  g.beginPath();
  g.arc(OX, cy, pr, 0, TAU);
  g.fill();

  // Caption
  const cap = riseA(t, cues.voice_on + 0.9, 0.8);
  g.globalAlpha = masterA * cap.a * 0.6;
  setFont(g, 400, 15);
  g.fillStyle = WHITE(1);
  g.fillText("\u201C\u2026keep tonight free\u201D", P0, c.h - P0 + 2 + cap.dy);
  g.globalAlpha = masterA;
}

function drawModes(g: any, c: CardDef, t: number, masterA: number) {
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const P0 = 32;
  const hA = riseA(t, cues.cardC_in + 0.35, 0.9);
  g.globalAlpha = masterA * hA.a;

  // Row 1: Focus (clean crescent moon icon)
  const y1 = 92 + hA.dy;
  g.save();
  g.translate(P0 + 14, y1);
  g.fillStyle = WHITE(0.92);
  g.beginPath();
  g.arc(0, 0, 12, 0.55, TAU - 0.95);
  g.arc(5.5, -4.5, 9.5, 2.3, 0.25, true);
  g.closePath();
  g.fill();
  g.restore();

  setFont(g, 500, 21);
  g.fillStyle = WHITE(0.95);
  g.fillText("Focus", P0 + 42, y1 - 2);
  setFont(g, 400, 15);
  g.fillStyle = WHITE(0.5);
  g.fillText("Only family can reach you", P0 + 42, y1 + 20);

  // Toggle track
  const p = toggleP(t);
  const tx = TOG.x;
  const ty = TOG.y + hA.dy;
  rr(g, tx, ty, TOG.w, TOG.h, TOG.h / 2);
  g.fillStyle = WHITE(0.16);
  g.fill();
  if (p > 0) {
    g.save();
    g.globalAlpha = masterA * hA.a * p;
    const gr = g.createLinearGradient(tx, 0, tx + TOG.w, 0);
    gr.addColorStop(0, "#5B7CFF");
    gr.addColorStop(1, "#43D3F2");
    rr(g, tx, ty, TOG.w, TOG.h, TOG.h / 2);
    g.fillStyle = gr;
    g.fill();
    g.restore();
    g.globalAlpha = masterA * hA.a;
  }
  rr(g, tx + 0.5, ty + 0.5, TOG.w - 1, TOG.h - 1, TOG.h / 2);
  g.strokeStyle = WHITE(0.22);
  g.lineWidth = 1;
  g.stroke();

  // White toggle knob (fades out as it turns into the Liquid Glass lens at 4.62s)
  const kv = knobVis(t);
  if (kv.a > 0.002) {
    const [kx, ky] = knobLocal(t);
    const stretch = 1 + 0.22 * Math.sin(Math.PI * inv(cues.toggle_on, cues.toggle_on + 0.42, t));
    g.save();
    g.globalAlpha = masterA * hA.a * kv.a;
    g.translate(kx + 220, ky + 125 + hA.dy);
    g.scale(stretch * kv.s, kv.s);
    g.shadowColor = "rgba(10,5,40,0.35)";
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(0, 0, KNOB_R, 0, TAU);
    g.fill();
    g.restore();
    g.globalAlpha = masterA * hA.a;
  }

  // Divider
  g.fillStyle = WHITE(0.1);
  g.fillRect(P0, 139 + hA.dy, c.w - 2 * P0, 1);

  // Row 2: Glow slider
  const y2 = 190 + hA.dy;
  g.save();
  g.translate(P0 + 14, y2 - 6);
  g.strokeStyle = WHITE(0.92);
  g.lineWidth = 2;
  g.lineCap = "round";
  g.beginPath();
  g.arc(0, 0, 6, 0, TAU);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    g.beginPath();
    g.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
    g.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
    g.stroke();
  }
  g.restore();

  setFont(g, 500, 21);
  g.fillStyle = WHITE(0.95);
  g.fillText("Glow", P0 + 42, y2);

  const sx0 = 190;
  const sx1 = c.w - P0;
  const sy = y2 - 7;
  const v = lerp(0.3, 0.74, eInOutCubic(inv(cues.slider[0], cues.slider[1], t)));
  rr(g, sx0, sy - 2, sx1 - sx0, 4, 2);
  g.fillStyle = WHITE(0.18);
  g.fill();
  const gr2 = g.createLinearGradient(sx0, 0, sx1, 0);
  gr2.addColorStop(0, "#7A5CFF");
  gr2.addColorStop(1, "#43D3F2");
  rr(g, sx0, sy - 2, (sx1 - sx0) * v, 4, 2);
  g.fillStyle = gr2;
  g.fill();

  g.save();
  g.shadowColor = "rgba(10,5,40,0.35)";
  g.shadowBlur = 6;
  g.shadowOffsetY = 1;
  g.fillStyle = "#FFFFFF";
  g.beginPath();
  g.arc(sx0 + (sx1 - sx0) * v, sy, 10, 0, TAU);
  g.fill();
  g.restore();

  setFont(g, 400, 15);
  g.fillStyle = WHITE(0.5);
  g.textAlign = "right";
  g.fillText(`${Math.round(v * 100)}%`, sx1, y2 + 22);
  g.textAlign = "left";
  g.globalAlpha = masterA;
}

export function drawCardUI(ctx: any, c: CardDef, s: CardState, O: number[], t: number) {
  ctx.clearRect(0, 0, W, H);
  const masterA = s.op * s.contentA;
  if (masterA <= 0.002) return;

  // Compute exact projected 2D affine Jacobian around card center so UI tracks 3D tilted plane accurately
  const hx = c.w * 0.25;
  const hy = c.h * 0.25;
  const Pc = project(s.C, O);
  const Pr = project([s.C[0] + s.U[0] * hx, s.C[1] + s.U[1] * hx, s.C[2] + s.U[2] * hx], O);
  const Pl = project([s.C[0] - s.U[0] * hx, s.C[1] - s.U[1] * hx, s.C[2] - s.U[2] * hx], O);
  const Pb = project([s.C[0] + s.V[0] * hy, s.C[1] + s.V[1] * hy, s.C[2] + s.V[2] * hy], O);
  const Pt = project([s.C[0] - s.V[0] * hy, s.C[1] - s.V[1] * hy, s.C[2] - s.V[2] * hy], O);

  const a = (Pr[0] - Pl[0]) / (2 * hx);
  const b = (Pr[1] - Pl[1]) / (2 * hx);
  const cm = (Pb[0] - Pt[0]) / (2 * hy);
  const dm = (Pb[1] - Pt[1]) / (2 * hy);
  const e = Pc[0] - a * (c.w / 2) - cm * (c.h / 2);
  const f = Pc[1] - b * (c.w / 2) - dm * (c.h / 2);

  ctx.save();
  ctx.setTransform(a, b, cm, dm, e, f);
  rr(ctx, 0, 0, c.w, c.h, c.r);
  ctx.clip();

  if (c.id === "A") drawChat(ctx, c, t, masterA);
  else if (c.id === "B") drawVoice(ctx, c, t, masterA);
  else drawModes(ctx, c, t, masterA);

  ctx.restore();
}
