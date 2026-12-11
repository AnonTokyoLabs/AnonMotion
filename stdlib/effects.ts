// Composable GPU Effects Standard Library ("@anonmotion/effects", "anonmotion/effects", "anon:effects").
// All 79 GPU effects across 7 categories — compiled lazily in native Go
// to GPU Kage shaders and cached process-wide for zero per-frame compile overhead.

export type { EffectDescriptor } from "./effects/common";
export * from "./effects/color";
export * from "./effects/blur";
export * from "./effects/reveal";
export * from "./effects/distort";
export * from "./effects/stylize";
export * from "./effects/generate";
export * from "./effects/transform";
