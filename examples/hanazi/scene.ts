import cues from "./cues.json";
import { simulateParticles, createWiggle, createOpacityOverLife } from "@anonmotion/particles";
import {
  W, H, FPS, FR, PI, DEG, FONT_CJK, PL, type HanaziImages,
  clamp, lerp, E, springDamped, h1, hand, kick, addK, popOut,
  drawPlacedImage, plate3,
} from "./helpers";
import {
  type HZSpec, charXf, drawHZChar, driveHZ,
  drawSparkle, drawBurst, drawFocusLines, drawSunburstRays, drawSweatDrop,
  drawPuffStroke, drawBattery, drawGuestTag, drawWarnBanner, drawHairMeter,
  drawCertStamp, drawBadgeOnce,
} from "./hanazi";

// ------------------------------------------------------------------ Static 花字 specs
const TITLE_TX = [196, 368, 540, 712, 884];
const TITLE_TDY = [6, -16, 10, -12, 4];
const TITLE_TR = [-7, 4, -3, 6, -5];
const TITLE_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 168,
  white: 13,
  outer: 12,
  outerColor: "#FF3D7F",
  ext: 16,
  extColor: "#A3124F",
  gloss: 0.55,
  fill: "#FFE23A",
  fillTop: "#FFFBD6",
  fillBottom: "#FF9A1F",
  chars: [..."今日份快乐"].map((ch, i) => ({
    ch,
    x: TITLE_TX[i],
    y: 1515 + TITLE_TDY[i],
    rot: TITLE_TR[i],
    t0: cues.title[i],
    drop: 90,
    r0: i % 2 ? 16 : -16,
  })),
};

const SP1: [number, number, number, number][] = [
  [100, 1372, 36, 0.8],
  [990, 1395, 26, 0.867],
  [948, 1660, 40, 0.933],
  [140, 1690, 24, 1.0],
  [560, 1330, 18, 1.067],
];

const ASIDE_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 700,
  size: 64,
  white: 0,
  outer: 7,
  outerColor: "#5A3A22",
  ext: 5,
  extColor: "#3A2412",
  anchor: "left",
  fill: "#FFFFFF",
  chars: [
    { ch: "（小声）", x: 70, y: 372, size: 46, fill: "#FFE88A" },
    { ch: "正在光合作用…", x: 92, y: 452 },
  ],
};

const BATT_LBL_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 48,
  white: 0,
  outer: 7,
  outerColor: "#1E2A78",
  ext: 6,
  extColor: "#0E1440",
  fill: "#FFFFFF",
  chars: [
    { ch: "充电中…", x: 222, y: 738, t0: cues.battery + 3 * FR, drop: 12 },
    { ch: "满电!", x: 214, y: 738, size: 58, t0: cues.charge[2] + 2 * FR, drop: 0, r0: -10, fill: "#FFE14D" },
  ],
};

const QM_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 245,
  white: 12,
  outer: 11,
  outerColor: "#1E2A78",
  ext: 15,
  extColor: "#0E1440",
  gloss: 0.5,
  fill: "#3FD8FF",
  chars: [
    { ch: "？", x: 250, y: 560, size: 200, rot: -14, t0: cues.qmarks[0], drop: 0, r0: -20, fill: "#3FD8FF", fillTop: "#E6FCFF", fillBottom: "#1A86F0" },
    { ch: "？", x: 478, y: 430, size: 245, rot: 6, t0: cues.qmarks[1], drop: 0, r0: -20, fill: "#FF68AE", fillTop: "#FFE6F3", fillBottom: "#E0247A" },
    { ch: "？", x: 760, y: 330, size: 290, rot: 15, t0: cues.qmarks[2], drop: 0, r0: -20, fill: "#FFE23A", fillTop: "#FFFBD6", fillBottom: "#FF9A1F" },
  ],
};

const QUIET_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 96,
  white: 8,
  outer: 10,
  outerColor: "#1E2A78",
  ext: 9,
  extColor: "#0E1440",
  skew: -7,
  shadowColor: "rgba(11,16,48,0.42)",
  fill: "#E8F2FC",
  fillTop: "#FFFFFF",
  fillBottom: "#A9C4E0",
  chars: [..."空气突然安静"].map((ch, i) => ({
    ch,
    x: 150 + [0, 10, -6, 8, -4, 6][i],
    y: 760 + i * 112,
    rot: [-5, 3, -2, 4, -3, 2][i],
    t0: cues.quiet[i],
  })),
};

const SWEAT_SPEC = cues.sweat.map((t0, i) => ({
  t0,
  x: [880, 968][i],
  y: [560, 700][i],
  s: [1.35, 1][i],
}));

const PUFFS: [number, number, number, number][] = [
  [330, 262, -118, 1],
  [800, 300, -62, 1],
  [150, 560, -160, 1.1],
  [936, 590, -20, 1.1],
  [96, 860, 178, 1],
  [986, 860, 2, 1],
  [226, 405, -140, 0.8],
  [888, 430, -40, 0.8],
];

const SHOCK_SX = [292, 548, 742, 826];
const SHOCK_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 242,
  white: 13,
  outer: 13,
  outerColor: "#1A1030",
  ext: 18,
  extColor: "#1A1030",
  extX: 6,
  skew: -8,
  gloss: 0.45,
  fill: "#FF1E3C",
  fillTop: "#FF8A8A",
  fillBottom: "#C4001E",
  chars: [..."震惊!!"].map((ch, i) => ({
    ch,
    x: SHOCK_SX[i],
    y: 1318 + [12, -10, -22, -34][i],
    rot: [-7, -3, 6, 12][i],
    t0: cues.shock[Math.min(i, 2)] + (i === 3 ? FR : 0),
    drop: 0,
    r0: [-18, 14, 20, 24][i],
  })),
};

const SUB_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 88,
  white: 0,
  outer: 11,
  outerColor: "#16B9F0",
  ext: 10,
  extColor: "#0F2A6B",
  fill: "#FFFFFF",
  chars: [..."这发量合理吗？！"].map((ch, i) => ({
    ch,
    x: 540 - 3.3 * 90 + i * 90 + (i === 6 ? 10 : i === 7 ? -24 : 0),
    y: 1712 + (i % 2 ? -5 : 5),
    rot: 0,
    t0: cues.subline + i * FR,
  })),
};

const BAO_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 100,
  white: 10,
  outer: 9,
  outerColor: "#1A1030",
  ext: 11,
  extColor: "#1A1030",
  skew: -8,
  gloss: 0.45,
  fill: "#FFE14D",
  fillTop: "#FFF3A0",
  fillBottom: "#FF9A1F",
  chars: [..."爆表!"].map((ch, i) => ({
    ch,
    x: 796 + i * 92 - (i === 2 ? 22 : 0),
    y: 528 + [0, -12, -22][i],
    rot: [6, 10, 14][i],
    t0: cues.bao + i * FR,
    drop: 0,
    r0: [-16, 14, 22][i],
  })),
};

const SP2: [number, number, number, number][] = [
  [118, 1228, 46, 8.13],
  [966, 1270, 36, 8.197],
  [1004, 1560, 28, 8.263],
  [80, 1580, 32, 8.33],
  [960, 410, 42, 8.6],
  [128, 470, 28, 8.667],
  [540, 300, 22, 8.733],
];

const JUE_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 242,
  white: 16,
  outer: 13,
  outerColor: "#4A1A8C",
  ext: 18,
  extColor: "#2A0B5A",
  gloss: 0.55,
  fill: "#FF7FC8",
  fillTop: "#FFF0FA",
  fillBottom: "#B04CFF",
  chars: [..."绝绝子"].map((ch, i) => ({
    ch,
    x: [282, 540, 798][i],
    y: 1400 + [14, -16, 8][i],
    rot: [-9, 3, 10][i],
    t0: cues.jue[i],
    drop: 110,
    r0: [-20, 16, 22][i],
  })),
};

const BYE_SPEC: HZSpec = {
  font: FONT_CJK,
  weight: 900,
  size: 164,
  white: 12,
  outer: 11,
  outerColor: "#FF3D7F",
  ext: 15,
  extColor: "#A3124F",
  gloss: 0.5,
  fill: "#FFE14D",
  fillTop: "#FFF7B2",
  fillBottom: "#FF9A1F",
  chars: [..."下期见～"].map((ch, i) => ({
    ch,
    x: 290 + i * 166 + (i === 3 ? -14 : 0),
    y: 1722,
    rot: [-5, 3, -4, 7][i],
    t0: cues.bye + i * 2 * FR,
    drop: 60,
    r0: [-14, 10, -10, 18][i],
    bob: i === 3 ? 14 : undefined,
  })),
};

// End-board confetti dot emitter powered by @anonmotion/particles
const CONFETTI_COLORS = ["#FFE14D", "#FF7FC8", "#FFFFFF"] as const;
const CONFETTI_SPAWNERS = [{
  id: "hanazi-confetti",
  rate: 0.28,
  startFrame: 120,
  max: 30,
  position: [W / 2, H * 0.45] as const,
  shape: "rect" as const,
  area: { width: W, height: H },
  velocity: { x: 0.2, y: 0.85, varianceX: 0.45, varianceY: 0.35 },
  lifespan: 110,
  lifespanVariance: 25,
  scale: 9.5,
  scaleVariance: 4.5,
}];
const CONFETTI_BEHAVIORS = [
  createWiggle(0.05, 0.35, 0.02, { z: false }),
  createOpacityOverLife([0, 0.85, 0.85, 0]),
];

function drawEndBoardBg(c: any, t: number): void {
  c.save();
  c.fillStyle = "#2CCBF2";
  c.fillRect(0, 0, W, H);

  // Diagonal scrolling light-cyan stripes (-35 deg)
  c.save();
  c.translate(W / 2, H / 2);
  c.rotate(-35 * DEG);
  const shift = (t * 36) % 92;
  c.fillStyle = "#56D8F6";
  for (let x = -1800 + shift; x < 1800; x += 92) {
    c.fillRect(x, -1800, 46, 3600);
  }
  c.restore();

  // Radial white glow
  const rg = c.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, H * 0.6);
  rg.addColorStop(0, "rgba(255,255,255,0.55)");
  rg.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = rg;
  c.fillRect(0, 0, W, H);

  // Drifting confetti dots
  const dots = simulateParticles({
    frame: t * FPS,
    fps: FPS,
    spawners: CONFETTI_SPAWNERS,
    behaviors: CONFETTI_BEHAVIORS,
    sortBy: "none",
  });
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    if (d.opacity <= 0.01) continue;
    c.globalAlpha = d.opacity;
    c.fillStyle = CONFETTI_COLORS[d.index % 3];
    c.beginPath();
    c.arc(d.position.x, d.position.y, d.scale, 0, PI * 2);
    c.fill();
  }
  c.restore();
}

function drawCandyWipe(c: any, tw: number): void {
  const u = (tw - (cues.wipe - 0.23)) / 0.46;
  if (u <= 0 || u >= 1) return;
  const cx = lerp(2400, -2400, E.inOutSine(u));
  const BW = 1900;
  const bar = 90;
  const dv = 8;

  c.save();
  c.translate(540, 960);
  c.rotate(-20 * DEG);
  c.translate(cx, 0);

  // Striped cyan/white center band
  c.save();
  c.beginPath();
  c.rect(-BW / 2, -1700, BW, 3400);
  c.clip();
  c.fillStyle = "#2CCBF2";
  c.fillRect(-BW / 2, -1700, BW, 3400);
  c.rotate(50 * DEG);
  const shift = (tw * 30 * 60) % 128;
  c.fillStyle = "#FFFFFF";
  for (let sx = -2600 + shift; sx < 2600; sx += 128) {
    c.fillRect(sx, -2600, 58, 5200);
  }
  c.restore();

  // Outer graphic color bars: navy | cyan | navy | lemon | navy | pink | navy edge
  for (const sg of [-1, 1]) {
    let x = BW / 2;
    for (const col of ["#2CCBF2", "#FFE14D", "#FF3D7F"]) {
      c.fillStyle = "#1E2A78";
      c.fillRect(sg > 0 ? x : -x - dv, -1700, dv, 3400);
      x += dv;
      c.fillStyle = col;
      c.fillRect(sg > 0 ? x : -x - bar, -1700, bar, 3400);
      x += bar;
    }
    c.fillStyle = "#1E2A78";
    c.fillRect(sg > 0 ? x : -x - 14, -1700, 14, 3400);
  }

  c.restore();
}

// ------------------------------------------------------------------ Master frame renderer
export function renderHanaziFrame(c: any, frameIdx: number, imgs: HanaziImages): void {
  const fN = frameIdx;
  let t = clamp(frameIdx * FR, 0, 9.999);
  const HOLD = cues.freeze_hold;
  const TOUT = cues.freeze + 4 * FR;

  const inS1 = t < cues.scratch;
  const inS2 = t >= cues.scratch && t < cues.wipe;
  const inS3 = t >= cues.wipe;

  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = "#1B1B22";
  c.fillRect(0, 0, W, H);

  // End board cyan stripes visible behind shrinking polaroid card
  if (t >= cues.freeze) {
    drawEndBoardBg(c, t);
  }

  const K6 = kick(t, cues.drop, 26, 7, 11);
  const K3 = kick(t, cues.punch2, 10, 10, 13);
  const K25 = kick(t, cues.scratch, 12, 12, 14);
  const K85 = kick(t, cues.stamp, 14, 10, 13);

  // ---------------- SHOT 1: sunbathing white cat + ear flick + warm sun flare
  if (inS1) {
    const up = t - cues.charge[2];
    const pz = up < 0 ? 0 : up < 2 * FR ? E.outQuad(up / (2 * FR)) : Math.exp(-(up - 2 * FR) * 6);
    const h = addK(hand(t, 1, 0.8), kick(t, cues.charge[2], 7, 12, 14));
    const Z =
      lerp(1.02, 1.1, E.inOutSine(clamp(t / 2.5))) *
      (1 + 0.15 * (1 - E.outExpo(clamp(t / (4 * FR))))) *
      (1 + 0.06 * pz);

    c.save();
    c.translate(540, 960);
    c.rotate(h.r * DEG);
    c.translate(-540, -960);
    drawPlacedImage(c, imgs.i1, PL.i1, Z, 640, 900, h);

    // 4-frame ear flick overlay at t = 1.5s
    const ef = fN - Math.round(cues.ear * 30);
    if (ef >= 0 && ef < 4) {
      const earImg = [imgs.e11, imgs.e16, imgs.e11, imgs.e6][ef];
      drawPlacedImage(c, earImg, PL.i1, Z, 640, 900, h);
    }

    // Warm sun glow top-right
    c.save();
    c.globalAlpha = 0.6 + 0.1 * Math.sin(t * 2.1);
    const sg = c.createRadialGradient(W * 0.92, H * 0.06, 0, W * 0.92, H * 0.06, H * 0.55);
    sg.addColorStop(0, "rgba(255,236,170,0.85)");
    sg.addColorStop(0.4, "rgba(255,196,110,0.35)");
    sg.addColorStop(1, "rgba(255,170,90,0)");
    c.fillStyle = sg;
    c.fillRect(0, 0, W, H);
    c.restore();

    c.restore();
  }

  // ---------------- SHOT 2: grey cat side-eye + snap punch onto one staring eye
  if (inS2) {
    const h = addK(hand(t, 2, 1), K25, K3);
    const zc = 1 + 0.1 * Math.exp(-(t - cues.scratch) * 14);
    const zp = t < cues.punch2 ? 0 : E.outQuart(clamp((t - cues.punch2) / (4 * FR)));
    const Z = zc * lerp(1.0, 1.36, zp) * (1 + 0.015 * (t - cues.scratch));

    c.save();
    c.translate(540, 960);
    c.rotate(h.r * DEG);
    c.translate(-540, -960);
    drawPlacedImage(
      c,
      imgs.i2,
      PL.i2,
      Z,
      lerp(540, 600, zp),
      lerp(1080, 1010, zp),
      h,
      lerp(PL.i2.fx, 0.64, zp),
      lerp(0.6, 0.58, zp)
    );
    c.restore();
  }

  // ---------------- SHOT 3 + FREEZE POLAROID CARD
  if (inS3) {
    const tt = Math.min(t, cues.freeze);
    const hero = tt >= cues.drop;
    const uf = t - cues.freeze;
    const uh = (uf - HOLD) / (11 * FR);
    const p =
      uf < HOLD
        ? 0
        : uh < 1
          ? E.inOutSine(uh)
          : 1 + 0.035 * Math.exp(-(uh - 1) * 2.2) * Math.sin((uh - 1) * 4.4);
    const e = clamp(p, 0, 1.06);
    const zf = uf >= 0 ? lerp(1, 1.03, E.outCubic(clamp(uf / HOLD))) : 1;
    const sc = lerp(zf, 0.72, p);
    const rot = lerp(0, -4, p) + (t >= cues.stamp ? K85.r * 12 : 0);
    const ty = lerp(0, -40, p);
    const kx = t >= cues.stamp ? K85.x : 0;
    const ky = t >= cues.stamp ? K85.y : 0;

    c.save();
    // Cardwrap transform
    c.translate(kx, ty + ky);
    c.translate(540, 960);
    c.rotate(rot * DEG);
    c.scale(sc, sc);
    c.translate(-540, -960);

    const T = 190 * e;
    const Bm = 560 * e;
    const L = 70 * e;
    const b = 30 * e;

    // White polaroid border + drop shadow once card shrinks
    if (p > 0) {
      c.save();
      c.shadowColor = `rgba(8,40,70,${(0.4 * e).toFixed(3)})`;
      c.shadowBlur = 60 * e;
      c.shadowOffsetX = 0;
      c.shadowOffsetY = 34 * e;
      c.fillStyle = "#FFFFFF";
      c.beginPath();
      c.roundRect(L - b, T - b, W - 2 * L + 2 * b, H - T - Bm + 2 * b, 36 * e);
      c.fill();
      c.restore();

      // Clip interior shot to inset rounded rect
      c.beginPath();
      c.roundRect(L, T, W - 2 * L, H - T - Bm, 30 * e);
      c.clip();
    }

    let h = { x: 0, y: 0, r: 0 };
    if (!hero) {
      const tf = Math.min(fN * FR, cues.drop - 1e-4);
      const a = plate3(tf - 0.25 * FR);
      const bv = plate3(Math.min(tf + 0.25 * FR, cues.drop - 1e-4));
      const P = plate3(tt);
      h = P.h;
      c.save();
      c.translate(540, 960);
      c.rotate(h.r * DEG);
      c.translate(-540, -960);
      if (Math.abs(bv.g.S / a.g.S - 1) > 0.035) {
        // Radial zoom-blur on 三连推 snap frames (10 shutter sub-samples)
        const n = 10;
        for (let i = 0; i < n; i++) {
          const g = plate3(Math.min(tf + (i / (n - 1) - 0.5) * 0.5 * FR, cues.drop - 1e-4)).g;
          c.globalAlpha = 1 / (i + 1);
          c.drawImage(imgs.i3, g.x, g.y, PL.i3.iw * g.S, PL.i3.ih * g.S);
        }
        c.globalAlpha = 1;
      } else {
        c.drawImage(imgs.i3, P.g.x, P.g.y, PL.i3.iw * P.g.S, PL.i3.ih * P.g.S);
      }
      c.restore();
    } else {
      h = addK(hand(tt, 3, 1.3), kick(tt, cues.drop, 26, 7, 11), kick(tt, cues.meter, 14, 9, 13));
      c.save();
      c.translate(540, 960);
      c.rotate(h.r * DEG);
      c.translate(-540, -960);

      // Spinning sunburst rays
      drawSunburstRays(c, 8 + (tt - cues.drop) * 14);

      // 炸毛 fluffy hero cat cutout sprite substitution @ 12 fps
      const u = tt - cues.drop;
      const Zc = lerp(0.8, 0.86, E.outCubic(clamp(u / 1.5)));
      const fq = Math.round(tt * 30);
      const fd = fq - Math.round(cues.drop * 30);
      const fm = fq - Math.round(cues.meter * 30);
      const boilSprites = [imgs.hB0, imgs.hB1, imgs.hB2];
      const heroImg =
        fm >= 0 && fm < 2
          ? imgs.hL135
          : (fm >= 2 && fm < 4) || (fd >= 2 && fd < 4)
            ? imgs.hL12
            : fd < 2
              ? imgs.hL06
              : boilSprites[Math.floor(tt * 12) % 3];

      const um = tt - cues.meter;
      const q = um >= 0 ? 0.06 * Math.exp(-um * 9) * Math.cos(um * 26) : 0;
      const pop = 1 + 0.05 * Math.exp(-Math.max(0, u - FR) * 14);
      c.save();
      c.translate(540, 1420);
      c.scale(pop * (1 + q), pop * (1 - 0.7 * q));
      c.translate(-540, -1420);
      drawPlacedImage(c, heroImg, PL.hero, Zc, 540, 880, h, 0.53, 0.51, true);
      c.restore();

      c.restore();
    }

    c.restore();
  }

  // ---------------- Vignette (active before freeze)
  if (t < cues.freeze) {
    c.save();
    const vg = c.createRadialGradient(W * 0.5, H * 0.46, H * 0.34, W * 0.5, H * 0.46, H * 0.68);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(28,8,30,0.42)");
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
    c.restore();
  }

  // ---------------- FX / 花字 Layer
  const FK = t >= cues.drop && t < cues.freeze ? K6 : inS2 ? addK(K25, K3) : { x: 0, y: 0, r: 0 };
  const off = { x: FK.x * 0.6, y: FK.y * 0.6 };

  // Shot 1 captions: 今日份快乐 + quarter-beat hop wave, sparkles, aside typewriter, solar battery
  if (t < cues.scratch) {
    TITLE_SPEC.chars.forEach((ch, i) => {
      const f = charXf(t, ch, { wig: 2.2, bob: 4 });
      if (!f) return;
      let hy = 0;
      let sq = 0;
      for (const b of cues.title_beats) {
        const u = t - b - i * 2 * FR;
        const air = 0.24;
        if (u > -0.07 && u < 0) sq += (0.11 * (u + 0.07)) / 0.07;
        else if (u >= 0 && u < air) {
          const k = u / air;
          hy += 40 * 4 * k * (1 - k);
          sq += (k < 0.15 ? 0.11 * (1 - k / 0.15) : 0) - 0.07 * Math.sin(PI * k);
        } else if (u >= air && u < air + 0.16) {
          const w = (u - air) / 0.16;
          sq += 0.13 * Math.exp(-w * 3) * Math.cos(w * 7.5);
        }
      }
      drawHZChar(
        c,
        TITLE_SPEC,
        ch,
        ch.x + off.x,
        ch.y + f.y - hy + off.y + 60 * sq,
        (ch.rot || 0) + f.r,
        f.s * (1 + sq),
        f.s * (1 - sq)
      );
    });

    for (const [x, y, r, t0] of SP1) {
      const u = t - t0;
      if (u < 0) continue;
      const s = springDamped(u, 0.4, 26) * (0.8 + 0.2 * Math.sin(2 * PI * 1.8 * t + x));
      drawSparkle(c, x, y, r, u * 40 + x, s);
    }

    // （小声）正在光合作用… clipped typewriter reveal
    const ua = t - cues.aside;
    if (ua >= 0) {
      const n = Math.floor(ua * 30) + 1;
      const k1 = clamp(n / 4);
      const k2 = clamp((n - 4) / 7);
      const s = 0.92 + 0.08 * springDamped(ua, 0.6, 22);
      const w = Math.sin(2 * PI * 0.7 * t) * 0.8;
      c.save();
      c.translate(off.x, off.y);
      c.translate(300, 420);
      c.rotate((-4 + w) * DEG);
      c.scale(s, s);
      c.translate(-300, -420);

      // Line 1 clipped
      c.save();
      c.beginPath();
      c.rect(40, 320, k1 * 260, 100);
      c.clip();
      drawHZChar(c, ASIDE_SPEC, ASIDE_SPEC.chars[0], 70, 372, 0, 1);
      c.restore();

      // Line 2 clipped
      if (k2 > 0) {
        c.save();
        c.beginPath();
        c.rect(40, 400, k2 * 560, 110);
        c.clip();
        drawHZChar(c, ASIDE_SPEC, ASIDE_SPEC.chars[1], 92, 452, 0, 1);
        c.restore();
      }
      c.restore();
    }

    // Battery gag + label (充电中… -> 满电！)
    drawBattery(c, t, cues.battery, cues.charge, off);
    BATT_LBL_SPEC.chars.forEach((ch, j) => {
      const f = charXf(t, ch, { wig: 1.2, bob: 2 });
      const vis = f && t < (j ? cues.scratch : cues.charge[2]);
      if (!vis || !f) return;
      drawHZChar(c, BATT_LBL_SPEC, ch, ch.x + off.x, ch.y + f.y + off.y, (ch.rot || 0) + f.r, f.s);
    });
  }

  // Shot 2 captions: ??? hopping on beat, vertical 空气突然安静, 2 sweat drops
  if (t >= cues.scratch && t < cues.wipe) {
    QM_SPEC.chars.forEach((ch, i) => {
      const f = charXf(t, ch, { wig: 0, bob: 0 });
      if (!f) return;
      const u = t - (ch.t0 || 0);
      const ph = ((((t - 2.75 - i * 0.083) / 0.5) % 1) + 1) % 1;
      const on = clamp((u - 0.2) / 0.15);
      const hop = on * 46 * 4 * ph * (1 - ph);
      const sq = on * Math.exp(-Math.pow(Math.min(ph, 1 - ph) / 0.07, 2));
      drawHZChar(
        c,
        QM_SPEC,
        ch,
        ch.x + off.x,
        ch.y - hop + off.y,
        (ch.rot || 0) + f.r + on * 5 * Math.sin(2 * PI * ph),
        f.s * (1 + 0.12 * sq),
        f.s * (1 - 0.14 * sq)
      );
    });

    driveHZ(c, t, QUIET_SPEC, { until: cues.wipe, z: 0.82, w: 34, wig: 0.6, bob: 1, wf: 0.6 }, off);

    for (const d of SWEAT_SPEC) {
      const u = t - d.t0;
      if (u < 0) continue;
      const s = springDamped(u, 0.5, 24) * d.s;
      const slide = 74 * E.inQuad(clamp((u - 0.15) / 0.75));
      const alpha = 1 - clamp((u - 0.75) / 0.2);
      drawSweatDrop(
        c,
        d.x + off.x,
        d.y + slide + off.y,
        12,
        s * (1 - 0.05 * clamp(slide / 74)),
        s * (1 + 0.12 * clamp(slide / 74)),
        alpha
      );
    }
  }

  // Shot 3 pre-drop: 嘉宾 name tag + 前方高能 warning banner
  drawGuestTag(c, t, cues.tag, cues.warn, cues.tagOut);

  if (t >= cues.warn && t < cues.drop) {
    const u = t - cues.warn;
    const s = lerp(1.7, 1, springDamped(u, 0.5, 24));
    const r = lerp(-14, -5, springDamped(u, 0.45, 20));
    const jx = t > cues.push[0] ? (h1(Math.floor(t * 15)) - 0.5) * 14 : 0;
    const jy = t > cues.push[0] ? (h1(Math.floor(t * 15) + 99) - 0.5) * 8 : 0;
    const bl = [...cues.warn_beeps, ...cues.push].some((b) => t >= b && t < b + 2 * FR);
    drawWarnBanner(c, 540 + jx, 1470 + jy, r, s, bl ? 0.55 : 0);
  }

  // Shot 3 hero drop: focus lines, fur puff strokes, double starburst, 震惊!!, 这发量合理吗?!, 发量检测 meter + 爆表!
  if (t >= cues.drop && t < TOUT + 0.17) {
    const boil = Math.floor(Math.min(t, cues.freeze) * 12) % 3;
    const po = popOut(t, TOUT);
    const fm = fN - Math.round(cues.meter * 30);
    const rh =
      fm >= 0 && fm < 3
        ? [
            [10, -5],
            [-10, 6],
            [6, -3],
          ][fm]
        : [0, 0];
    const offH = { x: off.x + rh[0], y: off.y + rh[1] };
    const rb = fm >= 0 ? 1 + 0.1 * Math.exp(-(t - cues.meter) * 12) : 1;
    const u = t - cues.drop;

    if (t < TOUT) {
      drawFocusLines(c, 540, 700, 300 + boil, 0.95 - 0.25 * clamp(u / 0.6), 56);
    }

    PUFFS.forEach(([px, py, a, pk], i) => {
      const up = t - cues.drop - FR - i * 0.5 * FR;
      const k = springDamped(up, 0.45, 26);
      const bj = Math.floor(Math.min(t, cues.freeze) * 12) + i * 7;
      const d = 34 * (1 - clamp(k)) + 5 * Math.sin(2 * PI * 1.3 * t + i);
      const ar = a * DEG;
      drawPuffStroke(
        c,
        px + off.x + d * Math.cos(ar) + (h1(bj) - 0.5) * 5,
        py + off.y + d * Math.sin(ar) + (h1(bj + 3) - 0.5) * 5,
        a + (h1(bj + 5) - 0.5) * 7,
        Math.max(0, k) * pk * po
      );
    });

    const bs = springDamped(u + 2 * FR, 0.42, 24) * po * rb;
    const cx = 540 + offH.x;
    const cy = 1330 + offH.y;
    drawBurst(c, cx + 16, cy + 18, 452, 304, 15, 200 + boil, -3, bs, "#FF3D7F", "#1A1030", 9);
    drawBurst(c, cx, cy, 432, 288, 15, 100 + boil, -5 + 1.2 * Math.sin(t * 7), bs, "#FFF15A", "#1A1030", 10);

    driveHZ(c, t, SHOCK_SPEC, { from: cues.drop, t1: TOUT, wig: 2.4, bob: 3, wf: 1.6 }, offH);

    // Rotated subline: 这发量合理吗？！
    c.save();
    c.translate(540, 1712);
    c.rotate(-3 * DEG);
    c.translate(-540, -1712);
    driveHZ(c, t, SUB_SPEC, { t1: TOUT, z: 0.6, w: 28, wig: 1.2, bob: 2 }, off);
    c.restore();

    // 发量检测 meter + 爆表！
    const um = t - (cues.meter - 3 * FR);
    if (um >= 0) {
      let s = 1;
      let o = 1;
      if (t < cues.meter) {
        const k = um / (3 * FR);
        s = lerp(1.9, 1, E.inQuad(k));
        o = clamp(k * 2.5);
      } else {
        const w = t - cues.meter;
        s = 1 - 0.08 * Math.exp(-w * 16) * Math.cos(w * 44);
      }
      s *= po;
      const mk = kick(t, cues.meter, 10, 10, 13);
      const wn = clamp((t - cues.needle[0]) / (cues.needle[1] - cues.needle[0]));
      const buzz =
        t >= cues.needle[1]
          ? 3.5 * Math.sin(2 * PI * 17 * t) * (0.4 + 0.6 * Math.exp(-(t - cues.needle[1]) * 5))
          : 0;
      const needleDeg = lerp(-88, 96, E.outBack(wn)) + buzz;
      drawHairMeter(
        c,
        826 + mk.x + off.x * 0.5,
        318 + mk.y + off.y * 0.5,
        7 + (t < cues.meter ? 8 * (1 - um / (3 * FR)) : 0) + 0.8 * Math.sin(t * 2.6),
        s,
        o,
        needleDeg
      );
      driveHZ(c, t, BAO_SPEC, { t1: TOUT, wig: 3, bob: 3, wf: 1.8 }, { x: mk.x, y: mk.y });
    }
  }

  // ---------------- End Card: 绝绝子 + sparkles + 猫主子认证 stamp + 下期见～
  driveHZ(c, t, JUE_SPEC, { wig: 2.6, bob: 5, wf: 1.0 });
  for (const [x, y, r, t0] of SP2) {
    const u = t - t0;
    if (u < 0) continue;
    const s = springDamped(u, 0.4, 26) * (0.78 + 0.22 * Math.sin(2 * PI * 1.6 * t + y));
    drawSparkle(c, x, y, r, u * 50 + y, s);
  }
  driveHZ(c, t, BYE_SPEC, { wig: 2, bob: 7, wf: 1.2 });

  const ust = t - (cues.stamp - 0.13);
  if (ust >= 0) {
    let s = 1;
    let o = 1;
    if (t < cues.stamp) {
      const k = ust / 0.13;
      s = lerp(2.5, 1, E.inQuad(k));
      o = clamp(k * 2.2);
    } else {
      const w = t - cues.stamp;
      s = 1 - 0.09 * Math.exp(-w * 16) * Math.cos(w * 44);
    }
    drawCertStamp(
      c,
      812 + K85.x * 0.5,
      1085 + K85.y * 0.5,
      -14 + (t < cues.stamp ? -10 * (1 - ust / 0.13) : 0) + 0.8 * Math.sin(t * 2.2),
      s,
      o
    );
  }

  // ---------------- Candy wipe (on top of captions, beneath program badge)
  drawCandyWipe(c, fN * FR);

  // ---------------- Persistent Program Badge (喵呜日记 EP.07) with shutter smear on fast flights
  const badgePose = (tb: number): [number, number, number, number] => {
    let cxp = 224;
    let cyp = 142 + 2 * Math.sin(tb * 2.4);
    let br = 0.6 * Math.sin(tb * 1.7);
    let bs = 1;
    if (tb < 10 * FR) {
      const a = clamp(tb / (3 * FR));
      const k = E.outBack(clamp((tb - 3 * FR) / (7 * FR)));
      bs = lerp(lerp(2.4, 2.0, E.outQuad(a)), 1, k);
      cxp = lerp(540, 224, k);
      cyp = lerp(820, 142, k);
      br = lerp(-6, 0, k);
    }
    const us = tb - cues.sting;
    if (us >= 0 && us < 0.36) {
      const m = springDamped(us, 0.42, 30) * (1 - E.inCubic(clamp((us - 0.2) / 0.16)));
      bs = lerp(1, 2.6, m);
      cxp = lerp(cxp, 540, clamp(m));
      cyp = lerp(cyp, 940, clamp(m));
      br = lerp(br, -4, clamp(m));
    }
    return [cxp - 170 * bs, cyp - 50 * bs, br, bs];
  };
  const tf = fN * FR;
  const pa = badgePose(tf - 0.25 * FR);
  const pb = badgePose(tf + 0.25 * FR);
  const fast = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) + 180 * Math.abs(pb[3] - pa[3]) > 8;
  if (fast) {
    const N = 12;
    for (let i = 0; i < N; i++) {
      const v = badgePose(tf + (i / (N - 1) - 0.5) * 0.5 * FR);
      drawBadgeOnce(c, v[0], v[1], v[2], v[3], 1 / (i + 1));
    }
  } else {
    const v = badgePose(t);
    drawBadgeOnce(c, v[0], v[1], v[2], v[3], 1);
  }

  // ---------------- Impact white flashes
  let fl = fN === Math.round(cues.drop * 30) ? 1 : fN === Math.round(cues.freeze * 30) ? 0.85 : 0;
  for (const p of cues.push) if (fN === Math.round(p * 30)) fl = 0.2;
  if (fl > 0) {
    c.save();
    c.globalAlpha = fl;
    c.fillStyle = "#FFFFFF";
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}
