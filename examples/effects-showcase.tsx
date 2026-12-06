// Showcase of @anonmotion/effects — composable GPU pixel effects across all 7
// Remotion Effects categories (Color, Blur & Shadow, Reveal, Distort, Stylize,
// Generate, Transform), using chained `effects={[...]}` arrays with zero setup boilerplate.
//
// Render a still:
//   .\out\anonmotion.exe still -frame 45 -o out/stills/effects-showcase.png examples/effects-showcase.tsx
import { defineComposition, useFrame } from "@anonmotion/core";
import { Column, Row, Box, Text, Image, Badge } from "@anonmotion/ui";
import { interpolate } from "@anonmotion/animation";
import { Easing } from "@anonmotion/easing";
import {
  duotone,
  thermalVision,
  lut,
  blur,
  zoomBlur,
  glow,
  filmBurn,
  irisWipe,
  chromaticAberration,
  wave,
  fisheye,
  glitch,
  pixelate,
  halftone,
  vignette,
  shine,
  liquidContours,
  lightning,
  rainFall,
  mirror,
  tile,
  type EffectDescriptor,
} from "@anonmotion/effects";
import type { ImageHandle } from "@anonmotion/core";

interface TileSpec {
  label: string;
  category: string;
  effects: EffectDescriptor[];
}

function EffectTile({
  photo,
  spec,
}: {
  photo: ImageHandle;
  spec: TileSpec;
}) {
  return (
    <Column
      width={436}
      height={272}
      radius={14}
      clip
      background="#0f172a"
      border={{ width: 1, color: "rgba(148,163,184,0.22)" }}
    >
      <Box width={436} height={224} clip background="#020617">
        <Image src={photo} width={436} height={224} fit="cover" effects={spec.effects} />
      </Box>
      <Row
        width={436}
        height={48}
        padding={[0, 14]}
        alignItems="center"
        justify="between"
        background="#0f172a"
      >
        <Text fontSize={17} bold color="#f8fafc">
          {spec.label}
        </Text>
        <Badge>{spec.category}</Badge>
      </Row>
    </Column>
  );
}

export default defineComposition({
  id: "effects-showcase",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 120,
  scale: 1,
  dark: true,
  background: "#020617",

  setup(assets) {
    return {
      photo: assets.image("./hanazi/assets/white_dof.jpg"),
    };
  },

  render(_props, res) {
    const f = useFrame();
    const p = interpolate(f.exact, [0, 90], [0.15, 0.85], { easing: Easing.inOut(Easing.cubic) });

    const tiles: TileSpec[] = [
      {
        label: "duotone + vignette",
        category: "Color",
        effects: [duotone({ dark: "#12092e", light: "#ff6b35" }), vignette({ amount: 0.55 })],
      },
      {
        label: "thermalVision",
        category: "Color",
        effects: [thermalVision({ amount: 1, contrast: 1.25 })],
      },
      {
        label: "lut(tealOrange) + shine",
        category: "Color + Stylize",
        effects: [lut({ preset: "tealOrange", intensity: 0.9 }), shine({ progress: p, width: 0.22, intensity: 0.75 })],
      },
      {
        label: "zoomBlur + glow",
        category: "Blur & Shadow",
        effects: [zoomBlur({ strength: 0.22 }), glow({ radius: 14, intensity: 0.9, threshold: 0.5 })],
      },
      {
        label: "filmBurn",
        category: "Reveal",
        effects: [filmBurn({ progress: 0.42, scale: 4.5, glow: 2.0 })],
      },
      {
        label: "irisWipe + blur",
        category: "Reveal + Blur",
        effects: [blur({ radius: 3 }), irisWipe({ progress: 0.62, feather: 0.04 })],
      },
      {
        label: "chromaticAberration + wave",
        category: "Distort",
        effects: [wave({ amplitude: 10, wavelength: 48, phase: f.seconds * 4 }), chromaticAberration({ intensity: 9 })],
      },
      {
        label: "glitch + fisheye",
        category: "Distort",
        effects: [fisheye({ strength: 0.55 }), glitch({ intensity: 0.65, seed: Math.floor(f.index / 3) + 1 })],
      },
      {
        label: "pixelate + halftone",
        category: "Stylize",
        effects: [pixelate({ blockSize: 10 }), halftone({ dotSize: 10, shape: "circle", preserveColor: true })],
      },
      {
        label: "liquidContours",
        category: "Generate",
        effects: [liquidContours({ scale: 2.8, time: f.seconds, opacity: 0.72 })],
      },
      {
        label: "lightning + rainFall",
        category: "Generate",
        effects: [rainFall({ time: f.seconds, density: 1.2, opacity: 0.7 }), lightning({ time: f.seconds, intensity: 1.3 })],
      },
      {
        label: "mirror + tile(2x2)",
        category: "Transform",
        effects: [mirror({ horizontal: true }), tile({ columns: 2, rows: 2 })],
      },
    ];

    return (
      <Column fill padding={[36, 48]} gap={24} background="#020617">
        <Row alignItems="center" justify="between">
          <Column gap={4}>
            <Text fontSize={36} bold color="#f8fafc">
              @anonmotion/effects — 76 Composable GPU Effects
            </Text>
            <Text fontSize={18} color="#94a3b8">
              Pure TypeScript defineShader + Go Native Kage Compiler · Zero setup() boilerplate · Multi-pass effects[] chaining
            </Text>
          </Column>
          <Badge>{`Frame ${f.index} / 120`}</Badge>
        </Row>

        <Column gap={20}>
          {[0, 4, 8].map((rowStart) => (
            <Row key={rowStart} gap={24}>
              {tiles.slice(rowStart, rowStart + 4).map((spec) => (
                <EffectTile key={spec.label} photo={res.photo} spec={spec} />
              ))}
            </Row>
          ))}
        </Column>
      </Column>
    );
  },
});
