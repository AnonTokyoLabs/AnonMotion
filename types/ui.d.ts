declare module "@anonmotion/ui" {
  import type { EasingName } from "@anonmotion/easing";
  import type { SpringOptions, SpringPreset } from "@anonmotion/animation";
  import type { EffectDescriptor, ShaderDescriptor } from "@anonmotion/shader";
  import type { Audio, AudioPlayOptions, GifHandle, ImageHandle, ShaderHandle, VideoHandle } from "@anonmotion/core";
  import type { PixelContext } from "@anonmotion/canvas";

  export type Align = "start" | "center" | "end" | "stretch" | "between" | "around" | "evenly";
  export type ObjectFit = "cover" | "contain" | "fill" | "none";

  type AnimRef = { animation?: SpringPreset | AnimationOptions; spring?: SpringPreset | SpringOptions; durationMs?: number; ease?: EasingName };
  type FC<P = BaseElementProps> = (props: P) => any;

  export interface AnimationOptions {
    preset?: SpringPreset; spring?: SpringPreset | SpringOptions; durationMs?: number;
    ease?: EasingName; delayMs?: number; oklab?: boolean; nonMotion?: boolean;
  }
  export interface MotionSpec {
    x?: number; y?: number; xPercent?: number; yPercent?: number;
    opacity?: number; collapse?: boolean; scale?: number; rotate?: number; blur?: number;
  }
  export interface TransitionOptions extends AnimRef {
    exitDurationMs?: number; exitEase?: EasingName; exitDelayMs?: number;
    position?: boolean; size?: boolean; colors?: boolean; shadows?: boolean; width?: boolean; height?: boolean;
    enter?: MotionSpec; exit?: MotionSpec; afterExits?: boolean; match?: string; fly?: boolean; scaleContent?: boolean;
  }
  export interface ContentTransitionOptions extends AnimRef { morph?: boolean; numeric?: boolean; down?: boolean; }
  export interface PoseOptions extends Pick<AnimRef, "animation" | "spring" | "durationMs"> {
    x?: number; y?: number; xPercent?: number; yPercent?: number; scale?: number; rotate?: number; fade?: number;
  }
  export interface KeyframeItem { atMs: number; value: number; ease?: EasingName; }
  export interface KeyframeOptions {
    run?: number; repeat?: number | "forever"; alternate?: boolean;
    delayMs?: number; repeatDelayMs?: number; nonMotion?: boolean;
  }
  export interface TimelineOptions extends KeyframeOptions {
    paused?: boolean; reverse?: boolean; seekMs?: number; progress?: number;
  }
  export interface TimelinePlacement {
    afterPreviousMs?: number; withPreviousMs?: number; atLabel?: string; offsetMs?: number; atMs?: number;
  }
  export interface TimelineHandle {
    tween(tw: { from: number; to: number; durationMs: number; ease?: EasingName }, placement?: TimelinePlacement): number;
    label(name: string, placement?: TimelinePlacement): void;
    progress(): number; timeMs(): number; durationMs(): number; settled(): boolean; arrived(): boolean;
  }
  export interface MotionElementHandle {
    animateTo(key: string, target: number, anim?: SpringPreset | AnimationOptions): number;
    spring(key: string, target: number, opts?: SpringPreset | SpringOptions): number;
    animateColor(key: string, targetColor: string, anim?: SpringPreset | AnimationOptions): string;
    keyframes(key: string, frames: KeyframeItem[], opts?: KeyframeOptions): number;
    timeline(key: string, opts?: TimelineOptions): TimelineHandle;
    settled(key: string): boolean; arrived(key: string): boolean; transitioning(): boolean;
  }

  export interface StyleProps {
    fill?: boolean; fillWidth?: boolean; fillHeight?: boolean;
    width?: number | string; height?: number | string; widthPercent?: number; heightPercent?: number;
    minWidth?: number | string; maxWidth?: number | string; minHeight?: number | string; maxHeight?: number | string;
    size?: number | [number, number]; grow?: number; flex?: number; flexGrow?: number; flexShrink?: number; flexBasis?: number | string;
    flexDirection?: "row" | "row-reverse" | "column" | "column-reverse";
    flexWrap?: "nowrap" | "wrap" | "wrap-reverse";
    display?: "flex" | "inline-flex" | "block" | "inline" | "none";
    gap?: number | string;
    align?: Align; alignItems?: Align; alignSelf?: Align; justify?: Align; justifyContent?: Align;
    padding?: number | string | number[]; paddingTop?: number | string; paddingRight?: number | string; paddingBottom?: number | string; paddingLeft?: number | string;
    margin?: number | string | number[]; marginTop?: number | string; marginRight?: number | string; marginBottom?: number | string; marginLeft?: number | string;
    absolute?: boolean; position?: "relative" | "absolute";
    top?: number | string; right?: number | string; bottom?: number | string; left?: number | string;
    zIndex?: number; clip?: boolean; overflow?: "visible" | "hidden" | "clip";
    background?: string; bg?: string; backgroundColor?: string;
    gradient?: { from: string; to: string; angle?: number; oklab?: boolean };
    opacity?: number; radius?: number | number[]; borderRadius?: number | string | number[];
    border?: string | { width: number; color: string }; borderWidth?: number | string; borderColor?: string;
    shadow?: { x?: number; y?: number; blur?: number; spread?: number; color: string }; blur?: number;
    fontSize?: number | string; bold?: boolean; fontWeight?: number | string; font?: string; fontFamily?: string;
    italic?: boolean; fontStyle?: "normal" | "italic"; textDecoration?: string;
    color?: string; textColor?: string; letterSpacing?: number | string; lineHeight?: number | string; textAlign?: Align;
    textStroke?: { width: number; color: string }; textShadow?: { x?: number; y?: number; blur?: number; color: string };
    objectFit?: ObjectFit;
    transform?: string;
    translate?: [number, number]; translateX?: number | string; translateY?: number | string; translateZ?: number;
    translatePercent?: [number, number]; scale?: number | [number, number];
    rotate?: number; rotateX?: number; rotateY?: number; skew?: [number, number];
    perspective?: number; transformOrigin?: [number, number]; backfaceHidden?: boolean;
  }

  export type EffectSpec = EffectDescriptor | ShaderDescriptor | {
    shader?: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; maxOffset?: [number, number]; enabled?: boolean; [uniform: string]: any;
  };
  export interface GlassSpec { style?: "regular" | "clear"; tint?: string; clarity?: number; }
  export interface BaseElementProps extends StyleProps {
    key?: string | number; children?: any; style?: StyleProps;
    transition?: TransitionOptions; contentTransition?: ContentTransitionOptions; pose?: PoseOptions;
    effect?: EffectSpec | false | null; effects?: (EffectSpec | false | null | undefined)[];
    glass?: boolean | GlassSpec; backdropBlur?: number;
    motion?: (el: MotionElementHandle) => StyleProps | void;
  }

  export interface SwitchProps extends BaseElementProps { checked?: boolean; }
  export interface SliderProps extends BaseElementProps { value?: number; min?: number; max?: number; }
  export interface ProgressProps extends BaseElementProps { value?: number; }
  export interface ImageProps extends BaseElementProps { src: ImageHandle | string; fit?: ObjectFit; alt?: string; }
  export interface GifProps extends BaseElementProps { src: GifHandle | string; fit?: ObjectFit; loop?: boolean; playbackRate?: number; startFrom?: number; frame?: number; gifFrame?: number; }
  export interface VideoProps extends BaseElementProps, AudioPlayOptions { src: VideoHandle | string; frame?: number; fit?: ObjectFit; }
  export interface PathProps extends BaseElementProps { d: string; trim?: number | [number, number]; stroke?: string; strokeWidth?: number; fillColor?: string; pathScale?: number; }
  export interface CanvasProps extends BaseElementProps { mode?: "2d"; draw: (ctx: any) => void; /* CanvasContext (default) or HTML5 2D context when mode="2d" */ }
  export interface PixelCanvasProps extends BaseElementProps { pixelWidth?: number; pixelHeight?: number; pixels?: Uint8Array | Uint8ClampedArray | (() => Uint8Array | Uint8ClampedArray); shader?: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; draw?: (px: PixelContext) => void; }
  export interface ShaderFillProps extends BaseElementProps { shader: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; images?: ImageHandle[]; backdropBlur?: number; }

  export { Audio };
  export const Column: FC, Row: FC, Box: FC, Text: FC, Spacer: FC, Badge: FC, Button: FC, PrimaryButton: FC;
  export const Switch: FC<SwitchProps>;
  export const Slider: FC<SliderProps>;
  export const Progress: FC<ProgressProps>;
  export const Image: FC<ImageProps>;
  export const Img: typeof Image;
  export const Gif: FC<GifProps>;
  export const AnimatedImage: typeof Gif;
  export const Video: FC<VideoProps>;
  export const Path: FC<PathProps>;
  export function Canvas(props: CanvasProps): any;
  export function PixelCanvas(props: PixelCanvasProps): any;
  export function ShaderFill(props: ShaderFillProps): any;
}
declare module "anonmotion/ui" { export * from "@anonmotion/ui"; }
declare module "anon:ui" { export * from "@anonmotion/ui"; }

declare module "@anonmotion/canvas" {
  import type { ImageHandle } from "@anonmotion/core";
  import type { Align, ObjectFit } from "@anonmotion/ui";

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
declare module "anonmotion/canvas" { export * from "@anonmotion/canvas"; }
declare module "anon:canvas" { export * from "@anonmotion/canvas"; }

declare module "@anonmotion/player" {
  import type { BaseElementProps } from "@anonmotion/ui";

  export interface PlayerProps<P extends Record<string, any> = Record<string, any>> extends BaseElementProps {
    component: (props: P) => any; durationInFrames: number; fps: number; compositionWidth: number; compositionHeight: number;
    inputProps?: P; initialFrame?: number; inFrame?: number | null; outFrame?: number | null; loop?: boolean; controls?: boolean; playbackRate?: number;
  }
  export function Player<P extends Record<string, any> = Record<string, any>>(props: PlayerProps<P>): any;
}
declare module "anonmotion/player" { export * from "@anonmotion/player"; }
declare module "anon:player" { export * from "@anonmotion/player"; }
