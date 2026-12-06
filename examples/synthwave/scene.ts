import {
  W,
  H,
  FPS,
  HORIZON,
  CUES,
  clamp,
  lerp,
  smooth,
  eInOutSine,
  eOutExpo,
  eOutCubic,
  eInQuart,
  mulberry32,
  hash1,
  HIT,
  FS,
  FSTOP,
  FIG,
  F9,
  KICKS,
  neonLevel,
  speed,
  camZ,
  carGap,
  carX,
  carZat,
  LANE,
  projectPoint,
  type CamState,
} from "./camera";

// ---------- Precomputed Palm Geometry ----------
interface Frond {
  pts: [number, number][];
  leaflets: [number, number, number, number, number, number][]; // tri: x0,y0, ex,ey, x1,y1
}
interface PalmShape {
  trunk: [number, number][];
  tx: number;
  ty: number;
  fronds: Frond[];
  rimDir: number;
}

function buildPalmShape(seed: number, rimDir: number): PalmShape {
  const r = mulberry32(seed);
  // Normalized palm box: width 1.0 (x in -0.5..0.5), height 2.0 (y in 0 at base -> 2.0 at top)
  const lean = (r() - 0.5) * 0.22 - rimDir * 0.08;
  const bx = -lean * 0.3;
  const by = 0;
  const tx = lean;
  const ty = 2.0 * (1 - 0.31); // 1.38
  const cx = -lean * 0.1;
  const cy = 2.0 * (1 - 0.72); // 0.56
  const pt = (k: number): [number, number] => [
    (1 - k) * (1 - k) * bx + 2 * (1 - k) * k * cx + k * k * tx,
    (1 - k) * (1 - k) * by + 2 * (1 - k) * k * cy + k * k * ty,
  ];
  const N = 22;
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const [x, y] = pt(k);
    const [x2, y2] = pt(Math.min(1, k + 0.02));
    let nx = -(y2 - y);
    let ny = x2 - x;
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const wdt = lerp(0.038, 0.019, k) * (1 + 0.1 * Math.max(0, Math.sin(k * 90)));
    L.push([x + nx * wdt, y + ny * wdt]);
    R.push([x - nx * wdt, y - ny * wdt]);
  }
  const trunk: [number, number][] = [...L, ...R.reverse()];

  const fronds: Frond[] = [];
  const NF = 12;
  for (let f = 0; f < NF; f++) {
    const a = -Math.PI * 1.02 + (f / (NF - 1)) * Math.PI * 1.04 + (r() - 0.5) * 0.22;
    const len = 0.36 + r() * 0.16;
    const droop = (0.18 + r() * 0.22) * (0.35 + 0.65 * Math.abs(Math.cos(a)));
    // In screen y-down, frond droops downward (-y in palm y-up)
    const sp = (s: number): [number, number] => [
      tx + Math.cos(a) * len * s,
      ty - (Math.sin(a) * len * s * 0.6 + droop * s * s),
    ];
    const pts: [number, number][] = [];
    for (let i = 0; i <= 10; i++) pts.push(sp(i / 10));
    const leaflets: [number, number, number, number, number, number][] = [];
    for (let i = 2; i <= 18; i++) {
      const s = i / 18;
      const [x, y] = sp(s);
      const [x2, y2] = sp(Math.min(1, s + 0.04));
      const ang = Math.atan2(y2 - y, x2 - x);
      const ll = 0.1 * Math.sin(Math.PI * Math.min(1, s * 1.08)) * (0.8 + 0.4 * r());
      for (const side of [-1, 1]) {
        const la = ang + side * (1.0 + 0.25 * r()) + 0.3 * side * s;
        const ex = x + Math.cos(la) * ll * 0.8 + Math.cos(ang) * ll * 0.55;
        const ey = y + Math.sin(la) * ll * 0.8 - ll * 0.45 * s + Math.sin(ang) * ll * 0.55;
        leaflets.push([
          x - Math.cos(ang) * 0.008,
          y - Math.sin(ang) * 0.008,
          ex,
          ey,
          x + Math.cos(ang) * 0.014,
          y + Math.sin(ang) * 0.014,
        ]);
      }
    }
    fronds.push({ pts, leaflets });
  }
  return { trunk, tx, ty, fronds, rimDir };
}

const PALM_SHAPES: Record<string, PalmShape[]> = {
  "-1": [buildPalmShape(11, 1), buildPalmShape(23, 1)],
  "1": [buildPalmShape(37, -1), buildPalmShape(51, -1)],
};

const PALM_H = 13.5;
const PALM_W = PALM_H * 0.5;

interface PalmInst {
  x: number;
  z: number;
  s: number;
  side: number;
  late: boolean;
  shape: PalmShape;
}

const HERO_PALMS: PalmInst[] = CUES.palm_pass.map((tp, i) => {
  const side = CUES.palm_side[i];
  const late = tp > CUES.slam;
  const s = 0.9 + 0.25 * hash1(i + 9);
  return {
    x: side * (late ? 22 + 3 * hash1(i + 3) : 8.2 + 1.6 * hash1(i + 3)),
    z: camZ(tp + 0.22),
    s,
    side,
    late,
    shape: PALM_SHAPES[String(side)][i % 2],
  };
});

const ROW_PALMS: PalmInst[] = [];
{
  const z0 = camZ(1.0) - 12;
  const z1 = camZ(6.4);
  const SP = 21;
  for (const side of [-1, 1]) {
    for (
      let z = z0 - (side > 0 ? SP / 2 : 0), i = 0;
      z > z1;
      z -= SP * (0.85 + 0.3 * hash1(i * 5 + side + 40)), i++
    ) {
      ROW_PALMS.push({
        x: side * (14.5 + 3.5 * hash1(i * 3 + side + 70)),
        z,
        s: 0.8 + 0.35 * hash1(i * 7 + side + 90),
        side,
        late: false,
        shape: PALM_SHAPES[String(side)][(i + (side > 0 ? 1 : 0)) % 2],
      });
    }
  }
}

// ---------- Precomputed Roadside Reflector Posts ----------
const POST_X = 6.25;
const POST_SP = 8;
const CAP_L = 0.16;
const POST_ZS: number[] = [];
for (let z = camZ(0) - 3; z > camZ(10.5) - 1150; z -= POST_SP) {
  POST_ZS.push(z);
}

// ---------- Precomputed Lofted Hero Car Mesh ----------
interface CarFace {
  verts: [number, number, number][];
  kind: "body" | "tyre" | "wing" | "louvre" | "exhaust" | "plate" | "tail";
  avgZ: number;
}

function buildCarFaces(): CarFace[] {
  const faces: CarFace[] = [];

  // Exact v3 lofted body stations from 10-synthwave/index.html
  // [z, hw, ys, yb, hg, yr, hr]
  const stations = [
    [0, 0.95, 0.3, 0.84, 0.8, 0.9, 0.78],
    [-0.08, 1.0, 0.24, 0.88, 0.82, 0.94, 0.8],
    [-0.95, 1.0, 0.22, 0.92, 0.78, 0.97, 0.74],
    [-1.75, 0.99, 0.22, 0.93, 0.76, 1.3, 0.54],
    [-2.65, 0.96, 0.22, 0.92, 0.76, 1.31, 0.55],
    [-3.25, 0.94, 0.22, 0.86, 0.74, 0.9, 0.72],
    [-4.3, 0.86, 0.26, 0.6, 0.7, 0.64, 0.66],
  ];

  const rings = stations.map(([z, hw, ys, yb, hg, yr, hr]) => {
    const pts: [number, number][] = [
      [0, ys],
      [hw - 0.1, ys],
      [hw, ys + 0.1],
      [hw, yb],
      [hw - 0.07, yb + 0.045],
      [hg, yb + 0.065],
      [hr, yr],
      [0, yr + 0.015],
    ];
    const r: [number, number, number][] = pts.map(([x, y]) => [x, y, z]);
    for (let i = pts.length - 2; i > 0; i--) {
      r.push([-pts[i][0], pts[i][1], z]);
    }
    return r;
  });

  const n = rings[0].length;
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      const v0 = rings[k][i];
      const v1 = rings[k + 1][i];
      const v2 = rings[k + 1][ni];
      const v3 = rings[k][ni];
      faces.push({
        verts: [v0, v1, v2, v3],
        kind: "body",
        avgZ: (v0[2] + v1[2] + v2[2] + v3[2]) * 0.25,
      });
    }
  }
  // Rear cap (k = 0)
  faces.push({
    verts: [...rings[0]],
    kind: "body",
    avgZ: 0,
  });

  // Helper to add a box
  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    kind: CarFace["kind"]
  ) => {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy - h / 2, y1 = cy + h / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const boxFaces: [number, number, number][][] = [
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], // rear (+z)
      [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], // top (+y)
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], // left (-x)
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], // right (+x)
    ];
    for (const verts of boxFaces) {
      faces.push({
        verts,
        kind,
        avgZ: verts.reduce((s, v) => s + v[2], 0) / 4,
      });
    }
  };

  // Tyres (4 wheels)
  for (const sd of [-1, 1]) {
    for (const wz of [-0.8, -3.45]) {
      addBox(sd * 0.82, 0.33, wz, 0.3, 0.64, 0.64, "tyre");
    }
  }
  // Rear wing blade + end plates + struts
  addBox(0, 1.165, -0.2, 1.86, 0.04, 0.34, "wing");
  for (const sd of [-1, 1]) {
    addBox(sd * 0.93, 1.13, -0.2, 0.03, 0.16, 0.4, "wing");
    addBox(sd * 0.5, 1.03, -0.24, 0.045, 0.24, 0.07, "wing");
  }
  // 4 Rear louvres
  for (let k = 0; k < 4; k++) {
    addBox(0, 0.675 + k * 0.042, 0.03, 1.8, 0.018, 0.05, "louvre");
  }

  return faces;
}

const CAR_FACES = buildCarFaces();

// ---------- Draw 3D World Objects (Posts, Palms, Car, Launch Trails, Oncoming Headlights) ----------
export function drawWorldObjects(ctx: any, t: number, cam: CamState) {
  const { fr, ts, S0, uS, stepped, P } = cam;

  // Beat pulse energy
  let lastK = -99, amp = 0, bAge = 99, bAmp = 0;
  for (const k of KICKS) {
    if (fr >= HIT(k)) {
      lastK = k;
      amp = k === CUES.drop || k === CUES.outro ? 1.0 : 0.38;
    }
  }
  if (fr < FS) {
    for (const [k, a2] of CUES.build_pulses) {
      if (fr >= HIT(k)) {
        lastK = k;
        amp = a2;
        bAge = ts - k;
        bAmp = a2;
      }
    }
  }
  const pulseAge = Math.max(0, ts - lastK);
  const postStr = stepped ? 1 : 1 + (speed(ts) * 0.5) / FPS / CAP_L;
  const postGlow =
    1 +
    1.6 * bAmp * Math.exp(-bAge * 6) +
    (fr >= FS ? 0.8 * amp * Math.exp(-pulseAge * 6) : 0);

  // 1) Roadside reflector posts (back-to-front)
  const cz = cam.pos[2];
  const postItems: { z: number; x: number; cyan: boolean; dist: number }[] = [];
  for (let k = 0; k < POST_ZS.length; k++) {
    const z = POST_ZS[k];
    const dz = cz - z;
    if (dz < 1.2 || dz > 520) continue;
    for (const sd of [-1, 1]) {
      const px = sd < 0 ? -POST_X - 2.5 : POST_X;
      postItems.push({
        z,
        x: px,
        cyan: (k + (sd > 0 ? 1 : 0)) % 2 === 0,
        dist: dz,
      });
    }
  }
  postItems.sort((a, b) => b.dist - a.dist);

  for (const p of postItems) {
    const [bx, by, bd] = projectPoint(cam, p.x, 0, p.z);
    const [tx, ty] = projectPoint(cam, p.x, 0.86, p.z);
    const [cx0, cy0] = projectPoint(cam, p.x, 0.95, p.z + (CAP_L * 0.5) * postStr);
    const [cx1, cy1] = projectPoint(cam, p.x, 0.95, p.z - (CAP_L * 0.5) * postStr);
    if (bd <= 0.5 || bx < -120 || bx > W + 120) continue;

    const fog = smooth((p.dist - 150) / 400);
    const alpha = clamp((1 - fog * 0.72) * smooth((p.dist - 1.2) / 3), 0, 1);
    if (alpha < 0.02) continue;

    const hPx = Math.max(1.5, Math.abs(by - ty));
    const wPx = Math.max(1.2, hPx * 0.11);

    // Dark post body
    ctx.strokeStyle = `rgba(30,10,48,${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = wPx;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // Glowing cyan/magenta cap stretched along z
    const capCol = p.cyan ? [54, 232, 255] : [255, 43, 214];
    const glowScale = Math.min(2.2, postGlow / Math.pow(postStr, 0.35));
    const capW = Math.max(2.2, hPx * 0.22);

    // Outer halo
    ctx.strokeStyle = `rgba(${capCol[0]},${capCol[1]},${capCol[2]},${(alpha * 0.38 * Math.min(1, glowScale)).toFixed(3)})`;
    ctx.lineWidth = capW * 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx0, cy0);
    ctx.lineTo(cx1, cy1);
    ctx.stroke();

    // Hot core
    ctx.strokeStyle = `rgba(${Math.min(255, Math.round(capCol[0] * 0.7 + 80))},${Math.min(255, Math.round(capCol[1] * 0.7 + 80))},${Math.min(255, Math.round(capCol[2] * 0.7 + 80))},${(alpha * 0.95).toFixed(3)})`;
    ctx.lineWidth = capW;
    ctx.beginPath();
    ctx.moveTo(cx0, cy0);
    ctx.lineTo(cx1, cy1);
    ctx.stroke();
  }
  ctx.lineCap = "butt";

  // 2) Palm Trees (rowPalms before slam + hero palms), depth-sorted back-to-front
  const visiblePalms: { inst: PalmInst; dist: number }[] = [];
  const addPalm = (inst: PalmInst) => {
    const dz = cz - inst.z;
    if (dz < 2.0 || dz > 420) return;
    visiblePalms.push({ inst, dist: dz });
  };
  for (const p of HERO_PALMS) addPalm(p);
  if (fr < FS) {
    for (const p of ROW_PALMS) addPalm(p);
  }
  visiblePalms.sort((a, b) => b.dist - a.dist);

  for (const { inst } of visiblePalms) {
    const [bx, by, bd] = projectPoint(cam, inst.x, -0.2, inst.z);
    const [tx, ty] = projectPoint(cam, inst.x, PALM_H * inst.s - 0.2, inst.z);
    if (bd <= 1.0) continue;
    const hPx = by - ty;
    if (hPx < 14 || hPx > 3200) continue;
    const wPx = hPx * 0.5;
    if (bx + wPx * 0.9 < -80 || bx - wPx * 0.9 > W + 80) continue;

    let alpha = smooth((inst.z < cz - 2 ? (cz - inst.z - 2) / 3 : 0));
    // Fade distant palms into horizon haze
    alpha *= 1 - 0.72 * smooth((bd - 140) / 260);
    if (inst.late) {
      const [sxEdge] = projectPoint(
        cam,
        inst.x - inst.side * (PALM_W * 0.5) * inst.s,
        PALM_H * inst.s * 0.8,
        inst.z
      );
      const lx = 960 + (sxEdge - 960) / P;
      alpha *= inst.side < 0 ? smooth((250 - lx) / 160) : smooth((lx - 1670) / 160);
    }
    if (alpha < 0.02) continue;

    drawPalmSprite(ctx, inst.shape, bx, by, wPx, hPx, alpha);
  }

  // 3) Oncoming near-miss headlights (1.0 - 2.3s)
  const ONC = CUES.oncoming;
  const aheadFn = (tt: number) => camZ(tt) - camZ(ONC.pass) + ONC.v * (ONC.pass - tt);
  const zrFn = (tt: number) => cam.pos[2] - aheadFn(tt);
  const sOnc = aheadFn(ts);
  if (fr < FS && !(stepped && fr >= 30) && sOnc >= 0.7 && sOnc <= 600 && t >= ONC.start) {
    const hh = (0.5 / FPS / 2) * 3;
    const r = clamp(150 / sOnc, 1.7, 18);
    const I =
      smooth((sOnc - 0.7) / 2.6) *
      clamp(0.3 + 7 / sOnc, 0.3, 1.1) *
      smooth((t - ONC.start) / 0.2);
    const reflLen = Math.min(320, 14 + 4200 / sOnc);

    for (let i = 0; i < 2; i++) {
      const lx = ONC.x + (i ? ONC.half : -ONC.half);
      const [ax, ay, ad] = projectPoint(cam, lx, ONC.y, zrFn(ts - hh));
      const [bx, by, bd] = projectPoint(cam, lx, ONC.y, zrFn(ts + hh));
      const [, yc] = projectPoint(cam, lx, 0, zrFn(ts));
      if (ad <= 0.1 || bd <= 0.1) continue;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;

      // Wet-road vertical reflection streak
      const rgRefl = ctx.createLinearGradient(mx, yc, mx, yc + reflLen);
      rgRefl.addColorStop(0, `rgba(60,210,255,${(0.45 * I).toFixed(3)})`);
      rgRefl.addColorStop(0.4, `rgba(40,180,255,${(0.22 * I).toFixed(3)})`);
      rgRefl.addColorStop(1, "rgba(40,180,255,0)");
      ctx.fillStyle = rgRefl;
      ctx.fillRect(mx - r * 1.4, yc, r * 2.8, reflLen);

      // Horizontal anamorphic cyan flare
      const anaW = 160 + 24 * r;
      const ag = ctx.createLinearGradient(mx - anaW, my, mx + anaW, my);
      ag.addColorStop(0, "rgba(64,190,255,0)");
      ag.addColorStop(0.5, `rgba(120,235,255,${(0.65 * I).toFixed(3)})`);
      ag.addColorStop(1, "rgba(64,190,255,0)");
      ctx.fillStyle = ag;
      ctx.fillRect(mx - anaW, my - Math.max(1.5, r * 0.22), anaW * 2, Math.max(3, r * 0.44));

      // Halo glow
      const hr = r * 5 + 22;
      const hg = ctx.createRadialGradient(mx, my, 0, mx, my, hr);
      hg.addColorStop(0, `rgba(220,255,255,${Math.min(1, 0.9 * I).toFixed(3)})`);
      hg.addColorStop(0.22, `rgba(80,220,255,${Math.min(1, 0.55 * I).toFixed(3)})`);
      hg.addColorStop(1, "rgba(40,160,255,0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(mx, my, hr, 0, Math.PI * 2);
      ctx.fill();

      // Blazing core motion streak
      ctx.strokeStyle = `rgba(235,255,255,${Math.min(1, I).toFixed(3)})`;
      ctx.lineWidth = r * 1.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  // 4) Launch light trails (after slam)
  if (ts >= S0) {
    drawLaunchTrails(ctx, cam, fr >= FS ? 0.35 * amp * Math.exp(-pulseAge * 5) : 0);
  }

  // 5) The Hero Car
  const gap = carGap(ts);
  const cxw = carX(ts);
  const czw = camZ(ts) - gap;
  const carVis = gap < 1100 && ts < CUES.car_vanish + 1 / 60;
  if (carVis) {
    const antic = fr >= FS - 2 && fr < FS;
    const lkr = (ts - LANE[0]) / (LANE[1] - LANE[0]);
    const swv = lkr > 0 && lkr < 1 && ts < S0 ? Math.sin(Math.PI * lkr) : 0;
    const cPos: [number, number, number] = [
      cxw,
      0.012 * Math.sin(ts * 13.0) - (antic ? 0.04 : 0),
      czw,
    ];
    const cRot: [number, number, number] = [
      antic ? -0.012 : 0,
      -0.035 * Math.cos(Math.min(ts, S0) * 0.8 + 1.2) + 0.12 * swv,
      0.01 * Math.sin(ts * 1.7) - 0.03 * swv,
    ];
    const tl = antic
      ? 2.5
      : fr < FS
        ? 1 + 1.4 * bAmp * Math.exp(-bAge * 7)
        : 1 + 2.6 * Math.exp(-uS * 2.2);
    const exI = antic ? 2.2 : fr >= FS ? 1 + 1.5 * Math.exp(-uS * 3) : 1;
    const sil = fr >= FS ? (fr < FS + 3 ? 1 : Math.exp(-(uS - 0.1) * 9)) : 0;
    drawHeroCar(ctx, cam, cPos, cRot, tl, exI, sil);
  }
}

function drawPalmSprite(
  ctx: any,
  shape: PalmShape,
  bx: number,
  by: number,
  wPx: number,
  hPx: number,
  alpha: number
) {
  const sx = wPx;
  const sy = hPx * 0.5;
  const passes: [number, string][] = [
    [shape.rimDir * wPx * 0.012, `rgba(255,60,185,${(alpha * 0.92).toFixed(3)})`],
    [0, `rgba(10,1,24,${alpha.toFixed(3)})`],
  ];

  for (const [dx, col] of passes) {
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Trunk
    ctx.beginPath();
    shape.trunk.forEach(([px, py], i) => {
      const x = bx + dx + px * sx;
      const y = by - py * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();

    // Fronds + feather leaflets
    ctx.lineWidth = Math.max(1.2, wPx * 0.012);
    for (const f of shape.fronds) {
      ctx.beginPath();
      f.pts.forEach(([px, py], i) => {
        const x = bx + dx + px * sx;
        const y = by - py * sy;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.beginPath();
      for (const [x0, y0, ex, ey, x1, y1] of f.leaflets) {
        ctx.moveTo(bx + dx + x0 * sx, by - y0 * sy);
        ctx.lineTo(bx + dx + ex * sx, by - ey * sy);
        ctx.lineTo(bx + dx + x1 * sx, by - y1 * sy);
        ctx.closePath();
      }
      ctx.fill();
    }

    // Crown hub
    ctx.beginPath();
    ctx.arc(bx + dx + shape.tx * sx, by - shape.ty * sy, Math.max(2, wPx * 0.028), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHeroCar(
  ctx: any,
  cam: CamState,
  cPos: [number, number, number],
  cRot: [number, number, number],
  tl: number,
  exI: number,
  sil: number
) {
  const [rx, ry, rz] = cRot;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const toWorld = (v: [number, number, number]): [number, number, number] => {
    // Rotate Z -> X -> Y (approx small angles)
    const x1 = v[0] * cz - v[1] * sz;
    const y1 = v[0] * sz + v[1] * cz;
    const z1 = v[2];
    const y2 = y1 * cx - z1 * sx;
    const z2 = y1 * sx + z1 * cx;
    const x3 = x1 * cy + z2 * sy;
    const z3 = -x1 * sy + z2 * cy;
    return [cPos[0] + x3, cPos[1] + y2, cPos[2] + z3];
  };

  // Transform & sort faces back-to-front
  const projected: {
    pts: [number, number][];
    depth: number;
    kind: CarFace["kind"];
    color: string;
    stroke?: string;
    strokeW?: number;
  }[] = [];

  for (const f of CAR_FACES) {
    const wv = f.verts.map(toWorld);
    const pv = wv.map(([wx, wy, wz]) => projectPoint(cam, wx, wy, wz));
    if (pv.some((p) => p[2] <= 0.1)) continue;
    const depth = pv.reduce((s, p) => s + p[2], 0) / pv.length;

    // Face normal from first 3 world verts
    const e1 = [wv[1][0] - wv[0][0], wv[1][1] - wv[0][1], wv[1][2] - wv[0][2]];
    const e2 = [wv[2][0] - wv[0][0], wv[2][1] - wv[0][1], wv[2][2] - wv[0][2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1];
    let ny = e1[2] * e2[0] - e1[0] * e2[2];
    let nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    // View vector from face center to camera
    const fcx = wv.reduce((s, v) => s + v[0], 0) / wv.length;
    const fcy = wv.reduce((s, v) => s + v[1], 0) / wv.length;
    const fcz = wv.reduce((s, v) => s + v[2], 0) / wv.length;
    let vx = cam.pos[0] - fcx;
    let vy = cam.pos[1] - fcy;
    let vz = cam.pos[2] - fcz;
    const vl = Math.hypot(vx, vy, vz) || 1;
    vx /= vl; vy /= vl; vz /= vl;

    let nv = nx * vx + ny * vy + nz * vz;
    if (nv < 0) {
      nx = -nx; ny = -ny; nz = -nz;
      nv = -nv;
    }

    const fr = Math.pow(1 - clamp(nv, 0, 1), 3);
    const up = clamp(ny, 0, 1);

    let r = 3, g = 1, b = 8;
    if (f.kind === "tyre") {
      r = Math.round((0.006 + fr * 0.22) * 255);
      g = Math.round((0.004 + fr * 0.044) * 255);
      b = Math.round((0.01 + fr * 0.154) * 255);
    } else if (sil > 0.01) {
      r = Math.round(lerp(3, 2, sil));
      g = 0;
      b = Math.round(lerp(8, 6, sil));
    } else {
      const zLocal = f.avgZ;
      const topMix = up * (0.02 + 0.8 * fr) * (0.4 + 0.6 * smooth(-zLocal / 2.6));
      const flankMix = fr * (1 - up) * 1.1;
      r = Math.round(clamp(0.012 + topMix * 1.0 + flankMix * 1.0, 0, 1) * 255);
      g = Math.round(clamp(0.004 + topMix * 0.34 + flankMix * 0.14, 0, 1) * 255);
      b = Math.round(clamp(0.03 + topMix * 0.62 + flankMix * 0.86, 0, 1) * 255);
    }

    projected.push({
      pts: pv.map((p) => [p[0], p[1]]),
      depth,
      kind: f.kind,
      color: `rgb(${r},${g},${b})`,
      stroke:
        f.kind === "body" && sil > 0.1
          ? `rgba(255,61,207,${(sil * 0.9).toFixed(3)})`
          : f.kind === "body" || f.kind === "wing"
            ? "rgba(255,60,195,0.22)"
            : undefined,
      strokeW: sil > 0.1 ? 2.2 : 0.8,
    });
  }

  projected.sort((a, b) => b.depth - a.depth);
  for (const p of projected) {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    p.pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    if (p.stroke) {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.strokeW || 1;
      ctx.stroke();
    }
  }

  // Rear crisp magenta pinstripes (y = 0.805 and y = 0.40)
  for (const [py, hw, alpha] of [
    [0.805, 0.96, 0.85],
    [0.4, 0.88, 0.45],
  ] as [number, number, number][]) {
    const [x0, y0, d0] = projectPoint(cam, ...toWorld([-hw, py, 0.01]));
    const [x1, y1, d1] = projectPoint(cam, ...toWorld([hw, py, 0.01]));
    if (d0 > 0.2 && d1 > 0.2) {
      ctx.strokeStyle = `rgba(255,155,232,${alpha})`;
      ctx.lineWidth = Math.max(1, 24 / d0);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  // Rear license plate "NDR 86" (0, 0.50, 0.01)
  const [plL, plT, plD] = projectPoint(cam, ...toWorld([-0.26, 0.565, 0.012]));
  const [plR, plB] = projectPoint(cam, ...toWorld([0.26, 0.435, 0.012]));
  if (plD > 0.2 && plR - plL > 6) {
    const pw = plR - plL;
    const ph = plB - plT;
    const pg = ctx.createLinearGradient(plL, plT, plL, plB);
    pg.addColorStop(0, "#4b435c");
    pg.addColorStop(1, "#2a223b");
    ctx.fillStyle = pg;
    ctx.fillRect(plL, plT, pw, ph);
    ctx.strokeStyle = "#6b5990";
    ctx.lineWidth = Math.max(1, pw * 0.02);
    ctx.strokeRect(plL, plT, pw, ph);
    if (pw > 26) {
      ctx.fillStyle = "#c8bde0";
      ctx.font = `700 ${Math.max(8, Math.round(ph * 0.62))}px Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("NDR 86", (plL + plR) * 0.5, (plT + plB) * 0.5 + 1);
    }
  }

  // Twin glowing exhaust discs (sd * 0.56, 0.33, 0.092)
  for (const sd of [-1, 1]) {
    const [ex, ey, ed] = projectPoint(cam, ...toWorld([sd * 0.56, 0.33, 0.092]));
    if (ed > 0.2) {
      const er = Math.max(1.5, (0.045 / ed) * (H * 0.5 / cam.tanHalfFov));
      const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * 3.2);
      eg.addColorStop(0, `rgba(255,140,55,${clamp(0.75 * exI, 0, 1).toFixed(3)})`);
      eg.addColorStop(0.4, `rgba(255,70,20,${clamp(0.45 * exI, 0, 1).toFixed(3)})`);
      eg.addColorStop(1, "rgba(255,40,10,0)");
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(ex, ey, er * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Full-width glowing crimson taillight bar (width 1.74, height 0.19 at y=0.74, z=0.015)
  const [tlL, tlT, tlD] = projectPoint(cam, ...toWorld([-0.87, 0.825, 0.018]));
  const [tlR, tlB] = projectPoint(cam, ...toWorld([0.87, 0.655, 0.018]));
  if (tlD > 0.2) {
    const tw = tlR - tlL;
    const th = Math.max(2, tlB - tlT);
    const tcx = (tlL + tlR) * 0.5;
    const tcy = (tlT + tlB) * 0.5;

    // Wide red bloom around taillight bar
    const br = Math.max(18, tw * 0.85);
    const tg = ctx.createRadialGradient(tcx, tcy, th * 0.4, tcx, tcy, br);
    tg.addColorStop(0, `rgba(255,20,40,${clamp(0.65 * tl * 0.6, 0, 0.88).toFixed(3)})`);
    tg.addColorStop(0.4, `rgba(255,10,30,${clamp(0.28 * tl * 0.5, 0, 0.48).toFixed(3)})`);
    tg.addColorStop(1, "rgba(255,0,25,0)");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.ellipse(tcx, tcy, br, br * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp crimson bar
    ctx.fillStyle = "#ff0818";
    ctx.fillRect(tlL, tlT, tw, th);

    // Hot white-pink core strip inside taillight
    const hotA = clamp(0.45 + Math.max(tl - 1, 0) * 0.35, 0.45, 1);
    ctx.fillStyle = `rgba(255,190,195,${hotA.toFixed(3)})`;
    ctx.fillRect(tlL + tw * 0.03, tcy - th * 0.22, tw * 0.94, th * 0.44);

    // Louver dark slits over taillight bar
    ctx.fillStyle = "rgba(18,2,28,0.68)";
    for (let k = 0; k < 3; k++) {
      const ly = tlT + th * ((k + 1) / 4);
      ctx.fillRect(tlL, ly - th * 0.05, tw, Math.max(1, th * 0.1));
    }
  }
}

function drawLaunchTrails(ctx: any, cam: CamState, kick: number) {
  const { ts, S0 } = cam;
  const cz = camZ(ts);
  const gap = carGap(ts);
  const zStart = carZat(S0);
  const dN = Math.max(2.5, cz - zStart);
  const dF = Math.min(gap, 1150);
  if (dN >= dF) return;

  const cx0 = carX(S0);
  const cy = 0.74;
  const STEPS = 28;

  for (const sd of [-1, 1]) {
    const lx = cx0 + sd * 0.62;
    const pts: [number, number, number][] = [];
    for (let j = 0; j <= STEPS; j++) {
      const d = dN * Math.pow(dF / dN, j / STEPS);
      const z = cz - d;
      const [sx, sy, sd2] = projectPoint(cam, lx, cy, z);
      if (sd2 <= 0.2) continue;
      // Approximate age
      let lo = S0, hi = ts;
      for (let it = 0; it < 14; it++) {
        const m = (lo + hi) * 0.5;
        if (carZat(m) > z) lo = m;
        else hi = m;
      }
      const age = ts - hi;
      const I =
        (2.4 * Math.exp(-Math.max(gap - d, 0) / 40) +
          0.45 * Math.exp(-age * 0.4) +
          0.3 +
          kick) *
        smooth((d - 2.5) / 9);
      pts.push([sx, sy, I]);
    }
    if (pts.length < 2) continue;

    ctx.lineCap = "round";
    for (let j = 0; j < pts.length - 1; j++) {
      const [x0, y0, i0] = pts[j];
      const [x1, y1, i1] = pts[j + 1];
      const I = (i0 + i1) * 0.5;
      const frac = j / (pts.length - 1);
      const baseW = lerp(26, 3.5, Math.pow(frac, 0.55));

      // Outer crimson glow ribbon
      ctx.strokeStyle = `rgba(255,30,60,${clamp(I * 0.28, 0, 0.65).toFixed(3)})`;
      ctx.lineWidth = baseW * 2.4;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Core hot ribbon
      ctx.strokeStyle = `rgba(255,140,165,${clamp(I * 0.68, 0, 0.95).toFixed(3)})`;
      ctx.lineWidth = baseW * 0.65;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // White center filament
      ctx.strokeStyle = `rgba(255,235,240,${clamp(I * 0.55, 0, 0.9).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, baseW * 0.22);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  ctx.lineCap = "butt";
}

// ---------- Chrome Title Layout & Transforms ----------
export const TITLE_CY = 300;
export const TITLE_FS = 178;
export const TITLE_SX = 1.12;
export const TITLE_SH = -0.17; // top leans right

export function titleSlamState(t: number, cam: CamState) {
  const { fr, S0, uS, P } = cam;
  let sc = 1;
  let al = 0;
  if (fr >= FS - 2 && fr < FS) {
    const k = clamp((t - (S0 - 3 / 30)) / (3 / 30));
    sc = lerp(2.2, 1.0, eInQuart(k));
    al = fr === FS - 2 ? 0.6 : 1;
  } else if (fr >= FS) {
    sc = 1 - 0.045 * Math.sin(uS * 24) * Math.exp(-uS * 7.5);
    al = 1;
  }
  const flash = fr >= FS ? 0.22 * Math.exp(-uS * 13) : 0;
  const gk = (t - CUES.glint[0]) / (CUES.glint[1] - CUES.glint[0]);
  const gk2 = (t - CUES.glint_end[0]) / (CUES.glint_end[1] - CUES.glint_end[0]);
  const asp = 1400 / 195;
  const glint =
    gk > 0 && gk < 1
      ? lerp(-1.2, asp + 1.4, eInOutSine(gk))
      : gk2 > 0 && gk2 < 1
        ? lerp(-1.2, asp + 1.4, eInOutSine(gk2))
        : -9;

  // Apply overlay camera zoom P around (960, HORIZON = 615)
  const cy = HORIZON + (TITLE_CY - HORIZON) * P;
  const effSc = sc * P;
  const halfH = 95 * effSc;
  const halfW = 700 * effSc;

  return {
    sc: effSc,
    al,
    flash,
    glint,
    cy,
    topY: cy - halfH,
    botY: cy + halfH,
    leftX: W * 0.5 - halfW,
    rightX: W * 0.5 + halfW,
  };
}

function setupTitleTransform(ctx: any, cy: number, sc: number) {
  ctx.translate(W * 0.5, cy);
  ctx.scale(sc * TITLE_SX, sc);
  ctx.transform(1, 0, TITLE_SH, 1, 0, 0);
  ctx.font = `900 ${TITLE_FS}px "Arial", "Bahnschrift", sans-serif`;
  ctx.letterSpacing = "10px";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
}

// Back 3D purple extrusion + neon magenta rim behind the chrome face
export function drawChromeBack(ctx: any, t: number, cam: CamState) {
  const st = titleSlamState(t, cam);
  if (st.al <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = st.al;
  setupTitleTransform(ctx, st.cy, st.sc);
  ctx.lineJoin = "round";

  const N = 14;
  const dx = 0.35;
  const dy = 1.2;

  // Back neon magenta halo around deepest extrusion
  ctx.save();
  ctx.shadowColor = "rgba(255,0,176,0.95)";
  ctx.shadowBlur = 22;
  ctx.strokeStyle = "#ff49d6";
  ctx.lineWidth = 4.5;
  ctx.strokeText("NEON DRIVE", N * dx, N * dy);
  ctx.restore();

  // 14-layer purple/violet 3D extrusion
  for (let k = N; k >= 1; k--) {
    const q = k / N;
    const r = Math.round(lerp(92, 20, q));
    const g = Math.round(lerp(16, 3, q));
    const b = Math.round(lerp(128, 44, q));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillText("NEON DRIVE", k * dx, k * dy);
  }

  // Deep dark outer outline framing the chrome face
  ctx.strokeStyle = "#0a0014";
  ctx.lineWidth = 10;
  ctx.strokeText("NEON DRIVE", 0, 0);
  ctx.restore();
}

// White face mask for Kage chrome shader LayerEffect
export function drawChromeFaceMask(ctx: any, t: number, cam: CamState) {
  const st = titleSlamState(t, cam);
  if (st.al <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = st.al;
  setupTitleTransform(ctx, st.cy, st.sc);
  ctx.lineJoin = "round";
  ctx.fillStyle = "#ffffff";
  ctx.fillText("NEON DRIVE", 0, 0);
  ctx.restore();
}

// ---------- Hand-crafted Cursive Brush Strokes for Neon "Midnight" ----------
// Coordinates in local box ~ [-340..+340, -100..+100], authentic Mr Dafoe cursive flow
interface PolyStroke {
  pts: [number, number][];
  cum: number[];
  len: number;
  s0: number;
}

function sampleCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  steps = 16
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const m = 1 - u;
    out.push([
      m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0],
      m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1],
    ]);
  }
  return out;
}

function buildCurve(start: [number, number], segs: [[number, number], [number, number], [number, number]][]): [number, number][] {
  const pts: [number, number][] = [start];
  let cur = start;
  for (const [c1, c2, end] of segs) {
    pts.push(...sampleCubic(cur, c1, c2, end, 14));
    cur = end;
  }
  return pts;
}

const MIDNIGHT_RAW: [number, number][][] = [
  // M (bold sweeping cursive capital M)
  buildCurve([-330, 32], [
    [[-310, 8], [-275, -62], [-252, -78]],
    [[-240, -86], [-248, -12], [-266, 46]],
    [[-252, 8], [-212, -58], [-186, -70]],
    [[-174, -76], [-188, -6], [-200, 38]],
    [[-184, 6], [-146, -50], [-126, -58]],
    [[-114, -62], [-132, 16], [-124, 42]],
    [[-118, 56], [-94, 48], [-76, 18]],
  ]),
  // i + d + n + i + g + h + t flowing cursive ribbon
  buildCurve([-76, 18], [
    // i
    [[-68, 2], [-62, -16], [-56, -24]],
    [[-64, 4], [-68, 36], [-54, 40]],
    [[-40, 44], [-24, 24], [-12, 6]],
    // d (clear round bowl closed against tall ascender stem)
    [[-10, -14], [-34, -18], [-32, 16]],
    [[-30, 44], [2, 42], [18, 6]],
    [[30, -24], [42, -78], [44, -96]],
    [[38, -60], [20, 12], [20, 38]],
    [[20, 48], [38, 38], [54, 12]],
    // n
    [[60, -8], [66, -20], [72, -22]],
    [[66, 0], [58, 28], [56, 38]],
    [[64, 8], [86, -22], [100, -22]],
    [[108, -22], [96, 22], [100, 38]],
    [[104, 48], [122, 36], [136, 12]],
    // i
    [[144, -4], [148, -18], [152, -22]],
    [[144, 4], [140, 34], [154, 40]],
    [[166, 44], [182, 24], [194, 4]],
    // g (bowl + descender loop)
    [[208, -18], [180, -22], [174, 8]],
    [[170, 34], [194, 42], [210, 12]],
    [[220, -10], [212, 48], [194, 96]],
    [[180, 130], [152, 122], [164, 90]],
    [[176, 58], [216, 30], [238, 0]],
    // h (tall loop + arch)
    [[258, -32], [280, -82], [272, -94]],
    [[262, -102], [244, -26], [234, 40]],
    [[244, 8], [266, -18], [280, -18]],
    [[290, -18], [276, 24], [282, 40]],
    [[288, 48], [308, 34], [326, -8]],
    // t (tall stroke + flick)
    [[340, -40], [354, -76], [358, -86]],
    [[346, -42], [328, 16], [332, 38]],
    [[336, 52], [362, 40], [386, 16]],
  ]),
  // First i dot
  buildCurve([-52, -52], [[[-46, -56], [-42, -48], [-48, -44]]]),
  // Second i dot
  buildCurve([156, -50], [[[162, -54], [166, -46], [160, -42]]]),
  // t crossbar flourish
  buildCurve([318, -38], [[[344, -44], [376, -50], [404, -52]]]),
];

const MIDNIGHT_STROKES: PolyStroke[] = [];
let MIDNIGHT_TOTAL = 0;
{
  let acc = 0;
  for (const pts of MIDNIGHT_RAW) {
    const cum: number[] = [0];
    let l = 0;
    for (let i = 1; i < pts.length; i++) {
      l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      cum.push(l);
    }
    MIDNIGHT_STROKES.push({ pts, cum, len: l, s0: acc });
    acc += l;
  }
  MIDNIGHT_TOTAL = acc;
}

function strokeMidnightRange(
  ctx: any,
  a: number,
  b: number,
  passes: [number, string][]
) {
  for (const [lw, col] of passes) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    for (const st of MIDNIGHT_STROKES) {
      const s0 = Math.max(a, st.s0) - st.s0;
      const e0 = Math.min(b, st.s0 + st.len) - st.s0;
      if (e0 <= s0 + 0.1) continue;

      ctx.beginPath();
      let started = false;
      for (let i = 1; i < st.pts.length; i++) {
        const d0 = st.cum[i - 1];
        const d1 = st.cum[i];
        if (d1 < s0 || d0 > e0) continue;
        const t0 = d1 > d0 ? clamp((s0 - d0) / (d1 - d0), 0, 1) : 0;
        const t1 = d1 > d0 ? clamp((e0 - d0) / (d1 - d0), 0, 1) : 1;
        const x0 = lerp(st.pts[i - 1][0], st.pts[i][0], t0);
        const y0 = lerp(st.pts[i - 1][1], st.pts[i][1], t0);
        const x1 = lerp(st.pts[i - 1][0], st.pts[i][0], t1);
        const y1 = lerp(st.pts[i - 1][1], st.pts[i][1], t1);
        if (!started) {
          ctx.moveTo(x0, y0);
          started = true;
        }
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    }
  }
}

function pointOnMidnight(dist: number): [number, number] | null {
  for (const st of MIDNIGHT_STROKES) {
    if (dist >= st.s0 && dist <= st.s0 + st.len) {
      const local = dist - st.s0;
      for (let i = 1; i < st.pts.length; i++) {
        if (st.cum[i] >= local) {
          const u = st.cum[i] > st.cum[i - 1] ? (local - st.cum[i - 1]) / (st.cum[i] - st.cum[i - 1]) : 0;
          return [
            lerp(st.pts[i - 1][0], st.pts[i][0], u),
            lerp(st.pts[i - 1][1], st.pts[i][1], u),
          ];
        }
      }
    }
  }
  return null;
}

const SCX = 1195;
const SCY = 470;
const SROT = -0.13;

// ---------- Draw Neon Script, Tagline, Lens Flare, Glints, and Neon Spill ----------
export function drawOverlays(ctx: any, t: number, cam: CamState) {
  const { fr, ts, fi, S0, ig, uS, P } = cam;
  const lvl = neonLevel(fr) * (fr >= FIG + 7 ? 0.97 + 0.03 * hash1(fi) : 1);
  const beat9 = fr >= F9 ? Math.exp(-(t - CUES.outro) * 4) : 0;

  // Apply overlay camera zoom P around (960, HORIZON = 615)
  ctx.save();
  ctx.translate(W * 0.5, HORIZON);
  ctx.scale(P, P);
  ctx.translate(-W * 0.5, -HORIZON);

  // 1) Neon pink spill onto chrome & horizon when struck
  const spillI =
    t >= ig
      ? (lvl >= 0.2 ? lvl : 0) * (0.24 + 0.3 * Math.exp(-(t - ig) * 3)) * (1 + 0.25 * beat9)
      : 0;
  if (spillI > 0.003) {
    ctx.save();
    ctx.translate(SCX - 30, SCY - 60);
    ctx.scale(1, 260 / 700);
    let rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 350);
    rg.addColorStop(0, `rgba(255,61,207,${Math.min(1, 0.4 * spillI).toFixed(3)})`);
    rg.addColorStop(0.45, `rgba(255,40,190,${Math.min(1, 0.15 * spillI).toFixed(3)})`);
    rg.addColorStop(1, "rgba(255,0,170,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 350, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(SCX, HORIZON + 3);
    ctx.scale(1.54, 1);
    rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 260);
    rg.addColorStop(0, `rgba(255,61,207,${Math.min(1, 0.3 * spillI).toFixed(3)})`);
    rg.addColorStop(0.4, `rgba(255,61,207,${Math.min(1, 0.12 * spillI).toFixed(3)})`);
    rg.addColorStop(1, "rgba(255,0,170,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 260, 0, Math.PI);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(SCX - 40, HORIZON + 2);
    ctx.scale(0.12, 1);
    rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 300);
    rg.addColorStop(0, `rgba(255,150,230,${Math.min(1, 0.26 * spillI).toFixed(3)})`);
    rg.addColorStop(1, "rgba(255,0,170,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, 300, 0, Math.PI);
    ctx.fill();
    ctx.restore();
  }

  // 2) Neon Script "Midnight"
  const [n0, n1] = CUES.neon_trace;
  const pTrace = t >= n0 ? eInOutSine((t - n0) / (n1 - n0)) : 0;
  if (pTrace > 0 || lvl > 0) {
    ctx.save();
    ctx.translate(SCX, SCY);
    ctx.rotate(SROT);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const back = Math.max(smooth(pTrace * 3), lvl > 0 ? 1 : 0);
    const drawn = lvl > 0 ? MIDNIGHT_TOTAL : pTrace * MIDNIGHT_TOTAL;

    // Dark tube backing silhouette for contrast over sunset
    if (back > 0) {
      strokeMidnightRange(ctx, 0, drawn, [
        [24, `rgba(18,0,36,${(back * 0.42).toFixed(3)})`],
        [14, `rgba(40,4,60,${(back * 0.62).toFixed(3)})`],
      ]);
    }

    // Unlit glass tube
    strokeMidnightRange(ctx, 0, drawn, [
      [11, "rgba(90,47,82,0.45)"],
      [4, "rgba(255,160,225,0.34)"],
    ]);

    if (lvl >= 0.2) {
      const gain = Math.min(1.4, 1 + (t >= ig ? lvl * 0.12 * Math.exp(-(t - ig) * 2.5) : 0) + 0.25 * beat9 * lvl);
      const a = clamp(lvl * gain, 0, 1);
      // Multi-layer blazing neon tube
      strokeMidnightRange(ctx, 0, MIDNIGHT_TOTAL, [
        [42, `rgba(255,0,168,${(0.14 * a).toFixed(3)})`],
        [24, `rgba(255,20,175,${(0.32 * a).toFixed(3)})`],
        [13, `rgba(255,79,214,${(0.85 * a).toFixed(3)})`],
        [7.5, `rgba(255,180,240,${(0.95 * a).toFixed(3)})`],
        [3.4, `rgba(255,244,252,${a.toFixed(3)})`],
      ]);
    } else if (lvl <= 0 && pTrace > 0 && pTrace < 1) {
      // Hot write-on plasma head
      strokeMidnightRange(ctx, Math.max(0, drawn - 95), drawn, [
        [26, "rgba(255,0,168,0.28)"],
        [12, "rgba(255,79,214,0.85)"],
        [4, "#fff0fb"],
      ]);
      const h = pointOnMidnight(drawn);
      if (h) {
        const rg = ctx.createRadialGradient(h[0], h[1], 0, h[0], h[1], 42);
        rg.addColorStop(0, "rgba(255,255,255,1)");
        rg.addColorStop(0.22, "rgba(255,190,245,0.92)");
        rg.addColorStop(1, "rgba(255,0,170,0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(h[0], h[1], 42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3) Tagline: SUMMER 1986  ·  IN HI-FI STEREO (y = 176)
  const tagK = (t - CUES.tagline[0]) / (CUES.tagline[1] - CUES.tagline[0]);
  if (tagK > 0) {
    const TAG = "SUMMER 1986  ·  IN HI-FI STEREO";
    const e = eOutCubic(tagK);
    const sp = lerp(24, 10.5, e);
    const ta = clamp(tagK * 2.2);
    ctx.save();
    ctx.font = `600 24px Consolas, "Bahnschrift", sans-serif`;
    ctx.letterSpacing = `${sp.toFixed(2)}px`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = ctx.measureText(TAG).width;

    // 3-pass cyan glow text
    ctx.globalAlpha = ta;
    for (const [sb, sc, fc] of [
      [22, "rgba(0,220,255,0.75)", "rgba(120,250,255,0.55)"],
      [6, "rgba(60,240,255,0.95)", "#8ff9ff"],
      [0, "transparent", "#e9ffff"],
    ] as [number, string, string][]) {
      ctx.shadowBlur = sb;
      ctx.shadowColor = sc;
      ctx.fillStyle = fc;
      ctx.fillText(TAG, W * 0.5 + sp * 0.5, 176);
    }
    ctx.shadowBlur = 0;

    // Flanking cyan fade rules
    const rl = 150 * eOutExpo((tagK - 0.25) / 0.75);
    const gap = 26;
    if (rl > 0) {
      for (const s of [-1, 1]) {
        const x0 = W * 0.5 + s * (tw * 0.5 + gap);
        const gr = ctx.createLinearGradient(x0, 176, x0 + s * rl, 176);
        gr.addColorStop(0, "rgba(143,249,255,0.95)");
        gr.addColorStop(1, "rgba(143,249,255,0)");
        ctx.fillStyle = gr;
        ctx.fillRect(Math.min(x0, x0 + s * rl), 175, rl, 2.5);
      }
    }
    ctx.restore();
  }

  // 4) Anamorphic Slam Flare + Optical Ghosts + 4-Point Star Glints
  const TITLE_LEFT = W * 0.5 - 700;
  const TITLE_TOP = TITLE_CY - 95;
  const fx = TITLE_LEFT + 1400 * 0.86;
  const fy = TITLE_TOP + 8;
  const If = fr >= FS ? Math.exp(-uS * 2.8) * 0.75 + 0.06 : 0;

  if (If > 0.002) {
    // Anamorphic horizontal streak
    const lg = ctx.createLinearGradient(0, fy, W, fy);
    lg.addColorStop(0, "rgba(60,160,255,0)");
    lg.addColorStop(clamp(fx / W, 0.05, 0.95), `rgba(170,235,255,${(0.9 * If).toFixed(3)})`);
    lg.addColorStop(1, "rgba(60,160,255,0)");
    ctx.fillStyle = lg;
    for (const [hh, a] of [
      [26, 0.18],
      [8, 0.45],
      [2.5, 1.0],
    ]) {
      ctx.globalAlpha = a;
      ctx.fillRect(0, fy - hh * 0.5, W, hh);
    }
    ctx.globalAlpha = 1;

    // Flare core
    const cr = 150 * (0.5 + If);
    const rg = ctx.createRadialGradient(fx, fy, 0, fx, fy, cr);
    rg.addColorStop(0, `rgba(255,255,255,${clamp(If, 0, 1).toFixed(3)})`);
    rg.addColorStop(0.14, `rgba(255,190,240,${(0.55 * If).toFixed(3)})`);
    rg.addColorStop(0.5, `rgba(255,60,170,${(0.12 * If).toFixed(3)})`);
    rg.addColorStop(1, "rgba(255,0,120,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(fx, fy, cr, 0, Math.PI * 2);
    ctx.fill();

    drawStar4(ctx, fx, fy, 260 * (0.45 + If), Math.min(1, If * 1.1), 0);

    // Optical axis ghosts
    const ghosts: [number, number, string, number][] = [
      [0.55, 26, "255,120,60", 0.2],
      [1.35, 60, "80,200,255", 0.1],
      [1.7, 18, "255,80,200", 0.26],
      [2.1, 110, "255,150,90", 0.07],
      [2.5, 38, "120,255,220", 0.12],
    ];
    for (const [k, r, c, a] of ghosts) {
      const gx = fx + (W * 0.5 - fx) * k;
      const gy = fy + (H * 0.5 - fy) * k;
      const g2 = ctx.createRadialGradient(gx, gy, r * 0.55, gx, gy, r);
      g2.addColorStop(0, `rgba(${c},${(a * If * 0.6).toFixed(3)})`);
      g2.addColorStop(0.85, `rgba(${c},${(a * If).toFixed(3)})`);
      g2.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Timed 4-point star glints
  const gs = (tc: number, x: number, y: number, dur: number, r: number) => {
    const k = (t - (tc - dur * 0.5)) / dur;
    if (k > 0 && k < 1) {
      const s = Math.sin(Math.PI * k);
      drawStar4(ctx, x, y, r * s, s, k * 0.8);
    }
  };
  gs(CUES.glint_star, TITLE_LEFT + 1400 * 0.085, TITLE_TOP + 6, 0.5, 150);
  gs(CUES.glint2_star, TITLE_LEFT + 1400 * 0.62, TITLE_TOP + 95, 0.55, 120);
  gs(9.3, TITLE_LEFT + 1400 * 0.3, TITLE_TOP + 4, 0.6, 90);
  if (t > ig && t < ig + 0.5) gs(ig + 0.12, SCX - 330, SCY - 40, 0.3, 110);

  const gap = carGap(ts);
  if (gap < 1100 && Math.abs(ts - CUES.car_vanish) < 0.25) {
    const [sx, sy] = projectPoint(cam, carX(ts), 0.74, camZ(ts) - gap);
    gs(CUES.car_vanish, 960 + (sx - 960) / P, HORIZON + (sy - HORIZON) / P, 0.5, 80);
  }

  ctx.restore();
}

function drawStar4(ctx: any, x: number, y: number, r: number, a: number, rot: number) {
  if (a <= 0.01 || r <= 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
  rg.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
  rg.addColorStop(0.3, `rgba(255,200,240,${(a * 0.5).toFixed(3)})`);
  rg.addColorStop(1, "rgba(255,80,200,0)");
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    const lg = ctx.createLinearGradient(0, 0, r, 0);
    lg.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
    lg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.045);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r * 0.045);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---------- VCR OSD Overlay (composited cleanly over VHS) ----------
export function drawOSD(ctx: any, t: number, mask: number, fr: number) {
  if (fr >= 295) return; // hidden once CRT collapses

  const left = lerp(240 + 70, 118, mask);
  const top = 92;
  const right = lerp(1680 - 70, 1802, mask);

  const txt = (s: string, x: number, y: number, al: "left" | "right" = "left", a = 1) => {
    ctx.textAlign = al;
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(0,0,0,0.85)";
    ctx.fillText(s, x + 4, y + 4);
    ctx.fillStyle = "#f4f4ff";
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  };

  ctx.textBaseline = "top";
  ctx.letterSpacing = "3px";

  if (t >= CUES.osd_play && t < 2.6) {
    ctx.font = `700 66px Consolas, "Courier New", monospace`;
    txt("PLAY", left, top);
    const w = ctx.measureText("PLAY").width;
    const tx = left + w + 24;
    const ty = top + 12;
    for (const [o, c] of [
      [4, "rgba(0,0,0,0.85)"],
      [0, "#f4f4ff"],
    ] as [number, string][]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(tx + o, ty + o);
      ctx.lineTo(tx + 42 + o, ty + 22 + o);
      ctx.lineTo(tx + o, ty + 44 + o);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (fr >= FSTOP) {
    ctx.font = `700 54px Consolas, "Courier New", monospace`;
    txt("STOP", left, 56);
    const w = ctx.measureText("STOP").width;
    const sx = left + w + 20;
    const sy = 56 + 10;
    for (const [o, c] of [
      [4, "rgba(0,0,0,0.85)"],
      [0, "#f4f4ff"],
    ] as [number, string][]) {
      ctx.fillStyle = c;
      ctx.fillRect(sx + o, sy + o, 32, 32);
    }
  }

  if (t < 1.0) {
    ctx.font = `700 48px Consolas, "Courier New", monospace`;
    txt(
      "TRACKING",
      left,
      lerp(H - 170, H - 150, mask),
      "left",
      Math.floor(t * 6) % 2 ? 0.95 : 0.55
    );
  }

  ctx.font = `700 38px Consolas, "Courier New", monospace`;
  const s = Math.floor(t);
  const cs = `SP  0:00:${String(s).padStart(2, "0")}`;
  txt(cs, right, H - 114, "right", t < 1 ? 0.9 : lerp(0.9, 0.5, clamp((t - 2.4) / 1.5)));
}
