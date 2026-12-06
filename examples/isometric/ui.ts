// 03-isometric — Isometric SSR callout tags with world-space leaders & sparkbars (1:1 port of ui.js).
import * as A from "./anim";
import cues from "./cues.json";
import { type IsoCam, PX_PER_UNIT, project } from "./iso3d";

const CW = 360;
const CH = 210;
const SPX = 160;
const SPY = 20;
const SPW = 180;
const SPH = 72;
const bh = (v: number) => 8 + v * (SPH - 14);

interface TagDef {
  t: number;
  tOut: number;
  label: string;
  en: string;
  value: number;
  unit: string;
  fmt: (v: number) => string;
  color: string;
  anchor: [number, number, number];
  path: [number, number, number][];
  face: "left" | "right" | "top";
  gap?: [number, number, number];
  spark: number[];
}

const TAG_DEFS: TagDef[] = [
  {
    t: cues.callouts[0], tOut: 7.62, label: "清洁能源", en: "ENERGY", value: 98.6, unit: "%",
    fmt: (v) => v.toFixed(1), color: "#4CC795",
    anchor: [2.5, 2.3, -5.4], path: [[0, 0.5, 0], [0, 0, -1.8]], face: "left",
    spark: [0.12, 0.22, 0.18, 0.36, 0.33, 0.52, 0.5, 0.7, 0.78, 0.96],
  },
  {
    t: cues.callouts[1], tOut: 7.66, label: "平均通勤", en: "COMMUTE", value: 12, unit: "min",
    fmt: (v) => Math.round(v).toString(), color: "#FF8E74",
    anchor: [-3.5, 0.1, 3.5], path: [[0, 1.9, 0], [-1.64, 0, 0]], face: "right",
    spark: [0.92, 0.84, 0.88, 0.66, 0.7, 0.5, 0.46, 0.3, 0.26, 0.14],
  },
  {
    t: cues.callouts[2], tOut: 7.7, label: "数据吞吐", en: "DATA", value: 1.28, unit: "PB/s",
    fmt: (v) => v.toFixed(2), color: "#2FC9D6",
    anchor: [2.0, 3.75, -2.0], path: [[0, 0.46, 0], [6.51, 0, 0]], face: "left",
    gap: [2.5, 0, -5.5],
    spark: [0.1, 0.3, 0.2, 0.44, 0.38, 0.62, 0.55, 0.8, 0.72, 0.98],
  },
];

// Literal SSR matrices from ui.js (rotate * skewX * scaleY(0.86602)):
// CSS rotate(a) * skewX(b) * scaleY(0.86602):
//   M_rot(a) = [cos a, sin a, -sin a, cos a]
//   M_skewX(b) = [1, 0, tan b, 1]
//   M_sy(sy) = [1, 0, 0, sy]
// Right face: a=-30°, b=-30° -> [0.866025, -0.5, 0, 1]
// Left face:  a=+30°, b=+30° -> [0.866025, +0.5, 0, 1]
// Top face:   a=-30°, b=+30° -> [0.866025, -0.5, 0.866025, 0.5]
function applySSR(ctx: any, face: "left" | "right" | "top"): void {
  const c30 = 0.8660254;
  if (face === "right") ctx.transform(c30, -0.5, 0, 1, 0, 0);
  else if (face === "left") ctx.transform(c30, 0.5, 0, 1, 0, 0);
  else ctx.transform(c30, -0.5, c30, 0.5, 0, 0);
}

export function drawCalloutTags(ctx: any, cam: IsoCam, T: number): void {
  const S = 0.8165 * PX_PER_UNIT * cam.zoom * 0.01;
  const visible: { ay: number; d: TagDef; tau: number; out: number; S2: [number, number][] }[] = [];

  for (const d of TAG_DEFS) {
    const tau = T - d.t;
    const out = A.easeInCubic(A.inv(d.tOut, d.tOut + 0.22, T));
    if (tau <= -0.2 || out >= 1) continue;
    const P: [number, number, number][] = [[d.anchor[0], d.anchor[1] + cam.islandY, d.anchor[2]]];
    for (const s of d.path) {
      const prev = P[P.length - 1];
      P.push([prev[0] + s[0], prev[1] + s[1], prev[2] + s[2]]);
    }
    const S2 = P.map((p) => project(cam, p[0], p[1], p[2]));
    visible.push({ ay: S2[0][1], d, tau, out, S2 });
  }

  visible.sort((a, b) => a.ay - b.ay);

  for (const item of visible) {
    const { d, tau, out, S2 } = item;
    const [ax, ay] = S2[0];
    const rel = S2.map(([x, y]): [number, number] => [x - ax, y - ay]);
    const seg: number[] = [];
    let L = 0;
    for (let i = 1; i < rel.length; i++) {
      const l = Math.hypot(rel[i][0] - rel[i - 1][0], rel[i][1] - rel[i - 1][1]);
      seg.push(l);
      L += l;
    }

    const lu = A.easeOutCubic(A.inv(-0.2, 0.0, tau)) * (1 - out);
    let rem = lu * L;
    const pts: [number, number][] = [rel[0]];
    for (let i = 1; i < rel.length && rem > 0; i++) {
      const f = Math.min(1, rem / Math.max(1e-5, seg[i - 1]));
      pts.push([
        rel[i - 1][0] + (rel[i][0] - rel[i - 1][0]) * f,
        rel[i - 1][1] + (rel[i][1] - rel[i - 1][1]) * f,
      ]);
      rem -= seg[i - 1];
    }

    ctx.save();
    ctx.translate(ax, ay);

    // 1. Leader polyline (with hidden-line break for DATA behind T80 mast)
    if (pts.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (d.gap && rel.length > 2) {
        const gx = project(cam, d.gap[0], d.gap[1] + cam.islandY, d.gap[2])[0] - ax;
        const f = (gx - rel[1][0]) / (rel[2][0] - rel[1][0]);
        if (f > 0 && f < 1) {
          const at = seg[0] + f * seg[1];
          ctx.setLineDash([Math.max(1, at - 9), 18, 99999]);
        }
      }
      ctx.strokeStyle = "rgba(44, 41, 96, 0.62)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }

    // 2. Knee dot
    if (lu * L > seg[0] + 1) {
      ctx.beginPath();
      ctx.arc(rel[1][0], rel[1][1], 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = "rgba(44, 41, 96, 0.62)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 3. Pulsing top-face ground ring + anchor dot
    const rp = (((tau + 0.2) * 1.2) % 1 + 1) % 1;
    const rs = (0.4 + rp * 1.1) * S * 1.6;
    ctx.save();
    ctx.scale(rs, rs);
    applySSR(ctx, "top");
    ctx.globalAlpha = (1 - rp) * 0.9 * (1 - out);
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    const dp = Math.max(0, A.spring(tau + 0.2, 24, 0.5, 10)) * (1 - out);
    if (dp > 0.01) {
      ctx.save();
      ctx.scale(dp * S * 1.4, dp * S * 1.4);
      applySSR(ctx, "top");
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = d.color;
      ctx.fill();
      ctx.restore();
    }

    // 4. Unfolding SSR isometric card
    const [lx, ly] = rel[rel.length - 1];
    const cu = Math.max(0, A.spring(tau, 20, 0.55, 8)) * (1 - out);
    if (cu > 0.005) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(S, S);
      applySSR(ctx, d.face);
      ctx.translate(0, -CH);
      ctx.scale(Math.max(cu, 0.001), 1);

      // Card drop shadow
      ctx.beginPath();
      ctx.roundRect(4, 10, CW - 8, CH, 16);
      ctx.fillStyle = "rgba(44, 41, 96, 0.12)";
      ctx.fill();

      // Card body clipped to rounded rect
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, CW, CH, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.965)";
      ctx.fill();
      ctx.strokeStyle = "rgba(44, 41, 96, 0.09)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.clip();

      // Left color bar
      ctx.fillStyle = d.color;
      ctx.fillRect(0, 0, 10, CH);

      // Chinese label + EN mono subtitle
      ctx.fillStyle = "#2C2960";
      ctx.font = '700 28px "Microsoft YaHei"';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(d.label, 32, 24);

      ctx.fillStyle = "#6B64B8";
      ctx.font = '700 22px "Consolas", "Segoe UI", sans-serif';
      ctx.fillText(d.en, 33, 62);

      // Counting value + unit
      const cnt = A.easeOutCubic(A.inv(0.04, 0.46, tau));
      const valStr = d.fmt(d.value * cnt);
      ctx.fillStyle = "#2C2960";
      ctx.font = '900 72px "Arial Black", "Segoe UI", sans-serif';
      ctx.textBaseline = "alphabetic";
      ctx.fillText(valStr, 28, 178);
      const vw = ctx.measureText(valStr).width;
      ctx.fillStyle = "rgba(44, 41, 96, 0.66)";
      ctx.font = '700 30px "Consolas", "Segoe UI", sans-serif';
      ctx.fillText(d.unit, 28 + vw + 10, 176);

      // Spark bars
      const n = d.spark.length;
      const slot = SPW / n;
      ctx.beginPath();
      ctx.moveTo(SPX, SPY + SPH + 1);
      ctx.lineTo(SPX + SPW, SPY + SPH + 1);
      ctx.strokeStyle = "rgba(44, 41, 96, 0.16)";
      ctx.lineWidth = 2;
      ctx.stroke();

      for (let i = 0; i < n; i++) {
        const g = A.easeOutBack(A.inv(0.06 + i * 0.035, 0.28 + i * 0.035, tau), 1.6);
        const hh = Math.max(0, bh(d.spark[i]) * g);
        if (hh < 0.5) continue;
        ctx.save();
        ctx.globalAlpha = i === n - 1 ? 1 : 0.24 + (0.36 * i) / (n - 1);
        ctx.beginPath();
        ctx.roundRect(SPX + i * slot + 2, SPY + SPH - hh, slot - 5, hh, 2.5);
        ctx.fillStyle = d.color;
        ctx.fill();
        ctx.restore();
      }

      // End dot + expanding halo
      const ex = SPX + (n - 1 + 0.5) * slot - 0.5;
      const ey = SPY + SPH - bh(d.spark[n - 1]) - 11;
      const hp = A.inv(0.62, 1.22, tau);
      if (hp > 0 && hp < 1) {
        ctx.save();
        ctx.globalAlpha = (1 - hp) * 0.8;
        ctx.beginPath();
        ctx.arc(ex, ey, 7 * (1 + hp * 1.8), 0, Math.PI * 2);
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      const es = Math.max(0, A.spring(tau - 0.6, 26, 0.45, 10));
      if (es > 0.02) {
        ctx.beginPath();
        ctx.arc(ex, ey, 6.5 * es, 0, Math.PI * 2);
        ctx.fillStyle = d.color;
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      ctx.restore();
      ctx.restore();
    }

    ctx.restore();
  }
}
