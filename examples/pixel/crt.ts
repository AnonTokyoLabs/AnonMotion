import {
  t, defineShader, defineShaderFunction,
  vec2, vec3, vec4, float, sin, cos, abs, exp, pow, floor, fract, mod,
  min, max, clamp, mix, dot, length, smoothstep, rectSize, pixelScale, image0Sample,
  type Vec2, type Vec3,
} from "@anonmotion/shader";

const sharpSample = defineShaderFunction((uv: Vec2, src: Vec2, outSz: Vec2): Vec3 => {
  const tx = uv * src;
  const fl = floor(tx);
  const sc = max(outSz.y / max(src.y, 1.0), 1.0);
  const reg = 0.5 - 0.5 / sc;
  const cd = tx - fl - vec2(0.5);
  return image0Sample(fl + (cd - clamp(cd, vec2(-reg), vec2(reg))) * sc + vec2(0.5)).rgb;
});

export const crtShaderSrc = defineShader({
  uniforms: {
    SrcW: t.float, SrcH: t.float, On: t.float, OnX: t.float, Crt: t.float,
    White: t.float, Gain: t.float, Roll: t.float, Wob: t.float, ShakeX: t.float, ShakeY: t.float,
  },
  helpers: [sharpSample],
  fragment(pos, u) {
    const outSz = max(rectSize() * pixelScale(), vec2(1.0));
    const uv = pos / max(rectSize(), vec2(1.0));
    const src = max(vec2(u.SrcW, u.SrcH), vec2(1.0));
    if (u.Crt < 0.5) return vec4(sharpSample(uv, src, outSz), 1.0);

    const c = uv * 2.0 - vec2(1.0);
    let p = (c * (1.0 + 0.03 * dot(c, c))) / 1.03 * 0.5 + vec2(0.5);
    const e = min(p, vec2(1.0) - p);
    const bez = smoothstep(0.0, 0.0022, e.x) * smoothstep(0.0, 0.004, e.y);
    const dy = p.y - 0.5;
    const dx0 = p.x - 0.5;
    const onMask = smoothstep(u.On * 0.5 + 0.0015, u.On * 0.5 - 0.0015, abs(dy)) *
      smoothstep(u.OnX * 0.5 + 0.002, u.OnX * 0.5 - 0.002, abs(dx0));
    p.y = 0.5 + dy / max(u.On, 0.004);

    let blank = 1.0;
    if (u.Roll > 0.0) {
      p.y = fract(p.y + u.Roll);
      blank = smoothstep(0.0, 0.012, p.y) * smoothstep(0.0, 0.012, 1.0 - p.y);
    }
    if (u.Wob !== 0.0) {
      let sgn = -1.0;
      if (mod(floor(p.y * src.y), 2.0) < 1.0) sgn = 1.0;
      p.x += (sgn * u.Wob) / src.x;
    }

    const uc = clamp(p + vec2(u.ShakeX, u.ShakeY) / src, vec2(0.0), vec2(1.0));
    let col = sharpSample(uc, src, outSz);
    const bw = mix(0.30, 0.47, dot(col, vec3(0.3, 0.59, 0.11)));
    const scan = mix(0.64, 1.0, smoothstep(bw + 0.13, bw - 0.05, abs(fract(uc.y * src.y) - 0.5)));

    let g = vec3(0.0);
    const pixP = uc * src;
    for (let i = 0; i < 8; i++) {
      const a = float(i) * 0.785398;
      const d = vec2(cos(a), sin(a));
      g += image0Sample(pixP + d * 1.6).rgb + image0Sample(pixP + d * 3.4).rgb * 0.6;
    }
    col = col * scan * 1.10 + max(g / 12.8 - vec3(0.30), vec3(0.0)) * 0.55;
    col = mix(col * (1.0 - 0.24 * pow(length(c) / 1.4142, 2.6)), vec3(1.0), u.White) * u.Gain * blank;
    if (u.Wob !== 0.0) col *= vec3(1.0 + 0.05 * u.Wob, 1.0, 1.0 - 0.05 * u.Wob);
    const ph = vec3(0.10, 0.12, 0.17) * u.White * exp(-abs(dy) * 6.0) * mix(exp(-abs(dx0) * 9.0), 1.0, min(u.OnX, 1.0));
    return vec4(clamp((col * onMask + ph * (1.0 - onMask)) * bez, vec3(0.0), vec3(1.0)), 1.0);
  },
});
