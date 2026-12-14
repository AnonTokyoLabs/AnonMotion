import { Composition, useAssets, useFrame, audio, type SoundHandle } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import {
  shader,
  vec2,
  vec3,
  vec4,
  fract,
  floor,
  dot,
  mix,
  length,
  clamp,
  type Vec2,
  type Float,
} from "@anonmotion/shader";

import { W, H, FPS, PAPER, registration, renderBauhausFrame } from "./plates";
import { buildBauhausAudio } from "./audio";

function h21(p: Vec2): Float {
  "use gpu";
  let q = fract(p.mul(vec2(123.34, 456.21)));
  q = q.add(dot(q, q.add(45.32)));
  return fract(q.x * q.y);
}

function vnoise(p: Vec2): Float {
  "use gpu";
  const i = floor(p);
  let f = fract(p);
  f = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0)));
  const a = h21(i);
  const b = h21(i.add(vec2(1.0, 0.0)));
  const c = h21(i.add(vec2(0.0, 1.0)));
  const d = h21(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

function BauhausFilm() {
  const f = useFrame();
  const time = f.seconds;
  const [, dens] = registration(time);

  // Warm paper tooth, broad fiber undulation, subtle vignette, ink mottling, density kiss, and animated grain.
  const pressEffect = shader.layer((pos, layer) => {
    const c = layer.sample(pos);
    let rgb = c.rgb;

    const tooth = (vnoise(pos.div(4.5)) * 0.55 + vnoise(pos.div(14.0)) * 0.45 - 0.5) * 0.085;
    const big = (vnoise(pos.div(340.0)) - 0.5) * 0.022;

    const paperBase = vec3(241.0, 233.0, 218.0).div(255.0);
    const inkAmt = clamp(length(paperBase.sub(rgb)) * 2.4, 0.0, 1.0);

    const mottle = (vnoise(pos.div(9.0)) * 0.5 + vnoise(pos.div(37.0)) * 0.5 - 0.5) * 0.06;
    let dBoost = dens;
    if (dBoost <= 0.0) {
      dBoost = 0.955;
    }
    const inkMod = 1.0 - inkAmt * (mottle + tooth * 0.35 + (dBoost - 0.955) * 0.65);
    const paperMod = 1.0 + (1.0 - inkAmt) * (tooth * 0.45 + big);
    rgb = rgb.mul(inkMod * paperMod);

    const vc = pos.div(vec2(1920.0, 1080.0)).sub(0.5);
    rgb = rgb.mul(1.0 - dot(vc, vc) * 0.10);

    const fr = floor(time * 30.0);
    const goff = vec2(h21(vec2(fr, 1.7)), h21(vec2(fr, 9.1))).mul(2048.0);
    const gr = (vnoise(pos.add(goff).mul(0.55)) - 0.5) * 0.042;
    const dith = (h21(pos.add(vec2(fr, fr * 0.37))) - 0.5) / 255.0;
    rgb = clamp(rgb.add(gr + dith), 0.0, 1.0);

    return vec4(rgb, c.a);
  });

  return (
    <Canvas
      fill
      mode="2d"
      effect={pressEffect}
      draw={(ctx) => {
        renderBauhausFrame(ctx, time);
      }}
    />
  );
}

export function Bauhaus() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <BauhausFilm />;
}

export default () => (
  <Composition
    id="bauhaus"
    component={Bauhaus}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={false}
    background={PAPER}
    motionBlur={{ samples: 6, shutter: 0.5 }}
    setup={(assets) => ({
      bgm: buildBauhausAudio(assets),
    })}
  />
);
