declare module "@anonmotion/shapes" {
  export interface ShapeResult { path: string; width: number; height: number; transformOrigin: string; }
  export function makeRect(opts: { width: number; height: number; cornerRadius?: number }): ShapeResult;
  export function makeCircle(opts: { radius: number }): ShapeResult;
  export function makeEllipse(opts: { rx: number; ry: number }): ShapeResult;
  export function makeTriangle(opts: { length: number; direction?: "up" | "down" | "left" | "right" }): ShapeResult;
  export function makePolygon(opts: { points: number; radius: number }): ShapeResult;
  export function makeStar(opts: { points: number; innerRadius: number; outerRadius: number }): ShapeResult;
  export function makePie(opts: { radius: number; progress: number; closePath?: boolean; counterClockwise?: boolean; rotationOffset?: number }): ShapeResult;
  export function projectIso(x: number, y: number, z: number, tileW?: number, tileH?: number): [number, number];
  export function morphPolygon(polyA: [number, number][], polyB: [number, number][], t: number, samples?: number): [number, number][];
}
declare module "anonmotion/shapes" { export * from "@anonmotion/shapes"; }
declare module "anon:shapes" { export * from "@anonmotion/shapes"; }

declare module "@anonmotion/paths" {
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
declare module "anonmotion/paths" { export * from "@anonmotion/paths"; }
declare module "anon:paths" { export * from "@anonmotion/paths"; }

declare module "@anonmotion/noise" {
  export function noise2D(seed: string | number, x: number, y: number): number;
  export function noise3D(seed: string | number, x: number, y: number, z: number): number;
  export function noise4D(seed: string | number, x: number, y: number, z: number, w: number): number;
}
declare module "anonmotion/noise" { export * from "@anonmotion/noise"; }
declare module "anon:noise" { export * from "@anonmotion/noise"; }

declare module "@anonmotion/layout" {
  export type FontSpec = { fontFamily?: string; fontWeight?: number | string; italic?: boolean; letterSpacing?: number };
  export function measureText(opts: FontSpec & { text: string; fontSize: number }): { width: number; height: number };
  export function fitText(opts: FontSpec & { text: string; withinWidth: number; minFontSize?: number; maxFontSize?: number }): { fontSize: number; width: number; height: number };
  export function fillTextBox(opts: { maxBoxWidth: number; maxLines?: number; fontSize: number; fontFamily?: string; fontWeight?: number | string; text?: string }): {
    lines: string[]; exceedsBox: boolean; add(word: string): { newLine: boolean; exceedsBox: boolean };
  };
  export function rasterizeGlyph(ch: string, size?: number, font?: string, threshold?: number): { w: number; h: number; adv: number; minY: number; maxY: number; m: Uint8Array };
  export function framesFromSeconds(seconds: number): number;
}
declare module "anonmotion/layout" { export * from "@anonmotion/layout"; }
declare module "anon:layout" { export * from "@anonmotion/layout"; }

declare module "@anonmotion/gif" {
  import type { GifHandle } from "@anonmotion/core";
  import type { BaseElementProps } from "@anonmotion/ui";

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
  import type { AssetsLoader } from "@anonmotion/core";
  export function loadFont(opts: { assets: AssetsLoader; family: string; url: string }): string;
  export function loadGoogleFont(opts: { assets: AssetsLoader; family: string; weight?: number; italic?: boolean }): string;
}
declare module "anonmotion/fonts" { export * from "@anonmotion/fonts"; }
declare module "anon:fonts" { export * from "@anonmotion/fonts"; }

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
  import type { SoundHandle, VideoHandle } from "@anonmotion/core";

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
