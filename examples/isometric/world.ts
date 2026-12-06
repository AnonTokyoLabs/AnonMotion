// 03-isometric (ISOPOLIS) — complete 1:1 scene construction & pure-time renderer (port of world.js + main.js).
import * as A from "./anim";
import cues from "./cues.json";
import {
  type IsoCam,
  W,
  H,
  PX_PER_UNIT,
  project,
  projectBg,
  mixHex,
  shadeColor,
  fillPolyPts,
  drawIsoBox,
  drawRotatedBox,
  drawIsoCylinder,
  drawIsoRing,
  drawIsoSphere,
  drawIsoDome,
  drawGableRoof,
  drawCastShadow,
} from "./iso3d";
import { drawIsoTitle, TITLE_ANCHOR } from "./title";
import { drawCalloutTags } from "./ui";

export const PAL = {
  bgTop: "#EEEAFC", bgMid: "#DAD3F7", bgLow: "#C4BAEF", dot: "#A79EE2",
  grass: ["#94DFBD", "#8CDBB6", "#9DE3C4", "#86D6B0"], grassDeep: "#74CBA3",
  plaza: "#FFF0DA", plaza2: "#FFE7CB", road: "#8781D0", mark: "#FBFAFF", water: "#8CC6FF",
  white: "#FBFAFF", peach: "#FFC4AC", sky: "#A8D2FF", mint: "#B7ECD6", lilac: "#D9D1FA", butter: "#FFE6A1",
  coral: "#FF9E86", deepSky: "#74A9F2", soil1: "#FFFFFF", soil2: "#CBC3F3", soil3: "#B2A8EC", soil4: "#9F95E1",
  clay: "#F1EEFA", clayWin: "#D0D4EE",
  clayGrass: "#E6E2F2", clayRoad: "#CFCBE6", clayWater: "#DDE3F4", clayPlaza: "#D9D1FA", clayPlaza2: "#D2C9F7",
  voidK: ["#EDE9F9", "#E0DBF5", "#D5CEF0"], voidOn: ["#E4D8FF", "#C5B2FC", "#A58CF0"],
  winOff: "#98ACEE", winOn: "#FFF0C8", data: "#62F0F2", ink: "#2C2960",
  leaf: ["#7FD3A6", "#93DDB5", "#6CC79A", "#A9E6C4"], blossom: "#FFB9A3", lilacLeaf: "#C9BDF6", trunk: "#C9A48F",
};

const MAP = [
  "o..t.f..t...",
  ".f.....f..ww",
  "..rrrrrrrrww",
  "t.rbbbbbbrww",
  "..rbbppbbrw.",
  "f.rbpccpbr.f",
  "..rbpccpbr.h",
  "ssrbbppbbrh.",
  "ssrbbbbbbr.h",
  "..rrrrrrrrhf",
  "h.hfh.hfh..f",
  ".hfh.hfh.hf.",
];
const N = 12;
const tx = (i: number) => i - 5.5;
const tz = (j: number) => j - 5.5;
const PULSE_T = cues.drop - 0.015;
const PULSE_V = cues.pulse_speed;
const PULSE_R0 = 1.0;
const FLIP_D = 5 / 30;
const FLOOR = -7.5;

// ------------------------------------------------------------------ camera choreography (main.js)
const CAM_KEYS: { x: A.HermiteKey[]; y: A.HermiteKey[]; z: A.HermiteKey[] } = {
  x: [[0, 0.0], [1.5, 0.1], [2.3, -3.2], [4.4, 3.0], [5.2, 0.45], [5.9, 0.3], [7.7, 2.2, "e"], [8.8, -5.75, "e"], [10, -5.6]],
  y: [[0, 0.12], [1.5, 0.25], [2.3, 0.75], [4.4, 1.05], [5.2, 1.75], [5.9, 2.1], [7.7, 1.85, "e"], [8.8, -0.6, "e"], [10, -0.56]],
  z: [[0, 3.1], [1.5, 2.1], [2.3, 1.86], [4.4, 1.9], [5.2, 1.76], [5.9, 1.72], [7.7, 1.8, "e"], [8.8, 1.0, "e"], [10, 1.016]],
};

export function camKeys(t: number): { x: number; y: number; zoom: number } {
  let zoom = A.hermite(CAM_KEYS.z, t);
  const u = t - cues.drop;
  if (u > -0.2) {
    const ig = PULSE_T;
    const pre = t < ig ? -0.02 * A.smooth(A.inv(cues.drop - 0.1, cues.drop - 0.033, t)) : 0;
    const v = t - ig;
    const kick =
      v >= 0
        ? v < 0.067
          ? 0.06 * (1 - Math.pow(1 - v / 0.067, 2))
          : 0.06 * (1 - A.easeOutExpo((v - 0.067) / 0.4))
        : 0;
    zoom *= 1 + pre + kick;
  }
  return { x: A.hermite(CAM_KEYS.x, t), y: A.hermite(CAM_KEYS.y, t), zoom };
}

// ------------------------------------------------------------------ loopPath (world.js)
function loopPath(a: number, rc: number) {
  const st = 2 * (a - rc);
  const arc = (Math.PI / 2) * rc;
  const seg = st + arc;
  const L = 4 * seg;
  const corners = [[a - rc, a - rc], [-(a - rc), a - rc], [-(a - rc), -(a - rc)], [a - rc, -(a - rc)]];
  const starts = [[a, -(a - rc)], [a - rc, a], [-a, a - rc], [-(a - rc), -a]];
  const dirs = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  return {
    L,
    at(s: number) {
      s = ((s % L) + L) % L;
      const k = Math.floor(s / seg);
      const r = s - k * seg;
      if (r < st) {
        const [sx, sz] = starts[k], [dx, dz] = dirs[k];
        return { x: sx + dx * r, z: sz + dz * r, ang: Math.atan2(dx, dz) };
      }
      const th = (r - st) / rc;
      const [cx, cz] = corners[k];
      const a0 = [0, Math.PI / 2, Math.PI, -Math.PI / 2][k];
      const ang = a0 + th;
      const dxz = [-Math.sin(ang), Math.cos(ang)];
      return { x: cx + rc * Math.cos(ang), z: cz + rc * Math.sin(ang), ang: Math.atan2(dxz[0], dxz[1]) };
    },
  };
}

// ------------------------------------------------------------------ sweep front & hero hop (world.js)
const SW = cues.sweep;
const sxOf = (x: number, z: number) => (x - z) / Math.SQRT2;
function front(sx: number): number {
  for (let k = 1; k < SW.length; k++) {
    if (sx <= SW[k][0] || k === SW.length - 1) {
      const [a, ta] = SW[k - 1];
      const [b, tb] = SW[k];
      return ta + (tb - ta) * A.clamp((sx - a) / (b - a), 0, 1.2);
    }
  }
  return SW[SW.length - 1][1];
}

function hopAt(ox: number, oz: number, T: number): [number, number] {
  const r = Math.max(Math.abs(ox), Math.abs(oz));
  if (r < 1.02 || r > 6.6) return [0, 0];
  const u = T - (PULSE_T + (r - 1.0) / PULSE_V);
  if (u < 0 || u > 0.6) return [0, 0];
  let y = 0;
  let q = 0;
  if (u < 0.1) {
    const a = u / 0.1;
    y = 1 - (1 - a) * (1 - a);
    q = -0.03 * Math.sin(Math.PI * a);
  } else {
    const b = Math.min((u - 0.1) / 0.1667, 1);
    const x = b - 1;
    y = 1 - (1 + 2.7 * x * x * x + 1.7 * x * x);
  }
  if (u > 0.16) q = 0.04 * Math.sin(Math.PI * A.clamp((u - 0.16) / 0.26));
  return [0.25 * y, q];
}

const flashDelay = (x: number, z: number) =>
  PULSE_T + Math.max(Math.max(Math.abs(x), Math.abs(z)) - PULSE_R0, 0) / PULSE_V;

const WALL_SPRING = (tau: number) => A.spring(tau, 14.8, 0.61, 0);

function growState(T: number, t0: number) {
  const tau = T - t0;
  let bd: A.DropResult;
  if (tau < -0.1) bd = { y: 0, rot: 0, sy: 1, sxz: 0, vis: 0 };
  else if (tau < 0) {
    const u = (tau + 0.1) / 0.1;
    bd = { y: 0, rot: 0, sy: 1, sxz: 0.12 + 0.88 * A.easeOutCubic(u), vis: 1 };
  } else {
    bd = A.drop(tau, 0.1, 0.3, 0, 0.03);
  }
  const wall = tau > 1 / 30 ? WALL_SPRING(tau - 1 / 30) : 0;
  const rd = A.drop(tau - cues.roof_lag, 0.1, 0.3, 0, 0.025);
  return { bd, wall, rd, tau };
}

// ------------------------------------------------------------------ Static Scene Data (deterministic, read-only)
interface TileData {
  i: number; j: number; ch: string; type: "grass" | "road" | "plaza" | "water";
  x: number; z: number; tl: number; axis: [number, number, number];
  ring: number; rot0: number; col: string; clay: string;
  ta: number; faxis: [number, number, number]; fsgn: number; flip: boolean;
}

interface SectionDef {
  w: number; d?: number; h: number; col: string;
  shape?: "cyl"; style?: number; colW?: number; floorH?: number; litFrac?: number; ledge?: string;
}

interface DetailDef {
  kind: "ac" | "mast" | "garden" | "solar" | "helipad" | "dome";
  x?: number; z?: number; s?: number; h?: number; w?: number; d?: number; r?: number;
}

interface BuildingDef {
  id: string; t0: number; seed: number; x: number; z: number; fw: number; fd: number;
  bw: number; bd: number; sections: SectionDef[]; roofCol: string; details: DetailDef[]; H: number;
}

interface HouseDef {
  id: string; x: number; z: number; t0: number; rot: number; wallCol: string; roofCol: string; k: number;
}

interface TreeDef {
  x: number; z: number; s: number; kind: number; t0: number; col: string;
}

interface TurbineDef {
  x: number; z: number; H: number; t0: number; ph: number;
}

interface SolarDef {
  x: number; z: number; t0: number;
}

const ROAD_LOOP = loopPath(3.5, 0.5);
const RAIL_LOOP = loopPath(3.5 - 0.42, 0.5 - 0.42);
const RAIL_H = 1.25;
const CAR_LANES = [loopPath(3.7, 0.7), loopPath(3.3, 0.3)];

const SCENE_DATA = (() => {
  // 1. Tiles
  const tiles: TileData[] = [];
  const R = A.rng(7);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const ch = MAP[j][i];
      const dx = i - 5.5, dz = j - 5.5;
      const ring = Math.max(Math.abs(dx), Math.abs(dz)) - 0.5;
      const ang = (Math.atan2(dz, dx) / (2 * Math.PI) + 1) % 1;
      const tl = cues.rings[ring] + ang * 0.07 + (R() - 0.5) * 0.02;
      let rx = 0, rz = 0;
      if (Math.abs(Math.abs(dx) - Math.abs(dz)) < 0.01) {
        rx = Math.sign(dx) / Math.SQRT2;
        rz = Math.sign(dz) / Math.SQRT2;
      } else if (Math.abs(dx) > Math.abs(dz)) rx = Math.sign(dx);
      else rz = Math.sign(dz);
      // cross((0,1,0), (rx,0,rz)) = (rz, 0, -rx)
      const axL = Math.hypot(rz, -rx) || 1;
      const axis: [number, number, number] = [rz / axL, 0, -rx / axL];
      let type: TileData["type"] = "grass";
      if (ch === "r") type = "road";
      else if ("pbc".includes(ch)) type = "plaza";
      else if (ch === "w") type = "water";

      let col: string;
      let clay: string;
      if (type === "grass") {
        col = PAL.grass[Math.floor(A.hash(i * 13 + j * 7) * 4)];
        clay = PAL.clayGrass;
      } else if (type === "road") {
        col = PAL.road;
        clay = PAL.clayRoad;
      } else if (type === "water") {
        col = PAL.water;
        clay = PAL.clayWater;
      } else {
        col = (i + j) % 2 ? PAL.plaza : PAL.plaza2;
        clay = (i + j) % 2 ? PAL.clayPlaza : PAL.clayPlaza2;
      }
      if (ch === "c") {
        col = PAL.ink;
        clay = PAL.ink;
      }

      const x = tx(i), z = tz(j);
      const r = Math.max(Math.abs(x), Math.abs(z));
      const ta = PULSE_T + Math.max(r - PULSE_R0, 0) / PULSE_V;
      const xd = Math.abs(x) >= Math.abs(z);
      const faxis: [number, number, number] = xd ? [0, 0, 1] : [1, 0, 0];
      const fsgn = xd ? -Math.sign(x) : Math.sign(z);
      tiles.push({ i, j, ch, type, x, z, tl, axis, ring, rot0: -(1.25 + R() * 0.3), col, clay, ta, faxis, fsgn, flip: false });
    }
  }

  // 2. Downtown buildings A-L
  const dt = cues.downtown as Record<string, number>;
  const lot = (i0: number, j0: number, wi: number, dj: number) => ({
    x: tx(i0) + (wi - 1) / 2,
    z: tz(j0) + (dj - 1) / 2,
    fw: wi,
    fd: dj,
  });
  const buildings: BuildingDef[] = [];
  const addB = (
    id: string,
    l: { x: number; z: number; fw: number; fd: number },
    o: { sections: SectionDef[]; roofCol: string; details: DetailDef[] }
  ) => {
    const H = o.sections.reduce((s, sec) => s + sec.h, 0);
    buildings.push({ id, t0: dt[id], seed: buildings.length * 3.1, ...l, bw: l.fw - 0.1, bd: l.fd - 0.1, ...o, H });
  };
  addB("A", lot(3, 3, 2, 2), {
    sections: [
      { w: 1.62, d: 1.62, h: 1.25, col: PAL.white, ledge: PAL.lilac, colW: 0.2 },
      { w: 1.28, d: 1.28, h: 0.7, col: "#EAF3FF", style: 1, floorH: 0.25, ledge: PAL.white, litFrac: 0.45 },
      { w: 0.9, d: 0.9, h: 0.45, col: PAL.white, colW: 0.18 },
    ],
    roofCol: PAL.deepSky,
    details: [{ kind: "mast", x: 0.15, z: -0.1, h: 0.35 }, { kind: "ac", x: -0.2, z: 0.18, s: 1 }],
  });
  addB("B", lot(5, 3, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 2.6, col: "#EAF3FF", style: 1, floorH: 0.24, litFrac: 0.45 }],
    roofCol: PAL.white,
    details: [{ kind: "ac", x: 0.12, z: 0.1, s: 1 }, { kind: "mast", x: -0.18, z: -0.15, h: 0.4 }],
  });
  addB("C", lot(6, 3, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 2.6, col: PAL.peach }],
    roofCol: PAL.coral,
    details: [{ kind: "garden", w: 0.5, d: 0.5 }],
  });
  addB("D", lot(7, 3, 2, 2), {
    sections: [{ shape: "cyl", w: 1.5, h: 1.2, col: PAL.sky }, { shape: "cyl", w: 1.16, h: 2.4, col: "#EAF3FF" }],
    roofCol: PAL.white,
    details: [{ kind: "helipad", r: 0.34 }],
  });
  addB("E", lot(3, 5, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 2.5, col: PAL.peach, ledge: PAL.white }],
    roofCol: PAL.white,
    details: [{ kind: "solar", w: 0.66, d: 0.66 }],
  });
  addB("F", lot(3, 6, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 1.9, col: PAL.mint }],
    roofCol: PAL.white,
    details: [{ kind: "ac", x: 0, z: 0, s: 1 }, { kind: "ac", x: 0.2, z: -0.18, s: 0.8 }],
  });
  addB("G", lot(8, 5, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 2.3, col: PAL.mint, ledge: PAL.peach }],
    roofCol: PAL.coral,
    details: [{ kind: "garden", w: 0.52, d: 0.52 }],
  });
  addB("H", lot(8, 6, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 1.7, col: PAL.butter }],
    roofCol: PAL.white,
    details: [{ kind: "solar", w: 0.66, d: 0.66 }],
  });
  addB("I", lot(3, 7, 2, 2), {
    sections: [
      { w: 1.62, d: 1.62, h: 1.25, col: PAL.white, colW: 0.24, ledge: PAL.peach },
      { w: 1.1, d: 1.1, h: 0.6, col: PAL.lilac },
    ],
    roofCol: PAL.peach,
    details: [{ kind: "garden", w: 0.8, d: 0.8 }],
  });
  addB("J", lot(5, 8, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 1.15, col: PAL.sky, floorH: 0.26 }],
    roofCol: PAL.white,
    details: [{ kind: "ac", x: 0.1, z: 0.1, s: 1 }],
  });
  addB("K", lot(6, 8, 1, 1), {
    sections: [{ w: 0.78, d: 0.78, h: 1.45, col: PAL.peach }],
    roofCol: PAL.white,
    details: [{ kind: "ac", x: -0.1, z: 0.12, s: 1 }, { kind: "ac", x: 0.15, z: -0.12, s: 0.8 }],
  });
  addB("L", lot(7, 7, 2, 2), {
    sections: [{ w: 1.66, d: 1.66, h: 0.72, col: PAL.lilac, style: 2, colW: 0.12, floorH: 0.5, litFrac: 0.9 }],
    roofCol: PAL.white,
    details: [
      { kind: "dome", x: 0.25, z: 0.25, r: 0.52 },
      { kind: "ac", x: -0.5, z: -0.45, s: 1 },
      { kind: "ac", x: -0.5, z: -0.15, s: 1 },
      { kind: "ac", x: -0.2, z: -0.5, s: 1 },
    ],
  });
  const byId: Record<string, BuildingDef> = {};
  buildings.forEach((b) => { byId[b.id] = b; });

  // 3. Houses
  const housesTiles: [number, number][] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (MAP[j][i] === "h") housesTiles.push([i, j]);
  housesTiles.sort((a, b) => Math.hypot(tx(b[0]), tz(b[1])) - Math.hypot(tx(a[0]), tz(a[1])));
  const roofCols = [PAL.coral, PAL.deepSky, PAL.peach, "#B9A8F3"];
  const wallCols = [PAL.white, PAL.butter, PAL.lilac, PAL.mint, PAL.peach, PAL.sky];
  const hcMap = cues.houses as Record<string, number>;
  const houses: HouseDef[] = housesTiles.map(([i, j], k) => ({
    id: "h" + k,
    x: tx(i) + (A.hash(i + j) - 0.5) * 0.12,
    z: tz(j) + (A.hash(i * j + 3) - 0.5) * 0.12,
    t0: hcMap[`${i},${j}`],
    rot: A.hash(i * 3 + j * 11) > 0.5 ? 0 : Math.PI / 2,
    wallCol: wallCols[k % wallCols.length],
    roofCol: roofCols[k % 4],
    k,
  }));

  // 4. Trees (exact rng(99) matching world.js)
  const trees: TreeDef[] = [];
  const TR = A.rng(99);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const ch = MAP[j][i];
      const x = tx(i), z = tz(j);
      if (ch === "f") {
        const n = 3 + Math.floor(TR() * 2);
        for (let k = 0; k < n; k++) trees.push({ x: x + (TR() - 0.5) * 0.62, z: z + (TR() - 0.5) * 0.62, s: 0.8 + TR() * 0.45, kind: TR() < 0.35 ? 1 : 0, t0: 0, col: "" });
      } else if (ch === "p") {
        TR(); TR(); TR();
      } else if (ch === "." && TR() < 0.55) {
        const n = 1 + Math.floor(TR() * 2);
        for (let k = 0; k < n; k++) trees.push({ x: x + (TR() - 0.5) * 0.6, z: z + (TR() - 0.5) * 0.6, s: 0.65 + TR() * 0.4, kind: TR() < 0.3 ? 1 : 0, t0: 0, col: "" });
      } else if (ch === "h" && TR() < 0.6) {
        trees.push({ x: x + 0.34 * (TR() > 0.5 ? 1 : -1), z: z + 0.34 * (TR() > 0.5 ? 1 : -1), s: 0.6, kind: 0, t0: 0, col: "" });
      }
    }
  }
  trees.forEach((s, k) => {
    s.t0 = front(sxOf(s.x, s.z)) + 0.05 + A.hash(k * 5.3) * 0.12;
    const r = A.hash(k * 2.1);
    s.col = s.kind ? PAL.leaf[(k + 2) % 4] : r < 0.1 ? PAL.blossom : r < 0.18 ? PAL.lilacLeaf : PAL.leaf[k % 4];
  });

  // 5. Wind turbines
  const turbines: TurbineDef[] = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (MAP[j][i] === "t") {
        const k = turbines.length;
        turbines.push({
          x: tx(i), z: tz(j), H: 2.3 + (k % 2) * 0.35,
          t0: Math.round(front(sxOf(tx(i), tz(j))) / 0.125) * 0.125, ph: k * 0.9,
        });
      }
    }
  }

  // 6. Solar field
  const solar: SolarDef[] = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (MAP[j][i] === "s") {
        for (let a = 0; a < 2; a++) {
          for (let c = 0; c < 2; c++) {
            const x = tx(i) + (a - 0.5) * 0.46;
            const z = tz(j) + (c - 0.5) * 0.44;
            solar.push({ x, z, t0: front(sxOf(x, z)) + a * 0.04 + c * 0.03 });
          }
        }
      }
    }
  }

  // 7. Monorail pillars
  const pillars: { x: number; z: number; t0: number }[] = [];
  for (let k = 0; k < 20; k++) {
    const p = RAIL_LOOP.at((k / 20) * RAIL_LOOP.L);
    pillars.push({ x: p.x, z: p.z, t0: cues.rail + k * 0.022 });
  }

  // 8. Cars
  const carCols = [PAL.coral, PAL.white, PAL.deepSky, PAL.butter, PAL.peach, "#B9A8F3", PAL.white, PAL.mint];
  const cars = Array.from({ length: 10 }, (_, k) => {
    const lane = k % 2;
    return {
      lane,
      col: carCols[k % carCols.length],
      s0: (k / 10) * CAR_LANES[lane].L + A.hash(k) * 1.2,
      v: (lane ? -1 : 1) * (1.7 + A.hash(k * 3) * 0.5),
      t0: cues.cars + (k % 5) * 0.05,
    };
  });

  // 9. Mark flip tiles (bare grass / plaza / pond with nothing standing on them)
  const occ = new Set<string>();
  const mark = (x: number, z: number) => occ.add(Math.round(x + 5.5) + "," + Math.round(z + 5.5));
  trees.forEach((q) => mark(q.x, q.z));
  pillars.forEach((q) => mark(q.x, q.z));
  mark(tx(10) - 0.1, tz(3));
  mark(tx(10) - 0.55, tz(3));
  mark(tx(10) + 0.35, tz(3));
  for (let k = 0; k < 3; k++) mark(tx(10) + 0.5, tz(2) + 0.6 + k * 0.4);
  for (const t of tiles) t.flip = ".opw".includes(t.ch) && !occ.has(t.i + "," + t.j);

  // 10. Clouds authored by END-frame px (main.js)
  const camEnd = camKeys(9.5);
  const pxToUnits = (px: number, py: number, z: number): [number, number] => [
    (px - W * 0.5) / (PX_PER_UNIT * z),
    -(py - H * 0.5) / (PX_PER_UNIT * z),
  ];
  const clouds = [
    { px: 250, py: 175, s: 1.25, v: 0.16 },
    { px: 1690, py: 95, s: 0.8, v: 0.13 },
    { px: 2500, py: 620, s: 1.3, v: 0.14 },
  ].map((c) => {
    const [ux, uy] = pxToUnits(c.px, c.py, camEnd.zoom);
    return { sx: ux + 1.25 * camEnd.x - 9.5 * c.v, sy: uy + 1.25 * camEnd.y, s: c.s, v: c.v };
  });

  // 11. Drone routes
  const droneRoutes = [
    { t0: 6.12, hops: ["L", "G", "C", "K", "E"], col: PAL.coral },
    { t0: 6.28, hops: ["L", "E", "J", "H", "F"], col: PAL.butter },
    { t0: 6.44, hops: ["I", "H", "F", "G", "J"], col: PAL.deepSky },
    { t0: 6.6, hops: ["D", "K", "I", "C", "H"], col: PAL.peach },
    { t0: 6.76, hops: ["L", "F", "G", "J", "K"], col: PAL.mint },
  ];

  // 12. Cyan floor ripple params (main.js lines 134-138)
  const ripCX = Math.round(TITLE_ANCHOR[0]);
  const ripCZ = Math.round(TITLE_ANCHOR[2]);
  const ripT = cues.final - 0.08;
  const ripD = Math.max(Math.abs(ripCX - 0.9), Math.abs(ripCZ + 0.9)) - 5.6;
  const ripV = ripD / (9.6 - ripT);

  return { tiles, buildings, byId, houses, trees, turbines, solar, pillars, cars, clouds, droneRoutes, ripCX, ripCZ, ripT, ripD, ripV };
})();

// ------------------------------------------------------------------ BACKGROUND (gradient + iso dot floor + ping + floor shadow)
function drawBackground(ctx: any, cam: IsoCam, T: number): void {
  const wa = T - PULSE_T;
  const on = wa > 0 ? A.smooth(A.inv(0, 0.45, wa)) : 0;
  const topC = mixHex(PAL.voidK[0], PAL.voidOn[0], on);
  const midC = mixHex(PAL.voidK[1], PAL.voidOn[1], on);
  const lowC = mixHex(PAL.voidK[2], PAL.voidOn[2], on);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, topC);
  g.addColorStop(0.48, midC);
  g.addColorStop(1, lowC);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Soft light pool behind island (4 concentric ultra-soft translucent ellipses for smooth falloff)
  ctx.save();
  for (const [rx, ry, al] of [[780, 540, 0.04], [620, 430, 0.05], [470, 325, 0.055], [330, 230, 0.05]] as [number, number, number][]) {
    ctx.globalAlpha = al;
    ctx.beginPath();
    ctx.ellipse(W * 0.56, H * 0.44, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#FAF8FF";
    ctx.fill();
  }
  ctx.restore();

  // Expanding cyan atmospheric wave ring on ignition
  if (wa > 0 && wa < 1.1) {
    const [cx, cy] = project(cam, 0, 1.5 + cam.islandY, 0);
    const rad = (0.15 + wa * 5.5) * 540;
    const al = 0.22 * Math.exp(-wa * 2.2);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(98, 240, 242, ${al.toFixed(3)})`;
    ctx.lineWidth = 42;
    ctx.stroke();
  }

  // Isometric floor dot grid on FLOOR = -7.5 (parallax 0.6) + cyan ping + blueprint bookend lines
  const ra = T - SCENE_DATA.ripT;
  const { ripCX, ripCZ, ripD, ripV } = SCENE_DATA;
  const dotR0 = Math.max(1.4, 2.0 * Math.sqrt(cam.zoom));

  // Bookend blueprint lines on ping front
  if (ra > 0 && ra * ripV < ripD + 4) {
    const frontR = ra * ripV;
    const bmin = Math.max(-22, Math.floor(ripCX - frontR - 2));
    const bmax = Math.min(22, Math.ceil(ripCX + frontR + 2));
    const zmin = Math.max(-22, Math.floor(ripCZ - frontR - 2));
    const zmax = Math.min(22, Math.ceil(ripCZ + frontR + 2));
    const env = 1 - A.smooth(A.inv(ripD + 0.5, ripD + 3.0, frontR));
    if (env > 0.02) {
      ctx.beginPath();
      for (let gx = bmin; gx <= bmax; gx++) {
        const dR = Math.abs(gx - ripCX) - frontR;
        if (Math.abs(dR) < 1.5) {
          const p0 = projectBg(cam, gx, FLOOR, zmin);
          const p1 = projectBg(cam, gx, FLOOR, zmax);
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        }
      }
      for (let gz = zmin; gz <= zmax; gz++) {
        const dR = Math.abs(gz - ripCZ) - frontR;
        if (Math.abs(dR) < 1.5) {
          const p0 = projectBg(cam, bmin, FLOOR, gz);
          const p1 = projectBg(cam, bmax, FLOOR, gz);
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
        }
      }
      ctx.strokeStyle = `rgba(98, 240, 242, ${(env * 0.42).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // Dot grid (batch normal dots, draw hot ping dots separately)
  ctx.beginPath();
  const hotDots: [number, number, number, number][] = [];
  for (let gx = -22; gx <= 22; gx++) {
    for (let gz = -22; gz <= 22; gz++) {
      const [px, py] = projectBg(cam, gx, FLOOR, gz);
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
      const rr = Math.max(Math.abs(gx - ripCX), Math.abs(gz - ripCZ));
      let ring = 0;
      if (ra > 0) {
        const dR = rr - ra * ripV;
        ring =
          (dR > 0 ? Math.exp(-dR * dR * 1.96) : Math.exp(dR / (ripV * 0.5))) *
          (1 - A.smooth(A.inv(ripD + 1.0, ripD + 4.0, ra * ripV)));
      }
      if (ring > 0.12) {
        hotDots.push([px, py, A.lerp(dotR0, 3.6, A.clamp(ring)), A.clamp(ring * 0.85)]);
      } else {
        ctx.moveTo(px + dotR0, py);
        ctx.arc(px, py, dotR0, 0, Math.PI * 2);
      }
    }
  }
  ctx.fillStyle = "rgba(167, 158, 226, 0.46)";
  ctx.fill();

  for (const [px, py, r, al] of hotDots) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(98, 240, 242, ${al.toFixed(3)})`;
    ctx.fill();
  }

  // Island floor shadow on FLOOR = -7.5
  const shA = A.smooth(A.inv(1.6, 2.4, T));
  if (shA > 0.005) {
    const sx = 0.9, sz = -0.9;
    for (const [rad, al] of [[6.8, 0.08], [5.8, 0.11], [4.9, 0.12]] as [number, number][]) {
      const p0 = projectBg(cam, sx - rad, FLOOR, sz - rad);
      const p1 = projectBg(cam, sx + rad, FLOOR, sz - rad);
      const p2 = projectBg(cam, sx + rad, FLOOR, sz + rad);
      const p3 = projectBg(cam, sx - rad, FLOOR, sz + rad);
      fillPolyPts(ctx, [p0, p1, p2, p3], `rgba(96, 86, 178, ${(al * shA).toFixed(3)})`);
    }
  }
}

// ------------------------------------------------------------------ BLUEPRINT GRID (0..1.85s)
function drawBlueprint(ctx: any, cam: IsoCam, T: number): void {
  if (T >= 1.9) return;
  const fade = 1 - A.smooth(A.inv(1.55, 1.85, T));
  if (fade <= 0.005) return;
  const u = A.clamp((T - cues.blueprint[0]) / (cues.blueprint[1] - cues.blueprint[0]));
  const R = 1.9 + 4.3 * (1 - (1 - u) * (1 - u));
  const y = -0.338 + cam.islandY;

  ctx.save();
  // Grid lines clipped to [-R, R]
  const lim = Math.min(6, R);
  ctx.beginPath();
  for (let k = -6; k <= 6; k++) {
    if (Math.abs(k) > lim + 0.05) continue;
    const a = project(cam, k, y, -lim);
    const b = project(cam, k, y, lim);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    const c = project(cam, -lim, y, k);
    const d = project(cam, lim, y, k);
    ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
  }
  ctx.strokeStyle = `rgba(98, 240, 242, ${(0.62 * fade).toFixed(3)})`;
  ctx.lineWidth = Math.max(1.2, cam.zoom * 1.1);
  ctx.stroke();

  // Bright expanding square scan head
  const b0 = project(cam, -lim, y, -lim);
  const b1 = project(cam, lim, y, -lim);
  const b2 = project(cam, lim, y, lim);
  const b3 = project(cam, -lim, y, lim);
  ctx.beginPath();
  ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]);
  ctx.lineTo(b2[0], b2[1]); ctx.lineTo(b3[0], b3[1]);
  ctx.closePath();
  ctx.strokeStyle = `rgba(220, 255, 255, ${(0.95 * fade).toFixed(3)})`;
  ctx.lineWidth = Math.max(2.2, cam.zoom * 2.2);
  ctx.stroke();

  // Cross ticks at grid intersections
  ctx.beginPath();
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) > lim) continue;
      const p0 = project(cam, gx - 0.11, y, gz);
      const p1 = project(cam, gx + 0.11, y, gz);
      const p2 = project(cam, gx, y, gz - 0.11);
      const p3 = project(cam, gx, y, gz + 0.11);
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
      ctx.moveTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
    }
  }
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * fade).toFixed(3)})`;
  ctx.lineWidth = Math.max(1.4, cam.zoom * 1.3);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ SOIL BODY (3 tiers + 4 strata bands)
function drawSoil(ctx: any, cam: IsoCam, T: number): void {
  const u = A.easeOutCubic(A.inv(cues.soil, cues.soil + 0.45, T));
  const u2 = A.easeOutCubic(A.inv(cues.soil + 0.15, cues.soil + 0.6, T));
  const u3 = A.easeOutCubic(A.inv(cues.soil + 0.3, cues.soil + 0.75, T));
  const topY = -0.345 + cam.islandY;

  if (u3 > 0.002) {
    const h3 = 0.8 * u3;
    drawIsoBox(ctx, cam, 0, topY - 1.3 * u - 0.9 * u2 - h3, 0, 6.0, h3, 6.0, "#8F85D6", { strokeAlpha: 0 });
  }
  if (u2 > 0.002) {
    const h2 = 0.9 * u2;
    drawIsoBox(ctx, cam, 0, topY - 1.3 * u - h2, 0, 9.2, h2, 9.2, PAL.soil4, { strokeAlpha: 0 });
  }
  if (u > 0.002) {
    // 4 strata bands on s1: soil4 (-1.3..-0.95), soil3 (-0.95..-0.62), soil2 (-0.62..-0.2), soil1 (-0.2..0)
    const bands: [number, number, string][] = [
      [-1.3, -0.95, PAL.soil4],
      [-0.95, -0.62, PAL.soil3],
      [-0.62, -0.2, PAL.soil2],
      [-0.2, 0.0, PAL.soil1],
    ];
    for (const [b0, b1, col] of bands) {
      const y0 = topY + b0 * u;
      const h = (b1 - b0) * u;
      drawIsoBox(ctx, cam, 0, y0, 0, 12.0, h, 12.0, col, { strokeAlpha: 0 });
    }
  }
}

// ------------------------------------------------------------------ 144 TILES
function drawTiles(ctx: any, cam: IsoCam, T: number): void {
  const sorted = [...SCENE_DATA.tiles].sort((a, b) => a.x + a.z - (b.x + b.z));
  for (const t of sorted) {
    const [hy] = hopAt(t.x, t.z, T);
    if (t.flip && T > t.ta) {
      const u = Math.min((T - t.ta) / FLIP_D, 1);
      const ang = Math.PI * A.easeOutBack(u, 1.4) * t.fsgn;
      const lift = 0.15 * Math.sin(Math.PI * u);
      const sideCol = mixHex(t.clay, t.col, u);
      drawRotatedBox(
        ctx, cam, t.x, -0.17 + lift + cam.islandY, t.z,
        0.955, 0.34, 0.955,
        t.faxis, ang, t.clay, sideCol, t.col, 0
      );
      // Water dashes on flipped water tiles
      if (t.type === "water" && u > 0.65) drawWaterDashes(ctx, cam, t.x, t.z, cam.islandY, T);
      continue;
    }
    const d = A.drop(T - t.tl, 0.3, 2.2, t.rot0, 0.075);
    if (!d.vis) continue;
    const k = A.smooth(A.inv(t.ta, t.ta + 0.06, T));
    const col = mixHex(t.clay, t.col, k);
    const la = T - t.tl;
    const rim = la >= 0 && la < 0.35 ? Math.exp(-la / 0.075) : 0;
    const w = 0.955 * d.sxz;
    const h = 0.34 * d.sy;
    const cy = -0.34 + d.y + h * 0.5 + hy + cam.islandY;

    if (Math.abs(d.rot) > 0.015) {
      drawRotatedBox(ctx, cam, t.x, cy, t.z, w, h, w, t.axis, d.rot, col, col, col, rim);
    } else {
      drawIsoBox(ctx, cam, t.x, cy - h * 0.5, t.z, w, h, w, col, { strokeAlpha: 0.14 });
      if (rim > 0.05) {
        const yt = cy + h * 0.5 + 0.002;
        const hw = w * 0.42;
        const p0 = project(cam, t.x - hw, yt, t.z - hw);
        const p1 = project(cam, t.x + hw, yt, t.z - hw);
        const p2 = project(cam, t.x + hw, yt, t.z + hw);
        const p3 = project(cam, t.x - hw, yt, t.z + hw);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath();
        ctx.strokeStyle = `rgba(98, 240, 242, ${(rim * 0.85).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.6, cam.zoom * 1.8);
        ctx.stroke();
      }
      if (t.type === "water" && k > 0.5) drawWaterDashes(ctx, cam, t.x, t.z, cam.islandY + hy, T);
    }
  }
}

function drawWaterDashes(ctx: any, cam: IsoCam, x: number, z: number, dy: number, T: number): void {
  const ph = (T * 0.8 + x * 0.4 + z * 0.3) % 1;
  const ox = (ph - 0.5) * 0.32;
  const p0 = project(cam, x + ox - 0.14, 0.004 + dy, z - 0.14);
  const p1 = project(cam, x + ox + 0.14, 0.004 + dy, z + 0.02);
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.strokeStyle = "rgba(248, 252, 255, 0.62)";
  ctx.lineWidth = Math.max(1.4, cam.zoom * 1.6);
  ctx.lineCap = "round";
  ctx.stroke();
}

// ------------------------------------------------------------------ ROAD DASHES, POND RIPPLES & HERO GROUND PULSE
function drawGroundOverlays(ctx: any, cam: IsoCam, T: number): void {
  // 44 road markings sweeping on
  const nD = 44;
  for (let k = 0; k < nD; k++) {
    const u = A.easeOutCubic(A.inv(cues.roads + k * 0.008, cues.roads + k * 0.008 + 0.18, T));
    if (u <= 0.01) continue;
    const p = ROAD_LOOP.at(((k + 0.5) / nD) * ROAD_LOOP.L);
    const [hy] = hopAt(p.x, p.z, T);
    const dx = Math.sin(p.ang) * 0.1 * u;
    const dz = Math.cos(p.ang) * 0.1 * u;
    const a = project(cam, p.x - dx, 0.008 + hy + cam.islandY, p.z - dz);
    const b = project(cam, p.x + dx, 0.008 + hy + cam.islandY, p.z + dz);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = PAL.mark;
    ctx.lineWidth = Math.max(1.8, cam.zoom * 2.3);
    ctx.lineCap = "butt";
    ctx.stroke();
  }

  // 3 pond water ripples
  const rOn = A.smooth(A.inv(1.8, 2.3, T));
  if (rOn > 0.01) {
    for (let k = 0; k < 3; k++) {
      const ph = (T * 0.45 + k / 3) % 1;
      const rx = tx(10) + 0.5;
      const rz = tz(2) + 0.6 + k * 0.4;
      drawIsoRing(ctx, cam, rx, 0.008 + cam.islandY, rz, 0.08 + ph * 0.32, "#FFFFFF", 1.8, 0.5 * (1 - ph) * rOn);
    }
  }

  // Hero square cyan ground pulse wave (PULSE_T .. PULSE_T + 1.15)
  const age = T - PULSE_T;
  if (age > 0 && age < 1.15) {
    const rt = Math.min(6.0, 1.0 + age * PULSE_V);
    const fade = (1 - A.smooth(A.inv(0.7, 1.15, age))) * (1 - A.smooth(A.inv(5.7, 6.08, rt)));
    if (fade > 0.01) {
      const y = 0.02 + cam.islandY;
      const p0 = project(cam, -rt, y, -rt);
      const p1 = project(cam, rt, y, -rt);
      const p2 = project(cam, rt, y, rt);
      const p3 = project(cam, -rt, y, rt);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath();
      ctx.strokeStyle = `rgba(98, 240, 242, ${(0.95 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(3, cam.zoom * 5);
      ctx.stroke();
      ctx.strokeStyle = `rgba(220, 255, 255, ${(0.75 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, cam.zoom * 2);
      ctx.stroke();
    }
  }
}

// ------------------------------------------------------------------ ROOFTOP DETAILS
function drawRoofDetails(
  ctx: any,
  cam: IsoCam,
  cx: number,
  yBase: number,
  cz: number,
  details: DetailDef[],
  scale: number
): void {
  if (scale <= 0.02) return;
  for (const dt of details) {
    const dx = (dt.x ?? 0) * scale;
    const dz = (dt.z ?? 0) * scale;
    if (dt.kind === "ac") {
      const s = (dt.s ?? 1) * scale;
      drawIsoBox(ctx, cam, cx + dx, yBase, cz + dz, 0.16 * s, 0.09 * s, 0.12 * s, "#E7E3F6", { strokeAlpha: 0.12 });
    } else if (dt.kind === "mast") {
      const h = (dt.h ?? 0.5) * scale;
      const a = project(cam, cx + dx, yBase, cz + dz);
      const b = project(cam, cx + dx, yBase + h, cz + dz);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = "#E9E6F7";
      ctx.lineWidth = Math.max(1.5, cam.zoom * 2.0);
      ctx.stroke();
      drawIsoSphere(ctx, cam, cx + dx, yBase + h, cz + dz, 0.036 * scale, "#FF7A6A", true);
    } else if (dt.kind === "garden") {
      const w = (dt.w ?? 0.5) * scale;
      const d = (dt.d ?? 0.5) * scale;
      drawIsoBox(ctx, cam, cx, yBase, cz, w, 0.04 * scale, d, PAL.grassDeep, { strokeAlpha: 0.08 });
      for (let k = 0; k < 3; k++) {
        drawIsoSphere(
          ctx, cam,
          cx + (k - 1) * w * 0.28,
          yBase + 0.08 * scale,
          cz + (k % 2 ? 0.1 : -0.08) * d,
          0.075 * scale,
          PAL.leaf[k % 4]
        );
      }
    } else if (dt.kind === "solar") {
      const w = (dt.w ?? 0.66) * scale;
      const d = (dt.d ?? 0.66) * scale;
      for (let a = 0; a < 2; a++) {
        for (let c = 0; c < 2; c++) {
          drawIsoBox(
            ctx, cam,
            cx + (a - 0.5) * w * 0.46,
            yBase + 0.02 * scale,
            cz + (c - 0.5) * d * 0.44,
            w * 0.4, 0.04 * scale, d * 0.36,
            "#5E7BD6", { strokeAlpha: 0.25 }
          );
        }
      }
    } else if (dt.kind === "helipad") {
      const r = (dt.r ?? 0.34) * scale;
      drawIsoCylinder(ctx, cam, cx, yBase, cz, r, r, 0.03 * scale, "#6E6AB0");
      drawIsoRing(ctx, cam, cx, yBase + 0.034 * scale, cz, r * 0.72, "#FFFFFF", 2.0, 0.92);
      // White H mark
      const p1 = project(cam, cx - 0.07 * scale, yBase + 0.036 * scale, cz - 0.1 * scale);
      const p2 = project(cam, cx - 0.07 * scale, yBase + 0.036 * scale, cz + 0.1 * scale);
      const p3 = project(cam, cx + 0.07 * scale, yBase + 0.036 * scale, cz - 0.1 * scale);
      const p4 = project(cam, cx + 0.07 * scale, yBase + 0.036 * scale, cz + 0.1 * scale);
      const p5 = project(cam, cx - 0.07 * scale, yBase + 0.036 * scale, cz);
      const p6 = project(cam, cx + 0.07 * scale, yBase + 0.036 * scale, cz);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
      ctx.moveTo(p3[0], p3[1]); ctx.lineTo(p4[0], p4[1]);
      ctx.moveTo(p5[0], p5[1]); ctx.lineTo(p6[0], p6[1]);
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = Math.max(1.5, cam.zoom * 2.2);
      ctx.stroke();
    } else if (dt.kind === "dome") {
      const r = (dt.r ?? 0.52) * scale;
      drawIsoRing(ctx, cam, cx + dx, yBase + 0.01 * scale, cz + dz, r, PAL.deepSky, 3.0, 1);
      drawIsoDome(ctx, cam, cx + dx, yBase + 0.01 * scale, cz + dz, r, PAL.white);
    }
  }
}

// ------------------------------------------------------------------ CORE TOWER (hero landmark at 0,0)
function drawCoreTower(ctx: any, cam: IsoCam, T: number): void {
  const tw = cues.tower;
  const bd = A.drop(T - tw.base, 0.1, 0.35, 0, 0.04);
  if (!bd.vis) return;

  const SH1 = 2.3, SH2 = 2.0, SH3 = 1.6, SHA = 1.2;
  const s1 = A.spring(T - tw.seg1, 17, 0.6, 5);
  const s2 = A.spring(T - tw.seg2, 17, 0.6, 5);
  const s3 = A.spring(T - tw.seg3, 17, 0.6, 5);
  const sa = A.spring(T - tw.antenna, 18, 0.55, 6);

  // Anticipation crouch + drop punch
  const ig = T >= PULSE_T ? 1 : 0;
  const crouch = T < PULSE_T ? A.smooth(A.inv(5.9, 5.967, T)) : 0;
  const punch = ig * Math.exp(-(T - PULSE_T) * 6) * Math.cos((T - PULSE_T) * 26) * 0.07;
  const cSxz = 1 + 0.03 * crouch - punch * 0.45;
  const cSy = 1 - 0.06 * crouch + punch;
  const baseI = cam.islandY;

  drawCastShadow(ctx, cam, 0, 0, 1.9, 1.9, (SH1 * s1 + SH2 * s2 + SH3 * s3) * 0.6, 0.22);

  // Base cylinder + glowing cyan base ring
  const bH = 0.2 * bd.sy * cSy;
  const bY = bd.y * cSy + baseI;
  drawIsoCylinder(ctx, cam, 0, bY, 0, 0.92 * bd.sxz * cSxz, 0.95 * bd.sxz * cSxz, bH, PAL.white);
  const fl = ig * Math.exp(-(T - PULSE_T) * 3.0);
  if (ig) {
    drawIsoRing(ctx, cam, 0, bY + bH, 0, 0.93 * cSxz, PAL.data, 2.8 + fl * 3, 0.85 + fl * 0.15);
  }

  const y0 = (0.2 + bd.y) * cSy + baseI;
  const top1 = y0 + SH1 * Math.max(s1, 0) * cSy;
  const y2 = top1 + (-SH2 + SH2 * s2 - 0.02) * cSy;
  const top2 = y2 + SH2 * cSy;
  const y3 = top2 + (-SH3 + SH3 * s3 - 0.02) * cSy;
  const top3 = y3 + SH3 * cSy;

  // Seg 1
  if (s1 > 0.002) {
    drawIsoCylinder(ctx, cam, 0, y0, 0, 0.6 * cSxz, 0.66 * cSxz, SH1 * s1 * cSy, PAL.ink, {
      T, flash: PULSE_T, lit0: tw.ring, floorH: 0.24, winOff: "#4A45A0", winOn: "#7DF6F7",
      clay: PAL.ink, clayWin: "#6F69C8", seam: true, bands: true, baseY: 0,
    });
  }
  // Halo 1 (behind/around top1)
  const hr = A.spring(T - tw.ring, 16, 0.5, 6);
  const pre = A.smooth(A.inv(tw.ring + 0.05, PULSE_T, T));
  const haloY = top1 + (0.35 + Math.sin(T * 2.2) * 0.04) * cSy;
  const haloCol = ig ? "#88FFFF" : mixHex("#FFFFFF", PAL.data, pre);

  // Seg 2
  if (s2 > 0.002 && s1 > 0.9) {
    const drawY2 = Math.max(top1 - 0.04, y2);
    const h2 = Math.max(0.02, top2 - drawY2);
    drawIsoCylinder(ctx, cam, 0, drawY2, 0, 0.44 * cSxz, 0.44 * cSxz, h2, "#34307A", {
      T, flash: PULSE_T, lit0: tw.ring, floorH: 0.24, winOff: "#4A45A0", winOn: "#7DF6F7",
      clay: "#34307A", clayWin: "#6F69C8", seam: true, bands: true, baseY: SH1,
    });
  }
  // Seg 3 + cap
  if (s3 > 0.002) {
    const drawY3 = Math.max(top2 - 0.04, y3);
    const h3 = Math.max(0.02, top3 - drawY3);
    drawIsoCylinder(ctx, cam, 0, drawY3, 0, 0.3 * cSxz, 0.3 * cSxz, h3, PAL.ink, {
      T, flash: PULSE_T, lit0: tw.ring, floorH: 0.24, winOff: "#4A45A0", winOn: "#7DF6F7",
      clay: PAL.ink, clayWin: "#6F69C8", seam: true, bands: true, baseY: SH1 + SH2,
    });
  }
  if (s3 > 0.2) {
    drawIsoCylinder(ctx, cam, 0, top3, 0, 0.34 * cSxz, 0.34 * cSxz, 0.07 * cSy, ig ? "#D8FFFF" : "#FFFFFF");
  }

  // Halo rings + 6 orbiting cyan nodes
  if (hr > 0.002) {
    const r1 = 0.78 * hr * cSxz;
    drawIsoRing(ctx, cam, 0, haloY, 0, r1, haloCol, 3.0 + fl * 2.5, 0.92);
    const rot = T * 1.2 + A.smooth(A.inv(5.7, 6.1, T)) * 2.5;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + rot;
      drawIsoSphere(ctx, cam, Math.cos(a) * r1, haloY, Math.sin(a) * r1, 0.062 * hr, PAL.data, ig > 0);
    }
  }
  const hr2 = A.spring(T - tw.ring - 0.1, 16, 0.5, 6);
  const halo2Y = top2 + (0.25 + Math.sin(T * 2.2 + 1) * 0.04) * cSy;
  if (hr2 > 0.002) {
    drawIsoRing(ctx, cam, 0, halo2Y, 0, 0.62 * hr2 * cSxz, haloCol, 2.2 + fl * 1.8, 0.85);
  }

  // Antenna + beacon
  const beaconY = top3 + (0.07 + SHA * sa) * cSy;
  if (sa > 0.002) {
    const aBot = project(cam, 0, top3 + 0.05 * cSy, 0);
    const aTop = project(cam, 0, beaconY, 0);
    ctx.beginPath();
    ctx.moveTo(aBot[0], aBot[1]);
    ctx.lineTo(aTop[0], aTop[1]);
    ctx.strokeStyle = PAL.white;
    ctx.lineWidth = Math.max(2, cam.zoom * 3.0);
    ctx.stroke();
  }
  if (sa > 0.3) {
    const preBlink =
      T < PULSE_T && T > tw.antenna
        ? Math.max(Math.exp(-Math.pow((T - 5.625) * 30, 2)), Math.exp(-Math.pow((T - 5.875) * 30, 2)))
        : 0;
    const isLit = ig > 0 || preBlink > 0.15;
    drawIsoSphere(ctx, cam, 0, beaconY, 0, 0.08 * (1 + fl * 0.45), isLit ? PAL.data : "#FFFFFF", isLit);
  }

  // Ignition vertical light beam + double air shockwaves (T >= PULSE_T)
  const u = T - PULSE_T;
  if (u > 0) {
    const env = u < 0.012 ? u / 0.012 : Math.exp(-(u - 0.012) * 5.0);
    const grow = A.easeOutCubic(A.inv(0, 0.05, u));
    const [bx, by] = project(cam, 0, beaconY, 0);
    const beamH = 14 * grow * PX_PER_UNIT * cam.zoom;
    const bw1 = 0.24 * PX_PER_UNIT * cam.zoom;
    const bw2 = 0.65 * PX_PER_UNIT * cam.zoom;
    const al1 = A.clamp(env * 0.95 + 0.14);
    const al2 = A.clamp(env * 0.45 + 0.06);

    const g2 = ctx.createLinearGradient(bx, by, bx, by - beamH);
    g2.addColorStop(0, `rgba(98, 240, 242, ${al2.toFixed(3)})`);
    g2.addColorStop(1, "rgba(98, 240, 242, 0)");
    ctx.fillStyle = g2;
    ctx.fillRect(bx - bw2 * 0.5, by - beamH, bw2, beamH);

    const g1 = ctx.createLinearGradient(bx, by, bx, by - beamH);
    g1.addColorStop(0, `rgba(242, 255, 255, ${al1.toFixed(3)})`);
    g1.addColorStop(1, "rgba(242, 255, 255, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(bx - bw1 * 0.5, by - beamH, bw1, beamH);

    if (u < 0.45) {
      const su = A.easeOutCubic(A.inv(0, 0.45, u));
      drawIsoRing(ctx, cam, 0, haloY, 0, 0.9 + su * 9.5, "#9FFBFF", 4.5, Math.pow(1 - su, 1.8) * 0.95);
    }
    if (u > 0.06 && u < 0.55) {
      const su2 = A.easeOutCubic(A.inv(0.06, 0.55, u));
      drawIsoRing(ctx, cam, 0, halo2Y, 0, 0.7 + su2 * 7.0, "#9FFBFF", 3.2, Math.pow(1 - su2, 1.8) * 0.55);
    }
  }
}

// ------------------------------------------------------------------ DATA ARCS & DRONES
function drawDataArcs(ctx: any, cam: IsoCam, T: number): void {
  if (T <= PULSE_T + 0.04) return;
  const fromY = 2.25 + cam.islandY;

  SCENE_DATA.buildings.forEach((b, k) => {
    const t0 = PULSE_T + 0.05 + k * 0.035;
    if (T <= t0) return;
    const dur = 0.45;
    const grow = A.easeOutCubic(A.clamp((T - t0) / dur));
    const topY = 0.07 + b.H + 0.12 + cam.islandY;
    const midX = b.x * 0.5;
    const midZ = b.z * 0.5;
    const midY = Math.max(fromY, topY) + 1.2 + A.hash(k) * 0.6;

    const ptAt = (u: number): [number, number] => {
      const om = 1 - u;
      const wx = om * om * 0 + 2 * om * u * midX + u * u * b.x;
      const wy = om * om * fromY + 2 * om * u * midY + u * u * topY;
      const wz = om * om * 0 + 2 * om * u * midZ + u * u * b.z;
      return project(cam, wx, wy, wz);
    };

    const steps = 28;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = (i / steps) * grow;
      const [px, py] = ptAt(u);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "rgba(98, 240, 242, 0.45)";
    ctx.lineWidth = Math.max(2.0, cam.zoom * 2.4);
    ctx.lineCap = "round";
    ctx.stroke();

    // Glowing traveling pulse dashes along arc
    const speed = 1.3 + A.hash(k * 7) * 0.6;
    const ph0 = A.hash(k * 3);
    for (let d = 0; d < 3; d++) {
      const pu = (((T - t0) * speed * 0.35 + d / 3 + ph0) % 1);
      if (pu > grow) continue;
      const [px, py] = ptAt(pu);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.6, cam.zoom * 3.4), 0, Math.PI * 2);
      ctx.fillStyle = "#D0FFFF";
      ctx.fill();
    }

    // Bright head while shooting
    if (grow < 0.995) {
      const [hx, hy] = ptAt(grow);
      ctx.beginPath();
      ctx.arc(hx, hy, Math.max(4, cam.zoom * 5), 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }

    // Roof landing ring
    const tl = t0 + dur;
    if (T > tl) {
      const rph = ((T - tl) * 0.9) % 1;
      drawIsoRing(ctx, cam, b.x, topY - 0.1, b.z, 0.12 * (1 + rph * 2.2), PAL.data, 2.2, (1 - rph) * 0.85);
    }
  });
}

function drawDrones(ctx: any, cam: IsoCam, T: number): void {
  const HOP = 1.05;
  const DWELL = 0.32;
  const cyc = HOP + DWELL;

  SCENE_DATA.droneRoutes.forEach((rt, k) => {
    const tau = T - rt.t0;
    if (tau <= -0.02) return;
    const sc = Math.max(0.01, A.spring(tau, 22, 0.55, 9));
    const n = Math.min(rt.hops.length - 2, Math.floor(Math.max(0, tau) / cyc));
    const ph = Math.max(0, tau) - n * cyc;
    const bA = SCENE_DATA.byId[rt.hops[n]];
    const bB = SCENE_DATA.byId[rt.hops[n + 1]];
    const ay = 0.07 + bA.H + 0.42;
    const by = 0.07 + bB.H + 0.42;
    const u = A.easeInOutSine(A.clamp(ph / HOP));
    const x = A.lerp(bA.x, bB.x, u);
    const z = A.lerp(bA.z, bB.z, u);
    const distAB = Math.hypot(bB.x - bA.x, by - ay, bB.z - bA.z);
    let y = A.lerp(ay, by, u) + (0.55 + distAB * 0.12) * Math.sin(Math.PI * u);
    if (n === 0) y -= 0.25 * (1 - A.easeOutCubic(A.inv(0, 0.3, tau)));
    const dw = Math.max(0, ph - HOP);
    y += Math.sin(dw * 7 + k) * 0.025 * Math.min(1, dw * 4) + Math.sin(T * 3.1 + k * 2) * 0.012 + cam.islandY;

    const ds = 1.9 * sc;
    // Hanging packet
    if (ph < HOP + 0.16) {
      const dropT = Math.max(0, ph - HOP + 0.02);
      const pktY = y - (0.1 + Math.min(dropT * dropT * 10, 0.3)) * ds;
      const pSc = (n === 0 ? 1 : Math.max(0.01, A.spring(ph, 26, 0.5, 10))) * ds;
      const [l0x, l0y] = project(cam, x, y, z);
      const [l1x, l1y] = project(cam, x, pktY + 0.05 * pSc, z);
      ctx.beginPath();
      ctx.moveTo(l0x, l0y); ctx.lineTo(l1x, l1y);
      ctx.strokeStyle = "#8E86C8";
      ctx.lineWidth = Math.max(1, cam.zoom * 1.1);
      ctx.stroke();
      drawIsoBox(ctx, cam, x, pktY - 0.05 * pSc, z, 0.1 * pSc, 0.1 * pSc, 0.1 * pSc, rt.col, { strokeAlpha: 0.15 });
    }
    // Drone body + 4 rotor discs + cyan eye
    drawIsoBox(ctx, cam, x, y, z, 0.15 * ds, 0.05 * ds, 0.15 * ds, PAL.white, { strokeAlpha: 0.2 });
    for (let a = 0; a < 4; a++) {
      const ax = (a < 2 ? 1 : -1) * 0.1 * ds;
      const az = (a % 2 ? 1 : -1) * 0.1 * ds;
      drawIsoCylinder(ctx, cam, x + ax, y + 0.045 * ds, z + az, 0.055 * ds, 0.055 * ds, 0.01 * ds, "#CFC8F0");
    }
    drawIsoSphere(ctx, cam, x + 0.08 * ds, y + 0.02 * ds, z, 0.025 * ds, PAL.data, true);
  });
}

// ------------------------------------------------------------------ FOREGROUND CLOUDS (parallax 1.25x)
const CLOUD_LOBES: [number, number, number][] = [
  [-0.9, -0.18, 0.28], [-0.55, -0.06, 0.42], [-0.24, 0.18, 0.4],
  [0.2, 0.24, 0.44], [0.55, -0.04, 0.44], [0.9, -0.16, 0.3], [0, 0, 0.56],
];

function drawClouds(ctx: any, cam: IsoCam, T: number): void {
  const s = PX_PER_UNIT * cam.zoom;
  for (const c of SCENE_DATA.clouds) {
    const sx = c.sx + T * c.v - 1.25 * cam.x;
    const sy = c.sy + Math.sin(T * 0.7 + c.sx) * 0.06 - 1.25 * cam.y;
    const px = W * 0.5 + sx * s;
    const py = H * 0.5 - sy * s;
    if (px < -350 || px > W + 350 || py < -250 || py > H + 250) continue;

    ctx.save();
    // Soft underside shadow pass
    for (const [lx, ly, r] of CLOUD_LOBES) {
      const cx = px + lx * c.s * s;
      const cy = py - ly * c.s * s + 6 * cam.zoom;
      const rad = r * c.s * s;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#E7E2FA";
      ctx.fill();
    }
    // Bright sunlit puffy lobes (linear gradient top-lit)
    for (const [lx, ly, r] of CLOUD_LOBES) {
      const cx = px + lx * c.s * s;
      const cy = py - ly * c.s * s;
      const rad = r * c.s * s;
      const g = ctx.createLinearGradient(cx, cy - rad, cx, cy + rad);
      g.addColorStop(0, "#FFFFFF");
      g.addColorStop(0.75, "#FAF9FF");
      g.addColorStop(1, "#EEEAFC");
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.85, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ MASTER FRAME RENDERER
export function renderIsometricFrame(ctx: any, T: number): void {
  const ck = camKeys(T);
  const kc = 1 - A.smooth(A.inv(PULSE_T, PULSE_T + 0.4, T));
  const islandY = Math.sin(Math.max(0, T - 8.6) * 1.6) * 0.06 * A.smooth(A.inv(8.6, 9.2, T));
  const cam: IsoCam = { x: ck.x, y: ck.y, zoom: ck.zoom, islandY, kc };

  // 1. Background gradient + light pool + iso dot floor + cyan ping + floor shadow
  drawBackground(ctx, cam, T);

  // 2. Extruded 3D ISOPOLIS floor title + tagline decal (lives in bgGroup behind the island)
  drawIsoTitle(ctx, cam, T);

  // 3. Soil body (extrudes downward under the island)
  drawSoil(ctx, cam, T);

  // 4. Opening cyan blueprint grid (0..1.85s)
  drawBlueprint(ctx, cam, T);

  // 5. 144 Isometric tiles (clay-to-color, 180° flips, drops, water waves)
  drawTiles(ctx, cam, T);

  // 6. Road dashes, pond ripples & hero square ground pulse
  drawGroundOverlays(ctx, cam, T);

  // 7. Painter's Algorithm queue for all above-ground city structures & moving vehicles
  const queue: { depth: number; draw: () => void }[] = [];

  // 7a. Downtown buildings A..L
  for (const b of SCENE_DATA.buildings) {
    const st = growState(T, b.t0);
    if (!st.bd.vis) continue;
    const [hy] = hopAt(b.x, b.z, T);
    queue.push({
      depth: b.x + b.z,
      draw: () => {
        const yI = cam.islandY + hy;
        const wSc = Math.max(st.wall, 0);
        const curH = b.H * wSc;
        drawCastShadow(ctx, cam, b.x, b.z, b.bw, b.bd, curH + 0.2, 0.16);
        // Base slab
        drawIsoBox(ctx, cam, b.x, st.bd.y + yI, b.z, b.bw * st.bd.sxz, 0.07 * st.bd.sy, b.bd * st.bd.sxz, "#E6E1F7", { strokeAlpha: 0.15 });
        // Walls
        const wallY0 = 0.07 + st.bd.y + yI;
        if (wSc > 0.002) {
          const sxz = 1 - 0.06 * Math.max(0, st.wall - 1);
          let y = 0;
          const flash = flashDelay(b.x, b.z);
          const lit0 = b.t0 + 0.42;
          for (const sec of b.sections) {
            const sh = sec.h * wSc;
            if (sec.shape === "cyl") {
              drawIsoCylinder(ctx, cam, b.x, wallY0 + y, b.z, (sec.w * 0.5) * sxz, (sec.w * 0.5) * sxz, sh, sec.col, {
                T, flash, lit0, floorH: sec.floorH ?? 0.28, winOff: PAL.winOff, winOn: PAL.winOn,
                clay: PAL.clay, clayWin: PAL.clayWin, bands: true, baseY: y,
              });
            } else {
              drawIsoBox(ctx, cam, b.x, wallY0 + y, b.z, sec.w * sxz, sh, (sec.d ?? sec.w) * sxz, sec.col, {
                win: {
                  T, lit0, flash, grow: b.t0, style: sec.style ?? 0,
                  floorH: sec.floorH ?? 0.3, colW: sec.colW ?? 0.22,
                  seed: b.seed + y, litFrac: sec.litFrac ?? 0.7, baseY: y,
                  clay: PAL.clay, clayWin: PAL.clayWin, winOff: PAL.winOff, winOn: PAL.winOn,
                },
              });
            }
            if (sec.ledge) {
              const lCol = mixHex(PAL.clay, sec.ledge, A.smooth(A.inv(flash + (y + sec.h) / 9, flash + (y + sec.h) / 9 + 0.05, T)));
              drawIsoBox(ctx, cam, b.x, wallY0 + y + sh - 0.02, b.z, (sec.w + 0.06) * sxz, 0.05, ((sec.d ?? sec.w) + 0.06) * sxz, lCol, { strokeAlpha: 0.16 });
            }
            y += sh;
          }
        }
        // Roof cap + details
        const topY = wallY0 + curH;
        if (st.rd.vis > 0) {
          const topSec = b.sections[b.sections.length - 1];
          const flash = flashDelay(b.x, b.z);
          const rCol = mixHex(PAL.clay, b.roofCol, A.smooth(A.inv(flash + b.H / 9, flash + b.H / 9 + 0.05, T)));
          const rY = topY + st.rd.y;
          const rH = 0.08 * st.rd.sy;
          if (topSec.shape === "cyl") {
            drawIsoCylinder(ctx, cam, b.x, rY, b.z, (topSec.w * 0.5 + 0.04) * st.rd.sxz, (topSec.w * 0.5 + 0.04) * st.rd.sxz, rH, rCol);
          } else {
            drawIsoBox(ctx, cam, b.x, rY, b.z, (topSec.w + 0.06) * st.rd.sxz, rH, ((topSec.d ?? topSec.w) + 0.06) * st.rd.sxz, rCol);
          }
          const dp = A.spring(T - b.t0 - cues.roof_lag - 0.05, 24, 0.5, 10);
          drawRoofDetails(ctx, cam, b.x, rY + rH, b.z, b.details, dp);
        }
      },
    });
  }

  // 7b. Suburban houses
  for (const h of SCENE_DATA.houses) {
    const st = growState(T, h.t0);
    if (!st.bd.vis) continue;
    const [hy] = hopAt(h.x, h.z, T);
    queue.push({
      depth: h.x + h.z,
      draw: () => {
        const yI = cam.islandY + hy;
        const w = h.rot > 0.5 ? 0.42 : 0.52;
        const d = h.rot > 0.5 ? 0.52 : 0.42;
        const bw = h.rot > 0.5 ? 0.56 : 0.66;
        const bd = h.rot > 0.5 ? 0.66 : 0.56;
        drawCastShadow(ctx, cam, h.x, h.z, bw, bd, 0.5, 0.14);
        drawIsoBox(ctx, cam, h.x, st.bd.y + yI, h.z, bw * st.bd.sxz, 0.05 * st.bd.sy, bd * st.bd.sxz, PAL.plaza, { strokeAlpha: 0.1 });
        const wallY = 0.05 + st.bd.y + yI;
        const wallH = 0.36 * Math.max(st.wall, 0);
        const flash = flashDelay(h.x, h.z);
        if (st.wall > 0.002) {
          drawIsoBox(ctx, cam, h.x, wallY, h.z, w, wallH, d, h.wallCol, {
            win: {
              T, lit0: h.t0 + 0.4, flash, grow: h.t0, style: 0,
              floorH: 0.16, colW: 0.17, seed: h.k * 1.7, litFrac: 0.8, baseY: 0,
              clay: PAL.clay, clayWin: PAL.clayWin, winOff: PAL.winOff, winOn: PAL.winOn,
            },
          });
        }
        if (st.rd.vis > 0) {
          const rCol = mixHex(PAL.clay, h.roofCol, A.smooth(A.inv(flash + 0.04, flash + 0.09, T)));
          const rY = wallY + wallH + st.rd.y;
          drawGableRoof(ctx, cam, h.x, rY, h.z, 0.52 * st.rd.sxz, 0.42 * st.rd.sxz, 0.24 * st.rd.sy, h.rot, rCol);
          drawIsoBox(ctx, cam, h.x + 0.1, rY + 0.12 * st.rd.sy, h.z + 0.04, 0.06, 0.12, 0.06, PAL.white, { strokeAlpha: 0.1 });
        }
      },
    });
  }

  // 7c. Trees
  for (const tr of SCENE_DATA.trees) {
    const p = A.spring(T - tr.t0, 22, 0.45, 13) * tr.s;
    if (p <= 0.02) continue;
    const [hy] = hopAt(tr.x, tr.z, T);
    queue.push({
      depth: tr.x + tr.z,
      draw: () => {
        const yI = cam.islandY + hy;
        drawIsoCylinder(ctx, cam, tr.x, yI, tr.z, 0.022 * p, 0.03 * p, 0.2 * p, PAL.trunk);
        if (tr.kind === 1) {
          // 2-tier cone evergreen
          const drawCone = (y0: number, rad: number, ch: number) => {
            const [bx, by] = project(cam, tr.x, y0, tr.z);
            const [tx2, ty2] = project(cam, tr.x, y0 + ch, tr.z);
            const rx = rad * PX_PER_UNIT * cam.zoom;
            const ry = rx * 0.577;
            ctx.beginPath();
            ctx.moveTo(tx2, ty2);
            ctx.lineTo(bx - rx, by);
            ctx.ellipse(bx, by, rx, ry, 0, Math.PI, 0, true);
            ctx.closePath();
            const g = ctx.createLinearGradient(bx - rx, by, bx + rx, by);
            g.addColorStop(0, shadeColor(tr.col, -0.3, 0.5, 0.8, cam.kc));
            g.addColorStop(1, shadeColor(tr.col, 0.9, 0.3, 0.1, cam.kc));
            ctx.fillStyle = g;
            ctx.fill();
          };
          drawCone(yI + 0.15 * p, 0.15 * p, 0.3 * p);
          drawCone(yI + 0.32 * p, 0.12 * p, 0.24 * p);
        } else {
          drawIsoSphere(ctx, cam, tr.x, yI + 0.3 * p, tr.z, 0.16 * p, tr.col);
        }
      },
    });
  }

  // 7d. Wind turbines
  for (const tb of SCENE_DATA.turbines) {
    const tau = T - tb.t0;
    if (tau <= 0) continue;
    const s = Math.max(0.01, A.spring(tau, 16, 0.6, 5));
    const hp = Math.max(0, A.spring(tau - 0.25, 20, 0.5, 10));
    const [hy] = hopAt(tb.x, tb.z, T);
    queue.push({
      depth: tb.x + tb.z,
      draw: () => {
        const yI = cam.islandY + hy;
        const h = tb.H * s;
        drawIsoCylinder(ctx, cam, tb.x, yI, tb.z, 0.035, 0.06, h, PAL.white);
        if (hp > 0.02) {
          const hyTop = yI + h;
          const [hx, hy2] = project(cam, tb.x + 0.07, hyTop, tb.z + 0.07);
          drawIsoBox(ctx, cam, tb.x, hyTop - 0.05, tb.z, 0.14 * hp, 0.1 * hp, 0.14 * hp, PAL.white, { strokeAlpha: 0.15 });
          // 3 rotating blades facing the camera diagonal
          const w = 4.2, ramp = 0.8, u = Math.max(0, tau - 0.3);
          const ang = u < ramp ? (w * u * u) / (2 * ramp) : w * (u - ramp / 2);
          const bLen = 0.95 * hp * PX_PER_UNIT * cam.zoom;
          for (let b = 0; b < 3; b++) {
            const ba = -ang - tb.ph + (b * Math.PI * 2) / 3;
            const ex = hx + Math.cos(ba) * bLen;
            const ey = hy2 + Math.sin(ba) * bLen;
            ctx.beginPath();
            ctx.moveTo(hx, hy2);
            ctx.lineTo(ex, ey);
            ctx.strokeStyle = PAL.white;
            ctx.lineWidth = Math.max(2.2, cam.zoom * 4.0 * hp);
            ctx.lineCap = "round";
            ctx.stroke();
          }
          drawIsoSphere(ctx, cam, tb.x + 0.07, hyTop, tb.z + 0.07, 0.06 * hp, PAL.coral);
        }
      },
    });
  }

  // 7e. Solar field
  for (const sl of SCENE_DATA.solar) {
    if (T <= sl.t0) continue;
    const u = Math.min(A.spring(T - sl.t0, 20, 0.5, 8) * 1.2, 1);
    if (u <= 0.02) continue;
    const [hy] = hopAt(sl.x, sl.z, T);
    queue.push({
      depth: sl.x + sl.z,
      draw: () => {
        const yI = cam.islandY + hy;
        drawIsoCylinder(ctx, cam, sl.x, yI, sl.z, 0.015 * u, 0.015 * u, 0.1 * u, "#DCD7F2");
        drawRotatedBox(ctx, cam, sl.x, yI + 0.1 * u, sl.z, 0.38 * u, 0.03 * u, 0.3 * u, [0, 0, 1], -0.5 * u, "#5E7BD6", PAL.white, PAL.white);
      },
    });
  }

  // 7f. Pond wooden dock
  if (T > 2.2) {
    const du = A.spring(T - 2.2, 22, 0.5, 9);
    if (du > 0.02) {
      const dx = tx(10) - 0.1, dz = tz(3);
      const [hy] = hopAt(dx, dz, T);
      queue.push({
        depth: dx + dz,
        draw: () => {
          drawIsoBox(ctx, cam, dx, cam.islandY + hy, dz, 0.9 * du, 0.05 * du, 0.22 * du, "#E9D9CF", { strokeAlpha: 0.12 });
        },
      });
    }
  }

  // 7g. Monorail pillars + elevated beam segments + 3-car train
  for (const pl of SCENE_DATA.pillars) {
    if (T <= pl.t0) continue;
    const u = A.spring(T - pl.t0, 20, 0.6, 7);
    if (u <= 0.02) continue;
    const [hy] = hopAt(pl.x, pl.z, T);
    queue.push({
      depth: pl.x + pl.z,
      draw: () => {
        drawIsoCylinder(ctx, cam, pl.x, cam.islandY + hy, pl.z, 0.035, 0.05, RAIL_H * u, "#ECE8FA");
      },
    });
  }

  // Monorail beam (48 segments along rail loop, sorted by depth!)
  const nB = 48;
  const segL = RAIL_LOOP.L / nB;
  for (let k = 0; k < nB; k++) {
    const t0 = cues.rail + 0.15 + k * 0.0096;
    const u = A.easeOutCubic(A.inv(t0, t0 + 0.12, T));
    if (u <= 0.01) continue;
    const p = RAIL_LOOP.at((k + 0.5) * segL);
    const [hy] = hopAt(p.x, p.z, T);
    queue.push({
      depth: p.x + p.z + 0.05,
      draw: () => {
        const by = RAIL_H + (1 - u) * 0.3 + hy + cam.islandY;
        drawRotatedBox(ctx, cam, p.x, by - 0.04, p.z, segL * 1.06 * u, 0.08, 0.12, [0, 1, 0], p.ang - Math.PI / 2, "#E4DFF7");
      },
    });
  }

  // Monorail 3-car train
  const trainTau = T - cues.train;
  if (trainTau > -0.15) {
    const v = 3.2, ramp = 0.8;
    const tu = Math.max(0, trainTau);
    const dist = tu < ramp ? (v * tu * tu) / (2 * ramp) : v * (tu - ramp / 2);
    const s0 = RAIL_LOOP.L * 0.62;
    const ap = Math.max(0.01, A.spring(trainTau + 0.15, 22, 0.55, 8));
    const carLen = 0.78;
    for (let k = 0; k < 3; k++) {
      const p = RAIL_LOOP.at(s0 + dist - k * (carLen + 0.05));
      const [hy] = hopAt(p.x, p.z, T);
      queue.push({
        depth: p.x + p.z + 0.12,
        draw: () => {
          const ty = RAIL_H + hy + cam.islandY;
          const ang = p.ang - Math.PI / 2;
          drawRotatedBox(ctx, cam, p.x, ty + 0.12 * ap, p.z, carLen * ap, 0.22 * ap, 0.24 * ap, [0, 1, 0], ang, PAL.white);
          drawRotatedBox(ctx, cam, p.x, ty + 0.15 * ap, p.z, (carLen - 0.1) * ap, 0.07 * ap, 0.255 * ap, [0, 1, 0], ang, T > PULSE_T ? "#FFE39C" : "#6D83DA");
          drawRotatedBox(ctx, cam, p.x, ty + 0.055 * ap, p.z, (carLen - 0.04) * ap, 0.028 * ap, 0.25 * ap, [0, 1, 0], ang, PAL.coral);
        },
      });
    }
  }

  // 7h. 10 Cars on the ring road
  for (const c of SCENE_DATA.cars) {
    const tau = T - c.t0;
    if (tau <= 0) continue;
    const ramp = 0.7;
    const dist = tau < ramp ? (c.v * tau * tau) / (2 * ramp) : c.v * (tau - ramp / 2);
    const p = CAR_LANES[c.lane].at(c.s0 + dist);
    const ap = Math.max(0.01, A.spring(tau, 24, 0.5, 10));
    const [hy] = hopAt(p.x, p.z, T);
    queue.push({
      depth: p.x + p.z + 0.06,
      draw: () => {
        const cy = hy + cam.islandY;
        const ang = p.ang - Math.PI / 2 + (c.v < 0 ? Math.PI : 0);
        drawRotatedBox(ctx, cam, p.x, cy + 0.05 * ap, p.z, 0.3 * ap, 0.085 * ap, 0.15 * ap, [0, 1, 0], ang, c.col);
        drawRotatedBox(ctx, cam, p.x, cy + 0.12 * ap, p.z, 0.16 * ap, 0.07 * ap, 0.13 * ap, [0, 1, 0], ang, "#E8EEFF");
      },
    });
  }

  // 7i. Hero CORE tower at (0, 0)
  queue.push({
    depth: 0.05,
    draw: () => drawCoreTower(ctx, cam, T),
  });

  // Sort Painter's Algorithm back-to-front and render!
  queue.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < queue.length; i++) queue[i].draw();

  // 8. Data arcs (CORE -> all 12 downtown roofs) & 5 Drones with packets
  drawDataArcs(ctx, cam, T);
  drawDrones(ctx, cam, T);

  // 9. Foreground clouds (parallax 1.25x)
  drawClouds(ctx, cam, T);

  // 10. Isometric SSR callout tags (ENERGY, COMMUTE, DATA)
  drawCalloutTags(ctx, cam, T);

  // 11. Subtle drop flash grade
  if (T >= cues.drop - 0.02 && T < cues.drop + 0.14) {
    const fl = Math.exp(-Math.max(0, T - cues.drop) * 26) * 0.22;
    if (fl > 0.005) {
      ctx.fillStyle = `rgba(245, 255, 255, ${fl.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
