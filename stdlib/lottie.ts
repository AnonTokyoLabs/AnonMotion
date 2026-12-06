// Pure-TS Lottie JSON vector animation player rendered on GPU Canvas 2D
// ("@anonmotion/lottie", "anonmotion/lottie", "anon:lottie").
import { useFrame, useVideoConfig } from "./core";
import { Easing } from "./easing";
import { Canvas } from "./ui";
import { jsx } from "./jsx-runtime";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function getLottieDurationInFrames(data: any, compositionFps = 30): number {
  const fr = data?.fr > 0 ? data.fr : 30;
  const ip = typeof data?.ip === "number" ? data.ip : 0;
  const op = typeof data?.op === "number" ? data.op : fr;
  return Math.max(1, Math.round(Math.max(0, (op - ip) / fr) * compositionFps));
}

function evalKeyframes<T>(kfs: any[], lf: number, unwrap: (v: any) => T, lerp: (a: T, b: T, u: number) => T): T {
  if (lf <= kfs[0].t) return unwrap(kfs[0].s);
  for (let i = 0; i < kfs.length - 1; i++) {
    const k0 = kfs[i], k1 = kfs[i + 1];
    if (lf < k1.t) {
      const s = unwrap(k0.s);
      if (k0.h === 1 || !s) return s;
      const e = unwrap(k0.e !== undefined ? k0.e : k1.s);
      let u = (lf - k0.t) / Math.max(1e-6, k1.t - k0.t);
      if (k0.o && k0.i) {
        const pick = (v: any, d: number) => (Array.isArray(v) ? v[0] : v ?? d);
        u = Easing.bezier(pick(k0.o.x, 0), pick(k0.o.y, 0), pick(k0.i.x, 1), pick(k0.i.y, 1))(clamp(u, 0, 1));
      }
      return lerp(s, e, u);
    }
  }
  const last = kfs[kfs.length - 1];
  return unwrap(last.s ?? last.e);
}

function evalScalarOrVec(prop: any, lf: number, fallback: number[]): number[] {
  if (!prop) return fallback;
  const toArr = (v: any): number[] => (typeof v === "number" ? [v] : Array.isArray(v) ? v : fallback);
  const animated = prop.a === 1 || (Array.isArray(prop.k) && prop.k.length > 0 && typeof prop.k[0] === "object" && prop.k[0] !== null && "t" in prop.k[0]);
  if (!animated) return toArr(prop.k);
  if (!prop.k?.length) return fallback;
  return evalKeyframes(prop.k, lf, toArr, (s, e, u) => {
    const n = Math.max(s.length, e.length);
    const out: number[] = new Array(n);
    for (let j = 0; j < n; j++) { const sv = s[j] ?? 0; out[j] = sv + ((e[j] ?? sv) - sv) * u; }
    return out;
  });
}

const evalNumber = (prop: any, lf: number, def = 0): number => evalScalarOrVec(prop, lf, [def])[0] ?? def;

function evalPosition(ks: any, lf: number): [number, number] {
  if (!ks?.p) return [0, 0];
  if (ks.p.s) return [evalNumber(ks.p.x, lf, 0), evalNumber(ks.p.y, lf, 0)];
  const p = evalScalarOrVec(ks.p, lf, [0, 0]);
  return [p[0] ?? 0, p[1] ?? 0];
}

function evalShapeVertices(prop: any, lf: number): any {
  const k = prop?.k;
  if (!k) return null;
  if (!Array.isArray(k)) return k;
  if (!k.length) return null;
  const lerpPairs = (a: [number, number][], b: [number, number][], u: number): [number, number][] =>
    a.map((pt, j) => [pt[0] + (b[j][0] - pt[0]) * u, pt[1] + (b[j][1] - pt[1]) * u]);
  return evalKeyframes(k, lf, (x) => (Array.isArray(x) ? x[0] : x), (s, e, u) => {
    if (!e?.v || !s?.v || s.v.length !== e.v.length) return s;
    return { v: lerpPairs(s.v, e.v, u), i: lerpPairs(s.i, e.i, u), o: lerpPairs(s.o, e.o, u), c: !!s.c };
  });
}

function lottieColor(c: number[], opacity: number): string {
  const scale = Math.max(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0) > 1.01 ? 1 : 255;
  const ch = (i: number) => clamp(Math.round((c[i] ?? 0) * scale), 0, 255);
  return `rgba(${ch(0)},${ch(1)},${ch(2)},${clamp(opacity, 0, 1).toFixed(4)})`;
}

function applyTransform(ctx: any, ks: any, lf: number): number {
  if (!ks) return 1;
  const [px, py] = evalPosition(ks, lf);
  const a = evalScalarOrVec(ks.a, lf, [0, 0]), s = evalScalarOrVec(ks.s, lf, [100, 100]);
  const rot = evalNumber(ks.r ?? ks.rz, lf, 0);
  ctx.translate(px, py);
  if (rot !== 0) ctx.rotate((rot * Math.PI) / 180);
  if (s[0] !== 100 || s[1] !== 100) ctx.scale((s[0] ?? 100) / 100, (s[1] ?? 100) / 100);
  if (a[0] || a[1]) ctx.translate(-(a[0] ?? 0), -(a[1] ?? 0));
  return clamp(evalNumber(ks.o, lf, 100) / 100, 0, 1);
}

function traceShapeItem(ctx: any, item: any, lf: number): void {
  switch (item.ty) {
    case "rc": {
      const p = evalScalarOrVec(item.p, lf, [0, 0]), sz = evalScalarOrVec(item.s, lf, [0, 0]);
      const rad = Math.min(evalNumber(item.r, lf, 0), Math.abs(sz[0]) / 2, Math.abs(sz[1]) / 2);
      const x = p[0] - sz[0] / 2, y = p[1] - sz[1] / 2;
      if (rad > 0.01 && typeof ctx.roundRect === "function") ctx.roundRect(x, y, sz[0], sz[1], rad);
      else ctx.rect(x, y, sz[0], sz[1]);
      break;
    }
    case "el": {
      const p = evalScalarOrVec(item.p, lf, [0, 0]), sz = evalScalarOrVec(item.s, lf, [0, 0]);
      const rx = Math.abs(sz[0]) / 2, ry = Math.abs(sz[1]) / 2;
      if (rx > 0 && ry > 0) ctx.ellipse(p[0], p[1], rx, ry, 0, 0, Math.PI * 2);
      break;
    }
    case "sr": {
      const p = evalScalarOrVec(item.p, lf, [0, 0]);
      const pts = Math.max(3, Math.round(evalNumber(item.pt, lf, 5)));
      const rot = (evalNumber(item.r, lf, 0) - 90) * (Math.PI / 180);
      const or = evalNumber(item.or, lf, 50), ir = evalNumber(item.ir, lf, or * 0.5);
      const isStar = item.sy === 1, count = isStar ? pts * 2 : pts;
      for (let i = 0; i < count; i++) {
        const ang = rot + (i * Math.PI * 2) / count, rad = isStar && i % 2 === 1 ? ir : or;
        const x = p[0] + Math.cos(ang) * rad, y = p[1] + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
    case "sh": {
      const sh = evalShapeVertices(item.ks, lf);
      if (!sh?.v?.length) break;
      const n = sh.v.length;
      ctx.moveTo(sh.v[0][0], sh.v[0][1]);
      for (let i = 0, segs = sh.c ? n : n - 1; i < segs; i++) {
        const next = (i + 1) % n, p0 = sh.v[i], p1 = sh.v[next];
        const o0 = sh.o?.[i] || [0, 0], i1 = sh.i?.[next] || [0, 0];
        if (!o0[0] && !o0[1] && !i1[0] && !i1[1]) ctx.lineTo(p1[0], p1[1]);
        else ctx.bezierCurveTo(p0[0] + o0[0], p0[1] + o0[1], p1[0] + i1[0], p1[1] + i1[1], p1[0], p1[1]);
      }
      if (sh.c) ctx.closePath();
      break;
    }
  }
}

function renderShapeList(ctx: any, items: any[], lf: number): void {
  if (!items?.length) return;
  ctx.save();
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].ty === "tr") { ctx.globalAlpha *= applyTransform(ctx, items[i], lf); break; }
  }
  const geoms: any[] = [];
  const traceGeoms = () => { ctx.beginPath(); for (const g of geoms) traceShapeItem(ctx, g, lf); };
  for (const it of items) {
    if (it.hd) continue;
    if (it.ty === "gr") renderShapeList(ctx, it.it, lf);
    else if (it.ty === "rc" || it.ty === "el" || it.ty === "sr" || it.ty === "sh") geoms.push(it);
    else if (it.ty === "fl" && geoms.length) {
      traceGeoms();
      ctx.fillStyle = lottieColor(evalScalarOrVec(it.c, lf, [1, 1, 1]), evalNumber(it.o, lf, 100) / 100);
      ctx.fill(it.r === 2 ? "evenodd" : "nonzero");
    } else if (it.ty === "st" && geoms.length) {
      const op = evalNumber(it.o, lf, 100) / 100, w = evalNumber(it.w, lf, 1);
      if (w > 0 && op > 0) {
        traceGeoms();
        ctx.strokeStyle = lottieColor(evalScalarOrVec(it.c, lf, [1, 1, 1]), op);
        ctx.lineWidth = w;
        ctx.lineCap = it.lc === 2 ? "round" : it.lc === 3 ? "square" : "butt";
        ctx.lineJoin = it.lj === 2 ? "round" : it.lj === 3 ? "bevel" : "miter";
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function renderLayers(ctx: any, layers: any[], assetsById: Record<string, any>, lf: number): void {
  if (!layers?.length) return;
  const byInd: Record<number, any> = {};
  for (const l of layers) if (typeof l.ind === "number") byInd[l.ind] = l;
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (layer.hd || lf < (layer.ip ?? 0) || lf >= (layer.op ?? 999999)) continue;
    ctx.save();
    const chain: any[] = [];
    for (let pId = layer.parent, g = 0; pId !== undefined && byInd[pId] && g < 16; pId = byInd[pId].parent, g++) chain.push(byInd[pId]);
    for (let j = chain.length - 1; j >= 0; j--) applyTransform(ctx, chain[j].ks, lf);
    ctx.globalAlpha *= applyTransform(ctx, layer.ks, lf);
    if (ctx.globalAlpha > 0.001) {
      if (layer.ty === 4 && Array.isArray(layer.shapes)) renderShapeList(ctx, layer.shapes, lf);
      else if (layer.ty === 1 && layer.sc) { ctx.fillStyle = layer.sc; ctx.fillRect(0, 0, layer.sw ?? 100, layer.sh ?? 100); }
      else if (layer.ty === 0 && layer.refId && Array.isArray(assetsById[layer.refId]?.layers)) {
        renderLayers(ctx, assetsById[layer.refId].layers, assetsById, (lf - (layer.st ?? 0)) / (layer.sr > 0 ? layer.sr : 1));
      }
    }
    ctx.restore();
  }
}

export function Lottie(props: any) {
  const f = useFrame(), vc = useVideoConfig(), data = props.animationData;
  const compW = data?.w || 512, compH = data?.h || 512;
  const fr = data?.fr > 0 ? data.fr : 30, ip = typeof data?.ip === "number" ? data.ip : 0, op = typeof data?.op === "number" ? data.op : fr;
  const span = Math.max(1e-4, op - ip);
  let rel = ((props.frame ?? f.index) / (vc?.fps > 0 ? vc.fps : 30)) * fr * (props.playbackRate > 0 ? props.playbackRate : 1);
  rel = props.loop !== false ? ((rel % span) + span) % span : clamp(rel, 0, span - 1e-4);
  const lf = props.direction === "backward" ? op - rel : ip + rel;
  const targetW = props.width ?? (props.fill ? vc.width : compW);
  const targetH = props.height ?? (props.fill ? vc.height : compH);
  const assetsById: Record<string, any> = {};
  if (Array.isArray(data?.assets)) for (const a of data.assets) if (a?.id) assetsById[a.id] = a;

  return jsx(Canvas, {
    mode: "2d", width: props.width, height: props.height, fill: props.fill, x: props.x, y: props.y, opacity: props.opacity,
    draw: (ctx: any) => {
      if (!Array.isArray(data?.layers)) return;
      ctx.save();
      const sc = Math.min(targetW / compW, targetH / compH);
      ctx.translate((targetW - compW * sc) * 0.5, (targetH - compH * sc) * 0.5);
      ctx.scale(sc, sc);
      renderLayers(ctx, data.layers, assetsById, lf);
      ctx.restore();
    },
  }, props.key);
}
