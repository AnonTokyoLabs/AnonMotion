import { defineComposition, useFrame, Layer, audio } from "@anonmotion/core";
import { ShaderFill, Canvas } from "@anonmotion/ui";
import type { ShaderHandle } from "@anonmotion/core";
import {
  W,
  H,
  FPS,
  CUES,
  clamp,
  lerp,
  smooth,
  eInOutSine,
  eOutExpo,
  eOutCubic,
  hash1,
  HIT,
  FS,
  FSTOP,
  FIG,
  F9,
  FDRAG,
  KICKS,
  CRT_TABLE,
  neonLevel,
  speed,
  carGap,
  carX,
  camZ,
  poseCam,
} from "./camera";
import {
  synthwaveWorldShaderSrc,
  synthwaveChromeEffectSrc,
  synthwaveVhsEffectSrc,
} from "./shaders";
import {
  drawWorldObjects,
  drawChromeBack,
  drawChromeFaceMask,
  drawOverlays,
  drawOSD,
  titleSlamState,
} from "./scene";
import { buildSynthwaveAudio } from "./audio";

interface SynthwaveAssets {
  bgm: ReturnType<typeof buildSynthwaveAudio>;
  worldShader: ShaderHandle;
  chromeEffect: ShaderHandle;
  vhsEffect: ShaderHandle;
}

function SynthwaveFilm({ res }: { res: SynthwaveAssets }) {
  const f = useFrame();
  const t = f.seconds;
  const cam = poseCam(t);
  const { fr, ts, fi, ig, uS, stepped } = cam;

  // Sun rise & beat pulses
  const rise = eInOutSine((ts - CUES.sun_rise[0]) / (CUES.sun_rise[1] - CUES.sun_rise[0]));
  const sunPx = lerp(-150, 110, rise) + 16 * eInOutSine((ts - 7.2) / 2.8);
  const sunTime = ts + (t >= ig ? 0.8 * eOutCubic((t - ig) / 0.45) : 0);

  let lastK = -99, amp = 0, bAge = 99, bAmp = 0;
  for (const k of KICKS) {
    if (fr >= HIT(k)) {
      lastK = k;
      amp = k === CUES.drop || k === CUES.outro ? 1.0 : 0.38;
    }
  }
  if (fr < FS) {
    for (const [k, a2] of CUES.build_pulses) {
      if (fr >= HIT(k)) {
        lastK = k;
        amp = a2;
        bAge = ts - k;
        bAmp = a2;
      }
    }
  }
  const pulseAge = Math.max(0, ts - lastK);
  const blur = stepped ? 0 : (speed(ts) * 0.5) / FPS / 5;
  const lvl = neonLevel(fr) * (fr >= FIG + 7 ? 0.97 + 0.03 * hash1(fi) : 1);
  const lift = t >= ig && lvl >= 0.2 ? lvl * (0.06 + 0.24 * Math.exp(-(t - ig) * 3.5)) : 0;
  const shoot = t > 7.55 && t < 8.1 ? (t - 7.55) / 0.55 : -1;

  // Car floor reflections
  const gap = carGap(ts);
  const cxw = carX(ts);
  const czw = camZ(ts) - gap;
  const carVis = gap < 1100 && ts < CUES.car_vanish + 1 / 60;
  const antic = fr >= FS - 2 && fr < FS;
  const tl = antic
    ? 2.5
    : fr < FS
      ? 1 + 1.4 * bAmp * Math.exp(-bAge * 7)
      : 1 + 2.6 * Math.exp(-uS * 2.2);
  const carI = carVis && fr < FS ? tl * smooth((260 - gap) / 220) : 0;

  // Chrome shader uniforms
  const titleSt = titleSlamState(t, cam);

  // VHS post-pass uniforms
  const mask =
    t < CUES.mask_open[0]
      ? 0
      : eOutExpo((t - CUES.mask_open[0]) / (CUES.mask_open[1] - CUES.mask_open[0]));
  const track =
    t < 1
      ? 0.75 + 0.25 * Math.sin(t * 9)
      : fr >= FSTOP
        ? 0.3 + 0.5 * smooth((t - CUES.stop) / 0.17)
        : Math.max(0.9 * Math.exp(-(t - 1) * 12), fr >= FDRAG && fr < FS ? 0.55 : 0);
  const staticAmt =
    t < 1
      ? clamp(0.42 - 0.3 * t + 0.12 * (hash1(fi + 500) - 0.5))
      : fr >= FSTOP + 2
        ? 0.06
        : 0;

  let glv = 0;
  let gseed = 0;
  for (const gt of CUES.glitches) {
    const g0 = HIT(gt);
    if (fr >= g0 && fr < g0 + 2) {
      glv = 1;
      gseed = gt * 13.7 + fr;
    }
  }
  if (fr >= FDRAG && fr < FS && fr % 3 === 0) {
    glv = 0.8;
    gseed = fr * 3.1;
  }
  if (fr >= FSTOP && fr < FSTOP + 2) {
    glv = 1;
    gseed = fr * 5.3;
  }

  const split = t < 1.2 ? 1 : t < 1.5 ? 1 - smooth((t - 1.2) / 0.3) : fr >= FSTOP ? 1 : 0;
  const vslip = fr === HIT(CUES.vslip) ? 12 : fr === FSTOP ? -12 : 0;
  const crt = CRT_TABLE[fr] || [1, 1, 0, 0];
  const flash = fr >= FS ? 0.34 * Math.exp(-uS * 20) : 0;
  const dim = fr >= FDRAG + 1 && fr < FS ? lerp(1, 0.5, smooth((t - 3.9) / 0.2)) : 1;
  const sh = fr >= FS ? 11 * Math.exp(-uS * 8.5) : 0;
  const shakeX = sh * (hash1(fi * 7 + 1) - 0.5) * 2;
  const shakeY = sh * (hash1(fi * 7 + 2) - 0.5) * 2;
  const beat9 = fr >= F9 ? Math.exp(-(t - CUES.outro) * 4) : 0;
  const bloomStr =
    0.52 +
    (fr >= FS ? 0.28 * Math.exp(-uS * 6) : 0) +
    (t >= ig && lvl >= 0.2 ? lvl * 0.14 * Math.exp(-(t - ig) * 2.5) : 0) +
    0.15 * beat9;

  return (
    <Layer fill>
      {/* Main VHS-processed picture */}
      <Layer
        fill
        effect={{
          shader: res.vhsEffect,
          maxOffset: [42, 18],
          Frame: fi,
          Track: track,
          StaticAmt: staticAmt,
          Glitch: glv,
          GSeed: gseed,
          Mask: mask,
          Flash: flash,
          Dim: dim,
          ShakeX: shakeX,
          ShakeY: shakeY,
          Split: split,
          VSlip: vslip,
          CrtX: crt[0],
          CrtY: crt[1],
          CrtG: crt[2],
          CrtA: crt[3],
          BloomStr: bloomStr,
        }}
      >
        {/* Layer 1: Full-GPU 3D World Shader (Sky, Stars, Sun, Wireframe Mountains, Neon Floor Grid) */}
        <ShaderFill
          fill
          shader={res.worldShader}
          uniforms={{
            Time: ts,
            Frame: fi,
            SunTime: sunTime,
            PulseAge: pulseAge,
            Pulse: amp,
            Lift: lift,
            Shoot: shoot,
            Blur: blur,
            CarI: carI,
            SunPx: sunPx,
            CamPosX: cam.pos[0],
            CamPosY: cam.pos[1],
            CamPosZ: cam.pos[2],
            CamRightX: cam.right[0],
            CamRightY: cam.right[1],
            CamRightZ: cam.right[2],
            CamUpX: cam.up[0],
            CamUpY: cam.up[1],
            CamUpZ: cam.up[2],
            CamFwdX: cam.fwd[0],
            CamFwdY: cam.fwd[1],
            CamFwdZ: cam.fwd[2],
            TanHalfFov: cam.tanHalfFov,
            TLlX: cxw - 0.62,
            TLlZ: czw + 0.05,
            TLrX: cxw + 0.62,
            TLrZ: czw + 0.05,
          }}
        >
          {/* Layer 2: 3D World Objects (Posts, Palms, Oncoming Headlights, Launch Trails, Car) + Chrome Extrusion Back */}
          <Canvas
            fill
            mode="2d"
            draw={(ctx) => {
              drawWorldObjects(ctx, t, cam);
              drawChromeBack(ctx, t, cam);
            }}
          >
            {/* Layer 3: Chrome NEON DRIVE face shaded by GPU Chrome LayerEffect */}
            {titleSt.al > 0.01 ? (
              <Canvas
                fill
                mode="2d"
                effect={{
                  shader: res.chromeEffect,
                  maxOffset: [8, 8],
                  TopY: titleSt.topY,
                  BotY: titleSt.botY,
                  LeftX: titleSt.leftX,
                  RightX: titleSt.rightX,
                  Glint: titleSt.glint,
                  Flash: titleSt.flash,
                }}
                draw={(ctx) => {
                  drawChromeFaceMask(ctx, t, cam);
                }}
              />
            ) : null}

            {/* Layer 4: Neon Script Midnight, Cyan Tagline, Slam Flare, Optical Ghosts, Star Glints */}
            <Canvas
              absolute
              top={0}
              left={0}
              right={0}
              bottom={0}
              mode="2d"
              draw={(ctx) => {
                drawOverlays(ctx, t, cam);
              }}
            />
          </Canvas>
        </ShaderFill>
      </Layer>

      {/* Layer 5: Crisp VCR OSD overlay (PLAY, TRACKING, STOP, SP 0:00:XX) */}
      <Canvas
        absolute
        top={0}
        left={0}
        right={0}
        bottom={0}
        mode="2d"
        draw={(ctx) => {
          drawOSD(ctx, t, mask, fr);
        }}
      />
    </Layer>
  );
}

export const synthwaveComp = defineComposition({
  id: "synthwave",
  width: W,
  height: H,
  fps: FPS,
  durationInFrames: 300,
  scale: 1,
  dark: true,
  background: "#000000",
  setup(assets) {
    return {
      bgm: buildSynthwaveAudio(assets),
      worldShader: assets.shader(synthwaveWorldShaderSrc),
      chromeEffect: assets.shader(synthwaveChromeEffectSrc),
      vhsEffect: assets.shader(synthwaveVhsEffectSrc),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <SynthwaveFilm res={res} />;
  },
});

export default synthwaveComp;
