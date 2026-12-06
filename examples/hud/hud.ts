// Canvas2D FUI layer for 22-hud (KESTREL-9 · TARGET ACQUIRED)
// Faithful 1:1 port of 22-hud/js/hud.js — pure function of t and hologram state S.
// Everything is inked in the cyan family; the GPU LayerEffect re-inks it to alert orange
// with a radial shockwave while decoding keep-cyan (KC) elements back to cool cyan.
import K from "./cues.json";
import {
  W,
  H,
  CX,
  CY,
  DEG,
  LOCK,
  clamp,
  lerp,
  prog,
  E,
  hash,
  roll,
  typed,
  frameOf,
} from "./util";
import { H0, type HoloState } from "./holo";

const CITY_KM: Record<string, number> = {
  YTY: 235,
  YNZ: 267,
  JHA: 296,
  HYN: 286,
  WNZ: 366,
};

const CYA = "#00E5FF";
const DIM = "#0B7C8C";
const DEEP = "#0E3A42";
const HOT = "#E8FEFF";
const RED = "#FF2A1F";
const INK = "#020A0D";

// Crisp Windows fonts with full CJK coverage (Microsoft YaHei)
const MONO = 'Consolas, "Cascadia Mono", monospace';
const RAJ = 'Bahnschrift, "Segoe UI", sans-serif';
const CHK = 'Bahnschrift, Arial, sans-serif';
const HOS = '"Microsoft YaHei", SimHei, sans-serif';

const SS = 1.26;
const CW = 300;
const DV0 = LOCK + 1 / 30;
const DV1 = 7.1;

export const zAt = (t: number) => E.outC(prog(t, LOCK, 1.45));
export const magAt = (t: number) => H0 / Math.exp(lerp(Math.log(H0), Math.log(0.3), zAt(t)));
export const SURGE = (t: number) => {
  const d = t - LOCK;
  if (d <= 0) return 0;
  const u = d / 0.3;
  return u * Math.exp(1 - u);
};
export const DIVE = (t: number) => {
  if (t < DV0 - 0.02 || t >= DV1 - 1e-4) return 0;
  const u = clamp((t - DV0 + 0.02) / (DV1 - DV0 + 0.02));
  return 0.8 * E.outC(u) + 0.2 * u;
};
export const PUSH = (t: number) =>
  (t >= DV1 ? 0.02 * Math.exp(-(t - DV1) * 9) : 0) + 0.015 * prog(t, 8.4, 1.6);

const sstep = (a: number, b: number, x: number) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

function tier(t: number, keys: [number, number][]): number {
  let v = keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    v = lerp(v, keys[i][1], sstep(keys[i][0] - 0.12, keys[i][0] + 0.12, t));
  }
  return v;
}

const MKC: Record<string, string> = {
  [CYA]: "#007EFF",
  [DIM]: "#0B448C",
  [DEEP]: "#0E2042",
  [HOT]: "#E88CFF",
};

const F = (t: number) => frameOf(t);
function flick(t: number, t0: number): number {
  if (t < t0) return 0;
  const f = F(t) - F(t0);
  return f >= 4 ? 1 : [0.7, 0.1, 1.0, 0.45][f];
}
const blink = (t: number, hz: number, t0 = 0) => Math.floor((t - t0) * hz * 2) % 2 === 0;
const pad = (v: number, n: number, d: number) => {
  const s = Math.abs(v).toFixed(d);
  const [i, f] = s.split(".");
  return (v < 0 ? "-" : "") + i.padStart(n, "0") + (d ? "." + f : "");
};

const GL = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789#%&/<>";
function scramble(t: number, t0: number, s: string, id: number, n = 5): string {
  const adjT0 = F(t0) === F(LOCK) ? LOCK + 1 / 30 : t0;
  const f = F(t) - F(adjT0);
  if (f < 0) return "";
  if (f >= n) return s;
  let o = "";
  for (let i = 0; i < s.length; i++) {
    o +=
      s[i] === " "
        ? " "
        : hash(id, i, f) < f / n
          ? s[i]
          : GL[Math.floor(hash(id, i, f, 9) * GL.length)];
  }
  return o;
}

const SEGS: [number, number, boolean][] = (() => {
  const r: [number, number, boolean][] = [];
  let a = 0;
  let i = 0;
  while (a < 360 && i < 40) {
    const len = 4 + hash(3, i) * 30;
    const gap = 3 + hash(4, i) * 10;
    r.push([a, Math.min(a + len, 360), hash(5, i) > 0.7]);
    a += len + gap;
    i++;
  }
  return r;
})();

function SPIN(t: number): number {
  const a = 4.9;
  const b = 6.33;
  const A = 55;
  const v = (3 * A) / (b - a);
  if (t < a) return 0;
  if (t < b) return A * Math.pow((t - a) / (b - a), 3);
  return A + (v * (1 - Math.exp(-(t - b) * 9))) / 9;
}

const LOG: [string, string][] = [
  ["OPTIC CORE v4.2.1", "OK"],
  ["CRYO FPA 4096² · 77K", "OK"],
  ["GYRO ALIGN Δ0.0003°", "OK"],
  ["ORBIT LEO 512 KM", "OK"],
  ["UPLINK QKD-7 9.6G", "OK"],
  ["SIG DB 14 220 PROF", "OK"],
];

const CND_LIST: [string, string, string, number][] = [
  ["CND-01", "BKK", "13°45′N 100°30′E", 0.231],
  ["CND-02", "URC", "43°48′N 087°36′E", 0.418],
  ["CND-03", "SHA", "31°14′N 121°29′E", 0.997],
];

interface TextOpts {
  f?: string;
  w?: number;
  s?: number;
  ls?: number;
  al?: "left" | "center" | "right";
  bl?: string;
  c?: string;
  a?: number;
}

export function drawHUD(ctx: any, t: number, S: HoloState) {
  let GA = 1;
  let KC = false;
  let LBLA = 1;
  let TXA = 1;

  const kc = (c: string) => (KC && MKC[c]) || c;
  const st = (c = CYA, w = 1, a = 1) => {
    ctx.strokeStyle = kc(c);
    ctx.lineWidth = w;
    ctx.globalAlpha = clamp(a) * GA;
  };
  const fl = (c = CYA, a = 1) => {
    ctx.fillStyle = kc(c);
    ctx.globalAlpha = clamp(a) * GA;
  };

  function T(s: string, x: number, y: number, o: TextOpts = {}): number {
    if (!s) return 0;
    const ls = o.ls ?? 0;
    ctx.font = `${o.w ?? 500} ${o.s ?? 13}px ${o.f ?? MONO}`;
    ctx.letterSpacing = `${ls}px`;
    ctx.textAlign = o.al ?? "left";
    ctx.textBaseline = o.bl ?? "alphabetic";
    ctx.fillStyle = kc(o.c ?? CYA);
    ctx.globalAlpha = clamp(o.a ?? 1) * GA * TXA;
    const xx = o.al === "right" ? x + ls : o.al === "center" ? x + ls / 2 : x;
    ctx.fillText(s, xx, y);
    return ctx.measureText(s).width - ls;
  }

  const TW = (s: string, o: TextOpts = {}): number => {
    ctx.font = `${o.w ?? 500} ${o.s ?? 13}px ${o.f ?? MONO}`;
    ctx.letterSpacing = `${o.ls ?? 0}px`;
    return ctx.measureText(s).width - (o.ls ?? 0);
  };

  function L(x0: number, y0: number, x1: number, y1: number, p = 1) {
    if (p <= 0) return;
    const cp = Math.min(p, 1);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (x1 - x0) * cp, y0 + (y1 - y0) * cp);
    ctx.stroke();
  }

  function ARC(x: number, y: number, r: number, a0: number, a1: number, p = 1) {
    if (p <= 0.0005 || r <= 0) return;
    ctx.beginPath();
    ctx.arc(x, y, r, a0, a0 + (a1 - a0) * Math.min(p, 1));
    ctx.stroke();
  }

  function brackets(
    x: number,
    y: number,
    hs: number,
    arm: number,
    lw: number,
    a: number,
    c = CYA
  ) {
    st(c, lw, a);
    ctx.lineCap = "square";
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const bx = x + sx * hs;
      const by = y + sy * hs;
      ctx.beginPath();
      ctx.moveTo(bx, by - sy * arm);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx - sx * arm, by);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  function panel(
    t0: number,
    x: number,
    y: number,
    w: number,
    h: number,
    idx: string,
    label: string,
    cn: string
  ): number {
    const p = E.outC(prog(t, t0, 0.5));
    if (p <= 0) return 0;
    const a = flick(t, t0);
    T(idx, x, y, { s: 13, c: DIM, a, w: 500 });
    T(scramble(t, t0, label, x + y), x + 24, y, { f: RAJ, w: 600, s: 14, ls: 2.2, a });
    T(cn, x + w, y, {
      f: HOS,
      w: 400,
      s: 14,
      ls: 1.5,
      c: DIM,
      al: "right",
      a: a * E.outC(prog(t, t0 + 0.12, 0.3)),
    });
    st(CYA, 1, 0.85);
    L(x, y + 9.5, x + w, y + 9.5, p);
    fl(CYA, 1);
    ctx.fillRect(x, y + 8, 18 * p, 3);
    st(DIM, 1, 0.8);
    L(x + 0.5, y + 16, x + 0.5, y + h, E.outC(prog(t, t0 + 0.1, 0.5)));
    const q = E.outC(prog(t, t0 + 0.3, 0.3));
    if (q > 0) {
      st(DIM, 1, 0.9 * q);
      L(x + 0.5, y + h + 0.5, x + 12, y + h + 0.5);
      L(x + w - 12, y + h + 0.5, x + w, y + h + 0.5);
      L(x + w - 0.5, y + h - 12, x + w - 0.5, y + h + 0.5);
      fl(DIM, q);
      for (let i = 0; i < 3; i++) ctx.fillRect(x + w - 6 - i * 7, y + 14, 4, 4);
    }
    return a;
  }

  // ---------- 1) Frame corners & registration marks ----------
  function frameCorners() {
    const p = E.outE(prog(t, 0.03, 0.2));
    if (p <= 0) return;
    st(CYA, 1.5, 0.9);
    const m = 40;
    const a = 34 * p;
    for (const [x, y, sx, sy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [W - m, H - m, -1, -1],
      [m, H - m, 1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * a);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * a, y);
      ctx.stroke();
    }
    st(DIM, 1, p);
    L(CX - 10, m + 0.5, CX + 10, m + 0.5);
    L(CX - 10, H - m - 0.5, CX + 10, H - m - 0.5);
    L(m + 0.5, CY - 10, m + 0.5, CY + 10);
    L(W - m - 0.5, CY - 10, W - m - 0.5, CY + 10);
  }

  // ---------- 2) Top bar ----------
  function topBar() {
    const a = flick(t, 0.14);
    if (!a) return;
    const y = 76;
    st(CYA, 1.5, a);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const an = ((i * 60 + 30) * Math.PI) / 180;
      const px = 108 + 11 * Math.cos(an);
      const py = y - 7 + 11 * Math.sin(an);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    L(103, y - 1, 113, y - 13);

    const w1 = T("KESTREL-9", 128, y, { f: CHK, w: 700, s: 21, ls: 3.0, a });
    T("隼眼-9 · 轨道光学系统", 128 + w1 + 16, y - 1, {
      f: HOS,
      w: 500,
      s: 14,
      ls: 1.8,
      c: DIM,
      a,
    });

    const p = E.inOutC(prog(t, 0.2, 0.7));
    st(DIM, 1, 0.7);
    L(CX - 190, 100.5, 96, 100.5, p);
    L(CX + 190, 100.5, W - 96, 100.5, p);

    let mode = "BOOT SEQUENCE";
    let cn = "系统自检";
    let hot = false;
    if (t >= K.data_live) {
      mode = "SEARCH";
      cn = "扫描中";
    }
    if (t >= K.signal_detected) {
      mode = "SIGNAL DETECTED";
      cn = "信号捕获";
      hot = true;
    }
    if (t >= LOCK) {
      mode = "TARGET LOCKED";
      cn = "目标锁定";
    }

    const bw = 360;
    const bx = CX - bw / 2;
    const by = 56;
    st(CYA, 1, a * 0.9);
    ctx.beginPath();
    ctx.moveTo(bx + 10, by + 0.5);
    ctx.lineTo(bx + bw - 10, by + 0.5);
    ctx.lineTo(bx + bw, by + 16);
    ctx.lineTo(bx + bw - 10, by + 31.5);
    ctx.lineTo(bx + 10, by + 31.5);
    ctx.lineTo(bx, by + 16);
    ctx.closePath();
    ctx.stroke();
    if (t >= LOCK) {
      fl(CYA, 0.22 + 0.12 * Math.exp(-((t - LOCK) % 0.5) * 8));
      ctx.fill();
    }

    const on = !hot || t >= LOCK || blink(t, 4, K.signal_detected);
    const ch = [K.data_live, K.signal_detected, LOCK].filter((c) => t >= c).pop() ?? 0.14;
    const ms = ch === LOCK ? mode : scramble(t, ch, mode, 77 + Math.floor(ch * 10));
    const mw = TW(ms, { f: RAJ, w: 700, s: 17, ls: 2.5 });
    const cw = TW(cn, { f: HOS, w: 500, s: 15, ls: 2.5 });
    const x0 = CX - (mw + 14 + cw) / 2;
    if (on) {
      T(ms, x0, by + 22, { f: RAJ, w: 700, s: 17, ls: 2.5, a, c: t >= LOCK ? HOT : CYA });
      T(cn, x0 + mw + 14, by + 21, {
        f: HOS,
        w: 500,
        s: 15,
        ls: 2.5,
        a,
        c: t >= LOCK ? HOT : CYA,
      });
    }

    const tt = 3 * 3600 + 14 * 60 + 52 + t;
    const hh = Math.floor(tt / 3600);
    const mm = Math.floor(tt / 60) % 60;
    const ss = Math.floor(tt) % 60;
    const ff = F(t) % 30;
    const clk = `UTC ${pad(hh, 2, 0)}:${pad(mm, 2, 0)}:${pad(ss, 2, 0)}.${pad(ff, 2, 0)}`;
    T(clk, W - 96, y, { s: 15, w: 500, al: "right", a, ls: 1 });
    T(`F ${pad(F(t), 4, 0)} · 30P`, W - 96, y - 22, { s: 13, c: DIM, al: "right", a, ls: 1 });
    const rx = W - 96 - TW(clk, { s: 15, w: 500, ls: 1 }) - 58;
    if (blink(t, 1)) {
      fl(RED, a);
      ctx.beginPath();
      ctx.arc(rx, y - 5, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    T("REC", rx + 12, y, { f: RAJ, w: 700, s: 14, ls: 2, c: DIM, a });
  }

  // ---------- 3) Central Tactical Scope ----------
  function scope() {
    const dv = DIVE(t);
    const k = SS * (1 + 0.62 * dv + PUSH(t));
    LBLA = 1 - sstep(0.06, 0.3, dv);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(k, k);
    ctx.translate(-CX, -CY);
    TXA = LBLA;
    scopeInner();
    TXA = 1;
    ctx.restore();
  }

  function scopeInner() {
    // Crosshair
    const pc = E.outE(prog(t, 0.04, 0.22));
    if (pc > 0) {
      st(HOT, 1.5, 0.95);
      const g = 16;
      const l = 44;
      L(CX - g, CY + 0.5, CX - g - (l - g) * pc, CY + 0.5);
      L(CX + g, CY + 0.5, CX + g + (l - g) * pc, CY + 0.5);
      L(CX + 0.5, CY - g, CX + 0.5, CY - g - (l - g) * pc);
      L(CX + 0.5, CY + g, CX + 0.5, CY + g + (l - g) * pc);
      fl(HOT, pc);
      ctx.fillRect(CX - 1, CY - 1, 3, 3);
      st(CYA, 1, 0.22 * pc);
      L(CX - 60, CY + 0.5, CX - 232, CY + 0.5, pc);
      L(CX + 60, CY + 0.5, CX + 232, CY + 0.5, pc);
      L(CX + 0.5, CY - 60, CX + 0.5, CY - 232, pc);
      L(CX + 0.5, CY + 60, CX + 0.5, CY + 232, pc);
    }

    // Boot hook: range ping + calibration rulers (0.12 -> 0.85s)
    const b0 = K.boot.frame;
    if (t >= b0 && t < 0.85) {
      const tq = F(t) / 30 + 1e-4;
      for (let e = 0; e < 4; e++) {
        const kp = prog(tq - e / 30, b0, K.boot.ring_outer - b0);
        if (kp <= 0 || kp >= 1) continue;
        const rr = Math.max(2, 318 * E.outC(kp));
        const fa = Math.pow(1 - kp, 0.4) * [1, 0.42, 0.22, 0.1][e];
        if (!e) {
          st(CYA, 6, 0.4 * fa);
          ARC(CX, CY, rr, 0, Math.PI * 2);
        }
        st(HOT, e ? 1 : 1.6, fa);
        ARC(CX, CY, rr, 0, Math.PI * 2);
      }
      if (t >= K.boot.ring_outer) {
        const d = t - K.boot.ring_outer;
        st(HOT, 1.5, 0.55 * Math.exp(-d * 6));
        ARC(CX, CY, 318, 0, Math.PI * 2);
        st(CYA, 8, 0.12 * Math.exp(-d * 9));
        ARC(CX, CY, 318, 0, Math.PI * 2);
      }
      const ks = E.outE(prog(t, b0, 0.34));
      const fade = 1 - E.inOutC(prog(t, 0.45, 0.38));
      const RX = 860 * ks;
      const RY = 440 * ks;
      st(CYA, 1, 0.8 * fade);
      L(CX - 240, CY + 0.5, CX - 240 - (RX - 240), CY + 0.5, ks > 0.28 ? 1 : 0);
      L(CX + 240, CY + 0.5, CX + RX, CY + 0.5, ks > 0.28 ? 1 : 0);
      L(CX + 0.5, CY - 240, CX + 0.5, CY - Math.max(240, RY));
      L(CX + 0.5, CY + 240, CX + 0.5, CY + Math.max(240, RY));
      for (let d = 400; d <= RX; d += 20) {
        const big = d % 100 === 0;
        st(big ? CYA : DIM, 1, (big ? 0.95 : 0.75) * fade);
        for (const sx of [-1, 1]) {
          L(CX + sx * d + 0.5, CY + 3, CX + sx * d + 0.5, CY + 3 + (big ? 9 : 4));
          if (d % 200 === 0) {
            T(String(d), CX + sx * d, CY + 26, {
              f: RAJ,
              w: 600,
              s: 12,
              ls: 1,
              al: "center",
              c: CYA,
              a: 0.9 * fade,
            });
          }
        }
      }
      for (let d = 300; d <= RY; d += 20) {
        const big = d % 100 === 0;
        st(big ? CYA : DIM, 1, (big ? 0.7 : 0.55) * fade);
        for (const sy of [-1, 1]) {
          L(CX + 3, CY + sy * d + 0.5, CX + 3 + (big ? 9 : 4), CY + sy * d + 0.5);
        }
      }
      const ha = fade * Math.sqrt(Math.max(0, 1 - ks));
      fl(HOT, ha);
      if (RX > 240) {
        ctx.fillRect(CX + RX - 16, CY - 1, 16, 3);
        ctx.fillRect(CX - RX, CY - 1, 16, 3);
      }
      if (RY > 240) {
        ctx.fillRect(CX - 1, CY - RY, 3, 16);
        ctx.fillRect(CX - 1, CY + RY - 16, 3, 16);
      }
    }

    // Outer ring R=318 (4 arcs) + cardinal notches
    const p1 = E.outC(prog(t, K.boot.ring_outer, 0.5));
    const rot = (t * 2.2 + 0.35 * SPIN(t)) * DEG;
    st(CYA, 1.25, 0.95);
    for (let q = 0; q < 4; q++) {
      const a0 = rot + (q * 90 + 5) * DEG;
      const a1 = rot + (q * 90 + 85) * DEG;
      ARC(CX, CY, 318, a0, a1, p1);
    }
    if (p1 > 0.5) {
      st(CYA, 2, (p1 - 0.5) * 2);
      for (let q = 0; q < 4; q++) {
        const an = rot + (q * Math.PI) / 2;
        L(
          CX + Math.cos(an) * 312,
          CY + Math.sin(an) * 312,
          CX + Math.cos(an) * 326,
          CY + Math.sin(an) * 326
        );
      }
    }

    // Tick ring r=300 + bearing labels r=344
    const p2 = prog(t, K.boot.ring_ticks, 0.5);
    if (p2 > 0) {
      for (let i = 0; i < 120; i++) {
        const k = i / 120;
        if (k > p2) break;
        const an = (i * 3 - 90) * DEG;
        const big = i % 10 === 0;
        const mid = i % 5 === 0;
        const len = big ? 14 : mid ? 9 : 5;
        st(big ? CYA : DIM, big ? 1.5 : 1, big ? 1 : 0.9);
        L(
          CX + Math.cos(an) * 300,
          CY + Math.sin(an) * 300,
          CX + Math.cos(an) * (300 - len),
          CY + Math.sin(an) * (300 - len)
        );
        if (big && i !== 60 && i !== 0) {
          T(pad(i * 3, 3, 0), CX + Math.cos(an) * 344, CY + Math.sin(an) * 344 + 4, {
            f: RAJ,
            w: 600,
            s: 12,
            ls: 1,
            al: "center",
            c: DIM,
            a: flick(t, K.boot.ring_ticks + k * 0.5) * LBLA,
          });
        }
      }
    }

    // Segmented ring r=276, dashed ring r=258, halo ring r=232
    const p3 = E.outC(prog(t, K.boot.ring_inner, 0.6));
    if (p3 > 0) {
      const r2 =
        -(
          t * 7 +
          20 * E.outQ(prog(t, K.signal_detected, 0.8)) +
          SPIN(t) +
          45 * E.outQ(prog(t, LOCK, 0.9))
        ) * DEG;
      for (const [a0, a1, b] of SEGS) {
        if (a0 / 360 > p3) continue;
        st(b ? CYA : DIM, b ? 3 : 2.2, b ? 0.95 : 0.85);
        ARC(CX, CY, 276, r2 + a0 * DEG, r2 + Math.min(a1, 360 * p3) * DEG);
      }
      ctx.setLineDash([2, 7]);
      ctx.lineDashOffset = -t * 30;
      st(CYA, 1, 0.55 * p3);
      ARC(CX, CY, 258, 0, Math.PI * 2 * p3);
      ctx.setLineDash([]);
      st(CYA, 1, 0.28 * p3);
      ARC(CX, CY, 232, -Math.PI / 2, Math.PI * 1.5, p3);
    }

    // Main-scope conic phosphor radar sweep (2.4 -> 4.6s)
    const sw =
      sstep(K.sweep[0], K.sweep[0] + 0.25, t) * (1 - sstep(K.sweep[1] - 0.25, K.sweep[1], t));
    if (sw > 0) {
      const a = (K.radar_theta0_deg + 180 * (t - K.radar_start) - 90) * DEG;
      const tr = 0.6 * Math.PI;
      const f = tr / (2 * Math.PI);
      const g = ctx.createConicGradient(a - tr, CX, CY);
      g.addColorStop(0, "rgba(0,229,255,0)");
      g.addColorStop(f * 0.5, "rgba(0,229,255,0.06)");
      g.addColorStop(f * 0.86, "rgba(0,229,255,0.16)");
      g.addColorStop(f, "rgba(0,229,255,0.38)");
      g.addColorStop(f + 0.0008, "rgba(0,229,255,0)");
      g.addColorStop(1, "rgba(0,229,255,0)");
      ctx.globalAlpha = sw * GA;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(CX, CY, 298, 0, Math.PI * 2);
      ctx.fill();
      st(HOT, 1.6, 0.95 * sw);
      L(CX + Math.cos(a) * 20, CY + Math.sin(a) * 20, CX + Math.cos(a) * 298, CY + Math.sin(a) * 298);
      st(CYA, 5, 0.18 * sw);
      L(CX + Math.cos(a) * 20, CY + Math.sin(a) * 20, CX + Math.cos(a) * 298, CY + Math.sin(a) * 298);
    }

    // Sweep highlight on SIGNAL DETECTED
    if (t >= K.signal_detected && t < K.signal_detected + 0.6) {
      const k = E.outC(prog(t, K.signal_detected, 0.55));
      const an = -Math.PI / 2 + k * Math.PI * 2;
      st(HOT, 3, 1 - k * 0.6);
      ARC(CX, CY, 318, an - 0.5, an);
    }

    // Scope corner readouts
    const pa = flick(t, 1.0);
    if (!pa) return;
    const mag = magAt(F(t) / 30 + 1e-4);
    const rd: [number, number, "left" | "right", string, string][] = [
      [CX - 262, CY - 262, "right", "MAG", `×${mag.toFixed(1).padStart(4, " ")}`],
      [CX + 262, CY - 262, "left", "FOV", `${(12.4 / mag).toFixed(2)}°`],
      [CX - 262, CY + 272, "right", "HDG", `${pad(((S.lonC ?? 0) + 360) % 360, 3, 2)}°`],
      [CX + 262, CY + 272, "left", "TLT", `${pad(S.tiltDeg ?? 0, 2, 2)}°`],
    ];
    for (const [x, y, al, lab, v] of rd) {
      const lw = TW(lab + " ", { f: RAJ, w: 600, s: 12, ls: 2 });
      if (al === "right") {
        T(v, x, y, { s: 14, w: 600, al: "right", a: pa });
        T(lab, x - TW(v, { s: 14, w: 600 }) - 10, y, {
          f: RAJ,
          w: 600,
          s: 12,
          ls: 2,
          c: DIM,
          al: "right",
          a: pa,
        });
      } else {
        T(lab, x, y, { f: RAJ, w: 600, s: 12, ls: 2, c: DIM, a: pa });
        T(v, x + lw + 4, y, { s: 14, a: pa });
      }
    }
  }

  // ---------- 4) Left Column (x=96, w=300) ----------
  function leftCol(defocusA: number) {
    const x = 96;
    const w = CW;

    // 01 SYS BOOT
    GA = tier(t, [[0, 1], [2.6, 0.55], [4.4, 1], [5.1, 0.5], [6.45, 1], [7.3, 0.5]]) * defocusA;
    if (panel(0.36, x, 128, w, 250, "01", "SYS BOOT", "系统自检")) {
      const lt = [0.4, 0.66, 0.92, 1.18, 1.44, 1.7];
      const y = 164;
      const lh = 24;
      LOG.forEach(([s, ok], i) => {
        const ty = typed(t, lt[i], s, 110);
        if (!ty) return;
        T(">", x + 8, y + i * lh, { s: 14, c: DIM });
        T(ty, x + 24, y + i * lh, { s: 14, w: 400, c: CYA, a: 0.95 });
        const done = lt[i] + s.length / 110;
        if (t >= done) {
          const lw = TW(s, { s: 14, w: 400 });
          ctx.setLineDash([1, 4]);
          st(DIM, 1, 0.7);
          L(x + 30 + lw, y + i * lh - 4, x + w - 42, y + i * lh - 4);
          ctx.setLineDash([]);
          T(`[${ok}]`, x + w - 4, y + i * lh, {
            s: 14,
            w: 600,
            al: "right",
            a: flick(t, done + 0.03),
          });
        } else {
          T("█", x + 24 + TW(ty, { s: 14, w: 400 }) + 1, y + i * lh, { s: 13, c: CYA });
        }
      });
      const extra: [number, string, string][] = [
        [1.98, "> SEARCH MODE ENGAGED", CYA],
        [K.signal_detected, "! SIGNAL · BRG 041°", HOT],
        [LOCK + 0.1, "■ TGT-03 LOCKED", HOT],
      ];
      extra.forEach(([t0, s, c], j) => {
        const ty = typed(t, t0, s, 120);
        if (!ty) return;
        const yy = y + (6 + j) * lh;
        const last = j === 2 ? true : t < extra[j + 1][0];
        T(ty, x + 8, yy, {
          s: 14,
          w: 600,
          c,
          a: j === 1 && t < LOCK ? (blink(t, 4, t0) ? 1 : 0.55) : 1,
        });
        if (last && blink(t, 2.5)) {
          T("█", x + 8 + TW(ty, { s: 14, w: 600 }) + 3, yy, { s: 13, c: CYA });
        }
      });
    }

    // Hero SLANT RNG / EFF RNG readout (72px)
    GA = 1 * defocusA;
    const ra = flick(t, K.boot.panel_left + 0.25);
    if (ra) {
      const yb = 424;
      const tq = F(t) / 30 + 1e-4;
      const dive = tq >= LOCK;
      const mag = magAt(tq);
      const rng = lerp(1712.6, 1648.3, E.inOutC(prog(tq, K.data_live, 4.0)));
      const val = dive ? rng / mag : rng;
      const lab = dive ? "EFF RNG" : "SLANT RNG";
      const cn = dive ? "等效距离" : "斜距";
      T(scramble(t, dive ? LOCK : K.boot.panel_left + 0.25, lab, 61 + (dive ? 1 : 0), 5), x, yb, {
        f: RAJ,
        w: 700,
        s: 15,
        ls: 3,
        a: ra,
      });
      T(cn, x + w, yb, { f: HOS, w: 500, s: 14, ls: 2, c: DIM, al: "right", a: ra });
      st(CYA, 1, 0.85 * ra);
      L(x, yb + 9.5, x + w, yb + 9.5);
      fl(CYA, ra);
      ctx.fillRect(x, yb + 8, 18, 3);
      const fin = pad(val, 4, 1);
      const s = t < K.data_live ? null : roll(t, K.data_live, fin, 88, 7);
      T(s ?? "----.-", x - 3, yb + 88, {
        f: CHK,
        w: 700,
        s: 68,
        ls: 1,
        c: s ? HOT : DIM,
        a: ra * (s ? 1 : 0.7),
      });
      T("KM", x + w, yb + 88, { f: RAJ, w: 700, s: 20, ls: 2, al: "right", c: CYA, a: ra });
      const zz = dive ? zAt(tq) : 0;
      const litTicks = Math.round(zz * 30);
      for (let i = 0; i < 30; i++) {
        const on = i < litTicks;
        fl(on ? (i === litTicks - 1 ? HOT : CYA) : DEEP, on ? 1 : 0.9);
        ctx.fillRect(x + i * 10, yb + 104, 7, on ? 6 : 4);
      }
      T(`MAG ×${mag.toFixed(1)}`, x, yb + 136, { s: 16, w: 600, c: dive ? HOT : CYA, a: ra });
      T(`FOV ${(12.4 / mag).toFixed(2)}°`, x + w, yb + 136, {
        s: 16,
        w: 500,
        al: "right",
        c: CYA,
        a: ra * 0.85,
      });
    }

    // 02 NAV TELEMETRY
    GA = tier(t, [[0, 1], [3.9, 0.6], [6.45, 0.85], [7.4, 0.4]]) * defocusA;
    if (panel(K.boot.panel_left, x, 612, w, 186, "02", "NAV TELEMETRY", "导航遥测")) {
      const rows: [string, number, number, number, string][] = [
        ["AZM", ((S.lonC ?? 0) + 360) % 360, 3, 2, "°"],
        ["ELV", S.tiltDeg ?? 0, 3, 2, "°"],
        ["ALT", 512.08 + 0.02 * Math.sin(t * 3), 3, 2, "KM"],
        ["VEL", 7.612 + 0.001 * Math.floor(hash(F(t) >> 2, 5) * 4), 1, 3, "KM/S"],
        [
          "SNR",
          t < K.signal_detected
            ? 11.4 + hash(F(t) >> 2, 9) * 0.6
            : lerp(11.4, 41.2, E.outC(prog(t, K.signal_detected, 0.6))),
          2,
          1,
          "dB",
        ],
      ];
      rows.forEach(([lab, v, n, d, u], i) => {
        const yy = 652 + i * 31;
        const t0 = K.data_rolls[i];
        T(lab, x + 8, yy, { f: RAJ, w: 600, s: 14, ls: 2.2, c: DIM });
        const fin = pad(v, n, d);
        const s = roll(t, t0, fin, 30 + i, 3 + (i % 3));
        T(s ?? fin.replace(/[0-9]/g, "-"), x + 156, yy + 1, {
          s: 17,
          w: 500,
          al: "right",
          c: s ? HOT : DIM,
          a: s ? 1 : 0.6,
        });
        T(u, x + 162, yy, { s: 13, c: DIM });
        const m = clamp(0.25 + 0.6 * hash(i, 1) + 0.08 * Math.sin(t * (2 + i) + i));
        const mp = E.outC(prog(t, t0 + 0.1, 0.4));
        st(DEEP, 4, 1);
        L(x + 212, yy - 5, x + w - 6, yy - 5);
        st(CYA, 4, 0.9);
        L(x + 212, yy - 5, x + 212 + (w - 218) * m * mp, yy - 5);
        if (i < 4) {
          st(DEEP, 1, 0.9);
          L(x + 8, yy + 11.5, x + w - 6, yy + 11.5, mp);
        }
      });
    }

    // 03 RDR · MINIMAP (Keep-Cyan duotone!)
    GA = tier(t, [[0, 0.6], [2.4, 0.8], [4.6, 0.35], [7.4, 0.5]]) * defocusA;
    KC = true;
    if (panel(K.boot.panel_left + 0.12, x, 840, w, 160, "03", "RDR · MINIMAP", "雷达")) {
      radar(x + 66, 934, 52, x, w);
    }
    GA = 1;
    KC = false;
  }

  function radar(rx: number, ry: number, R: number, x: number, w: number) {
    const p = E.outC(prog(t, K.boot.panel_left + 0.2, 0.6));
    st(DIM, 1, 0.9);
    for (const k of [1 / 3, 2 / 3, 1]) ARC(rx, ry, R * k, -Math.PI / 2, Math.PI * 1.5, p);
    st(DEEP, 1, 1);
    L(rx - R, ry + 0.5, rx + R, ry + 0.5, p);
    L(rx + 0.5, ry - R, rx + 0.5, ry + R, p);
    for (let i = 0; i < 36; i++) {
      if (i / 36 > p) break;
      const an = (i * 10 - 90) * DEG;
      const l = i % 9 === 0 ? 7 : 3;
      st(i % 9 === 0 ? CYA : DIM, 1, 1);
      L(
        rx + Math.cos(an) * (R + 2),
        ry + Math.sin(an) * (R + 2),
        rx + Math.cos(an) * (R + 2 + l),
        ry + Math.sin(an) * (R + 2 + l)
      );
    }
    const lx = x + w - 4;
    T("CONTACTS", lx, 876, { f: RAJ, w: 600, s: 14, ls: 2, c: DIM, al: "right", a: p });
    if (t < K.radar_start) return;
    const brg = K.radar_theta0_deg + 180 * (t - K.radar_start);
    const a = (brg - 90) * DEG;
    const wedge = 1.1;
    const g = ctx.createConicGradient(a - wedge, rx, ry);
    g.addColorStop(0, "rgba(0,126,255,0)");
    g.addColorStop(wedge / (Math.PI * 2), "rgba(0,126,255,0.34)");
    g.addColorStop(wedge / (Math.PI * 2) + 0.001, "rgba(0,126,255,0)");
    g.addColorStop(1, "rgba(0,126,255,0)");
    ctx.globalAlpha = GA;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, R, 0, Math.PI * 2);
    ctx.fill();
    st(HOT, 1.5, 0.95);
    L(rx, ry, rx + Math.cos(a) * R, ry + Math.sin(a) * R);

    const blips: { brg: number; r: number; sig?: boolean }[] = [...K.radar_blips];
    if (t >= K.signal_detected) blips.push({ brg: 41, r: 0.34, sig: true });
    blips.forEach((b, i) => {
      const since = ((((brg - b.brg) % 360) + 360) % 360) / 180;
      const age =
        t - K.radar_start - ((((b.brg - K.radar_theta0_deg) % 360) + 360) % 360) / 180;
      let I = age >= 0 ? Math.exp(-since * 1.6) : 0;
      if (b.sig) I = Math.max(I, 0.55 + 0.45 * Math.cos((t - K.signal_detected) * 12));
      const ba = (b.brg - 90) * DEG;
      const bx = rx + Math.cos(ba) * R * b.r;
      const by = ry + Math.sin(ba) * R * b.r;
      if (I > 0.02) {
        fl(b.sig ? HOT : CYA, I);
        ctx.fillRect(bx - 2, by - 2, 4, 4);
        if (b.sig) {
          st(HOT, 1.2, 1);
          ctx.strokeRect(bx - 6.5, by - 6.5, 13, 13);
        }
      }
      const yy = 898 + i * 20;
      const seen = age >= 0 || b.sig;
      if (seen) {
        const ft =
          K.radar_start +
          (b.sig
            ? K.signal_detected - K.radar_start
            : ((((b.brg - K.radar_theta0_deg) % 360) + 360) % 360) / 180);
        T(`${b.sig ? "SIG" : "B-" + (i + 1)} ${pad(b.brg, 3, 0)}° ${b.r.toFixed(2)}`, lx, yy, {
          s: 13,
          al: "right",
          c: b.sig ? HOT : I > 0.3 ? CYA : DIM,
          a: flick(t, ft),
        });
      }
    });
  }

  // ---------- 5) Right Column (x=1524, w=300) ----------
  function spark(
    x: number,
    y: number,
    w: number,
    h: number,
    seed: number,
    t0: number,
    lab: string,
    unit: string,
    base: number,
    amp: number
  ) {
    const p = E.inOutC(prog(t, t0, 0.7));
    if (p <= 0) return;
    st(DEEP, 1, 1);
    for (let k = 0; k <= 2; k++) L(x, y + (h * k) / 2 + 0.5, x + w, y + (h * k) / 2 + 0.5);
    const N = 75;
    const win = 3.0;
    const pts: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      if (u > p) break;
      const ts = t - (1 - u) * win;
      const j = Math.floor(ts * 20);
      let v =
        0.45 +
        0.18 * Math.sin(ts * 3.1 + seed) +
        0.12 * Math.sin(ts * 7.7 + seed * 2) +
        0.14 * (hash(seed, j) - 0.5);
      if (ts > K.signal_detected) v += 0.42 * Math.exp(-(ts - K.signal_detected) * 1.2) + 0.12;
      if (ts > LOCK) v = 0.8 + 0.07 * Math.sin(ts * 9 + seed) + 0.05 * (hash(seed, j, 2) - 0.5);
      pts.push([x + u * w, y + h - clamp(v, 0.02, 0.98) * h]);
    }
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    st(CYA, 1.4, 1);
    ctx.stroke();
    ctx.lineTo(pts[pts.length - 1][0], y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    fl(CYA, 0.08);
    ctx.fill();
    const [ex, ey] = pts[pts.length - 1];
    fl(HOT, 1);
    ctx.fillRect(ex - 2, ey - 2, 4, 4);
    const v = base + amp * (1 - (ey - y) / h);
    T(lab, x, y - 9, { f: RAJ, w: 600, s: 14, ls: 2, c: DIM });
    T(`${roll(t, t0, v.toFixed(1), seed, 4) ?? ""} ${unit}`, x + w, y - 9, {
      s: 16,
      w: 600,
      al: "right",
      c: HOT,
    });
  }

  function rightCol(defocusA: number) {
    const x = W - 96 - CW;
    const w = CW;

    // 04 SIGNAL ANALYSIS
    GA = tier(t, [[0, 0.6], [1.2, 1], [2.4, 0.6], [2.9, 1], [4.6, 0.55], [6.45, 1], [7.3, 0.5]]) * defocusA;
    if (panel(K.boot.panel_right, x, 128, w, 214, "04", "SIGNAL ANALYSIS", "信号分析")) {
      spark(x + 6, 182, w - 12, 50, 3, K.sparkline, "SIG PWR", "dBm", -92, 40);
      spark(x + 6, 284, w - 12, 50, 8, K.sparkline + 0.2, "COHERENCE", "%", 0, 100);
    }

    // 05 CANDIDATES
    GA = tier(t, [[0, 0.6], [4.6, 1], [6.9, 0.55]]) * defocusA;
    if (panel(K.boot.panel_right + 0.1, x, 392, w, 236, "05", "CANDIDATES", "候选目标")) {
      CND_LIST.forEach(([id, code, llStr, m], i) => {
        const t0 = K.candidates[i];
        const yy = 434 + i * 66;
        if (t < t0) {
          T(id, x + 8, yy, { s: 14, c: DIM, a: 0.7 });
          T("AWAITING", x + w - 4, yy, { s: 14, c: DIM, al: "right", a: 0.7 });
          st(DEEP, 1, 1);
          L(x + 8, yy + 30.5, x + w - 6, yy + 30.5);
          return;
        }
        const a = flick(t, t0);
        const match = i === 2;
        T(id, x + 8, yy, { s: 14, w: 600, c: match ? HOT : CYA, a });
        T(code, x + 84, yy, { f: RAJ, w: 700, s: 16, ls: 2, a });
        T(llStr, x + 8, yy + 21, { s: 14, w: 400, c: DIM, a });
        const mp = E.outC(prog(t, t0, 0.3));
        const pct = (m * 100 * mp).toFixed(1) + "%";
        const res = t < t0 + 0.28 ? pct : match ? `MATCH ${pct}` : "NO MATCH";
        T(res, x + w - 4, yy, {
          s: 15,
          w: 600,
          al: "right",
          c: match ? HOT : DIM,
          a: match && t < LOCK ? (blink(t, 5) ? 1 : 0.4) : a,
        });
        st(DEEP, 3, 1);
        L(x + 8, yy + 32, x + w - 6, yy + 32);
        st(match ? CYA : DIM, 3, 1);
        L(x + 8, yy + 32, x + 8 + (w - 14) * m * mp, yy + 32);
        if (!match && t > t0 + 0.28) {
          st(DIM, 1, 0.9);
          L(x + 8, yy - 5.5, x + 118, yy - 5.5);
        }
      });
    }

    // 06 SPECTRUM (Keep-Cyan!)
    GA = tier(t, [[0, 0.3], [4.4, 1], [5.0, 0.55], [7.4, 0.45]]) * defocusA;
    KC = true;
    if (panel(K.boot.panel_right + 0.2, x, 676, w, 190, "06", "SPECTRUM", "频谱")) {
      const n = 28;
      const bw = (w - 12) / n;
      const p = E.outC(prog(t, K.boot.panel_right + 0.3, 0.6));
      const pkI = 18;
      for (let i = 0; i < n; i++) {
        const j = Math.floor(t * 15);
        const v0 =
          0.15 +
          0.5 * Math.pow(hash(i, j, 3), 2) +
          0.2 * Math.pow(Math.sin(i * 0.5 + t * 2), 2);
        let v = v0 * p;
        if (t > K.signal_detected && Math.abs(i - pkI) < 3) {
          v = Math.max(v, (0.95 - Math.abs(i - pkI) * 0.22) * (0.85 + 0.15 * hash(i, j)));
        }
        const nseg = Math.round(22 * clamp(v));
        const pk = i === pkI && t > K.signal_detected;
        for (let q = 0; q < nseg; q++) {
          fl(pk ? HOT : q > 15 ? CYA : DIM, pk ? 0.95 : q > 15 ? 0.75 : 0.8);
          ctx.fillRect(x + 6 + i * bw, 846 - q * 4.4, bw - 3, 2.6);
        }
        fl(DEEP, 1);
        ctx.fillRect(x + 6 + i * bw, 850, bw - 3, 2);
      }
      if (t > K.signal_detected) {
        T("▲ 8.412 GHz", x + 6 + pkI * bw + bw / 2, 738, {
          s: 14,
          w: 600,
          al: "center",
          c: HOT,
          a: flick(t, K.signal_detected),
        });
      }
    }

    // Footer: DATA LINK · QKD-7 (Keep-Cyan!)
    GA = tier(t, [[0, 0.35], [1.6, 0.6], [6.45, 0.75], [7.3, 0.6]]) * defocusA;
    const fa = flick(t, K.boot.panel_right + 0.4);
    if (fa) {
      T("DATA LINK · QKD-7", x, 900, { f: RAJ, w: 600, s: 14, ls: 2, c: DIM, a: fa });
      for (let k = 0; k < 12; k++) {
        const on = hash(k, Math.floor(t * 8)) > 0.35 || k < 5;
        fl(on ? CYA : DEEP, fa);
        ctx.fillRect(x + 176 + k * 6, 890, 4, 10);
      }
      T("9.6 G", x + w, 900, { s: 14, w: 600, al: "right", c: CYA, a: fa });
      st(DEEP, 1, 1);
      L(x, 909.5, x + w, 909.5, E.outC(prog(t, K.boot.panel_right + 0.4, 0.5)));
      const fr = F(t);
      const row0 = Math.floor(fr / 6);
      const HX = "0123456789ABCDEF";
      const du = E.inOutC(prog(t, 8.84, 0.16));
      const d0a = 1 - prog(t, 8.8, 0.08);
      for (let r = 0; r < 4; r++) {
        const id = row0 - 3 + r;
        const fresh = r === 3 && fr % 6 < 2;
        const ry = 930 + (r - (r ? du : 0)) * 19;
        const ra = r ? 1 : d0a;
        if (ra <= 0) continue;
        let line = ((0x3f20 + id * 8) & 0xffff).toString(16).toUpperCase().padStart(4, "0") + " ";
        for (let b = 0; b < 8; b++) {
          const v = Math.floor(hash(id, b, 11) * 256);
          line += " " + HX[v >> 4] + HX[v & 15];
        }
        T(line, x, ry, {
          s: 13,
          w: 400,
          ls: 0.3,
          c: fresh ? HOT : r === 3 ? CYA : DIM,
          a: ra * fa * (fresh ? 1 : 0.85),
        });
        T(hash(id, 99) > 0.5 ? "ACK" : "ENC", x + w, ry, {
          s: 12,
          w: 500,
          al: "right",
          c: DIM,
          a: ra * fa * 0.8,
        });
      }
    }
    KC = false;

    // UPLINK · 数据上传 (Alert Ink! 8.90 -> 9.40 -> SENT ✓)
    if (t >= 8.9) {
      GA = 1 * defocusA;
      const ua = flick(t, 8.9);
      const y = 1003;
      const bx0 = x + 128;
      const bx1 = x + w - 92;
      const n = 24;
      T("UPLINK", x, y, { f: RAJ, w: 700, s: 14, ls: 2, c: HOT, a: ua });
      T("数据上传", x + 62, y - 1, { f: HOS, w: 500, s: 12, ls: 1.5, c: CYA, a: ua });
      const lit = Math.floor(n * prog(F(t) / 30, 9.0, 0.4) + 1e-6);
      const sw = (bx1 - bx0) / n;
      for (let q = 0; q < n; q++) {
        fl(q < lit ? (q === lit - 1 && lit < n ? HOT : CYA) : DEEP, ua);
        ctx.fillRect(bx0 + q * sw, y - 10, sw - 2, 10);
      }
      if (t < 9.4) {
        T(`${pad(Math.floor((100 * lit) / n), 3, 0)}%`, x + w, y, {
          s: 14,
          w: 600,
          al: "right",
          c: CYA,
          a: ua,
        });
      } else {
        const d = t - 9.4;
        const sk = 1 + 0.35 * Math.exp(-d * 22);
        const sx0 = x + w - 84;
        const sy0 = y - 15;
        ctx.save();
        ctx.translate(sx0 + 42, sy0 + 10);
        ctx.scale(sk, sk);
        ctx.translate(-(sx0 + 42), -(sy0 + 10));
        fl(HOT, 0.16 + 0.5 * Math.exp(-d * 12));
        ctx.fillRect(sx0, sy0, 84, 20);
        st(HOT, 1.5, 1);
        ctx.strokeRect(sx0 + 0.5, sy0 + 0.5, 83, 19);
        T("SENT", sx0 + 7, y, { f: RAJ, w: 700, s: 15, ls: 2, c: HOT });
        st(HOT, 2, 1);
        ctx.beginPath();
        ctx.moveTo(sx0 + 60, sy0 + 10);
        ctx.lineTo(sx0 + 65, sy0 + 15);
        ctx.lineTo(sx0 + 75, sy0 + 5);
        ctx.stroke();
        ctx.restore();
        T("已传送", x + w, y + 20, {
          f: HOS,
          w: 700,
          s: 12,
          ls: 2,
          al: "right",
          c: HOT,
          a: clamp(d * 12),
        });
        if (d < 0.6) {
          const u = E.outC(d / 0.6);
          st(HOT, 1.5, 0.9 * (1 - u));
          ctx.strokeRect(sx0 - 40 * u, sy0 - 14 * u, 84 + 80 * u, 20 + 28 * u);
        }
      }
    }
    GA = 1;
  }

  // ---------- 6) Bottom Heading Tape ----------
  function tape() {
    const p = E.inOutC(prog(t, K.boot.panel_right, 0.6));
    if (p <= 0) return;
    const lon = S.lonC ?? 0;
    const y = 986;
    const half = 330 * p;
    const ppd = 7;
    ctx.save();
    ctx.beginPath();
    ctx.rect(CX - half, y - 20, half * 2, 60);
    ctx.clip();
    for (let d = Math.floor(lon - 50); d <= lon + 50; d++) {
      const xx = CX + (d - lon) * ppd;
      const a = Math.pow(clamp(1 - Math.abs(xx - CX) / 330), 0.7);
      const big = d % 10 === 0;
      const mid = d % 5 === 0;
      st(big ? CYA : DIM, 1, a);
      L(Math.round(xx) + 0.5, y, Math.round(xx) + 0.5, y + (big ? 14 : mid ? 9 : 5));
      if (big) {
        const dd = (((d % 360) + 540) % 360) - 180;
        T(`${dd >= 0 ? "E" : "W"}${pad(Math.abs(dd), 3, 0)}`, xx, y + 30, {
          f: RAJ,
          w: 600,
          s: 14,
          ls: 1,
          al: "center",
          c: DIM,
          a,
        });
      }
    }
    ctx.restore();
    st(CYA, 1, 0.8 * p);
    L(CX - half, y - 0.5, CX + half, y - 0.5);
    fl(HOT, p);
    ctx.beginPath();
    ctx.moveTo(CX, y + 2);
    ctx.lineTo(CX - 6, y - 8);
    ctx.lineTo(CX + 6, y - 8);
    ctx.closePath();
    ctx.fill();
    const hd = (((lon % 360) + 540) % 360) - 180;
    T(`${hd >= 0 ? "E" : "W"}${pad(Math.abs(hd), 3, 2)}°`, CX, y - 16, {
      s: 16,
      w: 600,
      al: "center",
      c: HOT,
      a: p,
    });
  }

  // ---------- 7) Sweep Blips & KESTREL-9 Ground Track ----------
  function sweepBlips() {
    if (t < K.sweep[0] || t > 4.9) return;
    const brg = K.radar_theta0_deg + 180 * (t - K.radar_start);
    const fade = 1 - sstep(4.45, 4.85, t);
    [S.cnd[0], S.cnd[1], S.target].forEach((c, i) => {
      const vis = sstep(0.03, 0.16, c.face) * fade;
      if (vis <= 0.01) return;
      const bb = (Math.atan2(c.y - CY, c.x - CX) / DEG + 90 + 360) % 360;
      const first = K.radar_start + ((((bb - K.radar_theta0_deg) % 360) + 360) % 360) / 180;
      if (t < first) return;
      const since = ((((brg - bb) % 360) + 360) % 360) / 180;
      const I = Math.exp(-since * 2.2);
      const a = vis * (0.35 + 0.65 * I);
      fl(HOT, a);
      ctx.fillRect(c.x - 3, c.y - 3, 6, 6);
      st(CYA, 1.5, vis * I);
      ARC(c.x, c.y, 7 + (1 - I) * 16, 0, Math.PI * 2);
      st(CYA, 1, 0.7 * a);
      L(c.x + 6, c.y - 6, c.x + 16, c.y - 16);
      L(c.x + 16, c.y - 16, c.x + 30, c.y - 16);
      const s = scramble(t, first, `UNK-0${i + 1}`, 120 + i, 5);
      const tw = TW(s, { f: RAJ, w: 700, s: 15, ls: 2 });
      fl(INK, 0.75 * vis);
      ctx.fillRect(c.x + 30, c.y - 31, tw + 10, 21);
      T(s, c.x + 35, c.y - 15, {
        f: RAJ,
        w: 700,
        s: 15,
        ls: 2,
        c: I > 0.5 ? HOT : CYA,
        a: vis,
      });
    });
  }

  function groundTrack() {
    const s = S.sat;
    if (!s || t < K.ground_track) return;
    const vis = 1 - sstep(5.5, 5.9, t);
    if (vis <= 0) return;
    const p = E.outC(prog(t, K.ground_track, 0.6));
    const fa = (q: { face: number }) => sstep(0.0, 0.2, q.face);
    for (const fut of [false, true]) {
      ctx.setLineDash(fut ? [7, 7] : []);
      ctx.lineDashOffset = -t * 30;
      for (let i = 1; i < s.trk.length; i++) {
        const a0 = s.trk[i - 1];
        const a1 = s.trk[i];
        if ((a1.a > 0) !== fut) continue;
        const lim = fut ? 0.9 : 1.7;
        if (Math.abs(a1.a) > lim * p) continue;
        const al = Math.min(fa(a0), fa(a1)) * vis;
        if (al <= 0.01) continue;
        st(fut ? CYA : HOT, fut ? 1.2 : 1.6, al * (fut ? 0.6 : 0.8));
        L(a0.x, a0.y, a1.x, a1.y);
      }
    }
    ctx.setLineDash([]);
    const sv = sstep(0.0, 0.2, s.face) * vis * sstep(K.ground_track, K.ground_track + 0.12, t);
    if (sv <= 0.01) return;
    ctx.beginPath();
    s.fp.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    fl(CYA, 0.08 * sv);
    ctx.fill();
    st(CYA, 1.2, 0.75 * sv);
    ctx.stroke();
    st(CYA, 1, 0.45 * sv);
    L(s.x, s.y, s.fp[8].x, s.fp[8].y);
    L(s.x, s.y, s.fp[24].x, s.fp[24].y);
    ctx.setLineDash([2, 4]);
    st(HOT, 1, 0.6 * sv);
    L(s.x, s.y, s.nad.x, s.nad.y);
    ctx.setLineDash([]);

    const i0 = s.trk.findIndex((q) => q.a >= 0);
    const q0 = s.trk[Math.max(0, i0 - 1)];
    const q1 = s.trk[Math.min(s.trk.length - 1, i0 + 1)];
    const an = Math.atan2(q1.y - q0.y, q1.x - q0.x);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(an);
    fl(HOT, sv);
    ctx.fillRect(-4, -4, 8, 8);
    st(CYA, 2, sv);
    L(0, -6, 0, -18);
    L(0, 6, 0, 18);
    st(CYA, 5, sv);
    L(-3, -13, 3, -13);
    L(-3, 13, 3, 13);
    ctx.restore();

    const pg = t - K.ground_track;
    if (pg < 0.5) {
      st(HOT, 1.5, (1 - pg / 0.5) * sv);
      ARC(s.x, s.y, 10 + 60 * E.outC(pg / 0.5), 0, Math.PI * 2);
    }
    const lx = s.x + 24;
    const ly = s.y - 30;
    const nm = scramble(t, K.ground_track, "KESTREL-9", 131, 6);
    st(CYA, 1, 0.8 * sv);
    L(s.x + 8, s.y - 8, lx - 4, ly + 6);
    L(lx - 4, ly + 6, lx + 140, ly + 6);
    fl(INK, 0.75 * sv);
    ctx.fillRect(lx - 2, ly - 16, 146, 42);
    T(nm, lx + 2, ly, { f: RAJ, w: 700, s: 17, ls: 2, c: HOT, a: sv });
    T("隼眼-9 · 512 KM", lx + 2, ly + 22, {
      f: HOS,
      w: 500,
      s: 14,
      ls: 1,
      c: CYA,
      a: sv * flick(t, K.ground_track + 0.1),
    });
  }

  // ---------- 8) Post-Dive Map Intelligence & Dive Speed Streaks ----------
  function clearOf(x: number, y: number): number {
    const dx = x - CX;
    const dy = y - CY;
    const dBand = Math.max(Math.abs(dy) - 84, Math.abs(dx) - 480);
    const dPlate = Math.max(66 - dy, dy - 180, Math.abs(dx) - 248);
    const dScope = 292 * SS - Math.hypot(dx, dy);
    return Math.min(dBand, dPlate, dScope) > 10 ? 1 : 0;
  }

  function mapIntel() {
    if (t < 7.05 || !S.cities) return;
    S.cities.forEach((c, n) => {
      const t0 = 7.1 + 0.12 * n;
      const a = flick(t, t0) * clearOf(c.x, c.y) * sstep(0.1, 0.3, c.face);
      if (a <= 0.01) return;
      const k = E.outE(prog(t, t0, 0.3));
      const sx = c.x < CX ? -1 : 1;
      const sy = c.y < CY ? -1 : 1;
      const x = c.x;
      const y = c.y;
      st(HOT, 1.25, a);
      ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
      fl(HOT, a);
      ctx.fillRect(x - 1, y - 1, 2, 2);
      st(CYA, 1, 0.8 * a);
      const ex = x + sx * 14 * k;
      const ey = y + sy * 14 * k;
      L(x + sx * 4, y + sy * 4, ex, ey);
      L(ex, ey, ex + sx * 40 * k, ey);
      if (k > 0.6) {
        const al: "left" | "right" = sx < 0 ? "right" : "left";
        const lx = ex + sx * 4;
        const iw = TW(c.id, { f: RAJ, w: 700, s: 15, ls: 2 }) + 8;
        const cw2 = TW(c.cn, { f: HOS, w: 500, s: 14 });
        const pw = iw + cw2 + 12;
        fl(INK, 0.78 * a);
        ctx.fillRect(sx < 0 ? lx - pw + 4 : lx - 5, ey - 21, pw, 39);
        T(c.id, lx, ey - 5, { f: RAJ, w: 700, s: 15, ls: 2, al, a });
        T(c.cn, lx + sx * iw, ey - 5, { f: HOS, w: 500, s: 14, al, a, c: HOT });
        T(`${roll(t, t0 + 0.1, String(CITY_KM[c.id] ?? 0).padStart(3, "0"), 70 + n, 5) ?? ""} KM`, lx, ey + 13, {
          s: 14,
          w: 500,
          al,
          c: CYA,
          a: a * 0.8,
        });
      }
    });

    S.tracks.forEach((c, n) => {
      const t0 = 7.35 + 0.1 * n;
      const a = flick(t, t0) * clearOf(c.x, c.y) * sstep(0.1, 0.3, c.face);
      if (a <= 0.01) return;
      const hx = c.x - c.bx;
      const hy = c.y - c.by;
      const hl = Math.hypot(hx, hy) || 1;
      const ux = hx / hl;
      const uy = hy / hl;
      for (let i = 1; i <= 5; i++) {
        fl(CYA, a * (0.7 - i * 0.12));
        ctx.fillRect(c.x - ux * i * 7 - 1, c.y - uy * i * 7 - 1, 2, 2);
      }
      st(HOT, 1.5, a);
      ctx.beginPath();
      ctx.moveTo(c.x + ux * 7, c.y + uy * 7);
      ctx.lineTo(c.x - ux * 4 - uy * 5, c.y - uy * 4 + ux * 5);
      ctx.lineTo(c.x - ux * 1.5, c.y - uy * 1.5);
      ctx.lineTo(c.x - ux * 4 + uy * 5, c.y - uy * 4 - ux * 5);
      ctx.closePath();
      ctx.stroke();
      st(CYA, 1, 0.45 * a);
      L(c.x + ux * 10, c.y + uy * 10, c.x + ux * 30, c.y + uy * 30);
      fl(INK, 0.78 * a);
      ctx.fillRect(c.x + 8, c.y - 26, 68, 34);
      T(c.id, c.x + 12, c.y - 11, { f: RAJ, w: 700, s: 14, ls: 1.5, a: a * 0.95 });
      T(`${String(c.kn).padStart(2, "0")} KN`, c.x + 12, c.y + 4, {
        s: 13,
        w: 500,
        c: CYA,
        a: a * 0.8,
      });
    });
  }

  function diveStreaks() {
    const d = t - LOCK;
    if (d < 0.03 || d > 1.2) return;
    const sp = Math.pow(1 - d / 1.2, 2);
    for (let i = 0; i < 44; i++) {
      const u = (hash(i, 1) + d * (1.3 + 0.9 * hash(i, 2))) % 1;
      const an = hash(i, 3) * Math.PI * 2;
      const r = SS * (40 + 250 * Math.pow(u, 1.5));
      const len = SS * (14 + 90 * u) * sp;
      const a = sp * Math.sin(Math.PI * u) * 0.8;
      if (Math.abs(Math.sin(an)) * r < 70 && t > K.band_open) continue;
      st(hash(i, 4) > 0.7 ? HOT : CYA, 1.4, a);
      L(
        CX + Math.cos(an) * r,
        CY + Math.sin(an) * r,
        CX + Math.cos(an) * (r + len),
        CY + Math.sin(an) * (r + len)
      );
    }
  }

  // ---------- 9) Lock Banner (TARGET LOCKED / 目标锁定 + Coordinates) ----------
  function banner() {
    if (t < LOCK) return;
    const w = E.outE(prog(t, LOCK, 0.3)) * 470;
    const gap = 96;
    const hh = 66;
    const pulse = Math.max(...[LOCK, ...K.alert_pulses].map((p) => (t >= p ? Math.exp(-(t - p) * 7) : 0)));
    const wp = E.outE(prog(t, K.band_open, 0.32)) * 470;

    if (wp > gap) {
      fl(INK, 0.84);
      ctx.fillRect(CX - wp, CY - hh, wp - gap, hh * 2);
      ctx.fillRect(CX + gap, CY - hh, wp - gap, hh * 2);

      // Diagonal hazard stripes at banner ends
      ctx.save();
      ctx.beginPath();
      ctx.rect(CX - wp, CY - hh, 34, hh * 2);
      ctx.rect(CX + wp - 34, CY - hh, 34, hh * 2);
      ctx.clip();
      st(CYA, 5, 0.35 + 0.4 * pulse);
      for (let k = -10; k < 20; k++) {
        const xx = CX - wp + k * 14;
        L(xx, CY + hh, xx + hh * 2, CY - hh);
        const x2 = CX + wp - 34 + k * 14 - 150;
        L(x2, CY + hh, x2 + hh * 2, CY - hh);
      }
      ctx.restore();
    }

    st(CYA, 1.5, 0.9 + 0.1 * pulse);
    L(CX - w, CY - hh + 0.5, CX + w, CY - hh + 0.5);
    L(CX - w, CY + hh - 0.5, CX + w, CY + hh - 0.5);
    st(CYA, 4, 1);
    L(CX - w, CY - hh - 3, CX - w + 60, CY - hh - 3, w / 470);
    L(CX + w, CY + hh + 3, CX + w - 60, CY + hh + 3, w / 470);

    const k = E.outE(prog(t, LOCK, 0.1));
    const sc = lerp(1.15, 1, k);
    const c1 = F(t) === F(LOCK) ? HOT : CYA;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(sc, sc);
    ctx.translate(-CX, -CY);
    T(scramble(t, LOCK, "TARGET", 404, 6), CX + gap + 30, CY - 34, {
      f: RAJ,
      w: 700,
      s: 17,
      ls: 8,
      c: c1,
    });
    T("LOCKED", CX + gap + 26, CY + 30, { f: CHK, w: 700, s: 60, ls: 4, c: c1 });
    T(scramble(t, LOCK, "警报 · ALERT 03", 405, 6), CX - gap - 30, CY - 34, {
      f: HOS,
      w: 500,
      s: 15,
      ls: 2.5,
      al: "right",
      c: c1,
    });
    T("目标锁定", CX - gap - 28, CY + 30, {
      f: HOS,
      w: 700,
      s: 56,
      ls: 6,
      al: "right",
      c: c1,
    });
    ctx.restore();

    // Typewriter Coordinates Box under the banner
    const coord = "N31°14′  E121°29′";
    const cw = TW(coord, { s: 25, w: 500, ls: 2 });
    const ty = typed(t, K.coords, coord, 34);
    if (ty) {
      const pk = E.outE(prog(t, K.coords - 0.08, 0.24));
      const pw = 236 * pk;
      const py0 = CY + hh + 12;
      const py1 = CY + hh + 102;
      const ch = 12;
      if (pw > 2) {
        ctx.beginPath();
        ctx.moveTo(CX - pw + ch, py0);
        ctx.lineTo(CX + pw - ch, py0);
        ctx.lineTo(CX + pw, py0 + ch);
        ctx.lineTo(CX + pw, py1);
        ctx.lineTo(CX - pw, py1);
        ctx.lineTo(CX - pw, py0 + ch);
        ctx.closePath();
        fl(INK, 0.88);
        ctx.fill();
        st(DIM, 1, 0.9);
        ctx.stroke();
        st(CYA, 2, 1);
        L(CX - pw, py1 + 3, CX - pw + 28, py1 + 3);
        L(CX + pw, py1 + 3, CX + pw - 28, py1 + 3);
        st(CYA, 1, 0.5);
        L(CX - 1.5, py0, CX - 1.5, py0 - 12 * pk);
        L(CX + 1.5, py0, CX + 1.5, py0 - 12 * pk);
      }
      T("COORD · 坐标", CX, CY + hh + 31, {
        f: HOS,
        w: 500,
        s: 14,
        ls: 3,
        al: "center",
        c: DIM,
      });
      T(ty, CX - cw / 2, CY + hh + 64, { s: 25, w: 500, ls: 2, c: HOT });
      if (blink(t, 2.5) || ty.length < coord.length) {
        T("█", CX - cw / 2 + TW(ty, { s: 25, w: 500, ls: 2 }) + 6, CY + hh + 63, {
          s: 22,
          c: CYA,
        });
      }
      const r2 = typed(
        t,
        K.coords + 0.5,
        `RNG ${(1648.3 - (t - LOCK) * 23.7).toFixed(1)} KM · CONF 99.7 % · TRK 03`,
        60
      );
      T(r2, CX, CY + hh + 91, { s: 14, al: "center", c: DIM });
    }
  }

  // ---------- 10) Acquisition: Candidate Hops + Hero Lock Brackets ----------
  function bearing(x: number, y: number, hs: number, a: number) {
    const dx = x - CX;
    const dy = y - CY;
    const d = Math.hypot(dx, dy);
    if (d < 1 || d + hs + 16 > 292 * SS) return;
    const ux = dx / d;
    const uy = dy / d;
    const aa = a * clamp((d - 30) / 50);
    if (aa <= 0.01) return;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = t * 45;
    st(CYA, 1, 0.6 * aa);
    L(x + ux * (hs + 6), y + uy * (hs + 6), CX + ux * 296 * SS, CY + uy * 296 * SS);
    ctx.setLineDash([]);
    st(HOT, 2.5, aa);
    L(CX + ux * 304 * SS, CY + uy * 304 * SS, CX + ux * 332 * SS, CY + uy * 332 * SS);
    const brg = ((Math.atan2(uy, ux) * 180) / Math.PI + 90 + 360) % 360;
    const dg = 1 - clamp(Math.abs((((brg % 90) + 90) % 90) - 45) / 20);
    const rl = (386 + 30 * dg) * SS;
    T(`BRG ${pad(brg, 3, 1)}°`, CX + ux * rl, CY + uy * rl + 4, {
      s: 15,
      w: 600,
      c: HOT,
      al: ux > 0.35 ? "left" : ux < -0.35 ? "right" : "center",
      a: aa,
    });
  }

  function acquire() {
    if (t < 4.62) return;
    const pts = [{ x: CX, y: CY }, S.cnd[0], S.cnd[1], S.target];
    const times = [4.62, ...K.candidates];

    // Candidate hop search reticle (4.62 -> 5.90s)
    if (t < K.candidates[2]) {
      let k = 0;
      while (k < 3 && t >= times[k + 1]) k++;
      let x = pts[k].x;
      let y = pts[k].y;
      const arrive = k > 0 ? times[k] : -9;
      const pulse = 1 + 0.5 * Math.exp(-(t - arrive) * 14);
      const moving = k < 3 && t > times[k + 1] - 0.2;
      if (moving) {
        const u = E.inOutQ(clamp((t - (times[k + 1] - 0.2)) / 0.2));
        x = lerp(pts[k].x, pts[k + 1].x, u);
        y = lerp(pts[k].y, pts[k + 1].y, u);
      }
      const hs = 22 * (moving ? 1.25 : pulse);
      brackets(x, y, hs, 7, 1.5, 0.95, CYA);
      bearing(x, y, hs, clamp((t - 4.62) * 6));
      if (moving) {
        const u = E.inOutQ(clamp((t - (times[k + 1] - 0.2)) / 0.2));
        const fr = pts[k];
        st(HOT, 1.5, 0.7 * (1 - u * 0.5));
        L(lerp(fr.x, x, 0.35 * u), lerp(fr.y, y, 0.35 * u), x, y);
      }
      st(CYA, 1, 0.5);
      L(x - hs - 10, y + 0.5, x - hs - 3, y + 0.5);
      L(x + hs + 3, y + 0.5, x + hs + 10, y + 0.5);
      if (k > 0 && !moving) {
        const [id, code] = CND_LIST[k - 1];
        const dt = t - arrive;
        T(`${id} · ${code}`, x + hs + 14, y - 6, {
          f: RAJ,
          w: 700,
          s: 16,
          ls: 2,
          a: flick(t, arrive),
        });
        T(dt < 0.25 ? scramble(t, arrive, "ANALYSING", 50 + k, 7) : "NO MATCH", x + hs + 14, y + 12, {
          s: 14,
          w: 600,
          c: dt < 0.25 ? CYA : DIM,
        });
        if (dt > 0.25) {
          st(DIM, 1.5, 1);
          L(x - 8, y - 8, x + 8, y + 8);
          L(x + 8, y - 8, x - 8, y + 8);
        }
      }
    }

    for (let i = 0; i < 2; i++) {
      if (t > K.candidates[i] + 0.25) {
        const c = S.cnd[i];
        if (c.face > 0.05) {
          st(DIM, 1, 0.6 * clamp(1 - (t - K.candidates[i] - 0.8) * 2));
          L(c.x - 5, c.y - 5, c.x + 5, c.y + 5);
          L(c.x + 5, c.y - 5, c.x - 5, c.y + 5);
        }
      }
    }

    // Hero corner-flying lock brackets (5.90s+)
    if (t >= K.brackets_in) {
      const tg = S.target;
      const tb = K.brackets_in;
      const sn = K.snap;
      const stl = K.settle;
      const pulseK =
        t > LOCK ? Math.max(...K.alert_pulses.map((p) => (t >= p ? Math.exp(-(t - p) * 10) : 0))) : 0;
      let hx = 130;
      let hy = 130;
      let jit = 0;
      const TRV = tb + 8 / 30;
      const BST = (tt: number) => {
        const u = E.outC(prog(tt, tb, TRV - tb));
        let bx = lerp(872, 176, u);
        let by = lerp(476, 176, u);
        if (tt >= TRV) bx = by = (F(tt) >> 1) & 1 ? 176 : 204;
        return { hx: bx, hy: by, jit: 18 };
      };
      if (t < sn) {
        const b = BST(t);
        hx = b.hx;
        hy = b.hy;
        jit = b.jit;
      } else if (t < LOCK) {
        const fr = (t - sn) * 30;
        const KF = [1.35, 1.08, 0.96, 1.0];
        const k =
          fr >= 3
            ? 1.0
            : lerp(KF[Math.floor(fr)], KF[Math.floor(fr) + 1], E.outC(fr - Math.floor(fr)));
        hx = hy = 130 * k;
      } else {
        const k = E.outE(prog(t, LOCK, 0.2));
        hx = hy = lerp(130, 72, k) * (1 + 0.05 * pulseK);
      }

      const a = t < LOCK ? Math.max(flick(t, tb), 0.8) : 1;
      const jf = F(t) >> 1;
      const ofs = (q: number): [number, number] => [
        (hash(jf, q, 1) - 0.5) * 2 * jit,
        (hash(jf, q, 2) - 0.5) * 2 * jit,
      ];

      const drawB = (
        bhx: number,
        bhy: number,
        bjit: number,
        bjf: number,
        ba: number,
        echo: boolean
      ) => {
        const barm = clamp(0.3 * Math.min(bhx, bhy), 22, 64);
        ctx.lineCap = "square";
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].forEach(([sx, sy], q) => {
          const bx = tg.x + sx * bhx + (hash(bjf, q, 1) - 0.5) * 2 * bjit;
          const by = tg.y + sy * bhy + (hash(bjf, q, 2) - 0.5) * 2 * bjit;
          const path = () => {
            ctx.beginPath();
            ctx.moveTo(bx, by - sy * barm);
            ctx.lineTo(bx, by);
            ctx.lineTo(bx - sx * barm, by);
            ctx.stroke();
          };
          if (echo) {
            st(CYA, 4, ba);
            path();
          } else {
            st(CYA, 6, ba);
            path();
            st(HOT, 2, ba);
            path();
          }
        });
        ctx.lineCap = "butt";
      };

      if (t < sn) {
        for (const [e, ea] of [
          [3, 0.12],
          [2, 0.25],
          [1, 0.45],
        ]) {
          const te = t - (e * 2) / 30;
          if (te < tb) continue;
          const b = BST(te);
          drawB(b.hx, b.hy, b.jit, F(te) >> 1, ea * a, true);
        }
      }
      drawB(hx, hy, jit, jf, a, false);

      if (t < LOCK) bearing(tg.x, tg.y, 34, flick(t, tb) * (1 - sstep(6.1, 6.3, t)));

      if (t >= LOCK) {
        const k = E.outC(prog(t, LOCK, 0.4));
        const rr = 30 + 6 * pulseK;
        const spin = (t - LOCK) * 1.4;
        st(HOT, 1.5, k);
        for (let q = 0; q < 4; q++) {
          ARC(
            tg.x,
            tg.y,
            rr,
            spin + (q * Math.PI) / 2 + 0.25,
            spin + (q * Math.PI) / 2 + Math.PI / 2 - 0.25,
            k
          );
        }
        fl(HOT, k);
        ctx.beginPath();
        ctx.moveTo(tg.x, tg.y - 5);
        ctx.lineTo(tg.x + 5, tg.y);
        ctx.lineTo(tg.x, tg.y + 5);
        ctx.lineTo(tg.x - 5, tg.y);
        ctx.closePath();
        ctx.fill();

        const d = t - LOCK;
        if (d < 0.25) {
          const u = E.outC(d / 0.25);
          st(HOT, 2, 0.9 * (1 - u));
          ctx.strokeRect(
            tg.x - 150 - 70 * u,
            tg.y - 150 - 70 * u,
            300 + 140 * u,
            300 + 140 * u
          );
        }
        for (const p0 of [LOCK, ...K.alert_pulses]) {
          const dp = t - p0;
          if (dp < 0 || dp > 0.7) continue;
          const u = E.outC(dp / 0.7);
          st(CYA, 1.5, (1 - u) * 0.9);
          ARC(tg.x, tg.y, 70 + u * 200, 0, Math.PI * 2);
        }
      }

      if (t < LOCK + 0.07) {
        const fillU = E.inQ(prog(t, tb, stl - tb));
        const nLit = Math.floor(36 * fillU + 1e-6);
        const rp = 92;
        if (t < LOCK) {
          for (let q = 0; q < 36; q++) {
            const a0 = -Math.PI / 2 + (q * Math.PI) / 18;
            const lit = q < nLit;
            const hot = q === nLit - 1 && nLit < 36;
            st(hot ? HOT : lit ? CYA : DIM, lit ? 3 : 1.5, (lit ? 0.8 : 0.5) * a);
            ARC(tg.x, tg.y, rp, a0 + 0.03, a0 + Math.PI / 18 - 0.05);
          }
        }
        const la = a * sstep(300, 230, hx) * (t < LOCK ? 1 : 1 - prog(t, LOCK + 1 / 30, 0.04));
        const [j0x, j0y] = ofs(0);
        const [j1x, j1y] = ofs(1);
        const [j2x, j2y] = ofs(2);
        const [j3x, j3y] = ofs(3);
        const hxT = Math.max(hx, 130);
        const hyT = Math.max(hy, 130);
        if (la > 0.01) {
          const tag = (s: string, x: number, y: number, o: TextOpts) => {
            const w = TW(s, o);
            const x0 = o.al === "right" ? x - w : x;
            const sz = o.s ?? 16;
            fl(INK, 0.8 * la);
            ctx.fillRect(x0 - 6, y - sz + 1, w + 12, sz + 7);
            T(s, x, y, { ...o, a: la });
          };
          const pct = String(Math.min(100, Math.floor(fillU * 100 + 1e-6))).padStart(3, "0");
          tag("TGT-03", tg.x - hxT + j0x, tg.y - hyT + j0y - 14, {
            f: RAJ,
            w: 700,
            s: 17,
            ls: 2,
          });
          tag(`LOCK ${pct}%`, tg.x + hxT + j1x, tg.y - hyT + j1y - 14, {
            s: 17,
            w: 600,
            al: "right",
            c: fillU >= 1 ? HOT : CYA,
          });
          if (t < LOCK) {
            tag(`T−${Math.max(0, LOCK - t).toFixed(2)} S`, tg.x - hxT + j3x, tg.y + hyT + j3y + 27, {
              s: 16,
              w: 500,
              c: CYA,
            });
          }
          tag(
            `MATCH ${roll(t, tb, "99.7", 91, 6) ?? ""}%`,
            tg.x + hxT + j2x,
            tg.y + hyT + j2y + 27,
            { s: 16, w: 600, al: "right", c: HOT }
          );
        }
      }
    }
  }

  // ---------- Master HUD Pass ----------
  ctx.globalAlpha = 1;
  ctx.lineJoin = "miter";
  GA = 1;

  const dv = DIVE(t);
  const dx = 120 * dv;
  const defocusA = 1 - 0.45 * dv;

  frameCorners();

  ctx.save();
  ctx.translate(0, -46 * dv);
  GA = 1 - 0.35 * dv;
  topBar();
  GA = 1;
  ctx.restore();

  scope();
  sweepBlips();
  groundTrack();

  // Left & Right Columns (slide outward on dive parallax)
  ctx.save();
  ctx.translate(-dx, 0);
  leftCol(defocusA);
  ctx.restore();

  ctx.save();
  ctx.translate(dx, 0);
  rightCol(defocusA);
  ctx.restore();

  GA = 1;
  ctx.save();
  ctx.translate(0, 46 * dv);
  GA = 1 - 0.35 * dv;
  tape();
  GA = 1;
  ctx.restore();

  mapIntel();
  diveStreaks();
  banner();
  acquire();

  ctx.globalAlpha = 1;
  return {
    surge: SURGE(t),
    dive: dv,
    scopeR: 322 * SS * (1 + 0.62 * dv + PUSH(t)),
  };
}
