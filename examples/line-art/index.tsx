import { audio, Composition, AbsoluteFill, useAssets, useFrame, type SoundHandle } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { ShaderFill, shader, vec2, vec3, vec4, length, mix, clamp, fract, dot, max } from "@anonmotion/shader";

import { buildLineArtAudio } from "./audio";
import { renderFilm } from "./film";
import { DURATION_FRAMES, FPS } from "./paths";

function LineArtScene() {
  const f = useFrame();

  // IGN-dithered dark-navy radial backdrop shader: eliminates 8-bit concentric color banding.
  const bg = shader((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    const center = vec2(sz.x * 0.5, sz.y * 0.46);
    const radius = sz.x * 0.62;
    const d = clamp(length(pos.sub(center)) / max(radius, 1.0), 0.0, 1.0);

    // Exact match to #0B1320 base + radial wash rgba(26,40,62,0.55) -> rgba(15,25,42,0.25) -> 0
    const base = vec3(11.0 / 255.0, 19.0 / 255.0, 32.0 / 255.0);
    const c0 = vec3(26.0 / 255.0, 40.0 / 255.0, 62.0 / 255.0);
    const c1 = vec3(15.0 / 255.0, 25.0 / 255.0, 42.0 / 255.0);
    const c2 = vec3(4.0 / 255.0, 8.0 / 255.0, 14.0 / 255.0);

    let washCol = mix(c0, c1, clamp(d / 0.55, 0.0, 1.0));
    let washA = mix(0.55, 0.25, clamp(d / 0.55, 0.0, 1.0));
    if (d > 0.55) {
      const u = clamp((d - 0.55) / 0.45, 0.0, 1.0);
      washCol = mix(c1, c2, u);
      washA = mix(0.25, 0.0, u);
    }
    const rgb = mix(base, washCol, washA);

    // Interleaved Gradient Noise (IGN) +/- 0.75 LSB dithering completely removes 8-bit banding.
    const ign = fract(52.9829189 * fract(dot(pos, vec2(0.06711056, 0.00583715))));
    const dither = (ign - 0.5) * (1.5 / 255.0);
    return vec4(clamp(rgb.add(dither), 0.0, 1.0), 1.0);
  });

  return (
    <AbsoluteFill fill>
      <ShaderFill absolute top={0} left={0} width={1920} height={1080} shader={bg} />
      <Canvas absolute top={0} left={0} width={1920} height={1080} mode="2d" draw={(ctx) => renderFilm(ctx, f.seconds, f.index)} />
    </AbsoluteFill>
  );
}

export function LineArt() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <LineArtScene />;
}

export default () => (
  <Composition
    id="line-art"
    component={LineArt}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={DURATION_FRAMES}
    scale={1}
    dark={true}
    background="#0B1320"
    setup={(assets) => ({
      bgm: buildLineArtAudio(assets),
    })}
  />
);
