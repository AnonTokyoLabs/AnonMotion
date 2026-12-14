// Main "anonmotion" entrypoint mirroring Remotion's "remotion" package.
// Re-exports core composition, timeline, media, layout, hooks, easing, and animation APIs.
// Feature packages live under their own @anonmotion/* modules:
// @anonmotion/canvas, @anonmotion/shader, @anonmotion/effects, @anonmotion/three,
// @anonmotion/transitions, @anonmotion/shapes, @anonmotion/paths, @anonmotion/noise,
// @anonmotion/layout-utils, @anonmotion/player, @anonmotion/particles, @anonmotion/motion-blur,
// @anonmotion/lottie, @anonmotion/gif, @anonmotion/fonts, @anonmotion/google-fonts,
// @anonmotion/media-utils, @anonmotion/captions.

export * from "./core";
export { Easing, resolveEasing } from "./easing";
export * from "./animation";
export { AnimatedImage } from "./gif";
