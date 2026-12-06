import { createVirtualCanvas } from "@anonmotion/canvas";
import cues from "./cues.json";
import { W, H, PI, DEG, PL, CUT, LX, HG, MT, clamp, lerp, cutY, toScreen, lidRest } from "./layout";
import {
  type CollageImages, type ChipFont,
  FONT_DISPLAY, FONT_CONDENSED, FONT_CJK_HEI, FONT_CJK_SERIF,
  K, Q, Q6, ks, hash, jit, slap, eOut, eIO,
  shadow, noShadow, drawShapeShadow, boil, i2c, piece, cutQuad, tornStrip, fillPaperBg,
  flecks, scissors, washiTape, monoText, chip,
} from "./helpers";
import { drawHead, type HeadState, type LidTransform } from "./portrait";

// ------------------------------------------------------------------ speech scraps (act 1)
interface SpeechSpec {
  t: number;
  txt: string;
  f: string;
  ls: number;
  bg: string;
  fg: string;
  w: number;
  h: number;
  x: number;
  y: number;
  r: number;
  seed: number;
  dy: number;
}

const SPEECH: SpeechSpec[] = [
  { t: cues.jaw[0], txt: "AHEM", f: `400 124px "${FONT_DISPLAY}"`, ls: 4, bg: "news", fg: "#16130F", w: 336, h: 156, x: 1236, y: 612, r: -8, seed: 81, dy: 8 },
  { t: cues.jaw[1], txt: "咳咳", f: `700 116px "${FONT_CJK_HEI}"`, ls: 2, bg: "red", fg: "#F2ECDF", w: 296, h: 160, x: 1500, y: 458, r: 5, seed: 82, dy: 6 },
  { t: cues.jaw[2], txt: "!", f: `400 162px "${FONT_CONDENSED}"`, ls: 0, bg: "#16130F", fg: "#F2ECDF", w: 126, h: 204, x: 1730, y: 330, r: -3, seed: 83, dy: 2 },
];

function speechScrap(c: any, sp: SpeechSpec, i: number, t: number, imgs: CollageImages): void {
  const s = slap(t, sp.t, 3);
  if (!s) return;
  const kt = ks(t, cues.stamp_cut);
  if (kt >= 3) return;
  const O =
    kt < 0
      ? [0, 0, 0, 0]
      : [
          [40 + i * 24, -36, 9, 0.7],
          [300 + i * 70, -80 + i * 50, 27, 1.3],
          [800, 40 + i * 90, 50, 1.8],
        ][kt];
  const [jx, jy, jr] = jit(sp.seed, t, s.lift || kt >= 0 ? 2 : 1.1, s.lift || kt >= 0 ? 12 : 6);
  c.save();
  c.translate(sp.x + 34 * s.lift + O[0] + jx, sp.y - 40 * s.lift + O[1] + jy);
  c.rotate((sp.r + O[2]) * DEG + jr);
  c.scale(s.s, s.s);
  const lift = Math.max(s.lift, O[3]);

  // Speech tail aimed at the portrait mouth
  const [mx, my] = toScreen(PL.mouth[0], PL.mouth[1]);
  const ra = -(sp.r + O[2]) * DEG - jr;
  const vx0 = mx - (sp.x + O[0]);
  const vy0 = my - (sp.y + O[1]);
  const vx = vx0 * Math.cos(ra) - vy0 * Math.sin(ra);
  const vy = vx0 * Math.sin(ra) + vy0 * Math.cos(ra);
  const vl = Math.hypot(vx, vy) || 1;
  const ux = vx / vl;
  const uy = vy / vl;
  const tb = Math.min((sp.w / 2 - 16) / Math.abs(ux || 1e-6), (sp.h / 2 - 16) / Math.abs(uy || 1e-6));
  const bx0 = ux * tb;
  const by0 = uy * tb;
  const TL = sp.w < 150 ? 64 : 84;
  const tail = (g: number) => {
    c.beginPath();
    c.moveTo(bx0 - uy * (22 - g), by0 + ux * (22 - g));
    c.lineTo(bx0 + ux * (TL - g * 0.6), by0 + uy * (TL - g * 0.6));
    c.lineTo(bx0 + uy * (22 - g), by0 - ux * (22 - g));
    c.closePath();
  };

  drawShapeShadow(c, () => tail(0), lift, 0.3);
  drawShapeShadow(c, () => cutQuad(c, sp.w + 12, sp.h + 12, sp.seed, 5), lift, 0.34);

  tail(0);
  c.lineJoin = "miter";
  c.lineWidth = 12;
  c.strokeStyle = "#F2ECDF";
  c.stroke();
  fillPaperBg(c, sp.bg, imgs, sp.w + 180, sp.h + 180);

  cutQuad(c, sp.w + 12, sp.h + 12, sp.seed, 5);
  c.fillStyle = "#F2ECDF";
  c.fill();

  cutQuad(c, sp.w, sp.h, sp.seed + 9, 4);
  fillPaperBg(c, sp.bg, imgs, sp.w, sp.h);

  tail(5);
  fillPaperBg(c, sp.bg, imgs, sp.w + 180, sp.h + 180);

  c.fillStyle = sp.fg;
  c.font = sp.f;
  c.letterSpacing = sp.ls + "px";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(sp.txt, 0, sp.dy);
  c.restore();
}

// ------------------------------------------------------------------ POP burst scraps + BANG!
const SCRAPS = Array.from({ length: 13 }, (_, i) => {
  const type = i === 3 || i === 10 ? "star" : i % 3 === 1 ? "dots" : "news";
  const a = lerp(-168, -12, (i + hash(401, i) * 0.7) / 13.2) * DEG;
  return {
    type,
    a,
    sp: 2150 + hash(402, i) * 850,
    sz: 40 + hash(403, i) * 50,
    spin: (hash(404, i) - 0.5) * 16,
    r0: hash(405, i) * 6,
    seed: 410 + i,
    delay: i % 3,
    ox: (hash(406, i) - 0.5) * 320,
  };
});

const BANG: [string, string, string, string][] = [
  ["B", `400 58px "${FONT_DISPLAY}"`, "news", "#16130F"],
  ["A", `400 62px "${FONT_CONDENSED}"`, "red", "#F2ECDF"],
  ["N", `900 52px "${FONT_CJK_SERIF}"`, "#F2ECDF", "#16130F"],
  ["G", `400 58px "${FONT_DISPLAY}"`, "#16130F", "#F2ECDF"],
  ["!", `400 60px "${FONT_DISPLAY}"`, "red", "#16130F"],
];

function drawScraps(c: any, t: number, imgs: CollageImages): void {
  const kb = ks(t, cues.pop);
  if (kb < 0 || kb > 10) return;
  const [ox, oy] = toScreen(PL.head_center[0], PL.cut[3][1]);
  for (const s of SCRAPS) {
    const k = kb - s.delay;
    if (k < 0) continue;
    const tau = (k + 1) / 12;
    const x = ox + s.ox * 0.4 + Math.cos(s.a) * s.sp * tau;
    const y = oy + Math.sin(s.a) * s.sp * tau + 0.5 * 1800 * tau * tau;
    if (x < -260 || x > W + 260 || y < -200 || y > H + 200) continue;
    c.save();
    c.translate(x, y);
    c.rotate(s.r0 + s.spin * tau);
    shadow(c, 0.7, 0.3);
    const z = s.sz;
    if (s.type === "news") {
      cutQuad(c, z + 8, z * 0.66 + 8, s.seed, 4);
      c.fillStyle = "#F2ECDF";
      c.fill();
      noShadow(c);
      cutQuad(c, z, z * 0.66, s.seed + 3, 3);
      fillPaperBg(c, "news", imgs, z, z * 0.66);
    } else if (s.type === "dots") {
      c.beginPath();
      c.arc(0, 0, z / 2 + 4, 0, 2 * PI);
      c.fillStyle = "#F2ECDF";
      c.fill();
      noShadow(c);
      c.beginPath();
      c.arc(0, 0, z / 2, 0, 2 * PI);
      c.fillStyle = i2c(s.seed);
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = "#16130F";
      for (let gx = -z / 2; gx <= z / 2; gx += 7) {
        for (let gy = -z / 2; gy <= z / 2; gy += 7) {
          const rr = 3.2 * (1 - Math.hypot(gx + z * 0.3, gy + z * 0.3) / (z * 1.3));
          if (rr > 0.3) {
            c.beginPath();
            c.arc(gx, gy, rr, 0, 2 * PI);
            c.fill();
          }
        }
      }
      c.restore();
    } else {
      c.beginPath();
      for (let q = 0; q < 10; q++) {
        const rr = q % 2 ? z * 0.28 : z * 0.62;
        const aa = (q / 10) * 2 * PI - PI / 2;
        if (q) c.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        else c.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      c.closePath();
      c.lineJoin = "miter";
      c.lineWidth = 9;
      c.strokeStyle = "#F2ECDF";
      c.stroke();
      noShadow(c);
      fillPaperBg(c, "red", imgs, z * 1.3, z * 1.3);
    }
    c.restore();
    noShadow(c);
  }
}

const BANGP: [number, number, number, number][] = [
  [1000, 430, 0.8, 0.9],
  [1262, 292, 1.25, 0.7],
  [1500, 172, 1.0, 0.1],
  [1528, 156, 1.0, 0.05],
  [1716, 40, 1.06, 0.8],
  [2010, -110, 1.1, 1.2],
];

function drawBang(c: any, t: number, imgs: CollageImages): void {
  const k = ks(t, cues.pop);
  if (k < 0 || k >= BANGP.length) return;
  const [x, y, s, lift] = BANGP[k];
  const [jx, jy, jr] = jit(466, t, 2, 12);
  c.save();
  c.translate(x + jx, y + jy);
  c.rotate(-0.14 + jr + (k >= 4 ? 0.12 * (k - 3) : 0));
  c.scale(1.45 * s, 1.45 * s);
  BANG.forEach(([ch, f, bg, fg], q) => {
    c.save();
    c.translate(-120 + q * 60, q % 2 ? 6 : -6);
    c.rotate((q % 2 ? 5 : -5) * DEG);
    cutQuad(c, 60, 74, 470 + q, 3);
    c.fillStyle = "#F2ECDF";
    shadow(c, lift);
    c.fill();
    noShadow(c);
    cutQuad(c, 52, 66, 480 + q, 3);
    fillPaperBg(c, bg, imgs, 56, 70);
    c.fillStyle = fg;
    c.font = f;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(ch, 0, 4);
    c.restore();
  });
  c.restore();
  noShadow(c);
}

// ------------------------------------------------------------------ stepped rostrum camera
export interface CamState {
  z: number;
  px: number;
  py: number;
  cx: number;
  cy: number;
}

export function cam(t: number): CamState {
  const q6 = Q6(t);
  const kp = ks(t, cues.pop);
  let z = 1, px = 845, py = 560, cx = 0, cy = 0;
  if (q6 >= cues.jaw[0] - 1e-4) z = 1 + 0.045 * clamp((q6 - cues.jaw[0]) / (cues.stamp_cut - cues.jaw[0]));
  if (q6 >= cues.stamp_cut - 1e-4) z = 1.045 + 0.015 * clamp((q6 - cues.stamp_cut) / (cues.gap[0] - cues.stamp_cut));
  if (kp >= 0) {
    if (kp < 4) {
      z = [1.11, 1.075, 1.056, 1.05][kp];
      cx = [12, -8, 3, 0][kp];
      cy = [26, -14, 6, 0][kp];
    } else {
      z = 1 + 0.05 * (1 - eOut((q6 - cues.lid_land) / 1.0));
    }
  }
  if (q6 >= 5.5 - 1e-4) {
    z = 1 + 0.022 * eIO((q6 - 5.5) / 2.0);
    px = 900;
    py = 540;
  }
  return { z, px, py, cx, cy };
}

export function applyCam(c: any, k: CamState): void {
  c.translate(k.px + k.cx, k.py + k.cy);
  c.scale(k.z, k.z);
  c.translate(-k.px, -k.py);
}

// ------------------------------------------------------------------ MAIN PAGE (kraft)
export function mainPage(c: any, t: number, imgs: CollageImages): void {
  const kp = ks(t, cues.pop);
  c.drawImage(imgs.kraft, 0, 0);

  const kn0 = ks(t, cues.slap_news);
  if (kp < 0 && kn0 >= 2) monoText(c, "NOGGIN QUARTERLY — Nº06 — AUTUMN 2026", 96, 70);
  if (kn0 >= 2) monoText(c, "PL. VI  ·  CUT & PASTE ON KRAFT, 1860 / 2026", W - 96, H - 52, 17, "rgba(22,19,15,0.72)", 3, "right");

  // Left newsprint scrap + kraft tape
  const snb = slap(t, cues.slap_news + 1 / 12, 2);
  if (snb) {
    piece(c, imgs.news_b, 196 - 50 * snb.lift, 640 + 30 * snb.lift, {
      rot: -5.5 * DEG,
      s: snb.s,
      lift: snb.lift,
      id: 2,
      t,
      ...boil(snb.k < 2),
    });
    if (snb.k >= 1) washiTape(c, "kraft", 214, 372, 200, -0.14, 3, t);
  }

  // Red constructivist disc behind the head
  const sd = slap(t, cues.slap_circle);
  if (sd) {
    const [jx, jy] = jit(5, t, sd.lift ? 2 : 1, sd.lift ? 12 : 6);
    c.save();
    c.translate(845 + jx - 40 * sd.lift, 468 + jy - 20 * sd.lift);
    c.scale(sd.s, sd.s);
    const buildDisc = () => {
      c.beginPath();
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * 2 * PI;
        const r = 352 + (hash(9, i) - 0.5) * 5;
        if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else c.moveTo(r, 0);
      }
      c.closePath();
    };
    drawShapeShadow(c, buildDisc, sd.lift, 0.28);
    buildDisc();
    c.fillStyle = "#C8281E";
    c.fill();
    fillPaperBg(c, "red", imgs, 720, 720);
    c.restore();
    noShadow(c);
  }

  // Torn newsprint (top right) + Nº06 chip (bottom right)
  const sn = slap(t, cues.slap_news);
  if (sn) {
    piece(c, imgs.news_a, 1592 + 60 * sn.lift, 222 - 30 * sn.lift, {
      rot: 3.2 * DEG,
      s: sn.s,
      lift: sn.lift,
      id: 6,
      t,
      ...boil(sn.k < 2),
    });
    if (sn.k >= 1) washiTape(c, "white", 1452, 60, 170, 0.55, 8, t);
  }

  const sc = slap(t, cues.chip06);
  if (sc) {
    const [jx, jy, jr] = jit(7, t, 1, 6);
    c.save();
    c.translate(1744 + jx + 30 * sc.lift, 906 + jy - 30 * sc.lift);
    c.rotate(-5 * DEG + jr);
    c.scale(sc.s, sc.s);
    drawShapeShadow(c, () => cutQuad(c, 186, 100, 7, 3), sc.lift, 0.34);
    cutQuad(c, 186, 100, 7, 3);
    c.fillStyle = "#F2ECDF";
    c.fill();
    cutQuad(c, 176, 92, 17, 3);
    fillPaperBg(c, "red", imgs, 180, 96);
    c.fillStyle = "#F2ECDF";
    c.font = `400 70px "${FONT_DISPLAY}"`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.letterSpacing = "2px";
    c.fillText("Nº06", 2, 4);
    c.restore();
  }

  // ---- Portrait: pushed in by giant manicule, slapped at 0.333
  const k0 = ks(t, cues.slap_portrait);
  const IN = [
    [1100, -100, -6, 1.08, 1.6],
    [560, -50, -3.5, 1.05, 1.2],
    [200, -18, -1.5, 1.025, 0.8],
    [40, -4, -0.4, 1.008, 0.4],
  ];
  const S: HeadState = {
    x: 845,
    y: 554,
    s: 1,
    rot: 0,
    lift: 0,
    stamp: 0,
    snipX: -1e9,
    band: false,
  };
  if (k0 < 0) {
    const p = IN[clamp(4 + k0, 0, 3)];
    S.x = 845 + p[0];
    S.y = 554 + p[1];
    S.rot = p[2] * DEG;
    S.s = p[3];
    S.lift = p[4];
  } else if (k0 === 0) {
    S.sqx = 1.02;
    S.sqy = 0.96;
    S.y += 14;
  } else if (k0 === 1) {
    S.sqy = 1.01;
  }

  // Jaw 3-pose flap + head bob
  let jaw = 0;
  for (const h of cues.jaw) {
    const k = ks(t, h);
    if (k >= -1 && k < 3) jaw = Math.max(jaw, [0.5, 1, 0.5, 0][k + 1]);
  }
  if (jaw === 1) S.y -= 7;
  S.rot += jaw * -1.6 * DEG;

  // Stamp + 5 scissor snips
  const kst = ks(t, cues.stamp_cut);
  S.stamp = kst < 0 ? 0 : kst === 0 ? 1.15 : 1;
  const snips = cues.snips;
  const SX = [CUT[1][0] + 14, 205, 315, 425, 535];
  let snipX = -1e9;
  let scis: { x: number; open: number; lift: number; fly?: number } | null = null;
  const ks0 = ks(t, snips[0]);
  if (ks0 >= -1) {
    const tq = Q(t);
    let i = snips.findIndex((v) => tq < v - 1e-4);
    if (i < 0) i = snips.length;
    const kk = ks(t, snips[Math.max(0, i - 1)]);
    if (i === 0) {
      scis = { x: SX[0] - 70, open: 0.42, lift: 0.6 };
    } else if (i <= snips.length) {
      const lx = SX[i - 1];
      const nx = i < snips.length ? SX[i] : 700;
      scis = { x: kk === 0 ? lx : lerp(lx, nx, 0.45), open: kk === 0 ? 0.02 : 0.38, lift: 0 };
      snipX = lx;
      if (i === snips.length && kk >= 1) {
        const f = kk - 1;
        scis = { x: 620 + f * 150, open: 0.3, lift: 0.3 + f * 0.25, fly: f };
        snipX = 640;
      }
    }
  }
  S.snipX = snipX;

  // Lid rattle, POP launch, and hinge slap onto brass brad
  let L: LidTransform = { a: 0, dx: 0, dy: 0 };
  const ktNow = K(t);
  const RAT: Record<number, [number, number]> = {
    [K(cues.rattle[0])]: [-5, 5],
    [K(cues.rattle[0]) + 1]: [-1, 1],
    [K(cues.rattle[1])]: [-8.5, 8],
    [K(cues.rattle[1]) + 1]: [-1.5, 2],
    [K(cues.rattle[2])]: [-13, 12],
    [K(cues.rattle[2]) + 1]: [-3, 3],
  };
  if (RAT[ktNow]) L = { a: RAT[ktNow][0] * DEG, dx: 0, dy: -RAT[ktNow][1] };
  const LIDF: [number, number, number, number][] = [
    [-70, 10, -230, 1.3],
    [-200, -30, -660, 1.8],
    [-300, -70, -700, 1.8],
    [-385, -40, -300, 1.4],
  ];
  if (kp >= 0 && kp < 4) {
    const f = LIDF[kp];
    L = { a: f[0] * DEG, dx: f[1], dy: f[2], lift: f[3], top: 1 };
  } else if (kp >= 4) {
    const a = [-95, -89, -97, -95][Math.min(kp - 4, 3)];
    L = kp === 4 ? { a: a * DEG, sx: 1.04, sy: 0.93, lift: 0 } : { a: a * DEG, lift: 0.08 };
  }
  S.lidT = L;
  S.band = kp >= 0;
  if (kp >= 0) {
    const WEDGE_STEPS: [number, number, number?][] = [
      [0.94, 1.35, 1],
      [1.07, 1.1],
      [0.97, 0.96],
      [1.01, 1.02],
      [1, 1],
    ];
    S.wedge = WEDGE_STEPS[Math.min(kp, 4)];
  }
  if (kp >= 0 && kp < 3) {
    S.rot += [2.6, -1.8, 0.8][kp] * DEG;
    S.y += [16, -8, 3][kp];
  }
  S.spill = kp >= 0;
  S.spillT = t;
  S.jaw = jaw;
  if (kp >= 0 && kp < 3) S.jaw = [1, 1, 0.5][kp];

  const jp = jit(1, t, k0 < 3 || jaw || (kp >= 0 && kp < 5) ? 2 : 1, k0 < 3 || jaw ? 12 : 6);
  S.x += jp[0];
  S.y += jp[1];
  S.rot += jp[2];
  drawHead(c, t, S, imgs);

  flecks(
    c,
    [
      [540, 820, -1, 0.3],
      [548, 985, -1, 0.5],
      [1266, 840, 1, 0.3],
      [1258, 990, 1, 0.5],
      [700, 300, -0.6, -1],
      [990, 300, 0.6, -1],
    ],
    k0,
    90,
    6
  );
  if (kp >= 4) {
    const a = lidRest(LX[1] - 30, cutY(LX[1] - 30) - 40);
    const b = lidRest(PL.head_top[0], PL.head_top[1] + 30);
    const d = lidRest(LX[0] + 120, 150);
    flecks(
      c,
      [
        [a[0], a[1], 0, -1],
        [b[0], b[1], -1, -0.2],
        [d[0], d[1], -1, 0.4],
      ],
      kp - 4,
      95,
      6
    );
  }

  // Speech scraps
  SPEECH.forEach((sp, i) => speechScrap(c, sp, i, t, imgs));

  // Red rubber stamp coupon slip ("沿虚线剪开 / CUT ALONG THE LINE")
  if (kst >= 0 && kp < 3) {
    const O =
      kp < 0
        ? [0, 0, 0, 0]
        : [
            [90, -110, 14, 0.9],
            [420, -430, 40, 1.5],
            [980, -820, 75, 1.8],
          ][kp];
    const sl = slap(t, cues.stamp_cut, 1);
    if (sl) {
      const [jx, jy, jr] = jit(19, t, kp >= 0 ? 2 : 1, kp >= 0 ? 12 : 6);
      c.save();
      c.translate(1387 + O[0] + jx, 470 + O[1] + jy);
      c.rotate((-3.5 + O[2]) * DEG + jr);
      c.scale(sl.s, sl.s);
      drawShapeShadow(c, () => cutQuad(c, 372, 104, 91, 4), Math.max(O[3], sl.lift), 0.34);
      cutQuad(c, 372, 104, 91, 4);
      c.fillStyle = "#EDE5D3";
      c.fill();
      c.globalAlpha = kst === 0 ? 1 : 0.9;
      c.strokeStyle = "#C8261D";
      c.lineWidth = 3;
      c.strokeRect(-165, -38, 330, 70);
      c.fillStyle = "#C8261D";
      c.font = `700 30px "${FONT_CJK_HEI}"`;
      c.textBaseline = "middle";
      c.textAlign = "left";
      c.fillText("沿虚线剪开", -95, -12);
      c.font = `400 24px "${FONT_CONDENSED}"`;
      c.letterSpacing = "4px";
      c.fillText("CUT ALONG THE LINE", -95, 18);
      c.globalAlpha = 1;
      scissors(c, -130, -2, 0, 0.3, 0.3);
      c.restore();
    }
  }

  if (scis) {
    const [sx, sy] = toScreen(scis.x, cutY(scis.x));
    const jj = jit(12, t, 2, 12);
    scissors(
      c,
      S.x - 845 + sx + jj[0] + (scis.fly || 0) * 40,
      S.y - 554 + sy + jj[1] - (scis.fly || 0) * 70 - 4,
      -0.05 + jj[2] - (scis.fly || 0) * 0.35,
      scis.open,
      1.15 + (scis.lift || 0) * 0.3
    );
  }

  drawScraps(c, t, imgs);
  drawBang(c, t, imgs);

  // Manicule #1: giant pointing hand drags portrait in and pins the brad
  if (k0 < 4) {
    let mx = 0, my = 0, ml = 0, ms = 1, mr = 0;
    const dx = HG[0] - PL.head_center[0];
    const dy = HG[1] - PL.head_center[1];
    if (k0 < 0) {
      mx = S.x + S.s * (dx * Math.cos(S.rot) - dy * Math.sin(S.rot));
      my = S.y + S.s * (dx * Math.sin(S.rot) + dy * Math.cos(S.rot));
      ml = 0.3 + (S.lift || 0) * 0.7;
      ms = 1;
      mr = S.rot;
    } else {
      const O = [
        [0, 4, 0],
        [-34, -50, -5],
        [-470, -260, -12],
        [-1150, -560, -20],
      ][k0];
      [mx, my] = toScreen(HG[0], HG[1]);
      mx += O[0];
      my += O[1];
      mr = O[2] * DEG;
      ml = [0.05, 0.9, 1.4, 1.8][k0];
      ms = [1, 1.03, 1.07, 1.12][k0];
    }
    piece(c, imgs.manicule, mx, my, {
      ax: MT[0],
      ay: MT[1],
      rot: 0.36 + mr,
      s: 1.8 * ms,
      sx: k0 === 0 ? 1.03 : 1,
      sy: k0 === 0 ? 0.97 : 1,
      lift: ml,
      id: 13,
      t,
    });
  }

  // Constructivist diagonal band + red rule
  const sb = slap(t, cues.band, 2);
  if (sb) {
    const [jx, jy, jr] = jit(15, t, sb.k < 2 ? 2 : 1, sb.k < 2 ? 12 : 6);
    const slide = sb.k < 0 ? -sb.k * 260 : 0;
    c.save();
    c.translate(900 + jx - slide, 842 + jy + slide * 0.18);
    c.rotate(-10 * DEG + jr);
    c.scale(sb.s, sb.s);
    drawShapeShadow(c, () => tornStrip(c, 2500, 154, 16, 14), sb.lift, 0.34);
    tornStrip(c, 2500, 154, 16, 14);
    c.fillStyle = "#16130F";
    c.fill();
    c.fillStyle = "#F2ECDF";
    c.font = `400 116px "${FONT_DISPLAY}"`;
    c.letterSpacing = "3px";
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillText("THE MIND IS A COLLAGE", -700, 6);
    c.restore();
  }

  const sr = slap(t, cues.band + 1 / 12, 2);
  if (sr) {
    const [jx, jy, jr] = jit(17, t, 1, 6);
    c.save();
    c.translate(760 + jx, 958 + jy);
    c.rotate(-10 * DEG + jr);
    c.scale(sr.s, sr.s);
    drawShapeShadow(c, () => tornStrip(c, 2300, 30, 18, 10), sr.lift, 0.28);
    tornStrip(c, 2300, 30, 18, 10);
    c.fillStyle = "#C8281E";
    c.fill();
    fillPaperBg(c, "red", imgs, 2340, 44);
    c.restore();
    noShadow(c);
  }

  // HERO: 脑 洞 大 开 ransom-note cut-paper chips (scaled 1.12)
  const BC: [number, number] = [1601, 552];
  const BS = 1.12;
  const bx = (x: number) => BC[0] + (x - 1601.5) * BS;
  const by = (y: number) => BC[1] + (y - 571.5) * BS;
  const CH: [string, ChipFont, number, string, string, number, number, number, number][] = [
    ["脑", { f: FONT_CJK_HEI, w: 700, dy: 7 }, 182, "red", "#16130F", 1484, 468, -6.5, 21],
    ["洞", { f: FONT_CJK_SERIF, w: 900, dy: 4 }, 178, "news", "#16130F", 1706, 452, 4.5, 22],
    ["大", { f: FONT_CJK_HEI, w: 700, dy: 7 }, 182, "#16130F", "#F2ECDF", 1496, 690, 3, 23],
    ["开", { f: FONT_CJK_SERIF, w: 900, dy: 4 }, 178, "#F2ECDF", "#D2261C", 1720, 676, -4.5, 24],
  ];
  CH.forEach((q, i) => {
    const s = slap(t, cues.hero[i], 2);
    if (!s) return;
    chip(
      c,
      s,
      q[0],
      q[1],
      q[2] * BS,
      q[3],
      q[4],
      212 * BS,
      212 * BS,
      q[8],
      q[7] * DEG,
      bx(q[5]) + 30 * s.lift,
      by(q[6]) - 40 * s.lift,
      t,
      imgs
    );
  });
  if (ks(t, cues.hero[3]) >= 2) washiTape(c, "white", bx(1604), by(344), 200, -0.2, 25, t);

  // Returning manicule taps the brass brad twice at 6.0
  const km = ks(t, cues.manicules);
  if (km >= -2 && K(t) < K(cues.tear_hand)) {
    const PATH = [
      [-470, 30],
      [-150, 10],
      [-26, 0],
      [0, 0],
    ];
    const p = PATH[clamp(km + 2, 0, 3)];
    const poke = km === 2 || km === 6 ? 18 : 0;
    piece(c, imgs.manicule, 598 + p[0] + poke, 506 + p[1], {
      ax: MT[0],
      ay: MT[1],
      rot: -0.04,
      s: 0.78,
      lift: km < 1 ? 0.5 : 0,
      id: 14,
      t,
      ...boil(km < 1),
    });
  }
}

// ------------------------------------------------------------------ END PAGE (red riso)
export function endPage(c: any, t: number, imgs: CollageImages): void {
  c.drawImage(imgs.red, 0, 0);
  const kj = ks(t, cues.end_jaw);
  const kl = ks(t, cues.end_lid);
  let jaw = kj >= 0 && kj < 4 ? [1, 1, 0.5, 0][kj] : 0;
  if (kl === 0) jaw = 0.5;
  const LA: [number, number] =
    kl < -2 ? [-95, 0] : kl === -2 ? [-101, 0.15] : kl === -1 ? [-46, 0.7] : kl === 0 ? [6, 0] : [0, 0];
  const lidT: LidTransform = {
    a: LA[0] * DEG,
    dy: kl < -1 ? -4 : 0,
    lift: LA[1],
    sx: kl === 0 ? 1.03 : 1,
    sy: kl === 0 ? 0.94 : 1,
    top: kl === -1 ? 1 : 0,
  };
  const jp = jit(51, t, kl >= 0 && kl < 2 ? 2 : 1.1, kl >= 0 && kl < 2 ? 12 : 6);
  const RX = 1490;
  const RY = 716;
  const RS = 0.6;
  drawHead(
    c,
    t,
    {
      x: RX + jp[0],
      y: RY + jp[1] - (jaw === 1 ? 5 : 0) + (kl === 0 ? 4 : 0),
      s: RS,
      rot: 2 * DEG + jp[2] - jaw * 1.5 * DEG,
      lift: 0,
      lidT,
      wedge: [1, 1],
      jaw,
      stamp: 1,
      snipX: 640,
      band: true,
      spill: true,
      spillT: 9.9,
      only: ["rocket", "earth", "rose_purple", "rose_centi", "bfly_a"],
    },
    imgs
  );
  if (kl >= 0 && kl < 2) {
    const hx = (x: number, y: number): [number, number] => [
      RX + (x - PL.head_center[0]) * RS,
      RY + (y - PL.head_center[1]) * RS,
    ];
    flecks(
      c,
      [
        [...hx(LX[0], PL.cut[1][1]), -1, -0.3],
        [...hx(PL.head_top[0], PL.head_top[1] + 10), 0, -1],
        [...hx(LX[1], PL.cut[4][1]), 1, -0.3],
      ],
      kl,
      98,
      7
    );
  }

  // NOGGIN masthead torn strip
  const sm = slap(t, cues.end_masthead, 2);
  if (sm) {
    const [jx, jy, jr] = jit(52, t, sm.k < 2 ? 2 : 1, sm.k < 2 ? 12 : 6);
    c.save();
    c.translate(560 + jx, 300 + jy);
    c.rotate(-3 * DEG + jr);
    c.scale(sm.s, sm.s);
    drawShapeShadow(c, () => tornStrip(c, 900, 250, 53, 16), sm.lift, 0.34);
    tornStrip(c, 900, 250, 53, 16);
    c.fillStyle = "#EFE8DA";
    c.fill();
    c.fillStyle = "#16130F";
    c.font = `400 220px "${FONT_DISPLAY}"`;
    c.letterSpacing = "6px";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("NOGGIN", 0, 12);
    c.restore();
  }

  const s2 = slap(t, cues.end_masthead + 2 / 12, 2);
  if (s2) {
    const [jx, jy, jr] = jit(54, t, 1, 6);
    c.save();
    c.translate(150 + jx, 560 + jy);
    c.rotate(jr);
    c.scale(s2.s, s2.s);
    c.fillStyle = "#16130F";
    c.font = `900 132px "${FONT_CJK_SERIF}"`;
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    c.letterSpacing = "0px";
    c.strokeStyle = "#16130F";
    c.lineWidth = 4.5;
    c.lineJoin = "round";
    [..."脑洞季刊"].forEach((ch, idx) => {
      c.strokeText(ch, idx * 142, 0);
      c.fillText(ch, idx * 142, 0);
    });
    c.restore();
  }

  const s3 = slap(t, cues.end_masthead + 4 / 12, 1);
  if (s3) {
    monoText(c, "Nº06 · THE MIND IS A COLLAGE · AUTUMN 2026", 156, 650, 22, "#16130F", 3);
    c.save();
    c.fillStyle = "#16130F";
    c.fillRect(156, 676, 640, 4);
    c.restore();
  }

  // Price roundel sticker + snipping mini scissors at 9.583
  const sb = slap(t, cues.end_button, 2);
  if (sb) {
    const [jx, jy, jr] = jit(55, t, sb.k < 2 ? 2 : 1, sb.k < 2 ? 12 : 6);
    c.save();
    c.translate(380 + jx, 870 + jy);
    c.rotate(-8 * DEG + jr);
    c.scale(sb.s, sb.s);
    const buildRoundel = () => {
      c.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * 2 * PI;
        const r = 118 + (hash(56, i) - 0.5) * 4;
        if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else c.moveTo(r, 0);
      }
      c.closePath();
    };
    drawShapeShadow(c, buildRoundel, sb.lift, 0.34);
    buildRoundel();
    c.fillStyle = "#EFE8DA";
    c.fill();
    c.beginPath();
    c.arc(0, 0, 106, 0, 2 * PI);
    c.fillStyle = "#16130F";
    c.fill();
    c.fillStyle = "#EFE8DA";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 32px "${FONT_CJK_HEI}"`;
    c.letterSpacing = "4px";
    c.fillText("随刊附赠", 2, -34);
    c.fillText("剪刀一把", 2, 8);
    c.font = `400 16px "${FONT_CONDENSED}"`;
    c.letterSpacing = "1.5px";
    c.fillText("SCISSORS INCLUDED", 0, 46);
    c.restore();

    const kn = ks(t, cues.end_snip);
    const open = kn === 0 ? 0.02 : kn === 1 ? 0.4 : 0.28;
    const hop = kn === 0 ? -8 : kn === 1 ? -3 : 0;
    scissors(c, 482, 764 + hop, -0.7 + (kn === 0 ? 0.08 : 0), open, 0.46);
    flecks(
      c,
      [
        [520, 730, 1, -1],
        [530, 745, 1, 0],
      ],
      kn,
      97,
      4
    );
  }

  monoText(c, "NOGGIN QUARTERLY — ¥19.60", 96, 70, 19, "rgba(22,19,15,0.8)");
}

// ------------------------------------------------------------------ tear transition (cylindrical peel)
const TEAR: [number, number][] = (() => {
  const pts: [number, number][] = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    let x = lerp(1190, 770, u);
    const y = lerp(-60, H + 60, u);
    x += Math.sin(u * 9.1 + 1.3) * 22 + Math.sin(u * 31 + 0.4) * 8 + (hash(77, i) - 0.5) * 14;
    pts.push([x, y]);
  }
  return pts;
})();

function halfPath(c: any, side: number, grow = 0, seed = 0): void {
  c.beginPath();
  const e = side < 0 ? -600 : W + 600;
  c.moveTo(e, -600);
  TEAR.forEach(([x, y], i) => c.lineTo(x - side * grow * (0.6 + hash(seed, i)), y));
  c.lineTo(e, H + 600);
  c.closePath();
}

function ripX(y: number): number {
  for (let i = 0; i < TEAR.length - 1; i++) {
    if (TEAR[i + 1][1] >= y) {
      const [x0, y0] = TEAR[i];
      const [x1, y1] = TEAR[i + 1];
      return lerp(x0, x1, (y - y0) / (y1 - y0));
    }
  }
  return TEAR[TEAR.length - 1][0];
}

const C0: [number, number] = [ripX(0), 0];
const PEEL: Record<string, { a: number[]; E: number[]; R: number[]; yank: [number, number][] }> = {
  "-1": {
    a: [-20, 6, 10, 12],
    E: [330, 640, 980, 1320],
    R: [70, 110, 130, 130],
    yank: [
      [0, 0],
      [-10, -22],
      [-60, -100],
      [-150, -240],
    ],
  },
  "1": {
    a: [220, 198, 185, 180],
    E: [300, 520, 700, 960],
    R: [70, 110, 130, 130],
    yank: [
      [0, 0],
      [8, 12],
      [26, 40],
      [60, 90],
    ],
  },
};

const fmap = (d: number, R: number) => (d <= PI * R ? R * Math.sin(d / R) : PI * R - d);

function peelGeom(side: number, j: number) {
  const P = PEEL[String(side)];
  const a = P.a[j] * DEG;
  const nx = Math.cos(a);
  const ny = Math.sin(a);
  return { nx, ny, d0: nx * C0[0] + ny * C0[1] - P.E[j], y: P.yank[j], R: P.R[j] };
}

function peelPoint(side: number, j: number, p: [number, number]): [number, number] {
  const g = peelGeom(side, j);
  const d = g.nx * p[0] + g.ny * p[1] - g.d0;
  if (d <= 0) return [p[0], p[1]];
  const sh = fmap(d, g.R) - d;
  return [p[0] + g.nx * sh + g.y[0], p[1] + g.ny * sh + g.y[1]];
}

function band(cx: any, g: ReturnType<typeof peelGeom>, da: number, db: number): void {
  const L = 6000;
  const ux = -g.ny;
  const uy = g.nx;
  const a = g.d0 + da;
  const b = g.d0 + db;
  cx.beginPath();
  cx.moveTo(g.nx * a - ux * L, g.ny * a - uy * L);
  cx.lineTo(g.nx * a + ux * L, g.ny * a + uy * L);
  cx.lineTo(g.nx * b + ux * L, g.ny * b + uy * L);
  cx.lineTo(g.nx * b - ux * L, g.ny * b - uy * L);
  cx.closePath();
}

function setMap(cx: any, g: ReturnType<typeof peelGeom>, A: number, B: number): void {
  const k = B - 1;
  const o = A - k * g.d0;
  const { nx, ny } = g;
  cx.setTransform(
    1 + k * nx * nx,
    k * nx * ny,
    k * nx * ny,
    1 + k * ny * ny,
    nx * o + g.y[0],
    ny * o + g.y[1]
  );
}

function shadeV(v: number): string {
  if (v > 0.8) return `rgba(22,10,4,${(0.35 * ((v - 0.8) / 0.2)).toFixed(3)})`;
  if (v > 0.2) return `rgba(255,248,232,${(0.4 * clamp(1 - Math.abs(v - 0.52) / 0.34)).toFixed(3)})`;
  return `rgba(22,10,4,${(0.14 * ((0.2 - v) / 0.2)).toFixed(3)})`;
}

function curlHalf(c: any, pageC: any, side: number, j: number, imgs: CollageImages): void {
  if (j >= 4) return;
  const seed = side > 0 ? 81 : 82;
  const paint = (cx: any, verso: boolean) => {
    halfPath(cx, side, 7, seed);
    cx.fillStyle = verso ? "#F1EADB" : "#EFE7D6";
    cx.fill();
    halfPath(cx, side, 0);
    cx.clip();
    if (!verso) {
      cx.drawImage(pageC, 0, 0);
      return;
    }
    cx.fillStyle = "#C4A077";
    cx.fillRect(-W, -H, 3 * W, 3 * H);
    cx.globalAlpha = 0.28;
    cx.drawImage(imgs.kraft, 0, 0);
    cx.globalAlpha = 1;
  };

  const g = j < 0 ? null : peelGeom(side, j);

  // Uncurled front half
  c.save();
  if (g) {
    band(c, g, -1e4, 0.6);
    c.clip();
  }
  paint(c, false);
  c.restore();

  if (!g) return;
  const CR = g.R;

  // Cast shadow throat on the revealed red page
  c.save();
  halfPath(c, side, 0);
  c.clip();
  band(c, g, CR - 4, CR + 120);
  c.clip();
  const tg = c.createLinearGradient(
    g.nx * (g.d0 + CR),
    g.ny * (g.d0 + CR),
    g.nx * (g.d0 + CR + 120),
    g.ny * (g.d0 + CR + 120)
  );
  tg.addColorStop(0, "rgba(30,12,4,0.45)");
  tg.addColorStop(0.3, "rgba(30,12,4,0.22)");
  tg.addColorStop(1, "rgba(30,12,4,0)");
  c.fillStyle = tg;
  c.fillRect(0, 0, W, H);
  c.restore();

  // Recto curl strips (6 strips) + verso curl strips (10 strips)
  const NS_R = 6;
  const qR = (PI * CR) / 2 / NS_R;
  for (let i = 0; i < NS_R; i++) {
    const da = i * qR;
    const db = da + qR;
    const fa = fmap(da, CR);
    const fb = fmap(db, CR);
    const B = (fb - fa) / qR;
    const A = fa - B * da;
    const v = Math.sin((da + db) / 2 / CR);
    c.save();
    setMap(c, g, A, B);
    band(c, g, da - 0.8, db + 0.8);
    c.clip();
    paint(c, false);
    c.fillStyle = `rgba(20,10,4,${(0.36 * v * v).toFixed(3)})`;
    c.fillRect(-W, -H, 3 * W, 3 * H);
    c.restore();
  }

  const NS_V = 10;
  const qV = (PI * CR) / 2 / NS_V;
  for (let i = 0; i < NS_V; i++) {
    const da = (PI * CR) / 2 + i * qV;
    const db = da + qV;
    const fa = fmap(da, CR);
    const fb = fmap(db, CR);
    const B = (fb - fa) / qV;
    const A = fa - B * da;
    const v = Math.sin((da + db) / 2 / CR);
    c.save();
    setMap(c, g, A, B);
    band(c, g, da - 0.8, db + 0.8);
    c.clip();
    paint(c, true);
    c.fillStyle = shadeV(v);
    c.fillRect(-W, -H, 3 * W, 3 * H);
    c.restore();
  }

  // Flat kraft verso flap beyond PI * CR
  c.save();
  setMap(c, g, PI * CR, -1);
  band(c, g, PI * CR - 0.8, 1e4);
  c.clip();
  paint(c, true);
  const e0 = g.d0 + PI * CR;
  const lg = c.createLinearGradient(
    g.nx * e0,
    g.ny * e0,
    g.nx * (e0 + 560),
    g.ny * (e0 + 560)
  );
  lg.addColorStop(0, "rgba(255,246,226,0.12)");
  lg.addColorStop(0.28, "rgba(255,246,226,0)");
  lg.addColorStop(1, "rgba(40,24,10,0.34)");
  c.fillStyle = lg;
  c.fillRect(-W, -H, 3 * W, 3 * H);
  c.restore();
}

function tearHand(c: any, t: number, imgs: CollageImages): void {
  const k = K(t) - K(cues.tear_hand);
  if (k < 0 || k > 5) return;
  const G: [number, number] = [ripX(70) - 30, 70];
  let tip: [number, number];
  let s = 1.3, rot = 0.2, lift = 0, sx = 1, sy = 1;
  if (k === 0) {
    tip = [lerp(598, G[0] - 90, 0.6), lerp(506, G[1] - 60, 0.6)];
    s = 1.12;
    rot = 0.08;
    lift = 1.3;
  } else if (k === 1) {
    tip = G;
    sx = 1.03;
    sy = 0.97;
    lift = 0.02;
  } else if (k === 2) {
    tip = [G[0] - 8, G[1] - 10];
    lift = 0.15;
    sx = 0.99;
    sy = 1.02;
  } else {
    const j = k - 3;
    tip = peelPoint(-1, j, G);
    rot = 0.2 - j * 0.12;
    lift = 0.35 + j * 0.35;
    s = 1.3 + j * 0.05;
  }
  piece(c, imgs.manicule, tip[0], tip[1], {
    ax: MT[0],
    ay: MT[1],
    rot,
    s,
    sx,
    sy,
    lift,
    id: 15,
    t,
  });
}

// ------------------------------------------------------------------ finishing layer (dust + warm vignette)
function finish(c: any, t: number): void {
  const k = K(t);
  const dk = Math.floor(k / 2);
  c.save();
  noShadow(c);
  // Subtle seeded archival dust flecks & hairlines (12fps/6fps)
  for (let i = 0; i < 24; i++) {
    const x = hash(dk * 37 + 11, i) * W;
    const y = hash(dk * 53 + 29, i) * H;
    const r = 0.9 + hash(dk + 7, i) * 2.2;
    c.fillStyle = i % 3 === 0 ? "rgba(248,242,226,0.22)" : "rgba(38,24,10,0.18)";
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fill();
  }
  for (let i = 0; i < 4; i++) {
    const x = hash(dk * 91 + 3, i) * W;
    const y = hash(dk * 97 + 5, i) * H;
    const a = hash(dk * 13, i) * 2 * PI;
    const len = 14 + hash(dk * 17, i) * 28;
    c.strokeStyle = "rgba(42,28,14,0.16)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + Math.cos(a + 0.5) * len * 0.5, y + Math.sin(a + 0.5) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
    c.stroke();
  }

  // Warm kraft edge vignette
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05);
  g.addColorStop(0, "rgba(40,20,5,0)");
  g.addColorStop(1, "rgba(40,20,5,0.28)");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.restore();
}

// ------------------------------------------------------------------ master frame renderer
export function renderCollageFrame(c: any, frameIdx: number, imgs: CollageImages): void {
  const t = clamp(frameIdx / 30, 0, 9.999);
  c.setTransform(1, 0, 0, 1, 0, 0);
  noShadow(c);
  c.globalAlpha = 1;

  const kt = ks(t, cues.tear[0]);
  if (kt < 0) {
    c.save();
    applyCam(c, cam(t));
    mainPage(c, t, imgs);
    c.restore();
    tearHand(c, t, imgs);
  } else {
    const kk = kt - 2;
    c.drawImage(imgs.red, 0, 0);
    c.save();
    if (kk === 0 || kk === 1) {
      const sh = [
        [6, -5],
        [-3, 3],
      ][kk];
      c.translate(sh[0], sh[1]);
    }
    endPage(c, t, imgs);

    if (kt < 2 || kk < 6) {
      const pageC = createVirtualCanvas(W, H);
      const pageX = pageC.getContext("2d");
      pageX.save();
      applyCam(pageX, cam(cues.tear[0] - 1e-3));
      mainPage(pageX, cues.tear[0] - 1e-3, imgs);
      pageX.restore();

      if (kt < 2) {
        c.drawImage(pageC, 0, 0);
        const n = Math.round(TEAR.length * [0.42, 0.8][kt]);
        c.save();
        c.lineJoin = "round";
        for (const [w, col] of [
          [11, "rgba(30,18,8,0.35)"],
          [6, "#EFE7D6"],
        ] as [number, string][]) {
          c.beginPath();
          TEAR.slice(0, n).forEach(([x, y], j) => {
            if (j) c.lineTo(x + 2, y);
            else c.moveTo(x + 2, y);
          });
          c.lineWidth = w;
          c.strokeStyle = col;
          c.stroke();
        }
        c.restore();
      } else if (kk < 6) {
        curlHalf(c, pageC, -1, kk, imgs);
        curlHalf(c, pageC, 1, kk - 1, imgs);
        if (kk < 2) {
          const tearPts: [number, number, number, number][] = TEAR.filter((_, i) => i % 9 === 4).map(
            ([x, y], i) => [x, y, i % 2 ? 1 : -1, hash(71, i) - 0.5]
          );
          flecks(c, tearPts, kk, 700, 10);
        }
      }
    }

    tearHand(c, t, imgs);
    c.restore();
  }

  finish(c, t);
}
