import cues from "./cues.json";
import {
  LAY, PL, OFF, CUT, JAWH, WEDGE_BASE, LX, FX, HG, JEDGE, JBOT, MOUTH,
  PI, DEG, clamp, lerp, cutY, edgeAt,
} from "./layout";
import {
  type CollageImages, K, Q, ks, eOut, bez, shadow, noShadow, boil, piece, puff, brad,
} from "./helpers";

export interface SpillItem {
  n: keyof CollageImages;
  t: number;
  F: [number, number];
  r: number;
  r0?: number;
  arc?: number;
  mode: "launch" | "lob" | "swoop" | "grow" | "flutter";
  ay?: number;
  id: number;
  drift?: [number, number];
}

export const SPILL: SpillItem[] = [
  { n: "rocket", t: cues.rocket, F: [1300, 204], r: 0.62, mode: "launch", id: 31, drift: [26, -20] },
  { n: "earth", t: cues.earth, F: [712, 168], r: -0.22, r0: 1.1, arc: -330, mode: "lob", id: 32 },
  { n: "bird_hawk", t: cues.birds[0], F: [1560, 196], r: -0.1, r0: 0.35, mode: "swoop", id: 33 },
  { n: "rose_centi", t: cues.roses, F: [668, 560], r: -0.34, r0: -0.05, mode: "grow", ay: 0.93, id: 36 },
  { n: "rose_purple", t: cues.roses + 1 / 12, F: [1040, 560], r: 0.42, r0: 0.05, mode: "grow", ay: 0.95, id: 37 },
  { n: "bfly_a", t: cues.butterflies, F: [1196, 404], r: 0.25, r0: -0.8, arc: -150, mode: "flutter", id: 38 },
  { n: "bfly_b", t: cues.butterflies + 1 / 12, F: [196, 150], r: -0.3, r0: 0.6, arc: -170, mode: "flutter", id: 39 },
];

function cutBandPath(c: any, x0: number, x1: number, dy0: number, dy1: number): void {
  c.beginPath();
  for (let x = x0; x <= x1; x += 8) {
    if (x === x0) c.moveTo(x, cutY(x) + dy0);
    else c.lineTo(x, cutY(x) + dy0);
  }
  for (let x = x1; x >= x0; x -= 8) c.lineTo(x, cutY(x) + dy1);
  c.closePath();
}

function drawCavity(c: any): void {
  c.save();
  // Exact jaw silhouette polygon (JEDGE top + JBOT bottom reversed)
  c.beginPath();
  JEDGE.forEach(([px, py], i) => {
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  });
  for (let i = JBOT.length - 1; i >= 0; i--) {
    c.lineTo(JBOT[i][0], JBOT[i][1]);
  }
  c.closePath();
  c.fillStyle = "#0E0B08";
  c.fill();

  c.clip();
  // Throat glow
  const g = c.createRadialGradient(390, 575, 8, 390, 575, 120);
  g.addColorStop(0, "rgba(96,26,20,0.85)");
  g.addColorStop(1, "rgba(96,26,20,0)");
  c.fillStyle = g;
  c.fillRect(210, 440, 340, 230);

  // Teeth strip under upper lip
  c.beginPath();
  for (let px = 276; px <= 474; px += 6) {
    if (px === 276) c.moveTo(px, edgeAt(px) + 2);
    else c.lineTo(px, edgeAt(px) + 2);
  }
  for (let px = 474; px >= 276; px -= 6) c.lineTo(px, edgeAt(px) + 17);
  c.closePath();
  c.fillStyle = "#E4DAC4";
  c.fill();

  c.strokeStyle = "rgba(14,11,8,0.75)";
  c.lineWidth = 2.2;
  for (let px = 290; px < 474; px += 21) {
    c.beginPath();
    c.moveTo(px, edgeAt(px) + 4);
    c.lineTo(px + 1, edgeAt(px) + 17);
    c.stroke();
  }

  // Inner lip shadow
  c.strokeStyle = "rgba(8,6,4,0.9)";
  c.lineWidth = 7;
  c.beginPath();
  JEDGE.forEach(([px, py], i) => {
    if (i === 0) c.moveTo(px, py - 3);
    else c.lineTo(px, py - 3);
  });
  c.stroke();
  c.restore();
}

function drawJawPiece(c: any, imgs: CollageImages, open: boolean): void {
  if (open) {
    const fac = JEDGE.filter((_, i) => i % 6 === 0).concat([JEDGE[JEDGE.length - 1]]);
    c.save();
    c.lineJoin = "miter";
    c.strokeStyle = "#F4EFE4";
    c.lineWidth = 11;
    c.beginPath();
    fac.forEach(([px, py], i) => {
      if (i) c.lineTo(px, py - 1);
      else c.moveTo(px, py - 1);
    });
    c.stroke();
    c.restore();
  }
  c.drawImage(imgs.p_jaw, 0, 0);
}

function drawCutOverlay(
  c: any,
  isLid: boolean,
  stamp: number,
  snipX: number,
  band: boolean
): void {
  if (!stamp) return;
  const [x0, x1] = isLid ? LX : FX;
  const s = isLid ? -1 : 1;

  c.save();
  // Clip horizontally to the exact portrait silhouette span so lines never bleed into background
  c.beginPath();
  c.rect(x0 - 2, 0, x1 - x0 + 4, 1009);
  c.clip();

  if (band) {
    // 18px bone band + printed dashes + white scissor rim
    cutBandPath(c, x0, x1, 0, 18 * s);
    c.fillStyle = "#E3CFAE";
    c.fill();

    c.strokeStyle = "rgba(150,118,80,0.9)";
    c.lineWidth = 2;
    c.beginPath();
    for (let x = x0; x <= x1; x += 8) {
      if (x === x0) c.moveTo(x, cutY(x) + 18 * s);
      else c.lineTo(x, cutY(x) + 18 * s);
    }
    c.stroke();

    c.strokeStyle = "rgba(22,19,15,0.8)";
    c.lineWidth = 3.4;
    c.setLineDash([14, 9]);
    c.beginPath();
    for (let x = x0; x <= x1; x += 8) {
      if (x === x0) c.moveTo(x, cutY(x) + 9 * s);
      else c.lineTo(x, cutY(x) + 9 * s);
    }
    c.stroke();
    c.setLineDash([]);

    cutBandPath(c, x0 + 2, x1 - 2, 0, -5 * s);
    c.fillStyle = "#F4EFE4";
    c.fill();
  } else {
    // Dashed coupon cut line across skull
    c.lineCap = "butt";
    c.lineJoin = "round";
    c.strokeStyle = `rgba(22,19,15,${(0.82 * stamp).toFixed(3)})`;
    c.lineWidth = 5;
    c.setLineDash([17, 11]);
    c.beginPath();
    CUT.forEach(([x, y], i) => {
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    });
    c.stroke();
    c.setLineDash([]);

    if (snipX > CUT[0][0]) {
      c.strokeStyle = "rgba(18,12,8,0.95)";
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(x0, cutY(x0));
      const endX = Math.min(snipX, x1);
      for (let x = x0; x <= endX; x += 8) c.lineTo(x, cutY(x));
      c.stroke();
    }
  }
  c.restore();
}

export function drawSpill(c: any, t: number, it: SpillItem, imgs: CollageImages, tl = t): void {
  const k = ks(t, it.t);
  if (k < 0) return;
  const img = imgs[it.n];
  const Fl: [number, number] = [it.F[0] - OFF[0], it.F[1] - OFF[1]];
  const M = MOUTH;
  let x = 0, y = 0, s = 1, r = 0, sx = 1, sy = 1, lift = 0.12, skx = 0, moving = false;

  if (it.mode === "grow") {
    const g = [0.35, 0.72, 0.96, 1.08, 1.0][Math.min(k, 4)];
    x = Fl[0];
    y = Fl[1] + (1 - Math.min(g, 1)) * 250;
    s = g;
    r = lerp(it.r0 ?? 0, it.r, Math.min(1, k / 3));
    lift = 0.1;
    moving = k < 4;
  } else if (it.mode === "launch") {
    const U = [0.08, 0.28, 0.6, 1];
    const fl = 4;
    const u = k < fl ? U[k] : 1;
    x = lerp(M[0], Fl[0], u);
    y = lerp(M[1], Fl[1], u);
    s = k < fl ? [0.5, 0.7, 0.9, 1][k] : k === fl ? 1.06 : 1;
    r = k < fl ? 0.95 : it.r;
    lift = k < fl ? 0.9 - k * 0.15 : 0.12;
    moving = k <= fl;
    if (k >= fl && it.drift) {
      const a = Q(t) - it.t - fl / 12;
      x += it.drift[0] * a;
      y += it.drift[1] * a;
    }
    const dx = Fl[0] - M[0];
    const dy = Fl[1] - M[1];
    const dl = Math.hypot(dx, dy);
    for (let i = 0; i < 4; i++) {
      const kk = k - i;
      if (kk < 0 || kk >= 6) continue;
      const u2 = U[i];
      const px = lerp(M[0], Fl[0], u2) - (dx / dl) * 150;
      const py = lerp(M[1], Fl[1], u2) - (dy / dl) * 150;
      puff(c, px, py, (22 + i * 6) * [0.6, 1, 1.08, 1.08, 1.05, 1][kk], 120 + i, tl);
    }
  } else {
    const fl = 6;
    const u = clamp(k / fl);
    const e = eOut(u);
    moving = k <= fl;
    let cx = (M[0] + Fl[0]) / 2;
    let cy = Math.min(M[1], Fl[1]) + (it.arc ?? -200);
    if (it.mode === "swoop") {
      cx = Fl[0] + 60;
      cy = M[1] + 170;
    }
    x = bez(M[0], cx, Fl[0], e);
    y = bez(M[1], cy, Fl[1], e);
    if (it.mode === "flutter" && k < fl) {
      const nx = -(Fl[1] - M[1]);
      const ny = Fl[0] - M[0];
      const nl = Math.hypot(nx, ny);
      const w = Math.sin(k * 2.3) * 46 * (1 - u);
      x += (nx / nl) * w;
      y += (ny / nl) * w;
    }
    s = k < fl ? lerp(0.35, 1, e) : k === fl ? 1.06 : 1;
    r = lerp(it.r0 ?? 0, it.r, e);
    lift = (1 - e) * 0.8 + 0.12;
    if (it.mode === "lob" && k >= fl) {
      r = it.r + (Math.floor(tl * 6 + 1e-4) % 2 ? 6 : -6) * DEG;
      if (k === fl) {
        sx = 1.04;
        sy = 0.95;
      }
    }
    if (it.mode === "swoop" && Math.floor(tl * 6 + 1e-4) % 2) {
      sy = 0.74;
      skx = -0.12;
      r += 3 * DEG;
    }
    if (it.mode === "flutter") {
      sx = k < fl ? [1, 0.35][K(tl) % 2] : [1, 0.58][Math.floor(tl * 6 + 1e-4) % 2];
    }
  }

  if (it.n === "rocket") {
    const f = K(tl) % 2 ? imgs.flame0 : imgs.flame1;
    c.save();
    c.translate(x, y);
    c.rotate(r);
    c.scale(s, s);
    piece(c, f, 0, img.height * 0.46, {
      ay: 0,
      id: it.id + 50,
      t: tl,
      amp: 1.5,
      sh: false,
      sy: k < 4 ? 1.35 : 1,
    });
    c.restore();
  }

  piece(c, img, x, y, {
    rot: r,
    s,
    sx,
    sy,
    skx,
    ay: it.ay ?? 0.5,
    lift,
    id: it.id,
    t: tl,
    ...boil(moving),
  });
}

export interface LidTransform {
  a?: number;
  dx?: number;
  dy?: number;
  sx?: number;
  sy?: number;
  lift?: number;
  top?: number;
}

export interface HeadState {
  x: number;
  y: number;
  s: number;
  rot: number;
  lift?: number;
  sqx?: number;
  sqy?: number;
  stamp: number;
  snipX: number;
  band: boolean;
  wedge?: [number, number, number?];
  lidT?: LidTransform;
  spill?: boolean;
  spillT?: number;
  only?: string[];
  jaw?: number;
}

export function drawHead(c: any, t: number, S: HeadState, imgs: CollageImages): void {
  c.save();
  c.translate(S.x, S.y);
  c.rotate(S.rot);
  c.scale(S.s * (S.sqx || 1), S.s * (S.sqy || 1));
  c.translate(-PL.head_center[0], -PL.head_center[1]);

  if (S.wedge) {
    const [wx, wy, smear] = S.wedge;
    const dw = (sx: number, sy: number, a: number) => {
      c.save();
      c.globalAlpha = a;
      c.translate(WEDGE_BASE[0], WEDGE_BASE[1]);
      c.scale(sx, sy);
      c.translate(-WEDGE_BASE[0], -WEDGE_BASE[1]);
      c.drawImage(imgs.space_wedge, -OFF[0], LAY.space_wedge.y0 - OFF[1]);
      c.restore();
    };
    dw(wx, wy, 1);
    if (smear) {
      dw(wx * 0.97, wy * 0.78, 0.7);
      dw(wx * 0.93, wy * 0.52, 0.5);
    }
  }

  const L = S.lidT || { a: 0, dx: 0, dy: 0 };
  const drawLid = () => {
    c.save();
    c.translate(HG[0] + (L.dx || 0), HG[1] + (L.dy || 0));
    c.rotate(L.a || 0);
    c.scale(L.sx || 1, L.sy || 1);
    c.translate(-HG[0], -HG[1]);
    c.drawImage(imgs.p_lid, 0, 0);
    drawCutOverlay(c, true, S.stamp, S.snipX, S.band);
    c.restore();
  };

  if (!L.top) drawLid();

  if (S.spill) {
    for (const it of SPILL) {
      if (!S.only || S.only.includes(it.n)) {
        drawSpill(c, S.spillT ?? t, it, imgs, t);
      }
    }
  }

  noShadow(c);
  drawCavity(c);
  c.drawImage(imgs.p_face, 0, 0);
  drawCutOverlay(c, false, S.stamp, S.snipX, S.band);

  const j = S.jaw || 0;
  c.save();
  c.translate(JAWH[0], JAWH[1] + j * 92);
  c.rotate(j * 9.5 * DEG);
  c.translate(-JAWH[0], -JAWH[1]);
  drawJawPiece(c, imgs, j > 0);
  c.restore();

  if (L.top) drawLid();
  brad(c, HG[0], HG[1]);
  c.restore();
  noShadow(c);
}
