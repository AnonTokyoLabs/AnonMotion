// Transform GPU Effects (@anonmotion/effects/transform) — 3 GPU Effects.
import { shader, vec2, vec4, abs, fract, max } from "../shader";
import { degDir, type EffectDescriptor } from "./common";

export function transform(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const offset = vec2(opts?.x ?? 0, opts?.y ?? 0);
  const scale = vec2(opts?.scaleX ?? opts?.scale ?? 1, opts?.scaleY ?? opts?.scale ?? 1);
  const rotCS = degDir(opts?.rotation ?? 0);
  const anchor = vec2(opts?.anchorX ?? 0.5, opts?.anchorY ?? 0.5);
  return shader.layer((pos, layer) => {
    const sz = max(layer.size, 1.0);
    const anc = anchor.mul(sz);
    const p = pos.sub(anc).sub(offset);
    const r = vec2(p.x * rotCS.x + p.y * rotCS.y, -p.x * rotCS.y + p.y * rotCS.x);
    const src = r.div(max(scale, 0.001)).add(anc);
    if (src.x < 0.0 || src.x > sz.x || src.y < 0.0 || src.y > sz.y) return vec4(0.0);
    return layer.sample(src);
  });
}

export function mirror(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const horizontal = opts?.horizontal === false ? 0 : 1;
  const vertical = opts?.vertical ? 1 : 0;
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    let uv = pos.div(sz);
    if (horizontal > 0.5) uv.x = 0.5 - abs(uv.x - 0.5);
    if (vertical > 0.5) uv.y = 0.5 - abs(uv.y - 0.5);
    return uv.mul(sz);
  });
}

export function tile(opts?: any): EffectDescriptor | null {
  if (opts?.enabled === false) return null;
  const repeat = vec2(opts?.columns ?? 2, opts?.rows ?? 2);
  const offset = vec2(opts?.offsetX ?? 0, opts?.offsetY ?? 0);
  return shader.distort((pos, ctx) => {
    const sz = max(ctx.size, 1.0);
    return fract(pos.div(sz).mul(max(repeat, 1.0)).add(offset)).mul(sz);
  });
}
