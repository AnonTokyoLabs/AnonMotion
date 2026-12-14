// Showcase of @anonmotion/effects — composable GPU pixel effects across all 7
// effect categories (Color, Blur & Shadow, Reveal, Distort, Stylize,
// Generate, Transform), using chained `effects={[...]}` arrays with zero setup boilerplate.
//
// Render a still:
//   .\out\anonmotion.exe still -frame 45 -o out/stills/effects-showcase.png examples/effects-showcase.tsx
import {
  Box,
  Column,
  Composition,
  Img,
  Row,
  Text,
  staticFile,
  useFrame,
  interpolate,
  StaggeredMotion,
  AnimatedCounter,
  AnimatedText,
  Easing,
} from "anonmotion";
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

const PHOTO_SRC = staticFile("hanazi/assets/white_dof.jpg");

interface TileSpec {
  label: string;
  category: string;
  effects: EffectDescriptor[];
}

function Pill({ children }: { children: string }) {
  return (
    <Box padding={[3, 10]} radius={999} background="rgba(148,163,184,0.16)" flexShrink={0}>
      <Text fontSize={12} fontWeight={600} color="#e2e8f0">
        {children}
      </Text>
    </Box>
  );
}

function EffectTile({ spec }: { spec: TileSpec }) {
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
        <Img src={PHOTO_SRC} width={436} height={224} fit="cover" effects={spec.effects} />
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
        <Pill>{spec.category}</Pill>
      </Row>
    </Column>
  );
}

export function EffectsShowcase() {
  const f = useFrame();
  const p = interpolate(f.exact, [0, 120], [0.15, 0.85, 0.15], { easing: Easing.inOut(Easing.cubic) });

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
          <AnimatedCounter
            values={[0, 77]}
            duration={20}
            easing={Easing.out(Easing.cubic)}
            prefix="@anonmotion/effects — "
            postfix=" Composable GPU Effects"
            fontSize={36}
            bold
            color="#f8fafc"
          />
          <AnimatedText
            fontSize={18}
            color="#94a3b8"
            transition={{ delay: 4, duration: 14, y: [10, 0], opacity: [0, 1], easing: Easing.out(Easing.cubic) }}
          >
            Pure TypeScript shader() + Go Native GPU Compiler · Zero setup() boilerplate · Multi-pass effects[] chaining
          </AnimatedText>
        </Column>
        <Pill>{`Frame ${f.index} / 120`}</Pill>
      </Row>

      <Column gap={20}>
        {[0, 4, 8].map((rowStart, rowIdx) => (
          <StaggeredMotion
            key={rowStart}
            direction="row"
            gap={24}
            transition={{
              delay: rowIdx * 4,
              stagger: 3,
              duration: 16,
              y: [24, 0],
              opacity: [0, 1],
              scale: [0.96, 1],
              easing: Easing.out(Easing.cubic),
            }}
          >
            {tiles.slice(rowStart, rowStart + 4).map((spec) => (
              <EffectTile key={spec.label} spec={spec} />
            ))}
          </StaggeredMotion>
        ))}
      </Column>
    </Column>
  );
}

export default () => (
  <Composition
    id="effects-showcase"
    component={EffectsShowcase}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={120}
    scale={1}
    dark={true}
    background="#020617"
  />
);
