import { PI, DEG, FONT_CJK, FONT_LATIN, clamp, lerp, E, springDamped, rnd, popOut } from "./helpers";

export interface HZChar {
  ch: string;
  x: number;
  y: number;
  size?: number;
  rot?: number;
  t0?: number;
  drop?: number;
  r0?: number;
  ph?: number;
  bob?: number;
  fill?: string;
  fillTop?: string;
  fillBottom?: string;
}

export interface HZSpec {
  font?: string;
  weight?: number;
  size: number;
  white?: number;
  whiteColor?: string;
  outer?: number;
  outerColor?: string;
  ext?: number;
  extX?: number;
  extColor?: string;
  gloss?: number;
  skew?: number;
  soft?: boolean;
  shadowColor?: string;
  anchor?: "center" | "left";
  fill: string;
  fillTop?: string;
  fillBottom?: string;
  chars: HZChar[];
}

export interface CharDriveOpts {
  z?: number;
  w?: number;
  drop?: number;
  r0?: number;
  wf?: number;
  wig?: number;
  bob?: number;
  breath?: number;
  t1?: number;
  from?: number;
  until?: number;
}

export function charXf(t: number, c: HZChar, o: CharDriveOpts = {}) {
  const t0 = c.t0 ?? 0;
  const u = t - t0;
  if (u < 0) return null;
  let s = springDamped(u, o.z ?? 0.517, o.w ?? 22);
  let y = -(c.drop ?? o.drop ?? 0) * (1 - springDamped(u, 0.55, 20));
  let r = (c.r0 ?? o.r0 ?? 0) * (1 - springDamped(u, 0.45, 18));
  const hold = clamp((u - 0.22) / 0.35);
  const wf = o.wf ?? 1.15;
  const ph = c.ph ?? c.x * 0.013;
  r += hold * (o.wig ?? 1.8) * Math.sin(2 * PI * wf * t + ph);
  y += hold * (c.bob ?? o.bob ?? 3) * Math.sin(2 * PI * wf * t + ph + 1.9);
  s *= 1 + hold * (o.breath ?? 0.012) * Math.sin(2 * PI * wf * 2 * t + ph * 1.7);
  if (o.t1 != null && t >= o.t1) {
    const k = clamp((t - o.t1) / 0.17);
    if (k >= 1) return null;
    s *= k < 0.3 ? 1 + 0.12 * E.outQuad(k / 0.3) : 1.12 * (1 - E.inCubic((k - 0.3) / 0.7));
  }
  return { s, y, r };
}

// Multi-layer Chinese variety-show 花字 (extrude x2 -> outer stroke -> white stroke -> gradient fill + gloss)
export function drawHZChar(
  c: any,
  sp: HZSpec,
  ch: HZChar,
  x: number,
  y: number,
  rotDeg: number,
  sx: number,
  sy = sx
): void {
  if (Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4) return;
  const fs = ch.size || sp.size;
  const sc = fs / sp.size;
  const fam = sp.font || FONT_CJK;
  const weight = sp.weight || 900;
  const align = sp.anchor === "left" ? "left" : "center";
  const whiteW = (sp.white || 0) * 1.75 * sc;
  const outerW = ((sp.white || 0) + (sp.outer || 0)) * 1.85 * sc;

  c.save();
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(sx, sy);
  if (sp.skew) c.transform(1, 0, Math.tan(sp.skew * DEG), 1, 0, 0);

  c.font = `${weight} ${fs}px "${fam}"`;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.lineCap = "round";

  // 1. Extrude + soft drop shadow (compact GPU pass count)
  if (sp.ext && sp.extColor) {
    const ex = (sp.extX || 0) * sc;
    const ey = sp.ext * sc;
    c.strokeStyle = sp.extColor;
    c.fillStyle = sp.extColor;
    c.lineWidth = outerW;
    if (outerW > 0) c.strokeText(ch.ch, ex, ey);
    c.fillText(ch.ch, ex, ey);
    if (outerW > 0) c.strokeText(ch.ch, ex * 0.5, ey * 0.5);
  }

  // 2. Outer color stroke
  if (sp.outer && sp.outerColor) {
    c.strokeStyle = sp.outerColor;
    c.lineWidth = outerW;
    c.strokeText(ch.ch, 0, 0);
  }

  // 3. White inner stroke
  if (sp.white) {
    c.strokeStyle = sp.whiteColor || "#FFFFFF";
    c.lineWidth = whiteW;
    c.strokeText(ch.ch, 0, 0);
  }

  // 4. Main fill + single top-gloss highlight pass for large display 花字 (avoids GPU mask atlas pressure)
  const baseFill = ch.fill || sp.fill;
  const topFill = ch.fillTop || sp.fillTop;
  c.fillStyle = baseFill;
  c.fillText(ch.ch, 0, 0);

  if ((topFill || (sp.gloss && sp.gloss > 0)) && fs >= 140) {
    const clipW = fs * (ch.ch.length + 1.2);
    const clipX = align === "left" ? -fs * 0.3 : -clipW / 2;
    c.save();
    c.beginPath();
    c.rect(clipX, -fs * 0.6, clipW, fs * 0.45);
    c.clip();
    c.globalAlpha = topFill ? 0.55 : (sp.gloss || 0.4) * 0.38;
    c.fillStyle = topFill || "#FFFFFF";
    c.fillText(ch.ch, 0, 0);
    c.restore();
  }

  c.restore();
}

export function driveHZ(
  c: any,
  t: number,
  sp: HZSpec,
  o: CharDriveOpts = {},
  off: { x: number; y: number } = { x: 0, y: 0 }
): void {
  for (const ch of sp.chars) {
    const f = charXf(t, ch, o);
    if (!f || (o.until != null && t >= o.until) || (o.from != null && t < o.from)) continue;
    drawHZChar(c, sp, ch, ch.x + off.x, ch.y + f.y + off.y, (ch.rot || 0) + f.r, f.s);
  }
}

// ------------------------------------------------------------------ decorative vector stickers
export function drawSparkle(c: any, x: number, y: number, r: number, rotDeg: number, s: number): void {
  if (s <= 0.01) return;
  const drawStar = (rad: number) => {
    const k = rad * 0.16;
    c.beginPath();
    c.moveTo(0, -rad);
    c.quadraticCurveTo(k, -k, rad, 0);
    c.quadraticCurveTo(k, k, 0, rad);
    c.quadraticCurveTo(-k, k, -rad, 0);
    c.quadraticCurveTo(-k, -k, 0, -rad);
    c.closePath();
  };
  c.save();
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);
  // Crisp diamond halo (avoids rectangular cmdShadow box)
  c.save();
  c.globalAlpha = 0.35;
  drawStar(r * 1.28);
  c.fillStyle = "#FFE14D";
  c.fill();
  c.restore();

  drawStar(r);
  c.fillStyle = "#FFFFFF";
  c.fill();
  c.strokeStyle = "#FFD23F";
  c.lineWidth = 3.5;
  c.stroke();
  c.restore();
}

export function drawBurst(
  c: any,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  n: number,
  seed: number,
  rotDeg: number,
  s: number,
  fill: string,
  stroke: string,
  lw: number
): void {
  if (s <= 0.01) return;
  const R = rnd(seed);
  c.save();
  c.translate(cx, cy);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);
  c.beginPath();
  for (let i = 0; i < 2 * n; i++) {
    const a = (i / (2 * n)) * PI * 2 + (R() - 0.5) * 0.09;
    const out = i % 2 === 0;
    const k = out ? 1 + (R() - 0.45) * 0.26 : 0.7 + (R() - 0.5) * 0.07;
    const px = Math.cos(a) * rx * k;
    const py = Math.sin(a) * ry * k;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.lineJoin = "round";
  c.lineWidth = lw;
  c.strokeStyle = stroke;
  c.stroke();
  c.restore();
}

export function drawFocusLines(c: any, cx: number, cy: number, seed: number, alpha: number, n = 64): void {
  if (alpha <= 0.01) return;
  const R = rnd(seed);
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = "#FFFFFF";
  // Draw compact individual wedges clamped near the viewport so MyGo's GPU mask atlas never overflows
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + (R() - 0.5) * ((PI * 2) / n) * 0.85;
    const w = 0.0045 + R() * 0.012;
    const ri = 470 + R() * 220;
    const ca = Math.cos(a);
    const sa = Math.sin(a) * 1.18;
    // Clamp outer radius to slightly past screen boundary along this ray
    const tx = Math.abs(ca) > 1e-4 ? ((ca > 0 ? 1140 - cx : -60 - cx) / ca) : 2000;
    const ty = Math.abs(sa) > 1e-4 ? ((sa > 0 ? 1980 - cy : -60 - cy) / sa) : 2000;
    const ro = Math.min(1380, Math.max(ri + 120, Math.min(tx, ty)));
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * ri, cy + Math.sin(a) * ri * 1.18);
    c.lineTo(cx + Math.cos(a - w) * ro, cy + Math.sin(a - w) * ro * 1.18);
    c.lineTo(cx + Math.cos(a + w) * ro, cy + Math.sin(a + w) * ro * 1.18);
    c.closePath();
    c.fill();
  }
  c.restore();
}

export function drawSunburstRays(c: any, rotDeg: number): void {
  c.save();
  c.fillStyle = "#FFD23F";
  c.fillRect(-100, -100, 1280, 2120);

  // Draw 20 individual viewport-clamped pink wedges around (540, 760)
  // so every 360° ray renders cleanly without hitting gradient stop caps or giant mask bounds
  const cx = 540;
  const cy = 760;
  const n = 20;
  const rot = rotDeg * DEG;
  c.fillStyle = "#FF6FA5";
  const rayLen = (ang: number) => {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = Math.abs(ca) > 1e-4 ? (ca > 0 ? 1180 - cx : -100 - cx) / ca : 2200;
    const ty = Math.abs(sa) > 1e-4 ? (sa > 0 ? 2020 - cy : -100 - cy) / sa : 2200;
    return Math.min(1550, Math.max(400, Math.min(tx, ty)));
  };
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i / n) * PI * 2;
    const a1 = a0 + PI / n;
    const r0 = rayLen(a0);
    const r1 = rayLen(a1);
    const rM = Math.max(r0, r1) * 1.08;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(a0) * rM, cy + Math.sin(a0) * rM);
    c.lineTo(cx + Math.cos(a1) * rM, cy + Math.sin(a1) * rM);
    c.closePath();
    c.fill();
  }

  const rg = c.createRadialGradient(cx, cy, 0, cx, cy, 760);
  rg.addColorStop(0, "rgba(255,255,255,0.95)");
  rg.addColorStop(0.55, "rgba(255,246,192,0.35)");
  rg.addColorStop(1, "rgba(255,246,192,0)");
  c.fillStyle = rg;
  c.beginPath();
  c.arc(cx, cy, 760, 0, PI * 2);
  c.fill();
  c.restore();
}

export function drawSweatDrop(
  c: any,
  x: number,
  y: number,
  rotDeg: number,
  sx: number,
  sy: number,
  alpha: number
): void {
  if (alpha <= 0.01 || sx <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(sx, sy);
  c.beginPath();
  c.moveTo(0, -64);
  c.bezierCurveTo(9, -42, 36, -12, 36, 14);
  c.arc(0, 14, 36, 0, PI, false);
  c.bezierCurveTo(-36, -12, -9, -42, 0, -64);
  c.closePath();
  c.fillStyle = "#8EE8FF";
  c.fill();
  c.lineJoin = "round";
  c.lineWidth = 6;
  c.strokeStyle = "#1E2A78";
  c.stroke();
  c.save();
  c.translate(-12, 6);
  c.rotate(18 * DEG);
  c.beginPath();
  c.ellipse(0, 0, 7, 12, 0, 0, PI * 2);
  c.fillStyle = "#FFFFFF";
  c.fill();
  c.restore();
  c.restore();
}

export function drawPuffStroke(c: any, x: number, y: number, angDeg: number, s: number): void {
  if (s <= 0.01) return;
  c.save();
  c.translate(x, y);
  c.rotate(angDeg * DEG);
  c.scale(s, s);
  c.lineCap = "round";
  for (const [w, col] of [
    [24, "#FFFFFF"],
    [11, "#1A1030"],
  ] as [number, string][]) {
    c.strokeStyle = col;
    c.lineWidth = w;
    [-26, 0, 26].forEach((o, j) => {
      c.beginPath();
      c.moveTo(0, o);
      c.quadraticCurveTo(34, o * 1.25 - 6, j === 1 ? 74 : 56, o * 1.6);
      c.stroke();
    });
  }
  c.restore();
}

// ------------------------------------------------------------------ Solar battery charging gag (shot 1)
export function drawBattery(
  c: any,
  t: number,
  tBatt: number,
  chargeTimes: number[],
  off: { x: number; y: number }
): void {
  const u = t - tBatt;
  if (u < 0) return;
  const full = t - chargeTimes[2];
  let s = springDamped(u, 0.5, 22);
  let sy = s;
  if (full >= 0) {
    const w = Math.exp(-full * 9) * Math.sin(full * 40);
    s *= 1 + 0.13 * w;
    sy *= 1 - 0.13 * w;
  }

  c.save();
  c.translate(222 + off.x, 622 + 3 * Math.sin(2 * PI * 1.1 * t) + off.y);
  c.rotate((lerp(-16, -5, springDamped(u, 0.45, 18)) + 1.6 * Math.sin(2 * PI * 0.9 * t)) * DEG);
  c.scale(s, sy);

  // Drop shadow extrusion
  c.fillStyle = "#0E1440";
  c.beginPath();
  c.roundRect(-89, -37, 180, 92, 24);
  c.fill();
  c.beginPath();
  c.roundRect(91, -11, 22, 40, 7);
  c.fill();

  // Battery terminal & white body
  c.fillStyle = "#1E2A78";
  c.beginPath();
  c.roundRect(84, -20, 22, 40, 7);
  c.fill();

  c.fillStyle = "#FFFFFF";
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 9;
  c.beginPath();
  c.roundRect(-96, -46, 180, 92, 24);
  c.fill();
  c.stroke();

  // 3 charging green bars
  for (let j = 0; j < 3; j++) {
    const ub = t - chargeTimes[j];
    if (ub < 0) continue;
    const k = springDamped(ub, 0.5, 28);
    c.save();
    c.translate(-54 + j * 52, 29 - 29 * k);
    c.scale(1, Math.max(0.01, k));
    c.fillStyle = "#7BE35A";
    c.strokeStyle = "#1E2A78";
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(-21, -29, 42, 58, 10);
    c.fill();
    c.stroke();
    c.globalAlpha = 0.7;
    c.fillStyle = "#FFFFFF";
    c.beginPath();
    c.roundRect(-13, -21, 9, 28, 4.5);
    c.fill();
    c.restore();
  }

  // Lightning bolt
  c.save();
  c.translate(-92, -40);
  c.rotate((-14 + 8 * Math.sin(2 * PI * 2.2 * t)) * DEG);
  const bs = 0.9 + 0.1 * Math.sin(2 * PI * 4.4 * t);
  c.scale(bs, bs);
  c.beginPath();
  c.moveTo(10, -44);
  c.lineTo(-24, 6);
  c.lineTo(-3, 6);
  c.lineTo(-13, 44);
  c.lineTo(24, -8);
  c.lineTo(3, -8);
  c.closePath();
  c.fillStyle = "#FFE14D";
  c.fill();
  c.lineJoin = "round";
  c.lineWidth = 7;
  c.strokeStyle = "#1E2A78";
  c.stroke();
  c.restore();

  // Full charge sparks
  if (full >= 0) {
    const fs = springDamped(full, 0.45, 26);
    c.save();
    c.scale(fs, fs);
    c.strokeStyle = "#1E2A78";
    c.lineWidth = 9;
    c.lineCap = "round";
    for (const [x0, y0, x1, y1] of [
      [112, -62, 136, -92],
      [128, -34, 164, -46],
      [78, -76, 82, -110],
    ]) {
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}

// ------------------------------------------------------------------ Guest tag (本期嘉宾 / 警长 / 发量担当)
export function drawGuestTag(c: any, t: number, tagCues: number[], warnT: number, tagOut: number): void {
  if (t < tagCues[0] || t >= tagOut + 0.2) return;
  const FR = 1 / 30;
  const fl = t >= warnT ? E.outBack(clamp((t - warnT) / (4 * FR))) : 0;
  const ud = t - warnT - 4 * FR;
  const sw = ud > 0 ? 6 * Math.exp(-ud * 5) * Math.sin(ud * 17) : 0;
  const out = t >= tagOut ? clamp((t - tagOut) / 0.17) : 0;
  const oS = out <= 0 ? 1 : out < 0.3 ? 1 + 0.12 * E.outQuad(out / 0.3) : 1.12 * (1 - E.inCubic((out - 0.3) / 0.7));

  c.save();
  c.translate(0, -60 * fl);
  c.translate(110, 1180);
  c.rotate((-12 * fl + sw) * DEG);
  c.translate(-110, -1180);

  // Pink pill: 本期嘉宾
  const u0 = t - tagCues[0];
  const ps = springDamped(u0, 0.5, 22) * oS;
  if (ps > 0.01) {
    c.save();
    c.translate(215 - 260 * (1 - springDamped(u0, 0.62, 20)), 1085 + 2 * Math.sin(2 * PI * 1.1 * t + 0.5));
    c.rotate((-4 + 1.5 * Math.sin(2 * PI * 0.9 * t)) * DEG);
    c.scale(ps, ps);
    c.fillStyle = "#0E1440";
    c.beginPath();
    c.roundRect(-118, -26, 250, 70, 35);
    c.fill();
    c.fillStyle = "#FF3D7F";
    c.strokeStyle = "#1E2A78";
    c.lineWidth = 7;
    c.beginPath();
    c.roundRect(-125, -35, 250, 70, 35);
    c.fill();
    c.stroke();
    c.fillStyle = "#FFFFFF";
    c.font = `700 40px "${FONT_CJK}"`;
    c.letterSpacing = "6px";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("本期嘉宾", 0, 2);
    c.restore();
  }

  // Cyan hanazi name: 警长
  const tagNameSpec: HZSpec = {
    font: FONT_CJK,
    weight: 900,
    size: 164,
    white: 12,
    outer: 11,
    outerColor: "#1E2A78",
    ext: 14,
    extColor: "#0E1440",
    gloss: 0.5,
    fill: "#2CCBF2",
    fillTop: "#7FE3FF",
    fillBottom: "#1E8FE0",
    chars: [
      { ch: "警", x: 178, y: 1214, rot: -4, t0: tagCues[1], drop: 60, r0: -14 },
      { ch: "长", x: 342, y: 1206, rot: 4, t0: tagCues[2], drop: 60, r0: 14 },
    ],
  };
  driveHZ(c, t, tagNameSpec, { wig: 2, bob: 3, t1: tagOut + FR });

  // Yellow zigzag ribbon: 发量担当
  const ur = t - tagCues[3];
  if (ur >= 0) {
    const k = ur < 0.1 ? lerp(1.7, 1, E.inQuad(ur / 0.1)) : 1 - 0.06 * Math.exp(-(ur - 0.1) * 16) * Math.cos((ur - 0.1) * 44);
    const rs = k * oS;
    if (rs > 0.01) {
      c.save();
      c.globalAlpha = clamp(ur / 0.05);
      c.translate(330, 1322);
      c.rotate((-6 - (ur < 0.1 ? 8 * (1 - ur / 0.1) : 0) + Math.sin(2 * PI * 0.8 * t)) * DEG);
      c.scale(rs, rs);
      const drawRib = (dx: number, dy: number) => {
        c.beginPath();
        const pts: [number, number][] = [
          [-150, -30], [150, -30], [138, -18], [150, -6], [138, 6], [150, 18], [150, 30],
          [-150, 30], [-138, 18], [-150, 6], [-138, -6], [-150, -18],
        ];
        pts.forEach(([px, py], i) => (i ? c.lineTo(px + dx, py + dy) : c.moveTo(px + dx, py + dy)));
        c.closePath();
      };
      drawRib(6, 8);
      c.fillStyle = "#0E1440";
      c.fill();
      drawRib(0, 0);
      c.fillStyle = "#FFE14D";
      c.fill();
      c.lineJoin = "round";
      c.lineWidth = 5;
      c.strokeStyle = "#1E2A78";
      c.stroke();
      c.fillStyle = "#1E2A78";
      c.font = `700 44px "${FONT_CJK}"`;
      c.letterSpacing = "4px";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("发量担当", 0, 2);
      c.restore();
    }
  }
  c.restore();
}

// ------------------------------------------------------------------ Hazard warning banner (前方高能)
export function drawWarnBanner(c: any, x: number, y: number, rotDeg: number, s: number, blink: number): void {
  if (s <= 0.01) return;
  c.save();
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);

  c.fillStyle = "#1A1030";
  c.beginPath();
  c.roundRect(-420, -92, 840, 184, 26);
  c.fill();

  c.fillStyle = "#FF2E4D";
  c.beginPath();
  c.roundRect(-408, -80, 816, 160, 18);
  c.fill();

  // Hazard yellow stripes clipped to inner rect
  c.save();
  c.beginPath();
  c.roundRect(-408, -80, 816, 160, 18);
  c.clip();
  c.fillStyle = "#FFE14D";
  for (let i = -12; i < 14; i++) {
    const bx = i * 64;
    c.beginPath();
    c.moveTo(bx, -80);
    c.lineTo(bx + 32, -80);
    c.lineTo(bx + 6, -58);
    c.lineTo(bx - 26, -58);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(bx, 58);
    c.lineTo(bx + 32, 58);
    c.lineTo(bx + 6, 80);
    c.lineTo(bx - 26, 80);
    c.closePath();
    c.fill();
  }
  c.restore();

  if (blink > 0) {
    c.save();
    c.globalAlpha = blink;
    c.fillStyle = "#FFFFFF";
    c.beginPath();
    c.roundRect(-408, -80, 816, 160, 18);
    c.fill();
    c.restore();
  }

  // Left & right yellow warning triangles
  for (const tx of [-330, 330]) {
    c.save();
    c.translate(tx, 0);
    c.beginPath();
    c.moveTo(0, -44);
    c.lineTo(42, 32);
    c.lineTo(-42, 32);
    c.closePath();
    c.fillStyle = "#FFE14D";
    c.fill();
    c.lineJoin = "round";
    c.lineWidth = 7;
    c.strokeStyle = "#1A1030";
    c.stroke();
    c.fillStyle = "#1A1030";
    c.beginPath();
    c.roundRect(-5, -18, 10, 30, 4);
    c.fill();
    c.beginPath();
    c.arc(0, 22, 5.5, 0, PI * 2);
    c.fill();
    c.restore();
  }

  // 前方高能
  const warnSpec: HZSpec = {
    font: FONT_CJK,
    weight: 900,
    size: 112,
    white: 0,
    outer: 7,
    outerColor: "#1A1030",
    ext: 7,
    extColor: "#1A1030",
    soft: false,
    fill: "#FFE14D",
    chars: [..."前方高能"].map((ch, i) => ({ ch, x: -168 + i * 112, y: -2 })),
  };
  for (const ch of warnSpec.chars) {
    drawHZChar(c, warnSpec, ch, ch.x, ch.y, 0, 1);
  }
  c.restore();
}

// ------------------------------------------------------------------ 发量检测 Hair Volume Meter
export function drawHairMeter(
  c: any,
  x: number,
  y: number,
  rotDeg: number,
  s: number,
  alpha: number,
  needleDeg: number
): void {
  if (s <= 0.01 || alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);

  c.save();
  c.globalAlpha = alpha * 0.6;
  c.fillStyle = "#1E2A78";
  c.beginPath();
  c.roundRect(-161, -101, 340, 214, 30);
  c.fill();
  c.restore();

  c.fillStyle = "#FFFFFF";
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 8;
  c.beginPath();
  c.roundRect(-170, -112, 340, 214, 30);
  c.fill();
  c.stroke();

  // Green / yellow / red arcs
  for (const [col, a0, a1] of [
    ["#7BE35A", 1, 1.36],
    ["#FFE14D", 1.36, 1.7],
    ["#FF2E4D", 1.7, 2],
  ] as [string, number, number][]) {
    c.beginPath();
    c.arc(0, 58, 100, a0 * PI, a1 * PI, false);
    c.strokeStyle = col;
    c.lineWidth = 34;
    c.lineCap = "butt";
    c.stroke();
  }

  c.beginPath();
  c.arc(0, 58, 119, PI, 2 * PI, false);
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 6;
  c.lineCap = "round";
  c.stroke();

  for (let i = 0; i <= 10; i++) {
    const a = PI * (1 + i / 10);
    const r2 = i % 5 ? 76 : 82;
    c.beginPath();
    c.moveTo(Math.cos(a) * 64, 58 + Math.sin(a) * 64);
    c.lineTo(Math.cos(a) * r2, 58 + Math.sin(a) * r2);
    c.strokeStyle = "#1E2A78";
    c.lineWidth = i % 5 ? 4 : 6;
    c.lineCap = "round";
    c.stroke();
  }

  c.font = `700 26px "${FONT_CJK}"`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#1E2A78";
  c.fillText("正常", -100, 84);
  c.fillStyle = "#E8283C";
  c.fillText("爆表", 100, 84);

  // Whipping needle
  c.save();
  c.translate(0, 58);
  c.rotate(needleDeg * DEG);
  c.beginPath();
  c.moveTo(-11, 0);
  c.lineTo(0, -104);
  c.lineTo(11, 0);
  c.closePath();
  c.fillStyle = "#1A1030";
  c.fill();
  c.lineJoin = "round";
  c.lineWidth = 4;
  c.strokeStyle = "#1A1030";
  c.stroke();
  c.restore();

  // Center pivot
  c.beginPath();
  c.arc(0, 58, 17, 0, PI * 2);
  c.fillStyle = "#FF3D7F";
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = "#1A1030";
  c.stroke();

  // Header pill: 发量检测
  c.save();
  c.translate(-58, -118);
  c.rotate(-4 * DEG);
  c.fillStyle = "#FF3D7F";
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 6;
  c.beginPath();
  c.roundRect(-112, -30, 224, 62, 31);
  c.fill();
  c.stroke();
  c.fillStyle = "#FFFFFF";
  c.font = `700 40px "${FONT_CJK}"`;
  c.letterSpacing = "4px";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("发量检测", 0, 2);
  c.restore();

  c.restore();
}

// ------------------------------------------------------------------ 猫主子认证 Red Stamp
function drawArcText(
  c: any,
  text: string,
  radius: number,
  centerAngle: number,
  spanRad: number,
  flipBottom = false
): void {
  const chars = Array.from(text);
  const n = chars.length;
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) - 0.5 : 0;
    const ang = flipBottom ? centerAngle - u * spanRad : centerAngle + u * spanRad;
    c.save();
    c.rotate(ang);
    c.translate(0, -radius);
    if (flipBottom) c.rotate(PI);
    c.fillText(chars[i], 0, 0);
    c.restore();
  }
}

export function drawCertStamp(c: any, x: number, y: number, rotDeg: number, s: number, alpha: number): void {
  if (s <= 0.01 || alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);

  // Slightly rough outer seal circle
  const R = rnd(404);
  c.beginPath();
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * PI * 2;
    const rr = 150 + (R() - 0.5) * 4.5;
    if (i === 0) c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
  c.fillStyle = "#E8283C";
  c.fill();

  c.strokeStyle = "#FFFFFF";
  c.lineWidth = 5;
  c.beginPath();
  c.arc(0, 0, 131, 0, PI * 2);
  c.stroke();

  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 94, 0, PI * 2);
  c.stroke();

  // Curved arc labels
  c.fillStyle = "#FFFFFF";
  c.font = `400 26px "${FONT_LATIN}"`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  drawArcText(c, "MIAOWU DIARY", 112, 0, 1.85, false);
  drawArcText(c, "★ OFFICIAL ★", 112, PI, 1.85, true);

  // Center Chinese stamp text
  c.font = `900 56px "${FONT_CJK}"`;
  c.fillText("猫主子", 0, -24);
  c.font = `900 68px "${FONT_CJK}"`;
  c.letterSpacing = "8px";
  c.fillText("认证", 0, 40);

  // Subtle rubber stamp grunge speckles
  const Rg = rnd(909);
  c.fillStyle = "rgba(255,255,255,0.22)";
  for (let i = 0; i < 42; i++) {
    const a = Rg() * PI * 2;
    const d = Math.sqrt(Rg()) * 144;
    c.beginPath();
    c.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5 + Rg() * 3.2, 0, PI * 2);
    c.fill();
  }

  c.restore();
}

// ------------------------------------------------------------------ Persistent Program Badge (喵呜日记 EP.07)
export function drawBadgeOnce(c: any, x: number, y: number, rotDeg: number, s: number, alpha = 1): void {
  if (s <= 0.01 || alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  c.rotate(rotDeg * DEG);
  c.scale(s, s);

  // Cat ears
  c.fillStyle = "#FFE14D";
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 7;
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(24, 18);
  c.lineTo(44, -16);
  c.lineTo(66, 18);
  c.closePath();
  c.fill();
  c.stroke();

  c.beginPath();
  c.moveTo(170, 18);
  c.lineTo(192, -16);
  c.lineTo(212, 18);
  c.closePath();
  c.fill();
  c.stroke();

  // Main yellow rounded box
  c.beginPath();
  c.roundRect(0, 8, 236, 86, 30);
  c.fill();
  c.stroke();

  c.fillStyle = "#1E2A78";
  c.font = `900 48px "${FONT_CJK}"`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("喵呜日记", 118, 53);

  // Pink tilted EP.07 tag
  c.save();
  c.translate(250, 34);
  c.rotate(8 * DEG);
  c.fillStyle = "#FF3D7F";
  c.strokeStyle = "#1E2A78";
  c.lineWidth = 6;
  c.beginPath();
  c.roundRect(0, 0, 108, 50, 14);
  c.fill();
  c.stroke();
  c.fillStyle = "#FFFFFF";
  c.font = `400 30px "${FONT_LATIN}"`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("EP.07", 54, 27);
  c.restore();

  c.restore();
}
