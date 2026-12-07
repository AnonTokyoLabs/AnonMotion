declare module "anonmotion/jsx-runtime" {
  export namespace JSX {
    type Element = any;
    interface IntrinsicElements { [elemName: string]: any; }
    interface ElementChildrenAttribute { children: {}; }
  }
  export const Fragment: string;
  export function jsx(type: any, props: any, key?: string | number): any;
  export const jsxs: typeof jsx, jsxDEV: typeof jsx;
}

declare module "anonmotion" {
  export type EasingFunction = (t: number) => number;
  export type EasingName = "linear" | "easeIn" | "easeOut" | "easeInOut" | "bounce" | [number, number, number, number] | EasingFunction;
  export type SpringPreset = "smooth" | "snappy" | "bouncy";
  export type Align = "start" | "center" | "end" | "stretch" | "between" | "around" | "evenly";
  type ObjectFit = "cover" | "contain" | "fill" | "none";
  type Extrapolate = "clamp" | "extend" | "identity";
  type SpringConfig = { mass?: number; stiffness?: number; damping?: number; overshootClamping?: boolean };
  type AnimRef = { animation?: SpringPreset | AnimationOptions; spring?: SpringPreset | SpringOptions; durationMs?: number; ease?: EasingName };
  type FontSpec = { fontFamily?: string; fontWeight?: number | string; italic?: boolean; letterSpacing?: number };
  type FC<P = BaseElementProps> = (props: P) => any;

  export const Easing: {
    linear: EasingFunction; step0: EasingFunction; step1: EasingFunction; ease: EasingFunction;
    quad: EasingFunction; cubic: EasingFunction; sin: EasingFunction; circle: EasingFunction;
    exp: EasingFunction; bounce: EasingFunction;
    poly(n: number): EasingFunction; elastic(bounciness?: number): EasingFunction; back(s?: number): EasingFunction;
    bezier(x1: number, y1: number, x2: number, y2: number): EasingFunction;
    in(fn: EasingFunction): EasingFunction; out(fn: EasingFunction): EasingFunction; inOut(fn: EasingFunction): EasingFunction;
  };

  export interface SpringOptions extends Omit<SpringConfig, "overshootClamping"> {
    frame?: number; fps?: number; preset?: SpringPreset; durationMs?: number; bounce?: number; from?: number; to?: number;
    delay?: number; durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean;
  }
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

  export interface EffectDescriptor {
    readonly __amEffect: true; readonly __amShader?: true; readonly name: string; readonly kage: string;
    readonly uniforms: Record<string, any>; readonly maxOffset?: [number, number]; readonly enabled?: boolean;
    padding?(dx: number, dy?: number): this;
  }
  export interface ShaderDescriptor {
    readonly __amShader: true; readonly __amEffect?: boolean; readonly name: string; readonly kage: string;
    readonly uniforms: Record<string, any>; readonly imageIds?: readonly number[]; readonly maxOffset?: [number, number];
    padding(dx: number, dy?: number): this;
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

  export interface FrameInfo { index: number; exact: number; count: number; fps: number; seconds: number; progress: number; timeMs: number; }
  export interface VideoConfig { id: string; width: number; height: number; fps: number; durationInFrames: number; scale: number; }
  export interface SoundHandle { readonly __amAsset: "sound"; readonly id: number; readonly sampleRate: number; readonly channelCount: number; readonly durationInSeconds: number; }
  export interface ImageHandle {
    readonly __amAsset: "image"; readonly id: number; readonly width: number; readonly height: number;
    sample(pos: import("anonmotion/shader").Vec2): import("anonmotion/shader").Vec4;
    at(pos: import("anonmotion/shader").Vec2): import("anonmotion/shader").Vec4;
    readonly size: import("anonmotion/shader").Vec2;
  }
  export interface VideoHandle {
    readonly __amAsset: "video"; readonly id: number; readonly width: number; readonly height: number;
    readonly fps: number; readonly duration: number; readonly durationInSeconds: number; readonly hasAudio: boolean; readonly audio?: SoundHandle;
  }
  export interface GifHandle {
    readonly __amAsset: "gif"; readonly id: number; readonly width: number; readonly height: number;
    readonly frameCount: number; readonly durationInSeconds: number; readonly loopCount: number;
  }
  export interface VideoLoadOptions {
    fps?: number; width?: number; height?: number; maxWidth?: number; maxHeight?: number;
    crop?: [number, number, number, number]; muted?: boolean; noAudio?: boolean;
  }
  export interface ShaderHandle { readonly __amAsset: "shader"; readonly id: number; }

  export interface TrackBuilder {
    note(timeSec: number, opts: { wave?: "sine" | "triangle" | "square" | "pulse" | "saw" | "noise"; freq?: number; freqEnd?: number; duration?: number; gain?: number; attack?: number; pan?: number; duty?: number; env?: "decay" | "sustain" }): void;
    mute(timeSec: number, durationSec: number): void;
    chord(timeSec: number, freqs: number[], opts?: { wave?: "sine" | "triangle" | "square" | "saw"; duration?: number; gain?: number; attack?: number }): void;
    kick(timeSec: number, gain?: number): void;
    snare(timeSec: number, gain?: number, gated?: boolean): void;
    hat(timeSec: number, gain?: number, open?: boolean): void;
    whoosh(timeSec: number, duration?: number, gain?: number): void;
    pop(timeSec: number, freq?: number, gain?: number): void;
    boing(timeSec: number, freq?: number, gain?: number): void;
    click(timeSec: number, freq?: number, gain?: number): void;
    sparkle(timeSec: number, gain?: number): void;
    sample(timeSec: number, sound: SoundHandle, opts?: { gain?: number; rate?: number; startSec?: number; durationSec?: number; pan?: number }): void;
  }

  export interface AssetsLoader {
    sound(path: string): SoundHandle;
    pluck(opts?: number | { freq?: number; duration?: number; gain?: number }): SoundHandle;
    image(path: string): ImageHandle;
    gif(path: string): GifHandle;
    video(path: string, opts?: VideoLoadOptions): VideoHandle;
    track(durationSec: number, build: (t: TrackBuilder) => void): SoundHandle;
    shader(kageSource: string | ShaderDescriptor | EffectDescriptor): ShaderHandle;
    shaderFile(path: string): ShaderHandle;
    font(path: string, family?: string): string;
    googleFont(family: string, opts?: { weight?: number; italic?: boolean } | number): string;
  }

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

  export interface MetadataResult<P extends Record<string, any> = Record<string, any>> {
    durationInFrames?: number; frames?: number; width?: number; height?: number; fps?: number;
    scale?: number; dark?: boolean; background?: string; transparent?: boolean; locale?: string; props?: Partial<P>;
  }
  export interface CompositionProps<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>
    extends Omit<MetadataResult<P>, "frames" | "props"> {
    id: string;
    component?: (props: P, assets: A) => any;
    lazyComponent?: () => Promise<{ default: (props: P, assets: A) => any } | ((props: P, assets: A) => any)> | ((props: P, assets: A) => any);
    motionBlur?: { samples: number; shutter?: number };
    defaultProps?: P;
    calculateMetadata?: (opts: { props: P; defaultProps: P; assets: AssetsLoader }) => MetadataResult<P> | void;
    setup?: (assets: AssetsLoader, props: P) => A;
  }

  export interface StillProps<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>
    extends Omit<CompositionProps<P, A>, "durationInFrames" | "fps"> {
    durationInFrames?: number;
    fps?: number;
  }

  export interface Context<T> {
    (props: { value: T; children?: any }): any;
    readonly id: number;
    readonly defaultValue: T;
    Provider(props: { value: T; children?: any }): any;
  }

  export interface StaticFileEntry {
    readonly name: string;
    readonly src: string;
    readonly size: number;
    readonly isFile: boolean;
    readonly isDirectory: boolean;
  }

  export interface PrefetchOptions {
    kind?: "auto" | "image" | "audio" | "video" | "gif";
    muted?: boolean;
  }

  export interface PrefetchHandle {
    readonly src: string;
    readonly kind: "image" | "audio" | "video" | "gif";
    readonly ready: boolean;
    readonly error?: string;
    waitUntilDone(): Promise<void>;
    free(): void;
  }

  export function Composition<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: CompositionProps<P, A>): any;
  export function Still<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: StillProps<P, A>): any;
  export function Folder(props: { name: string; children?: any }): any;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;
  export function stepFrame(frame: number, step: number): number;
  export function projectIso(x: number, y: number, z: number, tileW?: number, tileH?: number): [number, number];
  export function morphPolygon(polyA: [number, number][], polyB: [number, number][], t: number, samples?: number): [number, number][];
  export function useFrame(): FrameInfo;
  export function useCurrentFrame(): number;
  export function useVideoConfig(): VideoConfig;
  export function useCurrentScale(): number;
  export function useAssets<A extends Record<string, any> = Record<string, any>>(): A;
  export function getInputProps<P extends Record<string, any> = Record<string, any>>(): P;
  export function getStaticFiles(subDir?: string): StaticFileEntry[];
  export function cancelRender(reason: unknown): never;
  export function prefetch(src: string, options?: PrefetchOptions): PrefetchHandle;
  export function interpolate(value: number, inputRange: number[], outputRange: number[], options?: { easing?: EasingName; ease?: EasingName; extrapolate?: Extrapolate; extrapolateLeft?: Extrapolate; extrapolateRight?: Extrapolate }): number;
  export function interpolateColor(value: number, inputRange: number[], outputColors: string[], options?: { easing?: EasingName; ease?: EasingName; oklab?: boolean }): string;
  export const interpolateColors: typeof interpolateColor;
  export function spring(options?: SpringPreset | (SpringOptions & { config?: SpringConfig })): number;
  export function springIn(frames: number, options?: SpringPreset | SpringOptions): number;
  export function measureSpring(opts?: { fps?: number; config?: Omit<SpringConfig, "overshootClamping">; threshold?: number; durationRestThreshold?: number }): number;
  export function makeTransform(transforms: string[]): string;
  export function staticFile(relPath: string): string;
  export function measureText(opts: FontSpec & { text: string; fontSize: number }): { width: number; height: number };
  export function fitText(opts: FontSpec & { text: string; withinWidth: number; minFontSize?: number; maxFontSize?: number }): { fontSize: number; width: number; height: number };

  export interface AudioPlayOptions {
    volume?: number | ((frame: number) => number); muted?: boolean;
    trimBefore?: number; trimAfter?: number; startFrom?: number; endAt?: number;
    startMs?: number; startSeconds?: number; endSeconds?: number; playbackRate?: number; loop?: boolean;
  }
  export function audio(sound: SoundHandle | string | null | undefined, options?: AudioPlayOptions): void;
  export function Audio(props: AudioPlayOptions & { src: SoundHandle | string | null | undefined }): any;
  export function random(seed?: string | number): number;
  export function rasterizeGlyph(ch: string, size?: number, font?: string, threshold?: number): { w: number; h: number; adv: number; minY: number; maxY: number; m: Uint8Array };
  export function framesFromSeconds(seconds: number): number;

  export const Fragment: any;
  export function Sequence(props: { from?: number; duration?: number; durationInFrames?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }): any;
  export const Series: ((props: { children?: any }) => any) & { Sequence: (props: { duration?: number; durationInFrames?: number; offset?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }) => any };
  export function Loop(props: { duration?: number; durationInFrames?: number; times?: number; layout?: "absolute-fill" | "none"; children?: any }): any;
  export const Layer: FC, AbsoluteFill: typeof Layer;
  export function Freeze(props: { frame: number; active?: boolean; children?: any }): any;
  export function Camera(props: BaseElementProps & { x?: number; y?: number; zoom?: number; rotation?: number; originX?: number; originY?: number }): any;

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
  export function Canvas(props: BaseElementProps & { mode?: "2d"; draw: (ctx: any) => void }): any;
  export function PixelCanvas(props: BaseElementProps & { pixelWidth?: number; pixelHeight?: number; pixels?: Uint8Array | Uint8ClampedArray | (() => Uint8Array | Uint8ClampedArray); shader?: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; draw?: (px: PixelContext) => void }): any;
  export function ShaderFill(props: BaseElementProps & { shader: ShaderHandle | ShaderDescriptor; uniforms?: Record<string, any>; images?: ImageHandle[]; backdropBlur?: number }): any;

  export interface PlayerProps<P extends Record<string, any> = Record<string, any>> extends BaseElementProps {
    component: (props: P) => any; durationInFrames: number; fps: number; compositionWidth: number; compositionHeight: number;
    inputProps?: P; initialFrame?: number; inFrame?: number | null; outFrame?: number | null; loop?: boolean; controls?: boolean; playbackRate?: number;
  }
  export function Player<P extends Record<string, any> = Record<string, any>>(props: PlayerProps<P>): any;

  export const Column: FC, Row: FC, Box: FC, Text: FC, Spacer: FC, Badge: FC, Button: FC, PrimaryButton: FC;
  export const Switch: FC<BaseElementProps & { checked?: boolean }>;
  export const Slider: FC<BaseElementProps & { value?: number; min?: number; max?: number }>;
  export const Progress: FC<BaseElementProps & { value?: number }>;
  export const Image: FC<BaseElementProps & { src: ImageHandle | string; fit?: ObjectFit; alt?: string }>;
  export const Img: typeof Image;
  export const Gif: FC<BaseElementProps & { src: GifHandle | string; fit?: ObjectFit; loop?: boolean; playbackRate?: number; startFrom?: number; frame?: number; gifFrame?: number }>;
  export const AnimatedImage: typeof Gif;
  export const Video: FC<BaseElementProps & AudioPlayOptions & { src: VideoHandle | string; frame?: number; fit?: ObjectFit }>;
  export const Path: FC<BaseElementProps & { d: string; trim?: number | [number, number]; stroke?: string; strokeWidth?: number; fillColor?: string; pathScale?: number }>;
  export { shader, comptime } from "anonmotion/shader";
}

declare module "anonmotion/core" {
  export {
    Fragment, Sequence, Series, Loop, Layer, AbsoluteFill, Freeze, Camera,
    Composition, Still, Folder, createContext, useContext,
    useFrame, useCurrentFrame, useVideoConfig, useCurrentScale, useAssets,
    getInputProps, getStaticFiles, cancelRender, prefetch, audio, Audio, random, staticFile,
    type AudioPlayOptions, type MetadataResult, type AssetsLoader, type TrackBuilder,
    type SoundHandle, type ImageHandle, type VideoHandle, type ShaderHandle,
    type FrameInfo, type VideoConfig, type CompositionProps, type StillProps,
    type Context, type StaticFileEntry, type PrefetchOptions, type PrefetchHandle,
  } from "anonmotion";
}
declare module "anon:core" { export * from "anonmotion/core"; }

declare module "anonmotion/easing" { export { Easing, type EasingFunction } from "anonmotion"; }
declare module "anon:easing" { export * from "anonmotion/easing"; }

declare module "anonmotion/animation" {
  export { interpolate, interpolateColor, interpolateColors, spring, springIn, measureSpring, stepFrame, makeTransform } from "anonmotion";
  type Dim = number | string;
  export function translate(x: Dim, y: Dim): string;
  export function translateX(x: Dim): string;
  export function translateY(y: Dim): string;
  export function scale(s: number): string;
  export function scaleX(s: number): string;
  export function scaleY(s: number): string;
  export function rotate(deg: Dim): string;
  export function skew(x: Dim, y: Dim): string;
  export function skewX(x: Dim): string;
  export function skewY(y: Dim): string;
}
declare module "anon:animation" { export * from "anonmotion/animation"; }

declare module "anonmotion/ui" {
  export { Column, Row, Box, Text, Spacer, Image, Img, Gif, AnimatedImage, Video, Audio, Path, Canvas, PixelCanvas, ShaderFill, Switch, Slider, Progress, Badge, Button, PrimaryButton } from "anonmotion";
}
declare module "anon:ui" { export * from "anonmotion/ui"; }

declare module "anonmotion/canvas" { export { Path2D, createVirtualCanvas, type CanvasContext, type PixelContext } from "anonmotion"; }
declare module "anon:canvas" { export * from "anonmotion/canvas"; }

declare module "anonmotion/player" { export { Player, type PlayerProps } from "anonmotion"; }
declare module "anon:player" { export * from "anonmotion/player"; }

declare module "anonmotion/transitions" {
  export interface TransitionTiming { getDurationInFrames(opts: { fps: number }): number; getProgress(opts: { frame: number; fps: number }): number; }
  export interface TransitionPresentation { name: string; entering(progress: number, dims: { width: number; height: number }): Record<string, any>; exiting(progress: number, dims: { width: number; height: number }): Record<string, any>; }
  export type SlideDirection = "from-left" | "from-right" | "from-top" | "from-bottom";
  export function linearTiming(opts: { durationInFrames: number; easing?: any }): TransitionTiming;
  export function springTiming(opts?: { durationInFrames?: number; config?: { mass?: number; stiffness?: number; damping?: number; overshootClamping?: boolean }; durationRestThreshold?: number }): TransitionTiming;
  export function none(): TransitionPresentation;
  export function fade(opts?: { shouldFadeOutExitingScene?: boolean }): TransitionPresentation;
  export function slide(opts?: { direction?: SlideDirection }): TransitionPresentation;
  export function wipe(opts?: { direction?: SlideDirection }): TransitionPresentation;
  export function flip(opts?: { direction?: SlideDirection; perspective?: number }): TransitionPresentation;
  export function clockWipe(): TransitionPresentation;
  export const TransitionSeries: ((props: { children?: any }) => any) & {
    Sequence: (props: { durationInFrames?: number; duration?: number; offset?: number; children?: any }) => any;
    Transition: (props: { presentation?: TransitionPresentation; timing?: TransitionTiming }) => any;
    Overlay: (props: { durationInFrames?: number; duration?: number; children?: any }) => any;
  };
}
declare module "anon:transitions" { export * from "anonmotion/transitions"; }

declare module "anonmotion/shapes" {
  export interface ShapeResult { path: string; width: number; height: number; transformOrigin: string; }
  export function makeRect(opts: { width: number; height: number; cornerRadius?: number }): ShapeResult;
  export function makeCircle(opts: { radius: number }): ShapeResult;
  export function makeEllipse(opts: { rx: number; ry: number }): ShapeResult;
  export function makeTriangle(opts: { length: number; direction?: "up" | "down" | "left" | "right" }): ShapeResult;
  export function makePolygon(opts: { points: number; radius: number }): ShapeResult;
  export function makeStar(opts: { points: number; innerRadius: number; outerRadius: number }): ShapeResult;
  export function makePie(opts: { radius: number; progress: number; closePath?: boolean; counterClockwise?: boolean; rotationOffset?: number }): ShapeResult;
  export { projectIso, morphPolygon } from "anonmotion";
}
declare module "anon:shapes" { export * from "anonmotion/shapes"; }

declare module "anonmotion/paths" {
  export function getLength(d: string): number;
  export function getPointAtLength(d: string, length: number): { x: number; y: number };
  export function getTangentAtLength(d: string, length: number): { x: number; y: number };
  export function evolvePath(progress: number, d: string): { strokeDasharray: string; strokeDashoffset: number; length: number };
  export function getBoundingBox(d: string): { x1: number; y1: number; x2: number; y2: number; width: number; height: number };
  export function reversePath(d: string): string;
  export function translatePath(d: string, dx: number, dy: number): string;
  export function scalePath(d: string, sx: number, sy?: number): string;
  export function interpolatePath(t: number, pathA: string, pathB: string, samples?: number): string;
}
declare module "anon:paths" { export * from "anonmotion/paths"; }

declare module "anonmotion/noise" {
  export function noise2D(seed: string | number, x: number, y: number): number;
  export function noise3D(seed: string | number, x: number, y: number, z: number): number;
  export function noise4D(seed: string | number, x: number, y: number, z: number, w: number): number;
}
declare module "anon:noise" { export * from "anonmotion/noise"; }

declare module "anonmotion/layout" {
  export { measureText, fitText, rasterizeGlyph, framesFromSeconds } from "anonmotion";
  export function fillTextBox(opts: { maxBoxWidth: number; maxLines?: number; fontSize: number; fontFamily?: string; fontWeight?: number | string; text?: string }): {
    lines: string[]; exceedsBox: boolean; add(word: string): { newLine: boolean; exceedsBox: boolean };
  };
}
declare module "anon:layout" { export * from "anonmotion/layout"; }

declare module "anonmotion/shader" {
  import type { EffectDescriptor, ShaderDescriptor } from "anonmotion";
  export type { EffectDescriptor, ShaderDescriptor };

  export type Float = number;
  export type Int = number;
  export type Uint = number;
  export type Bool = boolean;

  interface VecOps<Self> {
    add(b: Self | Float): Self;
    sub(b: Self | Float): Self;
    mul(b: Self | Float): Self;
    div(b: Self | Float): Self;
    scale(s: Float): Self;
    neg(): Self;
  }

  export interface Vec2 extends VecOps<Vec2> {
    readonly __amVec: 2;
    x: Float; y: Float; r: Float; g: Float; s: Float; t: Float;
    xx: Vec2; xy: Vec2; yx: Vec2; yy: Vec2; rg: Vec2; gr: Vec2; st: Vec2; ts: Vec2;
    mul(b: Vec2 | Float | Mat2): Vec2;
  }
  export interface Vec3 extends VecOps<Vec3> {
    readonly __amVec: 3;
    x: Float; y: Float; z: Float; r: Float; g: Float; b: Float;
    xx: Vec2; yy: Vec2; zz: Vec2; rr: Vec2; gg: Vec2; bb: Vec2;
    xy: Vec2; xz: Vec2; yx: Vec2; yz: Vec2; zx: Vec2; zy: Vec2;
    xxx: Vec3; yyy: Vec3; zzz: Vec3; rrr: Vec3; ggg: Vec3; bbb: Vec3;
    xyz: Vec3; xzy: Vec3; yxz: Vec3; yzx: Vec3; zxy: Vec3; zyx: Vec3;
    rgb: Vec3; rbg: Vec3; grb: Vec3; gbr: Vec3; brg: Vec3; bgr: Vec3;
    mul(b: Vec3 | Float | Mat3): Vec3;
  }
  export interface Vec4 extends VecOps<Vec4> {
    readonly __amVec: 4;
    x: Float; y: Float; z: Float; w: Float;
    r: Float; g: Float; b: Float; a: Float;
    xx: Vec2; yy: Vec2; zz: Vec2; ww: Vec2;
    xy: Vec2; xz: Vec2; xw: Vec2; yz: Vec2; yw: Vec2; zw: Vec2;
    xxx: Vec3; yyy: Vec3; zzz: Vec3; www: Vec3;
    xyz: Vec3; xyw: Vec3; xzw: Vec3; yzw: Vec3; rgb: Vec3; bgr: Vec3;
    xyzw: Vec4; rgba: Vec4; bgra: Vec4;
    mul(b: Vec4 | Float | Mat4): Vec4;
  }
  export type IVec2 = Vec2;
  export type IVec3 = Vec3;
  export type IVec4 = Vec4;
  export type UVec2 = Vec2;
  export type UVec3 = Vec3;
  export type UVec4 = Vec4;
  export interface Mat2 { readonly __amMat: 2; mul(v: Vec2): Vec2; mul(m: Mat2): Mat2; }
  export interface Mat3 { readonly __amMat: 3; mul(v: Vec3): Vec3; mul(m: Mat3): Mat3; }
  export interface Mat4 { readonly __amMat: 4; mul(v: Vec4): Vec4; mul(m: Mat4): Mat4; }
  export type FixedArray<T, _N extends number> = readonly T[];
  export type Vec = Vec2 | Vec3 | Vec4;
  export type NumOrVec = Float | Vec2 | Vec3 | Vec4;
  export type ShaderValue = Float | Int | Uint | Bool | Vec2 | Vec3 | Vec4 | Mat2 | Mat3 | Mat4 | void;

  /** Unified 2D texture/layer/backdrop sampling interface (`layer`, `ctx.backdrop`, `ImageHandle`). */
  export interface Sampler {
    sample(pos: Vec2): Vec4;
    at(pos: Vec2): Vec4;
    readonly size: Vec2;
  }

  /** Context passed to `shader`, `shader.color`, and `shader.distort` entry points. */
  export interface ShaderContext {
    readonly size: Vec2;
    readonly pixelScale: Float;
    readonly backdrop: Sampler;
    readonly source: Sampler;
    readonly image0: Sampler;
    readonly image1: Sampler;
    readonly image2: Sampler;
    readonly image3: Sampler;
    readonly dst: Vec4;
    readonly instanceIndex: Int;
    instanceData(idx: Int): Float;
  }

  export interface ShaderEntryOptions {
    name?: string;
    maxOffset?: [number, number];
    enabled?: boolean;
  }

  export const shader: {
    (fn: (pos: Vec2, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): ShaderDescriptor;
    color(fn: (pos: Vec2, color: Vec4, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): EffectDescriptor;
    layer(fn: (pos: Vec2, layer: Sampler, ctx: ShaderContext) => Vec4, opts?: ShaderEntryOptions): EffectDescriptor;
    distort(fn: (pos: Vec2, ctx: ShaderContext) => Vec2, opts?: ShaderEntryOptions): EffectDescriptor;
  };

  /** Marks a captured JS value as a compile-time constant (for loop bounds & shader variants). */
  export function comptime<T>(value: T): T;

  export function vec2(x: number, y?: number): Vec2;
  export function vec2(xy: readonly [number, number] | readonly number[]): Vec2;
  export function vec3(x: number, y?: number, z?: number): Vec3;
  export function vec3(xy: Vec2, z: number): Vec3;
  export function vec3(x: number, yz: Vec2): Vec3;
  export function vec3(v: Vec4): Vec3;
  export function vec3(rgb: readonly [number, number, number] | readonly number[]): Vec3;
  export function vec4(x: number, y?: number, z?: number, w?: number): Vec4;
  export function vec4(xyz: Vec3, w: number): Vec4;
  export function vec4(x: number, yzw: Vec3): Vec4;
  export function vec4(xy: Vec2, zw: Vec2): Vec4;
  export function vec4(xy: Vec2, z: number, w: number): Vec4;
  export function vec4(x: number, yz: Vec2, w: number): Vec4;
  export function vec4(x: number, y: number, zw: Vec2): Vec4;
  export function vec4(rgba: readonly [number, number, number, number] | readonly number[]): Vec4;
  export function ivec2(...args: number[]): Vec2;
  export function ivec3(...args: number[]): Vec3;
  export function ivec4(...args: number[]): Vec4;
  export function uvec2(...args: number[]): Vec2;
  export function uvec3(...args: number[]): Vec3;
  export function uvec4(...args: number[]): Vec4;
  export function mat2(...args: (number | Vec2)[]): Mat2;
  export function mat3(...args: (number | Vec3)[]): Mat3;
  export function mat4(...args: (number | Vec4)[]): Mat4;
  export function float(x: number): Float;
  export function int(x: number): Int;
  export function uint(x: number): Uint;

  export function add<T extends NumOrVec>(a: T, b: T | Float): T;
  export function sub<T extends NumOrVec>(a: T, b: T | Float): T;
  export function mul<T extends NumOrVec>(a: T, b: T | Float): T;
  export function div<T extends NumOrVec>(a: T, b: T | Float): T;
  export function scale<T extends NumOrVec>(a: T, s: Float): T;
  export function neg<T extends NumOrVec>(a: T): T;

  type U1 = <T extends NumOrVec>(x: T) => T;
  type B2 = <T extends NumOrVec>(a: T, b: T | Float) => T;
  type B2Same = <T extends NumOrVec>(a: T, b: T) => T;
  export const sin: U1, cos: U1, tan: U1, asin: U1, acos: U1, atan: U1, exp: U1, exp2: U1, log: U1, log2: U1,
    sqrt: U1, inversesqrt: U1, abs: U1, sign: U1, floor: U1, ceil: U1, trunc: U1, fract: U1, normalize: U1, dfdx: U1, dfdy: U1, fwidth: U1;
  export const atan2: B2Same, pow: B2Same, reflect: B2Same;
  export const min: B2, max: B2;
  export function mod<T extends NumOrVec>(x: T, y: T | Float): T;
  export function clamp<T extends NumOrVec>(x: T, lo: T | Float, hi: T | Float): T;
  export function mix<T extends NumOrVec>(a: T, b: T, t: T | Float): T;
  export function step<T extends NumOrVec>(edge: T | Float, x: T): T;
  export function smoothstep<T extends NumOrVec>(e0: T | Float, e1: T | Float, x: T): T;
  export function length(v: NumOrVec): Float;
  export function distance<T extends NumOrVec>(a: T, b: T): Float;
  export function dot<T extends NumOrVec>(a: T, b: T): Float;
  export function cross(a: Vec3, b: Vec3): Vec3;
  export function refract<T extends NumOrVec>(i: T, n: T, eta: Float): T;
  export function discard(): void;
}
declare module "anon:shader" { export * from "anonmotion/shader"; }

declare module "@anonmotion/jsx-runtime" { export * from "anonmotion/jsx-runtime"; }
declare module "@anonmotion/core" { export * from "anonmotion/core"; }
declare module "@anonmotion/easing" { export * from "anonmotion/easing"; }
declare module "@anonmotion/animation" { export * from "anonmotion/animation"; }
declare module "@anonmotion/ui" { export * from "anonmotion/ui"; }
declare module "@anonmotion/canvas" { export * from "anonmotion/canvas"; }
declare module "@anonmotion/shader" { export * from "anonmotion/shader"; }
declare module "@anonmotion/player" { export * from "anonmotion/player"; }
declare module "@anonmotion/transitions" { export * from "anonmotion/transitions"; }
declare module "@anonmotion/shapes" { export * from "anonmotion/shapes"; }
declare module "@anonmotion/paths" { export * from "anonmotion/paths"; }
declare module "@anonmotion/noise" { export * from "anonmotion/noise"; }
declare module "@anonmotion/layout" { export * from "anonmotion/layout"; }

declare module "@anonmotion/effects" {
  import type { EffectDescriptor } from "anonmotion";
  export type { EffectDescriptor };
  type ColorInput = string | [number, number, number];
  type ColorAlphaInput = string | [number, number, number, number?];
  type Fx<O = {}> = (opts?: O & { enabled?: boolean }) => EffectDescriptor;

  // 1. Color & Gradient (21)
  export const brightness: Fx<{ amount?: number }>, contrast: Fx<{ amount?: number }>, saturation: Fx<{ amount?: number }>,
    grayscale: Fx<{ amount?: number }>, invert: Fx<{ amount?: number }>, vibrance: Fx<{ amount?: number }>;
  export const exposure: Fx<{ exposure?: number; stops?: number }>;
  export const hue: Fx<{ angle?: number; degrees?: number; hue?: number }>;
  export const tint: Fx<{ color?: ColorInput; amount?: number }>;
  export const duotone: Fx<{ dark?: ColorInput; light?: ColorInput; shadows?: ColorInput; highlights?: ColorInput; amount?: number }>;
  export const colorCorrection: Fx<{ brightness?: number; contrast?: number; saturation?: number; exposure?: number; gamma?: number; hue?: number }>;
  export const colorKey: Fx<{ color?: ColorInput; threshold?: number; smoothness?: number; spill?: number }>;
  export const curves: Fx<{ shadows?: number; midtones?: number; highlights?: number }>;
  export const levels: Fx<{ inputBlack?: number; inputWhite?: number; gamma?: number; outputBlack?: number; outputWhite?: number }>;
  export const shadowsHighlights: Fx<{ shadows?: number; highlights?: number }>;
  export const whiteBalance: Fx<{ temperature?: number; tint?: number }>;
  export const lut: Fx<{ preset?: "tealOrange" | "warmFilm" | "coolNoir" | "fadedVintage" | "cyberpunk"; intensity?: number; shadowTint?: ColorInput; highlightTint?: ColorInput }>;
  export const thermalVision: Fx<{ amount?: number; contrast?: number }>;
  export const linearGradient: Fx<{ from?: ColorInput; to?: ColorInput; angle?: number; opacity?: number }>;
  export const linearGradientTint: Fx<{ from?: ColorInput; to?: ColorInput; angle?: number; amount?: number }>;
  export const repeatingLinearGradient: Fx<{ from?: ColorInput; to?: ColorInput; angle?: number; repeat?: number; opacity?: number }>;

  // 2. Blur & Shadow (11)
  export function ringBlur(
    src: import("anonmotion/shader").Sampler,
    pos: import("anonmotion/shader").Vec2,
    r: import("anonmotion/shader").Float,
  ): import("anonmotion/shader").Vec4;
  export const blur: Fx<{ radius?: number }>;
  export const lensBlur: Fx<{ radius?: number; highlightBoost?: number; samples?: number }>;
  export const linearProgressiveBlur: Fx<{ radius?: number; angle?: number; start?: number; end?: number }>;
  export const radialProgressiveBlur: Fx<{ radius?: number; centerX?: number; centerY?: number; innerRadius?: number; outerRadius?: number }>;
  export const regionBlur: Fx<{ x?: number; y?: number; width?: number; height?: number; radius?: number; feather?: number }>;
  export const zoomBlur: Fx<{ centerX?: number; centerY?: number; strength?: number; samples?: number }>;
  export const dropShadow: Fx<{ offsetX?: number; offsetY?: number; blur?: number; color?: ColorAlphaInput }>;
  export const longShadows: Fx<{ angle?: number; length?: number; color?: ColorAlphaInput; steps?: number }>;
  export const glow: Fx<{ radius?: number; intensity?: number; threshold?: number; color?: ColorInput }>;
  export const outline: Fx<{ width?: number; color?: ColorAlphaInput }>;
  export const lightTrail: Fx<{ angle?: number; length?: number; threshold?: number; intensity?: number; steps?: number }>;

  // 3. Reveal (6)
  export const evolve: Fx<{ progress?: number; scale?: number; softness?: number }>;
  export const tear: Fx<{ progress?: number; angle?: number; roughness?: number; edgeColor?: ColorInput }>;
  export const filmBurn: Fx<{ progress?: number; scale?: number; glow?: number }>;
  export const radialWipe: Fx<{ progress?: number; centerX?: number; centerY?: number; feather?: number; startAngle?: number }>;
  export const irisWipe: Fx<{ progress?: number; centerX?: number; centerY?: number; feather?: number }>;
  export const venetianBlinds: Fx<{ progress?: number; count?: number; angle?: number; feather?: number }>;

  // 4. Distort (13)
  export const barrelDistortion: Fx<{ strength?: number; zoom?: number }>;
  export const chromaticAberration: Fx<{ intensity?: number; angle?: number; radial?: boolean }>;
  export const fisheye: Fx<{ strength?: number }>;
  export const magnify: Fx<{ centerX?: number; centerY?: number; radius?: number; zoom?: number; feather?: number; shape?: "circle" | "square" }>;
  export const cornerPin: Fx<{ topLeft?: [number, number]; topRight?: [number, number]; bottomLeft?: [number, number]; bottomRight?: [number, number] }>;
  export const pageTurn: Fx<{ progress?: number; radius?: number; backOpacity?: number }>;
  export const sphere: Fx<{ radius?: number; rotation?: number; shading?: number }>, cylinder: Fx<{ radius?: number; rotation?: number; shading?: number }>;
  export const wave: Fx<{ amplitude?: number; wavelength?: number; phase?: number; direction?: "horizontal" | "vertical" }>;
  export const skew: Fx<{ skewX?: number; skewY?: number }>;
  export const turbulentDisplace: Fx<{ amount?: number; size?: number; evolution?: number }>;
  export const noiseDisplacement: Fx<{ amount?: number; scale?: number; seed?: number }>;
  export const glitch: Fx<{ intensity?: number; seed?: number; slices?: number }>;

  // 5. Stylize (12)
  export const pixelate: Fx<{ blockSize?: number; size?: number }>;
  export const halftone: Fx<{ dotSize?: number; shape?: "circle" | "square" | "line"; inkColor?: ColorInput; paperColor?: ColorInput; preserveColor?: boolean }>;
  export const vignette: Fx<{ amount?: number; radius?: number; softness?: number; color?: ColorInput }>;
  export const scanlines: Fx<{ spacing?: number; opacity?: number; offset?: number }>;
  export const speckle: Fx<{ density?: number; amount?: number; seed?: number }>;
  export const noise: Fx<{ amount?: number; seed?: number; monochrome?: boolean }>;
  export const emboss: Fx<{ angle?: number; depth?: number; strength?: number; blend?: number }>;
  export const bevelAlpha: Fx<{ thickness?: number; angle?: number; strength?: number }>;
  export const roughenEdges: Fx<{ border?: number; scale?: number; evolution?: number }>;
  export const shatter: Fx<{ progress?: number; scale?: number; spread?: number }>;
  export const shine: Fx<{ progress?: number; width?: number; intensity?: number; angle?: number; color?: ColorInput }>;
  export const shrinkwrap: Fx<{ highlight?: number; contrast?: number }>;

  // 6. Generate (11)
  export const fractalNoise: Fx<{ scale?: number; evolution?: number; colorA?: ColorInput; colorB?: ColorInput; opacity?: number }>;
  export const whiteNoise: Fx<{ seed?: number; opacity?: number }>;
  export const lightning: Fx<{ time?: number; color?: ColorInput; thickness?: number; intensity?: number }>;
  export const rainFall: Fx<{ time?: number; density?: number; opacity?: number; slant?: number; layers?: number }>;
  export const snowFall: Fx<{ time?: number; density?: number; opacity?: number; layers?: number }>;
  export const gridlines: Fx<{ spacing?: number; lineWidth?: number; color?: ColorInput; opacity?: number }>;
  export const checkerboard: Fx<{ size?: number; colorA?: ColorInput; colorB?: ColorInput; opacity?: number }>;
  export const contourLines: Fx<{ scale?: number; levels?: number; thickness?: number; evolution?: number; color?: ColorInput; opacity?: number }>;
  export const liquidContours: Fx<{ scale?: number; time?: number; colorA?: ColorInput; colorB?: ColorInput; opacity?: number }>;
  export const tvSignal: Fx<{ time?: number; strength?: number }>;
  export const lightLeak: Fx<{ time?: number; progress?: number; seed?: number; hueShift?: number; intensity?: number }>;

  // 7. Transform (3)
  export const transform: Fx<{ x?: number; y?: number; scale?: number; scaleX?: number; scaleY?: number; rotation?: number; anchorX?: number; anchorY?: number }>;
  export const mirror: Fx<{ horizontal?: boolean; vertical?: boolean }>;
  export const tile: Fx<{ columns?: number; rows?: number; offsetX?: number; offsetY?: number }>;
}
declare module "@anonmotion/effects/*" { export * from "@anonmotion/effects"; }
declare module "anonmotion/effects" { export * from "@anonmotion/effects"; }
declare module "anonmotion/effects/*" { export * from "@anonmotion/effects"; }
declare module "anon:effects" { export * from "@anonmotion/effects"; }

declare module "@anonmotion/gif" {
  import type { GifHandle, BaseElementProps } from "anonmotion";
  export type { GifHandle };
  export interface GifProps extends BaseElementProps {
    src: GifHandle | string; fit?: "contain" | "cover" | "fill" | "none" | "scaleDown";
    loop?: boolean; playbackRate?: number; startFrom?: number; frame?: number; gifFrame?: number;
  }
  export function Gif(props: GifProps): any;
  export const AnimatedImage: typeof Gif;
  export function getGifFrameIndex(gif: GifHandle, seconds: number, opts?: { loop?: boolean; playbackRate?: number }): number;
}
declare module "anonmotion/gif" { export * from "@anonmotion/gif"; }
declare module "anon:gif" { export * from "@anonmotion/gif"; }

declare module "@anonmotion/fonts" {
  import type { AssetsLoader } from "anonmotion";
  export function loadFont(opts: { assets: AssetsLoader; family: string; url: string }): string;
  export function loadGoogleFont(opts: { assets: AssetsLoader; family: string; weight?: number; italic?: boolean }): string;
}
declare module "anonmotion/fonts" { export * from "@anonmotion/fonts"; }
declare module "anon:fonts" { export * from "@anonmotion/fonts"; }

declare module "@anonmotion/motion-blur" {
  export interface TrailProps { layers?: number; lagInFrames?: number; trailOpacity?: number; children?: any; }
  export interface CameraMotionBlurProps { shutterAngle?: number; samples?: number; children?: any; }
  export function Trail(props: TrailProps): any;
  export function CameraMotionBlur(props: CameraMotionBlurProps): any;
}
declare module "anonmotion/motion-blur" { export * from "@anonmotion/motion-blur"; }
declare module "anon:motion-blur" { export * from "@anonmotion/motion-blur"; }

declare module "@anonmotion/lottie" {
  export interface LottieAnimationData { v?: string; fr?: number; ip?: number; op?: number; w?: number; h?: number; layers?: any[]; assets?: any[]; }
  export interface LottieProps {
    animationData: LottieAnimationData; width?: number; height?: number; fill?: boolean;
    loop?: boolean; playbackRate?: number; direction?: "forward" | "backward"; frame?: number;
    x?: number; y?: number; opacity?: number; key?: any;
  }
  export function Lottie(props: LottieProps): any;
  export function getLottieDurationInFrames(data: LottieAnimationData, compositionFps?: number): number;
}
declare module "anonmotion/lottie" { export * from "@anonmotion/lottie"; }
declare module "anon:lottie" { export * from "@anonmotion/lottie"; }

declare module "@anonmotion/media-utils" {
  import type { SoundHandle, VideoHandle } from "anonmotion";
  export interface AudioData {
    readonly id: number; readonly sampleRate: number; readonly channelCount: number;
    readonly sampleCount: number; readonly durationInSeconds: number; readonly sound: SoundHandle;
  }
  export interface VideoMetadata {
    readonly width: number; readonly height: number; readonly fps: number;
    readonly durationInSeconds: number; readonly aspectRatio: number; readonly hasAudio: boolean;
  }
  interface VisualizeBase { audioData: AudioData | SoundHandle; frame: number; fps: number; numberOfSamples?: number; }
  export interface VisualizeAudioOptions extends VisualizeBase { smoothing?: boolean; minDb?: number; maxDb?: number; }
  export interface VisualizeAudioWaveformOptions extends VisualizeBase { windowInSeconds?: number; signed?: boolean; }
  export function getAudioData(src: SoundHandle | string): AudioData;
  export function getVideoMetadata(src: VideoHandle | string): VideoMetadata;
  export function visualizeAudio(opts: VisualizeAudioOptions): number[];
  export function visualizeAudioWaveform(opts: VisualizeAudioWaveformOptions): number[];
  export function createSmoothSvgPath(opts: { points: { x: number; y: number }[]; tension?: number }): string;
}
declare module "anonmotion/media-utils" { export * from "@anonmotion/media-utils"; }
declare module "anon:media-utils" { export * from "@anonmotion/media-utils"; }

declare module "@anonmotion/captions" {
  export interface Caption { text: string; startMs: number; endMs: number; timestampMs?: number | null; confidence?: number | null; }
  export interface TikTokToken { text: string; fromMs: number; toMs: number; }
  export interface TikTokPage { text: string; startMs: number; durationMs: number; tokens: TikTokToken[]; }
  export function parseSrt(opts: { input: string }): { captions: Caption[] };
  export function parseVtt(opts: { input: string }): { captions: Caption[] };
  export function serializeSrt(opts: { lines?: Caption[]; captions?: Caption[] }): string;
  export function serializeVtt(opts: { captions: Caption[] }): string;
  export function createTikTokStyleCaptions(opts: { captions: Caption[]; combineTokensWithinMilliseconds: number }): { pages: TikTokPage[] };
  export function getActiveCaption(captions: Caption[], timeMs: number): Caption | null;
  export function getActivePage(pages: TikTokPage[], timeMs: number): TikTokPage | null;
}
declare module "anonmotion/captions" { export * from "@anonmotion/captions"; }
declare module "anon:captions" { export * from "@anonmotion/captions"; }
