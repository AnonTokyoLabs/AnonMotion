declare module "@anonmotion/easing" {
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
}
declare module "anonmotion/easing" { export * from "@anonmotion/easing"; }
declare module "anon:easing" { export * from "@anonmotion/easing"; }

declare module "@anonmotion/animation" {
  import type { EasingName } from "@anonmotion/easing";
  import type { BaseElementProps } from "@anonmotion/ui";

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
  export function interpolateColor(value: number, inputRange: number[], outputColors: string[], options?: { easing?: EasingName; ease?: EasingName; oklab?: boolean }): string;
  export const interpolateColors: typeof interpolateColor;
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
}
declare module "anonmotion/animation" { export * from "@anonmotion/animation"; }
declare module "anon:animation" { export * from "@anonmotion/animation"; }

declare module "@anonmotion/transitions" {
  export interface TransitionTiming {
    getDurationInFrames(opts: { fps: number }): number;
    getProgress(opts: { frame: number; fps: number }): number;
  }
  export interface TransitionPresentation {
    name: string;
    entering(progress: number, dims: { width: number; height: number }): Record<string, any>;
    exiting(progress: number, dims: { width: number; height: number }): Record<string, any>;
  }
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
    Sequence: (props: { durationInFrames?: number; duration?: number; offset?: number; name?: string; children?: any }) => any;
    Transition: (props: { presentation?: TransitionPresentation; timing?: TransitionTiming }) => any;
    Overlay: (props: { durationInFrames?: number; duration?: number; children?: any }) => any;
  };
}
declare module "anonmotion/transitions" { export * from "@anonmotion/transitions"; }
declare module "anon:transitions" { export * from "@anonmotion/transitions"; }

declare module "@anonmotion/motion-blur" {
  export interface TrailProps { layers?: number; lagInFrames?: number; trailOpacity?: number; children?: any; }
  export interface CameraMotionBlurProps { shutterAngle?: number; samples?: number; children?: any; }
  export function Trail(props: TrailProps): any;
  export function CameraMotionBlur(props: CameraMotionBlurProps): any;
}
declare module "anonmotion/motion-blur" { export * from "@anonmotion/motion-blur"; }
declare module "anon:motion-blur" { export * from "@anonmotion/motion-blur"; }
