// 1:1 port of 09-bauhaus/film.js:
// - 15x9 ruled construction grid (16th-note plotter ticks relaxing to hairlines)
// - 4-plate ink colors (Y, R, B, K) on warm cream paper with misregistration & 9.5s press lock
// - 12-detent escapement rotation, off-beat construction targets, outer Bauhaus forms, ticker
// - Analytical front field (empty cells adopt nearest poster shape's ink & form)
// - Full 6-8s 4-ripple cascade: R1 (120px tile rotation), R2 (240px card flip to back Kandinsky triad),
//   R3 (240px column slide with static label strip), R4 (converging card flip home)
// - Vertical BAUHAUS headline, FORM · FARBE · FUNKTION + upright Chinese, Kandinsky key, press marks & beat counter.
import cues from "./cues.json";

export const W = 1920;
export const H = 1080;
export const M = 120;
export const Y0 = 60;
export const CX = 960;
export const CY = 540;
export const FPS = 30;
const DEG = Math.PI / 180;

export const PAPER = "#F1E9DA";
const INK_HEX: Record<string, string> = {
  Y: "#F2B705",
  R: "#E03C31",
  B: "#1E4FA3",
  K: "#111111",
  P: PAPER,
};

type EventDef = {
  id: string;
  t: number;
  t0?: number;
  until?: number;
  gx?: number;
  gy?: number;
};

type RippleDef = {
  id: string;
  verb: string;
  axis?: string;
  converge?: boolean;
  start: number;
  dur: number;
  span: number;
  size: number;
  angle?: number;
  dy?: number;
  origin: number[];
};

const EV: Record<string, EventDef> = Object.fromEntries(cues.events.map((e) => [e.id, e as EventDef]));
const RP: Record<string, RippleDef> = Object.fromEntries(cues.ripples.map((r) => [r.id, r as RippleDef]));
const DROP = cues.drop;
const FREEZE = cues.freeze;
const TRIM = cues.trim as [number, number, number, number]; // [120, 60, 1800, 1020]
const GT0 = EV.group_turn.t0!;
const GT1 = EV.group_turn.t;

// ---- Math / easing ----
import { clamp, lerp, easeInOutQuad as io2, easeInQuad as in2 } from "../shared/math";
const snap = (t: number) => Math.round(t * 30) / 30;
const prog = (t: number, t0: number, t1: number) => clamp((t - t0) / (t1 - t0));

// Shutter compression during card flips (0.5 -> 0.3)
const FLIPS = ["R2", "R4"].map((k) => [RP[k].start, RP[k].start + RP[k].span + RP[k].dur] as [number, number]);
function shutK(t: number): number {
  const q = snap(t);
  return FLIPS.some(([a0, a1]) => q >= a0 && q <= a1) ? 0.6 : 1;
}

export function registration(t: number): [number, number, number] {
  const q = snap(t);
  const f = Math.round(t * 30);
  const rv = EV.reveal.t;
  const lock = EV.lock.t;
  const R2 = RP.R2;
  let reg = 1;
  let dens = 0.955;
  let spread = 0;
  if (q >= R2.start && q < rv) reg = 1 + 1.3 * in2(prog(q, R2.start, rv - 1 / 30));
  else if (q >= rv && q < FREEZE) reg = 0.15 + 0.85 * io2(prog(q, RP.R4.start, FREEZE));
  else if (q >= FREEZE && q < lock) {
    const u = io2(prog(q, FREEZE + 0.5, lock - 1 / 30));
    reg = 1 + 0.4 * u;
    spread = 4.5 * u;
  }
  if (q >= lock) {
    reg = 0.12;
    dens = 0.985;
  }
  const fr = f - Math.round(rv * 30);
  const fl = f - Math.round(lock * 30);
  if (fr === 0) dens += 0.12;
  else if (fr === 1) dens += 0.05;
  if (fl === 0) dens += 0.1;
  else if (fl === 1) dens += 0.04;
  return [reg, dens, spread];
}

function cameraAt(t: number): [number, number, number] {
  const f = Math.round(t * 30);
  const fr = f - Math.round(EV.reveal.t * 30);
  const fl = f - Math.round(EV.lock.t * 30);
  const z = fr === 0 ? 1.03 : fr === 1 ? 1.012 : 1;
  const dy = fl === 0 ? 2 : fl === 1 ? 1 : 0;
  return [0, dy, z];
}

function plateOffset(ink: string, reg: number, spread: number): [number, number] {
  switch (ink) {
    case "Y":
      return [-spread, 0];
    case "R":
      return [-1.3 * reg, 0.9 * reg - spread];
    case "B":
      return [1.0 * reg, -1.2 * reg + spread];
    case "K":
      return [-0.5 * reg, -0.4 * reg];
    default:
      return [0, 0];
  }
}

function groupAngle(t: number): number {
  const P_ = io2(prog(t, GT0, GT1));
  const x = P_ * 12;
  const k = Math.min(12, Math.floor(x + 1e-9));
  const f = x - k;
  return (-90 + 7.5 * (k + io2(clamp((f - 0.35) / 0.65)))) * DEG;
}

const cascOn = (t: number) => {
  const q = snap(t);
  return q >= DROP && q < FREEZE;
};

function labelsN(t: number): number {
  const q = snap(t);
  return (cues.labels || []).filter((tt) => q >= tt - 1e-6).length;
}

// ---- Tile-safe large rect fill (avoids MyGo GPU 512px path-mask seams) ----
function fillTiledRect(ctx: any, x: number, y: number, w: number, h: number) {
  const step = 440;
  const ov = 2;
  for (let ty = y; ty < y + h; ty += step) {
    const th = Math.min(step + ov, y + h - ty);
    for (let tx = x; tx < x + w; tx += step) {
      const tw = Math.min(step + ov, x + w - tx);
      ctx.fillRect(tx, ty, tw, th);
    }
  }
}

// ---- Tracked text helper ----
function measureTracked(ctx: any, str: string, track: number): number {
  const chars = [...str];
  let w = 0;
  for (let i = 0; i < chars.length; i++) {
    w += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) w += track;
  }
  return w;
}

function fillTextTracked(ctx: any, str: string, x: number, y: number, track: number) {
  if (Math.abs(track) < 0.05) {
    ctx.fillText(str, x, y);
    return;
  }
  const chars = [...str];
  const total = measureTracked(ctx, str, track);
  const align = ctx.textAlign || "left";
  let cx = x;
  if (align === "center") cx -= total / 2;
  else if (align === "right" || align === "end") cx -= total;
  ctx.save();
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += ctx.measureText(chars[i]).width + track;
  }
  ctx.restore();
}

// ---- Primitives ----
const P = {
  circle: (cx: number, cy: number, r: number) => (c: any) => c.arc(cx, cy, r, 0, Math.PI * 2),
  ring: (cx: number, cy: number, r0: number, r1: number) => (c: any) => {
    c.arc(cx, cy, r1, 0, Math.PI * 2);
    c.moveTo(cx + r0, cy);
    c.arc(cx, cy, r0, 0, Math.PI * 2, true);
  },
  rect: (x: number, y: number, w: number, h: number) => (c: any) => c.rect(x, y, w, h),
  poly: (pts: [number, number][]) => (c: any) => {
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  },
  sector: (px: number, py: number, r: number, a0: number) => (c: any) => {
    c.moveTo(px, py);
    c.arc(px, py, r, a0, a0 + Math.PI / 2);
    c.closePath();
  },
  semi: (cx: number, cy: number, r: number, a0: number) => (c: any) => {
    c.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    c.arc(cx, cy, r, a0, a0 + Math.PI);
    c.closePath();
  },
};

function paint(
  ctx: any,
  ink: string,
  pathFn: (c: any) => void,
  reg: number,
  spread: number,
  rule: "nonzero" | "evenodd" = "nonzero"
) {
  const [ox, oy] = plateOffset(ink, reg, spread);
  ctx.save();
  if (ox !== 0 || oy !== 0) ctx.translate(ox, oy);
  ctx.fillStyle = INK_HEX[ink];
  ctx.beginPath();
  pathFn(ctx);
  ctx.fill(rule);
  ctx.restore();
}

function drawTextInk(
  ctx: any,
  ink: string,
  str: string,
  x: number,
  y: number,
  font: string,
  reg: number,
  spread: number,
  track = 0,
  align = "left",
  base = "alphabetic"
) {
  const [ox, oy] = plateOffset(ink, reg, spread);
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillStyle = INK_HEX[ink];
  fillTextTracked(ctx, str, x + ox, y + oy, track);
  ctx.restore();
}

// ---- Precomputed cascade constants (matching film.js lines 530-541) ----
const CASC_PARAMS = (() => {
  const [x0, y0, x1, y1] = TRIM;
  const r1 = RP.R1;
  const [ox, oy] = r1.origin;
  let maxD = 1;
  for (let y = y0 + 60; y < y1; y += 120) {
    for (let x = x0 + 60; x < x1; x += 120) {
      maxD = Math.max(maxD, Math.hypot(x - ox, y - oy));
    }
  }
  const r2 = RP.R2;
  const r3 = RP.R3;
  const r4 = RP.R4;
  let mxR = 0;
  let mnR = 1e9;
  for (let y = y0 + 120; y < y1; y += 240) {
    for (let x = x0 + 120; x < x1; x += 240) {
      const r = Math.hypot(x - CX, y - CY);
      mxR = Math.max(mxR, r);
      mnR = Math.min(mnR, r);
    }
  }
  return {
    r1Start: r1.start,
    r1Dur: r1.dur,
    r1SpanPerPx: r1.span / maxD,
    r1Angle: (r1.angle || 90) * DEG,
    r1Ox: ox,
    r1Oy: oy,
    r2Start: r2.start,
    r2Dur: r2.dur,
    r2SpanPerPx: r2.span / (x1 - 120 - x0 + (y1 - 120 - y0)),
    r3Start: r3.start,
    r3Dur: r3.dur,
    r3SpanPerPx: r3.span / (1680 - 240),
    r3Dy: r3.dy || 120,
    r4Start: r4.start,
    r4Dur: r4.dur,
    r4SpanPerPx: r4.span / (mxR - mnR),
    mxR,
  };
})();

// ---- Analytical Front Field (exact equivalent of buildField() at t = DROP - 0.001) ----
const sdBox = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dy = Math.max(y0 - y, 0, y - y1);
  return Math.hypot(dx, dy);
};

function sdSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax;
  const vy = by - ay;
  const h = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy));
  return Math.hypot(px - ax - vx * h, py - ay - vy * h);
}

interface FieldShapeRef {
  ink: string;
  form: "qd" | "hst" | "sq" | "semi" | "bar";
  cx: number;
  cy: number;
  w?: number;
  d: (x: number, y: number) => number;
}

const SH: FieldShapeRef[] = [
  { ink: "R", form: "qd", cx: 840, cy: 300, w: 1.6, d: (x, y) => Math.max(0, Math.hypot(x - 840, y - 300) - 240) },
  { ink: "R", form: "qd", cx: 1440, cy: 540, d: (x, y) => sdBox(x, y, 1440, 300, 1680, 540) },
  { ink: "B", form: "sq", cx: 1200, cy: 180, d: (x, y) => sdBox(x, y, 1080, 60, 1320, 300) },
  {
    ink: "B",
    form: "semi",
    cx: 1440,
    cy: 780,
    d: (x, y) => (x < 1440 ? sdBox(x, y, 1440, 540, 1440, 1020) : Math.max(0, Math.hypot(x - 1440, y - 780) - 240)),
  },
  {
    ink: "Y",
    form: "hst",
    cx: 840,
    cy: 860,
    d: (x, y) =>
      Math.min(
        sdSeg(x, y, 600, 1020, 840, 540),
        sdSeg(x, y, 1080, 1020, 840, 540),
        sdSeg(x, y, 600, 1020, 1080, 1020)
      ),
  },
  { ink: "K", form: "bar", cx: 1380, cy: 540, d: (x, y) => sdBox(x, y, 1320, 60, 1440, 1020) },
  { ink: "K", form: "qd", cx: 600, cy: 1020, d: (x, y) => sdBox(x, y, 360, 780, 600, 1020) },
];

// Point-in-poster test at t = DROP - 0.001 (5.999s, no rule, no field, groupAngle = 0)
function pointInPosterPreDrop(x: number, y: number): boolean {
  // Red circle (840, 300, r=240)
  if (Math.hypot(x - 840, y - 300) <= 240) return true;
  // Blue square (1080..1320, 60..300)
  if (x >= 1080 && x <= 1324 && y >= 60 && y <= 300) return true;
  // Yellow triangle [(600,1020), (1080,1020), (840,540)]
  if (y >= 540 && y <= 1020) {
    const halfW = ((y - 540) / 480) * 240;
    if (Math.abs(x - 840) <= halfW) return true;
  }
  // Black bar (1320..1440, 60..1020)
  if (x >= 1320 && x <= 1440 && y >= 60 && y <= 1020) return true;
  // Blue semicircle (center 1436, 780, r=244, right half x >= 1436)
  if (x >= 1436 && Math.hypot(x - 1436, y - 780) <= 244) return true;
  // Black quarter-disc (pivot 600, 1020, r=240, angle 180..270 => x <= 600, y <= 1020)
  if (x <= 600 && y <= 1020 && Math.hypot(x - 600, y - 1020) <= 240) return true;
  // Red quarter-disc (pivot 1440, 540, r=240, x >= 1436, y <= 540, top-right rounded)
  if (x >= 1436 && x <= 1680 && y >= 300 && y <= 540) {
    if (x <= 1440 || Math.hypot(x - 1440, y - 540) <= 240) return true;
  }
  // Ticker quarter-disc (pivot 480, 180, r=120, angle 180..270 => x <= 480, y <= 180)
  if (x <= 480 && y <= 180 && Math.hypot(x - 480, y - 180) <= 120) return true;
  return false;
}

interface FieldCell {
  x0: number;
  y0: number;
  kx: number;
  ky: number;
  mx: number;
  my: number;
  ink: string;
  form: "qd" | "hst" | "sq" | "semi" | "bar";
  sx: number;
  sy: number;
}

const FIELD: FieldCell[] = (() => {
  const out: FieldCell[] = [];
  const [tx0, , tx1] = TRIM;
  for (let r = 0; r < 8; r++) {
    for (let c = tx0 / M; c < tx1 / M; c++) {
      let occupied = false;
      for (let y = Y0 + r * M + 3; y < Y0 + (r + 1) * M - 2 && !occupied; y += 5) {
        for (let x = c * M + 3; x < (c + 1) * M - 2; x += 5) {
          if (pointInPosterPreDrop(x, y)) {
            occupied = true;
            break;
          }
        }
      }
      if (occupied) continue;
      const x0 = c * M;
      const y0 = Y0 + r * M;
      const mx = x0 + M / 2;
      const my = y0 + M / 2;
      let best = SH[0];
      let bd = 1e9;
      for (const s of SH) {
        const d = s.d(mx, my) / (s.w || 1);
        if (d < bd - 1e-6) {
          bd = d;
          best = s;
        }
      }
      const kx = best.cx < mx ? x0 : x0 + M;
      const ky = best.cy < my ? y0 : y0 + M;
      const form = best.ink === "K" && best.form === "qd" && (r + c) % 2 === 1 ? "bar" : best.form;
      out.push({ x0, y0, kx, ky, mx, my, ink: best.ink, form, sx: best.cx, sy: best.cy });
    }
  }
  return out;
})();

function drawFieldCell(ctx: any, f: FieldCell, reg: number, spread: number) {
  const { x0, y0, kx, ky, mx, my } = f;
  if (f.form === "qd") {
    const a0 = kx === x0 ? (ky === y0 ? 0 : 270) : ky === y0 ? 90 : 180;
    paint(ctx, f.ink, P.sector(kx, ky, M, a0 * DEG), reg, spread);
  } else if (f.form === "hst") {
    paint(ctx, f.ink, P.poly([[kx, ky], [kx === x0 ? x0 + M : x0, ky], [kx, ky === y0 ? y0 + M : y0]]), reg, spread);
  } else if (f.form === "sq") {
    paint(ctx, f.ink, P.rect(kx === x0 ? x0 : x0 + M / 2, ky === y0 ? y0 : y0 + M / 2, M / 2, M / 2), reg, spread);
  } else if (f.form === "semi") {
    const hz = Math.abs(f.sx - mx) >= Math.abs(f.sy - my);
    if (hz) paint(ctx, f.ink, P.semi(kx, my, M / 2, (kx === x0 ? -90 : 90) * DEG), reg, spread);
    else paint(ctx, f.ink, P.semi(mx, ky, M / 2, (ky === y0 ? 0 : 180) * DEG), reg, spread);
  } else if (f.form === "bar") {
    paint(ctx, f.ink, P.rect(kx === x0 ? x0 : x0 + M / 2, y0, M / 2, M), reg, spread);
  }
}

// ---- Grid lines (15 vertical + 9 horizontal, matching WebGL shader lines 464-474 & 543-551) ----
function drawGrid(ctx: any, t: number, clipRect?: [number, number, number, number]) {
  const G = cues.grid;
  const line = (d: number) => {
    const L = G.land0 + d * G.step;
    const gVal = io2(prog(t, L - G.draw, L));
    const pk = d <= 1 ? 2 : 1;
    const rl = d <= 1 ? 8 / 30 : G.relax;
    const wVal = t < L ? (gVal > 0 ? pk : 0) : pk * (1 - io2(prog(t, L, L + rl)));
    return [gVal, wVal] as [number, number];
  };

  ctx.save();
  if (clipRect) {
    ctx.beginPath();
    ctx.rect(clipRect[0], clipRect[1], clipRect[2], clipRect[3]);
    ctx.clip();
  }
  ctx.fillStyle = INK_HEX.K;
  for (let i = 0; i < 15; i++) {
    const [gV, wV] = line(Math.abs(i - 7));
    if (gV <= 0.001) continue;
    const x = (i + 1) * 120;
    const halfLen = gV * 480;
    const lw = lerp(1.1, 3.2, Math.min(wV, 1)) + 2.8 * Math.max(wV - 1, 0);
    const al = lerp(i === 7 ? 0.28 : 0.17, 0.92, Math.min(wV, 1));
    ctx.globalAlpha = al;
    ctx.fillRect(x - lw / 2, 540 - halfLen, lw, halfLen * 2);
  }
  for (let j = 0; j < 9; j++) {
    const [gH, wH] = line(Math.abs(j - 4));
    if (gH <= 0.001) continue;
    const y = 60 + j * 120;
    const halfLen = gH * 960;
    const lw = lerp(1.1, 3.2, Math.min(wH, 1)) + 2.8 * Math.max(wH - 1, 0);
    const al = lerp(j === 4 ? 0.28 : 0.17, 0.92, Math.min(wH, 1));
    ctx.globalAlpha = al;
    ctx.fillRect(960 - halfLen, y - lw / 2, halfLen * 2, lw);
  }
  ctx.restore();
}

// ---- Construction target (Passkreuz) ----
function drawTarget(ctx: any, x: number, y: number, reg: number, spread: number) {
  paint(ctx, "K", P.ring(x, y, 21, 25), reg, spread, "evenodd");
  paint(ctx, "K", P.rect(x - 44, y - 2, 32, 4), reg, spread);
  paint(ctx, "K", P.rect(x + 12, y - 2, 32, 4), reg, spread);
  paint(ctx, "K", P.rect(x - 2, y - 44, 4, 32), reg, spread);
  paint(ctx, "K", P.rect(x - 2, y + 12, 4, 32), reg, spread);
  paint(ctx, "K", P.circle(x, y, 4), reg, spread);
}

// ---- Central 8x8 group + outer poster shapes (optionally culled to a cell bbox for cascade speed) ----
function drawGroup(ctx: any, t: number, reg: number, spread: number, inCasc: boolean, bbox?: [number, number, number, number]) {
  const ang = groupAngle(t);
  const rotated = Math.abs(ang) > 1e-5;
  ctx.save();
  if (rotated) {
    ctx.translate(CX, CY);
    ctx.rotate(ang);
    ctx.translate(-CX, -CY);
  }
  const hit = (x0: number, y0: number, x1: number, y1: number) =>
    !bbox || rotated || !(x1 < bbox[0] - 8 || x0 > bbox[2] + 8 || y1 < bbox[1] - 8 || y0 > bbox[3] + 8);

  for (let i = 1; i <= 4; i++) {
    const e = EV["target" + i];
    if (snap(t) >= e.t && snap(t) < (e.until || 0)) drawTarget(ctx, e.gx!, e.gy!, reg, spread);
  }
  const e1 = EV.circle_land;
  if (t >= e1.t0!) {
    const u = in2(prog(t, e1.t0!, e1.t));
    const dx = (1 - u) * 6 * M;
    const sl = io2(prog(t, EV.circle_slide.t0!, EV.circle_slide.t));
    const cx = 840 + dx;
    const cy = 300 - M * (1 - sl);
    if (hit(cx - 240, cy - 240, cx + 240, cy + 240)) paint(ctx, "R", P.circle(cx, cy, 240), reg, spread);
  }
  const e4 = EV.sq_scale;
  if (t >= e4.t0!) {
    const s = io2(prog(t, e4.t0!, e4.t));
    if (s > 0.001 && hit(1080, 300 - 240 * s, 1080 + 244 * s, 300)) {
      paint(ctx, "B", P.rect(1080, 300 - 240 * s, 240 * s + 4 * s, 240 * s), reg, spread);
    }
  }
  const e3 = EV.tri_in;
  const e3f = EV.tri_flip;
  if (t >= e3.t0!) {
    const sy = t < e3.t ? -io2(prog(t, e3.t0!, e3.t)) : lerp(-1, 1, io2(prog(t, e3f.t0!, e3f.t)));
    const apexY = 1020 - 480 * sy;
    if (Math.abs(sy) > 0.002 && hit(600, Math.min(1020, apexY), 1080, Math.max(1020, apexY))) {
      paint(ctx, "Y", P.poly([[600, 1020], [1080, 1020], [840, apexY]]), reg, spread);
    }
  }
  const e2 = EV.bar_land;
  if (t >= e2.t0!) {
    const u = in2(prog(t, e2.t0!, e2.t));
    if (hit(1320, 60, 1440, 60 + 960 * u)) {
      const barH = 960 * u;
      if (barH > 460) {
        const [ox, oy] = plateOffset("K", reg, spread);
        ctx.save();
        ctx.fillStyle = INK_HEX.K;
        fillTiledRect(ctx, 1320 + ox, 60 + oy, 120, barH);
        ctx.restore();
      } else {
        paint(ctx, "K", P.rect(1320, 60, 120, barH), reg, spread);
      }
    }
  }
  if (snap(t) >= EV.pivot.t && !inCasc) {
    if (hit(CX - 65, CY - 65, CX + 65, CY + 65)) {
      paint(ctx, "K", P.circle(CX, CY, 20), reg, spread);
      const rr = io2(prog(t, EV.pivot.t, GT0));
      if (t < GT1 + 0.25 && rr > 0.001) {
        paint(
          ctx,
          "K",
          (c) => {
            const a0 = -Math.PI / 2;
            const a1 = a0 + Math.PI * 2 * rr;
            c.arc(CX, CY, 60, a0, a1);
            c.arc(CX, CY, 56, a1, a0, true);
            c.closePath();
          },
          reg,
          spread
        );
      }
    }
  }
  ctx.restore();
}

function drawOuter(ctx: any, t: number, reg: number, spread: number, inCasc: boolean, bbox?: [number, number, number, number]) {
  const hit = (x0: number, y0: number, x1: number, y1: number) =>
    !bbox || !(x1 < bbox[0] - 8 || x0 > bbox[2] + 8 || y1 < bbox[1] - 8 || y0 > bbox[3] + 8);

  const e5 = EV.semi_slide;
  if (t >= e5.t0! && hit(1436, 536, 1684, 1024)) {
    const u = io2(prog(t, e5.t0!, e5.t));
    ctx.save();
    ctx.beginPath();
    ctx.rect(1436, 0, W - 1436, H);
    ctx.clip();
    paint(ctx, "B", P.semi(1436 - 240 * (1 - u), 780, 244, -90 * DEG), reg, spread);
    ctx.restore();
  }
  const e6 = EV.qd_sweep;
  if (t >= e6.t0! && hit(360, 780, 600, 1020)) {
    const u = io2(prog(t, e6.t0!, e6.t));
    ctx.save();
    ctx.beginPath();
    ctx.rect(120, 60, 1680, 960);
    ctx.clip();
    paint(ctx, "K", P.sector(600, 1020, 240, (90 + 90 * u) * DEG), reg, spread);
    ctx.restore();
  }
  const er = EV.rule;
  if (t >= er.t0! && !inCasc && hit(360, 534, 1800, 546)) {
    const u = io2(prog(t, er.t0!, er.t));
    const rw = (1800 - 360) * u;
    const [ox, oy] = plateOffset("K", reg, spread);
    ctx.save();
    ctx.fillStyle = INK_HEX.K;
    fillTiledRect(ctx, 360 + ox, 537 + oy, rw, 6);
    ctx.restore();
  }
  const e7 = EV.red_in;
  const e7s = EV.red_split;
  if (snap(t) >= e7.t && hit(1436, 300, 1680, 540)) {
    const r = 240 * io2(prog(t, e7s.t0!, e7s.t));
    paint(
      ctx,
      "R",
      (c) => {
        c.moveTo(1436, 540);
        c.lineTo(1436, 300);
        if (r < 0.5) {
          c.lineTo(1680, 300);
        } else {
          c.lineTo(1680 - r, 300);
          c.arc(1680 - r, 300 + r, r, -Math.PI / 2, 0, false);
        }
        c.lineTo(1680, 540);
        c.closePath();
      },
      reg,
      spread
    );
  }
  if (t >= GT1 && hit(1320, 60, 1440, 1020)) {
    const [ox, oy] = plateOffset("K", reg, spread);
    ctx.save();
    ctx.fillStyle = INK_HEX.K;
    fillTiledRect(ctx, 1320 + ox, 60 + oy, 120, 960);
    ctx.restore();
  }
  if (snap(t) >= EV.ticker_in.t && hit(360, 60, 600, 300)) {
    let q = 0;
    const allTicks = [...cues.ticker, ...(cues.tickerVisualOnly || [])];
    for (const tt of allTicks) q += io2(prog(t, tt - 0.25, tt));
    paint(ctx, "K", P.sector(480, 180, 120, (180 + 90 * q) * DEG), reg, spread);
  }
}

function drawFrontFieldInBox(ctx: any, reg: number, spread: number, bbox: [number, number, number, number]) {
  for (const f of FIELD) {
    if (f.x0 + M < bbox[0] - 8 || f.x0 > bbox[2] + 8 || f.y0 + M < bbox[1] - 8 || f.y0 > bbox[3] + 8) continue;
    drawFieldCell(ctx, f, reg, spread);
  }
}

// ---- Back sheet: Giant Kandinsky ▲■● triad on black ground + knocked-out GELB 黄 / ROT 红 / BLAU 蓝 ----
function drawBackSheet(
  ctx: any,
  nLab: number,
  reg: number,
  spread: number,
  bbox?: [number, number, number, number],
  drawLabels = true
) {
  const [x0, y0, x1, y1] = TRIM;
  ctx.fillStyle = INK_HEX.K;
  if (bbox) {
    ctx.fillRect(bbox[0] - 4, bbox[1] - 4, bbox[2] - bbox[0] + 8, bbox[3] - bbox[1] + 8);
  } else {
    fillTiledRect(ctx, x0, y0, x1 - x0, y1 - y0);
  }
  const hit = (ax: number, ay: number, bx: number, by: number) =>
    !bbox || !(bx < bbox[0] - 8 || ax > bbox[2] + 8 || by < bbox[1] - 8 || ay > bbox[3] + 8);

  if (hit(120, 300, 600, 780)) {
    paint(ctx, "Y", P.poly([[120, 780], [600, 780], [360, 300]]), reg, spread);
  }
  if (hit(720, 300, 1200, 780)) {
    const [ox, oy] = plateOffset("R", reg, spread);
    ctx.save();
    ctx.fillStyle = INK_HEX.R;
    fillTiledRect(ctx, 720 + ox, 300 + oy, 480, 480);
    ctx.restore();
  }
  if (hit(1320, 300, 1800, 780)) {
    paint(ctx, "B", P.circle(1560, 540, 240), reg, spread);
  }

  if (drawLabels && nLab > 0 && hit(120, 840, 1800, 960)) {
    const lab: [string, string, number][] = [
      ["GELB", "黄", 360],
      ["ROT", "红", 960],
      ["BLAU", "蓝", 1560],
    ];
    for (const [de, zh, x] of lab.slice(0, nLab)) {
      drawTextInk(ctx, "P", de, x - 8, 900, '600 24px "Segoe UI"', 0, 0, 7.2, "right", "alphabetic");
      drawTextInk(ctx, "P", zh, x + 16, 901, '700 26px "Microsoft YaHei"', 0, 0, 0, "left", "alphabetic");
    }
  }
}

// ---- Front sheet content inside a clipped tile/card ----
function drawFrontCardContent(
  ctx: any,
  t: number,
  reg: number,
  spread: number,
  bbox: [number, number, number, number],
  withField: boolean
) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(bbox[0] - 2, bbox[1] - 2, bbox[2] - bbox[0] + 4, bbox[3] - bbox[1] + 4);
  drawGrid(ctx, t, [bbox[0] - 2, bbox[1] - 2, bbox[2] - bbox[0] + 4, bbox[3] - bbox[1] + 4]);
  drawGroup(ctx, t, reg, spread, true, bbox);
  drawOuter(ctx, t, reg, spread, true, bbox);
  if (withField) drawFrontFieldInBox(ctx, reg, spread, bbox);
}

// ---- R1 sub-tiles inside a 240x240 card (when t < frontReset) ----
function drawFrontCardWithR1(
  ctx: any,
  t: number,
  reg: number,
  spread: number,
  cardX0: number,
  cardY0: number
) {
  if (t >= cues.frontReset) {
    // Clean reset front poster (no R1 rotation, no field — R4 flips back to clean poster!)
    drawFrontCardContent(ctx, t, reg, spread, [cardX0, cardY0, cardX0 + 240, cardY0 + 240], false);
    return;
  }
  // 4 sub-tiles of 120x120 inside this 240x240 card
  for (let sr = 0; sr < 2; sr++) {
    for (let sc = 0; sc < 2; sc++) {
      const tx0 = cardX0 + sc * 120;
      const ty0 = cardY0 + sr * 120;
      const tcx = tx0 + 60;
      const tcy = ty0 + 60;
      const u1 = clamp((t - CASC_PARAMS.r1Start - Math.hypot(tcx - CASC_PARAMS.r1Ox, tcy - CASC_PARAMS.r1Oy) * CASC_PARAMS.r1SpanPerPx) / CASC_PARAMS.r1Dur);
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx0, ty0, 120, 120);
      ctx.clip();
      if (u1 <= 0.0005) {
        drawFrontCardContent(ctx, t, reg, spread, [tx0, ty0, tx0 + 120, ty0 + 120], true);
      } else {
        const th = CASC_PARAMS.r1Angle * io2(u1);
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        const s = 1 / (Math.abs(cs) + Math.abs(sn));
        // Fill cell background with paper so rotated inscribed square corners sit cleanly on paper
        ctx.fillStyle = PAPER;
        ctx.fillRect(tx0, ty0, 120, 120);
        ctx.translate(tcx, tcy);
        ctx.rotate(th);
        ctx.scale(s, s);
        ctx.translate(-tcx, -tcy);
        ctx.beginPath();
        ctx.rect(tx0, ty0, 120, 120);
        ctx.clip();
        drawFrontCardContent(ctx, t, reg, spread, [tx0, ty0, tx0 + 120, ty0 + 120], true);
      }
      ctx.restore();
    }
  }
}

// ---- Back card content with R3 column-pair slide (static label strip y 840..960) ----
function drawBackCardWithR3(
  ctx: any,
  t: number,
  nLab: number,
  reg: number,
  spread: number,
  colIdx: number,
  cardX0: number,
  cardY0: number
) {
  const cx = 240 + colIdx * 240;
  const u3 =
    t < CASC_PARAMS.r3Start
      ? 0
      : clamp((t - CASC_PARAMS.r3Start - (1680 - cx) * CASC_PARAMS.r3SpanPerPx) / CASC_PARAMS.r3Dur);
  const dir = colIdx % 2 === 0 ? -1 : 1;
  const shiftY = u3 > 0 ? dir * CASC_PARAMS.r3Dy * io2(u3) : 0;

  if (Math.abs(shiftY) < 0.05) {
    drawBackSheet(ctx, nLab, reg, spread, [cardX0, cardY0, cardX0 + 240, cardY0 + 240], true);
    return;
  }

  // Regions outside the static label strip [840..960] slide by +shiftY
  const cardY1 = cardY0 + 240;
  ctx.fillStyle = INK_HEX.K;
  ctx.fillRect(cardX0, cardY0, 240, 240);

  // Upper moving portion (< 840)
  if (cardY0 < 840) {
    const uy1 = Math.min(cardY1, 840);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cardX0, cardY0, 240, uy1 - cardY0);
    ctx.clip();
    ctx.translate(0, shiftY);
    drawBackSheet(ctx, nLab, reg, spread, [cardX0, cardY0 - shiftY, cardX0 + 240, uy1 - shiftY], false);
    ctx.restore();
  }
  // Static label strip [840..960] never tears
  if (cardY1 > 840 && cardY0 < 960) {
    const sy0 = Math.max(cardY0, 840);
    const sy1 = Math.min(cardY1, 960);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cardX0, sy0, 240, sy1 - sy0);
    ctx.clip();
    drawBackSheet(ctx, nLab, reg, spread, [cardX0, sy0, cardX0 + 240, sy1], true);
    ctx.restore();
  }
  // Lower moving portion (>= 960)
  if (cardY1 > 960) {
    const ly0 = Math.max(cardY0, 960);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cardX0, ly0, 240, cardY1 - ly0);
    ctx.clip();
    ctx.translate(0, shiftY);
    drawBackSheet(ctx, nLab, reg, spread, [cardX0, ly0 - shiftY, cardX0 + 240, cardY1 - shiftY], false);
    ctx.restore();
  }
}

// ---- 6-8s Cascade Renderer (28 two-sided 240x240 cards inside trim) ----
function drawCascade(ctx: any, t: number, reg: number, spread: number) {
  const nLab = labelsN(t);
  const [tx0, ty0] = TRIM;

  // Fast-path when all cards are completely flat on the back sheet (e.g. 7.0..7.2 reveal hold)
  const allFlatBack = t >= RP.R2.start + RP.R2.span + RP.R2.dur + 0.001 && t < RP.R3.start;
  if (allFlatBack) {
    drawBackSheet(ctx, nLab, reg, spread, undefined, true);
    return;
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 7; col++) {
      const cardX0 = tx0 + col * 240;
      const cardY0 = ty0 + row * 240;
      const cx = cardX0 + 120;
      const cy = cardY0 + 120;

      let sc: number;
      let ax: boolean;
      if (t < CASC_PARAMS.r4Start) {
        const u2 = clamp((t - CASC_PARAMS.r2Start - (cx - 120 + (cy - 60)) * CASC_PARAMS.r2SpanPerPx) / CASC_PARAMS.r2Dur);
        sc = Math.cos(Math.PI * io2(u2));
        ax = false;
      } else {
        const u4 = clamp(
          (t - CASC_PARAMS.r4Start - (CASC_PARAMS.mxR - Math.hypot(cx - CX, cy - CY)) * CASC_PARAMS.r4SpanPerPx) /
            CASC_PARAMS.r4Dur
        );
        sc = -Math.cos(Math.PI * io2(u4));
        ax = true;
      }

      const aa = Math.abs(sc);
      const sn = Math.sqrt(Math.max(0, 1 - sc * sc));
      const isBack = sc < 0;

      ctx.save();
      ctx.beginPath();
      ctx.rect(cardX0, cardY0, 240, 240);
      ctx.clip();

      if (aa > 0.999) {
        if (isBack) {
          drawBackCardWithR3(ctx, t, nLab, reg, spread, col, cardX0, cardY0);
        } else {
          drawFrontCardWithR1(ctx, t, reg, spread, cardX0, cardY0);
        }
      } else {
        // Black press bed behind turning card (no paper slivers mid-turn!)
        ctx.fillStyle = INK_HEX.K;
        ctx.fillRect(cardX0, cardY0, 240, 240);

        if (aa >= 0.01) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(ax ? aa : 1, ax ? 1 : aa);
          ctx.translate(-cx, -cy);
          ctx.beginPath();
          ctx.rect(cardX0, cardY0, 240, 240);
          ctx.clip();
          if (isBack) {
            drawBackCardWithR3(ctx, t, nLab, reg, spread, col, cardX0, cardY0);
          } else {
            drawFrontCardWithR1(ctx, t, reg, spread, cardX0, cardY0);
          }
          // Turning card face shading: 1 - 0.2 * |sin|
          if (sn > 0.01) {
            ctx.fillStyle = `rgba(0,0,0,${(0.2 * sn).toFixed(3)})`;
            ctx.fillRect(cardX0, cardY0, 240, 240);
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }
}

// ---- Typography (BAUHAUS vertical headline, German+Chinese caption, Kandinsky key) ----
interface TypeMetrics {
  size: number;
  word: string[];
  xs: number[];
  mids: number[];
  dw: number;
  lw: number;
}

function computeTypeMetrics(ctx: any): TypeMetrics {
  // Calibrate cap height = 1 module (120px) inside column 1 [120..240] and span exactly 8 modules [60..1020]
  const size = M / 0.78;
  ctx.font = `900 ${size}px "Arial Black"`;
  const word = "BAUHAUS".split("");
  const adv = word.map((ch) => ctx.measureText(ch).width);
  const sumAdv = adv.reduce((a, b) => a + b, 0);
  const len = 8 * M - 14; // keep first/last letter ink strictly inside [60..1020] trim
  const track = (len - sumAdv) / (word.length - 1);
  const xs: number[] = [];
  let x = 6;
  for (let i = 0; i < word.length; i++) {
    xs.push(x);
    x += adv[i] + track;
  }

  ctx.font = '600 24px "Segoe UI"';
  const cap = ["FORM", " · ", "FARBE", " · ", "FUNKTION"];
  let o = 0;
  const mids: number[] = [];
  for (const w of cap) {
    const wd = measureTracked(ctx, w, 7.2) + 7.2;
    if (w.trim().length > 1) mids.push(o + (wd - 7.2) / 2);
    o += wd;
  }

  ctx.font = '600 13px "Segoe UI"';
  const dw = ctx.measureText("0").width + 2.6;
  const lw = measureTracked(ctx, "SCHLAG ", 2.6) + 2.6;
  return { size, word, xs, mids, dw, lw };
}

function drawType(ctx: any, t: number, reg: number, spread: number, TYPE: TypeMetrics) {
  const L = cues.letters;
  const tg = snap(t);
  const n = Math.min(L.n, Math.floor((tg - L.t0) / L.step + 1e-6) + 1);
  const [ox, oy] = plateOffset("K", reg, spread);
  if (tg >= L.t0 && n > 0) {
    ctx.save();
    // Align cap-top to x=120 and baseline to x=240 (compensating for canvas2d's -0.88*size baseline offset)
    ctx.translate(226 + ox, 1020 + oy);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `900 ${TYPE.size}px "Arial Black"`;
    ctx.fillStyle = INK_HEX.K;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    for (let i = 0; i < n; i++) ctx.fillText(TYPE.word[i], TYPE.xs[i], 0);
    ctx.restore();
  }
  if (tg >= EV.type_small.t) {
    ctx.save();
    ctx.fillStyle = INK_HEX.K;
    ctx.translate(ox, 1020 + oy);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '600 24px "Segoe UI"';
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    fillTextTracked(ctx, "FORM · FARBE · FUNKTION", 0, 291, 7.2);
    ctx.restore();

    const zh: [string, string][] = [
      ["形", "式"],
      ["色", "彩"],
      ["功", "能"],
    ];
    zh.forEach((pr, i) => {
      const yc = 1020 - TYPE.mids[i];
      drawTextInk(ctx, "K", pr[0], 324, yc - 3, '700 26px "Microsoft YaHei"', reg, spread, 0, "center", "alphabetic");
      drawTextInk(ctx, "K", pr[1], 324, yc + 27, '700 26px "Microsoft YaHei"', reg, spread, 0, "center", "alphabetic");
    });

    // Kandinsky key ▲ ■ ● (1923)
    paint(ctx, "Y", P.poly([[264, 84 + 24], [288, 84 + 24], [276, 84]]), reg, spread);
    paint(ctx, "R", P.rect(264, 120, 24, 24), reg, spread);
    paint(ctx, "B", P.circle(276, 168, 12), reg, spread);
  }
}

// ---- Press registration marks, crop marks, ink swatches, colophon, beat counter ----
function drawMarks(ctx: any, t: number, reg: number, spread: number, TYPE: TypeMetrics) {
  for (const y of [30, 1050]) {
    paint(ctx, "K", P.ring(CX, y, 10, 11.5), reg, spread, "evenodd");
    paint(ctx, "K", P.rect(CX - 18, y - 0.75, 36, 1.5), reg, spread);
    paint(ctx, "K", P.rect(CX - 0.75, y - 18, 1.5, 36), reg, spread);
  }
  if (snap(t) >= EV.marks.t) {
    for (const [x, y, sx] of [
      [120, 60, -1],
      [1800, 60, 1],
      [120, 1020, -1],
      [1800, 1020, 1],
    ] as [number, number, number][]) {
      const sy = y < 540 ? -1 : 1;
      paint(ctx, "K", P.rect(sx < 0 ? x - 40 : x + 12, y - 0.75, 28, 1.5), reg, spread);
      paint(ctx, "K", P.rect(x - 0.75, sy < 0 ? y - 40 : y + 12, 1.5, 28), reg, spread);
    }
  }
  const firsts: [string, number][] = [
    ["Y", EV.tri_in.t],
    ["R", EV.circle_land.t0! + 0.05],
    ["B", EV.sq_scale.t0! + 0.05],
    ["K", EV.bar_land.t0! + 0.05],
  ];
  firsts.forEach(([ink, tt], i) => {
    if (snap(t) >= tt) paint(ctx, ink, P.rect(1500 + i * 30, 1043, 24, 14), reg, spread);
  });

  const F = '600 13px "Segoe UI"';
  drawTextInk(ctx, "K", "BOGEN 09 — KONSTRUKTION IN 20 SCHLÄGEN · 120 BPM · M = 120 PX", 152, 1050, F, reg, spread, 2.6, "left", "middle");
  drawTextInk(ctx, "K", "KINETISCHES PLAKAT · Nº 09 · WEIMAR 1919", 1768, 30, F, reg, spread, 2.6, "right", "middle");

  const n = clamp(Math.floor(snap(t) / cues.beat + 1e-6) + 1, 1, 20);
  const s = String(n).padStart(2, "0");
  drawTextInk(ctx, "K", "SCHLAG", 152, 30, F, reg, spread, 2.6, "left", "middle");
  for (let i = 0; i < 2; i++) {
    drawTextInk(ctx, "K", s[i], 152 + TYPE.lw + i * TYPE.dw, 30, F, reg, spread, 2.6, "left", "middle");
  }
  drawTextInk(ctx, "K", "/ 20", 152 + TYPE.lw + 2 * TYPE.dw + 6, 30, F, reg, spread, 2.6, "left", "middle");
}

// ---- Top-level frame renderer ----
export function renderBauhausFrame(ctx: any, tRaw: number) {
  const tc = snap(tRaw);
  const k = shutK(tRaw);
  const t = clamp(tc + (tRaw - tc) * k, 0, 9.999);

  const [reg, , spread] = registration(t);
  const [camX, camY, camZ] = cameraAt(t);
  const TYPE = computeTypeMetrics(ctx);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  // Base warm Bauhaus paper
  ctx.fillStyle = PAPER;
  fillTiledRect(ctx, 0, 0, W, H);

  // Press camera transform (7.0 x1.03 punch, 9.5 2px jolt)
  ctx.save();
  if (camZ !== 1 || camX !== 0 || camY !== 0) {
    ctx.translate(CX, CY);
    ctx.scale(camZ, camZ);
    ctx.translate(-CX - camX, -CY - camY);
  }

  // Grid across full poster (lines extend to trim edges)
  drawGrid(ctx, t);

  if (cascOn(t)) {
    drawCascade(ctx, t, reg, spread);
  } else {
    drawGroup(ctx, t, reg, spread, false);
    drawOuter(ctx, t, reg, spread, false);
    drawType(ctx, t, reg, spread, TYPE);
  }

  // Margins: registration marks, crop marks, ink swatches, colophon, beat counter
  drawMarks(ctx, t, reg, spread, TYPE);
  ctx.restore();
}
