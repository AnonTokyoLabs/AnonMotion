import { Path2D } from "@anonmotion/canvas";
import {
  AGED,
  CAM,
  CHUNK,
  CUES,
  FILL,
  FLOOR,
  FPS,
  FY,
  GOLD,
  H,
  HOT,
  LOGO,
  LW,
  MCX,
  MCY,
  MOTES,
  MR,
  NAVY,
  P,
  PIECES,
  PULSE,
  PX,
  PY,
  S,
  T_END,
  TD,
  TOTAL,
  W,
  WM,
  X,
  camera,
  clamp,
  easeIO,
  easeOut,
  easePulse,
  easeSwell,
  headS,
  idxAtS,
  lerp,
  morphAt,
  mulberry,
  pointAtS,
  smooth,
  tipAt,
  toScreen,
  type CamState,
} from "./paths";

function applyCam(ctx: any, c: CamState) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(c.roll);
  ctx.scale(c.z, c.z);
  ctx.translate(-c.cx, -c.cy);
}

function lineColor(b: number): [number, number, number] {
  if (b <= 1) {
    const k = clamp((b - 0.4) / 0.6);
    return [lerp(AGED[0], GOLD[0], k), lerp(AGED[1], GOLD[1], k), lerp(AGED[2], GOLD[2], k)];
  }
  const k = clamp((b - 1) / 0.6);
  return [lerp(GOLD[0], HOT[0], k), lerp(GOLD[1], HOT[1], k), lerp(GOLD[2], HOT[2], k)];
}

function addDoorSubpath(p: Path2D, closed: boolean) {
  const aR = Math.atan2(FY - MCY, 52);
  const aL = Math.atan2(FY - MCY, -52);
  p.moveTo(873, FY);
  p.lineTo(873, 318);
  p.arc(925, 318, 52, Math.PI, Math.PI * 2, false);
  p.lineTo(977, FY);
  if (closed) {
    p.arc(MCX, MCY, MR, aR, aL, false);
    p.closePath();
  }
}

function glowAt(ctx: any, sx: number, sy: number, r: number, a: number, col: string) {
  if (a <= 0.002 || r <= 0.2) return;
  // Note: engine/canvas2d.go passes RadialGradient x1/y1 straight into MyGo's fractional [0..1] Center
  const g = ctx.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, r);
  g.addColorStop(0, `rgba(${col},${clamp(a, 0, 1).toFixed(4)})`);
  g.addColorStop(0.45, `rgba(${col},${clamp(a * 0.38, 0, 1).toFixed(4)})`);
  g.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
}

// ============================================================ Pass 1: Blueprint Dot Grid (dithered navy radial backdrop rendered by GPU ShaderFill)
function drawBackground(ctx: any, c: CamState, t: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  // Subtle parallax blueprint dot grid batched into one Path2D
  const gz = 1 + (c.z - 1) * 0.55;
  const gcx = lerp(925, c.cx, 0.55);
  const gcy = lerp(552, c.cy, 0.55);
  const sp = 48;
  const r = 1.05;
  const gridAlpha = 0.075 + 0.05 * (1 - smooth(0.2, 0.5, t));
  const x0 = gcx - W / 2 / gz;
  const x1 = gcx + W / 2 / gz;
  const y0 = gcy - H / 2 / gz;
  const y1 = gcy + H / 2 / gz;
  const dots = new Path2D();
  for (let gx = Math.floor(x0 / sp) * sp; gx <= x1; gx += sp) {
    const sx = W / 2 + (gx - gcx) * gz;
    if (sx < -4 || sx > W + 4) continue;
    for (let gy = Math.floor(y0 / sp) * sp; gy <= y1; gy += sp) {
      const sy = H / 2 + (gy - gcy) * gz;
      if (sy < -4 || sy > H + 4) continue;
      dots.rect(sx - r, sy - r, 2 * r, 2 * r);
    }
  }
  ctx.fillStyle = `rgba(160,180,210,${gridAlpha.toFixed(4)})`;
  ctx.fill(dots);
}

// ============================================================ Pass 2: Parallax Gold Dust Motes
function drawMotes(ctx: any, c: CamState, t: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  const [px, py] = CAM.poster_center;
  for (const m of MOTES) {
    const zl = 1 + (c.z - 1) * m.d;
    const lx = lerp(px, c.cx, m.d);
    const ly = lerp(py, c.cy, m.d);
    const wx = m.x + 12 * Math.sin(t * 0.37 + m.ph);
    const wy = m.y - t * m.sp + 6 * Math.sin(t * 0.61 + m.ph * 1.7);
    const sx = W / 2 + (wx - lx) * zl;
    const sy = H / 2 + (wy - ly) * zl;
    if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
    const r = m.s * (0.7 + 0.8 * m.d) * Math.sqrt(zl) * (m.d > 1.1 ? 3.2 : 1.6);
    const a = m.a * (m.d > 1.1 ? 0.55 : 1) * (0.8 + 0.2 * Math.sin(t * 1.3 + m.ph)) * 1.15;
    glowAt(ctx, sx, sy, r, a, "226,196,138");
  }
}

// ============================================================ Pass 3: Brushed-Gold Coin Swell & Bevel
function drawFill(ctx: any, c: CamState, t: number): number {
  if (t < FILL.start) return 0;
  const u = clamp((t - FILL.start) / FILL.swell);
  const e = easeSwell(u);
  const ri = Math.max(0, MR * (1 - Math.min(1, e)));
  const OV = CUES.overshoot;
  const ov = t < OV[1] ? smooth(OV[0], OV[1], t) : 1 - smooth(OV[1], OV[2], t);
  const ro = MR + 1.5 / c.z + MR * 0.04 * ov;

  // Soft golden halo bloom behind the coin (replaces screen blur(28px) & blur(80px))
  {
    const [sx, sy] = toScreen(c, MCX, MCY);
    const rScr = ro * c.z;
    const fb = 0.1 + 0.36 * Math.exp(-(((t - FILL.start - 0.033) / 0.11) ** 2));
    const fbWide = 0.3 * Math.exp(-(((t - FILL.start - 0.05) / 0.2) ** 2));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (fbWide > 0.005) {
      glowAt(ctx, sx, sy, rScr + 120, fbWide * 0.55, "233,200,130");
    }
    glowAt(ctx, sx, sy, rScr + 44, clamp(fb) * 0.45, "240,214,155");
  }

  ctx.save();
  applyCam(ctx, c);

  // Geometric exact replacement for destination-out (carved doorway) + source-atop (annulus)
  // Clip 1: everything outside the arched doorway (evenodd)
  const doorMask = new Path2D();
  doorMask.rect(680, 80, 500, 500);
  addDoorSubpath(doorMask, true);
  ctx.clip(doorMask, "evenodd");

  // Clip 2: outer coin circle minus inner un-filled hole (evenodd)
  const annulus = new Path2D();
  annulus.arc(MCX, MCY, ro, 0, Math.PI * 2, false);
  if (ri > 0.3) {
    annulus.moveTo(MCX + ri, MCY);
    annulus.arc(MCX, MCY, ri, 0, Math.PI * 2, true);
  }
  ctx.save();
  ctx.clip(annulus, "evenodd");

  // Base brushed-gold diagonal gradient
  const lgr = ctx.createLinearGradient(815, 205, 1035, 455);
  lgr.addColorStop(0, "#F2E0AE");
  lgr.addColorStop(0.42, "#DDC284");
  lgr.addColorStop(0.7, "#CCAB6C");
  lgr.addColorStop(1, "#A8874E");
  ctx.fillStyle = lgr;
  ctx.fillRect(MCX - ro - 2, MCY - ro - 2, (ro + 2) * 2, (ro + 2) * 2);

  // Molten inner rim leading the swell (remapped from [r0, r1] -> [0, r1])
  const ra = 1 - smooth(0.62, 1, u);
  if (ra > 0.01 && ri > 0.5) {
    const w6 = 6 / c.z;
    const r0 = Math.max(0, ri - 0.5);
    const r1 = ri + w6 + 22 / c.z;
    const remap = (at: number) => clamp((r0 + at * (r1 - r0)) / Math.max(r1, 1e-4), 0, 1);
    const k6 = w6 / (w6 + 22 / c.z);
    const rim = ctx.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, r1);
    rim.addColorStop(0, `rgba(255,246,220,${ra.toFixed(4)})`);
    rim.addColorStop(remap(0), `rgba(255,246,220,${ra.toFixed(4)})`);
    rim.addColorStop(remap(k6), `rgba(255,246,220,${(0.85 * ra).toFixed(4)})`);
    rim.addColorStop(remap(Math.min(0.99, k6 + 0.25)), `rgba(233,215,165,${(0.3 * ra).toFixed(4)})`);
    rim.addColorStop(1, "rgba(233,215,165,0)");
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(MCX, MCY, r1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Anisotropic struck-metal conic sheen (fractional center 0.5, 0.5)
  {
    const cg = ctx.createConicGradient(-Math.PI / 4 + 0.25 * smooth(8.0, 10, t), 0.5, 0.5);
    (
      [
        [0, 0.1],
        [0.12, 0],
        [0.37, -0.08],
        [0.5, 0.1],
        [0.62, 0],
        [0.87, -0.08],
        [1, 0.1],
      ] as [number, number][]
    ).forEach(([k, a]) => {
      cg.addColorStop(k, a >= 0 ? `rgba(255,248,230,${a})` : `rgba(60,40,15,${-a})`);
    });
    ctx.fillStyle = cg;
    ctx.fillRect(MCX - ro - 2, MCY - ro - 2, (ro + 2) * 2, (ro + 2) * 2);
  }

  // End sheen: narrow 18-degree glint band sweeping across the coin (9.20..9.96)
  const sh = clamp((t - 9.2) / 0.76);
  if (sh > 0 && sh < 1) {
    const sx = lerp(760, 1090, easeIO(sh));
    const hw2 = 20 / c.z;
    const sa = 0.35 * Math.sin(Math.PI * sh) ** 0.5;
    ctx.save();
    ctx.translate(sx, MCY);
    ctx.rotate(-0.314);
    const sgr = ctx.createLinearGradient(-hw2, 0, hw2, 0);
    sgr.addColorStop(0, "rgba(255,250,235,0)");
    sgr.addColorStop(0.5, `rgba(255,250,235,${sa.toFixed(4)})`);
    sgr.addColorStop(1, "rgba(255,250,235,0)");
    ctx.fillStyle = sgr;
    ctx.fillRect(-hw2, -220, hw2 * 2, 440);
    ctx.restore();
  }

  ctx.restore(); // pop annulus clip
  ctx.restore(); // pop doorway clip + cam

  // Directional bevel strokes on top
  const bev = smooth(FILL.start + 0.25, FILL.start + 0.55, t);
  if (bev > 0) {
    ctx.save();
    applyCam(ctx, c);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Lit top-left outer arc
    const gl = ctx.createLinearGradient(MCX - 95, MCY - 95, MCX + 60, MCY + 60);
    gl.addColorStop(0, `rgba(255,246,220,${(0.8 * bev).toFixed(4)})`);
    gl.addColorStop(0.55, `rgba(255,246,220,${(0.35 * bev).toFixed(4)})`);
    gl.addColorStop(1, "rgba(255,246,220,0)");
    ctx.lineWidth = 1.5 / c.z;
    ctx.strokeStyle = gl;
    ctx.beginPath();
    ctx.arc(MCX, MCY, ro - 0.75 / c.z, Math.PI * 0.86, Math.PI * 1.86);
    ctx.stroke();

    // Shaded bottom-right outer edge
    const gd = ctx.createLinearGradient(MCX + 95, MCY + 95, MCX - 60, MCY - 60);
    gd.addColorStop(0, `rgba(110,84,40,${(0.95 * bev).toFixed(4)})`);
    gd.addColorStop(0.6, `rgba(110,84,40,${(0.4 * bev).toFixed(4)})`);
    gd.addColorStop(1, "rgba(110,84,40,0)");
    ctx.lineWidth = 1 / c.z;
    ctx.strokeStyle = gd;
    ctx.beginPath();
    ctx.arc(MCX, MCY, ro - 0.5 / c.z, Math.PI * 1.86, Math.PI * 2.86);
    ctx.stroke();

    // Carved doorway inner bevel
    const g2 = ctx.createLinearGradient(873, 266, 977, 454);
    g2.addColorStop(0, `rgba(122,94,48,${(0.95 * bev).toFixed(4)})`);
    g2.addColorStop(0.55, `rgba(200,170,110,${(0.5 * bev).toFixed(4)})`);
    g2.addColorStop(1, `rgba(255,246,220,${(0.9 * bev).toFixed(4)})`);
    ctx.lineWidth = 1.2 / c.z;
    ctx.strokeStyle = g2;
    const dp = new Path2D();
    addDoorSubpath(dp, false);
    ctx.stroke(dp);

    ctx.restore();
  }

  // Echo ring leaving the coin edge
  const EC = CUES.echo;
  const eq = clamp((t - EC[0]) / (EC[1] - EC[0]));
  if (eq > 0 && eq < 1) {
    ctx.save();
    applyCam(ctx, c);
    ctx.lineWidth = 1 / c.z;
    ctx.strokeStyle = `rgba(240,222,176,${(0.75 * (1 - eq) ** 1.4).toFixed(4)})`;
    ctx.beginPath();
    ctx.arc(MCX, MCY, MR * (1 + 0.6 * (1 - (1 - eq) ** 2)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  return Math.max(u, 1e-3);
}

// ============================================================ Pass 4: The One Continuous Golden Line
interface LineChunk {
  i0: number;
  i1: number;
  isLast: boolean;
  r: number;
  g: number;
  bl: number;
  lw: number;
  pgs: number;
  taper: number;
  b: number;
}

function drawLine(ctx: any, c: CamState, t: number, sHead: number) {
  const iHead = idxAtS(sHead);
  if (iHead <= 0) return;
  const m = morphAt(t);
  const pu = clamp((t - PULSE.start) / (PULSE.end - PULSE.start));
  const sp = TOTAL * (1 - easePulse(pu));
  const pAmp = t > PULSE.start ? 0.9 * (1 - smooth(PULSE.end - 0.08, PULSE.end + 0.3, t)) : 0;
  const BR = CUES.breath;
  const bu = clamp((t - BR.start) / (BR.end - BR.start));
  const bp = TOTAL * easeIO(bu) * 1.04 - 60;
  const bAmp =
    0.55 * smooth(BR.start, BR.start + 0.12, t) * (1 - smooth(BR.end - 0.1, BR.end + 0.1, t));
  const logoW = 1 - smooth(FILL.start + 0.3, FILL.start + 0.6, t);
  const AN = CUES.anticip;
  const an = smooth(AN[0], AN[1], t);
  const anW = 1 - 0.5 * an * (1 - smooth(FILL.start, FILL.start + 0.1, t));
  const anH = an * (1 - smooth(FILL.start + 0.02, FILL.start + 0.25, t));
  const pf = smooth(CAM.poster_from + 0.1, CAM.poster_to - 0.1, t);
  const headPt = pointAtS(sHead, t);

  const chunks: LineChunk[] = [];
  for (let i0 = 0; i0 < iHead; i0 += CHUNK) {
    const i1 = Math.min(iHead, i0 + CHUNK);
    const im = (i0 + i1) >> 1;
    const age = t - TD[im];
    let b = FLOOR[im] + (1 - FLOOR[im]) * (1 - smooth(0.2, 1.5, age));
    if (t > PULSE.start) b = Math.max(b, lerp(FLOOR[im], 0.74, clamp((S[im] - sp) / 260)));
    const pgs = pAmp > 0 ? pAmp * Math.exp(-(((S[im] - sp) / 300) ** 2)) : 0;
    b += pgs;
    if (bAmp > 0) b += bAmp * Math.exp(-(((S[im] - bp) / 240) ** 2));

    let w = 1;
    if (LOGO.has(PIECES[P[im]].n)) {
      w = logoW * anW;
      if (w <= 0.01) continue;
      b = Math.max(b, 1 + 0.6 * anH);
    }

    const taper0 = smooth(0, 130, S[im]);
    const taper = taper0 * (P[im] === 0 ? lerp(1, smooth(185, 268, X[im]), pf) : 1);
    if (taper <= 0.005) continue;

    const col = lineColor(b);
    const r = lerp(NAVY[0], col[0], taper);
    const g = lerp(NAVY[1], col[1], taper);
    const bl = lerp(NAVY[2], col[2], taper);
    const lw = (LW / c.z) * w * (0.35 + 0.65 * taper0);
    chunks.push({ i0, i1, isLast: i1 === iHead, r, g, bl, lw, pgs, taper, b });
  }

  ctx.save();
  applyCam(ctx, c);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const strokeChunk = (ch: LineChunk) => {
    ctx.beginPath();
    ctx.moveTo(PX(ch.i0, m), PY(ch.i0, m));
    for (let i = ch.i0 + 1; i <= ch.i1; i++) ctx.lineTo(PX(i, m), PY(i, m));
    if (ch.isLast) ctx.lineTo(headPt[0], headPt[1]);
    ctx.stroke();
  };

  // Draw the two translucent golden bloom passes as ONE continuous polyline
  // (eliminating round-cap double-blend beads at every chunk boundary).
  const strokeFull = (maxLw: number) => {
    ctx.beginPath();
    ctx.moveTo(PX(0, m), PY(0, m));
    for (let i = 1; i <= iHead; i++) ctx.lineTo(PX(i, m), PY(i, m));
    ctx.lineTo(headPt[0], headPt[1]);
    ctx.lineWidth = maxLw;
    ctx.stroke();
  };
  const baseLw = LW / c.z;
  // Wide soft glow pass
  ctx.strokeStyle = "rgba(224,190,124,0.065)";
  strokeFull(baseLw + 11 / c.z);
  // Tight golden halo pass
  ctx.strokeStyle = "rgba(232,198,132,0.16)";
  strokeFull(baseLw + 4.2 / c.z);
  // True-colour crisp core pass (opaque -> zero cap double-blend)
  for (const ch of chunks) {
    ctx.lineWidth = ch.lw;
    ctx.strokeStyle = `rgb(${ch.r | 0},${ch.g | 0},${ch.bl | 0})`;
    strokeChunk(ch);
  }
  // Hot travelling reverse light pulse glow
  if (t > PULSE.start && t < PULSE.end + 0.4) {
    for (const ch of chunks) {
      if (ch.pgs <= 0.03) continue;
      const pa = (0.38 * ch.pgs) / 0.9 * ch.taper;
      ctx.lineWidth = 10 / c.z;
      ctx.strokeStyle = `rgba(255,246,220,${(pa * 0.4).toFixed(4)})`;
      strokeChunk(ch);
      ctx.lineWidth = 5.5 / c.z;
      ctx.strokeStyle = `rgba(255,246,220,${pa.toFixed(4)})`;
      strokeChunk(ch);
    }
  }

  ctx.restore();
}

// ============================================================ Pass 5: Glowing Pen Nib
function drawTip(ctx: any, c: CamState, t: number) {
  const vis = 1 - smooth(CUES.tip_fade[0], CUES.tip_fade[1], t);
  if (vis <= 0) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  const p = tipAt(t);
  const [sx, sy] = toScreen(c, p[0], p[1]);
  const holds = CUES.holds as [number, number, string][];
  const hp = holds.reduce((a, h) => a + Math.exp(-(((t - h[0] - 0.02) / 0.06) ** 2)), 0);
  const fl = (1 + 0.05 * Math.sin(t * 29.0) + 0.04 * Math.sin(t * 13.7)) * (1 + 0.3 * hp);
  const bead = Math.exp(-(((t - CUES.hook.brake) / 0.045) ** 2));
  const ig = Math.exp(-t / 0.1);
  const cf = Math.exp(-(((t - FILL.start) / 0.06) ** 2));

  glowAt(ctx, sx, sy, 40, 0.3 * ig + 0.35 * cf, "232,200,138");
  glowAt(ctx, sx, sy, 56 * fl, 0.12 * vis, "214,178,112");

  const q = tipAt(t - 1 / 120);
  const [qx, qy] = toScreen(c, q[0], q[1]);
  const ns = Math.min(8, Math.max(1, Math.ceil(Math.hypot(sx - qx, sy - qy) / 5)));
  for (let j = 0; j < ns; j++) {
    const f2 = j / ns;
    const x = lerp(sx, qx, f2);
    const y = lerp(sy, qy, f2);
    const wj = (ns > 1 ? 1.6 / ns : 1) * (1 - 0.5 * f2);
    glowAt(ctx, x, y, 15 * fl, 0.36 * vis * wj, "238,210,150");
    glowAt(
      ctx,
      x,
      y,
      3.4 * (j === 0 ? 1 + 0.6 * bead : 1),
      0.95 * vis * (j === 0 ? 1 : wj * 0.6),
      "255,250,236"
    );
  }
}

// ============================================================ Pass 6: Wordmark & Hairline Sign-Off
function drawText(ctx: any, c: CamState, t: number) {
  if (t < WM.start) return;
  ctx.save();
  applyCam(ctx, c);

  const word = "ATELIER LINEA";
  const size = 50;
  const track = 0.46;
  ctx.font = `500 ${size}px Georgia`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "start";
  const chars = [...word];
  const ws = chars.map((ch) => ctx.measureText(ch).width);
  const fin = ws.reduce((a, b) => a + b, 0) + track * size * (chars.length - 1);
  const cx = 925;
  const y = 868;
  const mid = (chars.length - 1) / 2;
  let x = cx - fin / 2;
  chars.forEach((ch, i) => {
    const d = Math.abs(i - mid);
    const u = clamp((t - WM.start - d * WM.stagger) / WM.dur);
    const e = easeOut(u);
    const spread = (1 - e) * 0.22 * size * (i - mid);
    const alpha = clamp(smooth(0, 0.8, u) * 0.95, 0, 1);
    if (alpha > 0.005) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#E9D7A5";
      ctx.fillText(ch, x + spread, y + (1 - e) * 6);
    }
    x += ws[i] + track * size;
  });

  const tu = clamp((t - WM.tagline) / 0.9);
  const te = easeOut(tu);
  if (tu > 0) {
    const tag = "始于一线";
    const ts = 26;
    const tt = 0.5;
    const ty = y + 36 + ts;
    ctx.font = `300 ${ts}px sans-serif`;
    const tagChars = [...tag];
    const tw = tagChars.map((ch) => ctx.measureText(ch).width);
    const tf = tw.reduce((a, b) => a + b, 0) + tt * ts * (tagChars.length - 1);
    let tx = cx - tf / 2;
    ctx.globalAlpha = clamp(te * 0.9, 0, 1);
    ctx.fillStyle = "#E9D7A5";
    tagChars.forEach((ch, i) => {
      ctx.fillText(ch, tx, ty + (1 - te) * 4);
      tx += tw[i] + tt * ts;
    });

    // Two 1px hairline sign-off rules drawn outward from tagline
    const ru = easeIO(clamp((t - CUES.rules[0]) / (CUES.rules[1] - CUES.rules[0])));
    const hl = 24 * ru;
    const ry = ty - 9.5;
    const gap = 1.2 * ts;
    if (hl > 0.1) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = "#E9D7A5";
      const rh = 1 / c.z;
      ctx.fillRect(cx - tf / 2 - gap - hl, ry - rh / 2, hl, rh);
      ctx.fillRect(cx + tf / 2 + gap, ry - rh / 2, hl, rh);
    }

    const gv =
      smooth(CUES.rules[0] - 0.08, CUES.rules[0] + 0.02, t) *
      (1 - smooth(CUES.rules[1] - 0.05, CUES.rules[1] + 0.15, t));
    if (gv > 0.005) {
      ctx.globalAlpha = 1;
      const a = toScreen(c, cx - tf / 2 - gap - hl, ry);
      const b = toScreen(c, cx + tf / 2 + gap + hl, ry);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const [sx, sy] of [a, b]) {
        glowAt(ctx, sx, sy, 12, 0.35 * gv, "240,214,160");
        glowAt(ctx, sx, sy, 2.5, 0.9 * gv, "255,250,236");
      }
    }
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

// ============================================================ Pass 7: Vignette & Deterministic Grain
function drawFinish(ctx: any, t: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  // Remap r0 = H * 0.35 into [0, r1 = W * 0.66] with fractional center (0.5, 0.5)
  const r0 = H * 0.35;
  const r1 = W * 0.66;
  const k0 = r0 / r1;
  const vg = ctx.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, r1);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(k0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // Lightweight deterministic fine grain speckle (batched into 2 paths: warm & dark)
  const f = Math.floor(t * FPS + 1e-4);
  const r = mulberry(f * 7919 + 13);
  const light = new Path2D();
  const dark = new Path2D();
  for (let i = 0; i < 180; i++) {
    const gx = r() * W;
    const gy = r() * H;
    const sz = 1 + r() * 1.4;
    if (i & 1) light.rect(gx, gy, sz, sz);
    else dark.rect(gx, gy, sz, sz);
  }
  ctx.fillStyle = "rgba(255,248,230,0.025)";
  ctx.fill(light);
  ctx.fillStyle = "rgba(0,0,0,0.04)";
  ctx.fill(dark);
}

// ============================================================ Main Entry Point
export function renderFilm(ctx: any, t: number, _frame: number) {
  const c = camera(t);
  const sHead = headS(clamp(t, 0, T_END));

  drawBackground(ctx, c, t);
  drawMotes(ctx, c, t);

  // Inhale darkening inside the gold ring right before fill
  const inh =
    smooth(CUES.anticip[0], CUES.anticip[1], t) *
    (1 - smooth(FILL.start + FILL.swell - 0.05, FILL.start + FILL.swell + 0.1, t));
  if (inh > 0.005) {
    ctx.save();
    applyCam(ctx, c);
    ctx.fillStyle = `rgba(2,4,9,${(0.14 * inh).toFixed(4)})`;
    ctx.beginPath();
    ctx.arc(MCX, MCY, MR - 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawFill(ctx, c, t);
  drawLine(ctx, c, t, sHead);
  drawTip(ctx, c, t);
  drawText(ctx, c, t);
  drawFinish(ctx, t);
}
