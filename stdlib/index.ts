// Umbrella barrel for "anonmotion" ("@anonmotion", "anon:index").
// Re-exports core, easing, animation, ui, player, canvas, shapes helpers, and layout helpers.
// Specialized modules can also be imported directly via subpath ("@anonmotion/transitions",
// "@anonmotion/shapes", "@anonmotion/paths", "@anonmotion/noise", "@anonmotion/layout",
// "@anonmotion/easing", "@anonmotion/player", "@anonmotion/canvas") or "anonmotion/*" / "anon:*".

export * from "./core";
export { Easing } from "./easing";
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
} from "./animation";
export * from "./ui";
export { Player } from "./player";
export { Particles, Spawner, Behavior } from "./particles";
export { Trail, CameraMotionBlur } from "./motion-blur";
export { Lottie, getLottieDurationInFrames } from "./lottie";
export { getGifFrameIndex } from "./gif";
export { loadFont, loadGoogleFont } from "./fonts";
export { Path2D, createVirtualCanvas } from "./canvas";
export { projectIso, morphPolygon } from "./shapes";
export { rasterizeGlyph, framesFromSeconds, measureText, fitText } from "./layout";
export {
  shader,
  comptime,
} from "./shader";
