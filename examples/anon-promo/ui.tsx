// Shared building blocks: characters (with MV silhouette / rim-light looks), captions, chapter cards, code cards.
import { useFrame, AbsoluteFill, Img } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { levels, outline, glow, duotone, grayscale } from "@anonmotion/effects";
import { parseSrt, getActiveCaption } from "@anonmotion/captions";

import { htext, box, clamp, E, hr, INK, INK2, PINK, MINT, YEL, GREY, type Ctx } from "./sketch";
import { FPS, W, H } from "./timing";

export interface Fonts { title: string; sub: string; body: string; bold: string; mono: string; hand: string }
export interface Imgs {
  hero: any; play: any; face: any; jump: any; hand: any; back: any; lookback: any; tired: any; laptop: any; guitar: any;
}
export interface Res { F: Fonts; I: Imgs; bgm: any; sfx: any }

/** Scene clock: absolute song time + local scene time (seconds). */
export function useClock(fromFrame: number) {
  const f = useFrame();
  const lt = f.exact / FPS;
  return { lt, t: fromFrame / FPS + lt, f };
}

export type CharLook = "color" | "rim" | "silhouette" | "grey";

/** A generated Anon illustration placed by its centre. */
export function Char(p: {
  src: any; x: number; y: number; h: number; rot?: number; alpha?: number; look?: CharLook;
  rim?: string; flip?: boolean; scale?: number; extra?: any[]; key?: string;
}) {
  const src = p.src;
  if (!src) return null;
  const aspect = src.width / src.height;
  const h = p.h, w = h * aspect;
  const look = p.look ?? "color";
  const rim = p.rim ?? "#F4F1FF";
  const fx: any[] = [];
  if (look === "silhouette") {
    fx.push(duotone({ dark: "#06051A", light: "#2A2775", amount: 1 }));
    fx.push(levels({ inputWhite: 1.6 }));
    fx.push(outline({ width: 3.5, color: rim }));
    fx.push(glow({ radius: 14, intensity: 0.9, threshold: 0.6, color: rim }));
  } else if (look === "rim") {
    fx.push(outline({ width: 3, color: rim }));
    fx.push(glow({ radius: 16, intensity: 0.55, threshold: 0.75, color: rim }));
  } else if (look === "grey") {
    fx.push(grayscale({ amount: 0.85 }));
    fx.push(levels({ outputWhite: 0.62, outputBlack: 0.05 }));
  }
  if (p.extra) fx.push(...p.extra);
  const sc = p.scale ?? 1;
  return (
    <Img
      key={p.key}
      src={src}
      absolute
      left={p.x - w / 2}
      top={p.y - h / 2}
      width={w}
      height={h}
      fit="contain"
      rotate={p.rot ?? 0}
      opacity={clamp(p.alpha ?? 1)}
      scale={p.flip ? [-sc, sc] : sc}
      effects={fx}
    />
  );
}

// ------------------------------------------------------------------ captions (MV lyric-style subtitles)
// Driven by a real SRT string through @anonmotion/captions.
export const CAPTION_SRT = `1
00:00:01,600 --> 00:00:04,450
嘘——听见吉他声了吗？聚光灯就位。

2
00:00:04,550 --> 00:00:05,980
迷茫也没关系，跟着节拍——三、二、一！

3
00:00:07,500 --> 00:00:11,850
像搭舞台一样写代码，亲手做出你的第一支视频

4
00:00:12,700 --> 00:00:17,450
把分镜写成代码，一键导出高清成片 —— 这次绝对不会迷路

5
00:00:17,950 --> 00:00:22,250
以前：配环境、下浏览器、修报错……还没开拍就想逃跑了

6
00:00:22,400 --> 00:00:26,650
现在：一个独立程序，双击就能开演 —— 烦人的配置全都不需要！

7
00:00:26,850 --> 00:00:29,650
Mac、Windows、Linux 全平台显卡原生加速，轻薄本也能流畅出片

8
00:00:30,600 --> 00:00:32,600
现成的界面控件和液态玻璃，拿来就能调出精致画面

9
00:00:32,750 --> 00:00:35,600
手绘笔触、矢量描边、Lottie 动效，一把电吉他随手就画出来

10
00:00:35,700 --> 00:00:40,000
想要专属的炫酷光影？用 TypeScript 就能写出丝滑的 GPU 特效

11
00:00:40,150 --> 00:00:47,400
77 种内置特效随便叠 —— 霓虹、漫画、故障风，全给爱音酱安排上！

12
00:00:48,300 --> 00:00:53,350
物理回弹、丝滑形变、毫秒级卡点 —— 跟着《影色舞》的节拍一起跳吧！

13
00:00:53,550 --> 00:00:59,250
全核心一起冲刺！1080p 渲染飙上 200+ 帧，导出快得像开倍速

14
00:00:59,400 --> 00:01:05,200
不管什么显卡，硬件加速自动认 —— MP4、透明通道、GIF 表情包都能出！

15
00:01:05,350 --> 00:01:10,300
鼓点、和弦、转场音效，不用到处找素材，用代码直接合出来

16
00:01:10,450 --> 00:01:15,550
动态字幕也能踩着节拍一字字点亮 —— 没错，就是你正看着的这行！

17
00:01:15,750 --> 00:01:19,300
改一行代码，0.25 秒立刻看到画面 —— 倒放、变速、抠帧随便玩

18
00:01:19,450 --> 00:01:22,950
不只做视频，还能直接嵌进桌面软件里实时播放

19
00:01:23,200 --> 00:01:28,900
想和你一起做一辈子视频！轮到你了 —— 写下你的第一部作品吧！
`;

const CAPTIONS = parseSrt({ input: CAPTION_SRT }).captions;

export function Captions({ F }: { F: Fonts }) {
  const f = useFrame();
  const ms = (f.exact / FPS) * 1000;
  const cap = getActiveCaption(CAPTIONS, ms);
  if (!cap) return null;
  const inP = clamp((ms - cap.startMs) / 420);
  const outA = clamp((cap.endMs - ms) / 160);
  const b = Math.floor((f.exact / FPS) * 12);
  // wrapped in a AbsoluteFill: compositing layers stack above plain sibling elements
  return (
    <AbsoluteFill>
    <Canvas
      fill
      mode="2d"
      draw={(ctx: Ctx) => {
        htext(ctx, cap.text, W / 2, H - 74, {
          font: F.body, size: 34, color: "#F4F1FF", align: "center", progress: E.out2(inP),
          spacing: 5, jitter: 0.8, rot: 0.02, b, seed: cap.startMs, alpha: 0.92 * outA,
          stroke: "rgba(10,8,40,0.55)", strokeWidth: 6,
        });
      }}
    />
    </AbsoluteFill>
  );
}

// ------------------------------------------------------------------ chapter card "影 / RENDER"
export function chapter(ctx: Ctx, F: Fonts, kanji: string, word: string, p: number, b: number, x = W / 2, y = H / 2) {
  // p: 0..1 life of the card (in / hold / out)
  const a = clamp(p * 6) * clamp((1 - p) * 5);
  if (a <= 0) return;
  const s = 1 + 0.06 * (1 - E.out3(clamp(p * 3)));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  htext(ctx, kanji, 0, -30, { font: F.title, size: 300, color: "#F4F1FF", align: "center", alpha: a, b, jitter: 2, rot: 0.01, seed: 4 });
  htext(ctx, word, 0, 150, { font: F.sub, size: 54, color: "#C9C2FF", align: "center", alpha: a, b, spacing: 18, seed: 9 });
  ctx.restore();
}

// ------------------------------------------------------------------ code card
export interface CodeLine { s: string; c?: string }
export function codeCard(
  ctx: Ctx, F: Fonts, x: number, y: number, w: number, lines: CodeLine[], p: number, b: number,
  o: { size?: number; title?: string; alpha?: number } = {},
) {
  const size = o.size ?? 26, lh = size * 1.5;
  const h = lines.length * lh + 70;
  const a = (o.alpha ?? 1) * clamp(p * 6);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a * 0.72;
  ctx.fillStyle = "#0A0926";
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = a;
  box(ctx, x, y, w, h, { color: INK2, width: 2.6, b, seed: x + y, amp: 1.4, passes: 1 });
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = [PINK, YEL, MINT][i];
    ctx.beginPath();
    ctx.arc(x + 26 + i * 24, y + 24, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.title) {
    ctx.font = `20px ${F.mono}`;
    ctx.fillStyle = GREY;
    ctx.textBaseline = "middle";
    ctx.fillText(o.title, x + 110, y + 24);
  }
  ctx.font = `${size}px ${F.mono}`;
  ctx.textBaseline = "middle";
  const total = lines.reduce((n, l) => n + l.s.length, 0);
  let budget = Math.floor(total * clamp(p));
  for (let i = 0; i < lines.length; i++) {
    if (budget <= 0) break;
    const s = lines[i].s.slice(0, budget);
    budget -= lines[i].s.length;
    ctx.fillStyle = lines[i].c ?? "#E9E6FF";
    ctx.fillText(s, x + 28, y + 60 + i * lh + lh / 2);
    if (budget <= 0 && Math.floor(b / 3) % 2 === 0) {
      const cw = ctx.measureText(s).width;
      ctx.fillStyle = PINK;
      ctx.fillRect(x + 30 + cw, y + 60 + i * lh + lh * 0.2, size * 0.55, lh * 0.6);
    }
  }
  ctx.restore();
}

/** Pill tag drawn by hand. */
export function tag(ctx: Ctx, F: Fonts, text: string, x: number, y: number, p: number, b: number, color = INK, size = 34, fill = "rgba(10,9,38,0.55)") {
  if (p <= 0) return 0;
  const w = measureW(ctx, text, F.bold, size) + size * 1.1;
  const h = size * 1.6;
  const s = E.outBack(clamp(p), 2.2);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(s, s);
  ctx.rotate(hr(-0.03, 0.03, x, y));
  box(ctx, -w / 2, -h / 2, w, h, { color, width: 3, b, seed: x * 0.1 + y, amp: 1.2, fill, passes: 1 });
  htext(ctx, text, 0, 2, { font: F.bold, size, color, align: "center", b, seed: x + y, jitter: 0.8 });
  ctx.restore();
  return w;
}

export function measureW(ctx: Ctx, s: string, font: string, size: number) {
  ctx.save();
  ctx.font = `${size}px ${font}`;
  const w = ctx.measureText(s).width;
  ctx.restore();
  return w;
}

/** Full-frame colour flash (white hit / black cut). */
export function Flash({ color, alpha }: { color: string; alpha: number }) {
  if (alpha <= 0.002) return null;
  return <AbsoluteFill background={color} opacity={clamp(alpha)} />;
}
