import { defineComposition } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { shader } from "@anonmotion/shader";

export default defineComposition({
  id: "image-autoslot-test",
  width: 64,
  height: 64,
  fps: 30,
  durationInFrames: 1,
  setup(assets) {
    return { photo: assets.image("../canvas2d_gpu/golden.png") };
  },
  render(_props, res) {
    const photo = res.photo;
    // Closure-captured ImageHandle binds to image0 automatically (no images={[...]} needed).
    const s = shader((pos, ctx) => {
      const uv = pos.div(ctx.size);
      return photo.sample(uv.mul(photo.size));
    });
    return <ShaderFill fill shader={s} />;
  },
});
