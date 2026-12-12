/// <reference path="./jsx-runtime.d.ts" />
/// <reference path="./shader.d.ts" />
/// <reference path="./effects.d.ts" />
/// <reference path="./animation.d.ts" />
/// <reference path="./core.d.ts" />
/// <reference path="./ui.d.ts" />
/// <reference path="./media.d.ts" />
/// <reference path="./3d.d.ts" />
/// <reference path="./particles.d.ts" />

declare module "anonmotion" {
  export * from "@anonmotion/core";
  export * from "@anonmotion/easing";
  export {
    interpolate,
    interpolateColor,
    interpolateColors,
    spring,
    springIn,
    measureSpring,
    stepFrame,
    makeTransform,
    useMotionTiming,
    StaggeredMotion,
    AnimatedText,
    TypeWriter,
    AnimatedCounter,
    GradientTransition,
    type SpringPreset,
    type SpringConfig,
    type SpringOptions,
    type Extrapolate,
    type StaggerDirection,
    type Keyframes,
    type TextSplitMode,
    type MotionTimingOptions,
    type MotionTimingResult,
    type MotionTransition,
    type StaggeredMotionProps,
    type TextCycleConfig,
    type AnimatedTextTransition,
    type AnimatedTextProps,
    type TypeWriterProps,
    type AnimatedCounterProps,
    type GradientStopSpec,
    type GradientSpec,
    type GradientTransitionProps,
  } from "@anonmotion/animation";
  export * from "@anonmotion/ui";
  export { Path2D, createVirtualCanvas, type CanvasContext, type PixelContext } from "@anonmotion/canvas";
  export { Player, type PlayerProps } from "@anonmotion/player";
  export { Particles, Spawner, Behavior, type ParticlesProps, type SpawnerProps, type BehaviorProps, type Particle } from "@anonmotion/particles";
  export { Trail, CameraMotionBlur, type TrailProps, type CameraMotionBlurProps } from "@anonmotion/motion-blur";
  export { Lottie, getLottieDurationInFrames, type LottieAnimationData, type LottieProps } from "@anonmotion/lottie";
  export { getGifFrameIndex } from "@anonmotion/gif";
  export { loadFont, loadGoogleFont } from "@anonmotion/fonts";
  export { projectIso, morphPolygon } from "@anonmotion/shapes";
  export { measureText, fitText, rasterizeGlyph, framesFromSeconds, type FontSpec } from "@anonmotion/layout";
  export { shader, comptime, type EffectDescriptor, type ShaderDescriptor } from "@anonmotion/shader";
}

declare module "@anonmotion" { export * from "anonmotion"; }
declare module "anon:index" { export * from "anonmotion"; }
