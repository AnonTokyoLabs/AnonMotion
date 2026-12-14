// Scenes 1–5: cold open → title → render pipeline → before/after → GPU backends.
import { AbsoluteFill } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { Path } from "@anonmotion/paths";
import { Particles, Spawner, Behavior } from "@anonmotion/particles";
import { visualizeAudioWaveform } from "@anonmotion/media-utils";
import { rainFall, chromaticAberration, glow, shine } from "@anonmotion/effects";

import {
  htext, measure, box, line, arrow, cross, check, burst, speedLines, ellipse, marker,
  clamp, inv, E, hr, hs, boil, threes, twos, lerp, INK, INK2, PINK, PINK2, MINT, YEL, RED, GREY,
  type Ctx,
} from "./sketch";
import { drawBG, PAL } from "./bg";
import { Char, useClock, chapter, codeCard, tag, type Res } from "./ui";
import { W, H, FPS, BEAT, beatT, barT, beatPulse, STOP1 } from "./timing";

const SPARKLE_PATH = "M 32 0 Q 32 32 64 32 Q 32 32 32 64 Q 32 32 0 32 Q 32 32 32 0 Z";

type SP = { R: Res; from: number };

// ================================================================== 1. OPEN  (0 – 6.02)
// Intro riff: pluck on every beat once the strings are drawn in (beats 4 … 15).
const STRUM_BEATS = Array.from({ length: 12 }, (_, i) => i + 4);
export function OpenScene({ R, from }: SP) {
  const { t, lt, f } = useClock(from);
  const absFrame = Math.round(from + f.exact);
  // Strings are plucked on every beat of the intro riff. Each pluck's strength is the
  // real loudness (RMS) of the BGM at that beat, then the string rings as a clean
  // standing wave that decays — regular and readable instead of raw sample noise.
  const strums = STRUM_BEATS.filter((k) => beatT(k) <= t + 0.001).slice(-2).map((k) => {
    const w = visualizeAudioWaveform({ audioData: R.bgm, frame: Math.round(beatT(k) * FPS) + 1, fps: FPS, numberOfSamples: 32, windowInSeconds: 0.1, signed: true });
    const rms = Math.sqrt(w.reduce((a: number, v: number) => a + v * v, 0) / Math.max(1, w.length));
    return { t0: beatT(k), amp: 0.55 + Math.min(1, rms * 2.2) * 0.45 };
  });
  const b = boil(t);
  const handIn = inv(barT(2), barT(2) + 0.6, t);
  const handColor = inv(barT(3), barT(3) + 0.25, t);
  const tt = threes(t);
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, PAL.night, { bokeh: 0.35 + 0.65 * inv(0.2, 4.5, t), fence: 0.5 * inv(1.0, 3.0, t), floor: 0, b });
          // six rim-lit guitar strings: strummed top→bottom on each beat, ringing as standing waves
          const draw = E.out3(inv(0.15, 1.6, t));
          for (let s = 0; s < 6; s++) {
            const y0 = 360 + s * 58, y1 = 250 + s * 72;
            const freq = 4.6 + s * 0.55; // visible vibration rate (Hz), lower strings ring slower
            let disp = 0, env = 0;
            for (const st of strums) {
              const dt = t - st.t0 - s * 0.022; // strum sweeps across the strings
              if (dt < 0) continue;
              const e = st.amp * (40 - s * 3) * Math.exp(-dt * 2.6);
              env += e;
              disp += e * Math.cos(2 * Math.PI * freq * dt);
            }
            const shape = (u: number) => Math.sin(Math.PI * u);
            const line2 = (k: number): [number, number][] => {
              const pts: [number, number][] = [];
              const n = 72;
              for (let i = 0; i <= n; i++) {
                const u = i / n;
                pts.push([lerp(-40, W + 40, u), lerp(y0, y1, u) + k * shape(u)]);
              }
              return pts.slice(0, Math.max(2, Math.floor(pts.length * draw)));
            };
            const strokePts = (pts: [number, number][], width: number, alpha: number, blur: number) => {
              ctx.save();
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = s < 3 ? "#EEE9FF" : "#DCD3FF";
              ctx.lineWidth = width;
              ctx.lineCap = "round";
              ctx.shadowColor = "#B9A8FF";
              ctx.shadowBlur = blur;
              ctx.beginPath();
              ctx.moveTo(pts[0][0], pts[0][1]);
              for (const p of pts) ctx.lineTo(p[0], p[1]);
              ctx.stroke();
              ctx.restore();
            };
            // motion-blur "lens" of a ringing string: a soft translucent band between its extremes
            if (env > 0.8) {
              const top = line2(env), bot = line2(-env);
              ctx.save();
              ctx.globalAlpha = 0.13;
              ctx.fillStyle = "#E4DCFF";
              ctx.beginPath();
              ctx.moveTo(top[0][0], top[0][1]);
              for (const p of top) ctx.lineTo(p[0], p[1]);
              for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
            strokePts(line2(disp), 2 + s * 0.8, 1, 18);
          }
          // frame counter scribble in the corner (tegaki timing = 12 drawings/s)
          htext(ctx, `F ${String(absFrame).padStart(4, "0")}   162 BPM`, 60, 70, { font: R.F.mono, size: 22, color: GREY, b, jitter: 0.6 });
        }}
      />
      {/* Beat-locked 4-point sparkles via declarative @anonmotion/particles */}
      <Particles centered frame={t * FPS}>
        <Spawner
          id="open-beat-sparkles"
          delay={beatT(1) * FPS}
          rate={1 / (BEAT * FPS)}
          duration={12 * BEAT * FPS}
          lifespan={0.45 * FPS}
          position={[W / 2, 490]}
          shape="rect"
          area={{ width: W - 400, height: 660 }}
          scale={0.85}
          scaleVariance={0.2}
        >
          <Path width={64} height={64} d={SPARKLE_PATH} fillColor="#FFFFFF" />
          <Path width={64} height={64} d={SPARKLE_PATH} fillColor={PINK2} />
        </Spawner>
        <Behavior scale={[1, 0.2]} opacity={[1, 0]} />
      </Particles>
      <Char src={R.I.hand} x={lerp(W + 500, W * 0.66, E.out3(threes(handIn * 1.0)))} y={H * 0.56 + Math.sin(tt * 5) * 6} h={760}
        look={handColor < 1 ? "silhouette" : "rim"} alpha={handIn > 0 ? 1 : 0} rim="#E6DEFF" />
    </AbsoluteFill>
  );
}

// ================================================================== 2. TITLE (6.02 – 11.95)
export function TitleScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const pop = E.outBack(clamp(threes(lt) / 0.3), 1.6);
  const shineP = inv(barT(6), barT(6) + 0.9, t);
  const sway = Math.sin(threes(t) * 3) * 0.012;
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, PAL.blue, { bokeh: 1, fence: 0.75, floor: 1, b, drift: 2 });
          burst(ctx, W * 0.7, H * 0.5, 380, 1500, 70, "rgba(255,255,255,0.10)", 3, b);
        }}
      />
      {/* her own shadow on the fence: silhouette copy, offset & skewed */}
      <Char src={R.I.hero} x={W * 0.74 + 90} y={H * 0.47 - 10} h={1000 * (0.9 + 0.1 * pop)} look="silhouette" alpha={0.55} rim="#7F74F4" />
      <Char src={R.I.hero} x={W * 0.71} y={H * 0.5} h={1000 * (0.9 + 0.1 * pop)} rot={sway} look="rim" />
      <AbsoluteFill effects={[glow({ radius: 18, intensity: 0.7, threshold: 0.55 }), shine({ progress: shineP, width: 0.16, intensity: 0.8, angle: 20 })]}>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          // MV-style title card: blocky white logotype + thin italic subtitle
          const letters = "AnonMotion";
          const shown = clamp((t - barT(4)) / (BEAT_S * 2.2));
          htext(ctx, letters, 120, 420, { font: F.title, size: 190, color: "#F6F3FF", progress: shown, pop: true, b, seed: 2, jitter: 1.5, rot: 0.015 });
          htext(ctx, "Native GPU Motion Engine", 140, 560, { font: F.sub, size: 52, color: "#D6D0FF", progress: inv(barT(5), barT(5) + 0.6, t), b, seed: 5, spacing: 4 });
        }}
      />
      </AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          // feature tags pop one per beat
          const tags = ["TSX 写视频", "原生 GPU", "开箱即用", "零浏览器"];
          let x = 140;
          tags.forEach((s, i) => {
            const p = inv(beatT(28 + i), beatT(28 + i) + 0.25, t);
            x += tag(ctx, F, s, x, 640, p, b, i % 2 ? PINK2 : "#F4F1FF", 36) + 22;
          });
          // origin note, handwritten
          const np = inv(barT(7), barT(7) + 0.8, t);
          const pre = "灵感来自《It's MyGO!!!!!》的";
          const name = "千早爱音（Anon）";
          const note = `${pre}${name} ♪`;
          htext(ctx, note, 140, 790, { font: F.hand, size: 30, color: PINK2, progress: np, b, seed: 8 });
          if (np > 0) {
            const preW = measure(ctx, pre, F.hand, 30);
            const nameW = measure(ctx, name, F.hand, 30);
            ellipse(ctx, 140 + preW + nameW / 2 + 12, 790, nameW / 2 + 10, 30, { color: PINK, width: 3, b, seed: 2, progress: inv(barT(7) + 0.6, barT(7) + 1.1, t) });
          }
        }}
      />
    </AbsoluteFill>
  );
}
const BEAT_S = 60 / 162;

// ================================================================== 3. PIPELINE (11.95 – 17.87)
export function PipelineScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const frozen = t >= STOP1;
  const tf = frozen ? STOP1 : t;
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, tf, PAL.indigo, { bokeh: 0.9, fence: 0.45, b: frozen ? 0 : b });
          chapter(ctx, F, "影", "R E N D E R", inv(barT(8), barT(8) + 0.95, t), b);
          const nodes = [
            { k: ".tsx", s: "写分镜与动效", c: PINK2 },
            { k: "秒编译", s: "保存即刻生效", c: "#F4F1FF" },
            { k: "多核并行", s: "全核心同时算帧", c: MINT },
            { k: "原生 GPU", s: "显卡全速绘制", c: YEL },
            { k: ".mp4", s: "直接导出成片", c: PINK2 },
          ];
          const x0 = 150, gap = 345, y = 420;
          nodes.forEach((n, i) => {
            const st = beatT(34 + i * 2);
            const p = inv(st, st + 0.3, tf);
            if (p <= 0) return;
            const x = x0 + i * gap;
            const bob = Math.sin(threes(tf) * 4 + i) * 4;
            box(ctx, x, y + bob, 250, 150, { color: n.c, width: 3.4, b, seed: i * 9, progress: E.out2(p), fill: "rgba(10,9,38,0.6)" });
            htext(ctx, n.k, x + 125, y + 55 + bob, { font: F.title, size: n.k.length >= 4 && !n.k.startsWith(".") ? 44 : 52, color: n.c, align: "center", progress: p, b, seed: i });
            htext(ctx, n.s, x + 125, y + 112 + bob, { font: F.body, size: 24, color: "#CFCBF5", align: "center", progress: inv(st + 0.15, st + 0.45, tf), b, seed: i + 20 });
            if (i > 0) arrow(ctx, x - gap + 262, y + 75, x - 14, y + 75, { color: "#F4F1FF", width: 4, b, seed: i * 3, progress: inv(st - 0.2, st + 0.1, tf), bend: 0.25 });
          });
          // single-binary claim (right of the install snippet, no overlap)
          const cp = inv(beatT(44), beatT(44) + 0.4, tf);
          if (cp > 0) {
            const cw = htext(ctx, "下载即用，只需一个独立程序", 740, 690, { font: F.title, size: 54, color: "#F6F3FF", progress: cp, pop: true, b, seed: 31 });
            marker(ctx, 736, 716, cw + 10, 16, PINK, E.out3(inv(beatT(45), beatT(45) + 0.3, tf)), 4, 0.8);
          }
          codeCard(ctx, F, 150, 620, 550, [
            { s: "$ anonmotion preview video.tsx", c: "#E9E6FF" },
            { s: "$ anonmotion render -o out.mp4 video.tsx", c: MINT },
          ], inv(beatT(38), beatT(41), tf), b, { size: 20, title: "terminal" });
          if (frozen) {
            // band stop: everything freezes for one beat — draw a scribbled "!" accent
            const a = clamp((t - STOP1) / 0.08);
            ctx.save();
            ctx.globalAlpha = 0.55 * a;
            ctx.fillStyle = "#05041A";
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
            htext(ctx, "——", W / 2, H / 2, { font: F.title, size: 120, color: "#F4F1FF", align: "center", alpha: a });
          }
        }}
      />
      <Char src={R.I.lookback} x={W - 170} y={H - 245 + (frozen ? 0 : Math.sin(threes(t) * 3) * 5)} h={470} look={frozen ? "silhouette" : "rim"}
        alpha={inv(beatT(42), beatT(42) + 0.2, t)} />
    </AbsoluteFill>
  );
}

// ================================================================== 4. COMPARE (17.87 – 26.76)
export function CompareScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const flip = barT(15); // 22.32: "now!"
  const after = t >= flip;
  const ap = inv(flip, flip + 0.35, t);
  const junk = ["装 Node.js", "下浏览器 300MB+", "node_modules 爆炸", "配环境配到自闭", "无尽依赖报错", "渲染慢到想睡觉", "等 npm install…", "动辄 2GB 安装包"];
  const pros = ["免装浏览器 · 零环境依赖", "秒开即用 · 灵感不等加载", "显卡原生渲染 · 丝滑直出", "单个文件 · 拷贝就能跑"];
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        effects={after ? [] : [rainFall({ time: t, density: 1.2, opacity: 0.45, slant: 0.2 })]}
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, after ? PAL.dusk : PAL.grey, { bokeh: after ? 1 : 0.5, fence: after ? 0.35 : 0.7, floor: after ? 0.6 : 0, b });
          if (!after) {
            htext(ctx, "以前……", 120, 150, { font: F.title, size: 92, color: GREY, progress: inv(barT(12), barT(12) + 0.5, t), b, seed: 1 });
            junk.forEach((s, i) => {
              const st = beatT(48 + i * 2);
              const p = inv(st, st + 0.3, t);
              const x = 980 + (i % 2) * 420 + hr(-40, 40, i), y = 170 + i * 92 + (t - st) * 14;
              tag(ctx, F, s, x, y, p, b, "#8D8AA8", 32, "rgba(20,18,34,0.7)");
            });
            const cp = inv(beatT(63), beatT(63) + 0.3, t);
            if (cp > 0) cross(ctx, 940, 150, 860, 760, { progress: cp, width: 12, b });
          } else {
            htext(ctx, "现在！", 1040, 170, { font: F.title, size: 110, color: "#FFF4EA", progress: ap, pop: true, b, seed: 3 });
            box(ctx, 1040, 260, 720, 120, { color: "#FFF4EA", width: 3.5, b, seed: 7, progress: inv(flip + 0.1, flip + 0.5, t), fill: "rgba(40,14,40,0.45)" });
            htext(ctx, "anonmotion.exe", 1080, 320, { font: F.mono, size: 46, color: YEL, progress: inv(flip + 0.2, flip + 0.7, t), b, seed: 11 });
            htext(ctx, "×1", 1680, 320, { font: F.title, size: 56, color: PINK2, align: "center", progress: inv(flip + 0.5, flip + 0.7, t), pop: true, b });
            pros.forEach((s, i) => {
              const st = beatT(62 + i * 2);
              const p = inv(st, st + 0.3, t);
              if (p <= 0) return;
              check(ctx, 1060, 450 + i * 92, 44, { progress: p, b, seed: i, color: MINT });
              htext(ctx, s, 1130, 478 + i * 92, { font: F.bold, size: 44, color: "#FFF4EA", progress: p, b, seed: i + 40 });
            });
          }
        }}
      />
      {!after ? (
        <Char src={R.I.tired} x={480} y={640 + Math.sin(threes(t) * 2) * 4} h={760} look="grey" alpha={inv(barT(12), barT(12) + 0.3, t)} />
      ) : (
        <Char src={R.I.laptop} x={500} y={620 + Math.sin(threes(t) * 4) * 6} h={800 * (0.94 + 0.06 * E.outBack(ap))} look="rim" rim="#FFE6D6" />
      )}
    </AbsoluteFill>
  );
}

// ================================================================== 5. GPU BACKENDS (26.76 – 29.72)
export function GpuScene({ R, from }: SP) {
  const { t } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const words = [
    { w: "METAL", c: "#BFE9FF", pal: PAL.cyan },
    { w: "DIRECT3D 11", c: "#C9C2FF", pal: PAL.blue },
    { w: "OPENGL", c: "#FFC2DB", pal: PAL.magenta },
    { w: "CPU", c: "#FFD27A", pal: PAL.amber },
  ];
  const k = Math.max(0, Math.min(3, Math.floor((t - barT(18)) / (BEAT_S * 2))));
  const st = barT(18) + k * BEAT_S * 2;
  const p = clamp((t - st) / 0.18);
  const pulse = beatPulse(t, 7);
  const cur = words[k];
  return (
    <AbsoluteFill effects={[chromaticAberration({ intensity: 4 + pulse * 14 })]}>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, cur.pal, { bokeh: 1, fence: 0.5, floor: 0.8, b, drift: 4 });
          burst(ctx, W / 2, H * 0.45, 260, 1400, 90, "rgba(255,255,255,0.16)", k + 1, b);
          speedLines(ctx, 0, 0, W, H, 40, "rgba(255,255,255,0.12)", k, b);
          const s = 1.25 - 0.25 * E.out3(p);
          ctx.save();
          ctx.translate(W / 2, H * 0.42);
          ctx.scale(s, s);
          htext(ctx, cur.w, 0, 0, { font: F.title, size: 230, color: cur.c, align: "center", b, seed: k, jitter: 2.5, stroke: "rgba(6,5,26,0.7)", strokeWidth: 14 });
          ctx.restore();
          // the four backends as small stamps underneath, lighting up in turn
          words.forEach((wd, i) => {
            const on = i <= k;
            tag(ctx, F, wd.w, 300 + i * 340, 700, on ? 1 : 0.0001, b, on ? wd.c : "#55537A", 34);
          });
          htext(ctx, "全平台原生 GPU · 无独显也能流畅出片", W / 2, 818, { font: F.bold, size: 30, color: "#F4F1FF", align: "center", b, stroke: "rgba(6,5,26,0.7)", strokeWidth: 6 });
        }}
      />
      <Char src={R.I.play} x={k % 2 ? 260 : W - 260} y={H * 0.62} h={700} look="silhouette" rim={cur.c} flip={k % 2 === 1} />
    </AbsoluteFill>
  );
}
