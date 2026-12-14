import type { CanvasContext } from "@anonmotion/canvas";
import { Transform3D } from "@anonmotion/three";
import { regularPolygon, type Pt } from "../shared/shapes";

const RAD2DEG = 180 / Math.PI;

// Projects a 3D rotating wireframe sphere/globe onto 2D screen coordinates for the central FUI hologram.
export function drawWireframeGlobe(
  ctx: CanvasContext,
  cx: number,
  cy: number,
  radius: number,
  rotY: number,
  rotX: number,
  color: string
) {
  // Match Y-then-X clockwise-Y / right-handed-X rotation via Transform3D
  const xf = Transform3D.identity().rotateX(rotX * RAD2DEG).rotateY(-rotY * RAD2DEG);
  const proj = (x: number, y: number, z: number): Pt => {
    const [x1, y2, z2] = xf.applyDirection([x, y, z]);
    const persp = 2.6 / (2.6 - z2 * 0.65);
    return [cx + x1 * radius * persp, cy + y2 * radius * persp];
  };

  // Latitude rings
  for (let lat = -60; lat <= 60; lat += 30) {
    const phi = (lat * Math.PI) / 180;
    const r = Math.cos(phi);
    const y = Math.sin(phi);
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const th = (i / 24) * Math.PI * 2;
      pts.push(proj(r * Math.cos(th), y, r * Math.sin(th)));
    }
    ctx.polyline(pts, color, 1.4, false);
  }

  // Longitude meridians
  for (let lon = 0; lon < 180; lon += 30) {
    const th = (lon * Math.PI) / 180;
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const phi = (i / 24) * Math.PI * 2;
      pts.push(proj(Math.cos(phi) * Math.cos(th), Math.sin(phi), Math.cos(phi) * Math.sin(th)));
    }
    ctx.polyline(pts, color, 1.4, false);
  }
}

// Draws subtle background hex grid cells
export function drawHexBackdrop(ctx: CanvasContext, color: string) {
  const r = 34;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 15; col++) {
      const x = col * 66 + (row % 2 === 1 ? 33 : 0);
      const y = row * 60 + 20;
      const poly = regularPolygon(x, y, r, 6, 30);
      ctx.strokePolygon(poly, color, 1);
    }
  }
}
