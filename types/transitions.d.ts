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

declare module "@anonmotion/motion-blur" {
  export interface TrailProps { layers?: number; lagInFrames?: number; trailOpacity?: number; children?: any; }
  export interface CameraMotionBlurProps { shutterAngle?: number; samples?: number; children?: any; }
  export function Trail(props: TrailProps): any;
  export function CameraMotionBlur(props: CameraMotionBlurProps): any;
}
