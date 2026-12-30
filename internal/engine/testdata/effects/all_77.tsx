import { Composition, Box } from "anonmotion";
import { blur as subBlur } from "@anonmotion/effects/blur";
import { vignette as subVignette } from "@anonmotion/effects/vignette";
import * as fx from "@anonmotion/effects";
import { pixelate as subPixelate } from "@anonmotion/effects/pixelate";

const ALL_EFFECTS = [
  // Color (21)
  fx.brightness({ amount: 1.2 }),
  fx.contrast({ amount: 1.3 }),
  fx.saturation({ amount: 1.4 }),
  fx.exposure({ stops: 0.5 }),
  fx.hue({ angle: 45 }),
  fx.grayscale({ amount: 0.8 }),
  fx.invert({ amount: 0.5 }),
  fx.tint({ color: "#ff8844", amount: 0.5 }),
  fx.duotone({ dark: "#110a28", light: "#ff6633" }),
  fx.colorCorrection({ brightness: 1.1, contrast: 1.1, saturation: 1.1, gamma: 1.05, hue: 15 }),
  fx.colorKey({ color: "#00ff00", threshold: 0.35 }),
  fx.curves({ shadows: 0.1, midtones: 0.05, highlights: -0.05 }),
  fx.levels({ inputBlack: 0.05, inputWhite: 0.95, gamma: 1.1 }),
  fx.shadowsHighlights({ shadows: 0.2, highlights: -0.1 }),
  fx.whiteBalance({ temperature: 0.3, tint: -0.1 }),
  fx.vibrance({ amount: 0.6 }),
  fx.lut({ preset: "tealOrange", intensity: 0.8 }),
  fx.thermalVision({ amount: 0.9 }),
  fx.linearGradient({ from: "#1d4ed8", to: "#ec4899", angle: 45 }),
  fx.linearGradientTint({ from: "#22d3ee", to: "#f43f5e", amount: 0.6 }),
  fx.repeatingLinearGradient({ from: "#0f172a", to: "#38bdf8", repeat: 6 }),

  // Blur & Shadow (11)
  fx.blur({ radius: 10 }),
  fx.lensBlur({ radius: 12, highlightBoost: 1.4 }),
  fx.linearProgressiveBlur({ radius: 14, angle: 90 }),
  fx.radialProgressiveBlur({ radius: 14, innerRadius: 0.2, outerRadius: 0.7 }),
  fx.regionBlur({ x: 0.2, y: 0.2, width: 0.6, height: 0.6, radius: 12 }),
  fx.zoomBlur({ strength: 0.15 }),
  fx.dropShadow({ offsetX: 8, offsetY: 10, blur: 10, color: "rgba(0,0,0,0.6)" }),
  fx.longShadows({ angle: 45, length: 30 }),
  fx.glow({ radius: 12, intensity: 1.1, color: "#38bdf8" }),
  fx.outline({ width: 4, color: "#ffffff" }),
  fx.lightTrail({ angle: 0, length: 24, intensity: 1.2 }),

  // Reveal (6)
  fx.evolve({ progress: 0.6 }),
  fx.tear({ progress: 0.5, angle: 10 }),
  fx.filmBurn({ progress: 0.4 }),
  fx.radialWipe({ progress: 0.65 }),
  fx.irisWipe({ progress: 0.7 }),
  fx.venetianBlinds({ progress: 0.55, count: 8 }),

  // Distort (15)
  fx.barrelDistortion({ strength: 0.3 }),
  fx.chromaticAberration({ intensity: 6 }),
  fx.fisheye({ strength: 0.5 }),
  fx.magnify({ radius: 60, zoom: 1.6 }),
  fx.cornerPin({ topLeft: [0.05, 0.05], topRight: [0.95, 0.02], bottomLeft: [0, 1], bottomRight: [1, 0.95] }),
  fx.pageTurn({ progress: 0.35 }),
  fx.sphere({ radius: 0.85, rotation: 30 }),
  fx.cylinder({ radius: 0.85, rotation: 20 }),
  fx.wave({ amplitude: 8, wavelength: 40, phase: 1.2 }),
  fx.sway({ amplitude: 10, frequency: 1.5, time: 0.8, anchor: "bottom" }),
  fx.breathe({ time: 0.8, amount: 0.04, lift: 4, centerY: 0.52, radius: 0.32 }),
  fx.skew({ skewX: 8, skewY: 0 }),
  fx.turbulentDisplace({ amount: 12, size: 40 }),
  fx.noiseDisplacement({ amount: 10, scale: 8 }),
  fx.glitch({ intensity: 0.5, seed: 3 }),

  // Stylize (12)
  fx.pixelate({ blockSize: 10 }),
  fx.halftone({ dotSize: 8, shape: "circle" }),
  fx.vignette({ amount: 0.6 }),
  fx.scanlines({ spacing: 4, opacity: 0.3 }),
  fx.speckle({ density: 0.3, amount: 0.6 }),
  fx.noise({ amount: 0.12 }),
  fx.emboss({ angle: 135, strength: 2 }),
  fx.bevelAlpha({ thickness: 3, strength: 0.6 }),
  fx.roughenEdges({ border: 4, scale: 16 }),
  fx.shatter({ progress: 0.2, scale: 8 }),
  fx.shine({ progress: 0.5, width: 0.2 }),
  fx.shrinkwrap({ highlight: 0.8 }),

  // Generate (11)
  fx.fractalNoise({ scale: 4, opacity: 0.6 }),
  fx.whiteNoise({ seed: 2, opacity: 0.3 }),
  fx.lightning({ time: 1.2, intensity: 1.2 }),
  fx.rainFall({ time: 0.8, density: 1 }),
  fx.snowFall({ time: 0.8, density: 1 }),
  fx.gridlines({ spacing: 24, opacity: 0.5 }),
  fx.checkerboard({ size: 16, opacity: 0.5 }),
  fx.contourLines({ scale: 3, levels: 8 }),
  fx.liquidContours({ scale: 2.5, time: 0.5 }),
  fx.tvSignal({ time: 1.0, strength: 0.5 }),
  fx.lightLeak({ time: 0.8, seed: 2, intensity: 0.75 }),

  // Transform (3)
  fx.transform({ x: 4, y: -4, scale: 1.05, rotation: 5 }),
  fx.mirror({ horizontal: true }),
  fx.tile({ columns: 2, rows: 2 }),
];

if (ALL_EFFECTS.length !== 79) {
  throw new Error("expected 79 effects, got " + ALL_EFFECTS.length);
}

const Main = () => (
  <Box
    fill
    background="#38bdf8"
    effects={[
      subBlur({ radius: 6 }),
      subPixelate({ blockSize: 8 }),
      fx.chromaticAberration({ intensity: 4 }),
      subVignette({ amount: 0.55 }),
    ]}
  />
);

export default () => (
  <Composition
    id="all-effects-compile-test"
    component={Main}
    width={128}
    height={128}
    fps={30}
    durationInFrames={1}
    setup={(assets) => {
      for (let i = 0; i < ALL_EFFECTS.length; i++) {
        const e = ALL_EFFECTS[i];
        try {
          if (!e.hlsl || e.hlsl.length === 0) {
            throw new Error("empty HLSL output");
          }
          assets.shader(e);
        } catch (err) {
          throw new Error("Effect #" + i + " (" + e.name + ") failed shader compile: " + err);
        }
      }
      const variants: [string, fx.EffectDescriptor | null, string][] = [
        ["lensBlur(samples=36)", fx.lensBlur({ radius: 12, samples: 36 }), "i < 36"],
        ["zoomBlur(samples=16)", fx.zoomBlur({ strength: 0.15, samples: 16 }), "i < 16"],
        ["longShadows(steps=16)", fx.longShadows({ length: 30, steps: 16 }), "i <= 16"],
        ["lightTrail(steps=20)", fx.lightTrail({ length: 24, steps: 20 }), "i <= 20"],
        ["rainFall(layers=5)", fx.rainFall({ time: 0.8, layers: 5 }), "i < 5"],
        ["snowFall(layers=99->6)", fx.snowFall({ time: 0.8, layers: 99 }), "i < 6"],
      ];
      for (const [label, e, wantBound] of variants) {
        if (!e || e.hlsl.indexOf(wantBound) < 0) {
          throw new Error(label + " missing specialized loop bound " + wantBound + ":\n" + e?.hlsl);
        }
        assets.shader(e);
      }
      return { count: ALL_EFFECTS.length };
    }}
  />
);
