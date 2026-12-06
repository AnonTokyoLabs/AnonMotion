// Complete 1:1 renderer for 08-morph (fields, decor, UI, hero, m-build, wordmark letters, tagline, end dots, vignette).
import { Path2D } from "@anonmotion/canvas";
import cues from "./cues.json";
import {
  Pt,
  W,
  H,
  FPS,
  FR,
  SH,
  C,
  deg,
  clamp,
  lerp,
  smooth,
  qT,
  bez,
  EM,
  EO,
  EIO,
  EB,
  hexRgb,
  mixC,
  tone,
  area,
  centroid,
  measureTracked,
  fillTextTracked,
} from "./math";
import {
  I,
  WM,
  LP,
  FL,
  FP,
  pathAt,
  flightU,
  seaSurface,
  heroAt,
  HeroState,
  AffineM,
  WordmarkLetter,
} from "./shapes";

interface CamMat {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

type FieldReg =
  | null
  | "full"
  | { circle: [number, number, number]; fw: number; rect?: undefined }
  | { rect: [number, number, number, number]; fw: number; circle?: undefined };

interface FieldDef {
  c: string;
  ink: string;
  reg: (t: number) => FieldReg;
}

// ---- Camera: world drift + hero push to loop apex + whip + impact shake ----
export function camAt(t: number): CamMat {
  const dA = 1 - smooth(8.3, 9.0, t);
  const rot = dA * 0.5 * deg * Math.sin((2 * Math.PI * t) / 6.4 + 0.6);
  const zx = clamp((t - 8.5) / 1.9);
  const z = 1.018 + dA * 0.012 * Math.sin((2 * Math.PI * t) / 3.2 + 2.2) + 0.036 * (1 - (1 - zx) * (1 - zx));
  const push = EIO(clamp((t - 5.78) / 0.28));
  const rel = EIO(clamp((t - 6.16) / 0.14));
  const hz = (0.1 * push + 0.012 * smooth(6.04, 6.16, t)) * (1 - rel);
  const apex: Pt = [LP.cx, LP.cy - LP.r];
  const tip: Pt = [960, LP.ground];
  const A: Pt = [lerp(apex[0], tip[0], rel), lerp(apex[1], tip[1], rel)];
  const dx = 0;
  let dy = 110 * push * (1 - rel);
  for (const [ti, amp] of [
    [6.4, 13],
    [0.4, 5],
    [7.6, 5],
  ] as [number, number][]) {
    const tau = t - ti;
    if (tau > 0 && tau < 0.5) dy += amp * Math.sin((2 * Math.PI * tau) / 0.11) * Math.exp(-tau * 14);
  }
  const Z = z * (1 + hz);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const vx = -hz * A[0] - W / 2;
  const vy = -hz * A[1] - H / 2;
  return {
    a: Z * c,
    b: Z * s,
    c: -Z * s,
    d: Z * c,
    e: z * (c * vx - s * vy) + W / 2 + dx,
    f: z * (s * vx + c * vy) + H / 2 + dy,
  };
}

const applyCam = (ctx: any, k: CamMat) => ctx.setTransform(k.a, k.b, k.c, k.d, k.e, k.f);
const camPt = (k: CamMat, p: Pt): Pt => [k.a * p[0] + k.c * p[1] + k.e, k.b * p[0] + k.d * p[1] + k.f];

// ---- Fields (colour-block iris/sea wipes) ----
const WP = cues.wipes as Record<string, number>;
const _org: Record<string, Pt> = {};
const org = (k: string): Pt => {
  if (!_org[k]) _org[k] = heroAt(WP[k]).M.b.slice() as Pt;
  return _org[k];
};

const FEATHER = (0.4 * 0.5) / FPS;
const farR = (o: Pt) =>
  Math.max(
    ...[
      [-160, -160],
      [W + 160, -160],
      [-160, H + 160],
      [W + 160, H + 160],
    ].map((c) => Math.hypot(c[0] - o[0], c[1] - o[1]))
  );

function circleReg(t: number, t0: number, t1: number, o: Pt, r0 = 40, ease = EB): FieldReg {
  if (t < t0) return null;
  if (t >= t1) return "full";
  const rmax = farR(o);
  const rr = (x: number) => lerp(r0, rmax, ease(clamp((x - t0) / (t1 - t0))));
  return {
    circle: [o[0], o[1], rr(t)],
    fw: Math.min(60, (Math.abs(rr(t + 0.004) - rr(t - 0.004)) / 0.008) * FEATHER),
  };
}

function shockReg(t: number): FieldReg {
  const t0 = cues.shock;
  const T = 0.55;
  const tc = 0.045;
  if (t < t0) return null;
  if (t >= t0 + T) return "full";
  const o: Pt = [960, LP.ground];
  const rmax = farR(o);
  const rr = (x: number) => {
    const tau = clamp(x - t0, 0, T);
    return lerp(14, rmax, (1 - Math.exp(-tau / tc)) / (1 - Math.exp(-T / tc)));
  };
  return {
    circle: [o[0], o[1], rr(t)],
    fw: Math.min(60, (Math.abs(rr(t + 0.003) - rr(Math.max(t0, t - 0.003))) / (t + 0.003 - Math.max(t0, t - 0.003))) * FEATHER),
  };
}

function seaTop(t: number): number {
  if (t < WP.flood) return seaSurface(t);
  return lerp(560, -80, EIO(clamp((t - WP.flood) / 0.42)));
}

const fields: FieldDef[] = [
  { c: C.cream, ink: C.ink, reg: () => "full" },
  { c: C.mari, ink: C.ink, reg: (t) => circleReg(t, WP.sun, WP.sun + 0.6, org("sun"), 50) },
  { c: C.verm, ink: C.cream, reg: (t) => circleReg(t, WP.sky, WP.sky + 0.6, org("sky"), 110) },
  {
    c: C.ultra,
    ink: C.cream,
    reg: (t) => {
      const y = seaTop(t);
      if (y >= H + 60) return null;
      if (y <= -60) return "full";
      return {
        rect: [-400, y, W + 800, H - y + 400],
        fw: Math.min(60, (Math.abs(seaTop(t + 0.004) - seaTop(t - 0.004)) / 0.008) * FEATHER),
      };
    },
  },
  { c: C.cream, ink: C.ink, reg: shockReg },
  { c: C.verm, ink: C.cream, reg: (t) => circleReg(t, WP.heart, WP.heart + 0.55, org("heart"), 98) },
  { c: C.ink, ink: C.cream, reg: (t) => circleReg(t, WP.ink, WP.ink + 0.6, org("ink"), 60) },
];

const WORDS = ["早安", "日出", "日落", "海风", "远行", "抵达", "心动"];
const EN = ["GOOD MORNING", "SUNRISE", "SUNSET", "SEA BREEZE", "TAKE OFF", "ARRIVAL", "LOVE"];

function drawUI(ctx: any, ink: string, t: number) {
  const a = 1 - smooth(8.0, 8.3, t);
  if (a <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const tc = cues.captions;
  let i = 0;
  for (let k = 0; k < tc.length; k++) if (t >= tc[k]) i = k;
  const p = i === 0 ? clamp((t - 0.05) / 0.36) : clamp((t - tc[i]) / 0.36);
  const e = EM(p);
  const x = 96;
  const y = 1002;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 6, y - 44, 720, 58);
  ctx.clip();
  const drawCap = (k: number, dy: number, al: number) => {
    if (al <= 0.001) return;
    ctx.globalAlpha = a * al;
    ctx.font = '500 19px "Consolas"';
    fillTextTracked(ctx, String(k + 1).padStart(2, "0"), x, y + dy - 3, 1);
    ctx.globalAlpha = a * al * 0.45;
    fillTextTracked(ctx, "/07", x + 26, y + dy - 3, 1);
    ctx.globalAlpha = a * al;
    ctx.font = '500 34px "Microsoft YaHei"';
    fillTextTracked(ctx, WORDS[k], x + 104, y + dy, 4);
    const w = measureTracked(ctx, WORDS[k], 4);
    ctx.font = '500 14px "Consolas"';
    ctx.globalAlpha = a * al * 0.6;
    fillTextTracked(ctx, EN[k], x + 104 + w + 16, y + dy - 3, 2.5);
  };
  if (i === 0) drawCap(0, 46 * (1 - e), e);
  else if (p < 1) {
    drawCap(i - 1, -46 * e, 1 - e);
    drawCap(i, 46 * (1 - e), e);
  } else {
    drawCap(i, 0, 1);
  }
  ctx.restore();

  // Progress: 7 dots, active one stretches into a capsule
  if (t < 8.0) {
    const act = i === 0 ? 0 : i - 1 + e;
    ctx.globalAlpha = a;
    ctx.lineCap = "round";
    let xr = W - 96;
    const yd = y - 11;
    for (let k = 6; k >= 0; k--) {
      const wgt = Math.max(0, 1 - Math.abs(k - act));
      const len = 22 * EM(wgt);
      const r = 4.5;
      ctx.globalAlpha = a * (0.3 + 0.7 * wgt);
      ctx.beginPath();
      ctx.arc(xr - len, yd, r, Math.PI / 2, (3 * Math.PI) / 2);
      ctx.arc(xr, yd, r, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      xr -= len + 20;
    }
  }
  ctx.restore();
}

function drawDecor(ctx: any, ink: string, t: number) {
  const tqc = qT(t);
  const T1c = 6.4 + 4 * FR;
  const band = tqc > 6.4 + 2 * FR - 1e-4 && tqc - SH / 2 < T1c - 1e-6;
  if (t >= FL.launch && (t < 6.4 + 4 * FR || band)) {
    const ue = Math.min(flightU(Math.min(t, 6.4)) - 125 / FP.len, 1);
    const us = 0;
    const ce = clamp((t - 6.4) / (4 * FR)) ** 3;
    if (band && ue > us + 0.002) {
      const ta = Math.max(6.4, tqc - SH / 2);
      const tb = Math.min(T1c, tqc + SH / 2);
      const wgt = (tb - ta) / SH;
      const CE = (x: number) => clamp((x - 6.4) / (4 * FR)) ** 3;
      const c0 = CE(ta);
      const c1 = CE(tb);
      const P = (v: number, c: number): Pt => {
        const p = pathAt(lerp(us, ue, v)).p;
        const a = Math.PI - 2 * Math.PI * v;
        return [lerp(p[0], 960 + 24 * Math.cos(a), c), lerp(p[1], 642 + 24 * 0.24 * Math.sin(a), c)];
      };
      const n = 200;
      const A: Pt[] = [];
      const B: Pt[] = [];
      let sw = 0;
      let sx = 0;
      for (let i = 0; i <= n; i++) {
        const aPt = P(i / n, c0);
        const bPt = P(i / n, c1);
        A.push(aPt);
        B.push(bPt);
        const d = Math.hypot(bPt[0] - aPt[0], bPt[1] - aPt[1]);
        sw += d / (n + 1);
        sx = Math.max(sx, d);
      }
      const lw = lerp(3, 5, c1);
      const N = Math.min(32, Math.ceil(sx / (1.5 * lw)));
      const Ak = Math.min(0.3, (0.3 * (sw / Math.max(1, N))) / lw);
      ctx.save();
      if (t > 6.1) {
        const h = heroAt(t);
        const Am = h.M.A;
        const bm = h.M.b;
        const T = (p: Pt): Pt => [Am[0] * p[0] + Am[1] * p[1] + bm[0], Am[2] * p[0] + Am[3] * p[1] + bm[1]];
        const hp = h.holes[0].pts.map(T);
        const cc = centroid(hp);
        let R = 0;
        for (const q of hp) R = Math.max(R, Math.hypot(q[0] - cc[0], q[1] - cc[1]));
        if (R > 2) {
          ctx.beginPath();
          ctx.rect(-400, -400, W + 800, H + 800);
          ctx.arc(cc[0], cc[1], R + 8, 0, 2 * Math.PI, true);
          ctx.clip("evenodd");
        }
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.setLineDash([]);
      for (let k = 1; k < N; k++) {
        const f = k / N;
        ctx.globalAlpha = wgt * Ak * f * f;
        ctx.beginPath();
        for (let i = 0; i <= n; i += 2) {
          const qx = lerp(A[i][0], B[i][0], f);
          const qy = lerp(A[i][1], B[i][1], f);
          if (i) ctx.lineTo(qx, qy);
          else ctx.moveTo(qx, qy);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
      ctx.lineCap = "butt";
      ctx.globalAlpha = wgt * 0.92;
      ctx.setLineDash(c1 > 0.5 ? [] : [18, 13]);
      ctx.beginPath();
      B.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
      ctx.restore();
    } else if (ue > us + 0.002) {
      ctx.save();
      if (t > 6.1) {
        const h = heroAt(t);
        const A = h.M.A;
        const b = h.M.b;
        const T = (p: Pt): Pt => [A[0] * p[0] + A[1] * p[1] + b[0], A[2] * p[0] + A[3] * p[1] + b[1]];
        const hp = h.holes[0].pts.map(T);
        const cc = centroid(hp);
        let R = 0;
        for (const q of hp) R = Math.max(R, Math.hypot(q[0] - cc[0], q[1] - cc[1]));
        if (R > 2) {
          ctx.beginPath();
          ctx.rect(-400, -400, W + 800, H + 800);
          ctx.arc(cc[0], cc[1], R + 8, 0, 2 * Math.PI, true);
          ctx.clip("evenodd");
        }
      }
      const tq = qT(t);
      const whip = tq > 6.16 && tq < 6.3;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = whip ? 0.5 : 0.92;
      ctx.lineWidth = lerp(3, 5, ce);
      ctx.lineCap = "butt";
      ctx.setLineDash(whip || ce > 0.5 ? [] : [18, 13]);
      ctx.beginPath();
      const n = 260;
      for (let i = 0; i <= n; i++) {
        const v = i / n;
        let p = pathAt(lerp(us, ue, v)).p;
        if (ce > 0) {
          const a = Math.PI - 2 * Math.PI * v;
          p = [lerp(p[0], 960 + 24 * Math.cos(a), ce), lerp(p[1], 642 + 24 * 0.24 * Math.sin(a), ce)];
        }
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Impact rings + contact shadow under the pin
  if (t >= 6.38 && t < 7.4) {
    ctx.save();
    ctx.strokeStyle = ink;
    for (let j = 0; j < 3; j++) {
      const tau = t - [6.4, 6.4 + 4 * FR, 6.64][j];
      if (tau < 0 || tau > 0.85) continue;
      const e = EO(tau / 0.85);
      ctx.globalAlpha = 0.5 * (1 - tau / 0.85);
      ctx.lineWidth = 4.5 * (1 - e) + 1;
      ctx.beginPath();
      ctx.ellipse(960, 642, 24 + 360 * e, (24 + 360 * e) * 0.24, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (t >= 6.36 && t < 7.2) {
    const hop = t > 7.0 ? clamp((t - 7.0) / 0.12) : 0;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.14 * smooth(6.36, 6.44, t) * (1 - hop);
    ctx.beginPath();
    ctx.ellipse(960, 644, 62 * (1 - 0.4 * hop), 11, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
  drawUI(ctx, ink, t);
}

// Tile giant fills into <=480px overlapping quads so MyGo GPU path masks never split across 512px tile seams.
function fillLargeRect(ctx: any, x: number, y: number, w: number, h: number) {
  const step = 460;
  const ov = 2;
  for (let ty = y; ty < y + h; ty += step) {
    const th = Math.min(step + ov, y + h - ty);
    for (let tx = x; tx < x + w; tx += step) {
      const tw = Math.min(step + ov, x + w - tx);
      ctx.fillRect(tx, ty, tw, th);
    }
  }
}

function drawFields(ctx: any, t: number) {
  let start = 0;
  for (let i = fields.length - 1; i >= 0; i--) {
    if (fields[i].reg(t) === "full") {
      start = i;
      break;
    }
  }
  for (let i = start; i < fields.length; i++) {
    const r = fields[i].reg(t);
    if (!r) continue;
    ctx.save();
    if (r !== "full") {
      ctx.beginPath();
      if (r.circle) ctx.arc(r.circle[0], r.circle[1], r.circle[2], 0, 2 * Math.PI);
      else ctx.rect(r.rect[0], r.rect[1], r.rect[2], r.rect[3]);
      ctx.clip();
    }
    ctx.fillStyle = fields[i].c;
    if (r === "full") {
      fillLargeRect(ctx, -120, -120, W + 240, H + 240);
    } else if (r.circle) {
      const [cx, cy, rr] = r.circle;
      const x0 = Math.max(-120, cx - rr - 4);
      const y0 = Math.max(-120, cy - rr - 4);
      const x1 = Math.min(W + 120, cx + rr + 4);
      const y1 = Math.min(H + 120, cy + rr + 4);
      fillLargeRect(ctx, x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    } else {
      const y0 = Math.max(-120, r.rect[1]);
      const y1 = H + 120;
      fillLargeRect(ctx, -120, y0, W + 240, Math.max(0, y1 - y0));
    }
    drawDecor(ctx, fields[i].ink, t);
    ctx.restore();

    // Soft motion-blur feather edge when moving fast (GPU-friendly substitute for offscreen destination-in)
    if (r !== "full" && r.fw > 2.5) {
      ctx.save();
      const [R0, G0, B0] = hexRgb(fields[i].c).map((v) => Math.round(v * 255));
      if (r.circle) {
        const [cx, cy, rr] = r.circle;
        const steps = 4;
        for (let s = 1; s <= steps; s++) {
          const frac = s / (steps + 1);
          const rad = rr + frac * r.fw * 0.45;
          ctx.strokeStyle = `rgba(${R0},${G0},${B0},${(1 - frac) * 0.32})`;
          ctx.lineWidth = (r.fw * 0.5) / steps + 1;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, 2 * Math.PI);
          ctx.stroke();
        }
      } else {
        const y = r.rect[1];
        const g = ctx.createLinearGradient(0, y - r.fw * 0.45, 0, y + r.fw * 0.45);
        g.addColorStop(0, `rgba(${R0},${G0},${B0},0)`);
        g.addColorStop(1, `rgba(${R0},${G0},${B0},0.85)`);
        ctx.fillStyle = g;
        ctx.fillRect(-400, y - r.fw * 0.45, W + 800, r.fw * 0.9);
      }
      ctx.restore();
    }
  }
}

// ---- Drawing the hero ----
function polyPath(path: Path2D, P: Pt[]) {
  if (P.length === 0) return;
  path.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) path.lineTo(P[i][0], P[i][1]);
  path.closePath();
}

function fillShape(
  ctx: any,
  parts: HeroState,
  M: AffineM,
  fill: string,
  shadeC: string | undefined,
  clipY: number | null | undefined,
  sweep: HeroState["sweep"],
  gradK: number
): (p: Pt) => Pt {
  const { A, b } = M;
  const T = (p: Pt): Pt => [A[0] * p[0] + A[1] * p[1] + b[0], A[2] * p[0] + A[3] * p[1] + b[1]];
  const body = parts.body.map(T);
  let y0 = 1e9;
  let y1 = -1e9;
  for (const p of body) {
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  const path = new Path2D();
  polyPath(path, body);
  for (const h of parts.holes) {
    if (h.on) polyPath(path, h.pts.map(T));
  }

  ctx.save();
  if (clipY != null) {
    ctx.beginPath();
    ctx.rect(-400, -400, W + 800, clipY + 400);
    ctx.clip();
  }
  const gr = ctx.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, tone(fill, 0.028 * gradK));
  gr.addColorStop(1, tone(fill, -0.022 * gradK));
  ctx.fillStyle = gr;
  ctx.fill(path, "evenodd");

  if (sweep && sweep.p > 0) {
    const c = b;
    let R = 0;
    for (const q of body) R = Math.max(R, Math.hypot(q[0] - c[0], q[1] - c[1]));
    ctx.save();
    ctx.clip(path, "evenodd");
    const g2 = ctx.createLinearGradient(0, y0, 0, y1);
    g2.addColorStop(0, tone(sweep.to, 0.028 * gradK));
    g2.addColorStop(1, tone(sweep.to, -0.022 * gradK));
    ctx.fillStyle = g2;
    ctx.beginPath();
    if (sweep.dir == null) {
      ctx.arc(c[0], c[1], R * 1.03 * EIO(sweep.p), 0, 2 * Math.PI);
    } else {
      const nx = Math.cos(sweep.dir);
      const ny = Math.sin(sweep.dir);
      let p0 = 1e9;
      let p1 = -1e9;
      for (const q of body) {
        const d = q[0] * nx + q[1] * ny;
        if (d < p0) p0 = d;
        if (d > p1) p1 = d;
      }
      const e = p1 - (p1 - p0 + 4) * EIO(sweep.p);
      const ox = nx * e;
      const oy = ny * e;
      const tx = -ny * 5000;
      const ty = nx * 5000;
      ctx.moveTo(ox - tx, oy - ty);
      ctx.lineTo(ox + tx, oy + ty);
      ctx.lineTo(ox + tx + nx * 5000, oy + ty + ny * 5000);
      ctx.lineTo(ox - tx + nx * 5000, oy - ty + ny * 5000);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  if (parts.shade && parts.shade.on && shadeC) {
    const sp = new Path2D();
    polyPath(sp, parts.shade.pts.map(T));
    ctx.save();
    ctx.clip(path, "evenodd");
    ctx.fillStyle = shadeC;
    ctx.fill(sp);
    ctx.restore();
  }
  ctx.restore();
  return T;
}

// ---- Letters built from ring + capsule primitives ----
interface LetterGeom {
  c: Pt;
  Ro: number;
  Ri: number;
  arc?: "r" | "arch" | "e";
  stems?: [number, number, number, number, number][];
  bar?: [number, number, number, number];
}

const LG: Record<string, LetterGeom> = {
  o: { c: [783.8, 505.5], Ro: 64, Ri: 31.5 },
  r: { c: [926, 500], Ro: 57, Ri: 27, arc: "r", stems: [[864, 897, 441, 568, 500]] },
  p: { c: [1029.3, 505.6], Ro: 63.5, Ri: 31, stems: [[968, 1000, 441, 618.5, 505]] },
  h: {
    c: [1167, 499],
    Ro: 57,
    Ri: 24,
    arc: "arch",
    stems: [
      [1110, 1143, 383, 568, 499],
      [1191, 1224, 499, 568, 499],
    ],
  },
  e: { c: [1298.9, 505.5], Ro: 62, Ri: 33, arc: "e", bar: [1262, 1366, 488, 522] },
};

function ringPath(p: Path2D, c: Pt, Ro: number, Ri: number, a0: number, a1: number): Path2D {
  if (a1 - a0 >= 2 * Math.PI - 1e-4) {
    p.moveTo(c[0] + Ro, c[1]);
    p.arc(c[0], c[1], Ro, 0, 2 * Math.PI);
    p.closePath();
    if (Ri > 0.3) {
      p.moveTo(c[0] + Ri, c[1]);
      p.arc(c[0], c[1], Ri, 2 * Math.PI, 0, true);
      p.closePath();
    }
    return p;
  }
  p.moveTo(c[0] + Ro * Math.cos(a0), c[1] + Ro * Math.sin(a0));
  p.arc(c[0], c[1], Ro, a0, a1);
  p.lineTo(c[0] + Ri * Math.cos(a1), c[1] + Ri * Math.sin(a1));
  p.arc(c[0], c[1], Math.max(0, Ri), a1, a0, true);
  p.closePath();
  return p;
}

function capMask(x0: number, x1: number, top: number, bot: number): Path2D {
  const m = new Path2D();
  const rr = (x1 - x0) / 2 + 7;
  m.roundRect(x0 - 7, top - rr, x1 - x0 + 14, Math.max(0, bot - top) + 2 * rr, rr);
  return m;
}

const _gp: Record<string, Path2D> = {};
function glyphP(l: WordmarkLetter): Path2D {
  if (_gp[l.ch]) return _gp[l.ch];
  const p = new Path2D();
  polyPath(p, l.outer);
  for (const h of l.holes) polyPath(p, h);
  return (_gp[l.ch] = p);
}

function fillChannel(ctx: any, rings: Path2D[], cens: Pt[], ri: number, ro: number, cu: number) {
  const cl = new Path2D();
  cl.rect(-400, -400, W + 800, H + 800);
  if (cu > 0) for (const c of cens) cl.rect(c[0] - ri, lerp(c[1] + ro + 1, c[1], cu), 2 * ri, H);
  ctx.save();
  if (cu > 0) ctx.clip(cl, "evenodd");
  for (const r of rings) ctx.fill(r, "evenodd");
  ctx.restore();
}

function smearCap(ctx: any, pA: Pt, pB: Pt, r: number, col: string) {
  const dx = pB[0] - pA[0];
  const dy = pB[1] - pA[1];
  const L = Math.hypot(dx, dy);
  const mx = (pA[0] + pB[0]) / 2;
  const my = (pA[1] + pB[1]) / 2;
  if (L < 1.5) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, 2 * Math.PI);
    ctx.fill();
    return;
  }
  const [R0, G0, B0] = hexRgb(col).map((v) => Math.round(v * 255));
  const cs = (a: number) => `rgba(${R0},${G0},${B0},${a})`;
  const ux = dx / L;
  const uy = dy / L;
  const T = L + 2 * r;
  const am = Math.min(1, (2 * r) / L);
  const o1 = Math.min(2 * r, L) / T;
  const an = Math.atan2(dy, dx);
  const gr = ctx.createLinearGradient(mx - (ux * T) / 2, my - (uy * T) / 2, mx + (ux * T) / 2, my + (uy * T) / 2);
  gr.addColorStop(0, cs(0));
  gr.addColorStop(o1, cs(am));
  gr.addColorStop(1 - o1, cs(am));
  gr.addColorStop(1, cs(0));
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.arc(pA[0], pA[1], r, an + Math.PI / 2, an + (3 * Math.PI) / 2);
  ctx.arc(pB[0], pB[1], r, an - Math.PI / 2, an + Math.PI / 2);
  ctx.closePath();
  ctx.fill();
}

function drawStems(ctx: any, stems: [number, number, number, number, number][] | undefined, s: number, gp: Path2D) {
  for (const [x0, x1, y0, y1, fr] of stems || []) {
    ctx.save();
    ctx.clip(capMask(x0, x1, lerp(fr, y0, s), lerp(fr, y1, s)));
    ctx.fill(gp, "evenodd");
    ctx.restore();
  }
}

const MB = {
  t0: 8.3,
  t1: 8.6,
  arches: [
    [571.5, 497],
    [650, 497],
  ] as Pt[],
  Ro: 55.5,
  Ri: 22.5,
  legs: [
    [515.4, 548.5, 441, 568, 497],
    [594, 627, 497, 568, 497],
    [673, 705.6, 497, 568, 497],
  ] as [number, number, number, number, number][],
};

const worldBody = (h: HeroState): Pt[] => {
  const A = h.M.A;
  const b = h.M.b;
  return h.body.map((p) => [A[0] * p[0] + A[1] * p[1] + b[0], A[2] * p[0] + A[3] * p[1] + b[1]] as Pt);
};

const MB_R0 = Math.sqrt(Math.abs(area(worldBody(heroAt(MB.t0)))) / Math.PI);

function drawMBuild(ctx: any, t: number) {
  const hm = heroAt(t);
  const A = hm.M.A;
  const mc = centroid(worldBody(hm));
  const dt = Math.sqrt(Math.abs(A[0] * A[3] - A[1] * A[2])) || 1;
  const cen = WM.letters[0].cen;
  const sp = EIO(clamp((t - MB.t0) / 0.15));
  const R = lerp(MB_R0, MB.Ro, sp);
  const ri = MB.Ri * EO(clamp((t - 8.37) / 0.09));
  const cu = EO(clamp((t - 8.44) / 0.12));
  const s = EO(clamp((t - 8.4) / 0.14));
  const xg = qT(t) >= 8.566 ? 1 : 0;

  ctx.save();
  ctx.translate(mc[0], mc[1]);
  ctx.transform(A[0] / dt, A[2] / dt, A[1] / dt, A[3] / dt, 0, 0);
  ctx.translate(-cen[0], -cen[1]);
  ctx.fillStyle = C.cream;
  const gp = glyphP(WM.letters[0]);
  if (xg) {
    ctx.fill(gp, "evenodd");
    ctx.restore();
    return;
  }
  const ac: Pt[] = MB.arches.map((a) => [lerp(cen[0], a[0], sp), lerp(cen[1], a[1], sp)]);
  fillChannel(
    ctx,
    ac.map((c) => ringPath(new Path2D(), c, R, ri, 0, 2 * Math.PI)),
    ac,
    MB.Ri,
    R,
    cu
  );
  drawStems(ctx, MB.legs, s, gp);
  ctx.restore();
}

function drawHero(ctx: any, t: number) {
  if (t >= MB.t0 && t < MB.t1) {
    drawMBuild(ctx, t);
    return;
  }
  const gradK = 1 - smooth(8.1, 8.5, t);
  const h = heroAt(t);
  const T = fillShape(ctx, h, h.M, h.fill, h.shadeC, h.clipY, h.sweep, gradK);
  const sc = Math.sqrt(Math.abs(h.M.A[0] * h.M.A[3] - h.M.A[1] * h.M.A[2]));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = h.strokeC;
  for (const s of h.strokes) {
    const w = s.w * sc;
    if (w < 0.6) continue;
    const Q = s.pts.map(T);
    let len = 0;
    for (let i = 1; i < Q.length; i++) len += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]);
    const al = smooth(0.7, 1.0, len / w);
    if (al <= 0.01) continue;
    ctx.globalAlpha = al;
    ctx.lineWidth = w;
    ctx.beginPath();
    Q.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
    ctx.stroke();
  }
  ctx.restore();
}

// ---- End card: 7 chapter dots fly into the full stop ----
const DOTC = [C.cream, C.mari, C.verm, C.ultra, I.plane.shadeC!, C.cream, C.verm];
const ED = { t0: 8.44, st: 0.04, dur: 0.7 };
const edArr = (k: number) => ED.t0 + ED.st * k + ED.dur;
const EDK: Pt[] = [
  [0, 0],
  [0.36, 0.55],
  [0.8, 0.87],
  [1, 1],
];
const EDE = bez(0.4, 0, 0.5, 1);
const edF = (x: number): number => {
  const y = EDE(clamp(x));
  for (let i = 1; i < EDK.length; i++) {
    if (y <= EDK[i][0]) return lerp(EDK[i - 1][1], EDK[i][1], (y - EDK[i - 1][0]) / (EDK[i][0] - EDK[i - 1][0]));
  }
  return 1;
};

const RT0: Pt[] = [
  [1824, 991],
  [1560, 999],
  [1200, 1003],
  [860, 996],
  [620, 966],
  [548, 896],
  [616, 846],
  [790, 846],
  [960, 858],
  [1130, 852],
  [1300, 830],
  [1416, 772],
  [1414, 660],
];

function edRoute(E: Pt) {
  const P = [...RT0, E];
  const out: Pt[] = [[P[0][0], P[0][1]]];
  const len = [0];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    for (let j = 1; j <= 24; j++) {
      const u = j / 24;
      const u2 = u * u;
      const u3 = u2 * u;
      const o = out[out.length - 1];
      const q: Pt = [
        0.5 * (2 * p1[0] + (p2[0] - p0[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * u3),
        0.5 * (2 * p1[1] + (p2[1] - p0[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * u3),
      ];
      len.push(len[len.length - 1] + Math.hypot(q[0] - o[0], q[1] - o[1]));
      out.push(q);
    }
  }
  const L = len[len.length - 1];
  return {
    L,
    at: (s: number): Pt => {
      s = clamp(s, 0, L);
      let lo = 0;
      let hi = len.length - 1;
      while (hi - lo > 1) {
        const md = (lo + hi) >> 1;
        if (len[md] < s) lo = md;
        else hi = md;
      }
      const f = (s - len[lo]) / (len[hi] - len[lo] || 1);
      return [lerp(out[lo][0], out[hi][0], f), lerp(out[lo][1], out[hi][1], f)];
    },
  };
}

function dotBeat(t: number): number {
  let b = 1 + 0.02 * Math.sin((2 * Math.PI * (t - 8.8)) / 0.8) * smooth(9.0, 9.3, t);
  for (let k = 0; k < 7; k++) {
    const tau = t - edArr(k);
    if (tau > 0 && tau < 0.1) b += 0.06 * Math.sin((Math.PI * tau) / 0.1);
  }
  for (const [tb, a] of [
    [9.4, 0.2],
    [9.53, 0.13],
  ] as [number, number][]) {
    const tau = t - tb + FR;
    if (tau > 0 && tau < 0.16) b += a * Math.sin((Math.PI * tau) / 0.16) * (1 - tau / 0.32);
  }
  return b;
}

function impactSimple(tau: number): number {
  if (tau < 0 || tau > 1) return 0;
  return 0.1 * Math.sin((2 * Math.PI * tau) / 0.26) * Math.exp(-tau * 8);
}

function drawEndDots(ctx: any, t: number, cam: CamMat) {
  if (t < 8.0) return;
  const tf = qT(t);
  const E = camPt(cam, WM.dot.cen);
  const yd = 1002 - 11;
  const w6 = 1 - smooth(8.3, 8.6, t);
  const ct = smooth(8.4, 8.75, t);
  const ks = Math.sqrt(Math.abs(cam.a * cam.d - cam.b * cam.c));
  const route = tf >= ED.t0 ? edRoute(E) : null;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineCap = "round";

  for (let k = 0; k < 7; k++) {
    const tau = t - edArr(k);
    if (tau < 0 || tau > 0.14) continue;
    ctx.globalAlpha = 1 - smooth(0.05, 0.14, tau);
    ctx.strokeStyle = DOTC[k];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(E[0], E[1], (26 + 8 * EO(tau / 0.12)) * ks, 0, 2 * Math.PI);
    ctx.stroke();
  }

  if (t > 9.0) {
    const cl = new Path2D();
    cl.rect(0, 0, W, H);
    cl.arc(E[0], E[1], WM.dot.r * ks * dotBeat(t) - 0.5, 0, 2 * Math.PI);
    ctx.clip(cl, "evenodd");
  }

  let xr = W - 96;
  for (let k = 6; k >= 0; k--) {
    const wgt = k === 6 ? w6 : 0;
    const len = 22 * EM(wgt);
    const r = 4.5;
    const x = xr - len / 2;
    xr -= len + 20;
    const tauf = tf - (ED.t0 + ED.st * k);
    if (tauf < 0) {
      const al0 = 0.3 + 0.7 * Math.max(wgt, ct);
      for (const [al, col] of [
        [al0 * (1 - ct), C.cream],
        [al0 * ct, DOTC[k]],
      ] as [number, string][]) {
        if (al <= 0.002) continue;
        ctx.globalAlpha = al;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2 * r;
        ctx.beginPath();
        ctx.moveTo(x - len / 2, yd);
        ctx.lineTo(x + len / 2 + 0.01, yd);
        ctx.stroke();
      }
      continue;
    }
    if (tauf >= ED.dur || !route) continue;
    const s0 = W - 96 - x;
    const sAt = (v: number) => s0 + (route.L - s0) * edF(v / ED.dur);
    const rd = lerp(r, 11, smooth(0, 0.3, tauf / ED.dur));
    ctx.globalAlpha = 1;
    smearCap(ctx, route.at(sAt(Math.max(0, tauf - SH / 2))), route.at(sAt(tauf + SH / 2)), rd, DOTC[k]);
  }
  ctx.restore();
}

const RINGS: [number, string, number][] = [
  [9.4, C.mari, 260],
  [9.43, C.verm, 200],
  [9.53, C.ultra, 240],
  [9.56, C.cream, 160],
];

function drawEndRings(ctx: any, t: number) {
  if (t < 9.35) return;
  const [cx, cy] = WM.dot.cen;
  ctx.save();
  for (const [t0, col, R] of RINGS) {
    const tau = t - t0 + FR;
    if (tau <= 0 || tau > 0.42) continue;
    const e = EO(clamp(tau / 0.45));
    ctx.globalAlpha = 1 - smooth(0.08, 0.42, tau);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 30 + (R - 30) * e, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- Wordmark letters bud out of the hero circle ----
const LT = cues.letters;
const EFLY = bez(0.2, 0.6, 0.3, 1);
const LANE = [352, 352, 346, 340, 296, 290];
const _lp: Record<number, (s: number) => Pt> = {};

interface LetterItem {
  dot?: boolean;
  k: number;
  ch?: string;
  outer?: Pt[];
  holes?: Pt[][];
  cen: Pt;
  r: number;
}

function letterPath(it: LetterItem): (s: number) => Pt {
  if (_lp[it.k]) return _lp[it.k];
  const ts = LT.t0 + LT.step * it.k;
  const src = heroAt(ts).M.b;
  const T = it.dot ? it.cen : LG[it.ch!].c;
  const Y = LANE[it.k];
  const P: Pt[] = [
    [src[0] + 30, src[1] - 24],
    [src[0] + 70, Y - 70],
    [T[0] + 120, Y - 50],
    T,
  ];
  return (_lp[it.k] = (s: number): Pt => {
    const a = 1 - s;
    const w0 = a * a * a;
    const w1 = 3 * a * a * s;
    const w2 = 3 * a * s * s;
    const w3 = s * s * s;
    return [
      w0 * P[0][0] + w1 * P[1][0] + w2 * P[2][0] + w3 * P[3][0],
      w0 * P[0][1] + w1 * P[1][1] + w2 * P[2][1] + w3 * P[3][1],
    ];
  });
}

function drawLetters(ctx: any, t: number) {
  if (t < LT.t0 - FR) return;
  const tf = qT(t);
  const items: LetterItem[] = WM.letters.slice(1).map((l, i) => ({ ...l, k: i }));
  items.push({ dot: true, k: 5, cen: WM.dot.cen, r: WM.dot.r });

  for (const it of items) {
    const ts = LT.t0 + LT.step * it.k;
    const tau = t - ts;
    const tauf = tf - ts;
    if (tauf < 0) continue;
    const g = it.dot ? null : LG[it.ch!];
    const path = letterPath(it);
    const sAt = (x: number) => EFLY(clamp(x / LT.fly));
    const pA = path(sAt(Math.max(0, tauf - SH / 2)));
    const pB = path(sAt(tauf + SH / 2));
    const R = it.dot ? it.r : g!.Ro;
    const rr = lerp(R * 0.22, R, EO(clamp(tauf / 0.22)));
    const land = impactSimple(tau - 0.34);

    if (it.dot) {
      ctx.save();
      const br = dotBeat(t);
      const col = mixC(C.cream, C.verm, smooth(0.1, 0.35, tauf));
      if (tauf < LT.fly) {
        smearCap(ctx, pA, pB, rr * br, col);
      } else {
        const [cx, cy] = it.cen;
        ctx.translate(cx, cy + rr * land * 0.5);
        ctx.scale(1 + land, 1 - land);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 0, rr * br, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    ctx.save();
    if (land) {
      ctx.translate(it.cen[0], WM.yB);
      ctx.scale(1 + land, 1 - land);
      ctx.translate(-it.cen[0], -WM.yB);
    }
    const xg = tauf >= 0.34 ? 1 : 0;
    const gp = glyphP(it as WordmarkLetter);
    if (tauf < 0.14) {
      smearCap(ctx, pA, pB, rr, C.cream);
    } else if (xg < 1 && g) {
      const [cx, cy] = path(sAt(tau));
      const dx = cx - g.c[0];
      const dy = cy - g.c[1];
      ctx.translate(dx, dy);
      ctx.fillStyle = C.cream;
      const ri = g.Ri * EO(clamp((tau - 0.14) / 0.1));
      const s = g.arc === "arch" ? EO(clamp((tau - 0.13) / 0.15)) : EIO(clamp((tau - 0.15) / 0.16));
      let a0 = 0;
      let a1 = 2 * Math.PI;
      if (g.arc === "r") {
        a1 = 300 * deg;
        a0 = lerp(a1 - 2 * Math.PI, Math.PI, EO(clamp((tau - 0.12) / 0.16)));
      } else if (g.arc === "e") {
        a1 = 372 * deg;
        a0 = lerp(12 * deg, 41 * deg, EO(clamp((tau - 0.2) / 0.12)));
      }
      const ring = ringPath(new Path2D(), g.c, rr, ri, a0, a1);
      if (g.arc === "arch") fillChannel(ctx, [ring], [g.c], g.Ri, rr, EO(clamp((tau - 0.17) / 0.12)));
      else ctx.fill(ring, "evenodd");
      drawStems(ctx, g.stems, s, gp);
      if (g.bar) {
        const [x0, x1, y0, y1] = g.bar;
        const rb = (y1 - y0) / 2;
        const xe = lerp(x0 + 30, x1, s);
        const mk = new Path2D();
        mk.roundRect(x0, y0, xe - x0 + rb, y1 - y0, rb);
        ctx.save();
        ctx.clip(mk);
        ctx.fill(gp, "evenodd");
        ctx.restore();
      }
      ctx.translate(-dx, -dy);
    }
    if (xg > 0) {
      ctx.globalAlpha = xg;
      ctx.fillStyle = C.cream;
      ctx.fill(gp, "evenodd");
    }
    ctx.restore();
  }
}

function drawTagline(ctx: any, t: number) {
  const t0 = cues.tagline;
  if (t < t0) return;
  ctx.save();
  ctx.fillStyle = C.cream;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = '500 40px "Microsoft YaHei"';
  const TR = 11;
  const GAP = 30;
  const yb = 702;
  const wd = (ch: string) => ctx.measureText(ch).width;
  const xs = [960 - GAP - wd("形") - TR - wd("一"), 960 - GAP - wd("形"), 960 + GAP, 960 + GAP + wd("万") + TR];
  ["一", "形", "万", "象"].forEach((ch, i) => {
    const e = EO(clamp((t - t0 - i * 0.05) / 0.45));
    ctx.globalAlpha = e * 0.94;
    ctx.fillText(ch, xs[i], yb + 22 * (1 - e));
  });
  const e2 = EO(clamp((t - t0 - 0.12) / 0.4));
  ctx.globalAlpha = e2 * 0.95;
  ctx.fillStyle = C.verm;
  ctx.beginPath();
  ctx.arc(
    960,
    yb - 15 + 22 * (1 - e2),
    4.8 * e2 * (1 + 1.6 * (dotBeat(t) - 1 - 0.02 * Math.sin((2 * Math.PI * (t - 8.8)) / 0.8) * smooth(9.0, 9.3, t))),
    0,
    2 * Math.PI
  );
  ctx.fill();
  const e3 = EO(clamp((t - t0 - 0.25) / 0.5));
  ctx.globalAlpha = e3 * 0.65;
  ctx.fillStyle = C.cream;
  ctx.textAlign = "center";
  ctx.font = '500 17px "Consolas"';
  fillTextTracked(ctx, "ONE SHAPE · EVERY STORY", 962, 758 + 14 * (1 - e3), 4);
  ctx.restore();
}

export function renderMorphFrame(ctx: any, tRaw: number) {
  const t = clamp(tRaw, 0, 9.999);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  const cam = camAt(t);
  applyCam(ctx, cam);
  drawFields(ctx, t);
  applyCam(ctx, cam);
  drawHero(ctx, t);
  drawEndRings(ctx, t);
  drawLetters(ctx, t);
  drawTagline(ctx, t);
  drawEndDots(ctx, t, cam);
}
