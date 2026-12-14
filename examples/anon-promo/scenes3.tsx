// Scenes 9–12: chorus (performance + HW encode) → audio & captions → Studio / Player / CLI → finale.
import { AbsoluteFill, Box, Column, Img, Text, useFrame } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { Path } from "@anonmotion/paths";
import { Particles, Spawner, Behavior } from "@anonmotion/particles";
import { Player } from "@anonmotion/player";
import { visualizeAudio } from "@anonmotion/media-utils";
import { createTikTokStyleCaptions, getActivePage } from "@anonmotion/captions";
import { chromaticAberration, glow, zoomBlur, shine } from "@anonmotion/effects";

import {
  htext, box, line, arrow, burst, speedLines, star, marker, ellipse, check,
  clamp, inv, E, hs, boil, threes, twos, lerp, INK, INK2, PINK, PINK2, MINT, YEL, GREY,
  type Ctx,
} from "./sketch";
import { drawBG, PAL } from "./bg";
import { Char, useClock, codeCard, tag, measureW, Flash, type Res } from "./ui";
import { W, H, FPS, beatT, barT, beatPulse, beatPos, BEAT, STOP2, END_SEC } from "./timing";

const SPARKLE_PATH = "M 32 0 Q 32 32 64 32 Q 32 32 32 64 Q 32 32 0 32 Q 32 32 32 0 Z";

type SP = { R: Res; from: number };

// ================================================================== 9. SPEED — chorus (53.43 – 65.28)
export function SpeedScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const pulse = beatPulse(t, 6);
  const partB = t >= barT(40); // 59.35: hardware encoders
  const fpsCount = Math.round(240 * E.out3(inv(barT(36), barT(37) + 0.6, t)));
  const jumpY = threes(lt);
  const hop = Math.abs(Math.sin(jumpY * Math.PI / (BEAT * 2))) * 40;
  const claims = ["全核心满载 · 并行算帧", "音画分轨提速 · 毫不卡顿", "显卡渲染直出高清成片", "内存低占用 · 长片也能扛"];
  const encs = ["N 卡 · NVENC", "I 卡 · QSV", "A 卡 · AMF", "Mac 硬件加速"];
  const codecs = ["MP4", "HEVC", "ProRes", "WebM", "GIF", "WebP"];
  return (
    <AbsoluteFill effects={[chromaticAberration({ intensity: 3 + pulse * 10 })]}>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, partB ? PAL.cyan : PAL.blue, { bokeh: 1, fence: 0.45, floor: 0.9, b, drift: 6, blurBig: true });
          burst(ctx, W / 2, H * 0.48, 300, 1500, 110, `rgba(255,255,255,${0.1 + pulse * 0.14})`, Math.floor(t * 4), b);
          speedLines(ctx, 0, 0, W, H, 60, "rgba(255,255,255,0.14)", Math.floor(t * 12), b);
          if (!partB) {
            const numW = htext(ctx, `${fpsCount}`, 130, 300, { font: F.title, size: 230, color: "#FFFFFF", b, jitter: 2.5, stroke: "rgba(6,5,26,0.6)", strokeWidth: 14 });
            htext(ctx, "fps", 150 + numW, 350, { font: F.sub, size: 84, color: YEL, b });
            htext(ctx, "1080p 全高清极速渲染", 140, 460, { font: F.bold, size: 40, color: "#E6E2FF", b, progress: inv(barT(37), barT(37) + 0.4, t) });
            claims.forEach((s, i) => {
              const st = barT(38) + i * BEAT * 2;
              tag(ctx, F, s, 130 + (i % 2) * 36, 540 + i * 100, inv(st, st + 0.25, t), b, i % 2 ? MINT : "#F4F1FF", 36);
            });
          } else {
            const lp = t - barT(40);
            htext(ctx, "硬件编码 · 自动加速", 110, 200, { font: F.title, size: 80, color: "#FFFFFF", b, progress: clamp(lp / 0.4), pop: true });
            // encoders: one per row, left column (never reaches the silhouette)
            encs.forEach((s, i) => {
              const st = barT(40) + 0.4 + i * BEAT * 2;
              tag(ctx, F, s, 110, 290 + i * 92, inv(st, st + 0.25, t), b, [YEL, MINT, PINK2, "#FFFFFF"][i], 36);
            });
            // CPU core meters: one per core, bouncing to the beat (multi-core parallel rendering)
            const cores = 12, mx = 1330;
            htext(ctx, "多核全速引擎 × 12", mx, 250, { font: F.bold, size: 36, color: MINT, b });
            for (let c = 0; c < cores; c++) {
              const lvl = 0.55 + 0.4 * Math.abs(Math.sin(t * 5 + c * 1.3)) * (0.6 + 0.4 * pulse);
              const x = mx + c * 46, y0 = 760, hh = 420 * lvl;
              box(ctx, x, y0 - hh, 30, hh, { color: "#F4F1FF", width: 2, b, seed: c, fill: c % 3 ? "rgba(127,240,216,0.55)" : "rgba(255,126,179,0.6)", passes: 1, amp: 1 });
            }
            htext(ctx, "一键开启硬件加速导出", mx, 805, { font: F.bold, size: 28, color: "#FFFFFF", b });
            // output formats as chips, laid out by measured width in two rows
            htext(ctx, "导出格式", 110, 690, { font: F.bold, size: 26, color: GREY, b, progress: inv(barT(42) - 0.2, barT(42), t) });
            let cx = 250, cy = 668;
            codecs.forEach((s, i) => {
              if (i === 3) { cx = 250; cy += 70; }
              const st = barT(42) + i * BEAT;
              const w = tag(ctx, F, s, cx, cy, inv(st, st + 0.3, t), b, "#E6E2FF", 26);
              cx += (w || measureW(ctx, s, F.bold, 26) + 29) + 16;
            });
          }
        }}
      />
      {!partB ? (
        <Char src={R.I.jump} x={W * 0.64} y={H * 0.52 - hop} h={1040} look="rim" rim="#FFFFFF"
          extra={pulse > 0.7 ? [zoomBlur({ strength: 0.06 * pulse })] : []} />
      ) : (
        <Char src={R.I.play} x={1010} y={H * 0.56} h={820} look="silhouette" rim="#7FF0D8" />
      )}
    </AbsoluteFill>
  );
}

// ================================================================== 10. AUDIO (65.28 – 75.65)
const KARAOKE = createTikTokStyleCaptions({
  captions: [
    "就算", "迷茫", "也", "跟着", "拍子", "一字", "一字", "亮", "起来", "♪",
  ].map((w, i) => {
    const s = (barT(48) + i * (60 / 162)) * 1000;
    return { text: (i ? " " : "") + w, startMs: s, endMs: s + 360, timestampMs: s, confidence: 1 };
  }),
  combineTokensWithinMilliseconds: 6000,
}).pages;

export function AudioScene({ R, from }: SP) {
  const { t, f } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const absFrame = Math.round(from + f.exact);
  const spec = visualizeAudio({ audioData: R.bgm, frame: absFrame, fps: FPS, numberOfSamples: 64 });
  const karaoke = t >= barT(48);
  const page = getActivePage(KARAOKE, t * 1000);
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, PAL.amber, { bokeh: 1, fence: 0.3, b, drift: 2 });
          htext(ctx, "代码也能弹出声音！", 110, 150, { font: F.title, size: 78, color: "#FFF4EA", b, progress: inv(barT(44), barT(44) + 0.5, t), pop: true });
          htext(ctx, "内置鼓点合成 · 实时音频频谱 —— 右边就是这首《影色舞》的心跳！", 116, 235, { font: F.bold, size: 32, color: YEL, b, progress: inv(barT(44) + 0.3, barT(44) + 0.9, t) });
          // FFT spectrum of the actual soundtrack, drawn as hand-inked bars
          const n = 48, x0 = 760, bw = 22, base = 760;
          for (let i = 0; i < n; i++) {
            const v = Math.min(1, (spec[i + 2] || 0) * 1.6);
            const hh = 20 + v * 460;
            const x = x0 + i * bw;
            ctx.save();
            ctx.globalAlpha = 0.85;
            ctx.fillStyle = i % 4 === 0 ? PINK : i % 3 === 0 ? "#FFF4EA" : "#FFD27A";
            ctx.fillRect(x, base - hh, bw - 7, hh);
            ctx.globalAlpha = 0.25;
            ctx.fillRect(x, base + 8, bw - 7, hh * 0.35);
            ctx.restore();
          }
          line(ctx, x0 - 20, base + 4, x0 + n * bw + 10, base + 4, { color: "#FFF4EA", width: 3, b });
          htext(ctx, "visualizeAudio({ audioData: bgm, frame })", x0, base + 120, { font: F.mono, size: 26, color: "#FFE6CF", b });
          if (!karaoke) {
            codeCard(ctx, F, 110, 330, 560, [
              { s: "assets.track(8, (t) => {", c: MINT },
              { s: "  t.kick(0); t.snare(0.37);", c: "#FFF4EA" },
              { s: "  t.chord(0.74, [220, 277, 330]);", c: "#FFF4EA" },
              { s: "  t.pluck / t.whoosh / t.sample", c: "#FFF4EA" },
              { s: "})", c: MINT },
            ], inv(barT(45), barT(47), t), b, { size: 24, title: "audio.ts" });
          } else if (page) {
            // word-by-word karaoke from @anonmotion/captions (TikTok-style pages)
            box(ctx, 110, 380, 600, 290, { color: "#FFF4EA", width: 3, b, seed: 3, fill: "rgba(30,10,20,0.5)" });
            htext(ctx, "@anonmotion/captions", 140, 420, { font: F.mono, size: 24, color: GREY, b });
            let x = 140, y = 500;
            page.tokens.forEach((tk: any, i: number) => {
              const on = t * 1000 >= tk.fromMs;
              const cur = on && t * 1000 < tk.toMs;
              const s = tk.text.trim();
              ctx.save();
              ctx.font = `50px ${F.title}`;
              const ww = ctx.measureText(s).width;
              ctx.restore();
              if (x + ww > 690) { x = 140; y += 80; }
              htext(ctx, s, x, y - (cur ? 10 : 0), { font: F.title, size: 50, color: on ? PINK2 : "rgba(255,244,234,0.35)", b, seed: i, jitter: cur ? 2 : 0.8 });
              x += ww + 14;
            });
          }
        }}
      />
      <Char src={R.I.hand} x={430} y={850} h={480} look="rim" rim="#FFE6D6" />
    </AbsoluteFill>
  );
}

// ================================================================== 11. STUDIO (75.65 – 83.06)
function MiniFilm({ img }: { img?: any }) {
  const f = useFrame();
  const t = f.exact / 30;
  const hop = Math.abs(Math.sin(Math.floor(t * 10) / 10 * 4.4)) * 40;
  return (
    <AbsoluteFill background="#1B1A63">
      <Column fill align="center" justify="center" gap={8}>
        {img ? <Img src={img} width={360} height={540} fit="contain" translateY={-hop} /> : null}
        <Text fontSize={44} bold color="#FFFFFF" scale={1 + 0.06 * Math.sin(t * 6)}>{`♪ ANON TOKYO · #${f.index}`}</Text>
      </Column>
    </AbsoluteFill>
  );
}

export function StudioScene({ R, from }: SP) {
  const { t } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const partB = t >= barT(53) + BEAT * 2; // 79.4: embed in Go
  const reload = beatPos(t) % 2 < 0.6;
  const win = E.out3(inv(barT(51), barT(51) + 0.4, t));
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, PAL.blue, { bokeh: 1, fence: 0.6, floor: 0.4, b });
          htext(ctx, partB ? "还能直接放进你的桌面软件" : "AnonMotion Studio", 110, 140, { font: F.title, size: 80, color: "#FFFFFF", b, pop: true, progress: partB ? inv(barT(53) + BEAT * 2, barT(53) + BEAT * 2 + 0.4, t) : inv(barT(51), barT(51) + 0.4, t) });
          // hand-drawn window frame around the live player
          box(ctx, 100, 230, 900, 600, { color: "#F4F1FF", width: 3.4, b, seed: 2, progress: win, fill: "rgba(8,8,40,0.55)" });
          for (let i = 0; i < 3; i++) {
            ctx.fillStyle = [PINK, YEL, MINT][i];
            ctx.beginPath();
            ctx.arc(130 + i * 26, 258, 8, 0, Math.PI * 2);
            ctx.fill();
          }
          htext(ctx, "anonmotion preview src/index.tsx", 230, 258, { font: F.mono, size: 22, color: GREY, b });
          if (reload && win > 0.9) {
            tag(ctx, F, "✓ 实时热重载 0.25s", 640, 770, 1, b, MINT, 28);
          }
          if (!partB) {
            codeCard(ctx, F, 1080, 260, 740, [
              { s: "$ anonmotion init my-video", c: "#E9E6FF" },
              { s: "$ anonmotion preview src/index.tsx", c: MINT },
              { s: "$ anonmotion still -frame 45 -o hero.png", c: "#E9E6FF" },
              { s: "$ anonmotion render -ffmpeg -o out.mp4", c: YEL },
            ], inv(barT(51) + 0.2, barT(53), t), b, { size: 24, title: "terminal" });
            const feats = ["所见即所得，音画精准同步", "最高 10 倍速预览，支持倒放", "划定区间循环，反复抠细节", "多段分镜一键切换管理"];
            feats.forEach((s, i) => {
              const st = barT(52) + i * BEAT;
              const p = inv(st, st + 0.25, t);
              if (p <= 0) return;
              check(ctx, 1100, 570 + i * 70, 34, { progress: p, b, seed: i, color: MINT });
              htext(ctx, s, 1150, 590 + i * 70, { font: F.bold, size: 34, color: "#F4F1FF", b, progress: p, seed: i });
            });
          } else {
            codeCard(ctx, F, 1080, 260, 760, [
              { s: "eng, _ := engine.LoadFile(\"video.tsx\", opts)", c: "#E9E6FF" },
              { s: "p := player.New(eng, player.Options{", c: MINT },
              { s: "    Controls: true, AutoPlay: true,", c: "#E9E6FF" },
              { s: "})", c: MINT },
              { s: "p.SetInputProps(map[string]any{...})", c: YEL },
              { s: "p.SeekTo(30)", c: YEL },
            ], inv(barT(53) + BEAT * 2, barT(55), t), b, { size: 24, title: "main.go" });
          }
        }}
      />
      {win > 0.6 ? (
        <AbsoluteFill>
          <Box absolute left={120} top={270} width={860} height={540}>
            <Player component={MiniFilm} inputProps={{ img: R.I.laptop }} durationInFrames={120} fps={30} compositionWidth={1280} compositionHeight={720}
              width={860} height={540} loop controls />
          </Box>
        </AbsoluteFill>
      ) : null}
      <Char src={R.I.lookback} x={W - 170} y={H - 255} h={490} look="rim" alpha={partB ? 1 : 0} />
    </AbsoluteFill>
  );
}

// ================================================================== 12. FINALE (83.06 – end)
export function FinaleScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const stopped = t >= STOP2;
  const rise = E.out3(inv(barT(56), barT(57), t));
  const logoP = inv(barT(57), barT(57) + BEAT * 3, t);
  const shineP = inv(barT(58) + BEAT * 2, barT(59) + BEAT * 2, t);
  return (
    <AbsoluteFill>
      {!stopped ? (
        <AbsoluteFill>
          <Canvas
            fill
            mode="2d"
            draw={(ctx: Ctx) => {
              drawBG(ctx, t, PAL.lav, { bokeh: 1, fence: 0.6, floor: 1, b, drift: 1.5, blurBig: true });
              burst(ctx, W / 2, 330, 200, 1400, 80, `rgba(255,255,255,${0.08 + 0.1 * beatPulse(t, 5)})`, 5, b);
            }}
          />
          <Particles centered startFrame={45} opacity={rise}>
            <Spawner
              id="finale-sparkles"
              rate={0.38}
              max={18}
              lifespan={48}
              lifespanVariance={12}
              position={[W / 2, 360]}
              shape="rect"
              area={{ width: W - 240, height: 560 }}
              velocity={{ y: -0.45, varianceX: 0.25, varianceY: 0.2 }}
              scale={0.65}
              scaleVariance={0.25}
            >
              <Path width={64} height={64} d={SPARKLE_PATH} fillColor="#FFFFFF" />
              <Path width={64} height={64} d={SPARKLE_PATH} fillColor={PINK2} />
            </Spawner>
            <Behavior
              scale={[0.35, 1.05, 0.3]}
              opacity={[0, 0.95, 0.95, 0]}
            />
          </Particles>
          <Char src={R.I.back} x={W / 2} y={H - 300 + (1 - rise) * 260} h={600} look="rim" rim="#FFFFFF" />
          <AbsoluteFill effects={[glow({ radius: 22, intensity: 0.9, threshold: 0.5 }), shine({ progress: shineP, width: 0.15, intensity: 0.9, angle: 25 })]}>
          <Canvas
            fill
            mode="2d"
            draw={(ctx: Ctx) => {
              htext(ctx, "AnonMotion", W / 2, 220, { font: F.title, size: 220, color: "#FFFFFF", align: "center", progress: logoP, pop: true, b, seed: 7, jitter: 1.5 });
              htext(ctx, "Native GPU Motion Engine", W / 2, 350, { font: F.sub, size: 52, color: "#F1ECFF", align: "center", progress: inv(barT(58), barT(58) + 0.5, t), b, spacing: 4 });
              htext(ctx, "零配置  ·  原生 GPU  ·  写代码做视频  ·  开源免费", W / 2, 430, { font: F.bold, size: 40, color: "#FFE3F0", align: "center", progress: inv(barT(58) + BEAT * 2, barT(58) + BEAT * 3, t), b });
              htext(ctx, "github.com/AnonTokyoLabs/AnonMotion", W / 2, 495, { font: F.mono, size: 30, color: "#E6E2FF", align: "center", progress: inv(barT(59), barT(59) + 0.5, t), b });
            }}
          />
          </AbsoluteFill>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill>
          <Canvas
            fill
            mode="2d"
            draw={(ctx: Ctx) => {
              ctx.fillStyle = "#05041A";
              ctx.fillRect(0, 0, W, H);
              const a = clamp((t - STOP2 - 0.12) / 0.3);
              htext(ctx, "AnonMotion", W / 2, H / 2 - 40, { font: F.title, size: 120, color: "#F4F1FF", align: "center", alpha: a, b });
              htext(ctx, "本片全部画面、光效与字幕，均由 AnonMotion 实时渲染", W / 2, H / 2 + 70, { font: F.body, size: 32, color: "#C9C2FF", align: "center", alpha: clamp((t - STOP2 - 0.4) / 0.3), b, spacing: 3 });
              htext(ctx, "BGM：MyGO!!!!!「影色舞」 · 献给每一个想把热爱变成画面的人", W / 2, H / 2 + 130, { font: F.body, size: 26, color: GREY, align: "center", alpha: clamp((t - STOP2 - 0.6) / 0.3), b, spacing: 3 });
            }}
          />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}
