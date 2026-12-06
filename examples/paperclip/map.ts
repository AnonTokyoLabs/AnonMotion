import { Path2D } from "@anonmotion/canvas";
import topoData from "./assets/countries-110m.json";

const DEG2RAD = Math.PI / 180;

// Exact Natural Earth 1 projection (d3-geo naturalEarth1Raw)
function naturalEarth1Raw(lambda: number, phi: number): [number, number] {
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;
  const x =
    lambda *
    (0.8707 +
      phi2 *
        (-0.131979 +
          phi2 * (-0.013791 + phi4 * phi2 * (0.003971 - 0.001529 * phi2))));
  const y =
    phi *
    (1.007226 +
      phi2 *
        (0.015085 +
          phi4 * (-0.044475 + 0.028874 * phi2 - 0.005916 * phi4)));
  return [x, y];
}

// Extent from 19-paperclip/index.html: MB = [[330, 4880], [2210, 5790]]
export const MAP_BOUNDS: [[number, number], [number, number]] = [
  [330, 4880],
  [2210, 5790],
];

// Fit { type: "Sphere" } into MAP_BOUNDS
const SPHERE_MAX_X = naturalEarth1Raw(Math.PI, 0)[0]; // ~2.73538
const SPHERE_MAX_Y = naturalEarth1Raw(0, Math.PI / 2)[1]; // ~1.42230
const MAP_W = MAP_BOUNDS[1][0] - MAP_BOUNDS[0][0]; // 1880
const MAP_H = MAP_BOUNDS[1][1] - MAP_BOUNDS[0][1]; // 910
const MAP_SCALE = Math.min(MAP_W / (2 * SPHERE_MAX_X), MAP_H / (2 * SPHERE_MAX_Y));
const MAP_CX = (MAP_BOUNDS[0][0] + MAP_BOUNDS[1][0]) * 0.5; // 1270
const MAP_CY = (MAP_BOUNDS[0][1] + MAP_BOUNDS[1][1]) * 0.5; // 5335

export function projGeo(lonLat: [number, number]): [number, number] {
  const [rx, ry] = naturalEarth1Raw(lonLat[0] * DEG2RAD, lonLat[1] * DEG2RAD);
  return [MAP_CX + rx * MAP_SCALE, MAP_CY - ry * MAP_SCALE];
}

// Highlight palette matching 19-paperclip/index.html
const HL_COUNTRIES: Record<string, string> = {
  "180": "#8C9AA8", // Dem. Rep. Congo (Cobalt)
  "036": "#8C9AA8", // Australia (Lithium)
  "360": "#8C9AA8", // Indonesia (Tin)
  "156": "#25313D", // China (Rare earth & Shenzhen assembly)
};

interface CountryBatch {
  color: string;
  path: Path2D;
}

interface CompiledWorldMap {
  spherePath: Path2D;
  graticulePath: Path2D;
  batches: CountryBatch[];
}

let cachedMap: CompiledWorldMap | null = null;

function decodeTopoArcs(): [number, number][][] {
  const topo = topoData as any;
  const sx: number = topo.transform.scale[0];
  const sy: number = topo.transform.scale[1];
  const tx: number = topo.transform.translate[0];
  const ty: number = topo.transform.translate[1];
  const rawArcs: number[][][] = topo.arcs;
  const out: [number, number][][] = new Array(rawArcs.length);
  for (let i = 0; i < rawArcs.length; i++) {
    const arc = rawArcs[i];
    const pts: [number, number][] = new Array(arc.length);
    let x = 0;
    let y = 0;
    for (let j = 0; j < arc.length; j++) {
      x += arc[j][0];
      y += arc[j][1];
      pts[j] = [x * sx + tx, y * sy + ty];
    }
    out[i] = pts;
  }
  return out;
}

function appendRingToPath(path: Path2D, arcIndices: number[], decodedArcs: [number, number][][]) {
  const ring: [number, number][] = [];
  for (let i = 0; i < arcIndices.length; i++) {
    const idx = arcIndices[i];
    const rev = idx < 0;
    const src = decodedArcs[rev ? ~idx : idx];
    if (!src || src.length === 0) continue;
    if (rev) {
      for (let j = src.length - 1; j >= 0; j--) {
        if (ring.length > 0 && j === src.length - 1) continue;
        ring.push(src[j]);
      }
    } else {
      for (let j = 0; j < src.length; j++) {
        if (ring.length > 0 && j === 0) continue;
        ring.push(src[j]);
      }
    }
  }
  if (ring.length < 3) return;

  // Split subpaths across antimeridian jumps (|dLon| > 180) to avoid horizontal wrap lines
  let started = false;
  let prevLon = 0;
  let subCount = 0;
  for (let i = 0; i < ring.length; i++) {
    const lon = ring[i][0];
    const lat = Math.max(-89.5, Math.min(89.5, ring[i][1]));
    const [px, py] = projGeo([lon, lat]);
    if (!started) {
      path.moveTo(px, py);
      started = true;
      subCount = 1;
    } else if (Math.abs(lon - prevLon) > 180) {
      if (subCount >= 3) path.closePath();
      path.moveTo(px, py);
      subCount = 1;
    } else {
      path.lineTo(px, py);
      subCount++;
    }
    prevLon = lon;
  }
  if (subCount >= 3) path.closePath();
}

function buildSpherePath(): Path2D {
  const p = new Path2D();
  const steps = 64;
  // Right edge (+180 deg, south to north)
  for (let i = 0; i <= steps; i++) {
    const lat = -90 + (180 * i) / steps;
    const [x, y] = projGeo([180, lat]);
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  // Left edge (-180 deg, north to south)
  for (let i = 0; i <= steps; i++) {
    const lat = 90 - (180 * i) / steps;
    const [x, y] = projGeo([-180, lat]);
    p.lineTo(x, y);
  }
  p.closePath();
  return p;
}

function buildGraticulePath(): Path2D {
  const p = new Path2D();
  // Meridians every 10 deg (from -170 to 170), bounded at ±80 deg like d3.geoGraticule10()
  for (let lon = -170; lon <= 170; lon += 10) {
    for (let lat = -80; lat <= 80; lat += 4) {
      const [x, y] = projGeo([lon, lat]);
      if (lat === -80) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
  }
  // Parallels every 10 deg (from -80 to 80)
  for (let lat = -80; lat <= 80; lat += 10) {
    for (let lon = -180; lon <= 180; lon += 6) {
      const [x, y] = projGeo([lon, lat]);
      if (lon === -180) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
  }
  return p;
}

function getCompiledMap(): CompiledWorldMap {
  if (cachedMap) return cachedMap;

  const decodedArcs = decodeTopoArcs();
  const geoms: any[] = (topoData as any).objects.countries.geometries;
  const byColor = new Map<string, Path2D>();
  const getPath = (col: string) => {
    let p = byColor.get(col);
    if (!p) {
      p = new Path2D();
      byColor.set(col, p);
    }
    return p;
  };

  for (let i = 0; i < geoms.length; i++) {
    const g = geoms[i];
    if (g.properties && g.properties.name === "Antarctica") continue;
    const col = HL_COUNTRIES[String(g.id)] || "#C3CDD6";
    const target = getPath(col);
    if (g.type === "Polygon") {
      for (let r = 0; r < g.arcs.length; r++) {
        appendRingToPath(target, g.arcs[r], decodedArcs);
      }
    } else if (g.type === "MultiPolygon") {
      for (let m = 0; m < g.arcs.length; m++) {
        const poly = g.arcs[m];
        for (let r = 0; r < poly.length; r++) {
          appendRingToPath(target, poly[r], decodedArcs);
        }
      }
    }
  }

  // Render default landmass first, then highlighted origin countries, then China on top
  const order = ["#C3CDD6", "#8C9AA8", "#25313D"];
  const batches: CountryBatch[] = [];
  for (const col of order) {
    const p = byColor.get(col);
    if (p) batches.push({ color: col, path: p });
  }

  cachedMap = {
    spherePath: buildSpherePath(),
    graticulePath: buildGraticulePath(),
    batches,
  };
  return cachedMap;
}

export function drawWorldMap(ctx: any, alpha: number, offsetY: number) {
  if (alpha <= 0.005) return;
  const map = getCompiledMap();
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(0, offsetY);

  // Sphere fill + outline
  ctx.fillStyle = "#E1E7EC";
  ctx.fill(map.spherePath);
  ctx.strokeStyle = "#C6D0D9";
  ctx.lineWidth = 3;
  ctx.stroke(map.spherePath);

  // 10-degree graticule
  ctx.strokeStyle = "#D2DAE1";
  ctx.lineWidth = 1.5;
  ctx.stroke(map.graticulePath);

  // Landmasses grouped by fill color
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#E1E7EC";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < map.batches.length; i++) {
    const b = map.batches[i];
    ctx.fillStyle = b.color;
    ctx.fill(b.path);
    ctx.stroke(b.path);
  }

  ctx.restore();
}
