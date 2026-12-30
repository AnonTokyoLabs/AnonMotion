/// <reference path="./jsx-runtime.d.ts" />
/// <reference path="./shader.d.ts" />
/// <reference path="./effects.d.ts" />
/// <reference path="./transitions.d.ts" />
/// <reference path="./canvas.d.ts" />
/// <reference path="./player.d.ts" />
/// <reference path="./media.d.ts" />
/// <reference path="./three.d.ts" />
/// <reference path="./particles.d.ts" />

declare module "anonmotion" {
  import type { EffectDescriptor, ShaderDescriptor, Vec2, Vec4 } from "@anonmotion/shader";
  import type { GifProps } from "@anonmotion/gif";

  // ---------- Easing ----------
  export type EasingFunction = (t: number) => number;
  export type EasingName = "linear" | "ease" | "easeIn" | "easeOut" | "easeInOut" | "bounce" | [number, number, number, number] | EasingFunction;

  export const Easing: {
    linear: EasingFunction; step0: EasingFunction; step1: EasingFunction; ease: EasingFunction;
    quad: EasingFunction; cubic: EasingFunction; sin: EasingFunction; circle: EasingFunction;
    exp: EasingFunction; bounce: EasingFunction;
    poly(n: number): EasingFunction; elastic(bounciness?: number): EasingFunction; back(s?: number): EasingFunction;
    bezier(x1: number, y1: number, x2: number, y2: number): EasingFunction;
    in(fn: EasingFunction): EasingFunction; out(fn: EasingFunction): EasingFunction; inOut(fn: EasingFunction): EasingFunction;
  };
  export function resolveEasing(easing: EasingName | string | null | undefined): EasingFunction | null;

  // ---------- Spring, Interpolation & Motion Components ----------
  export type SpringPreset = "smooth" | "snappy" | "bouncy";
  export type Extrapolate = "clamp" | "extend" | "identity";
  export type SpringConfig = { mass?: number; stiffness?: number; damping?: number; overshootClamping?: boolean };
  export interface SpringOptions extends Omit<SpringConfig, "overshootClamping"> {
    frame?: number; fps?: number; preset?: SpringPreset; durationMs?: number; bounce?: number; from?: number; to?: number;
    delay?: number; durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean;
  }

  export type StaggerDirection = "forward" | "reverse" | "center" | "random";
  export type Keyframes<T = number> = T | readonly T[];
  export type TextSplitMode = "none" | "character" | "word" | "line";

  export interface MotionTimingOptions {
    frame?: number;
    frames?: [number, number];
    delay?: number;
    duration?: number;
    stagger?: number;
    index?: number;
    count?: number;
    staggerDirection?: StaggerDirection;
    seed?: string | number;
    easing?: EasingName;
    ease?: EasingName;
    cycleOffset?: number;
  }
  export interface MotionTimingResult {
    readonly frame: number;
    readonly progress: number;
    readonly eased: number;
    readonly startFrame: number;
    readonly endFrame: number;
    readonly duration: number;
    readonly started: boolean;
    readonly finished: boolean;
  }

  export interface MotionTransition extends Omit<MotionTimingOptions, "index" | "count"> {
    x?: Keyframes<number>;
    y?: Keyframes<number>;
    z?: Keyframes<number>;
    scale?: Keyframes<number>;
    scaleX?: Keyframes<number>;
    scaleY?: Keyframes<number>;
    rotate?: Keyframes<number>;
    rotateX?: Keyframes<number>;
    rotateY?: Keyframes<number>;
    skewX?: Keyframes<number>;
    skewY?: Keyframes<number>;
    opacity?: Keyframes<number>;
    blur?: Keyframes<number>;
    color?: Keyframes<string>;
    backgroundColor?: Keyframes<string>;
    oklab?: boolean;
    perspective?: number;
  }
  export interface StaggeredMotionProps extends BaseElementProps {
    transition?: MotionTransition;
    cycleOffset?: number;
    direction?: "row" | "column";
  }

  export interface TextCycleConfig {
    texts: readonly string[];
    itemDuration: number;
    loop?: boolean;
  }
  export interface AnimatedTextTransition extends MotionTransition {
    split?: TextSplitMode;
    splitStagger?: number;
    cycle?: TextCycleConfig;
  }
  export interface AnimatedTextProps extends BaseElementProps {
    text?: string;
    transition?: AnimatedTextTransition;
  }

  export interface TypeWriterProps extends BaseElementProps {
    text?: string | readonly string[];
    delay?: number;
    typeSpeed?: number;
    deleteSpeed?: number;
    pauseAfterType?: number;
    pauseAfterDelete?: number;
    loop?: boolean;
    cursor?: boolean | string;
    cursorBlinkFrames?: number;
    cursorColor?: string;
    errorRate?: number;
    errorCorrectDelay?: number;
    seed?: string | number;
    variance?: number;
  }

  export interface AnimatedCounterProps extends BaseElementProps {
    values: readonly number[];
    frame?: number;
    frames?: [number, number];
    delay?: number;
    duration?: number;
    easing?: EasingName;
    ease?: EasingName;
    toFixed?: number;
    separator?: boolean | string;
    format?: (value: number) => string;
    prefix?: string;
    postfix?: string;
  }

  export interface GradientStopSpec { color: string; at: number; }
  export interface GradientSpec {
    type?: "linear" | "radial" | "conic";
    stops?: readonly GradientStopSpec[];
    colors?: readonly string[];
    from?: string;
    to?: string;
    angle?: number;
    centerX?: number;
    centerY?: number;
    radius?: number;
  }
  export interface GradientTransitionProps extends BaseElementProps {
    gradients: readonly GradientSpec[];
    frame?: number;
    frames?: [number, number];
    delay?: number;
    duration?: number;
    easing?: EasingName;
    ease?: EasingName;
    oklab?: boolean;
    cornerRadius?: number;
  }

  export function interpolate(value: number, inputRange: number[], outputRange: number[], options?: { easing?: EasingName; ease?: EasingName; extrapolate?: Extrapolate; extrapolateLeft?: Extrapolate; extrapolateRight?: Extrapolate }): number;
  export function interpolateColors(value: number, inputRange: number[], outputColors: string[], options?: { easing?: EasingName; ease?: EasingName; oklab?: boolean }): string;
  export function spring(options?: SpringPreset | (SpringOptions & { config?: SpringConfig })): number;
  export function springIn(frames: number, options?: SpringPreset | SpringOptions): number;
  export function measureSpring(opts?: { fps?: number; config?: Omit<SpringConfig, "overshootClamping">; threshold?: number; durationRestThreshold?: number }): number;
  export function stepFrame(frame: number, step: number): number;
  export function makeTransform(transforms: string[]): string;
  export function useMotionTiming(options?: MotionTimingOptions): MotionTimingResult;
  export function StaggeredMotion(props: StaggeredMotionProps): any;
  export function AnimatedText(props: AnimatedTextProps): any;
  export function TypeWriter(props: TypeWriterProps): any;
  export function AnimatedCounter(props: AnimatedCounterProps): any;
  export function GradientTransition(props: GradientTransitionProps): any;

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

  // ---------- Layout & Styling ----------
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

  // ---------- Core Runtime, Composition, Timeline & Media ----------
  export interface FrameInfo { index: number; exact: number; count: number; fps: number; seconds: number; progress: number; timeMs: number; }
  export interface ViewportRect {
    readonly width: number;
    readonly height: number;
    readonly x: number;
    readonly y: number;
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly cx: number;
    readonly cy: number;
    readonly vw: number;
    readonly vh: number;
    readonly vmin: number;
    readonly vmax: number;
    readonly aspectRatio: number;
  }
  export interface VideoConfig { id: string; width: number; height: number; fps: number; durationInFrames: number; scale: number; readonly viewport: ViewportRect; }
  export interface SoundHandle { readonly __amAsset: "sound"; readonly id: number; readonly sampleRate: number; readonly channelCount: number; readonly durationInSeconds: number; }
  export interface ImageHandle {
    readonly __amAsset: "image"; readonly id: number; readonly width: number; readonly height: number;
    sample(pos: Vec2): Vec4;
    sampleRaw(uv: Vec2): Vec4;
    at(pos: Vec2): Vec4;
    readonly size: Vec2;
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
    duck(target: SoundHandle | string, sidechain: SoundHandle | string, opts?: AudioDuckConfig): SoundHandle;
    shader(shaderSource: string | ShaderDescriptor | EffectDescriptor): ShaderHandle;
    shaderFile(path: string): ShaderHandle;
    font(path: string, family?: string): string;
    googleFont(family: string, opts?: { weight?: number; italic?: boolean } | number): string;
    geometry(geo: any): import("@anonmotion/three").GeometryHandle;
    gltf(path: string): import("@anonmotion/three").ModelHandle;
    hdri(path: string): import("@anonmotion/three").HDRIHandle;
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

  export interface AudioCarveOptions {
    /** Center frequency of the dynamic vocal-presence EQ notch in Hz (default 2200). */
    freqHz?: number;
    /** Q factor controlling notch bandwidth (default 0.85). */
    q?: number;
    /** Mid-band attenuation in dB at full ducking depth, in [-24, 0] (default -6). */
    gainDb?: number;
  }

  export interface AudioDuckConfig {
    /** Target linear gain multiplier while ducked, in [0, 1] (default 0.25, ~-12 dB). */
    gain?: number;
    /** Alternative to `gain`: target attenuation in dB (e.g. -12). Overrides `gain` when set. */
    gainDb?: number;
    /** Sidechain RMS detector threshold in dBFS (default -32). */
    thresholdDb?: number;
    /** Soft-knee width in dB around `thresholdDb` (default 6). */
    kneeDb?: number;
    /** Exponential fade-down time constant in milliseconds (default 60). */
    attackMs?: number;
    /** Hold duration in milliseconds before releasing across brief speech pauses (default 180). */
    holdMs?: number;
    /** Exponential recovery time constant in milliseconds (default 320). */
    releaseMs?: number;
    /** Lookahead window in milliseconds so ducking begins just before speech starts (default 25). */
    lookaheadMs?: number;
    /** Dynamic vocal-presence EQ carving: `true` for defaults or custom `AudioCarveOptions`. */
    carve?: boolean | AudioCarveOptions;
  }

  export interface AudioDuckOptions extends AudioDuckConfig {
    /** Sidechain bus name (or list of bus names) that triggers ducking (e.g. "voice"). */
    by: string | readonly string[];
  }

  export interface AudioPlayOptions {
    volume?: number | ((frame: number) => number); muted?: boolean;
    trimBefore?: number; trimAfter?: number; startFrom?: number; endAt?: number;
    startMs?: number; startSeconds?: number; endSeconds?: number; playbackRate?: number; loop?: boolean;
    /** Named audio bus this cue contributes to for sidechain routing (e.g. "voice", "sfx"). */
    bus?: string;
    /** Sidechain auto-ducking triggered by one or more named buses (`"voice"`, `["voice", "sfx"]`, or options). */
    duck?: string | readonly string[] | AudioDuckOptions;
  }

  export interface ImageProps extends BaseElementProps { src: ImageHandle | string; fit?: ObjectFit; alt?: string; }
  export interface VideoProps extends BaseElementProps, AudioPlayOptions { src: VideoHandle | string; frame?: number; fit?: ObjectFit; }

  export function Composition<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: CompositionProps<P, A>): any;
  export function Still<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: StillProps<P, A>): any;
  export function Folder(props: { name: string; children?: any }): any;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;

  export function useFrame(): FrameInfo;
  export function useCurrentFrame(): number;
  export function useVideoConfig(): VideoConfig;
  export function useCurrentScale(): number;
  export function useAssets<A extends Record<string, any> = Record<string, any>>(): A;
  export function getInputProps<P extends Record<string, any> = Record<string, any>>(): P;
  export function getStaticFiles(subDir?: string): StaticFileEntry[];
  export function cancelRender(reason: unknown): never;
  export function prefetch(src: string, options?: PrefetchOptions): PrefetchHandle;
  export function audio(sound: SoundHandle | string | null | undefined, options?: AudioPlayOptions): void;
  export function Audio(props: AudioPlayOptions & { src: SoundHandle | string | null | undefined }): any;
  export const Video: FC<VideoProps>;
  export const OffthreadVideo: typeof Video;
  export const Img: FC<ImageProps>;
  export function AnimatedImage(props: GifProps): any;
  export const Column: FC, Row: FC, Box: FC, Text: FC, Spacer: FC;
  export function random(seed?: string | number): number;
  export function randomFloat(seed: string | number, min: number, max: number): number;
  export function randomInt(seed: string | number, min: number, max: number): number;
  export function randomPick<T>(seed: string | number, items: readonly T[]): T;
  export function staticFile(relPath: string): string;

  export const Fragment: any;
  export function Sequence(props: { from?: number; duration?: number; durationInFrames?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }): any;
  export const Series: ((props: { children?: any }) => any) & { Sequence: (props: { duration?: number; durationInFrames?: number; offset?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }) => any };
  export function Loop(props: { duration?: number; durationInFrames?: number; times?: number; layout?: "absolute-fill" | "none"; children?: any }): any;
  export const AbsoluteFill: FC;
  export function Freeze(props: { frame: number; active?: boolean; children?: any }): any;
  export function Camera(props: BaseElementProps & { x?: number; y?: number; zoom?: number; rotation?: number; originX?: number; originY?: number }): any;
}
