// Pure TypeScript GPU press post-processing shader for 09-bauhaus:
// Warm paper tooth, broad fiber undulation, subtle vignette, ink mottling, density kiss, and animated grain.
import {
  defineShader,
  defineShaderFunction,
  vec2,
  vec3,
  vec4,
  fract,
  floor,
  dot,
  mix,
  length,
  clamp,
  layerSample,
  type Vec2,
  type Vec4,
  type Float,
} from "@anonmotion/shader";

const h21 = defineShaderFunction((p: Vec2): Float => {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + vec2(45.32));
  return fract(p.x * p.y);
});

const vnoise = defineShaderFunction((p: Vec2): Float => {
  const i = floor(p);
  let f = fract(p);
  f = f * f * (vec2(3.0) - f * 2.0);
  const a = h21(i);
  const b = h21(i + vec2(1.0, 0.0));
  const c = h21(i + vec2(0.0, 1.0));
  const d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
});

export const bauhausPressShaderSrc = defineShader({
  helpers: [h21, vnoise],
  layerEffect(pos: Vec2, u: { Time: Float; Dens: Float }): Vec4 {
    const c = layerSample(pos);
    let rgb = c.rgb;

    // Paper tooth (fine + medium fiber) & subtle broad variation
    const tooth = (vnoise(pos / 4.5) * 0.55 + vnoise(pos / 14.0) * 0.45 - 0.5) * 0.085;
    const big = (vnoise(pos / 340.0) - 0.5) * 0.022;

    // Estimate ink coverage (distance from warm paper base #F1E9DA)
    const paperBase = vec3(241.0, 233.0, 218.0) / 255.0;
    const inkAmt = clamp(length(paperBase - rgb) * 2.4, 0.0, 1.0);

    // Ink mottling & press-kiss density modulation
    const mottle = (vnoise(pos / 9.0) * 0.5 + vnoise(pos / 37.0) * 0.5 - 0.5) * 0.06;
    let dBoost = u.Dens;
    if (dBoost <= 0.0) {
      dBoost = 0.955;
    }
    const inkMod = 1.0 - inkAmt * (mottle + tooth * 0.35 + (dBoost - 0.955) * 0.65);
    const paperMod = 1.0 + (1.0 - inkAmt) * (tooth * 0.45 + big);
    rgb *= inkMod * paperMod;

    // Subtle Bauhaus poster vignette: 1 - dot(vc, vc) * 0.10
    const vc = pos / vec2(1920.0, 1080.0) - vec2(0.5, 0.5);
    rgb *= 1.0 - dot(vc, vc) * 0.10;

    // Frame-stepped fine grain + anti-banding dither
    const fr = floor(u.Time * 30.0);
    const goff = vec2(h21(vec2(fr, 1.7)), h21(vec2(fr, 9.1))) * 2048.0;
    const gr = (vnoise((pos + goff) * 0.55) - 0.5) * 0.042;
    const dith = (h21(pos + vec2(fr, fr * 0.37)) - 0.5) / 255.0;
    rgb = clamp(rgb + vec3(gr + dith), vec3(0.0), vec3(1.0));

    return vec4(rgb, c.a);
  },
});
