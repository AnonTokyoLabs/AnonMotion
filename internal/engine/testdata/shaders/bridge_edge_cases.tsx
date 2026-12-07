import { Composition, useFrame, Layer } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { shader, vec4 } from "@anonmotion/shader";

let cachedRed: any = null;

const Main = () => {
  const f = useFrame();
  const cfg = { sun: { gain: 0.9 } };
  if (f.index === 0) {
    cachedRed = shader((_pos) => vec4(cfg.sun.gain, 0.0, 0.0, 1.0), { name: "red-bg" });
  }
  // On frame 1, allocate a green shader first (reusing frameShaderDescs[0] slot)
  // and ensure cachedRed does NOT alias it.
  const _unusedGreen = shader((_pos) => vec4(0.0, 1.0, 0.0, 1.0));
  const disabledFx = shader.layer((pos, layer) => layer.sample(pos), { enabled: false, name: "off-fx" }).padding(8);
  if (disabledFx.name !== "off-fx" || cachedRed.name !== "red-bg") {
    throw new Error("unexpected shader descriptor name: " + disabledFx.name + " / " + cachedRed.name);
  }
  const disabledFill = shader((_pos) => vec4(0.0, 0.0, 1.0, 1.0), { enabled: false });
  return (
    <Layer fill effect={disabledFx}>
      <ShaderFill fill shader={cachedRed} />
      <ShaderFill fill shader={disabledFill} />
    </Layer>
  );
};

export default () => (
  <Composition
    id="bridge-edge-cases"
    component={Main}
    width={32}
    height={32}
    fps={30}
    durationInFrames={2}
  />
);
