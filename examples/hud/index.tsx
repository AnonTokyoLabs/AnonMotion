import { Composition, useAssets, useFrame, AbsoluteFill, audio, type ImageHandle, type SoundHandle } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { ShaderFill } from "@anonmotion/shader";

import K from "./cues.json";
import { W, H, FPS, LOCK, prog, E, frameOf } from "./util";
import { updateHolo, drawHoloExtras } from "./holo";
import { drawHUD, DIVE, PUSH } from "./hud";
import { hudGlobeShader, hudPostEffect } from "./shaders";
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

function CyberpunkHudFilm({ earthTex }: { earthTex: ImageHandle }) {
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
    <AbsoluteFill
      fill
      effect={hudPostEffect({
        time: t,
        frame: fr,
        wave,
        hex,
        scope: scopeR,
        hexS: 1 + 0.1 * dv,
        tgtX: S.target.x,
        tgtY: S.target.y,
        open,
        glitch: gl,
        flash,
        ca,
        roll: 0.23,
        closeAmt,
        bloomStr,
      })}
    >
      <ShaderFill
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        shader={hudGlobeShader(earthTex, {
          camPos: S._camPos,
          camRight: S._camRight,
          camUp: S._camUp,
          camFwd: S._camFwd,
          spinY: S._spinY,
          tiltX: S._tiltX,
          zoom: S.zoom,
          gain: holoGain,
          time: t,
          scopeR,
          dive: dv,
          coastGrow,
        })}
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
    </AbsoluteFill>
  );
}

export function Hud() {
  const res = useAssets<{ bgm: SoundHandle; earthTex: ImageHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <CyberpunkHudFilm earthTex={res.earthTex} />;
}

export default () => (
  <Composition
    id="hud"
    component={Hud}
    width={W}
    height={H}
    fps={FPS}
    durationInFrames={300}
    scale={1}
    dark={true}
    background="#020A0D"
    setup={(assets) => ({
      bgm: buildHudAudio(assets),
      earthTex: assets.image("./hud/assets/earth-holo.png"),
    })}
  />
);
