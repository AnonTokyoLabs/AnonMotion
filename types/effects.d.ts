declare module "@anonmotion/effects" {
  import type { EffectDescriptor, Float, Sampler, Vec2, Vec4 } from "@anonmotion/shader";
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
  export function ringBlur(src: Sampler, pos: Vec2, r: Float): Vec4;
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

  // 4. Distort (15)
  export const barrelDistortion: Fx<{ strength?: number; zoom?: number }>;
  export const chromaticAberration: Fx<{ intensity?: number; angle?: number; radial?: boolean }>;
  export const fisheye: Fx<{ strength?: number }>;
  export const magnify: Fx<{ centerX?: number; centerY?: number; radius?: number; zoom?: number; feather?: number; shape?: "circle" | "square" }>;
  export const cornerPin: Fx<{ topLeft?: [number, number]; topRight?: [number, number]; bottomLeft?: [number, number]; bottomRight?: [number, number] }>;
  export const pageTurn: Fx<{ progress?: number; radius?: number; backOpacity?: number }>;
  export const sphere: Fx<{ radius?: number; rotation?: number; shading?: number }>, cylinder: Fx<{ radius?: number; rotation?: number; shading?: number }>;
  export const wave: Fx<{ amplitude?: number; wavelength?: number; phase?: number; direction?: "horizontal" | "vertical" }>;
  export const sway: Fx<{ amplitude?: number; amp?: number; frequency?: number; freq?: number; time?: number; speed?: number; phase?: number; bend?: number; falloff?: number; anchor?: "bottom" | "top" | "left" | "right" | "none" }>;
  export const breathe: Fx<{ time?: number; speed?: number; phase?: number; progress?: number; amount?: number; strength?: number; lift?: number; centerX?: number; centerY?: number; radius?: number; aspect?: number }>;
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
