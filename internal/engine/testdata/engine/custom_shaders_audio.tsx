import { defineComposition, useFrame, Layer, ShaderFill, Canvas, PixelCanvas, Box, Text, audio } from "anonmotion";
import { defineShader, t, vec2, vec4, sin, max, rectSize } from "@anonmotion/shader";
import { scanlines, noise, glow } from "@anonmotion/effects";

const BG_SHADER = defineShader({
  uniforms: { Time: t.float },
  fragment(pos, u) {
    const uv = pos / max(rectSize(), vec2(1.0));
    return vec4(uv.x, uv.y, 0.5 + 0.5 * sin(u.Time * 4.0), 1.0);
  },
});

export default defineComposition({
  id: "shader-smoke",
  width: 320,
  height: 180,
  fps: 30,
  durationInFrames: 10,
  scale: 1,
  setup(assets) {
    return {
      bg: assets.shader(BG_SHADER),
      bgm: assets.track(1.0, (tr) => {
        tr.kick(0);
        tr.snare(0.25, 0.3, true);
        tr.hat(0.5);
        tr.chord(0, [261.63, 329.63, 392], { wave: "saw", duration: 0.8 });
        tr.whoosh(0.1, 0.3);
        tr.pop(0.2);
        tr.boing(0.4);
        tr.click(0.6);
        tr.sparkle(0.7);
      }),
    };
  },
  render(_props, res) {
    const f = useFrame();
    audio(res.bgm);
    return (
      <Layer effect={scanlines({ spacing: 4, opacity: 0.2 })}>
        <ShaderFill fill shader={res.bg} uniforms={{ Time: f.seconds }} />
        <Canvas
          fill
          draw={(ctx) => {
            ctx.fillCircle(60, 60, 20, "#22d3ee");
            ctx.arc(160, 90, 40, 0, 120, "#facc15", 4);
            ctx.text("OK", 160, 80, { fontSize: 18, bold: true, align: "center", strokeColor: "#000", strokeWidth: 2 });
          }}
        />
        <Box absolute left={20} top={20} width={80} height={40} radius={12} glass={{ clarity: 0.4 }} effect={noise({ amount: 0.1, seed: f.index })}>
          <Text fontSize={14} color="#fff">Glass</Text>
        </Box>
        <Box absolute right={10} bottom={10} width={64} height={36} effect={glow({ radius: 3 })}>
          <PixelCanvas
            fill
            pixelWidth={32}
            pixelHeight={18}
            draw={(px) => {
              px.ditherGrad(0, 0, 32, 18, "#1d2b53", "#ff77a8");
              px.text("HI", 4, 4, "#fff1e8", 1);
            }}
          />
        </Box>
      </Layer>
    );
  },
});
