import { defineComposition, useFrame, Layer } from "@anonmotion/core";
import { Column, Text, ShaderFill } from "@anonmotion/ui";
import {
  shader, comptime, vec2, vec3, vec4,
  sin, abs, length, mix, smoothstep, max, clamp,
  type Vec2, type Float,
} from "@anonmotion/shader";
import { outline, brightness, contrast, ringBlur } from "@anonmotion/effects";

const BOOST = 1.15;

function ringGlow(p: Vec2, r: Float): Float {
  "use gpu";
  return smoothstep(0.18, 0.0, abs(length(p) - r));
}

export default defineComposition({
  id: "ts-shader-test",
  width: 160,
  height: 90,
  fps: 30,
  durationInFrames: 30,
  render() {
    const f = useFrame();
    const time = f.seconds;
    const gain = f.index === 0 ? 0.25 : 1.0;
    const steps = comptime(3);
    const tint = vec3(0.15, 0.85, 0.72);
    const orbs = [
      vec4(-0.3, 0.0, 0.12, 0.0),
      vec4(0.3, 0.1, 0.12, 0.0),
      vec4(0.0, -0.25, 0.1, 0.0),
    ];

    const plasma = shader((pos, ctx) => {
      const uv = pos.div(max(ctx.size, vec2(1, 1)));
      const p = uv.mul(2.0).sub(vec2(1, 1));

      let range = 0.0;
      for (let i = 0; i < steps; i++) {
        const orb = orbs[i];
        range += orb.z / max(length(p.sub(orb.xy)), 0.08);
      }
      const map = Math.sin(uv.x * Math.PI + time) * 0.5 + 0.5;
      const ring = ringGlow(p, 0.45);
      const accent = range > 1.2 ? vec3(1, 0.85, 0.4) : tint;
      const col = clamp(
        mix(vec3(0.08, 0.12, 0.28), accent, clamp(map * 0.5 + ring, 0.0, 1.0)).mul(BOOST * gain),
        vec3(0),
        vec3(1)
      );
      return vec4(col, 1.0);
    });

    const wave = shader.distort((pos) => pos.add(vec2(0.0, 3.0 * sin(pos.x / 10.0 + time)))).padding(0, 6);
    const rgbSplit = shader.layer((pos, layer) => vec4(
      layer.sample(pos.add(vec2(2.0, 0.0))).r,
      layer.sample(pos).g,
      layer.sample(pos.sub(vec2(2.0, 0.0))).b,
      layer.sample(pos).a,
    )).padding(4, 0);
    const tintFx = shader.color((_pos, c) => vec4(mix(c.rgb, vec3(c.r, c.g * 0.8, c.b * 1.1), 0.5), c.a));
    const blurLayer = shader.layer((pos, layer) => ringBlur(layer, pos, 2.0)).padding(3);

    return (
      <Layer fill effects={[false && outline(), brightness({ amount: 1.05 }), contrast({ amount: 1.05 }), blurLayer]}>
        <ShaderFill fill shader={plasma}>
          <Column fill align="center" justify="center" gap={6}>
            <Text fontSize={22} bold color="#ffffff" effect={wave}>TS Shader</Text>
            <Text fontSize={14} color="#38bdf8" effect={rgbSplit}>RGB Split</Text>
            <Text fontSize={12} color="#f8fafc" effect={tintFx}>Color Effect</Text>
          </Column>
        </ShaderFill>
      </Layer>
    );
  },
});
