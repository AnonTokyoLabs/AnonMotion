// 03-isometric — True 3D isometric orthographic projection, shading & geometric primitives on Canvas2D.
import * as A from "./anim";

export const W = 1920;
export const H = 1080;
export const PX_PER_UNIT = 60; // VH = 18 -> 1080 / 18 = 60 px per world unit at zoom = 1

const SQRT2 = Math.SQRT2;
const SQRT3 = Math.sqrt(3);
const SQRT6 = Math.sqrt(6);

// True isometric camera basis (identical to main.js / world.js)
export const CAM_R: [number, number, number] = [1 / SQRT2, 0, -1 / SQRT2];
export const CAM_U: [number, number, number] = [-1 / SQRT6, 2 / SQRT6, -1 / SQRT6];
export const CAM_D: [number, number, number] = [1 / SQRT3, 1 / SQRT3, 1 / SQRT3];

// Sun key light (identical to world.js: normalize(-0.42, 1.0, 0.62))
const SUN_LEN = Math.hypot(-0.42, 1.0, 0.62);
export const SUN_DIR: [number, number, number] = [-0.42 / SUN_LEN, 1.0 / SUN_LEN, 0.62 / SUN_LEN];

export interface IsoCam {
  x: number;    // pan along CAM_R
  y: number;    // pan along CAM_U
  zoom: number;
  islandY: number;
  kc: number;   // 1 in clay phase, 0 after hero wave
}

export function project(cam: IsoCam, x: number, y: number, z: number): [number, number] {
  const s = PX_PER_UNIT * cam.zoom;
  const rx = (x - z) / SQRT2 - cam.x;
  const ry = (-x + 2 * y - z) / SQRT6 - cam.y;
  return [W * 0.5 + rx * s, H * 0.5 - ry * s];
}

// Project a point in the bg parallax (0.6x) group, where bg offset moves at +0.25 of pan projected flat onto y=0
export function projectBg(cam: IsoCam, x: number, y: number, z: number): [number, number] {
  const s = PX_PER_UNIT * cam.zoom;
  const rx = (x - z) / SQRT2 - cam.x * 0.75;
  const ry = (-x + 2 * y - z) / SQRT6 - cam.y * 0.75;
  return [W * 0.5 + rx * s, H * 0.5 - ry * s];
}

export function floorAt(sx: number, sy: number, floorY = -7.5): [number, number, number] {
  const lam = (floorY - sy * CAM_U[1]) / CAM_D[1];
  return [
    CAM_R[0] * sx + CAM_U[0] * sy + CAM_D[0] * lam,
    floorY,
    CAM_R[2] * sx + CAM_U[2] * sy + CAM_D[2] * lam,
  ];
}

// ------------------------------------------------------------------ color & lighting helpers
const rgbCache = new Map<string, [number, number, number]>();

export function parseHex(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (c) return c;
  const h = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbCache.set(hex, c);
  return c;
}

export function toHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return (
    "#" +
    cr.toString(16).padStart(2, "0") +
    cg.toString(16).padStart(2, "0") +
    cb.toString(16).padStart(2, "0")
  );
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  if (t <= 0) return hexA;
  if (t >= 1) return hexB;
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  return toHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

// Soft studio isometric shading (warm sun key + lavender hemisphere fill)
export function shadeColor(hex: string, nx: number, ny: number, nz: number, kc = 0): string {
  const [r, g, b] = parseHex(hex);
  const ndl = Math.max(0, nx * SUN_DIR[0] + ny * SUN_DIR[1] + nz * SUN_DIR[2]);
  const hemi = 0.5 + 0.5 * ny;
  // Warm key + soft lavender shadow tint
  const sunW = 0.44 + 0.06 * kc;
  const ambW = 0.62 - 0.04 * kc;
  const litR = ambW * (0.88 + 0.14 * hemi) + sunW * ndl * 1.03;
  const litG = ambW * (0.86 + 0.14 * hemi) + sunW * ndl * 1.00;
  const litB = ambW * (0.94 + 0.08 * hemi) + sunW * ndl * 0.96;
  return toHex(r * litR, g * litG, b * litB);
}

export function faceTopCol(hex: string, kc = 0): string {
  return shadeColor(hex, 0, 1, 0, kc);
}
export function faceLeftCol(hex: string, kc = 0): string {
  // +Z face (screen bottom-left) catches warm sun (+0.62)
  return shadeColor(hex, 0, 0, 1, kc);
}
export function faceRightCol(hex: string, kc = 0): string {
  // +X face (screen bottom-right) faces away from sun (-0.42) -> soft cool shade
  return shadeColor(hex, 1, 0, 0, kc);
}

// ------------------------------------------------------------------ polygon helper
export function fillPolyPts(ctx: any, pts: [number, number][], fill: string, stroke?: string, lw = 0.6): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ axis-aligned 3D isometric box
export interface BoxOpts {
  topCol?: string;
  leftCol?: string;
  rightCol?: string;
  strokeAlpha?: number;
  // Building window shader parameters
  win?: {
    T: number;
    lit0: number;
    flash: number;
    grow: number;
    style: number; // 0 = grid, 1 = ribbon, 2 = vertical fins
    floorH: number;
    colW: number;
    seed: number;
    litFrac: number;
    baseY: number;
    clay: string;
    clayWin: string;
    winOff: string;
    winOn: string;
  };
}

export function drawIsoBox(
  ctx: any,
  cam: IsoCam,
  cx: number,
  y0: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  hex: string,
  opts: BoxOpts = {}
): void {
  if (h <= 1e-4 || w <= 1e-4 || d <= 1e-4) return;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const x0 = cx - hw, x1 = cx + hw;
  const z0 = cz - hd, z1 = cz + hd;
  const y1 = y0 + h;

  const p000 = project(cam, x0, y0, z1); // bottom-left
  const p100 = project(cam, x1, y0, z1); // bottom-front
  const p101 = project(cam, x1, y0, z0); // bottom-right

  const p011 = project(cam, x0, y1, z0); // top-back
  const p010 = project(cam, x0, y1, z1); // top-left
  const p110 = project(cam, x1, y1, z1); // top-front
  const p111 = project(cam, x1, y1, z0); // top-right

  const win = opts.win;
  let fillFrac = 1;
  let baseCol = hex;
  if (win) {
    const fAge = win.T - win.flash;
    const ff = fAge * 20.0;
    fillFrac = fAge < 0 ? 0 : A.clamp((ff - win.baseY) / Math.max(0.05, h));
    baseCol = mixHex(win.clay, hex, fillFrac);
  }

  const cTop = opts.topCol ?? faceTopCol(baseCol, cam.kc);
  const cLeft = opts.leftCol ?? faceLeftCol(baseCol, cam.kc);
  const cRight = opts.rightCol ?? faceRightCol(baseCol, cam.kc);

  // +Z face (front-left)
  fillPolyPts(ctx, [p010, p110, p100, p000], cLeft);
  // +X face (front-right)
  fillPolyPts(ctx, [p110, p111, p101, p100], cRight);
  // +Y face (top)
  fillPolyPts(ctx, [p011, p111, p110, p010], cTop);

  // Subtle top bevel highlight edge
  if ((opts.strokeAlpha ?? 0.22) > 0) {
    ctx.beginPath();
    ctx.moveTo(p010[0], p010[1]);
    ctx.lineTo(p110[0], p110[1]);
    ctx.lineTo(p111[0], p111[1]);
    ctx.strokeStyle = `rgba(255,255,255,${opts.strokeAlpha ?? 0.22})`;
    ctx.lineWidth = Math.max(0.8, cam.zoom * 0.9);
    ctx.stroke();
  }

  // Facade windows + clay-to-color scan line + cyan blueprint growth edge
  if (win && h > 0.14) {
    drawBoxFacadeWindows(ctx, cam, x0, x1, y0, y1, z0, z1, w, h, d, win, fillFrac);
  }
}

function drawBoxFacadeWindows(
  ctx: any,
  cam: IsoCam,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  w: number,
  h: number,
  d: number,
  win: NonNullable<BoxOpts["win"]>,
  fillFrac: number
): void {
  const { T, lit0, flash, grow, style, floorH, colW, seed, litFrac, baseY, clayWin, winOff, winOn } = win;
  const my0 = Math.min(0.18, h * 0.22);
  const my1 = Math.min(0.12, h * 0.16);
  const usableH = h - my0 - my1;
  if (usableH > 0.08) {
    const nr = Math.max(1, Math.floor(usableH / floorH));
    const fh = usableH / nr;

    const drawFaceWins = (isX: boolean) => {
      const fw = isX ? d : w;
      const mx = Math.min(0.11, fw * 0.12);
      const span = fw - 2 * mx;
      if (span <= 0.05) return;
      const nc = style === 1 ? 1 : Math.max(1, Math.floor(span / colW + 0.5));
      const cw = span / nc;
      const faceId = isX ? 0 : 2;
      const shade = isX ? 0.86 : 0.97;

      for (let ri = 0; ri < nr; ri++) {
        const wy0 = y0 + my0 + ri * fh + fh * (style === 2 ? 0.1 : style === 1 ? 0.34 : 0.3);
        const wy1 = y0 + my0 + ri * fh + fh * (style === 2 ? 0.9 : style === 1 ? 0.8 : 0.84);
        const fy = wy0 - y0 + baseY;
        const fAge = T - flash;
        const rowFill = fAge < 0 ? 0 : A.clamp((fAge * 20.0 - fy) * 4);

        for (let ci = 0; ci < nc; ci++) {
          const u0 = -fw * 0.5 + mx + ci * cw + cw * (style === 1 ? 0.0 : style === 2 ? 0.32 : 0.24);
          const u1 = -fw * 0.5 + mx + ci * cw + cw * (style === 1 ? 1.0 : style === 2 ? 0.68 : 0.76);
          const hh = A.hash(ci * 12.9898 + ri * 78.233 + (faceId + seed) * 37.719);
          const tOn = lit0 + ri * 0.045 + hh * 0.3;
          let on = A.smooth(A.inv(tOn, tOn + 0.04, T)) * (hh <= litFrac ? 1 : 0);
          const tP = flash + ri * 0.012 + hh * 0.05;
          if (T >= flash) {
            on = Math.max(on, A.smooth(A.inv(tP, tP + 0.03, T)) * (hh <= Math.max(litFrac, 0.86) ? 1 : 0));
          }
          const offCol = mixHex(clayWin, winOff, rowFill);
          let col = mixHex(offCol, winOn, on);
          if (T >= tP && T - tP < 0.25) {
            const fl = Math.exp(-(T - tP) * 8.0);
            col = mixHex(col, "#C0FFFF", fl * 0.7);
          }
          const [cr, cg, cb] = parseHex(col);
          const shaded = toHex(cr * shade, cg * shade, cb * shade);

          let q0: [number, number], q1: [number, number], q2: [number, number], q3: [number, number];
          if (isX) {
            const cz = (z0 + z1) * 0.5;
            q0 = project(cam, x1 + 0.004, wy1, cz + u0);
            q1 = project(cam, x1 + 0.004, wy1, cz + u1);
            q2 = project(cam, x1 + 0.004, wy0, cz + u1);
            q3 = project(cam, x1 + 0.004, wy0, cz + u0);
          } else {
            const cx = (x0 + x1) * 0.5;
            q0 = project(cam, cx + u0, wy1, z1 + 0.004);
            q1 = project(cam, cx + u1, wy1, z1 + 0.004);
            q2 = project(cam, cx + u1, wy0, z1 + 0.004);
            q3 = project(cam, cx + u0, wy0, z1 + 0.004);
          }
          fillPolyPts(ctx, [q0, q1, q2, q3], shaded);
        }
      }
    };
    drawFaceWins(false);
    drawFaceWins(true);
  }

  // Cyan scan line climbing up the facade during ignition wave
  const fAge = T - flash;
  if (fAge >= 0 && fAge < (baseY + h) / 20.0 + 0.16) {
    const sy = y0 + (fAge * 20.0 - baseY);
    if (sy >= y0 && sy <= y1) {
      const a = project(cam, x0, sy, z1);
      const b = project(cam, x1, sy, z1);
      const c = project(cam, x1, sy, z0);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.strokeStyle = "rgba(130, 255, 255, 0.92)";
      ctx.lineWidth = Math.max(2, cam.zoom * 2.4);
      ctx.stroke();
    }
  }

  // Cyan blueprint growth edge while building is growing in clay phase
  const gA = T - grow - 0.033;
  if (gA > 0 && fAge < 0.4 && fillFrac < 0.95) {
    const eenv = (gA < 0.35 ? 1.0 : 0.25 + 0.75 * Math.exp(-(gA - 0.35) / 0.14)) * (1 - fillFrac);
    if (eenv > 0.08) {
      const p011 = project(cam, x0, y1, z0);
      const p010 = project(cam, x0, y1, z1);
      const p110 = project(cam, x1, y1, z1);
      const p111 = project(cam, x1, y1, z0);
      const p000 = project(cam, x0, y0, z1);
      const p100 = project(cam, x1, y0, z1);
      const p101 = project(cam, x1, y0, z0);
      ctx.beginPath();
      ctx.moveTo(p011[0], p011[1]); ctx.lineTo(p111[0], p111[1]);
      ctx.lineTo(p110[0], p110[1]); ctx.lineTo(p010[0], p010[1]); ctx.closePath();
      ctx.moveTo(p010[0], p010[1]); ctx.lineTo(p000[0], p000[1]);
      ctx.moveTo(p110[0], p110[1]); ctx.lineTo(p100[0], p100[1]);
      ctx.moveTo(p111[0], p111[1]); ctx.lineTo(p101[0], p101[1]);
      ctx.strokeStyle = `rgba(98, 240, 242, ${(eenv * 0.75).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, cam.zoom * 1.1);
      ctx.stroke();
    }
  }
}

// ------------------------------------------------------------------ general rotated 3D box (tiles, cars, train, drones, solar)
const BOX_CORNERS: [number, number, number][] = [
  [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5],
  [-0.5,  0.5, -0.5], [0.5,  0.5, -0.5], [0.5,  0.5, 0.5], [-0.5,  0.5, 0.5],
];
// Faces with outward normals (CCW when viewed from outside)
const BOX_FACES: { idx: [number, number, number, number]; n: [number, number, number]; which: "top" | "bot" | "side" }[] = [
  { idx: [4, 7, 6, 5], n: [0, 1, 0], which: "top" },
  { idx: [0, 1, 2, 3], n: [0, -1, 0], which: "bot" },
  { idx: [3, 2, 6, 7], n: [0, 0, 1], which: "side" },
  { idx: [0, 4, 5, 1], n: [0, 0, -1], which: "side" },
  { idx: [1, 5, 6, 2], n: [1, 0, 0], which: "side" },
  { idx: [0, 3, 7, 4], n: [-1, 0, 0], which: "side" },
];

function rotAxisAngle(v: [number, number, number], ax: [number, number, number], ang: number): [number, number, number] {
  if (Math.abs(ang) < 1e-5) return v;
  const c = Math.cos(ang), s = Math.sin(ang), omc = 1 - c;
  const [kx, ky, kz] = ax;
  const [x, y, z] = v;
  const dot = kx * x + ky * y + kz * z;
  return [
    x * c + (ky * z - kz * y) * s + kx * dot * omc,
    y * c + (kz * x - kx * z) * s + ky * dot * omc,
    z * c + (kx * y - ky * x) * s + kz * dot * omc,
  ];
}

export function drawRotatedBox(
  ctx: any,
  cam: IsoCam,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  axis: [number, number, number],
  ang: number,
  topHex: string,
  sideHex = topHex,
  botHex = topHex,
  rimCyan = 0
): void {
  const pts3: [number, number, number][] = BOX_CORNERS.map(([ux, uy, uz]) => {
    const r = rotAxisAngle([ux * w, uy * h, uz * d], axis, ang);
    return [cx + r[0], cy + r[1], cz + r[2]];
  });
  const pts2: [number, number][] = pts3.map(([x, y, z]) => project(cam, x, y, z));

  for (let fi = 0; fi < BOX_FACES.length; fi++) {
    const f = BOX_FACES[fi];
    const rn = rotAxisAngle(f.n, axis, ang);
    // Visible if normal points toward camera DIR = (1,1,1)/sqrt(3)
    if (rn[0] + rn[1] + rn[2] <= 0.001) continue;
    const baseHex = f.which === "top" ? topHex : f.which === "bot" ? botHex : sideHex;
    const col = shadeColor(baseHex, rn[0], rn[1], rn[2], cam.kc);
    const poly: [number, number][] = [pts2[f.idx[0]], pts2[f.idx[1]], pts2[f.idx[2]], pts2[f.idx[3]]];
    fillPolyPts(ctx, poly, col);
    if (rimCyan > 0.04 && f.which === "top") {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      ctx.lineTo(poly[1][0], poly[1][1]);
      ctx.lineTo(poly[2][0], poly[2][1]);
      ctx.lineTo(poly[3][0], poly[3][1]);
      ctx.closePath();
      ctx.strokeStyle = `rgba(98, 240, 242, ${(rimCyan * 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, cam.zoom * 1.8);
      ctx.stroke();
    }
  }
}

// ------------------------------------------------------------------ isometric cylinder (Tower D, CORE, masts, pillars)
export interface CylOpts {
  T?: number;
  flash?: number;
  lit0?: number;
  floorH?: number;
  winOff?: string;
  winOn?: string;
  clay?: string;
  clayWin?: string;
  seam?: boolean;
  bands?: boolean;
  seed?: number;
  baseY?: number;
}

export function drawIsoCylinder(
  ctx: any,
  cam: IsoCam,
  cx: number,
  y0: number,
  cz: number,
  rTop: number,
  rBot: number,
  h: number,
  hex: string,
  opts: CylOpts = {}
): void {
  if (h <= 1e-4 || Math.max(rTop, rBot) <= 1e-4) return;
  const s = PX_PER_UNIT * cam.zoom;
  const [bx, by] = project(cam, cx, y0, cz);
  const [tx, ty] = project(cam, cx, y0 + h, cz);
  const rxB = rBot * s;
  const ryB = rBot * s * (1 / SQRT3);
  const rxT = rTop * s;
  const ryT = rTop * s * (1 / SQRT3);

  let bodyHex = hex;
  let fillFrac = 1;
  if (opts.T !== undefined && opts.flash !== undefined && opts.clay) {
    const fAge = opts.T - opts.flash;
    const baseY = opts.baseY ?? 0;
    fillFrac = fAge < 0 ? 0 : A.clamp((fAge * 20.0 - baseY) / Math.max(0.05, h));
    bodyHex = mixHex(opts.clay, hex, fillFrac);
  }

  // Shaded body (linear gradient left sunlit -> right shaded)
  const g = ctx.createLinearGradient(tx - rxT, ty, tx + rxT, ty);
  g.addColorStop(0.0, shadeColor(bodyHex, -0.35, 0.2, 0.9, cam.kc));
  g.addColorStop(0.35, shadeColor(bodyHex, -0.1, 0.25, 0.95, cam.kc));
  g.addColorStop(0.75, shadeColor(bodyHex, 0.75, 0.15, 0.55, cam.kc));
  g.addColorStop(1.0, shadeColor(bodyHex, 0.98, 0.05, 0.1, cam.kc));

  ctx.beginPath();
  ctx.moveTo(tx - rxT, ty);
  ctx.lineTo(bx - rxB, by);
  ctx.ellipse(bx, by, rxB, ryB, 0, Math.PI, 0, true);
  ctx.lineTo(tx + rxT, ty);
  ctx.ellipse(tx, ty, rxT, ryT, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  // Horizontal cylindrical window bands / CORE glowing cyan seams
  if (opts.bands && opts.T !== undefined) {
    const floorH = opts.floorH ?? 0.24;
    const my0 = 0.14, my1 = 0.1;
    const nr = Math.max(1, Math.floor((h - my0 - my1) / floorH));
    const fh = (h - my0 - my1) / nr;
    const T = opts.T;
    const flash = opts.flash ?? 99;
    const lit0 = opts.lit0 ?? 99;
    const fAge = T - flash;

    for (let ri = 0; ri < nr; ri++) {
      const fy = y0 + my0 + (ri + 0.5) * fh;
      const frac = (fy - y0) / h;
      const rr = A.lerp(rBot, rTop, frac);
      const rx = rr * s;
      const ry = rr * s * (1 / SQRT3);
      const [px, py] = project(cam, cx, fy, cz);
      const rowFill = fAge < 0 ? 0 : A.clamp((fAge * 20.0 - (fy - y0 + (opts.baseY ?? 0))) * 4);
      const tOn = lit0 + ri * 0.04;
      const on = Math.max(
        A.smooth(A.inv(tOn, tOn + 0.05, T)),
        fAge >= 0 ? A.smooth(A.inv(flash + ri * 0.012, flash + ri * 0.012 + 0.03, T)) : 0
      );
      const chase = opts.seam
        ? 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.cos(6.2832 * ((fy - y0) * 0.4 - T * 0.5)), 3)
        : 1;
      const bandThick = opts.seam ? A.lerp(fh * 0.42, fh * 0.16, rowFill) * s * 0.82 : fh * 0.44 * s * 0.82;
      const offC = mixHex(opts.clayWin ?? "#6F69C8", opts.winOff ?? "#98ACEE", rowFill);
      const col = mixHex(offC, opts.winOn ?? "#FFF0C8", on * (opts.seam ? 0.55 + 0.45 * chase : 0.85));

      ctx.beginPath();
      ctx.ellipse(px, py, rx * 0.995, ry * 0.995, 0, 0.04, Math.PI - 0.04, false);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.4, bandThick);
      ctx.stroke();
    }
  }

  // Elliptical top cap
  ctx.beginPath();
  ctx.ellipse(tx, ty, rxT, ryT, 0, 0, Math.PI * 2);
  ctx.fillStyle = faceTopCol(bodyHex, cam.kc);
  ctx.fill();
}

// ------------------------------------------------------------------ isometric horizontal ring / torus
export function drawIsoRing(
  ctx: any,
  cam: IsoCam,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  color: string,
  lineWidth: number,
  alpha = 1
): void {
  if (radius <= 1e-4 || alpha <= 0.005) return;
  const s = PX_PER_UNIT * cam.zoom;
  const [px, py] = project(cam, cx, cy, cz);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(px, py, radius * s, radius * s * (1 / SQRT3), 0, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, lineWidth * cam.zoom);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ shaded sphere & hemisphere dome
export function drawIsoSphere(
  ctx: any,
  cam: IsoCam,
  cx: number,
  cy: number,
  cz: number,
  r: number,
  hex: string,
  emissive = false
): void {
  if (r <= 1e-4) return;
  const [px, py] = project(cam, cx, cy, cz);
  const rad = r * PX_PER_UNIT * cam.zoom;
  if (emissive) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(px, py, rad * 2.4, 0, Math.PI * 2);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.arc(px, py, rad * 1.55, 0, Math.PI * 2);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.restore();
  }
  const baseCol = emissive ? hex : shadeColor(hex, 0.25, 0.55, 0.55, cam.kc);
  const shCol = shadeColor(hex, 0.85, -0.1, 0.15, cam.kc);
  const hiCol = mixHex(hex, "#FFFFFF", emissive ? 0.72 : 0.42);
  // Shaded body
  ctx.beginPath();
  ctx.arc(px, py, rad, 0, Math.PI * 2);
  ctx.fillStyle = shCol;
  ctx.fill();
  // Sunlit main face
  ctx.beginPath();
  ctx.arc(px - rad * 0.1, py - rad * 0.1, rad * 0.88, 0, Math.PI * 2);
  ctx.fillStyle = baseCol;
  ctx.fill();
  // Soft specular highlight
  ctx.beginPath();
  ctx.arc(px - rad * 0.28, py - rad * 0.3, rad * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = hiCol;
  ctx.fill();
}

export function drawIsoDome(
  ctx: any,
  cam: IsoCam,
  cx: number,
  y0: number,
  cz: number,
  r: number,
  hex: string
): void {
  if (r <= 1e-4) return;
  const [px, py] = project(cam, cx, y0, cz);
  const rad = r * PX_PER_UNIT * cam.zoom;
  const ry = rad * (1 / SQRT3);
  const g = ctx.createLinearGradient(px - rad, py - rad, px + rad, py + ry * 0.5);
  g.addColorStop(0.0, "#FFFFFF");
  g.addColorStop(0.45, shadeColor(hex, -0.15, 0.8, 0.55, cam.kc));
  g.addColorStop(1.0, shadeColor(hex, 0.9, 0.15, 0.2, cam.kc));
  ctx.beginPath();
  ctx.arc(px, py, rad, Math.PI, 0, false);
  ctx.ellipse(px, py, rad, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  // Crisp highlight crescent
  ctx.beginPath();
  ctx.ellipse(px - rad * 0.26, py - rad * 0.42, rad * 0.32, rad * 0.18, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.fill();
}

// ------------------------------------------------------------------ gable roof for suburban houses
export function drawGableRoof(
  ctx: any,
  cam: IsoCam,
  cx: number,
  y0: number,
  cz: number,
  w: number,
  d: number,
  rh: number,
  rotY: number,
  hex: string
): void {
  const hw = w * 0.5 + 0.04;
  const hd = d * 0.5 + 0.05;
  const rot = (x: number, z: number): [number, number] =>
    rotY > 0.5 ? [cx - z, cz + x] : [cx + x, cz + z];

  const [bx0, bz0] = rot(-hw, -hd);
  const [bx1, bz1] = rot(hw, -hd);
  const [bx2, bz2] = rot(hw, hd);
  const [bx3, bz3] = rot(-hw, hd);
  const [rx0, rz0] = rot(-hw, 0);
  const [rx1, rz1] = rot(hw, 0);

  const p0 = project(cam, bx0, y0, bz0);
  const p1 = project(cam, bx1, y0, bz1);
  const p2 = project(cam, bx2, y0, bz2);
  const p3 = project(cam, bx3, y0, bz3);
  const pr0 = project(cam, rx0, y0 + rh, rz0);
  const pr1 = project(cam, rx1, y0 + rh, rz1);

  if (rotY <= 0.5) {
    // Ridge along X -> visible faces: front slope (+Z), back slope (if visible), right gable (+X)
    fillPolyPts(ctx, [p0, p1, pr1, pr0], shadeColor(hex, 0, 0.72, -0.68, cam.kc));
    fillPolyPts(ctx, [p3, p2, pr1, pr0], shadeColor(hex, 0, 0.72, 0.68, cam.kc));
    fillPolyPts(ctx, [p2, p1, pr1], shadeColor(hex, 1, 0, 0, cam.kc));
  } else {
    // Ridge along Z -> visible faces: left slope (-X/top), right slope (+X), front gable (+Z)
    fillPolyPts(ctx, [p0, p1, pr1, pr0], shadeColor(hex, 0.68, 0.72, 0, cam.kc));
    fillPolyPts(ctx, [p3, p2, pr1, pr0], shadeColor(hex, -0.68, 0.72, 0, cam.kc));
    fillPolyPts(ctx, [p2, p1, pr1], shadeColor(hex, 0, 0, 1, cam.kc));
  }
}

// ------------------------------------------------------------------ soft directional cast shadow on ground
export function drawCastShadow(
  ctx: any,
  cam: IsoCam,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  alpha = 0.16
): void {
  if (h <= 0.02 || alpha <= 0.005) return;
  const dx = -SUN_DIR[0] / SUN_DIR[1] * Math.min(h, 2.2) * 0.42;
  const dz = -SUN_DIR[2] / SUN_DIR[1] * Math.min(h, 2.2) * 0.42;
  const hw = w * 0.52, hd = d * 0.52;
  const p0 = project(cam, cx - hw + dx, 0.002, cz - hd + dz);
  const p1 = project(cam, cx + hw + dx, 0.002, cz - hd + dz);
  const p2 = project(cam, cx + hw + dx, 0.002, cz + hd + dz);
  const p3 = project(cam, cx - hw + dx, 0.002, cz + hd + dz);
  fillPolyPts(ctx, [p0, p1, p2, p3], `rgba(60, 50, 128, ${alpha.toFixed(3)})`);
}
