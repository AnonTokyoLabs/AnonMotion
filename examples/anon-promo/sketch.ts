// Tegaki (手书) drawing kit: every primitive is a pure function of its inputs + a seed.
// "Boil" = re-rolling the seed 12 times a second so ink lines shimmer like hand-traced cels.
import { noise2D } from "@anonmotion/noise";
import {
  clamp,
  lerp,
  inv,
  hs,
  hr,
  easeInQuad,
  easeOutQuad,
  easeOutCubic,
  easeOutQuart,
  easeInOutCubic,
  easeOutBack,
  easeOutElastic,
} from "../shared/math";

export { clamp, lerp, inv, hs, hr };

// Palette sampled from the「影色舞 / Silhouette Dance」MV: night indigo, violet bokeh, white rim light.
export const INK = "#F1EEFF"; // rim-light white (default line colour on dark frames)
export const INK2 = "#B9B2F0"; // lavender pencil
export const NIGHT = "#0B0A26";
export const INDIGO = "#1C1A63";
export const PINK = "#FF7EB3";
export const PINK2 = "#FFC2DB";
export const MINT = "#7FF0D8";
export const MINT2 = "#BDF7EA";
export const YEL = "#FFD27A";
export const RED = "#FF4F6D";
export const BLUE = "#5A63FF";
export const GREY = "#A9A8C2";

export type P2 = [number, number];
export type Ctx = any;

export const E = {
  out2: easeOutQuad,
  out3: easeOutCubic,
  out4: easeOutQuart,
  io3: easeInOutCubic,
  in2: easeInQuad,
  outBack: (t: number, s = 1.9) => easeOutBack(t, s),
  outElastic: easeOutElastic,
};

/** Animate "on threes": snap time to 10 drawings per second (tegaki timing). */
export const ones = (t: number) => t;
export const twos = (t: number) => Math.floor(t * 15) / 15;
export const threes = (t: number) => Math.floor(t * 10) / 10;
/** Boil index (12 drawings / second). */
export const boil = (t: number) => Math.floor(t * 12);

// ------------------------------------------------------------------ strokes
export interface StrokeOpts {
  color?: string; width?: number; seed?: number; amp?: number; passes?: number;
  progress?: number; closed?: boolean; alpha?: number; step?: number; b?: number;
}

const wobbleLineCache = new Map<string, P2[]>();

/** Displace a polyline perpendicular to itself with smooth seeded noise. */
export function wobble(pts: P2[], seed: number, amp: number, step = 16, closed = false): P2[] {
  const lenPts = pts.length;
  if (lenPts === 2 && !closed) {
    const a = pts[0], b = pts[1];
    const ax = a[0], ay = a[1], bx = b[0], by = b[1];
    const key = ax + "|" + ay + "|" + bx + "|" + by + "|" + seed + "|" + amp + "|" + step;
    const cached = wobbleLineCache.get(key);
    if (cached !== undefined) return cached;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const n = Math.max(1, Math.ceil(len / step));
    const seedX = seed * 3.17, seedY = seed * 1.31;
    const out: P2[] = new Array(n + 1);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const o = noise2D(7, len * t * 0.012 + seedX, seedY) * amp;
      out[k] = [ax + dx * t + nx * o, ay + dy * t + ny * o];
    }
    const oLast = noise2D(7, len * 0.012 + seedX, seedY) * amp;
    out[n] = [bx, by + oLast * 0.3];
    if (wobbleLineCache.size > 512) wobbleLineCache.clear();
    wobbleLineCache.set(key, out);
    return out;
  }
  const segCount = closed ? lenPts : lenPts - 1;
  const out: P2[] = [];
  const seedX = seed * 3.17, seedY = seed * 1.31;
  let s = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[i + 1 < lenPts ? i + 1 : 0];
    const ax = a[0], ay = a[1], bx = b[0], by = b[1];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const ss = s + len * t;
      const o = noise2D(7, ss * 0.012 + seedX, seedY) * amp;
      out.push([ax + dx * t + nx * o, ay + dy * t + ny * o]);
    }
    s += len;
  }
  const last = closed ? pts[0] : pts[lenPts - 1];
  const o = noise2D(7, s * 0.012 + seedX, seedY) * amp;
  out.push([last[0], last[1] + o * 0.3]);
  return out;
}

export function prefix(pts: P2[], frac: number): P2[] {
  if (frac >= 1) return pts;
  if (frac <= 0 || pts.length < 2) return [];
  let tot = 0;
  for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const target = tot * frac;
  const out: P2[] = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + l >= target) {
      const u = (target - acc) / (l || 1);
      out.push([lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)]);
      break;
    }
    out.push(pts[i]);
    acc += l;
  }
  return out;
}

function polyPath(ctx: Ctx, pts: P2[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

/** A hand-inked stroke: main pass + lighter "sketch" pass, boiling with o.b. */
export function stroke(ctx: Ctx, pts: P2[], o: StrokeOpts = {}) {
  const color = o.color ?? INK, width = o.width ?? 4, seed = (o.seed ?? 1) + (o.b ?? 0) * 17.3;
  const amp = o.amp ?? 2.2, passes = o.passes ?? 2, prog = o.progress ?? 1;
  if (prog <= 0 || pts.length < 2) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  for (let p = 0; p < passes; p++) {
    let w = wobble(pts, seed + p * 11.7, amp * (p ? 1.6 : 1), o.step ?? 16, o.closed);
    w = prefix(w, prog);
    if (w.length < 2) continue;
    ctx.globalAlpha = (o.alpha ?? 1) * (p ? 0.45 : 1);
    ctx.lineWidth = p ? width * 0.45 : width;
    polyPath(ctx, w);
    ctx.stroke();
  }
  ctx.restore();
}

export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, o: StrokeOpts = {}) {
  stroke(ctx, [[x0, y0], [x1, y1]], o);
}

/** Rectangle drawn as 4 strokes with overshooting corners (like a quick marker box). */
export function box(ctx: Ctx, x: number, y: number, w: number, h: number, o: StrokeOpts & { fill?: string; fillAlpha?: number } = {}) {
  const s = o.seed ?? 3, b = o.b ?? 0, ov = 7;
  const prog = o.progress ?? 1;
  if (o.fill && prog > 0) {
    ctx.save();
    ctx.globalAlpha = (o.fillAlpha ?? 1) * clamp(prog * 2);
    ctx.fillStyle = o.fill;
    const j = (k: number) => hr(-3, 3, s, b, k);
    ctx.beginPath();
    ctx.moveTo(x + j(1), y + j(2));
    ctx.lineTo(x + w + j(3), y + j(4));
    ctx.lineTo(x + w + j(5), y + h + j(6));
    ctx.lineTo(x + j(7), y + h + j(8));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const sides: [P2, P2][] = [
    [[x - ov, y], [x + w + ov * 0.6, y]],
    [[x + w, y - ov * 0.5], [x + w, y + h + ov]],
    [[x + w + ov * 0.4, y + h], [x - ov, y + h]],
    [[x, y + h + ov * 0.5], [x, y - ov]],
  ];
  sides.forEach((sd, i) => {
    const p = clamp(prog * 4 - i);
    if (p <= 0) return;
    const jy = hr(-2.5, 2.5, s, i, b), jx = hr(-2.5, 2.5, s, i + 9, b);
    stroke(ctx, [[sd[0][0] + jx, sd[0][1] + jy], [sd[1][0] - jx, sd[1][1] - jy]], { ...o, seed: s + i * 5, progress: p });
  });
}

/** Hand-drawn ellipse that overshoots its start a bit. */
export function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, o: StrokeOpts & { turns?: number; start?: number; fill?: string; fillAlpha?: number } = {}) {
  const turns = o.turns ?? 1.08, start = o.start ?? -1.9, n = Math.max(24, Math.round((rx + ry) / 6));
  const pts: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = start + (i / n) * Math.PI * 2 * turns;
    const k = 1 + (i / n) * 0.05;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  if (o.fill) {
    ctx.save();
    ctx.globalAlpha = o.fillAlpha ?? 1;
    ctx.fillStyle = o.fill;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  stroke(ctx, pts, { step: 20, ...o });
}

/** Curved arrow with a two-stroke head. */
export function arrow(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, o: StrokeOpts & { bend?: number; head?: number } = {}) {
  const bend = o.bend ?? 0.18, head = o.head ?? 22, prog = o.progress ?? 1;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0;
  const cx = mx - dy * bend, cy = my + dx * bend;
  const pts: P2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    pts.push([(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1]);
  }
  stroke(ctx, pts, { ...o, progress: clamp(prog * 1.25) });
  const hp = clamp(prog * 5 - 4);
  if (hp > 0) {
    const ang = Math.atan2(y1 - cy, x1 - cx);
    for (const s of [-1, 1]) {
      const a = ang + Math.PI + s * 0.5;
      line(ctx, x1, y1, x1 + Math.cos(a) * head, y1 + Math.sin(a) * head, { ...o, seed: (o.seed ?? 1) + s * 3, progress: hp });
    }
  }
}

/** Highlighter marker swipe behind text. */
export function marker(ctx: Ctx, x: number, y: number, w: number, h: number, color = YEL, progress = 1, seed = 1, alpha = 0.6) {
  if (progress <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  const ww = w * clamp(progress);
  const j = (k: number) => hr(-h * 0.12, h * 0.12, seed, k);
  ctx.beginPath();
  ctx.moveTo(x + j(1), y + j(2));
  ctx.lineTo(x + ww + j(3), y + h * 0.08 + j(4));
  ctx.lineTo(x + ww + j(5) - h * 0.1, y + h + j(6));
  ctx.lineTo(x + j(7) + h * 0.15, y + h * 0.94 + j(8));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Diagonal pencil hatching inside a rect. */
export function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, o: { color?: string; gap?: number; width?: number; seed?: number; b?: number; alpha?: number } = {}) {
  const gap = o.gap ?? 14;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  let i = 0;
  for (let k = -h; k < w; k += gap, i++) {
    line(ctx, x + k, y + h + 4, x + k + h, y - 4, { color: o.color ?? INK, width: o.width ?? 1.6, seed: (o.seed ?? 5) + i, b: o.b, amp: 1.2, passes: 1, alpha: o.alpha ?? 0.5 });
  }
  ctx.restore();
}

/** Radial manga burst lines (tapered triangles). */
export function burst(ctx: Ctx, cx: number, cy: number, r0: number, r1: number, n: number, color: string, seed: number, b = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hr(-0.08, 0.08, seed, i, b);
    const ri = r0 * hr(0.8, 1.25, seed, i, b + 1);
    const ro = r1 * hr(0.75, 1.1, seed, i + 50, b);
    const wdt = hr(0.006, 0.02, seed, i + 99);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * ro, cy + Math.sin(a) * ro);
    ctx.lineTo(cx + Math.cos(a - wdt) * ri, cy + Math.sin(a - wdt) * ri);
    ctx.lineTo(cx + Math.cos(a + wdt) * ri, cy + Math.sin(a + wdt) * ri);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Horizontal speed lines. */
export function speedLines(ctx: Ctx, x: number, y: number, w: number, h: number, n: number, color: string, seed: number, b = 0, alpha = 0.7) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const yy = y + hs(seed, i, b) * h;
    const len = hr(0.2, 0.6, seed, i + 7, b) * w;
    const xx = x + hs(seed, i + 13, b) * (w - len);
    const th = hr(1.5, 5, seed, i + 21);
    ctx.beginPath();
    ctx.moveTo(xx, yy);
    ctx.lineTo(xx + len, yy - th / 2);
    ctx.lineTo(xx + len, yy + th / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function star(ctx: Ctx, cx: number, cy: number, r: number, o: StrokeOpts & { fill?: string; rot?: number } = {}) {
  const pts: P2[] = [];
  const rot = o.rot ?? -Math.PI / 2;
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * Math.PI * 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  if (o.fill) {
    ctx.save();
    ctx.fillStyle = o.fill;
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  stroke(ctx, pts, { closed: true, step: 12, amp: 1.4, ...o });
}

export function sparkle(ctx: Ctx, cx: number, cy: number, r: number, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.fill();
  ctx.restore();
}

export function check(ctx: Ctx, x: number, y: number, s: number, o: StrokeOpts = {}) {
  stroke(ctx, [[x, y + s * 0.5], [x + s * 0.38, y + s * 0.9], [x + s, y]], { width: 6, color: MINT, step: 10, ...o });
}

export function cross(ctx: Ctx, x: number, y: number, w: number, h: number, o: StrokeOpts = {}) {
  const p = o.progress ?? 1;
  line(ctx, x, y, x + w, y + h, { color: RED, width: 7, ...o, progress: clamp(p * 2) });
  line(ctx, x + w, y, x, y + h, { color: RED, width: 7, ...o, seed: (o.seed ?? 1) + 4, progress: clamp(p * 2 - 1) });
}

/** Scribbled loop under/around a word. */
export function scribbleUnder(ctx: Ctx, x: number, y: number, w: number, o: StrokeOpts = {}) {
  const pts: P2[] = [];
  const n = 5;
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2);
    pts.push([x + w * t, y + (i % 2 ? 9 : -3) + hr(-3, 3, o.seed ?? 1, i)]);
  }
  stroke(ctx, pts, { width: 4, color: PINK, step: 12, ...o });
}

// ------------------------------------------------------------------ text
export interface TextOpts {
  font: string; size: number; color?: string; align?: "left" | "center" | "right";
  progress?: number; seed?: number; jitter?: number; rot?: number; b?: number;
  stroke?: string; strokeWidth?: number; spacing?: number; alpha?: number; pop?: boolean;
}

/** Hand-lettered text: each glyph gets its own tiny boiling offset/rotation; reveal by progress. */
export function htext(ctx: Ctx, str: string, x: number, y: number, o: TextOpts): number {
  const chars = Array.from(str);
  ctx.save();
  ctx.font = `${o.size}px ${o.font}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const sp = o.spacing ?? 0;
  const ws = chars.map((c) => ctx.measureText(c).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (chars.length - 1);
  let cx = o.align === "center" ? x - total / 2 : o.align === "right" ? x - total : x;
  const prog = o.progress ?? 1;
  const vis = prog * chars.length;
  const jit = o.jitter ?? 1.6, rotA = o.rot ?? 0.05, seed = o.seed ?? 1, b = o.b ?? 0;
  for (let i = 0; i < chars.length; i++) {
    const appear = clamp(vis - i);
    if (appear <= 0) break;
    const c = chars[i];
    const w = ws[i];
    if (c !== " ") {
      const dx = hr(-jit, jit, seed, i, b), dy = hr(-jit, jit, seed, i + 31, b);
      const r = hr(-rotA, rotA, seed, i + 77, b);
      const sc = o.pop ? E.outBack(appear, 2.6) : 1;
      ctx.save();
      ctx.translate(cx + w / 2 + dx, y + dy);
      ctx.rotate(r);
      if (sc !== 1) ctx.scale(sc, sc);
      ctx.globalAlpha = (o.alpha ?? 1) * (o.pop ? clamp(appear * 3) : appear);
      if (o.stroke) {
        ctx.lineWidth = o.strokeWidth ?? 8;
        ctx.lineJoin = "round";
        ctx.strokeStyle = o.stroke;
        ctx.strokeText(c, -w / 2, 0);
      }
      ctx.fillStyle = o.color ?? INK;
      ctx.fillText(c, -w / 2, 0);
      ctx.restore();
    }
    cx += w + sp;
  }
  ctx.restore();
  return total;
}

export function measure(ctx: Ctx, str: string, font: string, size: number, spacing = 0): number {
  ctx.save();
  ctx.font = `${size}px ${font}`;
  const chars = Array.from(str);
  let w = 0;
  for (const c of chars) w += ctx.measureText(c).width;
  ctx.restore();
  return w + spacing * Math.max(0, chars.length - 1);
}

// ------------------------------------------------------------------ images
/** Draw an image centred at (cx, cy) with height h (keeps aspect), optional rotation (rad). */
export function img(ctx: Ctx, im: any, cx: number, cy: number, h: number, o: { rot?: number; alpha?: number; flip?: boolean; sx?: number; sy?: number } = {}) {
  if (!im || !im.width) return;
  const w = (h * im.width) / im.height;
  ctx.save();
  ctx.translate(cx, cy);
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
  if (o.alpha !== undefined) ctx.globalAlpha = clamp(o.alpha);
  ctx.drawImage(im, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Paper sticky note with tape. */
export function sticky(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, rot: number, b = 0, seed = 1) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.shadowColor = "rgba(30,42,74,0.18)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = "rgba(0,0,0,0)";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = "#FFF7D6";
  ctx.fillRect(-w * 0.18, -h / 2 - 14, w * 0.36, 28);
  ctx.restore();
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  box(ctx, -w / 2, -h / 2, w, h, { color: INK, width: 2.4, amp: 1.2, b, seed, passes: 1 });
  ctx.restore();
}
