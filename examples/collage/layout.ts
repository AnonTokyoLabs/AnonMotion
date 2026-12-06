import layJson from "./assets/gen/layout.json";

export const W = 1920;
export const H = 1080;
export const FPS = 30;
export const PI = Math.PI;
export const DEG = PI / 180;

export const LAY = layJson;
export const PL = LAY.portrait;
export const PW = LAY.p_face.w;
export const PH = LAY.p_face.h;

// Local portrait piece px -> main-page screen coords (at rest)
export const OFF: [number, number] = [845 - PL.head_center[0], 554 - PL.head_center[1]];
export const CUT: number[][] = PL.cut;
export const JAWH: number[] = PL.jaw_hinge;

export const WEDGE_BASE: [number, number] = [
  PL.head_center[0],
  LAY.space_wedge.anchor[1] + LAY.space_wedge.y0 - OFF[1],
];

// Precomputed from exact alpha channels of p_lid.png, p_face.png, p_jaw.png
export const LX: [number, number] = [133, 655];
export const FX: [number, number] = [129, 649];
// Brass brad hinge at left temple
export const HG: [number, number] = [159, 287.45];

// Exact upper scissor-cut edge of p_jaw.png (sampled every 4px)
export const JEDGE: [number, number][] = [
  [220, 518], [224, 511], [228, 504], [232, 498], [236, 491], [240, 484], [244, 478], [248, 471],
  [252, 464], [256, 461], [260, 461], [264, 460], [268, 460], [272, 460], [276, 460], [280, 459],
  [284, 459], [288, 459], [292, 458], [296, 458], [300, 458], [304, 457], [308, 457], [312, 457],
  [316, 456], [320, 456], [324, 456], [328, 456], [332, 456], [336, 456], [340, 456], [344, 456],
  [348, 456], [352, 457], [356, 457], [360, 457], [364, 457], [368, 457], [372, 457], [376, 458],
  [380, 458], [384, 458], [388, 458], [392, 458], [396, 458], [400, 459], [404, 459], [408, 459],
  [412, 459], [416, 459], [420, 459], [424, 460], [428, 460], [432, 460], [436, 460], [440, 460],
  [444, 460], [448, 461], [452, 461], [456, 461], [460, 461], [464, 461], [468, 461], [472, 462],
  [476, 462], [480, 462], [484, 462], [488, 462], [492, 464], [496, 469], [500, 475], [504, 481],
  [508, 486], [512, 492], [516, 498], [520, 503], [524, 509], [528, 515], [532, 520], [536, 526],
];

// Exact lower silhouette edge of p_jaw.png (for closed mouth cavity polygon)
export const JBOT: [number, number][] = [
  [220, 525], [228, 544], [236, 561], [244, 574], [252, 587], [260, 600], [268, 613], [276, 630],
  [284, 634], [292, 638], [300, 641], [308, 645], [316, 649], [324, 652], [332, 652], [340, 652],
  [348, 652], [356, 652], [364, 652], [372, 652], [380, 652], [388, 652], [396, 652], [404, 652],
  [412, 652], [420, 652], [428, 652], [436, 649], [444, 645], [452, 642], [460, 639], [468, 635],
  [476, 632], [484, 629], [492, 625], [500, 622], [508, 619], [516, 604], [524, 578], [532, 553],
];

// Manicule fingertip normalized anchor
export const MT: [number, number] = [
  LAY.manicule.tip[0] / LAY.manicule.w,
  LAY.manicule.tip[1] / LAY.manicule.h,
];

export const MOUTH: [number, number] = [PL.head_center[0], PL.cut[3][1] + 10];

import { clamp, lerp } from "../shared/math";
export { clamp, lerp };

export function cutY(x: number): number {
  for (let i = 0; i < CUT.length - 1; i++) {
    const [x0, y0] = CUT[i];
    const [x1, y1] = CUT[i + 1];
    if (x <= x1) return lerp(y0, y1, clamp((x - x0) / (x1 - x0)));
  }
  return CUT[CUT.length - 1][1];
}

export function edgeAt(x: number): number {
  let best = JEDGE[0];
  for (const p of JEDGE) {
    if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
  }
  return best[1];
}

export function toScreen(lx: number, ly: number): [number, number] {
  return [lx + OFF[0], ly + OFF[1]];
}

export function lidRest(lx: number, ly: number, a = -95 * DEG): [number, number] {
  const dx = lx - HG[0];
  const dy = ly - HG[1];
  return toScreen(
    HG[0] + dx * Math.cos(a) - dy * Math.sin(a),
    HG[1] + dx * Math.sin(a) + dy * Math.cos(a)
  );
}
