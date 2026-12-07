import { Composition } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { shader } from "@anonmotion/shader";

const Main = (_props: any, res: any) => {
  const photo = res.photo;
  // Closure-captured ImageHandle binds to image0 automatically (no images={[...]} needed).
  const s = shader((pos, ctx) => {
    const uv = pos.div(ctx.size);
    return photo.sample(uv.mul(photo.size));
  });
  return <ShaderFill fill shader={s} />;
};

export default () => (
  <Composition
    id="image-autoslot-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={1}
    setup={(assets) => ({ photo: assets.image("../canvas2d_gpu/golden.png") })}
  />
);
