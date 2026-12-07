import { Composition, useAssets, useFrame, audio, type SoundHandle } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import { buildSoft3DAudio } from "./audio";
import { DURATION_FRAMES, FPS, evalSimFrame } from "./sim";
import { soft3DShader } from "./shader";
import { Soft3DOverlay } from "./overlay";

function Soft3DScene() {
  const f = useFrame();
  const st = evalSimFrame(f.seconds, f.index);

  return (
    <ShaderFill
      fill
      shader={soft3DShader({
        time: st.t,
        fieldTime: st.fieldTime,
        frameIdx: f.index,
        camPos: st.camPos,
        camRight: st.camRight,
        camUp: st.camUp,
        camFwd: st.camFwd,
        camFocal: st.camFocal,
        plateScale: st.plateScale,
        plateShakeY: st.plateShakeY,
        plateOrigin: st.plateOrigin,
        openGrade: st.openGrade,
        ballPos: st.ballPos,
        ballZb: st.ballZb,
        ballShadow: st.ballShadow,
        letS: [st.letters.s.z, st.letters.s.squash, st.letters.s.bend[0], st.letters.s.bend[1]],
        letSRot: st.letters.s.rot,
        letO: [st.letters.o.z, st.letters.o.squash, st.letters.o.bend[0], st.letters.o.bend[1]],
        letORot: st.letters.o.rot,
        letF: [st.letters.f.z, st.letters.f.squash, st.letters.f.bend[0], st.letters.f.bend[1]],
        letFRot: st.letters.f.rot,
        letT: [st.letters.t.z, st.letters.t.squash, st.letters.t.bend[0], st.letters.t.bend[1]],
        letTRot: st.letters.t.rot,
      })}
    >
      <Soft3DOverlay t={st.t} openGrade={st.openGrade} />
    </ShaderFill>
  );
}

export function Soft3D() {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return <Soft3DScene />;
}

export default () => (
  <Composition
    id="3d-render"
    component={Soft3D}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={DURATION_FRAMES}
    scale={1}
    dark={false}
    background="#efe2ea"
    setup={(assets) => ({
      bgm: buildSoft3DAudio(assets),
    })}
  />
);
