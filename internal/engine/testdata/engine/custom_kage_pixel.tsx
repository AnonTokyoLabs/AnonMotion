import { Composition, useFrame, Box } from "anonmotion";
import { ShaderFill } from "@anonmotion/shader";
import { PixelCanvas } from "@anonmotion/canvas";
import { rasterizeGlyph } from "@anonmotion/layout-utils";

const GRADIENT_SHADER = `const Time = uniform.float();
function Fragment(pos) {
	const uv = pos / max(rectSize(), vec2(1.0));
	return vec4(uv.x, uv.y, 0.5 + 0.5 * sin(Time * 6.28), 1.0);
}
`;

const INVERT_FX_SHADER = `const Mix = uniform.float();
function LayerEffect(pos) {
	const c = layerSample(pos);
	const inv = vec3(c.a) - c.rgb;
	return vec4(mix(c.rgb, inv, Mix), c.a);
}
`;

const PIXEL_FX_SHADER = `const SrcW = uniform.float();
const SrcH = uniform.float();
const Gain = uniform.float();
function Fragment(pos) {
	const uv = pos / max(rectSize(), vec2(1.0));
	const c = image0Sample(floor(uv * vec2(SrcW, SrcH)) + vec2(0.5));
	return vec4(clamp(c.rgb * Gain, vec3(0.0), vec3(1.0)), c.a);
}
`;

const Main = (_props: any, res: any) => {
  const f = useFrame();
  const g = rasterizeGlyph("箱", 12, "", 96);
  if (g.w <= 0 || g.h <= 0 || g.adv <= 0 || g.maxY <= g.minY) {
    throw new Error("invalid CJK glyph bounds: " + JSON.stringify({ w: g.w, h: g.h, adv: g.adv, minY: g.minY, maxY: g.maxY }));
  }
  const W = 64, H = 36;
  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      rgba[i] = (x * 4) & 255;
      rgba[i + 1] = (y * 7) & 255;
      rgba[i + 2] = 200;
      rgba[i + 3] = 255;
    }
  }
  return (
    <ShaderFill fill shader={res.grad} uniforms={{ Time: f.seconds }}>
      <Box absolute left={20} top={20} width={128} height={72} effect={{ shader: res.invertFx, Mix: 0.5 }}>
        <PixelCanvas
          fill
          pixelWidth={W}
          pixelHeight={H}
          pixels={rgba}
          shader={res.pixelFx}
          uniforms={{ Gain: 1.1 }}
        />
      </Box>
    </ShaderFill>
  );
};

export default () => (
  <Composition
    id="custom-shader-crt-glyph"
    component={Main}
    width={320}
    height={180}
    fps={30}
    durationInFrames={4}
    scale={1}
    setup={(assets) => ({
      grad: assets.shader(GRADIENT_SHADER),
      invertFx: assets.shader(INVERT_FX_SHADER),
      pixelFx: assets.shader(PIXEL_FX_SHADER),
    })}
  />
);
