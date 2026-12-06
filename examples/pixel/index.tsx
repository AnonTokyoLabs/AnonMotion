import { defineComposition, useFrame, audio, type ShaderHandle } from "@anonmotion/core";
import { PixelCanvas } from "@anonmotion/ui";
import cues from "./cues.json";
import {
  W, H, FPS, MP, NSLOT, PL1, PL2, SKYF, CB1, CB2, makeLUT, bay, clamp,
} from "./palette";
import { drawPixelQuestSlots, lightAt, waveR, zoomAt, shakeAt } from "./world";
import { buildPixelAudio } from "./audio";
import { crtShaderSrc } from "./crt";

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

function PixelQuestFilm({ crt }: { crt: ShaderHandle }) {
  const frameInfo = useFrame();
  const f = Math.min(299, Math.max(0, frameInfo.index));

  // Exact integer zoom punch-in crop (6x -> 8x -> 10x -> 12x) centered on hero + chest!
  const z = zoomAt(f);
  const cw = Math.round(1920 / z);
  const ch = Math.round(1080 / z);
  const [zx, zy] = cues.zoom_center;
  const ox = clamp(Math.round(zx - cw / 2), 0, W - cw);
  const oy = clamp(Math.round(zy - ch / 2), 0, H - ch);

  const pw = (k: keyof typeof PWR, def: number) => (f < PWR.on.length ? PWR[k][f] : def);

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
                const q = Math.round(clamp((d - wv) / 12 + 0.5, 0, 1) * 2 + bay(X, Y) - 0.5);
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
      uniforms={{
        Crt: 1,
        On: pw("on", 1),
        OnX: pw("onx", 1),
        White: pw("wh", 0),
        Gain: pw("gain", 1),
        Roll: pw("roll", 0),
        Wob: pw("wob", 0),
        ShakeX: 0,
        ShakeY: shakeAt(f),
      }}
    />
  );
}

export const pixelComp = defineComposition({
  id: "pixel",
  width: 1920,
  height: 1080,
  fps: FPS,
  durationInFrames: 300,
  scale: 2,
  dark: true,
  background: "#000000",
  setup(assets) {
    return { bgm: buildPixelAudio(assets), crt: assets.shader(crtShaderSrc) };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <PixelQuestFilm crt={res.crt} />;
  },
});

export default pixelComp;
