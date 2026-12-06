// Lightweight 3D Camera & Overlay Projection for 22-hud (KESTREL-9 · TARGET ACQUIRED)
// The heavy 3D holographic globe (50m coastlines, 10°/1° graticules, 7,000 land dots,
// scan band, Fresnel shell, surface pulse ring) now renders 100% on the GPU via
// hudGlobeShaderSrc + earth-holo.png (4K SDF texture) with zero JSON decoding or
// per-frame JS vertex loops. This module only projects discrete HUD annotations
// (target, candidates, KESTREL-9 satellite track, 5 cities, 3 tracks) and draws
// the 2 dashed orbit rings + target beam/rings (~150 vertices total).
import {
  H,
  CX,
  CY,
  DEG,
  TARGET,
  CND_GEO,
  LOCK,
  E,
  prog,
  clamp,
  lerp,
  hermite,
} from "./util";

export const H0 = 6.35;

type V3 = [number, number, number];

const ll = (lat: number, lon: number, r = 1): V3 => {
  const a = lat * DEG;
  const b = lon * DEG;
  return [Math.cos(a) * Math.sin(b) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(b) * r];
};

const vSub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vAdd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vMul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const vDot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const vLen = (a: V3) => Math.hypot(a[0], a[1], a[2]) || 1;
const vNorm = (a: V3): V3 => {
  const l = vLen(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

// Post-dive map intelligence: cities & sea tracks
const CITIES: [string, string, number, number][] = [
  ["YTY", "扬州", 32.39, 119.41],
  ["YNZ", "盐城", 33.35, 120.16],
  ["JHA", "金华", 29.08, 119.65],
  ["HYN", "台州", 28.66, 121.42],
  ["WNZ", "温州", 28.0, 120.7],
];

const TRACKS: [string, number, number, number, number][] = [
  ["TRK 11", 33.05, 123.25, -0.04, -0.05],
  ["TRK 12", 32.25, 122.55, 0.03, 0.055],
  ["TRK 14", 28.95, 122.75, 0.045, -0.03],
];

// Target point & 3 small surface rings (in spin space)
const T_LOCAL = ll(TARGET.lat, TARGET.lon, 1.0);
const T_NORM = vNorm(T_LOCAL);
const T_U = vNorm(vCross([0, 1, 0], T_NORM));
const T_V = vCross(T_NORM, T_U);

function makeTargetRing(rad: number): V3[] {
  const pts: V3[] = [];
  for (let a = 0; a <= 360; a += 8) {
    const ar = a * DEG;
    const base = vMul(T_LOCAL, 1.002);
    const off = vAdd(vMul(T_U, Math.cos(ar) * rad), vMul(T_V, Math.sin(ar) * rad));
    pts.push(vAdd(base, off));
  }
  return pts;
}
const TARGET_RINGS = [makeTargetRing(0.012), makeTargetRing(0.024), makeTargetRing(0.045)];
const TARGET_BEAM: [V3, V3] = [T_LOCAL, vMul(T_LOCAL, 1.07)];

// Great circle for KESTREL-9 orbital ground track
const GA = ll(-9, 28, 1);
const GB = T_NORM;
const GN = vNorm(vCross(GA, GB));
const GU = vNorm(GA);
const GV = vNorm(vCross(GN, GU));
const aT = Math.atan2(vDot(GB, GV), vDot(GB, GU));
const gc = (a: number, r = 1): V3 =>
  vAdd(vMul(GU, Math.cos(a) * r), vMul(GV, Math.sin(a) * r));

const ORBIT_DEFS = [
  { r: 1.32, rx: 1.25, rz: 0.32, speed: 0.18, start: 1.9 },
  { r: 1.5, rx: 1.42, rz: -0.5, speed: 0.25, start: 2.15 },
];

export interface ProjPt {
  x: number;
  y: number;
  z: number;
  face: number;
}

export interface HoloState {
  target: ProjPt;
  cnd: ProjPt[];
  zoom: number;
  lonC: number;
  tiltDeg: number;
  h: number;
  sat: {
    x: number;
    y: number;
    z: number;
    face: number;
    nad: { x: number; y: number; z: number };
    trk: (ProjPt & { a: number })[];
    fp: ProjPt[];
    dist: number;
  };
  cities: (ProjPt & { id: string; cn: string })[];
  tracks: (ProjPt & { id: string; bx: number; by: number; kn: number })[];
  _camPos: V3;
  _camRight: V3;
  _camUp: V3;
  _camFwd: V3;
  _spinY: number;
  _tiltX: number;
  _Tw: V3;
}

const FOV_DEG = 30;
const TAN_HALF_FOV = Math.tan(((FOV_DEG / 2) * Math.PI) / 180);
const F_PX = (H * 0.5) / TAN_HALF_FOV;

function spinTilt(v: V3, spinY: number, tiltX: number): V3 {
  const cy = Math.cos(spinY), sy = Math.sin(spinY);
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
  const x1 = v[0] * cy + v[2] * sy;
  const y1 = v[1];
  const z1 = -v[0] * sy + v[2] * cy;
  return [x1, y1 * cx - z1 * sx, y1 * sx + z1 * cx];
}

function rotXYZ(v: V3, rx: number, ry: number, rz: number): V3 {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const x1 = v[0] * cz - v[1] * sz;
  const y1 = v[0] * sz + v[1] * cz;
  const z1 = v[2];
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;
  return [x2, y2 * cx - z2 * sx, y2 * sx + z2 * cx];
}

function projectV(
  w: V3,
  camPos: V3,
  camR: V3,
  camU: V3,
  camF: V3
): { x: number; y: number; z: number } {
  const dx = w[0] - camPos[0];
  const dy = w[1] - camPos[1];
  const dz = w[2] - camPos[2];
  const cx = dx * camR[0] + dy * camR[1] + dz * camR[2];
  const cy = dx * camU[0] + dy * camU[1] + dz * camU[2];
  const cz = dx * camF[0] + dy * camF[1] + dz * camF[2];
  if (cz <= 0.005) return { x: -9999, y: -9999, z: cz };
  return {
    x: CX + (cx / cz) * F_PX,
    y: CY - (cy / cz) * F_PX,
    z: cz,
  };
}

export function updateHolo(t: number): HoloState {
  const L = TARGET.lon;
  const t0 = 4.4;
  let lonC: number;
  if (t < t0) lonC = L - 70 + 8 * (t - t0);
  else if (t < 5.4) lonC = L - 70 + hermite((t - t0) / 1.0, 0, 70, 8, 0);
  else lonC = L;

  const tiltV = t < t0 ? 0.36 : lerp(0.36, TARGET.lat * DEG, E.inOutC(prog(t, t0, 1.0)));
  const spinY = -lonC * DEG;
  const tiltX = tiltV;
  const Tw = spinTilt(T_LOCAL, spinY, tiltX);

  const z = E.outC(prog(t, LOCK, 1.45));
  const zs = E.inOutC(prog(t, LOCK, 1.9));
  const h = Math.exp(lerp(Math.log(H0), Math.log(0.3), z)) + 0.02 * Math.sin(t * 0.7) * z;
  const pitch = lerp(0, 38, zs) * DEG;
  const drift = 0.7 * Math.sin(t * 0.9) * DEG * z;
  const dir = vNorm([Math.sin(drift), -Math.sin(pitch), Math.cos(pitch)]);
  const look = vMul(Tw, lerp(0, 1, E.inOutC(prog(t, LOCK, 0.9))));

  const camPos: V3 =
    t < LOCK ? [0, 0, H0 + 1] : vAdd(vNorm(Tw), vMul(dir, h));
  const lookTarget: V3 = t < LOCK ? [0, 0, 0] : look;

  const camFwd = vNorm(vSub(lookTarget, camPos));
  const camRight = vNorm(vCross(camFwd, [0, 1, 0]));
  const camUp = vCross(camRight, camFwd);

  const proj = (w: V3) => projectV(w, camPos, camRight, camUp, camFwd);
  const faceOf = (w: V3) => vDot(vNorm(w), vNorm(vSub(camPos, w)));

  const cnd = CND_GEO.map((c) => {
    const w = spinTilt(ll(c.lat, c.lon, 1), spinY, tiltX);
    return { ...proj(w), face: faceOf(w) };
  });

  // Satellite KESTREL-9 orbital track
  const sa = aT - lerp(1.35, 0.26, E.outC(prog(t, 3.2, 3.2)));
  const trk: (ProjPt & { a: number })[] = [];
  for (let i = 0; i <= 90; i++) {
    const a = sa - 1.7 + i * (2.6 / 90);
    const w = spinTilt(gc(a, 1.002), spinY, tiltX);
    trk.push({ ...proj(w), face: faceOf(w), a: a - sa });
  }
  const satW = spinTilt(gc(sa, 1.08), spinY, tiltX);
  const nadW = spinTilt(gc(sa, 1.0), spinY, tiltX);
  const fp: ProjPt[] = [];
  for (let i = 0; i <= 28; i++) {
    const q = (i / 28) * Math.PI * 2;
    const rr = 0.075;
    const v = vMul(vNorm(vAdd(gc(sa + Math.cos(q) * rr, 1), vMul(GN, Math.sin(q) * rr))), 1.002);
    const w = spinTilt(v, spinY, tiltX);
    fp.push({ ...proj(w), face: faceOf(w) });
  }

  const cities = CITIES.map((c) => {
    const w = spinTilt(ll(c[2], c[3], 1), spinY, tiltX);
    return { id: c[0], cn: c[1], ...proj(w), face: faceOf(w) };
  });

  const tt = t - 7.0;
  const tracks = TRACKS.map((c) => {
    const w = spinTilt(ll(c[1] + c[3] * tt, c[2] + c[4] * tt, 1), spinY, tiltX);
    const w2 = spinTilt(
      ll(c[1] + c[3] * (tt - 1.5), c[2] + c[4] * (tt - 1.5), 1),
      spinY,
      tiltX
    );
    const p2 = proj(w2);
    return {
      id: c[0],
      ...proj(w),
      bx: p2.x,
      by: p2.y,
      face: faceOf(w),
      kn: Math.round(Math.hypot(c[3], c[4]) * 260),
    };
  });

  return {
    target: { ...proj(Tw), face: faceOf(Tw) },
    cnd,
    zoom: z,
    lonC,
    tiltDeg: tiltV / DEG,
    h,
    sat: {
      ...proj(satW),
      face: faceOf(nadW),
      nad: proj(nadW),
      trk,
      fp,
      dist: sa - aT,
    },
    cities,
    tracks,
    _camPos: camPos,
    _camRight: camRight,
    _camUp: camUp,
    _camFwd: camFwd,
    _spinY: spinY,
    _tiltX: tiltX,
    _Tw: Tw,
  };
}

// Draws only the lightweight 3D overlays sitting above the GPU sphere:
// the 2 dashed inclined orbit rings, vertical target beam, and 3 small target rings.
export function drawHoloExtras(
  ctx: any,
  t: number,
  S: HoloState,
  scopeR: number,
  gain: number
) {
  const { _camPos: camPos, _camRight: camR, _camUp: camU, _camFwd: camF, _spinY: spinY, _tiltX: tiltX, zoom: z } = S;
  const proj = (w: V3) => projectV(w, camPos, camR, camU, camF);

  ctx.save();
  ctx.beginPath();
  ctx.arc(CX, CY, scopeR, 0, Math.PI * 2);
  ctx.clip();

  // Two inclined dashed orbit rings (fade out during dive)
  for (const orb of ORBIT_DEFS) {
    const oGrow = E.outC(prog(t, orb.start, 0.8));
    const oAlpha = 0.55 * (1 - z) * gain;
    if (oGrow <= 0.01 || oAlpha <= 0.01) continue;
    ctx.save();
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -t * 28;
    ctx.strokeStyle = `rgba(0,229,255,${clamp(oAlpha, 0, 1).toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    const ry = t * orb.speed;
    const maxA = 360 * oGrow;
    let first = true;
    for (let a = 0; a <= maxA; a += 5) {
      const ar = a * DEG;
      const w = rotXYZ([Math.cos(ar) * orb.r, 0, Math.sin(ar) * orb.r], orb.rx, ry, orb.rz);
      const p = proj(w);
      if (p.z <= 0.05) {
        first = true;
        continue;
      }
      if (first) {
        ctx.moveTo(p.x, p.y);
        first = false;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Target vertical beam + 3 small concentric surface rings after LOCK
  if (t >= LOCK) {
    const bGrow = E.outE(prog(t, LOCK, 0.35));
    const rGrow = E.outC(prog(t, LOCK, 0.5));

    const b0 = proj(spinTilt(TARGET_BEAM[0], spinY, tiltX));
    const bEndLocal = vAdd(
      TARGET_BEAM[0],
      vMul(vSub(TARGET_BEAM[1], TARGET_BEAM[0]), bGrow)
    );
    const b1 = proj(spinTilt(bEndLocal, spinY, tiltX));
    ctx.strokeStyle = "#E8FEFF";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(b0.x, b0.y);
    ctx.lineTo(b1.x, b1.y);
    ctx.stroke();

    ctx.strokeStyle = "rgba(0,229,255,0.9)";
    ctx.lineWidth = 1.4;
    for (const ring of TARGET_RINGS) {
      ctx.beginPath();
      const lim = Math.floor(ring.length * rGrow);
      for (let i = 0; i < lim; i++) {
        const p = proj(spinTilt(ring[i], spinY, tiltX));
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }

  ctx.restore();
}
