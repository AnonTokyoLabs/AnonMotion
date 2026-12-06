import { defineComposition, useFrame, Layer, audio } from "@anonmotion/core";
import { Canvas, ShaderFill } from "@anonmotion/ui";
import type { ImageHandle, ShaderHandle } from "@anonmotion/core";
import K from "./cues.json";
import { W, H, FPS, LOCK, prog, E, frameOf } from "./util";
import { updateHolo, drawHoloExtras } from "./holo";
import { drawHUD, DIVE, PUSH } from "./hud";
import { hudGlobeShaderSrc, hudPostEffectSrc } from "./shaders";
import { buildHudAudio } from "./audio";

// Frame-quantized micro-glitch schedule matching 22-hud/index.html
const GL: [number, number, number][] = [
  [0.0, 0.2, 1.0],
  [K.signal_detected, 0.14, 0.8],
  [LOCK + 1 / 30, 0.1, 0.45],
  [K.resolve, 0.067, 0.3],
  [2.93, 0.067, 0.35],
  [5.43, 0.067, 0.3],
  [8.13, 0.067, 0.3],
  [9.3, 0.034, 0.25],
];

function glitchAt(t: number): number {
  let g = 0;
  for (const [t0, d, a] of GL) {
    if (t >= t0 && t < t0 + d) {
      g = Math.max(g, a * (1 - (0.5 * (t - t0)) / d));
    }
  }
  return g;
}

const SS = 1.26;

function CyberpunkHudFilm({
  earthTex,
  globeShader,
  postShader,
}: {
  earthTex: ImageHandle;
  globeShader: ShaderHandle;
  postShader: ShaderHandle;
}) {
  const f = useFrame();
  const t = f.seconds;
  const fr = frameOf(t);
  const fl = frameOf(LOCK);

  const S = updateHolo(t);
  const dv = DIVE(t);
  const scopeR = 322 * SS * (1 + 0.62 * dv + PUSH(t));

  // Focus pull: hologram drops to 45% while brackets converge, blooms during dive
  const holoGain =
    t < LOCK
      ? 1 - 0.55 * E.inOutC(prog(t, 6.1, 0.26))
      : 1 +
        0.55 *
          E.inOutC(prog(t, LOCK + 0.07, 0.3)) *
          (1 - E.inOutC(prog(t, 7.15, 0.55)));

  // Expanding alert orange re-ink wave from target (Shanghai)
  const wave = t >= LOCK ? E.outC(prog(t, LOCK, K.wave_dur)) * 1350 : -1;
  const hex = t >= K.boot.hex ? E.outC(prog(t, K.boot.hex, 1.2)) * 1500 : 0;
  const flash =
    fr === fl
      ? 1.0
      : fr === fl + 1
        ? 0.3
        : fr === frameOf(K.resolve)
          ? 0.45
          : fr === frameOf(K.signal_detected)
            ? 0.3
            : 0;
  const open = E.outC(prog(t, 0.0, 0.3));
  const gl = glitchAt(t);
  const ca =
    0.0007 +
    (t >= LOCK + 1 / 30 ? 0.003 * Math.exp(-(t - LOCK - 1 / 30) * 7) : 0) +
    (t < 0.2 ? 0.002 * (1 - t / 0.2) : 0);
  const closeAmt = prog(t, 9.7667, 0.2);
  const bloomStr =
    0.68 +
    (t >= LOCK + 1 / 30 ? 0.18 * Math.exp(-(t - LOCK - 1 / 30) * 8) : 0) +
    (fr === frameOf(K.boot.ring_outer) ? 0.65 : 0);

  const coastGrow = E.inOutC(prog(t, 1.35, 1.25));

  return (
    <Layer
      fill
      effect={{
        shader: postShader,
        maxOffset: [42, 12],
        Time: t,
        Frame: fr,
        Wave: wave,
        Hex: hex,
        Scope: scopeR,
        HexS: 1 + 0.1 * dv,
        TgtX: S.target.x,
        TgtY: S.target.y,
        Open: open,
        Glitch: gl,
        Flash: flash,
        CA: ca,
        Roll: 0.23,
        CloseAmt: closeAmt,
        BloomStr: bloomStr,
      }}
    >
      <ShaderFill
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        shader={globeShader}
        images={[earthTex]}
        uniforms={{
          U0: [S._camPos[0], S._camPos[1], S._camPos[2], S._spinY],
          U1: [S._camRight[0], S._camRight[1], S._camRight[2], S._tiltX],
          U2: [S._camUp[0], S._camUp[1], S._camUp[2], S.zoom],
          U3: [S._camFwd[0], S._camFwd[1], S._camFwd[2], holoGain],
          U4: [t, scopeR, dv, coastGrow],
        }}
      />
      <Canvas
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        mode="2d"
        draw={(ctx) => {
          drawHoloExtras(ctx, t, S, scopeR, holoGain);
          drawHUD(ctx, t, S);
        }}
      />
    </Layer>
  );
}

export const hudComp = defineComposition({
  id: "hud",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: "#020A0D",
  setup(assets) {
    return {
      bgm: buildHudAudio(assets),
      earthTex: assets.image("./hud/assets/earth-holo.png"),
      globeShader: assets.shader(hudGlobeShaderSrc),
      postShader: assets.shader(hudPostEffectSrc),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return (
      <CyberpunkHudFilm
        earthTex={res.earthTex}
        globeShader={res.globeShader}
        postShader={res.postShader}
      />
    );
  },
});

export default hudComp;
