import { Path2D } from "@anonmotion/canvas";
import { rasterizeGlyph } from "@anonmotion/layout-utils";
import {
  BLD,
  BUB,
  C,
  CAM_P,
  CAM_S1,
  CEN,
  CL,
  CLOUDS,
  CYC,
  E,
  F,
  FAR_BUILDINGS,
  GY,
  HB,
  HL,
  HOPS,
  HW,
  LAND_RAYS,
  LANES,
  QD,
  R0,
  R_D,
  SCC,
  SHADE,
  SIG,
  STREAKS,
  SUN,
  T,
  TREES,
  WUNLIT,
  ZIP0,
  clamp,
  crisp,
  hump,
  inv,
  kick,
  lerp,
  pop,
  spring,
} from "./theme";

// ============================================================ Canvas2D draw helpers
const DEG = Math.PI / 180;

function withTf(
  ctx: any,
  x: number,
  y: number,
  sx = 1,
  sy = sx,
  rotDeg = 0,
  fn: () => void
) {
  if (Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4) return;
  ctx.save();
  ctx.translate(x, y);
  if (rotDeg !== 0) ctx.rotate(rotDeg * DEG);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  fn();
  ctx.restore();
}

function fillRectR(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  rx = 0
) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (rx > 0) ctx.roundRect(x, y, w, h, rx);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

function fillCircle(ctx: any, cx: number, cy: number, r: number, color: string) {
  if (r <= 0.05) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function strokeCircle(
  ctx: any,
  cx: number,
  cy: number,
  r: number,
  color: string,
  lw: number
) {
  if (r <= 0.05 || lw <= 0.05) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

function fillEllipse(
  ctx: any,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string
) {
  if (rx <= 0.05 || ry <= 0.05) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function strokeEllipse(
  ctx: any,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  lw: number
) {
  if (rx <= 0.05 || ry <= 0.05 || lw <= 0.05) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function strokeLine(
  ctx: any,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lw: number,
  cap: "round" | "butt" | "square" = "round"
) {
  if (lw <= 0.05) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = cap;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawBurstLine(
  ctx: any,
  cx: number,
  cy: number,
  a: number,
  r0: number,
  r1: number,
  t: number,
  t0: number,
  color: string,
  lw: number,
  dur = F(10)
) {
  const h = E.outC(inv(t0, t0 + dur * 0.7, t));
  const tl = E.outC(inv(t0 + dur * 0.3, t0 + dur, t));
  if (t < t0 || tl >= 1) return;
  const ra = lerp(r0, r1, tl);
  const rb = lerp(r0, r1, h);
  strokeLine(
    ctx,
    cx + Math.cos(a) * ra,
    cy + Math.sin(a) * ra,
    cx + Math.cos(a) * rb,
    cy + Math.sin(a) * rb,
    color,
    lw,
    "round"
  );
}

function drawRing(
  ctx: any,
  cx: number,
  cy: number,
  t: number,
  t0: number,
  r0: number,
  r1: number,
  w0: number,
  color: string,
  dur = F(12)
) {
  const u = inv(t0, t0 + dur, t);
  if (t < t0 || u >= 1) return;
  const w = w0 * (1 - u) ** 1.15;
  if (w < 1.5) return;
  strokeCircle(ctx, cx, cy, lerp(r0, r1, E.outQ(u)), color, w);
}

function fillSpacedText(
  ctx: any,
  str: string,
  x: number,
  y: number,
  spacing: number,
  align: "start" | "center" | "end" = "start"
) {
  const chars = [...str];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cur = align === "center" ? x - total / 2 : align === "end" ? x - total : x;
  ctx.textAlign = "start";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cur, y);
    cur += widths[i] + spacing;
  }
}

function drawQuadLabel(
  ctx: any,
  n: string,
  w: string,
  right: boolean,
  color: string
) {
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.font = "600 30px sans-serif";
  const nChars = [...n];
  const nWs = nChars.map((c) => ctx.measureText(c).width);
  const nTot = nWs.reduce((a, b) => a + b, 0) + 2 * Math.max(0, nChars.length - 1);

  ctx.font = "700 40px sans-serif";
  const wChars = [...w];
  const wWs = wChars.map((c) => ctx.measureText(c).width);
  const wTot = wWs.reduce((a, b) => a + b, 0) + 5 * Math.max(0, wChars.length - 1);

  const dxGap = 16;
  const total = nTot + dxGap + wTot;
  const x0 = right ? -total : 0;

  ctx.font = "600 30px sans-serif";
  fillSpacedText(ctx, n, x0, 0, 2, "start");
  ctx.font = "700 40px sans-serif";
  fillSpacedText(ctx, w, x0 + nTot + dxGap, 0, 5, "start");
}

// ============================================================ Static Path2D cache
const P_TORSO = new Path2D(
  "M-180 80 L-180 -110 Q-180 -200 -90 -200 L90 -200 Q180 -200 180 -110 L180 80 Z"
);
const P_TORSO_SHADE = new Path2D("M120 -196 Q180 -186 180 -110 L180 80 L132 80 Z");
const P_COLLAR = new Path2D("M-36 -201 L0 -154 L36 -201 Z");
const P_BANGS = new Path2D(
  "M-99 4 C-104 -76 -52 -112 4 -112 C62 -112 104 -74 99 4 C84 -40 44 -60 -8 -52 C-50 -46 -80 -26 -99 4 Z"
);
const P_BRIDGE = new Path2D("M-7 6 Q0 0 7 6");
const P_SMILE = new Path2D("M-18 46 Q0 60 18 46");
const P_LAMP_SHADE = new Path2D("M-74 214 L-40 162 L40 162 L74 214 Z");
const P_PHONE_STAND = new Path2D("M-50 0 L-34 -30 L34 -30 L50 0 Z");
const P_BUB_TAIL = new Path2D("M-18 -36 L0 0 L18 -36 Z");
const P_BELL = new Path2D(
  "M-22 14 L-22 -4 C-22 -22 -12 -30 0 -30 C12 -30 22 -22 22 -4 L22 14 L29 20 L-29 20 Z"
);
const P_BUS_WIN = new Path2D("M104 -54 L104 -30 L60 -30 L60 -64 Q96 -64 104 -54 Z");
const P_STEAM = [0, 1].map(
  (i) =>
    new Path2D(
      `M${504 + i * 32} 630 C${488 + i * 32} 600 ${522 + i * 32} 580 ${506 + i * 32} 550 C${
        490 + i * 32
      } 520 ${522 + i * 32} 500 ${506 + i * 32} 470`
    )
);
const P_BUZZ = [-1, 1].map((s) =>
  [0, 1].map(
    (k) =>
      new Path2D(
        `M${s * (76 + k * 18)} -150 Q${s * (92 + k * 18)} -120 ${s * (76 + k * 18)} -90`
      )
  )
);

// ============================================================ Cached typography layout
interface DotBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

interface LogoMetrics {
  WF: number;
  wfont: string;
  WBASE: number;
  LET: { ch: string; w: number; cx: number; t0: number; i: number }[];
  DOT_R: number;
  TIT: { x: number; y: number };
  IB: { x0: number; x1: number; y0: number; y1: number };
  CN: string;
  cnFont: string;
  CNB: number;
  CNCH: { ch: string; x: number; t0: number; i: number }[];
  CNDOTS: {
    ci: number;
    box: DotBox;
    cx: number;
    cy: number;
    sx: number;
    sy: number;
    t0: number;
  }[];
}

let cachedMetrics: LogoMetrics | null = null;

function computeDotBoxes(cnSize: number): DotBox[] {
  const g = rasterizeGlyph("点", cnSize, "", 90);
  const W2 = g.w;
  const H2 = g.h;
  const m = g.m;
  const ink = (x: number, y: number) => m[y * W2 + x] > 0;
  const row = (y: number) => {
    for (let x = 0; x < W2; x++) if (ink(x, y)) return true;
    return false;
  };
  let yb = H2 - 1;
  while (yb > 0 && !row(yb)) yb--;
  const y1 = yb;
  while (yb > 0 && row(yb)) yb--;
  const y0 = yb + 1;
  const boxes: { x0: number; x1: number }[] = [];
  let run: { x0: number; x1?: number } | null = null;
  for (let x = 0; x <= W2; x++) {
    let h = false;
    if (x < W2) {
      for (let y = y0; y <= y1; y++) {
        if (ink(x, y)) {
          h = true;
          break;
        }
      }
    }
    if (h && !run) run = { x0: x };
    if (!h && run) {
      boxes.push({ x0: run.x0, x1: x - 1 });
      run = null;
    }
  }
  const baseShift = cnSize * 0.88;
  const out = boxes.map((b) => {
    let a = 999;
    let z = -1;
    for (let y = y0; y <= y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (ink(x, y)) {
          a = Math.min(a, y);
          z = Math.max(z, y);
        }
      }
    }
    return {
      x0: b.x0 - 3,
      x1: b.x1 + 5,
      y0: a - baseShift - 3,
      y1: z - baseShift + 4,
    };
  });
  if (out.length >= 2) return out;
  // Fallback 4 dot boxes along bottom of 点
  return [0, 1, 2, 3].map((k) => ({
    x0: 4 + k * 16,
    x1: 18 + k * 16,
    y0: -16,
    y1: 2,
  }));
}

function getLogoMetrics(ctx: any): LogoMetrics {
  if (cachedMetrics) return cachedMetrics;

  const WORD = "popwıse";
  let WF = 250;
  ctx.font = `700 ${WF}px sans-serif`;
  const w0 = ctx.measureText(WORD).width || 900;
  WF = (WF * 900) / w0;
  const wfont = `700 ${WF.toFixed(2)}px sans-serif`;
  const WBASE = 548;
  ctx.font = wfont;
  const WTOT = ctx.measureText(WORD).width;
  const WX0 = 960 - WTOT / 2;

  const chars = [...WORD];
  const LET = chars.map((ch, i) => {
    const pre = ctx.measureText(chars.slice(0, i).join("")).width;
    const w = ctx.measureText(ch).width;
    return {
      ch,
      w,
      cx: WX0 + pre + w / 2,
      t0: T("letters") + F(Math.max(0, Math.abs(i - 4) - 1)),
      i,
    };
  });

  // Measure actual glyph bounds of 'ı' and 'x' via rasterizeGlyph for crisp stem & tittle alignment
  const szI = Math.round(WF);
  const gI = rasterizeGlyph("ı", szI, "", 100);
  const gX = rasterizeGlyph("x", szI, "", 100);
  const baseShift = szI * 0.88;
  let iMinX = gI.w;
  let iMaxX = 0;
  for (let y = 0; y < gI.h; y++) {
    for (let x = 0; x < gI.w; x++) {
      if (gI.m[y * gI.w + x]) {
        if (x < iMinX) iMinX = x;
        if (x > iMaxX) iMaxX = x;
      }
    }
  }
  const hasI = iMaxX > iMinX && gI.maxY > gI.minY;
  const iAsc = hasI ? (baseShift - gI.minY) * 1.06 : WF * 0.56;
  const iDes = hasI ? Math.max(0, gI.maxY - baseShift) : 0;
  const xAsc = gX.maxY > gX.minY ? (baseShift - gX.minY) * 1.08 : WF * 0.56;

  const L4 = LET[4];
  // Scale ink width proportionally from regular rasterized 'ı' to bold 700 advance
  const stemW = hasI
    ? clamp((iMaxX - iMinX + 1) * 1.28, L4.w * 0.36, L4.w * 0.65)
    : L4.w * 0.45;
  const IB = {
    x0: L4.cx - stemW / 2,
    x1: L4.cx + stemW / 2,
    y0: WBASE - iAsc,
    y1: WBASE + iDes,
  };
  const DOT_R = WF * 0.15;
  const TIT = {
    x: L4.cx,
    y: WBASE - xAsc - WF * 0.085 - DOT_R,
  };

  // Chinese tagline
  const CN = "每天 聪明一点点";
  const cnSize = 70;
  const cnFont = `700 ${cnSize}px sans-serif`;
  const CNB = 716;
  const CNLS = 7;
  ctx.font = cnFont;
  const cnChars = [...CN];
  const cnW = cnChars.map((c) => (c === " " ? 36 : ctx.measureText(c).width));
  const cnTot = cnW.reduce((a, b) => a + b, 0) + CNLS * (cnChars.length - 1);
  let xx = 960 - cnTot / 2;
  const CNCH = cnChars.map((ch, i) => {
    const o = { ch, x: xx, t0: T("tagCN") + i * F(1.2), i };
    xx += cnW[i] + CNLS;
    return o;
  });

  const DOTBOX = computeDotBoxes(cnSize);
  const CNDOTS: LogoMetrics["CNDOTS"] = [];
  CNCH.forEach((c, ci) => {
    if (c.ch !== "点") return;
    DOTBOX.forEach((box) => {
      const cx = (box.x0 + box.x1) / 2;
      const cy = (box.y0 + box.y1) / 2;
      CNDOTS.push({
        ci,
        box,
        cx,
        cy,
        sx: c.x + cx,
        sy: CNB + cy,
        t0: T("cnFlip") + F(CNDOTS.length),
      });
    });
  });

  cachedMetrics = { WF, wfont, WBASE, LET, DOT_R, TIT, IB, CN, cnFont, CNB, CNCH, CNDOTS };
  return cachedMetrics;
}

// ============================================================ Motion / Camera functions
function camera(t: number) {
  const u = E.ioC(inv(F(24), F(56), t));
  const uy = E.outQ(inv(F(28), F(50), t));
  let s =
    lerp(1.4, SCC, u) *
    (1 +
      0.03 * kick(t, T("impact1") - F(0.5), 4, 0.45) +
      0.014 * kick(t, T("impact2") - F(0.5), 4, 0.45));
  let cx = 960;
  let cy = lerp(660, CYC, uy);
  const ta = T("camAntic");
  const tp = T("push");
  const tg = T("glass");
  const t1 = T("arrive");
  const tS = t1 + F(3);
  if (t > ta) {
    const sB = SCC;
    const spB = { x: (CAM_P.x - 960) * sB + 960, y: (CAM_P.y - CYC) * sB + 540 };
    const NP = 2.2;
    const OB = 1.2;
    const A0 = -0.05;
    const kA = NP / (tg - tp);
    const kB = (OB + 3) / (tS - tg);
    const PG = (kB + A0 * kA) / (kA + kB);
    const p =
      t < tp
        ? A0 * E.ioQ(inv(ta, tp, t))
        : t < tg
          ? A0 + (PG - A0) * inv(tp, tg, t) ** NP
          : PG + (1 - PG) * E.outB(inv(tg, tS, t), OB);
    s = Math.exp(lerp(Math.log(sB), Math.log(CAM_S1), p));
    const sp = { x: lerp(spB.x, 960, p), y: lerp(spB.y, 540, p) };
    cx = CAM_P.x - (sp.x - 960) / s;
    cy = CAM_P.y - (sp.y - 540) / s;
    if (t > tS) {
      const w = E.ioQ(inv(tS, T("wipe") + F(10), t));
      s *= 1 + 0.14 * w;
      cx = CAM_P.x + ((1060 - 960) / CAM_S1) * w;
      cy = CAM_P.y + ((500 - 540) / CAM_S1) * w;
    }
  }
  return { s, cx, cy };
}

function localToScreen(cam: { s: number; cx: number; cy: number }, lx: number, ly: number) {
  const wx = HW.x + (lx * HW.w) / 1920;
  const wy = HW.y + (ly * HW.h) / 1080;
  return { x: (wx - cam.cx) * cam.s + 960, y: (wy - cam.cy) * cam.s + 540 };
}

function ballA(t: number) {
  const ti1 = T("impact1");
  const ti2 = T("impact2");
  const ta = T("antic");
  const tl = T("launch");
  const yc = GY - R0;
  let x = 960;
  let y = yc;
  let sx = 1;
  let sy = 1;
  let rot = 0;
  let r = R0;
  let sh = 1;
  if (t < ti1) {
    const g = 2040;
    const a = -0.12;
    y = yc - 0.5 * g * ((ti1 - a) ** 2 - (t - a) ** 2);
    const k = Math.min((g * (t - a)) / 1500, 1) * 0.16;
    sy = 1 + k;
    sx = 1 / (1 + k);
    sh = clamp(1 - (yc - y) / 520);
  } else if (t < ti2) {
    const c = F(3);
    const hopT = ti2 - ti1 - c;
    if (t < ti1 + c) {
      const q = Math.sin((Math.PI * (t - ti1)) / c);
      sy = 1 - 0.4 * q;
      sx = 1 + 0.36 * q;
      y = GY - R0 * sy;
    } else {
      const u = (t - ti1 - c) / hopT;
      y = yc - 78 * hump(u);
      const k = Math.abs(1 - 2 * u) * 0.09;
      sy = 1 + k;
      sx = 1 / (1 + k);
      sh = 1 - 0.35 * hump(u);
    }
  } else if (t < tl) {
    const c = F(2.5);
    if (t < ti2 + c) {
      const q = Math.sin((Math.PI * (t - ti2)) / c);
      sy = 1 - 0.2 * q;
      sx = 1 + 0.18 * q;
    }
    const a = E.outQ(inv(ta, tl, t));
    sy *= 1 - 0.3 * a;
    sx *= 1 + 0.24 * a;
    y = GY - R0 * sy;
  } else {
    const u = inv(tl, T("sunLand"), t);
    const p = E.outQt(u);
    const bz = (q: number) => {
      const P0 = { x: 960, y: yc };
      const P1 = { x: 1060, y: 110 };
      const P2 = SUN;
      return {
        x: (1 - q) ** 2 * P0.x + 2 * (1 - q) * q * P1.x + q * q * P2.x,
        y: (1 - q) ** 2 * P0.y + 2 * (1 - q) * q * P1.y + q * q * P2.y,
      };
    };
    const pp = bz(p);
    x = pp.x;
    y = pp.y;
    const dt = 1 / 240;
    const p2 = E.outQt(inv(tl, T("sunLand"), t + dt));
    const pq = bz(p2);
    const vx = (pq.x - x) / dt;
    const vy = (pq.y - y) / dt;
    const sp = Math.hypot(vx, vy);
    const [s] = pop(t, tl, 1.9, 0.42, 0.1, 1.2);
    r = lerp(R0, SUN.r, s);
    const st = clamp(sp / 5200) * 0.42;
    rot = (Math.atan2(vy, vx) * 180) / Math.PI;
    sx = 1 + st;
    sy = 1 / (1 + st);
    if (u >= 1) {
      rot = 0;
      sx = sy = 1;
    }
    sh = clamp(1 - (t - tl) / F(5));
    r *= 1 + 0.012 * Math.sin(2 * Math.PI * 0.5 * (t - tl));
  }
  return { x, y, sx, sy, rot, r, sh };
}

function arcP(P0: { x: number; y: number }, P1: { x: number; y: number }, H: number, q: number) {
  const cx = (P0.x + P1.x) / 2;
  const cy = Math.min(P0.y, P1.y) - H;
  return {
    x: (1 - q) ** 2 * P0.x + 2 * (1 - q) * q * cx + q * q * P1.x,
    y: (1 - q) ** 2 * P0.y + 2 * (1 - q) * q * cy + q * q * P1.y,
  };
}

const barS = (t: number) => Math.max(pop(t, QD[0].t0 + F(1), 3.2, 0.42, 0)[0], 0);
const capY = (t: number) => 440 - 270 * barS(t) - R_D - 2;

function penP(t: number) {
  const p = E.ioQ(inv(QD[1].t0 + F(1), QD[1].t0 + F(6), t));
  const l1 = Math.hypot(105, 105);
  const l2 = Math.hypot(220, 230);
  const d = p * (l1 + l2);
  return d < l1
    ? { x: 1280 + (105 * d) / l1, y: 310 + (105 * d) / l1, p }
    : { x: 1385 + (220 * (d - l1)) / l2, y: 415 - (230 * (d - l1)) / l2, p };
}

const restPos = (k: number, t: number) =>
  k === 0 ? CEN : k === 1 ? { x: 600, y: capY(t) } : k === 2 ? penP(t) : QD[2].K;

function hero(t: number) {
  const cd = T("coreDot");
  const tc0 = T("coreHit");
  if (!(HOPS.some((h) => t >= h.o && t < h.l - F(0.5)) || (t >= cd && t < tc0 - F(0.5)))) {
    t = crisp(t, 0);
  }
  if (t < cd || t >= HOPS[3].l) return null;
  let k = 0;
  while (k < 4 && t >= HOPS[k].o) k++;
  if (k > 0 && t < HOPS[k - 1].l) {
    const h = HOPS[k - 1];
    const P0 = restPos(k - 1, h.o);
    const P1 = QD[k - 1].L;
    const p = arcP(P0, P1, h.H, inv(h.o, h.l, t));
    const pq = arcP(P0, P1, h.H, inv(h.o, h.l, t + 1 / 240));
    const vx = (pq.x - p.x) * 240;
    const vy = (pq.y - p.y) * 240;
    const st = 1 + clamp(Math.hypot(vx, vy) / 5000) * 0.22;
    return { x: p.x, y: p.y, sx: st, sy: 1 / st, rot: (Math.atan2(vy, vx) * 180) / Math.PI };
  }
  if (k === 3) return null;
  if (k === 0) {
    if (t < tc0) {
      const u = inv(cd, tc0, t);
      const v = Math.abs(1 - 2 * u);
      const st = 1 + 0.5 * v * v;
      const e = Math.min(1, 0.3 + inv(cd, cd + F(2), t) * 0.7);
      return { x: CEN.x, y: CEN.y - 170 * 4 * u * (1 - u), sx: e / st, sy: e * st, rot: 0 };
    }
    const an = E.outQ(inv(tc0, tc0 + F(1), t));
    const sy = 1 - 0.3 * an;
    const sx = 1 + 0.24 * an;
    return { x: CEN.x, y: CEN.y + R_D * (1 - sy), sx, sy, rot: 0 };
  }
  const h = HOPS[k];
  const p = restPos(k, t);
  const s = k === 0 ? Math.max(pop(t, cd, 3, 0.45, 0)[0], 0) : 1;
  const an = E.outQ(inv(h.a, h.o, t));
  const land = k > 0 ? kick(t, HOPS[k - 1].l, 3.5, 0.4) : 0;
  const sy = (1 - 0.3 * an) * (1 - 0.22 * land);
  const sx = (1 + 0.2 * an) * (1 + 0.2 * land);
  return { x: p.x, y: p.y + R_D * (1 - sy), sx: s * sx, sy: s * sy, rot: 0 };
}

const morphP = (t: number) => E.ioC(inv(CL.x0, CL.x1, t));

function stemBox(p: number, M: LogoMetrics) {
  return {
    x0: lerp(558, M.IB.x0, p),
    x1: lerp(642, M.IB.x1, p),
    y0: lerp(170, M.IB.y0, p),
    y1: lerp(460, M.IB.y1, p),
    rx: lerp(24, (M.IB.x1 - M.IB.x0) * 0.3, p),
  };
}

function capPos(t: number, M: LogoMetrics) {
  const p = morphP(t);
  const b = stemBox(p, M);
  const r = lerp(R_D, M.DOT_R, p);
  return { x: (b.x0 + b.x1) / 2, y: b.y0 - r - 2, r };
}

function logoZ(t: number) {
  const dl = T("dotLand2");
  const push =
    t < dl ? 0.22 * E.inC(inv(T("dotDrop"), dl, t)) : 0.22 * (1 - spring(t - dl, 4.5, 0.48));
  return (1 + push) * (1 + 0.045 * E.ioQ(inv(dl, 10.4, t)));
}

function logoDot(t: number, tr: number, M: LogoMetrics) {
  const dl = T("dotLand2");
  const dA = T("dotApex");
  const dD = T("dotDrop");
  const lau = T("dotRise");
  const land = kick(t, dl, 3.2, 0.38);
  const AP = { x: M.TIT.x, y: M.TIT.y - 210 };
  const cp1 = capPos(CL.x1, M);
  const fly = tr >= lau - F(0.5) && tr < dl - F(0.5);
  const td = fly ? tr : t;
  let x = M.TIT.x;
  let y = M.TIT.y;
  let r = M.DOT_R;
  let sx = 1;
  let sy = 1;
  const rot = 0;

  if (td < CL.x1) {
    const cp = capPos(td, M);
    x = cp.x;
    r = cp.r;
    let sq = 0;
    for (let i = 1; i < 4; i++) sq += 0.26 * kick(td, ZIP0[i] + CL.zd, 4, 0.4);
    sy = 1 - sq;
    sx = 1 + sq;
    y = cp.y + r * (1 - sy);
  } else if (td < lau) {
    const a2 = E.outQ(inv(CL.x1, lau, td));
    x = cp1.x;
    r = cp1.r;
    sy = 1 - 0.3 * a2;
    sx = 1 + 0.24 * a2;
    y = cp1.y + r * (1 - sy);
  } else if (td < dA) {
    const yy = (q: number) => lerp(cp1.y, AP.y, E.outQ(q));
    x = AP.x;
    y = yy(inv(lau, dA, td));
    const vy = (yy(inv(lau, dA, td + 1 / 240)) - y) * 240;
    const st = 1 + clamp(Math.abs(vy) / 4000) * 0.25;
    sx = 1 / st;
    sy = st;
  } else if (td < dD) {
    x = AP.x;
    y = AP.y + 4 * E.inQ(inv(dA, dD, td));
  } else if (td < dl) {
    const u = inv(dD, dl, td);
    x = AP.x;
    y = lerp(AP.y + 4, M.TIT.y, E.inQ(u));
    const st = 1 + 0.15 * E.outQ(clamp(u * 2));
    sx = 1 / st;
    sy = st;
  } else {
    const bobs = [T("beatBob1"), T("beatBob2")];
    let hop = 0;
    let sq = land;
    bobs.forEach((tb) => {
      const u = inv(tb, tb + F(9), t);
      if (u > 0 && u < 1) hop += 16 * hump(E.outQ(u));
      sq +=
        0.6 * kick(t, tb + F(9), 3.2, 0.4) -
        0.35 * kick(t, tb - F(2), 5, 0.5) * (t < tb + F(1) ? 1 : 0);
    });
    sy = 1 - 0.32 * sq;
    sx = 1 + 0.3 * sq;
    y = M.TIT.y - hop + r * (1 - sy);
  }
  return { x, y, r, sx, sy, rot };
}

// ============================================================ Interior Drawing
function drawArm(
  ctx: any,
  shX: number,
  shY: number,
  shRot: number,
  foRot: number,
  fgX: number,
  fgRot: number
) {
  ctx.save();
  ctx.translate(shX, shY);
  ctx.rotate(shRot * DEG);
  strokeLine(ctx, 0, 0, 0, 116, C.MID, 60, "round");

  ctx.translate(0, 116);
  ctx.rotate(foRot * DEG);
  strokeLine(ctx, 0, 0, 0, 100, C.SK, 40, "round");
  fillCircle(ctx, 0, 106, 25, C.SK);

  ctx.save();
  ctx.translate(fgX, 118);
  ctx.rotate(fgRot * DEG);
  strokeLine(ctx, 0, 0, 0, 34, C.SK, 17, "round");
  ctx.restore();

  ctx.restore();
}

function drawInterior(ctx: any, t: number) {
  // Room wall
  fillRectR(ctx, -20, -20, 1960, 1120, C.SU);

  // Back window with the city we came from
  fillRectR(ctx, 160, 140, 440, 320, C.CR, 18);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(178, 158, 404, 284, 8);
  ctx.clip();
  fillRectR(ctx, 170, 150, 420, 300, C.U);
  fillCircle(ctx, 490, 250, 46, C.CO);
  [
    [200, 90],
    [262, 150],
    [330, 110],
    [402, 170],
    [470, 120],
    [540, 90],
  ].forEach(([bx, bh]) => fillRectR(ctx, bx, 442 - bh, 58, bh, C.UL));
  fillRectR(ctx, 230, 214, 96, 26, C.CR, 13);
  ctx.restore();
  fillRectR(ctx, 373, 150, 14, 300, C.CR);
  fillRectR(ctx, 170, 293, 420, 14, C.CR);
  fillRectR(ctx, 136, 456, 488, 22, C.SUD, 11);

  // Poster
  fillRectR(ctx, 1470, 160, 260, 330, C.MI, 16);
  fillRectR(ctx, 1494, 184, 212, 282, C.CR, 8);
  fillCircle(ctx, 1600, 290, 62, C.CO);
  ctx.fillStyle = C.U;
  ctx.beginPath();
  ctx.moveTo(1520, 440);
  ctx.lineTo(1600, 360);
  ctx.lineTo(1680, 440);
  ctx.closePath();
  ctx.fill();

  // Swinging ceiling lamp
  const lampRot = 2.2 * Math.sin(2 * Math.PI * 0.6 * t) + 3 * kick(t, T("arrive"), 1.2, 0.25);
  withTf(ctx, 668, 0, 1, 1, lampRot, () => {
    strokeLine(ctx, 0, -40, 0, 170, C.INK, 6, "butt");
    fillCircle(ctx, 0, 214, 18, C.CR);
    ctx.fillStyle = C.INK;
    ctx.fill(P_LAMP_SHADE);
  });

  // Character rig
  const tp = T("ping");
  const ra = T("reactAntic");
  const rs = T("headSnap");
  const typing = 1 - inv(tp, tp + F(4), t);
  const lean = 3.5 * pop(t, rs, 2, 0.4)[0];
  const antic = E.outQ(inv(ra, rs, t)) * (1 - inv(rs, rs + F(2), t));
  const nod = typing * 6 * Math.pow(1 - Math.abs(Math.sin(2 * Math.PI * t)), 4);
  const rch = E.outB(inv(T("exclaim") + F(3), T("exclaim") + F(10), t), 1.8);
  const tuck = hump(inv(T("exclaim"), T("exclaim") + F(4), t));
  const [hs] = pop(t, rs, 2.6, 0.35, 0, 1.4);
  const hr = -4 * antic + 11 * Math.max(hs, 0) * (t > rs ? 1 : 0);
  const bl = T("blink");
  const blink = Math.max(hump(inv(bl, bl + F(4), t)), hump(inv(F(160), F(164), t)));
  const wide = t > rs ? 1 + 0.22 * Math.max(hs, 0) : 1;
  const look = t > rs ? 9 * hs : 0;
  const got = T("exclaim") + F(10);
  const surprised = t > rs && t < got;
  const [gs] = pop(t, got, 3, 0.45, 0);

  withTf(ctx, 860, 760 + 4 * antic, 1 + 0.02 * antic, 1 - 0.03 * antic, lean, () => {
    ctx.fillStyle = C.MI;
    ctx.fill(P_TORSO);
    ctx.fillStyle = C.MID;
    ctx.fill(P_TORSO_SHADE);
    ctx.fillStyle = C.SK;
    ctx.fill(P_COLLAR);

    // Left arm
    drawArm(
      ctx,
      -146,
      -150,
      14 + 1.5 * Math.sin(2 * Math.PI * 5.5 * t) * typing - (6 * lean) / 3.5,
      -98 + 7 * Math.sin(2 * Math.PI * 5.5 * t) * typing,
      0,
      0
    );
    // Right arm
    drawArm(
      ctx,
      146,
      -150,
      lerp(
        -14 + 1.5 * Math.sin(2 * Math.PI * 5.5 * t + 2) * typing + (4 * lean) / 3.5 + 8 * tuck,
        -84,
        rch
      ),
      lerp(98 + 7 * Math.sin(2 * Math.PI * 5.5 * t + 2) * typing + 10 * tuck, 10, rch),
      8,
      -30 * E.outB(inv(got - F(1), got + F(3), t), 2)
    );

    // Neck & Head
    withTf(ctx, 8 * hs * (t > rs ? 1 : 0), -200 + nod * 0.4 + 6 * antic, 1, 1, hr * 0.35, () => {
      fillRectR(ctx, -26, -40, 52, 56, C.SK);
      withTf(ctx, 0, -86 + nod + 8 * antic, 1, 1, hr * 0.65, () => {
        fillCircle(ctx, -92, 12, 19, C.SK);
        fillCircle(ctx, 92, 12, 19, C.SK);
        fillCircle(ctx, 0, 0, 95, C.SK);

        // Hair bun (pivoted at 0, -95)
        const bunRot =
          -8 * kick(t, rs, 2.4, 0.3) + 3 * kick(t, T("reactAntic"), 2.6, 0.4);
        ctx.save();
        ctx.translate(0, -95);
        ctx.rotate(bunRot * DEG);
        ctx.translate(0, 95);
        fillCircle(ctx, 34, -118, 38, C.INK);
        ctx.restore();

        ctx.fillStyle = C.INK;
        ctx.fill(P_BANGS);

        // Blush
        fillCircle(ctx, -54, 40, 14, C.COL);
        fillCircle(ctx, 54, 40, 14, C.COL);

        // Eyes
        const eyeSy = wide * (1 - 0.9 * blink) * (1 - 0.65 * antic);
        [-34, 34].forEach((ex) => {
          withTf(ctx, ex + look, 10, wide, eyeSy, 0, () => {
            fillEllipse(ctx, 0, 0, 9, 12, C.INK);
          });
        });

        // Glasses
        [-34, 34].forEach((gx) => strokeCircle(ctx, gx, 10, 28, C.INK, 6));
        ctx.strokeStyle = C.INK;
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.stroke(P_BRIDGE);

        // Glint flash
        if (t >= T("exclaim") && t < T("exclaim") + F(2)) {
          [-34, 34].forEach((gx) => strokeLine(ctx, gx - 14, 8, gx - 2, -6, C.CR, 8, "round"));
        }

        // Brows
        const browY = -12 * (t > rs ? hs : 0) + 4 * antic;
        [-1, 1].forEach((s) => {
          strokeLine(ctx, s * 22, -30 + browY, s * 48, -26 + browY, C.INK, 7, "round");
        });

        // Mouth
        if (surprised) {
          withTf(ctx, look * 0.5, 0, Math.max(hs, 0.01), Math.max(hs, 0.01), 0, () => {
            fillEllipse(ctx, 0, 54, 10, 13, C.INK);
          });
        } else {
          const smY = t >= got ? -6 * Math.max(gs, 0) : 0;
          const smSx = t >= got ? 1 + 0.45 * Math.max(gs, 0) : 1;
          const smSy = t >= got ? 1 + 0.6 * Math.max(gs, 0) : 1;
          withTf(ctx, look * 0.5, smY, smSx, smSy, 0, () => {
            ctx.strokeStyle = C.INK;
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            ctx.stroke(P_SMILE);
          });
        }
      });
    });
  });

  // Laptop
  fillRectR(ctx, 710, 588, 300, 156, C.INK, 18);
  fillCircle(ctx, 860, 668, 17, C.CO);

  // Mug + Steam
  strokeCircle(ctx, 566, 690, 22, C.CO, 14);
  fillRectR(ctx, 476, 646, 88, 96, C.CO, 14);
  fillRectR(ctx, 476, 676, 88, 14, C.CR);
  ctx.save();
  ctx.strokeStyle = C.CR;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.setLineDash([46, 260]);
  P_STEAM.forEach((p, i) => {
    ctx.lineDashOffset = -((t * 150 + i * 150) % 306);
    ctx.stroke(p);
  });
  ctx.setLineDash([]);
  ctx.restore();

  // Plant
  withTf(ctx, 1640, 668, 1, 1, 1.5 * Math.sin(2 * Math.PI * 0.5 * t), () => {
    (
      [
        [-30, -34],
        [0, -8],
        [30, 30],
      ] as [number, number][]
    ).forEach(([, rot], i) => {
      withTf(ctx, 0, 0, 1, 1, rot, () => {
        fillEllipse(ctx, 0, -58, 22, 58, i === 1 ? C.MI : C.MID);
      });
    });
  });
  fillRectR(ctx, 1600, 668, 80, 74, C.INK, 12);

  // Phone + lit screen + buzz
  const bz = t >= tp && t < tp + F(6) ? 3 * Math.cos(2 * Math.PI * 15 * (t - tp)) : 0;
  withTf(
    ctx,
    1300 + bz,
    740 - 4 * kick(t, T("exclaim") + F(10), 4, 0.4),
    1,
    1,
    (2 * bz) / 3,
    () => {
      ctx.fillStyle = C.INK;
      ctx.fill(P_PHONE_STAND);
      fillRectR(ctx, -62, -238, 124, 224, C.INK, 22);
      fillRectR(ctx, -52, -226, 104, 198, C.UD, 14);
      if (t >= tp) {
        const [s] = pop(t, tp, 4, 0.5);
        withTf(ctx, 0, -127 * (1 - s), 1, s, 0, () => {
          fillRectR(ctx, -52, -226, 104, 198, C.CR, 14);
          fillCircle(ctx, 26, -196, 13, C.CO);
          [
            [-36, -150, 72],
            [-36, -128, 52],
            [-36, -106, 62],
          ].forEach(([rx, ry, rw]) => fillRectR(ctx, rx, ry, rw, 10, C.INK, 5));
        });
      }
    }
  );
  if (t >= tp && t < tp + F(13)) {
    const [s] = pop(t, tp, 4, 0.4);
    const sc = Math.max(s, 0.01) * (1 - E.inB(inv(tp + F(9), tp + F(13), t)));
    P_BUZZ.forEach((paths) => {
      withTf(ctx, 1300, 740 - 10 * Math.sin(2 * Math.PI * 12 * t), sc, sc, 0, () => {
        ctx.strokeStyle = C.INK;
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        paths.forEach((p) => ctx.stroke(p));
      });
    });
  }

  // Desk
  fillRectR(ctx, -40, 736, 2000, 36, C.UL);
  fillRectR(ctx, -40, 772, 2000, 330, C.U);
  fillRectR(ctx, 330, 830, 300, 18, C.UD, 9);
  fillRectR(ctx, 1290, 830, 300, 18, C.UD, 9);

  // Notification bubble + bell + ping rings
  const bt = tp + F(1);
  const ba = T("bubbleAntic");
  const wt = T("wipe");
  if (t >= bt && t < wt) {
    const [s, k] = pop(t, bt, 2.6, 0.38, 0.25);
    const an = E.ioQ(inv(ba, wt, t));
    const grow = E.inC(inv(wt, wt + F(3), t));
    const bsx = (Math.max(s, 0) / (1 + k)) * (1 + 0.12 * an) * (1 + grow * 0.3);
    const bsy = Math.max(s, 0) * (1 + k) * (1 - 0.18 * an) * (1 + grow * 0.3);
    const brot = 3 * Math.sin(2 * Math.PI * 1.2 * (t - bt)) * (1 - an);
    const by = BUB.y + 6 * an - 34 * E.outQ(inv(T("exclaim") + F(10), wt, t));
    withTf(ctx, BUB.x, by, bsx, bsy, brot, () => {
      fillCircle(ctx, 0, -84, 58, C.CO);
      ctx.fillStyle = C.CO;
      ctx.fill(P_BUB_TAIL);
      const bellS = 1 - E.inB(inv(wt, wt + F(3), t));
      const bellR = 20 * kick(t, bt + F(3), 4.5, 0.22);
      withTf(ctx, 0, -84, bellS, bellS, bellR, () => {
        ctx.fillStyle = C.CR;
        ctx.fill(P_BELL);
        fillCircle(ctx, 0, 27, 7, C.CR);
        fillCircle(ctx, 0, -32, 5, C.CR);
      });
    });
  }
  [0, 1].forEach((i) => {
    drawRing(ctx, BUB.x, BUB.y - 84, t, bt + F(3 + i * 6), 64, 130, 12, C.CO, F(12));
  });

  // Exclamation mark
  if (t >= T("exclaim")) {
    const [s, k] = pop(t, T("exclaim"), 3, 0.35, 0.3);
    withTf(ctx, 1036, 262, Math.max(s, 0) / (1 + k), Math.max(s, 0) * (1 + k), 12 - 4 * s, () => {
      fillRectR(ctx, -9, -70, 18, 58, C.INK, 9);
      fillCircle(ctx, 0, 8, 10, C.INK);
      strokeLine(ctx, -34, -60, -50, -76, C.INK, 6, "round");
      strokeLine(ctx, 32, -54, 52, -64, C.INK, 6, "round");
    });
  }

  // Shape wipes: W1 (coral comet bubble) -> W2 (mint capsule) -> W3 (cream half-disc slam)
  const tc = crisp(t, 0);
  const BC = { x: BUB.x, y: BUB.y - 84 };
  const t1 = T("wipe");
  if (t >= t1) {
    const u1 = inv(t1, t1 + F(10), tc);
    const k = Math.exp(lerp(Math.log(1.12), Math.log(34), E.ioQ(u1)));
    const L = 84 + 120 * E.outQ(inv(t1, t1 + F(5), tc));
    const a0 = 62 * DEG;
    withTf(ctx, BC.x - 160 * E.ioQ(u1), BC.y + 60 * E.ioQ(u1), k, k, 175 * E.outC(u1), () => {
      fillCircle(ctx, 0, 0, 58, C.CO);
      ctx.fillStyle = C.CO;
      ctx.beginPath();
      ctx.moveTo(-58 * Math.cos(a0), 58 * Math.sin(a0));
      ctx.lineTo(0, L);
      ctx.lineTo(58 * Math.cos(a0), 58 * Math.sin(a0));
      ctx.closePath();
      ctx.fill();
    });
  }
  const t2 = T("wipe2");
  if (t >= t2) {
    const u2 = inv(t2, t2 + F(9), tc);
    const k = Math.exp(lerp(Math.log(0.03), 0, E.ioQ(u2)));
    withTf(
      ctx,
      lerp(BC.x, 1060, E.outQ(u2)),
      lerp(BC.y, 500, E.outQ(u2)),
      k,
      k,
      25 * (1 - E.outB(u2, 1.6)),
      () => {
        fillRectR(ctx, -1500, -750, 3000, 1500, C.MI, 750);
      }
    );
  }
  const t3 = T("wipe3");
  const sl = T("slam");
  if (t >= t3) {
    const u3 = inv(t3, sl, tc);
    const kk = kick(tc, sl, 3.5, 0.4);
    withTf(ctx, 1060, -110 - 2300 * (1 - E.inQ(u3)) + 40 * kk, 1, 1 - 0.06 * kk, 7 * (1 - u3), () => {
      ctx.fillStyle = C.CR;
      ctx.beginPath();
      ctx.arc(0, 0, 1700, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
    });
  }
}

// ============================================================ Act 1 & 2: World (City + Interior)
function drawWorld(
  ctx: any,
  t: number,
  cam: { s: number; cx: number; cy: number },
  tr: number
) {
  if (t >= T("coreDot") + F(4)) return;

  // Once the camera has pushed completely through the hero window, render the interior directly
  // in screen-aligned coordinates (exact same net matrix, avoids 30x -> 1/30 mask atlas overflow!)
  if (t >= T("arrive")) {
    const netScale = cam.s * (HW.w / 1920);
    const ox = (HW.x - cam.cx) * cam.s + 960;
    const oy = (HW.y - cam.cy) * cam.s + 540;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(netScale, netScale);
    ctx.translate(860, -153);
    ctx.scale(1.15, 1.15);
    ctx.translate(-860, 153);
    drawInterior(ctx, t);
    ctx.restore();
    return;
  }

  // Screen-space sky fill (avoids huge 10000x10000 transformed path blowing out GPU mask atlas)
  fillRectR(ctx, 0, 0, 1920, 1080, C.U);

  ctx.save();
  ctx.translate(960, 540);
  ctx.scale(cam.s, cam.s);
  ctx.translate(-cam.cx, -cam.cy);

  const visX0 = cam.cx - 980 / cam.s;
  const visX1 = cam.cx + 980 / cam.s;
  const visY1 = cam.cy + 560 / cam.s;

  // Opening sky tone-on-tone shapes
  const skyDefs: {
    x: number;
    y: number;
    t0: number;
    out: number;
    rs: number;
    r0?: number;
    draw: () => void;
  }[] = [
    {
      x: 430,
      y: 420,
      t0: F(15),
      out: F(36),
      rs: 6,
      draw: () => strokeCircle(ctx, 0, 0, 96, C.UT, 30),
    },
    {
      x: 1500,
      y: 470,
      t0: F(17),
      out: F(38),
      rs: 14,
      draw: () => {
        strokeLine(ctx, -34, 0, 34, 0, C.UT, 20, "round");
        strokeLine(ctx, 0, -34, 0, 34, C.UT, 20, "round");
      },
    },
    {
      x: 610,
      y: 700,
      t0: F(24),
      out: F(40),
      rs: -4,
      r0: -24,
      draw: () => fillRectR(ctx, -110, -36, 220, 72, C.UT, 36),
    },
    {
      x: 1330,
      y: 690,
      t0: F(25),
      out: F(42),
      rs: 5,
      r0: 18,
      draw: () => {
        ctx.fillStyle = C.UT;
        ctx.beginPath();
        ctx.arc(0, 0, 80, Math.PI, Math.PI * 2, false);
        ctx.closePath();
        ctx.fill();
      },
    },
  ];
  skyDefs.forEach((d) => {
    const [s, k] = pop(t, d.t0, 2.4, 0.4, 0.22);
    const o = inv(d.out, d.out + F(6), t);
    if (t < d.t0 || o >= 1) return;
    const so = Math.max(s, 0) * (1 - E.inB(o, 2.2));
    withTf(
      ctx,
      d.x + 5 * Math.sin(1.3 * t + d.x),
      d.y + 5 * Math.cos(1.1 * t + d.y),
      Math.max(so, 0.001) * (1 + k),
      Math.max(so, 0.001) / (1 + k),
      (d.r0 || 0) + d.rs * (t - d.t0) * 10 - 40 * (1 - s),
      d.draw
    );
  });

  // Far skyline
  FAR_BUILDINGS.forEach((fb) => {
    const [s, k] = pop(t, fb.t0, 2.0, 0.5, 0.1);
    if (s <= 0.001) return;
    withTf(ctx, fb.x, GY + 2, 1 / (1 + k * 0.5), Math.max(s, 0) * (1 + k), 0, () => {
      fillRectR(ctx, -fb.w / 2, -fb.h, fb.w, fb.h + 2, C.UL);
      fb.wins.forEach((w) => fillRectR(ctx, w.x, w.y, 12, 16, "#6060FF", 3));
    });
  });

  // Sun rays
  for (let i = 0; i < 12; i++) {
    const t0 = T("rays") + i * F(0.6);
    if (t < t0) continue;
    const a = (i / 12) * Math.PI * 2 + t * 0.14;
    const u = E.outB(inv(t0, t0 + F(9), t), 2.2);
    const r0 = SUN.r + 26;
    const r1 = r0 + 40 * u;
    strokeLine(
      ctx,
      SUN.x + Math.cos(a) * r0,
      SUN.y + Math.sin(a) * r0,
      SUN.x + Math.cos(a) * r1,
      SUN.y + Math.sin(a) * r1,
      C.CO,
      12,
      "round"
    );
  }

  // Speed lines + Hero dot
  const b = ballA(tr);
  {
    const b2 = ballA(tr + 1 / 120);
    const vx = (b2.x - b.x) * 120;
    const vy = (b2.y - b.y) * 120;
    const sp = Math.hypot(vx, vy);
    const L = clamp((sp - 100) / 1300) * 190;
    const ux = -vx / (sp || 1);
    const uy = -vy / (sp || 1);
    const nx = -uy;
    const ny = ux;
    [0, 1].forEach((i) => {
      const o = [-0.3, 0.3][i];
      const li = L * [1, 0.78][i];
      if (!(li > 6 && (t < T("impact1") - 0.004 || (t > T("launch") && t < T("sunLand"))))) return;
      const bx = b.x + nx * o * b.r + ux * (b.r * 1.3 + [0, 24][i]);
      const by = b.y + ny * o * b.r + uy * (b.r * 1.3 + [0, 24][i]);
      strokeLine(ctx, bx, by, bx + ux * li, by + uy * li, C.CR, 8, "round");
    });
  }
  withTf(ctx, b.x, b.y, b.sx, b.sy, b.rot, () => {
    fillCircle(ctx, 0, 0, b.r, C.CO);
  });

  // Clouds
  CLOUDS.forEach((c) => {
    const u = E.outQt(inv(c.t0, c.t0 + F(26), t));
    const cx = lerp(c.from, c.x, u) + (t - c.t0) * 9 * (u > 0 ? 1 : 0);
    const csx = c.s * (1 + 0.04 * kick(t, c.t0 + F(20), 2, 0.5));
    withTf(ctx, cx, c.y, csx, c.s, 0, () => {
      fillRectR(ctx, -100, -28, 200, 56, C.CR, 28);
      fillCircle(ctx, -26, -30, 44, C.CR);
      fillCircle(ctx, 42, -20, 32, C.CR);
    });
  });

  // Buildings
  BLD.forEach((bl) => {
    const [s, k] = pop(t, bl.t0, 2.3, 0.4, 0.22);
    if (s <= 0.001) return;
    withTf(ctx, bl.cx, GY, 1 / (1 + k), Math.max(s, 0) * (1 + k), 0, () => {
      const w = bl.w;
      const h = bl.h;
      const d = SHADE[bl.c];
      const sw = Math.round(w * 0.14);

      // Roofs
      if (bl.roof === "flat") {
        fillRectR(ctx, -w / 2 - 6, -h - 10, w + 12, 14, d, 5);
      } else if (bl.roof === "step") {
        fillRectR(ctx, -w * 0.3, -h - 40, w * 0.6, 44, bl.c);
        fillRectR(ctx, w * 0.3 - sw * 0.8, -h - 40, sw * 0.8, 44, d);
        fillRectR(ctx, -w * 0.3 - 5, -h - 48, w * 0.6 + 10, 12, d, 5);
      } else if (bl.roof === "arch") {
        ctx.fillStyle = bl.c;
        ctx.beginPath();
        ctx.arc(0, -h + 1, w / 2, Math.PI, Math.PI * 2, false);
        ctx.closePath();
        ctx.fill();
        fillCircle(ctx, 0, -h - w * 0.2, w * 0.13, bl.c === C.SU ? C.CR : C.SU);
      } else if (bl.roof === "antenna") {
        fillRectR(ctx, -w * 0.22, -h - 26, w * 0.44, 28, d);
        strokeLine(ctx, 0, -h - 26, 0, -h - 92, C.INK, 6, "round");
        fillCircle(ctx, 0, -h - 96, 9 * (0.75 + 0.25 * Math.abs(Math.sin(t * 3.2))), C.CO);
      } else if (bl.roof === "dome") {
        ctx.fillStyle = d;
        ctx.beginPath();
        ctx.arc(0, -h + 1, w * 0.38, Math.PI, Math.PI * 2, false);
        ctx.closePath();
        ctx.fill();
      } else if (bl.roof === "tri") {
        ctx.fillStyle = d;
        ctx.beginPath();
        ctx.moveTo(-w / 2 - 8, -h + 1);
        ctx.lineTo(0, -h - 74);
        ctx.lineTo(w / 2 + 8, -h + 1);
        ctx.closePath();
        ctx.fill();
      } else if (bl.roof === "sign") {
        fillRectR(ctx, -40, -h - 30, 8, 32, C.INK);
        fillRectR(ctx, 32, -h - 30, 8, 32, C.INK);
        fillRectR(ctx, -56, -h - 70, 112, 44, C.CR, 10);
        fillCircle(ctx, -30, -h - 48, 11, C.CO);
        fillRectR(ctx, -12, -h - 56, 50, 8, C.INK, 4);
        fillRectR(ctx, -12, -h - 44, 34, 8, C.INK, 4);
      }

      // Main body + right shade
      fillRectR(ctx, -w / 2, -h, w, h + 1, bl.c);
      fillRectR(ctx, w / 2 - sw, -h, sw, h + 1, d);

      if (bl.hero) {
        for (let j = 0; j < 9; j++) {
          for (const wx of [-76, 0]) {
            if (j === 5 && wx === -76) {
              fillRectR(ctx, wx, -500 + j * 50, 64, 36, C.INKW, 3);
            } else {
              fillCircle(ctx, wx + 32, -482 + j * 50, 15, C.INKW);
            }
          }
        }
        fillRectR(ctx, -22, -56, 44, 56, C.INKW, 8);

        // Hero window clipped interior
        const hw = T("heroWin");
        const bu = E.outC(inv(hw, hw + F(5), t));
        if (bu > 0.001) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(HL.x, HL.y, HW.w, HW.h);
          ctx.clip();
          ctx.translate(HL.x, HL.y);
          ctx.scale(HW.w / 1920, HW.w / 1920);
          ctx.translate(860, -153);
          ctx.scale(1.15, 1.15);
          ctx.translate(-860, 153);
          drawInterior(ctx, t);
          ctx.restore();
        }
        // Blind
        if (bu < 1) {
          fillRectR(ctx, HL.x, HL.y, HW.w, HW.h * (1 - bu), t >= F(78) ? C.SU : C.INKW);
        }
        // Sill
        const [ss] = pop(t, hw, 3, 0.45);
        const swSill = (HW.w + 10) * Math.max(ss, 0);
        if (swSill > 0.5) {
          fillRectR(ctx, HL.x + HW.w / 2 - swSill / 2, HL.y + HW.h + 2, swSill, 6, C.CR, 3);
        }
        // Hero sparks
        [-2.5, -0.64, 0.64, 2.5].forEach((ang) => {
          drawBurstLine(
            ctx,
            HL.x + HW.w / 2,
            HL.y + HW.h / 2,
            ang,
            44,
            64,
            t,
            hw + F(1),
            C.CR,
            4,
            F(9)
          );
        });
      } else {
        const m = 16;
        const gap = 12;
        const usable = w - sw - 2 * m + 4;
        const cols = bl.cols || 2;
        const rows = bl.rows || 3;
        const ww = (usable - (cols - 1) * gap) / cols;
        const wh = 28;
        const rad = Math.min(ww, wh) * 0.47;
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const wx = -w / 2 + m + i * (ww + gap);
            const wy = -h + 36 + j * 46;
            fillCircle(ctx, wx + ww / 2, wy + wh / 2, rad, WUNLIT[bl.c]);
          }
        }
        bl.lits.forEach((l) => {
          const [ls] = pop(t, l.t0, 3, 0.42);
          if (ls > 0.01) fillCircle(ctx, l.x, l.y, l.r * Math.max(ls, 0), l.fill);
        });
        if (bl.door) {
          fillRectR(ctx, -w * 0.12 - sw / 2, -52, w * 0.24, 52, d, 8);
        }
      }
    });
  });

  // Trees
  TREES.forEach((trDef) => {
    const [s, k] = pop(t, trDef.t0, 2.8, 0.38, 0.2);
    if (s <= 0.001) return;
    withTf(
      ctx,
      trDef.x,
      GY,
      Math.max(s, 0) / (1 + k),
      Math.max(s, 0) * (1 + k),
      2.5 * Math.sin(2 * Math.PI * 0.7 * t + trDef.x),
      () => {
        fillRectR(ctx, -4, -trDef.h, 8, trDef.h, C.INK);
        const yT = -trDef.h - 1.8 * trDef.r;
        const yB = -trDef.h + trDef.r;
        fillRectR(ctx, -trDef.r, yT, 2 * trDef.r, yB - yT, C.MI, trDef.r);
        // Right half shade
        ctx.fillStyle = C.MID;
        ctx.beginPath();
        ctx.moveTo(0, yT);
        ctx.arc(0, yT + trDef.r, trDef.r, -Math.PI / 2, 0, false);
        ctx.lineTo(trDef.r, yB - trDef.r);
        ctx.arc(0, yB - trDef.r, trDef.r, 0, Math.PI / 2, false);
        ctx.closePath();
        ctx.fill();
      }
    );
  });

  // Ground sweep + Road + Lanes (clamped to visible frustum to keep GPU mask atlas happy)
  const tg = crisp(t, 0.06);
  const ge = lerp(0, 1900, E.outQ(inv(F(1.5), F(14), tg)));
  const sm =
    ((0.6 * 1900 * 2 * (1 - inv(F(1.5), F(14), tg))) / 12.5) * (ge > 0 ? 1 : 0);
  const gx0 = Math.max(-4000, visX0 - 40);
  const gx1 = ge >= 1899 ? Math.min(6000, visX1 + 40) : Math.min(ge, visX1 + 40);
  const gH = Math.max(0, Math.min(4000, visY1 - GY + 60));
  if (gx1 > gx0 && gH > 0) {
    fillRectR(ctx, gx0, GY, gx1 - gx0, gH, C.CR);
  }
  if (ge > 0 && ge < 1890 && gH > 0) {
    fillRectR(ctx, ge - sm, GY, 170 + sm, gH, C.SU);
  }

  // Ball ground shadow
  const hgt = GY - R0 - b.y;
  if (b.sh > 0.01 && t > F(3)) {
    fillEllipse(
      ctx,
      960,
      GY + 4,
      68 * b.sh * (1 - clamp(hgt / 900) * 0.5) * b.sx,
      9 * b.sh,
      C.CRS
    );
  }

  // Road & Lanes
  if (gx1 > gx0 && visY1 >= 872) {
    fillRectR(ctx, gx0, 872, gx1 - gx0, 42, C.CRD);
  }
  LANES.forEach((lx) => {
    if (ge >= 1899 || lx + 48 < ge) {
      fillRectR(ctx, lx, 890, 48, 7, C.CR, 3.5);
    }
  });

  // Building ground shadow slabs
  BLD.forEach((bl) => {
    const [s, k] = pop(t, bl.t0, 2.3, 0.4, 0.22);
    if (s <= 0.001) return;
    withTf(ctx, bl.cx, GY, Math.max(s, 0) / (1 + k), Math.max(s, 0), 0, () => {
      ctx.fillStyle = C.CRD;
      ctx.beginPath();
      ctx.moveTo(-bl.w / 2, 0);
      ctx.lineTo(bl.w / 2, 0);
      ctx.lineTo(bl.w / 2 - 34, 26);
      ctx.lineTo(-bl.w / 2 - 34, 26);
      ctx.closePath();
      ctx.fill();
    });
  });

  // Bus
  {
    const u = inv(1.62, 2.85, t);
    if (u > 0 && u < 1) {
      const e = u * u * (3 - 2 * u);
      const bx = lerp(-320, 2260, e);
      const v = ((6 * u * (1 - u)) / 1.23) * 2580;
      const vn = (v / 3146) ** 12;
      withTf(ctx, bx, 900, 1, 1, 0, () => {
        withTf(
          ctx,
          0,
          -3 * Math.abs(Math.sin(2 * Math.PI * 5.5 * t)),
          1 + 0.6 * vn,
          1 - 0.12 * vn,
          -2.2 * (1 - 2 * u) * (u < 0.5 ? 1 : 0.5),
          () => {
            fillRectR(ctx, -104, -78, 208, 64, C.CO, 24);
            fillRectR(ctx, -104, -34, 208, 20, C.COD);
            ctx.fillStyle = C.CR;
            ctx.fill(P_BUS_WIN);
            [-84, -40, 4].forEach((wx) => fillRectR(ctx, wx, -64, 36, 24, C.CR, 7));
          }
        );
        [-60, 64].forEach((wx) => {
          withTf(ctx, wx, 0, 1, 1, ((bx / 17) * 180) / Math.PI, () => {
            fillCircle(ctx, 0, 0, 17, C.INK);
            fillRectR(ctx, -3, -12, 6, 10, C.CR, 3);
          });
        });
      });
    }
  }

  // Impact 1 & Impact 2 burst lines & ground ripples
  (
    [
      [T("impact1"), 1],
      [T("impact2"), 0.6],
    ] as [number, number][]
  ).forEach(([t0, sc]) => {
    const ripCols = [C.SU, C.CRS];
    ripCols.forEach((col, j) => {
      const rt0 = t0 + F(3 * j);
      const u = inv(rt0, rt0 + F(12), t);
      if (t < rt0 || u >= 1) return;
      const rx = lerp(100, 100 + (300 - 60 * j) * sc, E.outC(u));
      strokeEllipse(ctx, 960, GY + 6, rx, rx * 0.13, col, (15 - 5 * j) * sc * (1 - E.outQ(u)));
    });
    const angs = [-168, -143, -117, -63, -37, -12];
    const cols = [C.SU, C.CR, C.SU, C.SU, C.CR, C.SU];
    const lens = [150, 100, 196, 196, 100, 150];
    angs.forEach((deg, i) => {
      drawBurstLine(
        ctx,
        960,
        GY - 6,
        deg * DEG,
        100 + 12 * (i % 2),
        100 + lens[i] * sc,
        t,
        t0,
        cols[i],
        17 * (sc > 0.8 ? 1 : 0.75),
        F(10)
      );
    });
  });

  ctx.restore();
}

// ============================================================ Screen-space glass push streaks & flash
function drawStreaksAndFlash(
  ctx: any,
  t: number,
  fr: number,
  cam: { s: number; cx: number; cy: number }
) {
  if (fr === 105) {
    const a = localToScreen(cam, 0, 0);
    const b = localToScreen(cam, 1920, 1080);
    fillRectR(ctx, a.x, a.y, b.x - a.x, b.y - a.y, C.CR);
  }
  const c = localToScreen(cam, 960, 540);
  const tc = crisp(t, 0.3);
  STREAKS.forEach((k) => {
    const u = (tc - F(k.f0)) / F(2);
    if (u < 0 || u >= 1) return;
    const ra = k.r0 + 320 * u;
    const rb = ra + k.len * (1 - 0.35 * u);
    const w = k.w * (1 - 0.3 * u);
    const wi = w * 0.3;
    const dx = Math.cos(k.a);
    const dy = Math.sin(k.a);
    const nx = -dy;
    const ny = dx;
    const ax = c.x + dx * ra;
    const ay = c.y + dy * ra;
    const bx = c.x + dx * rb;
    const by = c.y + dy * rb;
    ctx.fillStyle = k.fill;
    ctx.beginPath();
    ctx.moveTo(ax + nx * (wi / 2), ay + ny * (wi / 2));
    ctx.lineTo(bx + nx * (w / 2), by + ny * (w / 2));
    ctx.arc(bx, by, w / 2, k.a + Math.PI / 2, k.a - Math.PI / 2, true);
    ctx.lineTo(ax - nx * (wi / 2), ay - ny * (wi / 2));
    ctx.arc(ax, ay, wi / 2, k.a - Math.PI / 2, k.a + Math.PI / 2, true);
    ctx.closePath();
    ctx.fill();
  });
}

// ============================================================ Act 3: 2x2 Quadrants
function drawIcons(ctx: any, t: number, tr: number) {
  if (t < T("coreDot") || t > CL.x1) return;
  fillRectR(ctx, -10, -10, 1940, 1100, C.CR);

  const tc0 = T("coreHit");
  const cu1 = E.inQ(inv(CL.ca, CL.c1, t));

  // Checker rectangles popping from center
  (
    [
      [0, -540],
      [-960, 0],
    ] as [number, number][]
  ).forEach(([rx, ry], i) => {
    const s = Math.max(pop(t, tc0 + F(i * 0.5), 3.2, 0.5, 0)[0], 0);
    if (s <= 0.002) return;
    withTf(ctx, 960, 540, s, s, 0, () => {
      fillRectR(ctx, rx, ry, 960, 540, C.CRD);
    });
  });

  // Ghost labels
  QD.forEach((q, i) => {
    const [s] = pop(t, tc0 + F(1 + i * 1.2), 3, 0.45, 0);
    const g = Math.max(s, 0) * (1 - cu1);
    if (g <= 0.01) return;
    withTf(ctx, q.lx, q.ly, g, g, 0, () => {
      drawQuadLabel(ctx, q.n, q.w, q.right, q.ghostColor);
    });
  });

  // Quadrants
  QD.forEach((q, i) => {
    const t0 = q.t0;
    if (t < t0) return;
    const c = i === 0 ? 0 : cu1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(q.x0, q.y0, 960, 540);
    ctx.clip();

    // Expanding / collapsing field circle
    if (c <= 0) {
      const r = Math.max(0, q.RL * spring(t - t0, 2.6, 0.55));
      fillCircle(ctx, q.L.x, q.L.y, r, q.col);
    } else {
      fillCircle(ctx, q.K.x, q.K.y, q.RK * (1 - c), q.col);
    }

    // Icon group
    const cs = 1 - c;
    if (cs > 0.002) {
      ctx.save();
      ctx.translate(q.K.x, q.K.y);
      ctx.scale(cs, cs);
      ctx.translate(-q.K.x, -q.K.y);

      if (q.k === "bar") {
        const b = barS(t);
        const sk = 1 - cu1;
        const bars: [number, number, string][] = [
          [360, 120, C.UL],
          [480, 190, C.UL],
          [600, 270, C.CR],
        ];
        bars.forEach(([bx, bh, bcol], j) => {
          const [bs, bk] = j === 2 ? [b, 0] : pop(t, t0 + F(3 + j * 2), 3, 0.4, 0.18);
          if (!(j === 2 || sk > 0.002)) return;
          const sy = Math.max(bs, 0) * (1 + bk) * (j === 2 ? 1 : sk);
          withTf(ctx, bx, 440, 1 / (1 + bk), sy, 0, () => {
            fillRectR(ctx, -42, -bh, 84, bh + 20, bcol, 24);
          });
        });
        const bsc = Math.max(pop(t, t0, 3.4, 0.5, 0)[0], 0) * sk;
        if (bsc > 0.002) {
          withTf(ctx, 480, 0, bsc, 1, 0, () => {
            fillRectR(ctx, -190, 440, 380, 26, C.CR, 13);
          });
        }
      } else if (q.k === "check") {
        const pp = penP(t);
        if (pp.p > 0.002) {
          const l1 = Math.hypot(105, 105);
          const l2 = Math.hypot(220, 230);
          const d = pp.p * (l1 + l2);
          ctx.strokeStyle = C.INK;
          ctx.lineWidth = 62;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(1280, 310);
          if (d < l1) {
            ctx.lineTo(1280 + (105 * d) / l1, 310 + (105 * d) / l1);
          } else {
            ctx.lineTo(1385, 415);
            ctx.lineTo(1385 + (220 * (d - l1)) / l2, 415 - (230 * (d - l1)) / l2);
          }
          ctx.stroke();
        }
      } else if (q.k === "heart") {
        const [m] = pop(t, t0, 3, 0.45, 0);
        const mm = Math.max(m, 0);
        const h3 = HOPS[3];
        const an = E.outQ(inv(h3.a, h3.o, t)) * (t < h3.o ? 1 : 0);
        const kb = 0.16 * kick(t, h3.o, 3.4, 0.32) + 0.08 * kick(t, t0 + F(7), 3.4, 0.32);
        withTf(
          ctx,
          1440,
          810 + 14 * an,
          (1 + 0.1 * an) * (1 + kb),
          (1 - 0.14 * an) * (1 + kb * 0.8),
          0,
          () => {
            const hr = lerp(R_D, 110, mm);
            fillCircle(ctx, -78 * mm, lerp(0, -62, mm), hr, C.CO);
            fillCircle(ctx, 78 * mm, lerp(0, -62, mm), hr, C.CO);
            const ds = lerp(60, 220, mm);
            withTf(ctx, 0, lerp(0, 16, mm), 1, 1, 45, () => {
              fillRectR(ctx, -ds / 2, -ds / 2, ds, ds, C.CO);
            });
          }
        );
      } else if (q.k === "coin") {
        const [g] = pop(t, t0, 2.6, 0.48, 0);
        const R = lerp(R_D, 180, Math.max(g, 0));
        const th = 2 * Math.PI * E.ioQ(inv(t0, t0 + F(8), t));
        const cosT = Math.cos(th);
        const sxF = (Math.max(Math.abs(cosT), 0.03) * R) / 180;
        const syF = R / 180;
        withTf(ctx, 480, 810, 1, 1, 0, () => {
          // Rim
          if (Math.abs(cosT) < 0.985) {
            withTf(ctx, (20 * Math.sin(th) * R) / 180, 0, sxF, syF, 0, () => {
              fillCircle(ctx, 0, 0, 180, th < Math.PI / 2 ? C.COD : C.SUE);
            });
          }
          // Face
          withTf(ctx, 0, 0, sxF, syF, 0, () => {
            if (th < Math.PI / 2) {
              fillCircle(ctx, 0, 0, 180, C.CO);
            } else if (cosT >= 0) {
              fillCircle(ctx, 0, 0, 180, C.SU);
              strokeCircle(ctx, 0, 0, 140, C.SUD, 16);
              ctx.fillStyle = C.SUE;
              ctx.font = "700 200px sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "alphabetic";
              ctx.fillText("¥", 0, 68);
            } else {
              fillCircle(ctx, 0, 0, 180, C.SUD);
              fillCircle(ctx, 0, 0, 118, C.SUE);
            }
          });
        });
      }

      ctx.restore();
    }

    // Quadrant label
    {
      const [s] = pop(t, t0 + F(2), 3, 0.45, 0);
      const ls = Math.max(s, 0) * (1 - cu1);
      if (ls > 0.01) {
        withTf(ctx, q.lx, q.ly, ls, ls, 0, () => {
          drawQuadLabel(ctx, q.n, q.w, q.right, q.ink);
        });
      }
    }

    // Accent dashes
    q.dashes.forEach((a) => {
      drawBurstLine(ctx, q.L.x, q.L.y, a, q.dr0, q.dr0 + 96, t, t0, q.dsh, 12, F(6));
    });

    // Resting key dot
    let kd = 0;
    if (q.k === "bar" && t >= HOPS[1].o) kd = 1;
    if (q.k === "check" && t >= HOPS[2].o) kd = 1;
    if ((q.k === "heart" || q.k === "coin") && cu1 > 0) {
      kd = Math.max(pop(t, CL.ca, 4, 0.5, 0)[0], 0);
    }
    const kEnd = i === 0 ? CL.x0 : ZIP0[i];
    if (kd > 0 && t < kEnd) {
      const ky = q.k === "bar" ? capY(t) : q.K.y;
      fillCircle(ctx, q.K.x, ky, R_D * kd, C.CO);
    }

    ctx.restore();
  });

  // Hero hopping dot (above quadrants)
  const hd = hero(tr);
  if (hd) {
    withTf(ctx, hd.x, hd.y, hd.sx, hd.sy, hd.rot, () => {
      fillCircle(ctx, 0, 0, R_D, C.CO);
    });
  }
}

// ============================================================ Act 4: Logo Lockup
function drawLogo(ctx: any, t: number, tr: number, M: LogoMetrics) {
  if (t < CL.x0) return;
  const dl = T("dotLand2");
  const lau = T("dotRise");
  const PC = { x: M.TIT.x, y: (M.IB.y0 + M.IB.y1) / 2 };
  const z = logoZ(t);

  ctx.save();
  ctx.translate(PC.x, PC.y);
  ctx.scale(z, z);
  ctx.translate(-PC.x, -PC.y);

  // Expanding ultramarine background from TL quadrant
  if (t < CL.x1) {
    const u = E.outQt(inv(CL.x0, CL.x1, t));
    fillRectR(ctx, 0, 0, lerp(960, 1920, u), lerp(540, 1080, u), C.U);
  } else {
    fillRectR(ctx, -400, -400, 2720, 1880, C.U);
  }

  // Morphing stem bar (TL tall cream bar -> dotless ı stem)
  if (t < CL.x1) {
    const b = stemBox(morphP(t), M);
    fillRectR(ctx, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, C.CR, b.rx);
  }

  // Expanding rings behind wordmark
  drawRing(ctx, M.TIT.x, M.TIT.y, t, dl, 60, 1100, 24, C.CO, F(10));
  drawRing(ctx, M.TIT.x, M.TIT.y, t, T("beatBob2"), M.DOT_R + 14, M.DOT_R + 170, 18, C.CO, F(12));

  // Wordmark letters ("popwıse")
  const an = t < lau ? E.outQ(inv(CL.x1, lau, t)) : 0;
  ctx.font = M.wfont;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "start";
  M.LET.forEach((L) => {
    if (L.i === 4) {
      if (t < CL.x1) return;
      const stem =
        0.12 * kick(t, dl, 3.5, 0.4) + 0.07 * an - 0.05 * kick(t, lau, 4, 0.4);
      withTf(ctx, L.cx, M.WBASE, 1 + 0.5 * stem, 1 - stem, 0, () => {
        ctx.fillStyle = C.CR;
        ctx.fillText(L.ch, -L.w / 2, 0);
      });
      return;
    }
    if (t < L.t0) return;
    const [s, k] = pop(t, L.t0, 5, 0.65, 0.1, 0.5);
    const sc = Math.max(s, 0);
    const dip = 10 * kick(t, dl + F(Math.abs(L.i - 4)), 3.2, 0.4);
    withTf(ctx, L.cx, M.WBASE + dip, sc / (1 + k * 0.5), sc * (1 + k), 0, () => {
      ctx.fillStyle = C.CR;
      ctx.fillText(L.ch, -L.w / 2, 0);
    });
  });

  // Chinese tagline ("每天 聪明一点点") + coral flipping dots inside "点点"
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, M.CNB - 94, 1920, 116);
  ctx.clip();
  ctx.font = M.cnFont;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "start";
  M.CNCH.forEach((c) => {
    const u = E.outB(inv(c.t0, c.t0 + F(11), t), 1.4);
    const cy = M.CNB + 100 * (1 - u);
    ctx.save();
    ctx.translate(c.x, cy);
    ctx.fillStyle = C.CR;
    ctx.fillText(c.ch, 0, 0);

    // Flipping coral dots of 点
    if (c.ch === "点") {
      M.CNDOTS.forEach((d) => {
        if (d.ci !== c.i || t < d.t0) return;
        const sc = Math.max(spring(t - d.t0, 3.4, 0.5), 0);
        if (sc <= 0.01) return;
        withTf(ctx, d.cx, d.cy - 5 * kick(t, d.t0, 3, 0.45), sc, sc, 0, () => {
          ctx.translate(-d.cx, -d.cy);
          ctx.beginPath();
          ctx.rect(d.box.x0, d.box.y0, d.box.x1 - d.box.x0, d.box.y1 - d.box.y0);
          ctx.clip();
          ctx.fillStyle = C.CO;
          ctx.fillText("点", 0, 0);
        });
      });
    }
    ctx.restore();
  });
  ctx.restore();

  // English tagline ("EVERY DAY, A LITTLE WISER")
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 752, 1920, 54);
  ctx.clip();
  {
    const te = T("tagEN");
    const u = E.outB(inv(te, te + F(12), t), 1.2);
    ctx.font = "600 36px sans-serif";
    ctx.fillStyle = "#CFCFFF";
    ctx.textBaseline = "alphabetic";
    fillSpacedText(ctx, "EVERY DAY, A LITTLE WISER", 960 + 4, 792 + 50 * (1 - u), 10, "center");
  }
  ctx.restore();

  // Landing rays around tittle
  LAND_RAYS.forEach((lr) => {
    drawBurstLine(
      ctx,
      M.TIT.x,
      M.TIT.y + M.DOT_R * 0.5,
      lr.a,
      M.DOT_R + 20,
      M.DOT_R + 20 + lr.len,
      t,
      dl,
      C.SU,
      14,
      F(5)
    );
  });

  // Hero tittle dot
  {
    const D = logoDot(t, tr, M);
    withTf(ctx, D.x, D.y, D.sx, D.sy, D.rot, () => {
      fillCircle(ctx, 0, 0, D.r, C.CO);
    });
  }

  // Flicked coral spark from tittle to 点点 at 9.0s
  if (M.CNDOTS.length > 0) {
    const s0 = T("beatBob1");
    const s1 = T("cnFlip");
    const P0 = { x: M.TIT.x, y: M.TIT.y - 24 };
    const P1 = { x: M.CNDOTS[0].sx, y: M.CNDOTS[0].sy };
    const ts = tr >= s0 && tr < s1 ? tr : t;
    if (ts >= s0 && ts < s1) {
      const u = inv(s0, s1, ts);
      const p = arcP(P0, P1, 110, u);
      const p2 = arcP(P0, P1, 110, Math.min(1, u + 0.06));
      const st = 1 + clamp(Math.hypot(p2.x - p.x, p2.y - p.y) / 40) * 0.4;
      withTf(
        ctx,
        p.x,
        p.y,
        st,
        1 / st,
        (Math.atan2(p2.y - p.y, p2.x - p.x) * 180) / Math.PI,
        () => {
          fillCircle(ctx, 0, 0, 13, C.CO);
        }
      );
    }
    drawRing(ctx, M.CNDOTS[0].sx, M.CNDOTS[0].sy, t, s1, 18, 84, 10, C.CO, F(9));
  }

  // Bottom-right 2x2 palette signature dots
  SIG.forEach((o) => {
    const s = Math.max(pop(t, o.t0, 3.2, 0.45, 0)[0], 0);
    if (s <= 0.01) return;
    fillCircle(ctx, o.x, o.y, 9 * s, o.c);
  });

  ctx.restore();
}

// ============================================================ Top layer: Zip Dots
function drawZipDots(ctx: any, tr: number, M: LogoMetrics) {
  for (let i = 1; i < 4; i++) {
    const z0 = ZIP0[i];
    const u = inv(z0, z0 + CL.zd, tr);
    if (!(tr >= z0 - F(0.5) && u < 1)) continue;
    const q = QD[i];
    const cp = capPos(tr, M);
    const e = u ** 1.8;
    const e2 = Math.min(1, (u + 0.08) ** 1.8);
    const x = lerp(q.K.x, cp.x, e);
    const y = lerp(q.K.y, cp.y, e);
    const vx = lerp(q.K.x, cp.x, e2) - x;
    const vy = lerp(q.K.y, cp.y, e2) - y;
    const st = 1 + clamp(Math.hypot(vx, vy) / 60) * 0.35;
    const r = lerp(R_D, cp.r * 0.8, e);
    withTf(ctx, x, y, st, 1 / st, (Math.atan2(vy, vx) * 180) / Math.PI, () => {
      fillCircle(ctx, 0, 0, r, C.CO);
    });
  }
}

// ============================================================ Main Entry Point
export function renderFilm(ctx: any, t: number, _frame: number) {
  const M = getLogoMetrics(ctx);
  const tq = crisp(t, 0);
  const fr = Math.round(t * 30);
  const cam = { ...camera(t > 3.2 && t < 3.66 ? crisp(t, 0.45) : tq) };
  if (fr === 112) {
    cam.s *= 1.03;
    cam.cy -= 9 / cam.s;
  } else if (fr === 113) {
    cam.s *= 0.988;
    cam.cx += 7 / cam.s;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  drawWorld(ctx, tq, cam, t);
  drawStreaksAndFlash(ctx, t, fr, cam);
  drawIcons(ctx, tq, t);
  drawLogo(ctx, tq, t, M);
  drawZipDots(ctx, t, M);
}
