// 03-isometric — Isometric floor title: extruded ISOPOLIS letters + rule + tagline decal (1:1 port of title.js).
import * as A from "./anim";
import cues from "./cues.json";
import { type IsoCam, W, H, PX_PER_UNIT, floorAt, projectBg, fillPolyPts, parseHex, toHex } from "./iso3d";

const FLOOR = -7.5;
const INK = "#2C2960";
const SIDE = "#4B45A0";
const DATA = "#62F0F2";

// Precompute exact floor anchor from end-frame px [402, 705] (identical to main.js lines 122-126)
const CAM_END = { x: -5.68, y: -0.58, zoom: 1.01 };
const pxToUnits = (px: number, py: number, z: number): [number, number] => [
  (px - W * 0.5) / (PX_PER_UNIT * z),
  -(py - H * 0.5) / (PX_PER_UNIT * z),
];
const [tux, tuy] = pxToUnits(368, 720, CAM_END.zoom);
export const TITLE_ANCHOR = floorAt(tux + 0.75 * CAM_END.x, tuy + 0.75 * CAM_END.y, FLOOR);

// Plane basis on FLOOR: reading dir = -Z, letter-up = -X, thickness = +Y
function titlePoint(
  cam: IsoCam,
  lx: number,
  ly: number,
  lz: number
): [number, number] {
  const wx = TITLE_ANCHOR[0] - ly;
  const wy = FLOOR + lz;
  const wz = TITLE_ANCHOR[2] - lx;
  return projectBg(cam, wx, wy, wz);
}

// Compute the 2D Canvas affine transform that maps local plane coordinates (u = reading dir, v = letter-down)
// at height lz onto the isometric floor!
function applyFloorTextMatrix(ctx: any, cam: IsoCam, ox: number, oy: number, lz: number, scaleU: number, scaleV: number): void {
  const O = titlePoint(cam, ox, oy, lz);
  const U = titlePoint(cam, ox + scaleU, oy, lz);
  const V = titlePoint(cam, ox, oy - scaleV, lz); // Canvas Y goes down = -ly
  ctx.transform(U[0] - O[0], U[1] - O[1], V[0] - O[0], V[1] - O[1], O[0], O[1]);
}

const TEXT = "ISOPOLIS";
const ADV = [0.64, 0.94, 1.04, 0.92, 1.04, 0.86, 0.64, 0.94]; // Unbounded-800 relative widths
const SIZE = 2.02;
const TRACK = 0.04;
const TOTAL_W = ADV.reduce((s, a) => s + a * SIZE, 0) + (TEXT.length - 1) * TRACK * SIZE;

export function drawIsoTitle(ctx: any, cam: IsoCam, T: number): void {
  const startT = cues.letters_start - 0.28;
  if (T < startT) return;

  const xStart = -TOTAL_W * 0.5;
  const yBase = -SIZE * 0.36;

  // 1. Floor shadow catcher under letters
  const shAlpha = A.smooth(A.inv(cues.letters_start, cues.final + 0.2, T)) * 0.16;
  if (shAlpha > 0.005) {
    const s0 = titlePoint(cam, xStart - 0.4, yBase + SIZE * 0.85, 0.002);
    const s1 = titlePoint(cam, xStart + TOTAL_W + 0.6, yBase + SIZE * 0.85, 0.002);
    const s2 = titlePoint(cam, xStart + TOTAL_W + 0.6, yBase - 0.35, 0.002);
    const s3 = titlePoint(cam, xStart - 0.4, yBase - 0.35, 0.002);
    fillPolyPts(ctx, [s0, s1, s2, s3], `rgba(58, 47, 143, ${shAlpha.toFixed(3)})`);
  }

  // 2. Extruded ISOPOLIS letters falling flat onto the isometric floor
  let curX = xStart;
  const [sr, sg, sb] = parseHex(SIDE);
  const sideDark = toHex(sr * 0.82, sg * 0.82, sb * 0.88);

  for (let i = 0; i < TEXT.length; i++) {
    const ch = TEXT[i];
    const w = ADV[i] * SIZE;
    const tL = cues.letters_start + i * cues.letters_step;
    const tau = T - tL;
    const fall = 0.26;
    if (tau >= -fall) {
      let z = 0, tilt = 0, sq = 1;
      if (tau < 0) {
        const u = (tau + fall) / fall;
        z = 2.4 * (1 - u * u);
        tilt = 1.25 * Math.pow(1 - u, 1.6);
      } else {
        const b1 = 0.14;
        z =
          tau < b1
            ? 0.12 * Math.sin((Math.PI * tau) / b1)
            : tau < b1 + 0.09
              ? 0.03 * Math.sin((Math.PI * (tau - b1)) / 0.09)
              : 0;
        const e = Math.exp(-tau / 0.05);
        sq = 1 - 0.35 * e * Math.cos(tau * 38);
      }

      const cx = curX + w * 0.5;
      const sx = 1 + 0.08 * (1 - sq);
      const depth = 0.38 * sq;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      // Soft ground contact shadow per letter
      const shFade = A.clamp(1 - z / 2.6, 0.08, 1);
      ctx.save();
      applyFloorTextMatrix(ctx, cam, cx + 0.14, yBase - 0.12, 0.003, 0.01 * sx, 0.01 * sx * Math.max(0.25, cosT));
      ctx.fillStyle = `rgba(58, 47, 143, ${(0.24 * shFade).toFixed(3)})`;
      ctx.font = `900 ${Math.round(SIZE * 100)}px "Arial Black", "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(ch, 0, 0);
      ctx.restore();

      // 3D extrusion stack (5 layered slices along +Y = thickness, giving true bevelled 3D depth)
      const layers = 6;
      for (let k = 0; k <= layers; k++) {
        const frac = k / layers;
        const lz = z + frac * depth;
        // Simulate tilt: when falling, top of letter rises in +z and shifts in +y
        const liftY = sinT * 0.45 * (1 - frac * 0.2);
        const foreshorten = Math.max(0.22, cosT);
        ctx.save();
        applyFloorTextMatrix(ctx, cam, cx, yBase + liftY, lz, 0.01 * sx, 0.01 * sx * foreshorten);
        ctx.fillStyle = k === layers ? INK : k === layers - 1 ? SIDE : sideDark;
        ctx.font = `900 ${Math.round(SIZE * 100)}px "Arial Black", "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(ch, 0, 0);
        if (k === layers) {
          ctx.strokeStyle = "rgba(135, 129, 224, 0.32)";
          ctx.lineWidth = 4;
          ctx.strokeText(ch, 0, 0);
        }
        ctx.restore();
      }
    }
    curX += w + TRACK * SIZE;
  }

  // 3. Thin rule drawn on under the wordmark
  const ru = A.easeInOutCubic(A.inv(cues.final - 0.12, cues.final + 0.4, T));
  if (ru > 0.002) {
    const ry = yBase - 0.25;
    const rw = ru * TOTAL_W;
    const r0 = titlePoint(cam, xStart, ry + 0.03, 0.02);
    const r1 = titlePoint(cam, xStart + rw, ry + 0.03, 0.02);
    const r2 = titlePoint(cam, xStart + rw, ry - 0.03, 0.02);
    const r3 = titlePoint(cam, xStart, ry - 0.03, 0.02);
    fillPolyPts(ctx, [r0, r1, r2, r3], INK);
  }

  // 4. Printed tagline + cyan status dot + mono line lying on the isometric floor
  if (T > cues.final - 0.01) {
    const rev1 = A.easeInOutCubic(A.inv(cues.final, cues.final + 0.42, T));
    const rev2 = A.easeInOutCubic(A.inv(cues.final + 0.14, cues.final + 0.62, T));
    const tagY = yBase - 0.55;

    // Chinese tagline: 让城市自己生长
    if (rev1 > 0.005) {
      ctx.save();
      applyFloorTextMatrix(ctx, cam, xStart + 0.06, tagY, 0.006, 0.01, 0.01);
      ctx.beginPath();
      ctx.rect(-20, -140, (TOTAL_W * 100 + 80) * rev1, 280);
      ctx.clip();
      ctx.fillStyle = INK;
      ctx.font = '700 84px "Microsoft YaHei"';
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      let tx = 0;
      for (const c of "让城市自己生长") {
        ctx.fillText(c, tx, 78);
        tx += 92;
      }
      ctx.restore();
    }

    // Cyan status dot + mono line: CITY OS · 144 TILES · ONLINE
    if (rev2 > 0.005) {
      ctx.save();
      applyFloorTextMatrix(ctx, cam, xStart + 0.06, tagY - 1.15, 0.006, 0.01, 0.01);
      ctx.beginPath();
      ctx.rect(-20, -100, (TOTAL_W * 100 + 160) * rev2, 180);
      ctx.clip();
      ctx.fillStyle = DATA;
      ctx.beginPath();
      ctx.arc(22, 34, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4A4394";
      ctx.font = '700 50px "Consolas", "Segoe UI", sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("CITY OS · 144 TILES · ONLINE", 62, 50);
      ctx.restore();
    }
  }
}
