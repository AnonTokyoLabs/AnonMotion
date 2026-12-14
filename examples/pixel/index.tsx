import { Composition, useAssets, useFrame, audio, type SoundHandle } from "anonmotion";
import { PixelCanvas } from "@anonmotion/canvas";
import {
  shader,
  vec2,
  vec3,
  vec4,
  float,
  sin,
  cos,
  abs,
  exp,
  pow,
  floor,
  fract,
  mod,
  min,
  max,
  clamp,
  mix,
  dot,
  length,
  smoothstep,
  type Sampler,
  type Vec2,
  type Vec3,
} from "@anonmotion/shader";

import cues from "./cues.json";
import {
  W, H, FPS, MP, NSLOT, PL1, PL2, SKYF, CB1, CB2, makeLUT, bay, clamp as clampNum,
} from "./palette";
import { drawPixelQuestSlots, lightAt, waveR, zoomAt, shakeAt } from "./world";
import { buildPixelAudio } from "./audio";

function sharpSample(srcTex: Sampler, uv: Vec2, src: Vec2, outSz: Vec2): Vec3 {
  "use gpu";
  const tx = uv.mul(src);
  const fl = floor(tx);
  const sc = max(outSz.y / max(src.y, 1.0), 1.0);
  const reg = 0.5 - 0.5 / sc;
  const cd = tx.sub(fl).sub(0.5);
  return srcTex.sample(fl.add(cd.sub(clamp(cd, -reg, reg)).mul(sc)).add(0.5)).rgb;
}

// CRT power-on sequence (f0 bright center dot -> f1..f4 scanline -> f5 open -> f6 roll -> f7..f10 wobble)
const PWR = {
  on:   [0.012, 0.007, 0.006, 0.034, 0.334, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
  onx:  [0.018, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
  wh:   [1.0, 1.0, 0.85, 0.6, 0.35, 0.16, 0.05, 0, 0, 0, 0],
  gain: [1.0, 1.45, 1.2, 1.1, 1.05, 1.02, 1.35, 1.1, 1.05, 1.02, 1.0],
  roll: [0, 0, 0, 0, 0, 0, 8 / 180, 0, 0, 0, 0],
  wob:  [0, 0, 0, 0, 0, 0, 0, 1, -0.75, 0.5, -0.25],
};

// Per-worker reusable indexed & RGBA scratch buffers (safe: each render worker owns an isolated moejs Runtime!)
const IB = new Uint8Array(W * H);
const LUT_L1 = new Uint8Array(NSLOT);
const LUT_L2 = new Uint8Array(NSLOT);
const LUT_M = new Uint8Array(NSLOT);
const LUT_N = new Uint8Array(NSLOT);
const RGBA = new Uint8Array(W * H * 4);
const RGBA32 = new Uint32Array(RGBA.buffer);
const MP32 = new Uint32Array(MP.length);
for (let i = 0; i < MP.length; i++) {
  const c = MP[i];
  MP32[i] = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
}

function PixelQuestFilm() {
  const frameInfo = useFrame();
  const f = Math.min(299, Math.max(0, frameInfo.index));

  // Exact integer zoom punch-in crop (6x -> 8x -> 10x -> 12x) centered on hero + chest!
  const z = zoomAt(f);
  const cw = Math.round(1920 / z);
  const ch = Math.round(1080 / z);
  const [zx, zy] = cues.zoom_center;
  const ox = clampNum(Math.round(zx - cw / 2), 0, W - cw);
  const oy = clampNum(Math.round(zy - ch / 2), 0, H - ch);

  const pw = (k: keyof typeof PWR, def: number) => (f < PWR.on.length ? PWR[k][f] : def);
  const on = pw("on", 1);
  const onX = pw("onx", 1);
  const white = pw("wh", 0);
  const gain = pw("gain", 1);
  const roll = pw("roll", 0);
  const wob = pw("wob", 0);
  const shakeY = shakeAt(f);

  const crt = shader((pos, ctx) => {
    const outSz = max(ctx.size.mul(ctx.pixelScale), 1.0);
    const uv = pos.div(max(ctx.size, 1.0));
    const src = max(ctx.source.size, 1.0);

    const c = uv.mul(2.0).sub(1.0);
    let p = c.mul(1.0 + 0.03 * dot(c, c)).div(1.03).mul(0.5).add(0.5);
    const e = min(p, vec2(1.0).sub(p));
    const bez = smoothstep(0.0, 0.0022, e.x) * smoothstep(0.0, 0.004, e.y);
    const dy = p.y - 0.5;
    const dx0 = p.x - 0.5;
    const onMask =
      smoothstep(on * 0.5 + 0.0015, on * 0.5 - 0.0015, abs(dy)) *
      smoothstep(onX * 0.5 + 0.002, onX * 0.5 - 0.002, abs(dx0));
    p.y = 0.5 + dy / max(on, 0.004);

    let blank = 1.0;
    if (roll > 0.0) {
      p.y = fract(p.y + roll);
      blank = smoothstep(0.0, 0.012, p.y) * smoothstep(0.0, 0.012, 1.0 - p.y);
    }
    if (wob !== 0.0) {
      let sgn = -1.0;
      if (mod(floor(p.y * src.y), 2.0) < 1.0) sgn = 1.0;
      p.x += (sgn * wob) / src.x;
    }

    const uc = clamp(p.add(vec2(0.0, shakeY).div(src)), 0.0, 1.0);
    let col = sharpSample(ctx.source, uc, src, outSz);
    const bw = mix(0.30, 0.47, dot(col, vec3(0.3, 0.59, 0.11)));
    const scan = mix(0.64, 1.0, smoothstep(bw + 0.13, bw - 0.05, abs(fract(uc.y * src.y) - 0.5)));

    let g = vec3(0.0);
    const pixP = uc.mul(src);
    for (let i = 0; i < 8; i++) {
      const a = float(i) * 0.785398;
      const d = vec2(cos(a), sin(a));
      g = g.add(ctx.source.sample(pixP.add(d.mul(1.6))).rgb).add(ctx.source.sample(pixP.add(d.mul(3.4))).rgb.mul(0.6));
    }
    col = col.mul(scan * 1.10).add(max(g.div(12.8).sub(0.30), 0.0).mul(0.55));
    col = mix(col.mul(1.0 - 0.24 * pow(length(c) / 1.4142, 2.6)), vec3(1.0), white).mul(gain * blank);
    if (wob !== 0.0) col = col.mul(vec3(1.0 + 0.05 * wob, 1.0, 1.0 - 0.05 * wob));
    const ph = vec3(0.10, 0.12, 0.17).mul(
      white * exp(-abs(dy) * 6.0) * mix(exp(-abs(dx0) * 9.0), 1.0, min(onX, 1.0))
    );
    return vec4(clamp(col.mul(onMask).add(ph.mul(1.0 - onMask)).mul(bez), 0.0, 1.0), 1.0);
  });

  return (
    <PixelCanvas
      fill
      pixelWidth={cw}
      pixelHeight={ch}
      pixels={() => {
        drawPixelQuestSlots(IB, f);
        const lut = makeLUT(f);
        const lt = lightAt(f);
        const wv = waveR(f);

        if (wv !== null) {
          makeLUT(f, [4, 5, 0.5], LUT_M);
          makeLUT(f, [5, 5, 0], LUT_N);
        }
        if (lt) {
          for (let sl = 0; sl < NSLOT; sl++) {
            if (sl >= 64) {
              LUT_L1[sl] = lut[sl];
              LUT_L2[sl] = lut[sl];
              continue;
            }
            const c = wv !== null ? LUT_N[sl] : lut[sl];
            LUT_L1[sl] = PL1[sl] >= 0 ? PL1[sl] : CB1(c);
            LUT_L2[sl] = PL2[sl] >= 0 ? PL2[sl] : CB2(c);
          }
        }

        if (!lt && wv === null) {
          // Fast path (~60% of all frames): direct 32-bit palette unpack!
          for (let y = 0; y < ch; y++) {
            const srcRow = (y + oy) * W + ox;
            const dstRow = y * cw;
            for (let x = 0; x < cw; x++) {
              RGBA32[dstRow + x] = MP32[lut[IB[srcRow + x]]];
            }
          }
        } else {
          const lx = lt ? lt[0] : 0;
          const ly = lt ? lt[1] : 0;
          const r1 = lt ? lt[3] : 0;
          const r2 = lt ? lt[2] : 0;
          const invR = r2 > r1 ? 1 / (r2 - r1) : 0;
          for (let y = 0; y < ch; y++) {
            const Y = y + oy;
            const srcRow = Y * W + ox;
            const dstRow = y * cw;
            const dy = Y - ly;
            const dy2 = dy * dy;
            for (let x = 0; x < cw; x++) {
              const X = x + ox;
              const slot = IB[srcRow + x];
              let L = lut;
              let d = -1;
              if (wv !== null && lt) {
                const dx = X - lx;
                d = Math.sqrt(dx * dx + dy2);
                const q = Math.round(clampNum((d - wv) / 12 + 0.5, 0, 1) * 2 + bay(X, Y) - 0.5);
                L = q <= 0 ? lut : q === 1 ? LUT_M : LUT_N;
              }
              if (lt && !(SKYF[slot] && L === lut && wv === null)) {
                if (d < 0) {
                  const dx = X - lx;
                  d = Math.sqrt(dx * dx + dy2);
                }
                if (d < r1) L = LUT_L1;
                else if (d < r2) {
                  const u = (d - r1) * invR;
                  L = bay(X, Y) > u ? (u < 0.5 ? LUT_L1 : LUT_L2) : (bay(X + 2, Y + 1) > u ? LUT_L2 : L);
                }
              }
              RGBA32[dstRow + x] = MP32[L[slot]];
            }
          }
        }

        return RGBA.subarray(0, cw * ch * 4);
      }}
      shader={crt}
    />
  );
}

export function Pixel() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <PixelQuestFilm />;
}

export default () => (
  <Composition
    id="pixel"
    component={Pixel}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={300}
    scale={2}
    dark={true}
    background="#000000"
    setup={(assets) => ({ bgm: buildPixelAudio(assets) })}
  />
);
