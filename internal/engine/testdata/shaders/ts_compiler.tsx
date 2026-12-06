import { defineComposition, useFrame } from "anonmotion/core";
import { Column, Text, ShaderFill } from "anonmotion/ui";
import {
  defineShader,
  defineShaderFunction,
  t,
  vec2,
  vec3,
  vec4,
  sin,
  abs,
  length,
  mix,
  smoothstep,
  max,
  clamp,
  rectSize,
  layerSample,
  type Vec2,
  type Vec4,
  type Float,
} from "anonmotion/shader";

const ringGlow = defineShaderFunction((p: Vec2, r: Float): Float => {
  const d = abs(length(p) - r);
  return smoothstep(0.18, 0.0, d);
});

const plasmaSrc = defineShader({
  uniforms: {
    Time: t.float,
    Tint: t.vec3,
    Orbs: t.array(t.vec4, 3),
  },
  consts: {
    BOOST: 1.15,
  },
  helpers: [ringGlow],
  fragment(pos, u) {
    const size = max(rectSize(), vec2(1, 1));
    const uv = pos / size;
    const p = uv * 2 - vec2(1, 1);

    let range = 0;
    for (let i = 0; i < 3; i++) {
      const orb = u.Orbs[i];
      const dist = length(p - orb.xy);
      range += orb.z / max(dist, 0.08);
    }
    const map = Math.sin(uv.x * Math.PI + u.Time) * 0.5 + 0.5;
    const ring = ringGlow(p, 0.45);
    const accent = range > 1.2 ? vec3(1, 0.85, 0.4) : u.Tint;
    const col = clamp(
      mix(vec3(0.08, 0.12, 0.28), accent, clamp(map * 0.5 + ring, 0, 1)) * BOOST,
      vec3(0),
      vec3(1)
    );
    return vec4(col, 1);
  },
});

const waveDistortSrc = defineShader({
  distortionEffect(pos: Vec2, u: { Time: Float; Amp: Float }): Vec2 {
    return pos + vec2(0, u.Amp * sin(pos.x / 10 + u.Time));
  },
});

const rgbSplitSrc = defineShader({
  layerEffect(pos: Vec2, u: { Shift: Float }): Vec4 {
    const r = layerSample(pos + vec2(u.Shift, 0)).r;
    const g = layerSample(pos).g;
    const b = layerSample(pos - vec2(u.Shift, 0)).b;
    const a = layerSample(pos).a;
    return vec4(r, g, b, a);
  },
});

const tintColorSrc = defineShader({
  colorEffect(pos: Vec2, color: Vec4, u: { Amount: Float }): Vec4 {
    const boost = vec3(color.r, color.g * 0.8, color.b * 1.1);
    return vec4(mix(color.rgb, boost, u.Amount), color.a);
  },
});

export default defineComposition({
  id: "ts-shader-test",
  width: 160,
  height: 90,
  fps: 30,
  durationInFrames: 30,
  setup(assets) {
    return {
      plasma: assets.shader(plasmaSrc),
      wave: assets.shader(waveDistortSrc),
      rgbSplit: assets.shader(rgbSplitSrc),
      tint: assets.shader(tintColorSrc),
    };
  },
  render(_props, res) {
    const f = useFrame();
    return (
      <ShaderFill
        fill
        shader={res.plasma}
        uniforms={{
          Time: f.seconds,
          Tint: [0.15, 0.85, 0.72],
          Orbs: [-0.3, 0.0, 0.12, 0.0, 0.3, 0.1, 0.12, 0.0, 0.0, -0.25, 0.1, 0.0],
        }}
      >
        <Column fill align="center" justify="center" gap={6}>
          <Text
            fontSize={22}
            bold
            color="#ffffff"
            effect={{ shader: res.wave, maxOffset: [0, 6], Time: f.seconds, Amp: 3 }}
          >
            TS Shader
          </Text>
          <Text
            fontSize={14}
            color="#38bdf8"
            effect={{ shader: res.rgbSplit, maxOffset: [4, 0], Shift: 2 }}
          >
            RGB Split
          </Text>
          <Text fontSize={12} color="#f8fafc" effect={{ shader: res.tint, Amount: 0.5 }}>
            Color Effect
          </Text>
        </Column>
      </ShaderFill>
    );
  },
});
