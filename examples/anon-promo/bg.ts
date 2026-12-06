// MV-style backdrops: night gradient + drifting bokeh + hand-drawn chain-link fence + floor light.
import { Path2D } from "@anonmotion/canvas";
import { hs, hr, wobble, clamp, type Ctx } from "./sketch";
import { W, H } from "./timing";

export interface Palette {
  top: string; mid: string; bot: string;
  bokeh: string[]; // circle colours (rgba allowed)
  fence?: string; // fence ink colour
}

export const PAL: Record<string, Palette> = {
  night: { top: "#05040F", mid: "#120F3A", bot: "#2A2273", bokeh: ["#8C7BFF", "#FF9EC4", "#C9C2FF"], fence: "#07061C" },
  blue: { top: "#0E1150", mid: "#2B33C4", bot: "#7F74F4", bokeh: ["#B9C8FF", "#FFFFFF", "#8FA0FF"], fence: "#0B0E45" },
  indigo: { top: "#090826", mid: "#1D1B66", bot: "#4B3FB8", bokeh: ["#7FF0D8", "#9C8CFF", "#FFFFFF"], fence: "#08071F" },
  dusk: { top: "#2A1648", mid: "#8A3E7A", bot: "#FF9E7A", bokeh: ["#FFD27A", "#FFB3C6", "#FFFFFF"], fence: "#2A1236" },
  grey: { top: "#0D0C18", mid: "#24223A", bot: "#3B3954", bokeh: ["#6D6B88", "#8C8AA8"], fence: "#0A0914" },
  cyan: { top: "#03121F", mid: "#0B3F66", bot: "#1FA6B8", bokeh: ["#7FF0D8", "#FFFFFF", "#5AD1FF"], fence: "#031220" },
  magenta: { top: "#12051F", mid: "#4B1470", bot: "#E040A8", bokeh: ["#FF7EB3", "#FFC2DB", "#B97BFF"], fence: "#14041F" },
  amber: { top: "#1A0A14", mid: "#7A2E2A", bot: "#FF9A3D", bokeh: ["#FFD27A", "#FF7E5F", "#FFF1C9"], fence: "#1C0A10" },
  lav: { top: "#1A1640", mid: "#5A4FB8", bot: "#E3B8E8", bokeh: ["#FFFFFF", "#FFC2DB", "#C9C2FF"], fence: "#151236" },
};

export interface BGOpts {
  bokeh?: number; // 0..1 amount
  fence?: number; // 0..1 alpha
  floor?: number; // 0..1 floor light strip
  wire?: boolean; // barbed wire on top
  drift?: number; // bokeh drift speed
  seed?: number;
  b?: number; // boil index
  blurBig?: boolean;
}

function softCircle(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(0.62, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawBG(ctx: Ctx, t: number, pal: Palette, o: BGOpts = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, pal.top);
  g.addColorStop(0.55, pal.mid);
  g.addColorStop(1, pal.bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const seed = o.seed ?? 1;
  const amt = o.bokeh ?? 1;
  if (amt > 0) {
    const n = 34;
    for (let i = 0; i < n; i++) {
      const r = hr(30, 170, seed, i, 1) * (o.blurBig ? 1.4 : 1);
      const sp = (o.drift ?? 1) * hr(8, 26, seed, i, 2);
      const x = ((hs(seed, i, 3) * (W + 400) + t * sp) % (W + 400)) - 200;
      const y = hs(seed, i, 4) * H * 0.95 + Math.sin(t * 0.6 + i) * 12;
      const col = pal.bokeh[i % pal.bokeh.length];
      const flick = 0.75 + 0.25 * Math.sin(t * hr(0.8, 2.2, seed, i, 5) + i * 1.7);
      softCircle(ctx, x, y, r, col, amt * hr(0.08, 0.32, seed, i, 6) * flick);
      if (i % 3 === 0) softCircle(ctx, x, y, r * 0.55, "#FFFFFF", amt * 0.06 * flick);
    }
  }

  if ((o.floor ?? 0) > 0) {
    const fy = H * 0.8;
    const fg = ctx.createLinearGradient(0, fy - 90, 0, fy + 60);
    fg.addColorStop(0, "rgba(255,255,255,0)");
    fg.addColorStop(0.65, "rgba(236,234,255,0.85)");
    fg.addColorStop(0.8, "rgba(255,255,255,1)");
    fg.addColorStop(1, "rgba(120,110,220,0.0)");
    ctx.save();
    ctx.globalAlpha = clamp(o.floor ?? 0);
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy - 90, W, 150);
    ctx.fillStyle = "rgba(8,7,30,0.85)";
    ctx.fillRect(0, fy + 60, W, H - fy);
    ctx.restore();
  }

  if ((o.fence ?? 0) > 0) fence(ctx, pal.fence ?? "#07061C", o.fence ?? 0, o.b ?? 0, o.wire ?? true);
}

interface FenceCacheEntry {
  b: number;
  main: Path2D;
  wires: Path2D | null;
  barbs: Path2D | null;
}

let fenceCacheWire: FenceCacheEntry | null = null;
let fenceCacheNoWire: FenceCacheEntry | null = null;

function buildFenceCache(b: number, wire: boolean): FenceCacheEntry {
  const gap = 74;
  const y0 = wire ? 120 : -40, y1 = H * 0.8 + 10;
  const span = y1 - y0;
  const main = new Path2D();
  let k = 0;
  for (let x = -span; x < W + span; x += gap, k++) {
    for (let d = 0; d < 2; d++) {
      const dir = d === 0 ? 1 : -1;
      const pts = wobble([[x, y0], [x + dir * span, y1]], k * 7 + (dir > 0 ? 0 : 3) + b * 0.37, 2.4, 40);
      main.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) main.lineTo(pts[i][0], pts[i][1]);
    }
  }
  let wires: Path2D | null = null;
  let barbs: Path2D | null = null;
  if (wire) {
    wires = new Path2D();
    barbs = new Path2D();
    const ys = [118, 64, 18];
    for (let yi = 0; yi < ys.length; yi++) {
      const yy = ys[yi];
      const pts = wobble([[-20, yy], [W + 20, yy + 6]], yy + b * 0.3, 3, 60);
      wires.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) wires.lineTo(pts[i][0], pts[i][1]);
      for (let x = 40; x < W; x += 140) {
        const jj = hr(-8, 8, x, yy);
        barbs.moveTo(x - 10 + jj, yy - 10);
        barbs.lineTo(x + 10 + jj, yy + 10);
        barbs.moveTo(x + 10 + jj, yy - 10);
        barbs.lineTo(x - 10 + jj, yy + 10);
      }
    }
  }
  return { b, main, wires, barbs };
}

/** Hand-drawn diamond chain-link fence (wobbly wires that boil at 12 fps). */
export function fence(ctx: Ctx, color: string, alpha: number, b: number, wire = true) {
  let entry = wire ? fenceCacheWire : fenceCacheNoWire;
  if (!entry || entry.b !== b) {
    entry = buildFenceCache(b, wire);
    if (wire) fenceCacheWire = entry;
    else fenceCacheNoWire = entry;
  }
  const y0 = wire ? 120 : -40, y1 = H * 0.8 + 10;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.rect(0, y0, W, y1 - y0);
  ctx.clip();
  ctx.stroke(entry.main);
  ctx.restore();
  if (wire) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.stroke(entry.wires!);
    ctx.lineWidth = 3.5;
    ctx.stroke(entry.barbs!);
    ctx.restore();
  }
}
