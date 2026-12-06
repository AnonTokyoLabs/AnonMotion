import type { ImageHandle } from "@anonmotion/core";
import { PI, DEG, clamp, lerp } from "./layout";

export interface CollageImages {
  p_lid: ImageHandle;
  p_jaw: ImageHandle;
  p_face: ImageHandle;
  space_wedge: ImageHandle;
  earth: ImageHandle;
  bird_hawk: ImageHandle;
  rose_purple: ImageHandle;
  rose_centi: ImageHandle;
  bfly_a: ImageHandle;
  bfly_b: ImageHandle;
  rocket: ImageHandle;
  flame0: ImageHandle;
  flame1: ImageHandle;
  news_a: ImageHandle;
  news_b: ImageHandle;
  manicule: ImageHandle;
  kraft: ImageHandle;
  red: ImageHandle;
}

// Windows-safe display fonts with CJK support
export const FONT_DISPLAY = "Impact";
export const FONT_CONDENSED = "Impact";
export const FONT_CJK_HEI = "Microsoft YaHei";
export const FONT_CJK_SERIF = "SimSun";
export const FONT_MONO = "Consolas";

export const eOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
export const eIO = (x: number) => {
  const c = clamp(x);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};

export function hash(a: number, b = 0): number {
  let h = (a * 374761393 + b * 668265263 + 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const K = (t: number) => Math.floor(t * 12 + 1e-4); // 12 fps step index
export const Q = (t: number) => K(t) / 12;                 // quantised time
export const Q6 = (t: number) => Math.floor(t * 6 + 1e-4) / 6; // 6 fps rostrum time
export const ks = (t: number, t0: number) => K(t) - Math.round(t0 * 12);

export function jit(id: number, t: number, amp = 2, fps = 12): [number, number, number] {
  const k = Math.floor(t * fps + 1e-4);
  return [
    (hash(id, k) * 2 - 1) * amp,
    (hash(id + 71, k) * 2 - 1) * amp,
    (hash(id + 913, k) * 2 - 1) * amp * 0.2 * DEG,
  ];
}

export interface SlapState {
  s: number;
  lift: number;
  k: number;
  sq?: number;
}

export function slap(t: number, t0: number, pre = 3): SlapState | null {
  const k = ks(t, t0);
  if (k < -pre) return null;
  if (k < 0) {
    const u = -k / pre;
    return { s: 1 + 0.38 * u * u + 0.05 * u, lift: u, k };
  }
  if (k === 0) return { s: 0.972, lift: 0, k, sq: 1 };
  if (k === 1) return { s: 1.01, lift: 0.03, k };
  return { s: 1, lift: 0, k };
}

export function shadow(_c: any, _lift = 0, _a = 0.36): void {
  // No-op: MyGo Canvas2D cmdShadow draws an axis-aligned bounding box.
  // Use drawShapeShadow() for exact-silhouette paper drop shadows instead.
}

export function noShadow(c: any): void {
  c.shadowColor = "transparent";
  c.shadowBlur = 0;
  c.shadowOffsetX = 0;
  c.shadowOffsetY = 0;
}

// True-silhouette soft multi-pass paper drop shadow (works accurately on circles, stars, torn edges & speech tails)
export function drawShapeShadow(
  c: any,
  buildPath: () => void,
  lift = 0,
  alpha = 0.34
): void {
  const ox = 3 + lift * 22;
  const oy = 5 + lift * 30;
  const a1 = (alpha * 0.55).toFixed(3);
  const a2 = (alpha * 0.48).toFixed(3);
  c.save();
  c.translate(ox + 2 + lift * 5, oy + 3 + lift * 6);
  buildPath();
  c.fillStyle = `rgba(34,20,8,${a1})`;
  c.fill();
  c.restore();

  c.save();
  c.translate(ox * 0.62, oy * 0.62);
  buildPath();
  c.fillStyle = `rgba(34,20,8,${a2})`;
  c.fill();
  c.restore();
}

export const boil = (moving: boolean) => (moving ? { amp: 2, fps: 12 } : { amp: 1.1, fps: 6 });

export const bez = (a: number, b: number, c: number, u: number) =>
  (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;

export const i2c = (seed: number) => ["#E3CFAE", "#D2261C", "#F2ECDF"][seed % 3];

export interface PieceOpts {
  rot?: number;
  s?: number;
  sx?: number;
  sy?: number;
  ax?: number;
  ay?: number;
  lift?: number;
  id?: number;
  t?: number;
  amp?: number;
  fps?: number;
  alpha?: number;
  flip?: boolean;
  sh?: boolean;
  skx?: number;
}

export function piece(c: any, img: ImageHandle, x: number, y: number, o: PieceOpts = {}): void {
  const {
    rot = 0, s = 1, sx = 1, sy = 1, ax = 0.5, ay = 0.5,
    id = 1, t = 0, amp = 2, fps = 12, alpha = 1, flip = false, skx = 0,
  } = o;
  const [jx, jy, jr] = amp ? jit(id, t, amp, fps) : [0, 0, 0];
  c.save();
  c.translate(x + jx, y + jy);
  c.rotate(rot + jr);
  if (skx) c.transform(1, 0, skx, 1, 0, 0);
  c.scale(s * sx * (flip ? -1 : 1), s * sy);
  c.globalAlpha = alpha;
  c.drawImage(img, -img.width * ax, -img.height * ay);
  c.restore();
}

export function cutQuad(c: any, w: number, h: number, seed: number, j = 5): void {
  const p: [number, number][] = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
  c.beginPath();
  p.forEach(([x, y], i) => {
    const dx = (hash(seed, i) * 2 - 1) * j;
    const dy = (hash(seed + 5, i) * 2 - 1) * j;
    if (i) c.lineTo(x + dx, y + dy);
    else c.moveTo(x + dx, y + dy);
  });
  c.closePath();
}

export function tornStrip(c: any, w: number, h: number, seed: number, rough = 10): void {
  c.beginPath();
  c.moveTo(-w / 2, -h / 2);
  for (let i = 1; i <= 24; i++) c.lineTo(-w / 2 + (w * i) / 24, -h / 2 + (hash(seed, i) - 0.5) * 3);
  for (let i = 1; i <= 10; i++) c.lineTo(w / 2 + (hash(seed + 1, i) - 0.5) * rough * 2, -h / 2 + (h * i) / 10);
  for (let i = 1; i <= 24; i++) c.lineTo(w / 2 - (w * i) / 24, h / 2 + (hash(seed + 2, i) - 0.5) * 3);
  for (let i = 1; i < 10; i++) c.lineTo(-w / 2 + (hash(seed + 3, i) - 0.5) * rough * 2, h / 2 - (h * i) / 10);
  c.closePath();
}

// Clip to current path and fill with an image tiled across negative + positive local coords
export function fillWithImage(
  c: any,
  img: ImageHandle,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  overlayTint?: string
): void {
  c.save();
  c.clip();
  const iw = img.width || 512;
  const ih = img.height || 512;
  const x0 = Math.floor(minX / iw) * iw;
  const y0 = Math.floor(minY / ih) * ih;
  for (let ty = y0; ty < maxY; ty += ih) {
    for (let tx = x0; tx < maxX; tx += iw) {
      c.drawImage(img, tx, ty, iw, ih);
    }
  }
  if (overlayTint) {
    c.fillStyle = overlayTint;
    c.fillRect(minX - 20, minY - 20, maxX - minX + 40, maxY - minY + 40);
  }
  c.restore();
}

// Fill the current path using a named pattern ("red" | "news" | "kraft") or solid color
export function fillPaperBg(
  c: any,
  bg: string,
  imgs: CollageImages,
  w: number,
  h: number
): void {
  if (bg === "red") {
    fillWithImage(c, imgs.red, -w / 2 - 20, -h / 2 - 20, w / 2 + 20, h / 2 + 20);
  } else if (bg === "news") {
    fillWithImage(c, imgs.news_a, -w / 2 - 20, -h / 2 - 20, w / 2 + 20, h / 2 + 20, "rgba(236,229,214,0.58)");
  } else if (bg === "kraft") {
    fillWithImage(c, imgs.kraft, -w / 2 - 20, -h / 2 - 20, w / 2 + 20, h / 2 + 20);
  } else {
    c.fillStyle = bg;
    c.fill();
  }
}

export function flecks(c: any, pts: [number, number, number, number][], k: number, seed: number, n = 6): void {
  if (k < 0 || k > 1) return;
  c.save();
  noShadow(c);
  c.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const [px, py, dx, dy] = pts[i % pts.length];
    const a = Math.atan2(dy, dx) + (hash(seed, i) - 0.5) * 1.1;
    const d = (12 + hash(seed + 1, i) * 22) * (k + 1);
    const x = px + Math.cos(a) * d;
    const y = py + Math.sin(a) * d;
    c.globalAlpha = k ? 0.45 : 0.92;
    if (i % 3 === 2) {
      c.fillStyle = "rgba(30,20,10,0.85)";
      c.beginPath();
      c.arc(x, y, 2 + hash(seed + 2, i) * 2.5, 0, 2 * PI);
      c.fill();
    } else {
      const L = 10 + hash(seed + 3, i) * 14;
      const b = a + (hash(seed + 4, i) - 0.5) * 2.2;
      c.strokeStyle = "#F3EDDF";
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(
        x + Math.cos(b) * L * 0.6,
        y + Math.sin(b) * L * 0.6,
        x + Math.cos(a) * L,
        y + Math.sin(a) * L
      );
      c.stroke();
    }
  }
  c.restore();
}

export function puff(c: any, x: number, y: number, r: number, seed: number, tl: number): void {
  const [jx, jy] = jit(seed, tl, 1.2, 6);
  c.save();
  c.translate(x + jx, y + jy);
  const lobes: [number, number, number][] = [
    [0, 0, 1],
    [-0.62, 0.18, 0.7],
    [0.6, 0.22, 0.66],
    [0.05, -0.45, 0.62],
  ];
  const buildOuter = () => {
    c.beginPath();
    for (const [ox, oy, rr] of lobes) {
      c.moveTo(ox * r + rr * r + 6, oy * r);
      c.arc(ox * r, oy * r, rr * r + 6, 0, 2 * PI);
    }
  };
  drawShapeShadow(c, buildOuter, 0.15, 0.28);
  buildOuter();
  c.fillStyle = "#FBF7EE";
  c.fill();
  c.beginPath();
  for (const [ox, oy, rr] of lobes) {
    c.moveTo(ox * r + rr * r, oy * r);
    c.arc(ox * r, oy * r, rr * r, 0, 2 * PI);
  }
  c.fillStyle = "#DCD3C1";
  c.fill();
  c.restore();
}

export function brad(c: any, x: number, y: number): void {
  c.save();
  drawShapeShadow(c, () => { c.beginPath(); c.arc(x, y, 15, 0, 2 * PI); }, 0.05, 0.42);
  const g = c.createRadialGradient(x - 5, y - 6, 1, x, y, 16);
  g.addColorStop(0, "#FFE9A6");
  g.addColorStop(0.35, "#D6A945");
  g.addColorStop(1, "#7A5516");
  c.beginPath();
  c.arc(x, y, 15, 0, 2 * PI);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 1.6;
  c.strokeStyle = "rgba(60,38,8,0.9)";
  c.stroke();
  c.beginPath();
  c.arc(x, y, 9, 3.6, 5.2);
  c.strokeStyle = "rgba(255,245,210,0.8)";
  c.lineWidth = 2;
  c.stroke();
  c.restore();
}

export function scissors(c: any, x: number, y: number, rot: number, open: number, s = 1): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(s, s);
  for (const pass of [0, 1]) {
    for (const sgn of [-1, 1]) {
      c.save();
      c.rotate(sgn * open);
      c.beginPath();
      c.moveTo(-8, 0);
      c.lineTo(110, 0);
      c.lineTo(86, 5 * sgn);
      c.lineTo(30, 10 * sgn);
      c.lineTo(-8, 9 * sgn);
      c.closePath();
      c.lineWidth = pass ? 0 : 11;
      c.strokeStyle = "#F2ECDF";
      c.fillStyle = "#16130F";
      c.lineJoin = "miter";
      if (!pass) {
        shadow(c, 0.25);
        c.stroke();
        noShadow(c);
      } else {
        c.fill();
      }
      c.beginPath();
      c.ellipse(-50, 18 * -sgn, 22, 15, 0.25 * sgn, 0, 2 * PI);
      c.lineWidth = pass ? 9 : 19;
      c.strokeStyle = pass ? (sgn > 0 ? "#D2261C" : "#16130F") : "#F2ECDF";
      c.stroke();
      c.beginPath();
      c.moveTo(-4, 0);
      c.lineTo(-32, 11 * -sgn);
      c.lineWidth = pass ? 8 : 18;
      c.stroke();
      c.restore();
    }
  }
  c.beginPath();
  c.arc(0, 0, 4, 0, 2 * PI);
  c.fillStyle = "#F2ECDF";
  c.fill();
  c.restore();
}

// Procedural translucent torn washi tape strip (cream or kraft)
export function washiTape(
  c: any,
  kind: "white" | "kraft",
  x: number,
  y: number,
  w: number,
  rot: number,
  seed: number,
  t: number
): void {
  const [jx, jy, jr] = jit(seed, t, 1, 6);
  const h = 48;
  c.save();
  c.translate(x + jx, y + jy);
  c.rotate(rot + jr);
  drawShapeShadow(c, () => tornStrip(c, w, h, seed + 300, 7), 0, 0.14);
  tornStrip(c, w, h, seed + 300, 7);
  c.fillStyle = kind === "white" ? "rgba(242,235,218,0.82)" : "rgba(202,165,114,0.84)";
  c.fill();
  // Subtle horizontal tape grain & sheen
  c.strokeStyle = kind === "white" ? "rgba(255,252,244,0.45)" : "rgba(154,116,70,0.28)";
  c.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) {
    const ly = i * 8 + (hash(seed + 11, i + 5) - 0.5) * 3;
    c.beginPath();
    c.moveTo(-w * 0.46, ly);
    c.lineTo(w * 0.46, ly + (hash(seed + 12, i + 5) - 0.5) * 2);
    c.stroke();
  }
  c.restore();
}

export function monoText(
  c: any,
  s: string,
  x: number,
  y: number,
  size = 19,
  color = "rgba(22,19,15,0.82)",
  ls = 3,
  align: "left" | "center" | "right" = "left"
): void {
  c.save();
  c.font = `600 ${size}px "${FONT_MONO}"`;
  c.letterSpacing = ls + "px";
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  c.fillText(s, x, y);
  c.restore();
}

export interface ChipFont {
  f: string;
  w: number;
  dx?: number;
  dy?: number;
}

export function chip(
  c: any,
  S: SlapState,
  ch: string,
  font: ChipFont,
  size: number,
  bg: string,
  fg: string,
  w: number,
  h: number,
  seed: number,
  rot: number,
  x: number,
  y: number,
  t: number,
  imgs: CollageImages
): void {
  const [jx, jy, jr] = jit(seed, t, S.lift > 0 ? 2 : 1.1, S.lift > 0 ? 12 : 6);
  c.save();
  c.translate(x + jx, y + jy);
  c.rotate(rot + jr);
  c.scale(S.s, S.s);
  drawShapeShadow(c, () => cutQuad(c, w + 10, h + 10, seed, 5), S.lift, 0.34);
  cutQuad(c, w + 10, h + 10, seed, 5);
  c.fillStyle = "#F2ECDF";
  c.fill();
  cutQuad(c, w, h, seed + 9, 4);
  fillPaperBg(c, bg, imgs, w, h);
  c.fillStyle = fg;
  c.font = `${font.w} ${size}px "${font.f}"`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  if (font.f === FONT_CJK_SERIF && font.w >= 700) {
    c.strokeStyle = fg;
    c.lineWidth = size * 0.036;
    c.lineJoin = "round";
    c.strokeText(ch, font.dx || 0, font.dy || 0);
  }
  c.fillText(ch, font.dx || 0, font.dy || 0);
  c.restore();
}
