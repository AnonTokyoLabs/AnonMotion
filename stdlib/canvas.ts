// Pure-JS HTML5 Canvas 2D runtime, Path2D, and createVirtualCanvas
// ("@anonmotion/canvas").
declare const globalThis: any;
const __OP_PUSH_MAT = 1, __OP_POP_MAT = 2, __OP_FILL_RRECT = 3, __OP_STROKE_RRECT = 4,
  __OP_FILL_PATH = 5, __OP_STROKE_PATH = 6, __OP_CLIP_PATH = 7, __OP_POP_CLIP = 8,
  __OP_DRAW_TEXT = 9, __OP_DRAW_IMAGE = 10, __OP_CLIP_RRECT = 11, __OP_CLIP_RRECT_MAT = 12;
const __P_M = 1, __P_L = 2, __P_Q = 3, __P_C = 4, __P_Z = 5;

let __amCmdBuf = new Float32Array(32768);
const __amColorCache = new Map();
const __NAMED_COLORS: Record<string, number[]> = { transparent: [0, 0, 0, 0], white: [255, 255, 255, 1], black: [0, 0, 0, 1] };

function __amParseFastColor(s) {
  if (typeof s !== "string") return null;
  const cached = __amColorCache.get(s);
  if (cached !== undefined) return cached;
  const t = s.trim();
  let res = __NAMED_COLORS[t] || null;
  if (!res && t[0] === "#") {
    const h = t.slice(1), n = h.length;
    if (n === 3 || n === 4 || n === 6 || n === 8) {
      const step = n < 6 ? 1 : 2;
      const ch = (i) => parseInt(step === 1 ? h[i] + h[i] : h.slice(i, i + 2), 16);
      const r = ch(0), g = ch(step), b = ch(step * 2), a = n === 4 || n === 8 ? ch(step * 3) / 255 : 1;
      if (r === r && g === g && b === b && a === a) res = [r, g, b, a];
    }
  } else if (!res && (t.startsWith("rgba(") || t.startsWith("rgb("))) {
    const parts = t.slice(t.indexOf("(") + 1, t.lastIndexOf(")")).split(",");
    if (parts.length === 3 || parts.length === 4) {
      const r = parseFloat(parts[0]), g = parseFloat(parts[1]), b = parseFloat(parts[2]);
      const a = parts.length === 4 ? parseFloat(parts[3]) : 1;
      if (r === r && g === g && b === b && a === a) {
        res = [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b)), Math.max(0, Math.min(1, a))];
      }
    }
  }
  if (__amColorCache.size > 4096) __amColorCache.clear();
  __amColorCache.set(s, res);
  return res;
}

function __amArcToCubics(ops, cx, cy, rx, ry, rot, startAngle, endAngle, ccw, hasPrev) {
  if (rx <= 0 || ry <= 0) return;
  let sweep = endAngle - startAngle;
  const tau = Math.PI * 2;
  if (!ccw) sweep = sweep >= tau ? tau : sweep < 0 ? (sweep % tau) + tau : sweep;
  else sweep = sweep <= -tau ? -tau : sweep > 0 ? (sweep % tau) - tau : sweep;
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const tx = (lx, ly) => cx + lx * cosR - ly * sinR;
  const ty = (lx, ly) => cy + lx * sinR + ly * cosR;
  const sx = rx * Math.cos(startAngle), sy = ry * Math.sin(startAngle);
  ops.push(hasPrev ? __P_L : __P_M, tx(sx, sy), ty(sx, sy));
  if (Math.abs(sweep) < 1e-7) return;
  const segs = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
  const dAng = sweep / segs, k = (4 / 3) * Math.tan(dAng / 4);
  for (let i = 0; i < segs; i++) {
    const a0 = startAngle + i * dAng, a1 = a0 + dAng;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p1x = rx * (c0 - k * s0), p1y = ry * (s0 + k * c0);
    const p2x = rx * (c1 + k * s1), p2y = ry * (s1 - k * c1);
    const ex = rx * c1, ey = ry * s1;
    ops.push(__P_C, tx(p1x, p1y), ty(p1x, p1y), tx(p2x, p2y), ty(p2x, p2y), tx(ex, ey), ty(ex, ey));
  }
}

export class Path2D {
  constructor(arg) {
    this._ops = [];
    this._svg = null;
    this._shape = null;
    this._shapes = null;
    this._shapesValid = true;
    this._hasPendingMove = false;
    this._pmX = 0;
    this._pmY = 0;
    this._cx = this._cy = this._sx = this._sy = 0;
    this._hasPt = false;
    if (typeof arg === "string") {
      this._svg = arg;
      this._shapesValid = false;
    } else if (arg && arg._ops) {
      this._ops = arg._ops.slice();
      this._svg = arg._svg;
      this._shape = arg._shape ? Object.assign({}, arg._shape) : null;
      this._shapes = arg._shapes ? arg._shapes.map((s) => Object.assign({}, s)) : null;
      this._shapesValid = !!arg._shapesValid;
      this._hasPendingMove = !!arg._hasPendingMove;
      this._pmX = arg._pmX || 0;
      this._pmY = arg._pmY || 0;
      this._cx = arg._cx; this._cy = arg._cy; this._sx = arg._sx; this._sy = arg._sy;
      this._hasPt = arg._hasPt;
    }
  }
  _reset() {
    this._ops.length = 0;
    this._svg = null;
    this._shape = null;
    this._shapes = null;
    this._shapesValid = true;
    this._hasPendingMove = false;
    this._cx = this._cy = this._sx = this._sy = 0;
    this._hasPt = false;
  }
  _invalidate(keepShapes = false) {
    this._svg = null;
    this._shape = null;
    if (!keepShapes) { this._shapesValid = false; this._hasPendingMove = false; }
  }
  _isEmpty() { return !this._hasPt && this._ops.length === 0 && this._svg === null; }
  moveTo(x, y) {
    this._invalidate(true);
    if (this._hasPendingMove) this._shapesValid = false;
    if (this._shapesValid) { this._hasPendingMove = true; this._pmX = x; this._pmY = y; }
    this._ops.push(__P_M, x, y);
    this._cx = this._sx = x; this._cy = this._sy = y; this._hasPt = true;
  }
  lineTo(x, y) {
    this._invalidate();
    if (!this._hasPt) return this.moveTo(x, y);
    this._ops.push(__P_L, x, y);
    this._cx = x; this._cy = y;
  }
  quadraticCurveTo(cpx, cpy, x, y) {
    this._invalidate();
    if (!this._hasPt) this.moveTo(cpx, cpy);
    this._ops.push(__P_Q, cpx, cpy, x, y);
    this._cx = x; this._cy = y;
  }
  bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
    this._invalidate();
    if (!this._hasPt) this.moveTo(cp1x, cp1y);
    this._ops.push(__P_C, cp1x, cp1y, cp2x, cp2y, x, y);
    this._cx = x; this._cy = y;
  }
  arc(cx, cy, r, startAngle, endAngle, ccw = false) {
    const empty = this._isEmpty(), hasPM = this._hasPendingMove, pmX = this._pmX, pmY = this._pmY;
    this._hasPendingMove = false;
    this._invalidate(true);
    __amArcToCubics(this._ops, cx, cy, r, r, 0, startAngle, endAngle, !!ccw, this._hasPt);
    const sx = cx + r * Math.cos(startAngle), sy = cy + r * Math.sin(startAngle);
    this._cx = cx + r * Math.cos(endAngle); this._cy = cy + r * Math.sin(endAngle);
    if (!this._hasPt) { this._sx = sx; this._sy = sy; }
    this._hasPt = true;
    const fullCircle = r > 0 && Math.abs(endAngle - startAngle) >= Math.PI * 2 - 1e-4;
    if (empty && fullCircle) {
      this._shape = { x: cx - r, y: cy - r, w: r * 2, h: r * 2, r };
      this._shapes = [this._shape];
    } else if (this._shapesValid && fullCircle && (!hasPM || Math.hypot(pmX - sx, pmY - sy) < 1e-2)) {
      (this._shapes ||= []).push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, r });
    } else {
      this._shapesValid = false;
    }
  }
  ellipse(cx, cy, rx, ry, rot, startAngle, endAngle, ccw = false) {
    const empty = this._isEmpty();
    this._hasPendingMove = false;
    this._invalidate(true);
    __amArcToCubics(this._ops, cx, cy, rx, ry, rot || 0, startAngle, endAngle, !!ccw, this._hasPt);
    const cosR = Math.cos(rot || 0), sinR = Math.sin(rot || 0);
    const lx = rx * Math.cos(endAngle), ly = ry * Math.sin(endAngle);
    this._cx = cx + lx * cosR - ly * sinR; this._cy = cy + lx * sinR + ly * cosR;
    this._hasPt = true;
    if (empty && rx > 0 && Math.abs(rx - ry) < 1e-4 && Math.abs(endAngle - startAngle) >= Math.PI * 2 - 1e-4) {
      this._shape = { x: cx - rx, y: cy - rx, w: rx * 2, h: rx * 2, r: rx };
      this._shapes = [this._shape];
    } else {
      this._shapesValid = false;
    }
  }
  arcTo(x1, y1, x2, y2, r) {
    this._invalidate(true);
    if (!this._hasPt) { this.moveTo(x1, y1); return; }
    const dx0 = this._cx - x1, dy0 = this._cy - y1, dx1 = x2 - x1, dy1 = y2 - y1;
    const len0 = Math.hypot(dx0, dy0), len1 = Math.hypot(dx1, dy1);
    if (len0 < 1e-6 || len1 < 1e-6 || r <= 0) { this.lineTo(x1, y1); return; }
    const ux0 = dx0 / len0, uy0 = dy0 / len0, ux1 = dx1 / len1, uy1 = dy1 / len1;
    const cross = ux0 * uy1 - uy0 * ux1;
    if (Math.abs(cross) < 1e-6) { this.lineTo(x1, y1); return; }
    const dist = r / Math.tan(Math.acos(Math.max(-1, Math.min(1, ux0 * ux1 + uy0 * uy1))) / 2);
    const t0x = x1 + ux0 * dist, t0y = y1 + uy0 * dist, t1x = x1 + ux1 * dist, t1y = y1 + uy1 * dist;
    const dir = cross > 0 ? 1 : -1;
    const cx = t0x - uy0 * dir * r, cy = t0y + ux0 * dir * r;
    this.lineTo(t0x, t0y);
    this.arc(cx, cy, r, Math.atan2(t0y - cy, t0x - cx), Math.atan2(t1y - cy, t1x - cx), cross > 0);
  }
  rect(x, y, w, h) {
    const empty = this._isEmpty();
    this._svg = null;
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
    if (empty) this._shape = { x, y, w, h, r: 0 };
  }
  roundRect(x, y, w, h, radii = 0) {
    const empty = this._isEmpty();
    this._svg = null;
    const r = Array.isArray(radii) ? radii : [radii];
    const [r0, r1, r2, r3] = r.length === 1 ? [r[0], r[0], r[0], r[0]]
      : r.length === 2 ? [r[0], r[1], r[0], r[1]]
      : r.length === 3 ? [r[0], r[1], r[2], r[1]]
      : [r[0] || 0, r[1] || 0, r[2] || 0, r[3] || 0];
    const clampR = (v) => Math.max(0, Math.min(v || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    const tl = clampR(r0), tr = clampR(r1), br = clampR(r2), bl = clampR(r3);
    this.moveTo(x + tl, y);
    this.lineTo(x + w - tr, y); if (tr > 0) this.arc(x + w - tr, y + tr, tr, -Math.PI / 2, 0);
    this.lineTo(x + w, y + h - br); if (br > 0) this.arc(x + w - br, y + h - br, br, 0, Math.PI / 2);
    this.lineTo(x + bl, y + h); if (bl > 0) this.arc(x + bl, y + h - bl, bl, Math.PI / 2, Math.PI);
    this.lineTo(x, y + tl); if (tl > 0) this.arc(x + tl, y + tl, tl, Math.PI, Math.PI * 1.5);
    this.closePath();
    if (empty && tl === tr && tr === br && br === bl) this._shape = { x, y, w, h, r: tl };
  }
  closePath() {
    this._svg = null;
    if (this._hasPt) { this._ops.push(__P_Z); this._cx = this._sx; this._cy = this._sy; }
  }
  addPath(other) {
    if (other && other._ops && other._ops.length) {
      this._invalidate(true);
      for (let i = 0; i < other._ops.length; i++) this._ops.push(other._ops[i]);
      this._cx = other._cx; this._cy = other._cy; this._hasPt = other._hasPt;
    }
  }
}

const __DEFAULT_FONT = { size: 16, weight: 400, italic: false, family: "" };
const __amFontCache = new Map();
const __amMeasureCache = new Map();

function __amParseFont(str) {
  if (typeof str !== "string" || !str) return __DEFAULT_FONT;
  const cached = __amFontCache.get(str);
  if (cached !== undefined) return cached;
  let size = 16, weight = 400, italic = false, family = "";
  if (/\bitalic\b|\boblique\b/i.test(str)) italic = true;
  if (/\bbold\b/i.test(str)) weight = 700;
  const wMatch = str.match(/\b([1-9]00)\b/);
  if (wMatch) weight = parseInt(wMatch[1], 10);
  const sMatch = str.match(/(\d+(?:\.\d+)?)px/i);
  if (sMatch) {
    size = parseFloat(sMatch[1]);
    const rest = str.slice(str.indexOf(sMatch[0]) + sMatch[0].length).trim();
    if (rest) {
      family = rest.split(",")[0].replace(/^["']|["']$/g, "").trim();
      if (/^(sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-monospace)$/i.test(family)) family = "";
    }
  }
  const res = { size, weight, italic, family };
  if (__amFontCache.size > 1024) __amFontCache.clear();
  __amFontCache.set(str, res);
  return res;
}

function __amMeasureWidth(str, pf) {
  const key = pf.size + "|" + pf.weight + "|" + (pf.italic ? 1 : 0) + "|" + pf.family + "\0" + str;
  const cached = __amMeasureCache.get(key);
  if (cached !== undefined) return cached;
  const w = globalThis.__am.measureText(str, pf.size, pf.weight, pf.italic, pf.family).width;
  if (__amMeasureCache.size > 8192) __amMeasureCache.clear();
  __amMeasureCache.set(key, w);
  return w;
}

function __amAlignCode(a) {
  if (a === "left" || a === "start") return 0;
  if (a === "center") return 1;
  if (a === "right" || a === "end") return 2;
  const lo = String(a).toLowerCase();
  if (lo === "center") return 1;
  if (lo === "right" || lo === "end" || lo === "flex-end" || lo === "bottom") return 2;
  return 0;
}

function __amBaselineCode(b) {
  if (b === "alphabetic") return 0;
  if (b === "middle") return 2;
  if (b === "top" || b === "hanging") return 1;
  if (b === "bottom" || b === "ideographic") return 3;
  const lo = String(b).toLowerCase();
  if (lo === "top" || lo === "hanging") return 1;
  if (lo === "middle") return 2;
  if (lo === "bottom" || lo === "ideographic") return 3;
  return 0;
}

function __amIsIdentityMat(m) {
  return Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 &&
    Math.abs(m[3] - 1) < 1e-6 && Math.abs(m[4]) < 1e-6 && Math.abs(m[5]) < 1e-6;
}

function __amMakeGrad(kind, props) {
  const g = Object.assign({ __amGrad: kind, stops: [] }, props);
  g.addColorStop = (at, color) => {
    g.stops.push({ at: Math.max(0, Math.min(1, Number(at) || 0)), color: String(color) });
    g.stops.sort((a, b) => a.at - b.at);
  };
  return g;
}

function __amWalkPathPts(ops, fn) {
  for (let i = 0; i < ops.length; ) {
    const op = ops[i++];
    const pairs = op === __P_M || op === __P_L ? 1 : op === __P_Q ? 2 : op === __P_C ? 3 : 0;
    for (let k = 0; k < pairs; k++, i += 2) fn(ops, i);
  }
}

function __amTransformOps(ops, m) {
  if (!Array.isArray(ops)) return ops;
  const out = ops.slice();
  __amWalkPathPts(out, (o, i) => {
    const x = o[i], y = o[i + 1];
    o[i] = m[0] * x + m[2] * y + m[4];
    o[i + 1] = m[1] * x + m[3] * y + m[5];
  });
  return out;
}

// Replay layout table: [fixedFloatsAfterOp, alphaOffset, objOffsets, hasTrailingPath]
const __REPLAY_SPEC: Record<number, [number, number, number[], boolean]> = {
  [__OP_PUSH_MAT]: [6, -1, [], false],
  [__OP_POP_MAT]: [0, -1, [], false],
  [__OP_FILL_RRECT]: [12, 10, [5, 11], false],
  [__OP_STROKE_RRECT]: [11, 10, [], false],
  [__OP_FILL_PATH]: [10, 6, [1, 7, 8], true],
  [__OP_STROKE_PATH]: [14, 11, [4, 6, 12], true],
  [__OP_CLIP_PATH]: [3, -1, [1], true],
  [__OP_POP_CLIP]: [0, -1, [], false],
  [__OP_DRAW_TEXT]: [18, 16, [2, 8, 11, 17], false],
  [__OP_DRAW_IMAGE]: [10, 9, [0], false],
  [__OP_CLIP_RRECT]: [5, -1, [], false],
  [__OP_CLIP_RRECT_MAT]: [11, -1, [], false],
};

function __amMakeEncoder(shared) {
  let buf = shared ? __amCmdBuf : new Float32Array(2048);
  let len = 0;
  const objs = [];
  const ensure = (extra) => {
    if (len + extra <= buf.length) return;
    let cap = buf.length * 2;
    while (cap < len + extra) cap *= 2;
    const next = new Float32Array(cap);
    next.set(buf.subarray(0, len));
    buf = next;
    if (shared) __amCmdBuf = buf;
  };
  const addObj = (v) => { const idx = objs.length; objs.push(v); return idx; };
  const writeStyle = (fc, styleIdx) => {
    buf[len++] = styleIdx;
    if (fc) { buf[len++] = fc[0]; buf[len++] = fc[1]; buf[len++] = fc[2]; buf[len++] = fc[3]; }
    else { buf[len++] = 0; buf[len++] = 0; buf[len++] = 0; buf[len++] = 0; }
  };
  const writePath = (pData, svgIdx, pCount) => {
    buf[len++] = svgIdx;
    buf[len++] = pCount;
    for (let i = 0; i < pCount; i++) buf[len++] = pData[i];
  };
  const enc = {
    get buf() { return buf; },
    get len() { return len; },
    get objs() { return objs; },
    reset() { len = 0; objs.length = 0; },
    pushMat(m) {
      ensure(7);
      buf[len++] = __OP_PUSH_MAT;
      buf[len++] = m[0]; buf[len++] = m[1]; buf[len++] = m[2];
      buf[len++] = m[3]; buf[len++] = m[4]; buf[len++] = m[5];
    },
    popMat() { ensure(1); buf[len++] = __OP_POP_MAT; },
    fillRRect(x, y, w, h, r, style, alpha, shadow) {
      const fc = __amParseFastColor(style), styleIdx = fc ? -1 : addObj(style), shIdx = shadow ? addObj(shadow) : -1;
      ensure(13);
      buf[len++] = __OP_FILL_RRECT;
      buf[len++] = x; buf[len++] = y; buf[len++] = w; buf[len++] = h; buf[len++] = r;
      writeStyle(fc, styleIdx);
      buf[len++] = alpha; buf[len++] = shIdx;
    },
    strokeRRect(x, y, w, h, r, lw, fc, alpha) {
      ensure(12);
      buf[len++] = __OP_STROKE_RRECT;
      buf[len++] = x; buf[len++] = y; buf[len++] = w; buf[len++] = h; buf[len++] = r; buf[len++] = lw;
      buf[len++] = fc[0]; buf[len++] = fc[1]; buf[len++] = fc[2]; buf[len++] = fc[3]; buf[len++] = alpha;
    },
    fillPath(pData, style, rule, alpha, shadow) {
      const fc = __amParseFastColor(style), styleIdx = fc ? -1 : addObj(style), shIdx = shadow ? addObj(shadow) : -1;
      const isStr = typeof pData === "string";
      const svgIdx = isStr ? addObj(pData) : -1, pCount = isStr ? 0 : pData.length;
      ensure(11 + pCount);
      buf[len++] = __OP_FILL_PATH;
      buf[len++] = rule === "evenodd" ? 1 : 0;
      writeStyle(fc, styleIdx);
      buf[len++] = alpha; buf[len++] = shIdx;
      writePath(pData, svgIdx, pCount);
    },
    strokePath(pData, style, lw, cap, join, miter, dash, dashOff, alpha) {
      const fc = __amParseFastColor(style), styleIdx = fc ? -1 : addObj(style), dashIdx = dash ? addObj(dash) : -1;
      const isStr = typeof pData === "string";
      const svgIdx = isStr ? addObj(pData) : -1, pCount = isStr ? 0 : pData.length;
      ensure(15 + pCount);
      buf[len++] = __OP_STROKE_PATH;
      buf[len++] = lw;
      buf[len++] = cap === "round" ? 1 : cap === "square" ? 2 : 0;
      buf[len++] = join === "round" ? 1 : join === "bevel" ? 2 : 0;
      buf[len++] = miter; buf[len++] = dashIdx; buf[len++] = dashOff;
      writeStyle(fc, styleIdx);
      buf[len++] = alpha;
      writePath(pData, svgIdx, pCount);
    },
    clipPath(pData, rule) {
      const isStr = typeof pData === "string";
      const svgIdx = isStr ? addObj(pData) : -1, pCount = isStr ? 0 : pData.length;
      ensure(4 + pCount);
      buf[len++] = __OP_CLIP_PATH;
      buf[len++] = rule === "evenodd" ? 1 : 0;
      writePath(pData, svgIdx, pCount);
    },
    clipRRect(x, y, w, h, r) {
      ensure(6);
      buf[len++] = __OP_CLIP_RRECT;
      buf[len++] = x; buf[len++] = y; buf[len++] = w; buf[len++] = h; buf[len++] = r;
    },
    clipRRectMat(x, y, w, h, r, m) {
      ensure(12);
      buf[len++] = __OP_CLIP_RRECT_MAT;
      buf[len++] = x; buf[len++] = y; buf[len++] = w; buf[len++] = h; buf[len++] = r;
      buf[len++] = m[0]; buf[len++] = m[1]; buf[len++] = m[2];
      buf[len++] = m[3]; buf[len++] = m[4]; buf[len++] = m[5];
    },
    popClip() { ensure(1); buf[len++] = __OP_POP_CLIP; },
    drawTextFlat(str, x, y, isStroke, strokeWidth, pf, alignCode, baselineCode, style, alpha, shadow) {
      const sIdx = addObj(str);
      const famIdx = pf.family ? addObj(pf.family) : -1;
      const fc = __amParseFastColor(style), styleIdx = fc ? -1 : addObj(style);
      const shIdx = shadow ? addObj(shadow) : -1;
      ensure(19);
      buf[len++] = __OP_DRAW_TEXT;
      buf[len++] = x; buf[len++] = y; buf[len++] = sIdx;
      buf[len++] = isStroke ? 1 : 0; buf[len++] = strokeWidth;
      buf[len++] = pf.size; buf[len++] = pf.weight; buf[len++] = pf.italic ? 1 : 0;
      buf[len++] = famIdx; buf[len++] = alignCode; buf[len++] = baselineCode;
      writeStyle(fc, styleIdx);
      buf[len++] = alpha; buf[len++] = shIdx;
    },
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh, alpha) {
      const iIdx = addObj(img);
      ensure(11);
      buf[len++] = __OP_DRAW_IMAGE; buf[len++] = iIdx;
      buf[len++] = sx; buf[len++] = sy; buf[len++] = sw; buf[len++] = sh;
      buf[len++] = dx; buf[len++] = dy; buf[len++] = dw; buf[len++] = dh; buf[len++] = alpha;
    },
    replayVirtual(srcEnc, outerAlpha) {
      const sb = srcEnc.buf, slen = srcEnc.len, sobjs = srcEnc.objs;
      for (let pc = 0; pc < slen; ) {
        const op = sb[pc++];
        const spec = __REPLAY_SPEC[op];
        if (!spec) break;
        const fixed = spec[0], alphaOff = spec[1], objOffs = spec[2], hasPath = spec[3];
        const pCount = hasPath ? sb[pc + fixed - 1] : 0;
        const total = fixed + pCount;
        ensure(1 + total);
        buf[len++] = op;
        const base = len;
        for (let k = 0; k < total; k++) buf[len++] = sb[pc++];
        if (alphaOff >= 0) buf[base + alphaOff] *= outerAlpha;
        for (let j = 0; j < objOffs.length; j++) {
          const p = base + objOffs[j];
          if (buf[p] >= 0) buf[p] = addObj(sobjs[buf[p]]);
        }
      }
    },
  };
  return enc;
}

const __CTX_PROPS: [string, string, number][] = [
  // kind: 0=raw, 1=str, 2=num0, 3=pos, 4=nonNeg, 5=unit
  ["globalAlpha", "alpha", 5], ["fillStyle", "fillStyle", 0], ["strokeStyle", "strokeStyle", 0],
  ["lineWidth", "lineWidth", 3], ["lineCap", "lineCap", 1], ["lineJoin", "lineJoin", 1],
  ["miterLimit", "miterLimit", 3], ["lineDashOffset", "dashOffset", 2], ["shadowBlur", "shadowBlur", 4],
  ["shadowColor", "shadowColor", 1], ["shadowOffsetX", "shadowOffsetX", 2], ["shadowOffsetY", "shadowOffsetY", 2],
  ["textAlign", "textAlign", 1], ["textBaseline", "textBaseline", 1],
  ["globalCompositeOperation", "composite", 1], ["filter", "filter", 1],
];

function __amNewState() {
  return {
    mat: [1, 0, 0, 1, 0, 0], matId: true, alpha: 1, fillStyle: "#000000", strokeStyle: "#000000",
    lineWidth: 1, lineCap: "butt", lineJoin: "miter", miterLimit: 10, dash: null, dashOffset: 0,
    shadowBlur: 0, shadowColor: "rgba(0,0,0,0)", shadowOffsetX: 0, shadowOffsetY: 0,
    font: "16px sans-serif", parsedFont: __DEFAULT_FONT,
    textAlign: "start", textBaseline: "alphabetic", letterSpacing: 0, composite: "source-over", filter: "none", clips: 0,
  };
}

function __amResetState(s) {
  const m = s.mat;
  m[0] = 1; m[1] = 0; m[2] = 0; m[3] = 1; m[4] = 0; m[5] = 0;
  s.matId = true; s.alpha = 1; s.fillStyle = "#000000"; s.strokeStyle = "#000000";
  s.lineWidth = 1; s.lineCap = "butt"; s.lineJoin = "miter"; s.miterLimit = 10; s.dash = null; s.dashOffset = 0;
  s.shadowBlur = 0; s.shadowColor = "rgba(0,0,0,0)"; s.shadowOffsetX = 0; s.shadowOffsetY = 0;
  s.font = "16px sans-serif"; s.parsedFont = __DEFAULT_FONT;
  s.textAlign = "start"; s.textBaseline = "alphabetic"; s.letterSpacing = 0; s.composite = "source-over"; s.filter = "none"; s.clips = 0;
}

function __amCopyState(dst, src) {
  const dm = dst.mat, sm = src.mat;
  dm[0] = sm[0]; dm[1] = sm[1]; dm[2] = sm[2]; dm[3] = sm[3]; dm[4] = sm[4]; dm[5] = sm[5];
  dst.matId = src.matId; dst.alpha = src.alpha; dst.fillStyle = src.fillStyle; dst.strokeStyle = src.strokeStyle;
  dst.lineWidth = src.lineWidth; dst.lineCap = src.lineCap; dst.lineJoin = src.lineJoin; dst.miterLimit = src.miterLimit;
  dst.dash = src.dash ? src.dash.slice() : null; dst.dashOffset = src.dashOffset;
  dst.shadowBlur = src.shadowBlur; dst.shadowColor = src.shadowColor; dst.shadowOffsetX = src.shadowOffsetX; dst.shadowOffsetY = src.shadowOffsetY;
  dst.font = src.font; dst.parsedFont = src.parsedFont;
  dst.textAlign = src.textAlign; dst.textBaseline = src.textBaseline; dst.letterSpacing = src.letterSpacing;
  dst.composite = src.composite; dst.filter = src.filter; dst.clips = src.clips;
}

const __amCtxProto: any = {
  get font() { return this._s.font; },
  set font(v) { const sv = String(v); if (sv !== this._s.font) { this._s.font = sv; this._s.parsedFont = __amParseFont(sv); } },
  get letterSpacing() { return this._s.letterSpacing + "px"; },
  set letterSpacing(v) { const n = typeof v === "number" ? v : parseFloat(String(v)); this._s.letterSpacing = Number.isFinite(n) ? n : 0; },

  _beginMat() {
    const s = this._s;
    if (s.matId) return 0;
    const m = s.mat;
    if (Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-9) return -1;
    this._enc.pushMat(m);
    return 1;
  },
  _shadow() {
    const s = this._s;
    return s.shadowBlur > 0 || s.shadowOffsetX !== 0 || s.shadowOffsetY !== 0
      ? { blur: s.shadowBlur, ox: s.shadowOffsetX, oy: s.shadowOffsetY, color: s.shadowColor }
      : null;
  },
  _drawTextRun(str, x, y, isStroke) {
    const s = String(str), st = this._s, pf = st.parsedFont;
    const style = isStroke ? st.strokeStyle : st.fillStyle;
    const sw = isStroke ? st.lineWidth : 0;
    const baseCode = __amBaselineCode(st.textBaseline);
    const sh = this._shadow();
    if (st.letterSpacing && s.length > 1) {
      const chars = Array.from(s), totalW = this.measureText(s).width;
      const ac = __amAlignCode(st.textAlign);
      let cx = x - (ac === 1 ? totalW / 2 : ac === 2 ? totalW : 0);
      const ms = this._beginMat();
      if (ms < 0) return;
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        this._enc.drawTextFlat(ch, cx, y, isStroke, sw, pf, 0, baseCode, style, st.alpha, sh);
        cx += __amMeasureWidth(ch, pf) + st.letterSpacing;
      }
      if (ms > 0) this._enc.popMat();
      return;
    }
    const ms = this._beginMat();
    if (ms < 0) return;
    this._enc.drawTextFlat(s, x, y, isStroke, sw, pf, __amAlignCode(st.textAlign), baseCode, style, st.alpha, sh);
    if (ms > 0) this._enc.popMat();
  },

  save() {
    const depth = this._stackDepth;
    let slot = this._stack[depth];
    if (!slot) { slot = __amNewState(); this._stack[depth] = slot; }
    __amCopyState(slot, this._s);
    this._stackDepth = depth + 1;
  },
  restore() {
    if (this._stackDepth <= 0) return;
    const prev = this._stack[--this._stackDepth];
    while (this._s.clips > prev.clips) { this._enc.popClip(); this._s.clips--; this._totalClips--; }
    __amCopyState(this._s, prev);
  },

  translate(x, y) {
    if (x === 0 && y === 0) return;
    const m = this._s.mat;
    m[4] += m[0] * x + m[2] * y;
    m[5] += m[1] * x + m[3] * y;
    this._s.matId = false;
  },
  scale(sx, sy = sx) {
    if (sx === 1 && sy === 1) return;
    const m = this._s.mat;
    m[0] *= sx; m[1] *= sx; m[2] *= sy; m[3] *= sy;
    this._s.matId = false;
  },
  rotate(rad) {
    if (rad === 0) return;
    const c = Math.cos(rad), s = Math.sin(rad), m = this._s.mat;
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    m[0] = m0 * c + m2 * s; m[1] = m1 * c + m3 * s;
    m[2] = m2 * c - m0 * s; m[3] = m3 * c - m1 * s;
    this._s.matId = false;
  },
  transform(a, b, c, d, e, f) {
    const m = this._s.mat;
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    m[0] = m0 * a + m2 * b; m[1] = m1 * a + m3 * b;
    m[2] = m0 * c + m2 * d; m[3] = m1 * c + m3 * d;
    m[4] = m0 * e + m2 * f + m[4]; m[5] = m1 * e + m3 * f + m[5];
    this._s.matId = false;
  },
  setTransform(a, b, c, d, e, f) {
    const m = this._s.mat;
    if (typeof a === "object" && a) {
      m[0] = a.a ?? 1; m[1] = a.b ?? 0; m[2] = a.c ?? 0; m[3] = a.d ?? 1; m[4] = a.e ?? 0; m[5] = a.f ?? 0;
    } else {
      m[0] = a; m[1] = b; m[2] = c; m[3] = d; m[4] = e; m[5] = f;
    }
    this._s.matId = __amIsIdentityMat(m);
  },
  resetTransform() {
    const m = this._s.mat;
    m[0] = 1; m[1] = 0; m[2] = 0; m[3] = 1; m[4] = 0; m[5] = 0;
    this._s.matId = true;
  },
  getTransform() { const m = this._s.mat; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; },

  setLineDash(segs) { this._s.dash = Array.isArray(segs) && segs.length ? segs.slice() : null; },
  getLineDash() { return this._s.dash ? this._s.dash.slice() : []; },

  createLinearGradient(x0, y0, x1, y1) { return __amMakeGrad("linear", { x0, y0, x1, y1 }); },
  createRadialGradient(x0, y0, r0, x1, y1, r1) { return __amMakeGrad("radial", { x0, y0, r0, x1, y1, r1 }); },
  createConicGradient(angle, x, y) { return __amMakeGrad("conic", { angle, x, y }); },
  createPattern(img, rep = "repeat") { return { __amPattern: true, img, rep }; },

  beginPath() { this._path._reset(); },
  moveTo(x, y) { this._path.moveTo(x, y); },
  lineTo(x, y) { this._path.lineTo(x, y); },
  quadraticCurveTo(cpx, cpy, x, y) { this._path.quadraticCurveTo(cpx, cpy, x, y); },
  bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { this._path.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y); },
  arc(cx, cy, r, s, e, ccw) { this._path.arc(cx, cy, r, s, e, ccw); },
  ellipse(cx, cy, rx, ry, rot, s, e, ccw) { this._path.ellipse(cx, cy, rx, ry, rot, s, e, ccw); },
  arcTo(x1, y1, x2, y2, r) { this._path.arcTo(x1, y1, x2, y2, r); },
  rect(x, y, w, h) { this._path.rect(x, y, w, h); },
  roundRect(x, y, w, h, radii) { this._path.roundRect(x, y, w, h, radii); },
  closePath() { this._path.closePath(); },

  fill(arg0, arg1) {
    let target = this._path, rule = "nonzero";
    if (arg0) {
      if (arg0._ops || arg0._svg) { target = arg0; if (typeof arg1 === "string") rule = arg1; }
      else if (typeof arg0 === "string") { rule = arg0; }
    }
    const pData = target._svg !== null ? target._svg : target._ops;
    if (!pData || (Array.isArray(pData) && !pData.length)) return;
    const st = this._s;
    if (st.fillStyle && st.fillStyle.__amPattern && st.fillStyle.img) {
      const img = st.fillStyle.img, iw = img.width || 256, ih = img.height || 256;
      let minX = 0, minY = 0, maxX = 2000, maxY = 1200;
      if (Array.isArray(pData) && pData.length >= 3) {
        minX = minY = Infinity; maxX = maxY = -Infinity;
        __amWalkPathPts(pData, (o, i) => {
          if (o[i] < minX) minX = o[i]; if (o[i] > maxX) maxX = o[i];
          if (o[i + 1] < minY) minY = o[i + 1]; if (o[i + 1] > maxY) maxY = o[i + 1];
        });
      }
      this.save(); this.clip(target, rule);
      for (let ty = Math.floor(minY / ih) * ih; ty < maxY; ty += ih) {
        for (let tx = Math.floor(minX / iw) * iw; tx < maxX; tx += iw) this.drawImage(img, tx, ty, iw, ih);
      }
      this.restore();
      return;
    }
    if (target._shape) {
      const ms = this._beginMat();
      if (ms < 0) return;
      const sh = target._shape;
      this._enc.fillRRect(sh.x, sh.y, sh.w, sh.h, sh.r, st.fillStyle, st.alpha, this._shadow());
      if (ms > 0) this._enc.popMat();
      return;
    }
    if (rule !== "evenodd" && target._shapesValid && !target._hasPendingMove && target._shapes && target._shapes.length && typeof st.fillStyle === "string") {
      const ms = this._beginMat();
      if (ms < 0) return;
      const shShadow = this._shadow(), shapes = target._shapes;
      for (let i = 0; i < shapes.length; i++) {
        const sh = shapes[i];
        this._enc.fillRRect(sh.x, sh.y, sh.w, sh.h, sh.r, st.fillStyle, st.alpha, shShadow);
      }
      if (ms > 0) this._enc.popMat();
      return;
    }
    const ms = this._beginMat();
    if (ms < 0) return;
    this._enc.fillPath(pData, st.fillStyle, rule, st.alpha, this._shadow());
    if (ms > 0) this._enc.popMat();
  },
  stroke(arg0) {
    const target = arg0 && (arg0._ops || arg0._svg) ? arg0 : this._path;
    const pData = target._svg !== null ? target._svg : target._ops;
    if (!pData || (Array.isArray(pData) && !pData.length)) return;
    const st = this._s;
    if (!st.dash) {
      const fastOne = target._shape;
      const fastMany = !fastOne && target._shapesValid && !target._hasPendingMove && target._shapes && target._shapes.length ? target._shapes : null;
      if (fastOne || fastMany) {
        const fc = __amParseFastColor(st.strokeStyle);
        if (fc) {
          const ms = this._beginMat();
          if (ms < 0) return;
          if (fastOne) {
            this._enc.strokeRRect(fastOne.x, fastOne.y, fastOne.w, fastOne.h, fastOne.r, st.lineWidth, fc, st.alpha);
          } else {
            for (let i = 0; i < fastMany.length; i++) {
              const sh = fastMany[i];
              this._enc.strokeRRect(sh.x, sh.y, sh.w, sh.h, sh.r, st.lineWidth, fc, st.alpha);
            }
          }
          if (ms > 0) this._enc.popMat();
          return;
        }
      }
    }
    const ms = this._beginMat();
    if (ms < 0) return;
    this._enc.strokePath(pData, st.strokeStyle, st.lineWidth, st.lineCap, st.lineJoin, st.miterLimit, st.dash, st.dashOffset, st.alpha);
    if (ms > 0) this._enc.popMat();
  },
  clip(arg0, arg1) {
    let target = this._path, rule = "nonzero";
    if (arg0) {
      if (arg0._ops || arg0._svg) { target = arg0; if (typeof arg1 === "string") rule = arg1; }
      else if (typeof arg0 === "string") { rule = arg0; }
    }
    const st = this._s;
    if (target._shape) {
      const m = st.mat, sh = target._shape;
      if (Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && m[0] > 0 && Math.abs(m[0] - m[3]) < 1e-5) {
        const s = m[0];
        this._enc.clipRRect(sh.x * s + m[4], sh.y * s + m[5], sh.w * s, sh.h * s, sh.r * s);
        st.clips++; this._totalClips++;
        return;
      }
      if (Math.abs(m[0] * m[3] - m[1] * m[2]) > 1e-9) {
        this._enc.clipRRectMat(sh.x, sh.y, sh.w, sh.h, sh.r, m);
        st.clips++; this._totalClips++;
        return;
      }
    }
    let pData = target._svg !== null ? target._svg : target._ops;
    if (!pData || (Array.isArray(pData) && !pData.length)) return;
    if (Array.isArray(pData) && !st.matId) pData = __amTransformOps(pData, st.mat);
    this._enc.clipPath(pData, rule);
    st.clips++; this._totalClips++;
  },

  fillRect(x, y, w, h) {
    const st = this._s;
    if (st.fillStyle && st.fillStyle.__amPattern && st.fillStyle.img) {
      const r = new Path2D(); r.rect(x, y, w, h); this.fill(r); return;
    }
    const ms = this._beginMat();
    if (ms < 0) return;
    this._enc.fillRRect(x, y, w, h, 0, st.fillStyle, st.alpha, this._shadow());
    if (ms > 0) this._enc.popMat();
  },
  strokeRect(x, y, w, h) {
    const st = this._s;
    const fc = !st.dash ? __amParseFastColor(st.strokeStyle) : null;
    if (fc) {
      const ms = this._beginMat();
      if (ms < 0) return;
      this._enc.strokeRRect(x, y, w, h, 0, st.lineWidth, fc, st.alpha);
      if (ms > 0) this._enc.popMat();
      return;
    }
    const r = new Path2D(); r.rect(x, y, w, h);
    const ms = this._beginMat();
    if (ms < 0) return;
    this._enc.strokePath(r._ops, st.strokeStyle, st.lineWidth, st.lineCap, st.lineJoin, st.miterLimit, st.dash, st.dashOffset, st.alpha);
    if (ms > 0) this._enc.popMat();
  },
  clearRect(x, y, w, h) {
    if (this._isVirtual && this.canvas && x <= 0 && y <= 0 && w >= this.canvas.width && h >= this.canvas.height) this._enc.reset();
  },

  measureText(str) {
    const s = String(str), st = this._s, pf = st.parsedFont;
    let width = 0;
    if (st.letterSpacing && s.length > 1) {
      const chars = Array.from(s);
      for (let i = 0; i < chars.length; i++) {
        width += __amMeasureWidth(chars[i], pf);
        if (i < chars.length - 1) width += st.letterSpacing;
      }
    } else {
      width = __amMeasureWidth(s, pf);
    }
    return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: pf.size * 0.8, actualBoundingBoxDescent: pf.size * 0.2 };
  },
  fillText(str, x, y) { this._drawTextRun(str, x, y, false); },
  strokeText(str, x, y) { this._drawTextRun(str, x, y, true); },

  drawImage(img, a1, a2, a3, a4, a5, a6, a7, a8) {
    if (!img) return;
    const iw = img.width || 0, ih = img.height || 0;
    let sx = 0, sy = 0, sw = iw, sh = ih, dx = 0, dy = 0, dw = iw, dh = ih;
    if (arguments.length === 3) { dx = a1; dy = a2; }
    else if (arguments.length === 5) { dx = a1; dy = a2; dw = a3; dh = a4; }
    else if (arguments.length >= 9) { sx = a1; sy = a2; sw = a3; sh = a4; dx = a5; dy = a6; dw = a7; dh = a8; }
    if (img.__amVirtualCanvas && img._enc) {
      this.save(); this.beginPath(); this.rect(dx, dy, dw, dh); this.clip();
      const scaleX = sw > 0 ? dw / sw : 1, scaleY = sh > 0 ? dh / sh : 1;
      this.translate(dx - sx * scaleX, dy - sy * scaleY); this.scale(scaleX, scaleY);
      const outerAlpha = this._s.alpha;
      const ms = this._beginMat();
      if (ms >= 0) {
        this._enc.replayVirtual(img._enc, outerAlpha);
        if (ms > 0) this._enc.popMat();
      }
      this.restore();
      return;
    }
    if (img.__amAsset === "image" || img.__amAsset === "gif") {
      const ms = this._beginMat();
      if (ms < 0) return;
      this._enc.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh, this._s.alpha);
      if (ms > 0) this._enc.popMat();
    }
  },

  __flush() {
    while (this._totalClips > 0) { this._enc.popClip(); this._totalClips--; }
    if (this._commit && this._enc.len > 0) this._commit(this._enc.buf, this._enc.len, this._enc.objs);
    this._enc.reset();
    this._commit = null;
  },
};

for (const [prop, field, kind] of __CTX_PROPS) {
  Object.defineProperty(__amCtxProto, prop, {
    enumerable: true,
    get() { return this._s[field]; },
    set(v) {
      if (kind === 0) this._s[field] = v;
      else if (kind === 1) this._s[field] = String(v);
      else if (kind === 2) this._s[field] = Number(v) || 0;
      else if (kind === 3) { const n = Number(v); if (n > 0) this._s[field] = n; }
      else if (kind === 4) this._s[field] = Math.max(0, Number(v) || 0);
      else { const n = Number(v); if (n >= 0 && n <= 1) this._s[field] = n; }
    },
  });
}

const __amSharedEnc = __amMakeEncoder(true);
let __amMainCtx: any = null;

function __amWrapCanvas2D(commitFn, virtualEnc) {
  if (!virtualEnc) {
    if (!__amMainCtx) {
      __amMainCtx = Object.create(__amCtxProto);
      __amMainCtx._enc = __amSharedEnc;
      __amMainCtx._s = __amNewState();
      __amMainCtx._stack = [];
      __amMainCtx._stackDepth = 0;
      __amMainCtx._path = new Path2D();
      __amMainCtx._totalClips = 0;
      __amMainCtx._isVirtual = false;
      __amMainCtx._commit = null;
    } else {
      __amResetState(__amMainCtx._s);
      __amMainCtx._stackDepth = 0;
      __amMainCtx._path._reset();
      __amMainCtx._totalClips = 0;
      __amSharedEnc.reset();
    }
    __amMainCtx._commit = commitFn;
    return __amMainCtx;
  }
  const ctx = Object.create(__amCtxProto);
  ctx._enc = virtualEnc;
  ctx._s = __amNewState();
  ctx._stack = [];
  ctx._stackDepth = 0;
  ctx._path = new Path2D();
  ctx._totalClips = 0;
  ctx._isVirtual = true;
  ctx._commit = commitFn;
  return ctx;
}

export function createVirtualCanvas(width, height) {
  const vEnc = __amMakeEncoder(false);
  const vc = {
    __amVirtualCanvas: true, width, height, _enc: vEnc,
    getContext(kind) {
      if (kind !== "2d") return null;
      vEnc.reset();
      const vctx = __amWrapCanvas2D(null, vEnc);
      vctx.canvas = vc;
      return vctx;
    },
  };
  return vc;
}

export const Canvas = "Canvas", PixelCanvas = "PixelCanvas";

globalThis.__amWrapCanvas2D = __amWrapCanvas2D;
