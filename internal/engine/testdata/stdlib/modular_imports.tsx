import {
  Composition,
  useCurrentFrame,
  AbsoluteFill,
  Column,
  Text,
  Freeze,
  OffthreadVideo,
  staticFile,
  Easing,
  interpolate,
  interpolateColors,
  spring,
  measureSpring,
  makeTransform,
  translateX,
  rotate,
} from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { TransitionSeries, linearTiming, springTiming, slide, fade } from "@anonmotion/transitions";
import { makeStar, makePie, makeRect } from "@anonmotion/shapes";
import { Path, getLength, getPointAtLength, evolvePath, reversePath } from "@anonmotion/paths";
import { noise2D, noise3D, noise4D } from "@anonmotion/noise";
import { fitText, fillTextBox, measureText } from "@anonmotion/layout-utils";
import { loadGoogleFont } from "@anonmotion/google-fonts";
import { ThreeCanvas } from "@anonmotion/three";

function FrozenCounter() {
  const f = useCurrentFrame();
  if (f !== 7) throw new Error("Freeze failed: expected frame 7, got " + f);
  return <Text fontSize={20} color="#fff">{"Frozen:" + f}</Text>;
}

function SceneA() {
  return <AbsoluteFill bg="#1e293b"><Text fontSize={24} color="#fff">Scene A</Text></AbsoluteFill>;
}
function SceneB() {
  return <AbsoluteFill bg="#0f172a"><Text fontSize={24} color="#38bdf8">Scene B</Text></AbsoluteFill>;
}

const Main = () => {
  const f = useCurrentFrame();

    const eased = interpolate(f, [0, 30], [0, 100], { easing: Easing.out(Easing.cubic) });
    if (f === 0 && eased !== 0) throw new Error("eased(0) != 0");
    if (f === 30 && Math.abs(eased - 100) > 1e-4) throw new Error("eased(30) != 100");
    const bez = Easing.bezier(0.22, 1, 0.36, 1)(0.5);
    if (!(bez > 0.5 && bez < 1)) throw new Error("bezier out of range: " + bez);
    const col = interpolateColors(f, [0, 30], ["#ff0000", "#0000ff"], { easing: Easing.quad });
    if (!col) throw new Error("interpolateColors empty");
    const sp = spring({ frame: f, fps: 30, config: { damping: 14, stiffness: 180, overshootClamping: true } });
    if (sp < 0 || sp > 1) throw new Error("overshootClamping violated: " + sp);
    const settle = measureSpring({ fps: 30, config: { damping: 20, stiffness: 200 } });
    if (settle <= 0) throw new Error("measureSpring <= 0");
    const tf = makeTransform([translateX(12), rotate(45)]);
    if (tf !== "translateX(12px) rotate(45deg)") throw new Error("bad transform: " + tf);
    if (staticFile("/img/a.png") !== "./img/a.png") throw new Error("bad staticFile");

    const star = makeStar({ points: 5, innerRadius: 20, outerRadius: 50 });
    const pie = makePie({ radius: 40, progress: 0.65 });
    const rect = makeRect({ width: 120, height: 60, cornerRadius: 8 });
    const len = getLength(rect.path);
    if (!(len > 300 && len < 400)) throw new Error("unexpected rect path length: " + len);
    const pt = getPointAtLength(star.path, len * 0.25);
    if (!isFinite(pt.x) || !isFinite(pt.y)) throw new Error("bad getPointAtLength");
    const ev = evolvePath(0.5, pie.path);
    if (ev.length <= 0) throw new Error("bad evolvePath");
    if (!reversePath(rect.path).startsWith("M ")) throw new Error("bad reversePath");

    const n2a = noise2D("seed-1", 0.3, 0.7);
    const n2b = noise2D("seed-1", 0.3, 0.7);
    if (n2a !== n2b) throw new Error("noise2D non-deterministic");
    const n3 = noise3D("seed-1", 0.3, 0.7, f * 0.05);
    const n4 = noise4D("seed-1", 0.1, 0.2, 0.3, f * 0.02);
    if (n3 < -1.1 || n3 > 1.1 || n4 < -1.1 || n4 > 1.1) throw new Error("noise out of range");

    const fitted = fitText({ text: "AnonMotion Standard Library", withinWidth: 320 });
    if (!(fitted.fontSize > 6 && fitted.width <= 325)) throw new Error("fitText failed: " + JSON.stringify(fitted));
    const box = fillTextBox({ maxBoxWidth: 160, fontSize: 18, text: "Modular standard library built on MyGo and MoeJS" });
    if (box.lines.length < 2) throw new Error("fillTextBox expected wrap");
    if (typeof OffthreadVideo !== "function") throw new Error("OffthreadVideo missing");
    if (typeof loadGoogleFont !== "function") throw new Error("loadGoogleFont missing");
    if (typeof ThreeCanvas !== "function") throw new Error("ThreeCanvas missing");
    const m = measureText({ text: "Hi", fontSize: 20 });
    if (m.width <= 0) throw new Error("measureText width <= 0");

    return (
      <AbsoluteFill bg="#020617">
        <TransitionSeries>
          <TransitionSeries.Sequence durationInFrames={45}>
            <SceneA />
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={slide({ direction: "from-right" })}
            timing={linearTiming({ durationInFrames: 15, easing: Easing.inOut(Easing.cubic) })}
          />
          <TransitionSeries.Sequence durationInFrames={45}>
            <SceneB />
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={fade()}
            timing={springTiming({ durationInFrames: 10 })}
          />
        </TransitionSeries>
        <Column absolute top={12} left={12} gap={4}>
          <Freeze frame={7}>
            <FrozenCounter />
          </Freeze>
          <Path d={star.path} fillColor="#f59e0b" width={100} height={100} />
        </Column>
        <Canvas
          mode="2d"
          fill
          draw={(ctx) => {
            ctx.fillStyle = "rgba(56, 189, 248, 0.5)";
            ctx.beginPath();
            ctx.arc(320 + eased, 180, 24, 0, Math.PI * 2);
            ctx.fill();
          }}
        />
    </AbsoluteFill>
  );
};

export default () => (
  <Composition
    id="stdlib-test"
    component={Main}
    width={640}
    height={360}
    fps={30}
    durationInFrames={90}
  />
);
