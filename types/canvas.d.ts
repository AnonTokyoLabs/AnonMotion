declare module "@anonmotion/canvas" {
  import type { Align, BaseElementProps, ImageHandle, ObjectFit, ShaderHandle } from "anonmotion";
  import type { ShaderDescriptor } from "@anonmotion/shader";

  type GradStop = { color: string; at: number };
  export interface CanvasContext {
    clear(color: string): void;
    fillRect(x: number, y: number, w: number, h: number, color: string, radius?: number): void;
    strokeRect(x: number, y: number, w: number, h: number, color: string, width?: number, radius?: number): void;
    fillGradient(x: number, y: number, w: number, h: number, grad: { from?: string; to?: string; angle?: number; oklab?: boolean; stops?: GradStop[] }, radius?: number): void;
    fillRadialGradient(x: number, y: number, w: number, h: number, grad: { from?: string; to?: string; centerX?: number; centerY?: number; radius?: number; oklab?: boolean; stops?: GradStop[] }, radius?: number): void;
    fillConicGradient(x: number, y: number, w: number, h: number, grad: { angle?: number; centerX?: number; centerY?: number; oklab?: boolean; stops: GradStop[] }, radius?: number): void;
    shadow(x: number, y: number, w: number, h: number, radius: number, ox: number, oy: number, blur: number, spread: number, color: string): void;
    fillCircle(cx: number, cy: number, r: number, color: string): void;
    strokeCircle(cx: number, cy: number, r: number, color: string, width?: number): void;
    fillEllipse(cx: number, cy: number, rx: number, ry: number, color: string): void;
    arc(cx: number, cy: number, r: number, startDeg: number, endDeg: number, color: string, widthOrFill?: number | boolean, fillSector?: boolean): void;
    line(x0: number, y0: number, x1: number, y1: number, color: string, width?: number): void;
    polyline(points: [number, number][], color: string, width?: number, closed?: boolean): void;
    fillPolygon(points: [number, number][], color: string): void;
    strokePolygon(points: [number, number][], color: string, width?: number): void;
    fillPath(dOrPoints: string | [number, number][], color: string, opts?: { trim?: number | [number, number]; close?: boolean; fillRule?: "nonzero" | "evenodd" }): void;
    strokePath(dOrPoints: string | [number, number][], color: string, width?: number, opts?: { trim?: number | [number, number]; close?: boolean; cap?: "round" | "butt" | "square"; join?: "round" | "miter" | "bevel"; dash?: number[]; dashOffset?: number }): void;
    text(str: string, x: number, y: number, opts?: { fontSize?: number; fontWeight?: number; bold?: boolean; italic?: boolean; font?: string; color?: string; align?: Align; strokeColor?: string; strokeWidth?: number; shadow?: { x?: number; y?: number; blur?: number; color: string } }): void;
    image(img: ImageHandle, x: number, y: number, w: number, h: number, fit?: ObjectFit): void;
    save(): void; restore(): void; translate(x: number, y: number): void;
    rotate(deg: number, ox?: number, oy?: number): void; scale(sx: number, sy?: number, ox?: number, oy?: number): void;
    skew(kx: number, ky?: number): void; clipRect(x: number, y: number, w: number, h: number, radius?: number): void;
  }

  export interface PixelContext {
    readonly width: number; readonly height: number;
    clear(color: string): void; set(x: number, y: number, color: string): void;
    rect(x: number, y: number, w: number, h: number, color: string): void;
    circle(cx: number, cy: number, r: number, color: string): void;
    line(x0: number, y0: number, x1: number, y1: number, color: string): void;
    ditherGrad(x: number, y: number, w: number, h: number, colorA: string, colorB: string): void;
    sprite(rows: string[], palette: Record<string, string>, x: number, y: number, scale?: number, flipX?: boolean): void;
    text(str: string, x: number, y: number, color: string, scale?: number): void;
  }

  export interface CanvasProps extends BaseElementProps { mode?: "2d"; draw: (ctx: any) => void; /* CanvasContext (default) or HTML5 2D context when mode="2d" */ }
  export interface PixelCanvasProps extends BaseElementProps { pixelWidth?: number; pixelHeight?: number; pixels?: Uint8Array | Uint8ClampedArray | (() => Uint8Array | Uint8ClampedArray); shader?: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; draw?: (px: PixelContext) => void; }

  export function Canvas(props: CanvasProps): any;
  export function PixelCanvas(props: PixelCanvasProps): any;

  export class Path2D {
    constructor(path?: string | Path2D);
    moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
    arc(cx: number, cy: number, r: number, startAngle: number, endAngle: number, ccw?: boolean): void;
    ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, startAngle: number, endAngle: number, ccw?: boolean): void;
    arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
    rect(x: number, y: number, w: number, h: number): void;
    roundRect(x: number, y: number, w: number, h: number, radii?: number | number[]): void;
    closePath(): void; addPath(path: Path2D): void;
  }
  export function createVirtualCanvas(width: number, height: number): { width: number; height: number; getContext(kind: "2d"): any };
}
