// Pure-JS HTML5 Canvas 2D runtime, Path2D, and createVirtualCanvas
// ("anonmotion/canvas", "anon:canvas").
declare const globalThis: any;
const __OP_PUSH_MAT = 1, __OP_POP_MAT = 2, __OP_FILL_RRECT = 3, __OP_STROKE_RRECT = 4,
  __OP_FILL_PATH = 5, __OP_STROKE_PATH = 6, __OP_CLIP_PATH = 7, __OP_POP_CLIP = 8,
  __OP_DRAW_TEXT = 9, __OP_DRAW_IMAGE = 10, __OP_CLIP_RRECT = 11;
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
    this._pendingMove = null;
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
      this._pendingMove = arg._pendingMove ? Object.assign({}, arg._pendingMove) : null;
      this._cx = arg._cx; this._cy = arg._cy; this._sx = arg._sx; this._sy = arg._sy;
      this._hasPt = arg._hasPt;
    }
  }
  _invalidate(keepShapes = false) {
    this._svg = null;
    this._shape = null;
    if (!keepShapes) { this._shapesValid = false; this._pendingMove = null; }
  }
  _isEmpty() { return !this._hasPt && this._ops.length === 0 && this._svg === null; }
  moveTo(x, y) {
    this._invalidate(true);
    if (this._pendingMove) this._shapesValid = false;
    if (this._shapesValid) this._pendingMove = { x, y };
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
    const empty = this._isEmpty(), pm = this._pendingMove;
    this._pendingMove = null;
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
    } else if (this._shapesValid && fullCircle && (!pm || Math.hypot(pm.x - sx, pm.y - sy) < 1e-2)) {
      (this._shapes ||= []).push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, r });
    } else {
      this._shapesValid = false;
    }
  }
  ellipse(cx, cy, rx, ry, rot, startAngle, endAngle, ccw = false) {
    const empty = this._isEmpty();
    this._pendingMove = null;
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

function __amParseFont(str) {
  let size = 16, weight = 400, italic = false, family = "";
  if (typeof str !== "string" || !str) return { size, weight, italic, family };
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
  return { size, weight, italic, family };
}

const __amMulMat = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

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
  [__OP_DRAW_IMAGE]: [10, 9, [0], false],
  [__OP_CLIP_RRECT]: [5, -1, [], false],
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
  const prepPath = (pData) => {
    const isStr = typeof pData === "string";
    return [isStr ? addObj(pData) : -1, isStr ? 0 : pData.length];
  };
  const enc = {
    get buf() { return buf; },
    get len() { return len; },
    get objs() { return objs; },
    reset() { len = 0; objs.length = 0; },
    pushMat(m) {
      ensure(7);
      buf[len++] = __OP_PUSH_MAT;
      for (let i = 0; i < 6; i++) buf[len++] = m[i];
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
      const [svgIdx, pCount] = prepPath(pData);
      ensure(11 + pCount);
      buf[len++] = __OP_FILL_PATH;
      buf[len++] = rule === "evenodd" ? 1 : 0;
      writeStyle(fc, styleIdx);
      buf[len++] = alpha; buf[len++] = shIdx;
      writePath(pData, svgIdx, pCount);
    },
    strokePath(pData, style, lw, cap, join, miter, dash, dashOff, alpha) {
      const fc = __amParseFastColor(style), styleIdx = fc ? -1 : addObj(style), dashIdx = dash ? addObj(dash) : -1;
      const [svgIdx, pCount] = prepPath(pData);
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
      const [svgIdx, pCount] = prepPath(pData);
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
    popClip() { ensure(1); buf[len++] = __OP_POP_CLIP; },
    drawText(str, x, y, opts) {
      const sIdx = addObj(str), oIdx = addObj(opts);
      ensure(5);
      buf[len++] = __OP_DRAW_TEXT;
      buf[len++] = x; buf[len++] = y; buf[len++] = sIdx; buf[len++] = oIdx;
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
        if (op === __OP_DRAW_TEXT) {
          const x = sb[pc++], y = sb[pc++], sIdx = sb[pc++], orig = sobjs[sb[pc++]];
          enc.drawText(sobjs[sIdx], x, y, Object.assign({}, orig, { alpha: (orig.alpha ?? 1) * outerAlpha }));
          continue;
        }
        const spec = __REPLAY_SPEC[op];
        if (!spec) break;
        const [fixed, alphaOff, objOffs, hasPath] = spec;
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

function __amWrapCanvas2D(commitFn, virtualEnc) {
  const enc = virtualEnc || __amMakeEncoder(true);
  let state: any = {
    mat: [1, 0, 0, 1, 0, 0], alpha: 1, fillStyle: "#000000", strokeStyle: "#000000",
    lineWidth: 1, lineCap: "butt", lineJoin: "miter", miterLimit: 10, dash: null, dashOffset: 0,
    shadowBlur: 0, shadowColor: "rgba(0,0,0,0)", shadowOffsetX: 0, shadowOffsetY: 0,
    font: "16px sans-serif", parsedFont: { size: 16, weight: 400, italic: false, family: "" },
    textAlign: "start", textBaseline: "alphabetic", letterSpacing: 0, composite: "source-over", filter: "none", clips: 0,
  };
  const stack = [];
  let path = new Path2D(), totalClips = 0;

  const isIdentity = (m) =>
    Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 &&
    Math.abs(m[3] - 1) < 1e-6 && Math.abs(m[4]) < 1e-6 && Math.abs(m[5]) < 1e-6;

  const withMat = (fn) => {
    const m = state.mat;
    if (Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-9) return;
    if (isIdentity(m)) { fn(); return; }
    enc.pushMat(m); fn(); enc.popMat();
  };

  const getShadow = () =>
    state.shadowBlur > 0 || state.shadowOffsetX !== 0 || state.shadowOffsetY !== 0
      ? { blur: state.shadowBlur, ox: state.shadowOffsetX, oy: state.shadowOffsetY, color: state.shadowColor }
      : null;

  const resolvePathArg = (arg0, arg1) => {
    if (arg0 && (arg0._ops || arg0._svg)) return [arg0, typeof arg1 === "string" ? arg1 : "nonzero"];
    return [path, typeof arg0 === "string" ? arg0 : "nonzero"];
  };

  const drawTextRun = (str, x, y, isStroke) => {
    const s = String(str), pf = state.parsedFont;
    const baseOpts: any = isStroke
      ? { strokeColor: state.strokeStyle, strokeWidth: state.lineWidth }
      : { fillColor: state.fillStyle };
    Object.assign(baseOpts, {
      fontSize: pf.size, fontWeight: pf.weight, italic: pf.italic, fontFamily: pf.family,
      baseline: state.textBaseline, alpha: state.alpha, shadow: getShadow(),
    });
    if (state.letterSpacing && s.length > 1) {
      const chars = Array.from(s), totalW = ctx.measureText(s).width;
      let cx = x - (state.textAlign === "center" ? totalW / 2 : state.textAlign === "right" || state.textAlign === "end" ? totalW : 0);
      withMat(() => {
        for (const ch of chars) {
          enc.drawText(ch, cx, y, Object.assign({ align: "left" }, baseOpts));
          cx += globalThis.__am.measureText(ch, pf.size, pf.weight, pf.italic, pf.family).width + state.letterSpacing;
        }
      });
      return;
    }
    baseOpts.align = state.textAlign;
    withMat(() => enc.drawText(s, x, y, baseOpts));
  };

  const ctx: any = {
    get font() { return state.font; },
    set font(v) { state.font = String(v); state.parsedFont = __amParseFont(state.font); },
    get letterSpacing() { return state.letterSpacing + "px"; },
    set letterSpacing(v) { const n = typeof v === "number" ? v : parseFloat(String(v)); state.letterSpacing = Number.isFinite(n) ? n : 0; },

    save() { stack.push(Object.assign({}, state, { mat: state.mat.slice(), dash: state.dash ? state.dash.slice() : null })); },
    restore() {
      if (!stack.length) return;
      const prev = stack.pop();
      while (state.clips > prev.clips) { enc.popClip(); state.clips--; totalClips--; }
      state = prev;
    },

    translate(x, y) { state.mat = __amMulMat(state.mat, [1, 0, 0, 1, x, y]); },
    scale(sx, sy = sx) { state.mat = __amMulMat(state.mat, [sx, 0, 0, sy, 0, 0]); },
    rotate(rad) { const c = Math.cos(rad), s = Math.sin(rad); state.mat = __amMulMat(state.mat, [c, s, -s, c, 0, 0]); },
    transform(a, b, c, d, e, f) { state.mat = __amMulMat(state.mat, [a, b, c, d, e, f]); },
    setTransform(a, b, c, d, e, f) {
      state.mat = typeof a === "object" && a ? [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0] : [a, b, c, d, e, f];
    },
    resetTransform() { state.mat = [1, 0, 0, 1, 0, 0]; },
    getTransform() { const m = state.mat; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; },

    setLineDash(segs) { state.dash = Array.isArray(segs) && segs.length ? segs.slice() : null; },
    getLineDash() { return state.dash ? state.dash.slice() : []; },

    createLinearGradient(x0, y0, x1, y1) { return __amMakeGrad("linear", { x0, y0, x1, y1 }); },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { return __amMakeGrad("radial", { x0, y0, r0, x1, y1, r1 }); },
    createConicGradient(angle, x, y) { return __amMakeGrad("conic", { angle, x, y }); },
    createPattern(img, rep = "repeat") { return { __amPattern: true, img, rep }; },

    beginPath() { path = new Path2D(); },
    moveTo(x, y) { path.moveTo(x, y); },
    lineTo(x, y) { path.lineTo(x, y); },
    quadraticCurveTo(cpx, cpy, x, y) { path.quadraticCurveTo(cpx, cpy, x, y); },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { path.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y); },
    arc(cx, cy, r, s, e, ccw) { path.arc(cx, cy, r, s, e, ccw); },
    ellipse(cx, cy, rx, ry, rot, s, e, ccw) { path.ellipse(cx, cy, rx, ry, rot, s, e, ccw); },
    arcTo(x1, y1, x2, y2, r) { path.arcTo(x1, y1, x2, y2, r); },
    rect(x, y, w, h) { path.rect(x, y, w, h); },
    roundRect(x, y, w, h, radii) { path.roundRect(x, y, w, h, radii); },
    closePath() { path.closePath(); },

    fill(arg0, arg1) {
      const [target, rule] = resolvePathArg(arg0, arg1);
      const pData = target._svg !== null ? target._svg : target._ops;
      if (!pData || (Array.isArray(pData) && !pData.length)) return;
      if (state.fillStyle && state.fillStyle.__amPattern && state.fillStyle.img) {
        const img = state.fillStyle.img, iw = img.width || 256, ih = img.height || 256;
        let minX = 0, minY = 0, maxX = 2000, maxY = 1200;
        if (Array.isArray(pData) && pData.length >= 3) {
          minX = minY = Infinity; maxX = maxY = -Infinity;
          __amWalkPathPts(pData, (o, i) => {
            if (o[i] < minX) minX = o[i]; if (o[i] > maxX) maxX = o[i];
            if (o[i + 1] < minY) minY = o[i + 1]; if (o[i + 1] > maxY) maxY = o[i + 1];
          });
        }
        ctx.save(); ctx.clip(target, rule);
        for (let ty = Math.floor(minY / ih) * ih; ty < maxY; ty += ih) {
          for (let tx = Math.floor(minX / iw) * iw; tx < maxX; tx += iw) ctx.drawImage(img, tx, ty, iw, ih);
        }
        ctx.restore();
        return;
      }
      const fastShapes = target._shape ? [target._shape]
        : (rule !== "evenodd" && target._shapesValid && !target._pendingMove && target._shapes?.length && typeof state.fillStyle === "string") ? target._shapes : null;
      if (fastShapes) {
        const shShadow = getShadow();
        withMat(() => { for (const sh of fastShapes) enc.fillRRect(sh.x, sh.y, sh.w, sh.h, sh.r, state.fillStyle, state.alpha, shShadow); });
        return;
      }
      withMat(() => enc.fillPath(pData, state.fillStyle, rule, state.alpha, getShadow()));
    },
    stroke(arg0) {
      const [target] = resolvePathArg(arg0, undefined);
      const pData = target._svg !== null ? target._svg : target._ops;
      if (!pData || (Array.isArray(pData) && !pData.length)) return;
      const fastShapes = !state.dash && (target._shape ? [target._shape] : target._shapesValid && !target._pendingMove && target._shapes?.length ? target._shapes : null);
      if (fastShapes) {
        const fc = __amParseFastColor(state.strokeStyle);
        if (fc) {
          withMat(() => { for (const sh of fastShapes) enc.strokeRRect(sh.x, sh.y, sh.w, sh.h, sh.r, state.lineWidth, fc, state.alpha); });
          return;
        }
      }
      withMat(() => enc.strokePath(pData, state.strokeStyle, state.lineWidth, state.lineCap, state.lineJoin, state.miterLimit, state.dash, state.dashOffset, state.alpha));
    },
    clip(arg0, arg1) {
      const [target, rule] = resolvePathArg(arg0, arg1);
      if (target._shape) {
        const m = state.mat;
        if (Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && m[0] > 0 && Math.abs(m[0] - m[3]) < 1e-5) {
          const s = m[0], sh = target._shape;
          enc.clipRRect(sh.x * s + m[4], sh.y * s + m[5], sh.w * s, sh.h * s, sh.r * s);
          state.clips++; totalClips++;
          return;
        }
      }
      let pData = target._svg !== null ? target._svg : target._ops;
      if (!pData || (Array.isArray(pData) && !pData.length)) return;
      if (Array.isArray(pData) && !isIdentity(state.mat)) pData = __amTransformOps(pData, state.mat);
      enc.clipPath(pData, rule);
      state.clips++; totalClips++;
    },

    fillRect(x, y, w, h) {
      if (state.fillStyle && state.fillStyle.__amPattern && state.fillStyle.img) {
        const r = new Path2D(); r.rect(x, y, w, h); ctx.fill(r); return;
      }
      withMat(() => enc.fillRRect(x, y, w, h, 0, state.fillStyle, state.alpha, getShadow()));
    },
    strokeRect(x, y, w, h) {
      const fc = !state.dash ? __amParseFastColor(state.strokeStyle) : null;
      if (fc) { withMat(() => enc.strokeRRect(x, y, w, h, 0, state.lineWidth, fc, state.alpha)); return; }
      const r = new Path2D(); r.rect(x, y, w, h);
      withMat(() => enc.strokePath(r._ops, state.strokeStyle, state.lineWidth, state.lineCap, state.lineJoin, state.miterLimit, state.dash, state.dashOffset, state.alpha));
    },
    clearRect(x, y, w, h) {
      if (virtualEnc && ctx.canvas && x <= 0 && y <= 0 && w >= ctx.canvas.width && h >= ctx.canvas.height) virtualEnc.reset();
    },

    measureText(str) {
      const s = String(str), pf = state.parsedFont;
      let width = 0;
      if (state.letterSpacing && s.length > 1) {
        const chars = Array.from(s);
        for (let i = 0; i < chars.length; i++) {
          width += globalThis.__am.measureText(chars[i], pf.size, pf.weight, pf.italic, pf.family).width;
          if (i < chars.length - 1) width += state.letterSpacing;
        }
      } else {
        width = globalThis.__am.measureText(s, pf.size, pf.weight, pf.italic, pf.family).width;
      }
      return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: pf.size * 0.8, actualBoundingBoxDescent: pf.size * 0.2 };
    },
    fillText(str, x, y) { drawTextRun(str, x, y, false); },
    strokeText(str, x, y) { drawTextRun(str, x, y, true); },

    drawImage(img, a1, a2, a3, a4, a5, a6, a7, a8) {
      if (!img) return;
      const iw = img.width || 0, ih = img.height || 0;
      let sx = 0, sy = 0, sw = iw, sh = ih, dx = 0, dy = 0, dw = iw, dh = ih;
      if (arguments.length === 3) { dx = a1; dy = a2; }
      else if (arguments.length === 5) { dx = a1; dy = a2; dw = a3; dh = a4; }
      else if (arguments.length >= 9) { sx = a1; sy = a2; sw = a3; sh = a4; dx = a5; dy = a6; dw = a7; dh = a8; }
      if (img.__amVirtualCanvas && img._enc) {
        ctx.save(); ctx.beginPath(); ctx.rect(dx, dy, dw, dh); ctx.clip();
        const scaleX = sw > 0 ? dw / sw : 1, scaleY = sh > 0 ? dh / sh : 1;
        ctx.translate(dx - sx * scaleX, dy - sy * scaleY); ctx.scale(scaleX, scaleY);
        const outerAlpha = state.alpha;
        withMat(() => enc.replayVirtual(img._enc, outerAlpha));
        ctx.restore();
        return;
      }
      if (img.__amAsset === "image" || img.__amAsset === "gif") {
        withMat(() => enc.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh, state.alpha));
      }
    },

    __flush() {
      while (totalClips > 0) { enc.popClip(); totalClips--; }
      if (commitFn && enc.len > 0) commitFn(enc.buf, enc.len, enc.objs);
      enc.reset();
    },
  };
  for (const [prop, field, kind] of __CTX_PROPS) {
    Object.defineProperty(ctx, prop, {
      enumerable: true,
      get() { return state[field]; },
      set(v) {
        if (kind === 0) state[field] = v;
        else if (kind === 1) state[field] = String(v);
        else if (kind === 2) state[field] = Number(v) || 0;
        else if (kind === 3) { const n = Number(v); if (n > 0) state[field] = n; }
        else if (kind === 4) state[field] = Math.max(0, Number(v) || 0);
        else { const n = Number(v); if (n >= 0 && n <= 1) state[field] = n; }
      },
    });
  }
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

globalThis.__amWrapCanvas2D = __amWrapCanvas2D;
