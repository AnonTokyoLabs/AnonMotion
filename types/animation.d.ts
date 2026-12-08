declare module "@anonmotion/easing" {
  export type EasingFunction = (t: number) => number;
  export type NamedEasing =
    | "linear" | "ease" | "easeIn" | "easeOut" | "easeInOut" | "bounce"
    | "easeInQuad" | "easeOutQuad" | "easeInOutQuad"
    | "easeInCubic" | "easeOutCubic" | "easeInOutCubic"
    | "easeInQuart" | "easeOutQuart" | "easeInOutQuart"
    | "easeInQuint" | "easeOutQuint" | "easeInOutQuint"
    | "easeInSine" | "easeOutSine" | "easeInOutSine"
    | "easeInExpo" | "easeOutExpo" | "easeInOutExpo"
    | "easeInCirc" | "easeOutCirc" | "easeInOutCirc"
    | "easeInBack" | "easeOutBack" | "easeInOutBack"
    | "easeInElastic" | "easeOutElastic" | "easeInOutElastic"
    | "easeInBounce" | "easeOutBounce" | "easeInOutBounce";
  export type EasingName = NamedEasing | [number, number, number, number] | EasingFunction;

  export const Easing: {
    linear: EasingFunction; step0: EasingFunction; step1: EasingFunction; ease: EasingFunction;
    quad: EasingFunction; cubic: EasingFunction; sin: EasingFunction; circle: EasingFunction;
    exp: EasingFunction; bounce: EasingFunction;
    poly(n: number): EasingFunction; elastic(bounciness?: number): EasingFunction; back(s?: number): EasingFunction;
    bezier(x1: number, y1: number, x2: number, y2: number): EasingFunction;
    in(fn: EasingFunction): EasingFunction; out(fn: EasingFunction): EasingFunction; inOut(fn: EasingFunction): EasingFunction;
    easeIn: EasingFunction; easeOut: EasingFunction; easeInOut: EasingFunction;
    easeInQuad: EasingFunction; easeOutQuad: EasingFunction; easeInOutQuad: EasingFunction;
    easeInCubic: EasingFunction; easeOutCubic: EasingFunction; easeInOutCubic: EasingFunction;
    easeInQuart: EasingFunction; easeOutQuart: EasingFunction; easeInOutQuart: EasingFunction;
    easeInQuint: EasingFunction; easeOutQuint: EasingFunction; easeInOutQuint: EasingFunction;
    easeInSine: EasingFunction; easeOutSine: EasingFunction; easeInOutSine: EasingFunction;
    easeInExpo: EasingFunction; easeOutExpo: EasingFunction; easeInOutExpo: EasingFunction;
    easeInCirc: EasingFunction; easeOutCirc: EasingFunction; easeInOutCirc: EasingFunction;
    easeInBack: EasingFunction; easeOutBack: EasingFunction; easeInOutBack: EasingFunction;
    easeInElastic: EasingFunction; easeOutElastic: EasingFunction; easeInOutElastic: EasingFunction;
    easeInBounce: EasingFunction; easeOutBounce: EasingFunction; easeInOutBounce: EasingFunction;
  };
  export function resolveEasing(e: EasingName | string | null | undefined): EasingFunction | null;
}
declare module "anonmotion/easing" { export * from "@anonmotion/easing"; }
declare module "anon:easing" { export * from "@anonmotion/easing"; }

declare module "@anonmotion/animation" {
  import type { EasingName } from "@anonmotion/easing";

  export type SpringPreset = "smooth" | "snappy" | "bouncy";
  export type Extrapolate = "clamp" | "extend" | "identity";
  export type SpringConfig = { mass?: number; stiffness?: number; damping?: number; overshootClamping?: boolean };
  export interface SpringOptions extends Omit<SpringConfig, "overshootClamping"> {
    frame?: number; fps?: number; preset?: SpringPreset; durationMs?: number; bounce?: number; from?: number; to?: number;
    delay?: number; durationInFrames?: number; durationRestThreshold?: number; reverse?: boolean;
  }

  export function interpolate(value: number, inputRange: number[], outputRange: number[], options?: { easing?: EasingName; ease?: EasingName; extrapolate?: Extrapolate; extrapolateLeft?: Extrapolate; extrapolateRight?: Extrapolate }): number;
  export function interpolateColor(value: number, inputRange: number[], outputColors: string[], options?: { easing?: EasingName; ease?: EasingName; oklab?: boolean }): string;
  export const interpolateColors: typeof interpolateColor;
  export function spring(options?: SpringPreset | (SpringOptions & { config?: SpringConfig })): number;
  export function springIn(frames: number, options?: SpringPreset | SpringOptions): number;
  export function measureSpring(opts?: { fps?: number; config?: Omit<SpringConfig, "overshootClamping">; threshold?: number; durationRestThreshold?: number }): number;
  export function stepFrame(frame: number, step: number): number;
  export function makeTransform(transforms: string[]): string;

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
