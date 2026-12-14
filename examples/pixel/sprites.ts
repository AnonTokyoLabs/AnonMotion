import { rasterizeGlyph } from "@anonmotion/layout-utils";
import { W, H, M } from "./palette";

export interface Sprite {
  w: number;
  h: number;
  d: Uint8Array;
  fill?: Uint8Array;
}

export const LEG: Record<string, number> = {
  k: M(0), w: M(8), r: M(27), R: M(26), o: M(12), s: M(28), S: M(25), b: M(4), B: M(3), y: M(14), Y: M(13),
  u: M(15), l: M(23), L: M(22), e: M(21), t: M(24), p: M(11), P: M(10), g: M(19), G: M(18), q: M(20), c: M(5), v: M(6),
  z: M(7), C: M(3), n: M(2), m: M(9), i: M(29), I: M(30), h: M(31), x: M(1),
};

export function spr(rows: string[]): Sprite {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const d = new Uint8Array(w * h);
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const c = LEG[r[x]];
      if (c) d[y * w + x] = c;
    }
  });
  return { w, h, d };
}

export function outline(s: Sprite, col = M(0)): Sprite {
  const w = s.w + 2;
  const h = s.h + 2;
  const d = new Uint8Array(w * h);
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (s.d[y * s.w + x]) d[(y + 1) * w + x + 1] = s.d[y * s.w + x];
    }
  }
  const o = d.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!d[y * w + x]) {
        if (
          (x > 0 && d[y * w + x - 1]) ||
          (x < w - 1 && d[y * w + x + 1]) ||
          (y > 0 && d[(y - 1) * w + x]) ||
          (y < h - 1 && d[(y + 1) * w + x])
        ) {
          o[y * w + x] = col;
        }
      }
    }
  }
  return { w, h, d: o };
}

const O = (rows: string[]) => outline(spr(rows));

export function bresLine(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => void) {
  let dx = Math.abs(x1 - x0);
  let dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    fn(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) {
      e += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      e += dx;
      y0 += sy;
    }
  }
}

export function blitTo(IB: Uint8Array, s: Sprite, x: number, y: number, flip = false, remap: Record<number, number> | null = null) {
  for (let j = 0; j < s.h; j++) {
    const yy = y + j;
    if (yy < 0 || yy >= H) continue;
    for (let i = 0; i < s.w; i++) {
      const c = s.d[j * s.w + (flip ? s.w - 1 - i : i)];
      if (!c) continue;
      const xx = x + i;
      if (xx < 0 || xx >= W) continue;
      IB[yy * W + xx] = remap ? (remap[c] ?? c) : c;
    }
  }
}

const HEAD = spr([
  "...rrrrr...",
  ".rrrorrrrr.",
  "rrrorrrrrrr",
  "rrrrrRRRRrr",
  "rRrrRssssRr",
  "rRrRsssskss",
  "RRrRsssskss",
  ".RRRSssssS.",
  "..RRRSSSS..",
]);
const HEAD_BLINK: Sprite = {
  w: HEAD.w,
  h: HEAD.h,
  d: HEAD.d.map((c) => (c === M(0) ? M(25) : c)),
};

export interface HeroPoseSpec {
  bob: number;
  bf: [number, number];
  ff: [number, number];
  bh: [number, number];
  fh: [number, number];
  be?: [number, number];
  fe?: [number, number];
  tail?: string;
  lean?: number;
  noHands?: number;
  lit?: number;
  hdx?: number;
  hdy?: number;
}

export const RUN: HeroPoseSpec[] = [
  { bob: 0, bf: [-3, 3], ff: [3, 4], bh: [3, 1], fh: [-2, 2] },
  { bob: 1, bf: [-3, 2], ff: [1, 4], bh: [2, 2], fh: [-1, 3] },
  { bob: 0, bf: [0, 2], ff: [-1, 4], bh: [0, 3], fh: [1, 3] },
  { bob: 0, bf: [3, 4], ff: [-3, 3], bh: [-2, 2], fh: [3, 1] },
  { bob: 1, bf: [1, 4], ff: [-3, 2], bh: [-1, 3], fh: [2, 2] },
  { bob: 0, bf: [-1, 4], ff: [0, 2], bh: [1, 3], fh: [0, 3] },
];

export const POSE: Record<string, HeroPoseSpec> = {
  up:      { bob: 0, bf: [-2, 2], ff: [2, 3], bh: [-3, -1], fh: [3, -3], tail: "up" },
  down:    { bob: 0, bf: [-2, 4], ff: [2, 3], bh: [-3, -2], fh: [2, -3], tail: "down" },
  land:    { bob: 2, bf: [-2, 4], ff: [2, 4], bh: [-3, 2], fh: [3, 2], tail: "hang" },
  skid:    { bob: 1, bf: [-1, 4], ff: [4, 4], bh: [-3, 0], fh: [-2, 1], tail: "run1", lean: -1 },
  idle0:   { bob: 0, bf: [-1, 4], ff: [1, 4], bh: [0, 3], fh: [0, 3], tail: "hang" },
  idle1:   { bob: 1, bf: [-1, 4], ff: [1, 4], bh: [0, 3], fh: [0, 3], tail: "hang" },
  cheer:   { bob: 0, bf: [-2, 4], ff: [2, 4], bh: [-5, -5], fh: [5, -5], tail: "hang" },
  get0:    { bob: 0, bf: [-2, 4], ff: [2, 4], be: [-5, -8], bh: [-2, -14], fe: [6, -8], fh: [2, -14], tail: "hang", noHands: 1, lit: 1 },
  get1:    { bob: 1, bf: [-2, 4], ff: [2, 4], be: [-5, -7], bh: [-2, -14], fe: [6, -7], fh: [2, -14], tail: "hang", noHands: 1, hdy: -1, lit: 1 },
  flinch0: { bob: 2, bf: [-2, 4], ff: [2, 3], bh: [-2, 1], fe: [4, -3], fh: [3, -6], tail: "hang", hdx: -1 },
  flinch1: { bob: 2, bf: [-2, 4], ff: [2, 3], bh: [-2, 1], fe: [4, -4], fh: [3, -8], tail: "hang", hdx: -1 },
};

const TAILS: Record<string, number[]> = {
  run0: [0, 0, 1, 1, 1, 2],
  run1: [0, 1, 1, 2, 2, 3],
  run2: [0, 0, 0, 1, 2, 2],
  up:   [0, 1, 2, 3, 4, 5],
  down: [0, -1, -1, -2, -2, -3],
};

function heroSprite(p: HeroPoseSpec, tailMode: string, blink: boolean): Sprite {
  const w = 26, h = 28, OX = 5, OY = 6;
  const d = new Uint8Array(w * h);
  const P = (x: number, y: number, c: number) => {
    x += OX;
    y += OY;
    if (x >= 0 && x < w && y >= 0 && y < h) d[y * w + x] = c;
  };
  const b = p.bob;
  const lean = p.lean || 0;
  const tm = p.tail || tailMode;
  if (tm === "hang") {
    const pts: [number, number][] = [[3, 5], [2, 6], [2, 7], [1, 8], [1, 9]];
    pts.forEach(([x, y], i) => {
      P(x + lean, y + b, M(27));
      if (i < 4) P(x - 1 + lean, y + b, M(26));
    });
  } else {
    const dy = TAILS[tm] || TAILS.run0;
    dy.forEach((v, i) => {
      const x = 3 - i + lean;
      const y = 4 + b + v;
      P(x, y, M(27));
      if (i < 5) P(x, y + 1, M(26));
    });
  }
  const arm = (sx: number, rx: number, e: [number, number] | undefined, hnd: [number, number], c: number, cs: number, hc: number, hs: number, side: number) => {
    const y0 = 12 + b;
    const seg = (x0: number, y_0: number, x1: number, y1: number) => {
      const vert = Math.abs(y1 - y_0) >= Math.abs(x1 - x0);
      bresLine(x0, y_0, x1, y1, (x, y) => {
        P(x, y, c);
        if (vert) P(x + side, y, cs);
        else P(x, y + 1, cs);
      });
    };
    const hx_ = rx + hnd[0];
    const hy = y0 + hnd[1];
    if (e) {
      seg(sx, y0, rx + e[0], y0 + e[1]);
      seg(rx + e[0], y0 + e[1], hx_, hy);
    } else {
      seg(sx, y0, hx_, hy);
    }
    if (!p.noHands) {
      P(hx_, hy, hc); P(hx_ + side, hy, hc);
      P(hx_, hy + 1, hs); P(hx_ + side, hy + 1, hs);
    }
  };
  const L = p.lit;
  arm(5, 6, p.be, p.bh, L ? M(5) : M(3), L ? M(4) : M(2), M(25), M(24), -1);
  // back leg
  const bfx = 6 + p.bf[0], bfy = 15 + p.bf[1];
  bresLine(6, 15 + b, bfx, bfy - 1, (x, y) => { P(x, y, M(22)); P(x + 1, y, M(22)); });
  P(bfx, bfy, M(21)); P(bfx + 1, bfy, M(21)); P(bfx + 2, bfy, M(21)); P(bfx, bfy - 1, M(21)); P(bfx + 1, bfy - 1, M(21));
  // torso
  ["bbbbbb", "Bbbbbb", "yyyuyy", "BbbbbB"].forEach((r, j) => {
    for (let i = 0; i < 6; i++) P(5 + i, 11 + b + j, LEG[r[i]]);
  });
  if (L) for (let i = 1; i < 5; i++) P(5 + i, 11 + b, M(5));
  // front leg
  const ffx = 8 + p.ff[0], ffy = 15 + p.ff[1];
  bresLine(8, 15 + b, ffx, ffy - 1, (x, y) => { P(x, y, M(23)); P(x + 1, y, M(23)); });
  P(ffx, ffy, M(22)); P(ffx + 1, ffy, M(22)); P(ffx + 2, ffy, M(22)); P(ffx, ffy - 1, M(22)); P(ffx + 1, ffy - 1, M(22));
  // head
  const hd = blink ? HEAD_BLINK : HEAD;
  const hdx = p.hdx || 0, hdy = p.hdy || 0;
  for (let j = 0; j < hd.h; j++) {
    for (let i = 0; i < hd.w; i++) {
      const c = hd.d[j * hd.w + i];
      if (c) P(3 + i + lean + hdx, 2 + b + j + hdy, c);
    }
  }
  if (L) {
    for (let i = 0; i < hd.w; i++) {
      const c = hd.d[i];
      if (c === M(27)) P(3 + i + lean + hdx, 2 + b + hdy, i === 5 ? M(28) : M(12));
    }
  }
  arm(10, 9, p.fe, p.fh, L ? M(6) : M(5), L ? M(5) : M(4), M(28), M(25), 1);
  return outline({ w, h, d });
}

export const HERO_OX = 6;
export const HERO_OY = 7;
const heroCache = new Map<string, Sprite>();
export function hero(key: string, p: HeroPoseSpec, tail: string, blink: boolean): Sprite {
  const k = key + "|" + tail + "|" + (blink ? 1 : 0);
  let s = heroCache.get(k);
  if (!s) {
    s = heroSprite(p, tail, blink);
    heroCache.set(k, s);
  }
  return s;
}

export const COIN = [
  O([".yyyy.", "uyyyyY", "uyYYyY", "uyYYyY", "uyYYyY", "uyYYyY", "uyyyYY", ".YYYY."]),
  O([".yy.", "uyyY", "uyYY", "uyYY", "uyYY", "uyYY", "uyyY", ".YY."]),
  O(["uY", "uY", "uY", "uY", "uY", "uY", "uY", "uY"]),
  O([".yy.", "Yyyu", "YYyu", "YYyu", "YYyu", "YYyu", "Yyyu", ".YY."]),
];

export const SLIME_A = O([
  "....pppp....", "..pppppppp..", ".pwwpppppppP", ".pwppkppkppP",
  "pppppkppkpPP", "ppppppppppPP", "PpppppppppPP", ".PPPPPPPPPP.",
]);
export const SLIME_B = O([
  "...pppppp...", ".pwwppppppP.", "pwpppkppkppP", "pppppkppkpPP",
  "PpppppppppPP", ".PPPPPPPPPP.",
]);
export const SLIME_F = O(["..pppppppp..", "ppkkpppkkppP", ".PPPPPPPPPP."]);

const CH_LID = [".hIuuttttttttttIh.", "ihuttttttttttttlhi", "iItttttttttttllLIi", "iILlllllllllllLLIi", "iiiiiiiuyyYiiiiiii"];
const CH_BODY = [
  "iItttttyykYtttttIi", "ihlllllYYkYlllllhi", "iIllllllllllllllIi", "iILLLLLLLLLLLLLLIi",
  "iItlllllllllllllIi", "ihllllllllllllllhi", "iIlllllllllllllLIi", "iILLLLLLLLLLLLLLIi",
  "iieeeeeeeeeeeeeeii",
];
export const CHEST = O([...CH_LID, ...CH_BODY]);
export const CHEST_TALK = O([...CH_LID, "ekkkkwkkkkkkwkkkke", ...CH_BODY]);
const GLOW = [".uwwwwwwwwwwwwwwu."];
export const CHEST_CRACK = O([...CH_LID, ...GLOW, ...CH_BODY]);
export const CHEST_CRACK2 = O([...CH_LID, ".uuwwwwwwwwwwwwuu.", ...GLOW, ...CH_BODY]);
export const CHEST_HALF = O(["..iIttttttttttIi..", ".iILLLLLLLLLLLLIi.", ".iieeeeeeeeeeeeii.", "..uuuwwwwwwwwuuu..", ...GLOW, ...CH_BODY]);
export const CHEST_OPEN = O([
  "...iILLLLLLLLIi...", "..iIeLLLLLLLLeIi..", "..ihLLLLLLLLLLhi..", ".iIeeeeeeeeeeeeIi.",
  "iIuwwwwwwwwwwwwuIi", "iIyuywyyuyywyuyyIi", "iIYyYYyYYyYYyYyYIi", ...CH_BODY,
]);
export const TAIL = outline(outline(outline(spr(["nnnnnnn", ".nnnnnn", "..nnnnn", "...nnnn", "....nnn", ".....nn", "......n"]), M(3)), M(8)), M(0));
export const BUBBLE_Q = O(["..wwwww..", ".wwBBBww.", "wwBwwwBww", "wwwwwwBww", "wwwwBBwww", "wwwwBwwww", "wwwwwwwww", ".wwwBwww.", "..wwww...", "..ww.....", "..w......"]);
export const GEM = O(["...w...", "..zwv..", ".zzvvc.", "zzzvvcC", ".zvvcC.", "..vcC..", "...C..."]);
export const SPARK = [
  spr([".u.", "uwu", ".u."]),
  spr(["..w..", "..u..", "wuwuw", "..u..", "..w.."]),
  spr(["...w...", "...u...", "...u...", "wuuwuuw", "...u...", "...u...", "...w..."]),
];
export const PUFF = [
  spr([".ww.", "wwww", "wwww", ".ww."]),
  spr(["..ww..", ".wwwww", "ww..ww", ".wwww."]),
  spr([".w..w.", "w....w", ".w..w."]),
];
export const BUBBLE = O(["..wwwww..", ".wwwrwww.", "wwwwrwwww", "wwwwrwwww", "wwwwrwwww", "wwwwwwwww", "wwwwrwwww", ".wwwwwww.", "..wwww...", "..ww.....", "..w......"]);
export const BUBBLE_S = O([".www.", "wwrww", "wwrww", "wwwww", "wwrww", ".www.", ".w..."]);

const DIG: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "5": ["111", "100", "111", "001", "111"],
};

export function tinyNum(IB: Uint8Array, str: string, x: number, y: number, c: number, sh: number) {
  let cx = x;
  for (const ch of str) {
    const g = DIG[ch];
    if (!g) continue;
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 3; i++) {
        if (g[j][i] === "1" && sh) {
          const xx = cx + i + 1, yy = y + j + 1;
          if (xx >= 0 && xx < W && yy >= 0 && yy < H) IB[yy * W + xx] = sh;
        }
      }
    }
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 3; i++) {
        if (g[j][i] === "1") {
          const xx = cx + i, yy = y + j;
          if (xx >= 0 && xx < W && yy >= 0 && yy < H) IB[yy * W + xx] = c;
        }
      }
    }
    cx += 4;
  }
}

// Crisp 5x7 pixel font for authentic 8-bit HUD (SCORE, x06, PRESS START)
const HUD_FONT: Record<string, string[]> = {
  S: ["01111", "10000", "01110", "00001", "11110"],
  C: ["01111", "10000", "10000", "10000", "01111"],
  O: ["01110", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "11110", "10010", "10001"],
  E: ["11111", "10000", "11110", "10000", "11111"],
  P: ["11110", "10001", "11110", "10000", "10000"],
  T: ["11111", "00100", "00100", "00100", "00100"],
  A: ["01110", "10001", "11111", "10001", "10001"],
  X: ["10001", "01010", "00100", "01010", "10001"],
  "0": ["01110", "10011", "10101", "11001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00110", "01000", "11111"],
  "3": ["11110", "00001", "01110", "00001", "11110"],
  "4": ["00110", "01010", "10010", "11111", "00010"],
  "5": ["11111", "10000", "11110", "00001", "11110"],
  "6": ["01110", "10000", "11110", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "00100"],
  "8": ["01110", "10001", "01110", "10001", "01110"],
  "9": ["01110", "10001", "01111", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000"],
};

export function drawHudText(IB: Uint8Array, str: string, x: number, topY: number, col: number, sh = 0) {
  let cx = x;
  for (const rawCh of str.toUpperCase()) {
    const g = HUD_FONT[rawCh] || HUD_FONT[" "];
    for (let pass = 0; pass < 2; pass++) {
      const c = pass ? col : sh;
      if (!c) continue;
      const ox = pass ? 0 : 1;
      const oy = pass ? 0 : 1;
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 5; i++) {
          if (g[j][i] === "1") {
            const xx = cx + i + ox, yy = topY + j + oy;
            if (xx >= 0 && xx < W && yy >= 0 && yy < H) IB[yy * W + xx] = c;
          }
        }
      }
    }
    cx += 6;
  }
  return cx - x;
}

export function hudTextW(str: string) {
  return Math.max(0, str.length * 6 - 1);
}

// 1-bit CJK / Unicode bitmap text backed by AnonMotion's native rasterizeGlyph()
const glyphLocalCache = new Map<string, { w: number; h: number; adv: number; minY: number; maxY: number; m: Uint8Array }>();
function getGlyph(ch: string, size: number) {
  const k = `${size}|${ch}`;
  let g = glyphLocalCache.get(k);
  if (!g) {
    g = rasterizeGlyph(ch, size, "", 96);
    glyphLocalCache.set(k, g);
  }
  return g;
}

export function drawBitmapText(IB: Uint8Array, str: string, x: number, topY: number, size: number, col: number, sh: number, spacing = 1, maxChars = Infinity) {
  // Align string top pixel cleanly to topY while preserving shared baseline across all glyphs
  let baseMinY = 999;
  for (const ch of str) {
    const g = getGlyph(ch, size);
    if (g.maxY > g.minY && g.minY < baseMinY) baseMinY = g.minY;
  }
  if (baseMinY === 999) baseMinY = 0;

  let cx = x;
  let count = 0;
  for (const ch of str) {
    if (count++ >= maxChars) break;
    const g = getGlyph(ch, size);
    for (let pass = 0; pass < 2; pass++) {
      const c = pass ? col : sh;
      if (!c) continue;
      const ox = pass ? 0 : 1;
      const oy = pass ? 0 : 1;
      for (let j = g.minY; j <= g.maxY; j++) {
        const yy = topY + (j - baseMinY) + oy;
        if (yy < 0 || yy >= H) continue;
        for (let k = 0; k < g.w; k++) {
          if (g.m[j * g.w + k]) {
            const xx = cx + k + ox;
            if (xx >= 0 && xx < W) IB[yy * W + xx] = c;
          }
        }
      }
    }
    cx += g.adv + spacing;
  }
  return cx - x;
}

export function bitmapTextW(str: string, size: number, spacing = 1): number {
  let w = 0;
  for (const ch of str) w += getGlyph(ch, size).adv + spacing;
  return Math.max(0, w - spacing);
}

// Custom 6x7-cell extruded & dithered PIXEL QUEST Logo (exact 1:1 port of buildLogo)
const LG: Record<string, string[]> = {
  P: ["11111.", "11..11", "11..11", "11111.", "11....", "11....", "11...."],
  I: ["111111", "..11..", "..11..", "..11..", "..11..", "..11..", "111111"],
  X: ["11..11", "11..11", ".1111.", "..11..", ".1111.", "11..11", "11..11"],
  E: ["111111", "11....", "11....", "11111.", "11....", "11....", "111111"],
  L: ["11....", "11....", "11....", "11....", "11....", "11....", "111111"],
  Q: [".1111.", "11..11", "11..11", "11..11", "11.111", ".1111.", "....11"],
  U: ["11..11", "11..11", "11..11", "11..11", "11..11", "11..11", ".1111."],
  S: [".11111", "11....", "11....", ".1111.", "....11", "....11", "11111."],
  T: ["111111", "..11..", "..11..", "..11..", "..11..", "..11..", "..11.."],
};

function buildLogo(): Sprite & { fill: Uint8Array } {
  const CELL = 4, LW_ = 5 * 6 * CELL + 4 * CELL, LH_ = 7 * CELL, EXT = 4, GAP = 5;
  const w = LW_ + 2;
  const h = (LH_ + EXT) * 2 + GAP + 2;
  const mask = new Uint8Array(w * h);
  const fill = new Uint8Array(w * h);
  const row = new Int16Array(w * h).fill(-1);
  ["PIXEL", "QUEST"].forEach((word, li) => {
    const oy = 1 + li * (LH_ + EXT + GAP);
    [...word].forEach((ch, ci) => {
      const g = LG[ch];
      const ox = 1 + ci * 7 * CELL;
      for (let j = 0; j < 7; j++) {
        for (let i = 0; i < 6; i++) {
          if (g[j][i] === "1") {
            for (let yy = 0; yy < CELL; yy++) {
              for (let xx = 0; xx < CELL; xx++) {
                const p = (oy + j * CELL + yy) * w + ox + i * CELL + xx;
                mask[p] = 1;
                row[p] = j * CELL + yy;
              }
            }
          }
        }
      }
    });
  });
  const out = new Uint8Array(w * h);
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const r = row[y * w + x];
      let c: number;
      if (r < 2) c = M(15);
      else if (r < 10) c = M(14);
      else if (r < 14) c = ((x + y) & 1) ? M(14) : M(13);
      else if (r < 21) c = M(13);
      else if (r < 24) c = ((x + y) & 1) ? M(13) : M(12);
      else c = M(12);
      if (!at(x, y - 1)) c = M(15);
      else if (!at(x - 1, y) && r < 16) c = M(15);
      out[y * w + x] = c;
      fill[y * w + x] = 1;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        for (let d = 1; d <= EXT; d++) {
          const yy = y + d;
          if (yy < h && !mask[yy * w + x] && !out[yy * w + x]) out[yy * w + x] = d < EXT ? M(26) : M(9);
        }
      }
    }
  }
  const o2 = out.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!out[y * w + x]) {
        const n = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < w && yy < h && out[yy * w + xx];
        if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) o2[y * w + x] = M(0);
      }
    }
  }
  return { w, h, d: o2, fill };
}

export const LOGO = buildLogo();
