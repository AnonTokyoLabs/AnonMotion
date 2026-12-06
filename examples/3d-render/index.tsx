import { defineComposition, useFrame, audio } from "@anonmotion/core";
import { ShaderFill } from "@anonmotion/ui";
import type { ShaderHandle } from "@anonmotion/core";
import { buildSoft3DAudio } from "./audio";
import { DURATION_FRAMES, FPS, evalSimFrame } from "./sim";
import { soft3DCustomShaderSrc } from "./shader";
import { Soft3DOverlay } from "./overlay";

function Soft3DScene({ shader }: { shader: ShaderHandle }) {
  const f = useFrame();
  const st = evalSimFrame(f.seconds, f.index);

  return (
    <ShaderFill
      fill
      shader={shader}
      uniforms={{
        Time: st.t,
        FieldTime: st.fieldTime,
        FrameIdx: f.index,
        CamPos: st.camPos,
        CamRight: st.camRight,
        CamUp: st.camUp,
        CamFwd: st.camFwd,
        CamFocal: st.camFocal,
        PlateScale: st.plateScale,
        PlateShakeY: st.plateShakeY,
        PlateOrigin: st.plateOrigin,
        OpenGrade: st.openGrade,
        BallPos: st.ballPos,
        BallZb: st.ballZb,
        BallShadow: st.ballShadow,
        LetS: [st.letters.s.z, st.letters.s.squash, st.letters.s.bend[0], st.letters.s.bend[1]],
        LetSRot: st.letters.s.rot,
        LetO: [st.letters.o.z, st.letters.o.squash, st.letters.o.bend[0], st.letters.o.bend[1]],
        LetORot: st.letters.o.rot,
        LetF: [st.letters.f.z, st.letters.f.squash, st.letters.f.bend[0], st.letters.f.bend[1]],
        LetFRot: st.letters.f.rot,
        LetT: [st.letters.t.z, st.letters.t.squash, st.letters.t.bend[0], st.letters.t.bend[1]],
        LetTRot: st.letters.t.rot,
      }}
    >
      <Soft3DOverlay t={st.t} openGrade={st.openGrade} />
    </ShaderFill>
  );
}

export const soft3DComp = defineComposition({
  id: "3d-render",
  width: 1920,
  height: 1080,
  fps: FPS,
  durationInFrames: DURATION_FRAMES,
  scale: 1,
  dark: false,
  background: "#efe2ea",
  setup(assets) {
    return {
      bgm: buildSoft3DAudio(assets),
      shader: assets.shader(soft3DCustomShaderSrc),
    };
  },
  render(_props, res) {
    audio(res.bgm, { volume: 0.9 });
    return <Soft3DScene shader={res.shader} />;
  },
});

export const render3DComp = soft3DComp;
export default soft3DComp;
