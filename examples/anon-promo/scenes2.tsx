// Scenes 6–8: visual layers (UI / drawing / shaders) → 77 effects rapid fire → three motion layers.
import { Box, Column, Img, AbsoluteFill, Row, Spacer, Text, spring, interpolateColors } from "anonmotion";
import { Canvas } from "@anonmotion/canvas";
import { Path } from "@anonmotion/paths";
import { ShaderFill, shader, vec3, vec4, sin, cos, atan2, length, mix, smoothstep } from "@anonmotion/shader";

import * as fx from "@anonmotion/effects";
import {
  htext, box, line, arrow, burst, sparkle, stroke, star, marker, ellipse, img, measure,
  clamp, inv, E, hr, boil, threes, lerp, INK, INK2, PINK, PINK2, MINT, YEL, GREY,
  type Ctx,
} from "./sketch";
import { drawBG, PAL } from "./bg";
import { Char, useClock, chapter, codeCard, tag, type Res } from "./ui";
import { W, H, FPS, beatT, barT, beatPulse, beatPos, BEAT } from "./timing";

type SP = { R: Res; from: number };

const GUITAR_BODY = "M60 150 C60 66 132 38 204 70 C244 86 268 86 300 66 C362 34 436 72 432 150 C428 228 362 262 300 232 C268 216 244 216 204 232 C132 262 60 234 60 150 Z";
const GUITAR_NECK = "M428 138 L640 130 L640 170 L428 162 M640 122 L704 110 L712 192 L640 178 Z";

// ================================================================== 6. VISUAL LAYERS (29.72 – 40.09)
export function TiersScene({ R, from }: SP) {
  const { t, lt } = useClock(from);
  const b = boil(t);
  const F = R.F;
  // Native UI & glass · Canvas 2D / SVG / Lottie · Custom TS shaders · (77 GPU effects in next scene)
  const tier = t < barT(22) ? 0 : t < barT(24) ? 1 : 2;
  const tierStart = [barT(20), barT(22), barT(24)][tier];
  const lp = t - tierStart;
  const beatN = Math.floor(beatPos(t));
  const pal = [PAL.blue, PAL.indigo, PAL.magenta][tier];
  const titles = [
    ["界面组件", "自带液态玻璃与交互控件"],
    ["自由手绘", "画布笔刷 · SVG 描边 · Lottie"],
    ["定制光影", "用 TypeScript 写专属显卡特效"],
  ];
  const chapters = ["界面", "手绘", "光影", "特效"];
  const cardIn = E.out3(clamp(lp / 0.3));
  const stageBeat = beatPulse(t, 5);
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, pal, { bokeh: 1, fence: 0.4, b });
          // left column: visual capability label
          htext(ctx, titles[tier][0], 120, 230, { font: F.title, size: 112, color: "#F6F3FF", progress: clamp(lp / 0.25), pop: true, b, seed: tier });
          htext(ctx, titles[tier][1], 124, 330, { font: F.bold, size: 42, color: PINK2, progress: clamp((lp - 0.1) / 0.4), b, seed: tier + 9 });
          // visual capability stamps
          for (let i = 0; i < 4; i++) {
            const on = i === tier;
            box(ctx, 124 + i * 116, 400, 96, 66, { color: on ? YEL : "#6F69B8", width: on ? 4 : 2.4, b, seed: i, fill: on ? "rgba(255,210,122,0.18)" : undefined });
            htext(ctx, chapters[i], 172 + i * 116, 434, { font: F.bold, size: 30, color: on ? YEL : "#8C86D0", align: "center", b });
          }
          if (tier === 0) {
            codeCard(ctx, F, 120, 540, 640, [
              { s: '<Column glass={{ style: "regular" }}>', c: "#E9E6FF" },
              { s: "  <Row><Text>辉光 glow</Text></Row>", c: "#E9E6FF" },
              { s: "<Img effects={[", c: MINT },
              { s: "  hue({ degrees: hue * 200 }),", c: PINK2 },
              { s: "  glowOn && glow(), blur({ radius }) ]} />", c: PINK2 },
            ], clamp(lp / 1.6), b, { size: 24, title: "StageUI.tsx" });
          } else if (tier === 1) {
            codeCard(ctx, F, 120, 540, 640, [
              { s: "ctx.bezierCurveTo(cp1x, cp1y, …)", c: "#E9E6FF" },
              { s: "<Path d={guitar} trim={[0, p]} />", c: MINT },
              { s: "<Lottie animationData={json} />", c: "#E9E6FF" },
            ], clamp(lp / 1.4), b, { size: 24, title: "GuitarDraw.tsx" });
            // live Canvas2D guitar line-art drawn stroke by stroke
            const p = clamp(lp / 2.4);
            ctx.save();
            ctx.translate(1000, 300);
            ctx.scale(1.25, 1.25);
            const strs = 6;
            for (let s = 0; s < strs; s++) {
              const yy = 134 + s * 6.4;
              stroke(ctx, [[150, yy], [706, yy - 6 + s * 2.4]], { color: "#E9E6FF", width: 1.4, b, seed: s, amp: 0.6, passes: 1, progress: clamp(p * 2 - 0.6 - s * 0.05) });
            }
            for (let k = 0; k < 7; k++) star(ctx, 120 + k * 90, 330 + Math.sin(k + t * 3) * 14, 16 + (k % 3) * 6, { color: k % 2 ? PINK : YEL, width: 2.5, b, seed: k, progress: clamp(p * 3 - 1 - k * 0.1), fill: k % 2 ? "rgba(255,126,179,0.35)" : undefined });
            ctx.restore();
          } else {
            codeCard(ctx, F, 120, 540, 700, [
              { s: "const bg = shader((pos, ctx) => {", c: MINT },
              { s: "  const uv = pos.sub(ctx.size.mul(0.5));", c: "#E9E6FF" },
              { s: "  const r = length(uv.div(ctx.size.y));", c: "#E9E6FF" },
              { s: "  return vec4(mix(pink, mint, m), 1.0);", c: PINK2 },
              { s: "}); // → GPU shader, runs natively", c: GREY },
            ], clamp(lp / 1.8), b, { size: 24, title: "stage-light.ts" });
          }
        }}
      />
      {tier === 0 ? <Tier0 R={R} t={t} lp={lp} beatN={beatN} cardIn={cardIn} /> : null}
      {tier === 1 ? (
        <Box absolute left={1000} top={300} width={900} height={400} scale={1.25} transformOrigin={[0, 0]}>
          <Path width={900} height={400} d={GUITAR_BODY} trim={[0, clamp(lp / 1.3)]} stroke={MINT} strokeWidth={5} effects={[fx.glow({ radius: 12, intensity: 0.8, threshold: 0.2, color: MINT })]} />
          <Path absolute left={0} top={0} width={900} height={400} d={GUITAR_NECK} trim={[0, clamp((lp - 0.6) / 1.0)]} stroke="#F4F1FF" strokeWidth={4} />
        </Box>
      ) : null}
      {tier === 2 ? (
        <Box absolute left={900} top={180} width={900} height={620} radius={24} clip opacity={cardIn} border={{ width: 2, color: "rgba(255,255,255,0.45)" }}>
          <ShaderFill
            fill
            shader={shader((pos, ctx) => {
              const sz = ctx.size;
              const uv = pos.sub(sz.mul(0.5)).div(sz.y);
              const r = length(uv);
              const a = atan2(uv.y, uv.x);
              const rings = sin(r * 38.0 - lt * 6.0 + sin(a * 6.0) * 1.4);
              const petals = cos(a * 5.0 + lt * 1.5);
              const m = smoothstep(0.0, 0.12, rings * 0.5 + petals * 0.35);
              const pink = vec3(1.0, 0.55, 0.75);
              const mint = vec3(0.5, 0.95, 0.85);
              const night = vec3(0.04, 0.03, 0.14);
              const tint = mix(pink, mint, 0.5 + 0.5 * sin(a * 3.0 + lt));
              const col = mix(night, tint, m * smoothstep(0.75, 0.05, r));
              return vec4(col.add(stageBeat * 0.18), 1.0);
            })}
          />
        </Box>
      ) : null}
      {tier === 2 ? <Char src={R.I.face} x={1690} y={800} h={420} look="rim" alpha={cardIn} /> : null}
    </AbsoluteFill>
  );
}

function Tier0({ R, t, lp, beatN, cardIn }: { R: Res; t: number; lp: number; beatN: number; cardIn: number }) {
  // Pure layout primitives wired to real GPU effects on the picture next to them:
  // what you see the controls do is exactly what the image does.
  const glowOn = lp >= BEAT * 2; // flips on at beat 2
  const glowProg = E.out3(clamp((lp - BEAT * 2) / 0.18));
  const hueV = E.io3(inv(BEAT, BEAT * 3.5, lp)) * (1 - E.io3(inv(BEAT * 4, BEAT * 6, lp))); // hue slider: out and back
  const blurV = E.io3(inv(BEAT * 5, BEAT * 7.4, lp)); // blur slider rises at the end
  const done = clamp(lp / (BEAT * 8));
  const deg = Math.round(hueV * 200);
  const blurR = blurV * 16;
  const fxList: any[] = [fx.hue({ degrees: deg })];
  if (glowOn) fxList.push(fx.glow({ radius: 20, intensity: 0.55, threshold: 0.82, color: "#FFD6EC" }));
  if (blurR > 0.3) fxList.push(fx.blur({ radius: blurR }));
  const sliderBar = (val: number, col: string) => {
    const f = clamp(val);
    return (
      <Box height={22} justify="center">
        <Box height={8} radius={4} background="rgba(255,255,255,0.18)" clip>
          <Box width={`${(f * 100).toFixed(2)}%`} height={8} radius={4} background={col} />
        </Box>
        <Box
          absolute
          top={2}
          left={`${(f * 94).toFixed(2)}%`}
          width={22}
          height={18}
          radius={9}
          background="#ffffff"
          shadow={{ x: 0, y: 2, blur: 6, color: "rgba(0,0,0,0.35)" }}
        />
      </Box>
    );
  };
  const row = (label: string, value: string, color: string, ctl: any) => (
    <Column gap={10}>
      <Row align="center">
        <Text fontSize={28} bold color="#FFFFFF" font={R.F.bold}>{label}</Text>
        <Spacer />
        <Text fontSize={28} bold color={color} font={R.F.mono}>{value}</Text>
      </Row>
      {ctl}
    </Column>
  );
  return (
    <AbsoluteFill>
      <Char src={R.I.face} x={1130} y={560} h={860} look="color" extra={fxList} />
      <Column absolute left={1430} top={250 + (1 - cardIn) * 80} width={440} padding={30} gap={22} radius={30}
        glass={{ style: "regular", tint: "rgba(120,110,255,0.22)", clarity: 0.5 }} opacity={cardIn}
        border={{ width: 1.5, color: "rgba(255,255,255,0.55)" }}>
        <Row align="center">
          <Text fontSize={28} bold color="#FFFFFF" font={R.F.bold}>辉光 glow</Text>
          <Spacer />
          <Box width={52} height={28} radius={14} background={interpolateColors(glowProg, [0, 1], ["rgba(255,255,255,0.22)", PINK2])} flexShrink={0}>
            <Box absolute top={3} left={3 + glowProg * 24} width={22} height={22} radius={11} background="#ffffff" shadow={{ x: 0, y: 1, blur: 4, color: "rgba(0,0,0,0.3)" }} />
          </Box>
        </Row>
        {row("色相 hue", `+${deg}°`, PINK2, sliderBar(hueV, PINK2))}
        {row("模糊 blur", `${blurR.toFixed(0)}px`, MINT, sliderBar(blurV, MINT))}
        {row("导出 export", `${Math.round(done * 100)}%`, YEL, (
          <Box height={8} radius={4} background="rgba(255,255,255,0.18)" clip>
            <Box width={`${(done * 100).toFixed(2)}%`} height={8} radius={4} background={YEL} />
          </Box>
        ))}
        <Row gap={12} align="center">
          <Box padding={[4, 12]} radius={999} background="rgba(255,255,255,0.16)" flexShrink={0}>
            <Text fontSize={14} bold color="#FFFFFF">LIVE</Text>
          </Box>
          <Spacer />
          <Box padding={[10, 18]} radius={12} background="#3b82f6" flexShrink={0}>
            <Text fontSize={16} bold color="#FFFFFF">Export MP4</Text>
          </Box>
        </Row>
      </Column>
    </AbsoluteFill>
  );
}

// ================================================================== 7. EFFECTS (40.09 – 47.50)
const FX_LIST: { n: string; cat: string; f: (t: number, p: number) => any[] }[] = [
  { n: "glow", cat: "Blur & Shadow", f: () => [fx.glow({ radius: 26, intensity: 1.6, threshold: 0.4, color: "#FF9EC4" })] },
  { n: "duotone", cat: "Color", f: () => [fx.duotone({ dark: "#1B1150", light: "#7FF0D8" })] },
  { n: "halftone", cat: "Stylize", f: () => [fx.halftone({ dotSize: 12, inkColor: "#1B1150", paperColor: "#FFE6F1" })] },
  { n: "chromaticAberration", cat: "Distort", f: () => [fx.chromaticAberration({ intensity: 26 })] },
  { n: "glitch", cat: "Distort", f: (t) => [fx.glitch({ intensity: 0.9, seed: Math.floor(t * 12) })] },
  { n: "pixelate", cat: "Stylize", f: () => [fx.pixelate({ blockSize: 18 })] },
  { n: "thermalVision", cat: "Color", f: () => [fx.thermalVision({ amount: 1 })] },
  { n: "lut · cyberpunk", cat: "Color", f: () => [fx.lut({ preset: "cyberpunk", intensity: 1 })] },
  { n: "wave", cat: "Distort", f: (t) => [fx.wave({ amplitude: 22, wavelength: 120, phase: t * 8 })] },
  { n: "fisheye", cat: "Distort", f: () => [fx.fisheye({ strength: 0.9 })] },
  { n: "filmBurn", cat: "Reveal", f: (_t, p) => [fx.filmBurn({ progress: 0.05 + p * 0.35 })] },
  { n: "shine", cat: "Stylize", f: (_t, p) => [fx.shine({ progress: p, width: 0.2, intensity: 1.2 })] },
  { n: "emboss", cat: "Stylize", f: () => [fx.emboss({ depth: 3, strength: 3 })] },
  { n: "zoomBlur", cat: "Blur & Shadow", f: () => [fx.zoomBlur({ strength: 0.3 })] },
  { n: "sphere", cat: "Distort", f: (t) => [fx.sphere({ radius: 0.9, rotation: t * 90 })] },
  { n: "tile", cat: "Transform", f: () => [fx.tile({ columns: 3, rows: 3 })] },
  { n: "mirror", cat: "Transform", f: () => [fx.mirror({ horizontal: true })] },
  { n: "liquidContours", cat: "Generate", f: (t) => [fx.liquidContours({ time: t, opacity: 0.6, colorA: "#FF7EB3", colorB: "#7FF0D8" })] },
  { n: "tear", cat: "Reveal", f: (_t, p) => [fx.tear({ progress: 0.2 + p * 0.5, edgeColor: "#FFFFFF" })] },
  { n: "× 77  chained", cat: "ALL", f: () => [fx.halftone({ dotSize: 9, preserveColor: true }), fx.chromaticAberration({ intensity: 12 }), fx.hue({ degrees: 40 }), fx.vignette({ amount: 0.55 })] },
];

export function EffectsScene({ R, from }: SP) {
  const { t } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const start = barT(27);
  const idx = Math.max(0, Math.min(FX_LIST.length - 1, Math.floor((t - start) / BEAT)));
  const bp = clamp((t - start - idx * BEAT) / BEAT);
  const cur = FX_LIST[idx];
  const num = idx === FX_LIST.length - 1 ? 77 : idx + 1;
  const pulse = beatPulse(t, 8);
  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, idx % 2 ? PAL.magenta : PAL.blue, { bokeh: 1, fence: 0.35, b, drift: 3 });
          burst(ctx, W / 2, H / 2, 420, 1300, 60, `rgba(255,255,255,${0.06 + pulse * 0.1})`, idx, b);
          htext(ctx, "视觉特效", 110, 150, { font: F.title, size: 84, color: "#F6F3FF", b, seed: 1 });
          htext(ctx, "77 种内置特效 · 随心叠加", 114, 226, { font: F.bold, size: 36, color: PINK2, b, seed: 2 });
          // scrolling list of names on the left
          for (let i = Math.max(0, idx - 5); i <= idx; i++) {
            const y = 760 - (idx - i) * 62 - bp * 0;
            const a = i === idx ? 1 : 0.75 - (idx - i) * 0.1;
            htext(ctx, FX_LIST[i].n, 114, y, { font: F.sub, size: i === idx ? 46 : 32, color: i === idx ? "#FFFFFF" : "#BDB6F5", alpha: a, b, seed: i, progress: i === idx ? clamp(bp * 4) : 1 });
          }
          // counter on the right
          htext(ctx, "Nº", 1500, 300, { font: F.sub, size: 48, color: GREY, b });
          htext(ctx, String(num).padStart(2, "0"), 1590, 300, { font: F.title, size: 150, color: YEL, b, seed: idx, pop: true, progress: 1 });
          htext(ctx, "/ 77", 1600, 410, { font: F.title, size: 60, color: "#F4F1FF", b });
          htext(ctx, cur.cat, 1500, 500, { font: F.sub, size: 40, color: MINT, b, seed: idx + 3 });
          htext(ctx, "effects={[ … ]}", 1500, 800, { font: F.mono, size: 30, color: GREY, b });
        }}
      />
      <Box absolute left={W / 2 - 330} top={140} width={660} height={800} radius={20} clip
        scale={1 + pulse * 0.04} border={{ width: 3, color: "rgba(255,255,255,0.7)" }} background="#16124A"
        effects={cur.f(t, bp)}>
        <Img src={R.I.face} width={660} height={800} fit="cover" />
      </Box>
    </AbsoluteFill>
  );
}

// ================================================================== 8. MOTION (47.50 – 53.43)
// Three panels, each explaining one layer of the motion system in plain words.
const SPRING_N = 45; // frames plotted (1.5 s)

export function MotionScene({ R, from }: SP) {
  const { t } = useClock(from);
  const b = boil(t);
  const F = R.F;
  const s0 = barT(32);
  const k = Math.max(0, Math.floor((t - s0) / (BEAT * 4)));
  const lb = t - (s0 + k * BEAT * 4); // time inside the current bar (re-triggers every bar)
  // ② morph: every consecutive step shares glyphs so characters glide smoothly without awkward crossfade collisions
  const morphSteps = [
    { text: "TSX", size: 108, color: "#FFFFFF" },
    { text: "TSX → 影色舞", size: 68, color: "#FFC2DB" },
    { text: "影色舞", size: 112, color: "#FFFFFF" },
    { text: "舞色影", size: 112, color: "#FFD27A" },
    { text: "影·色·舞", size: 96, color: "#7FF0D8" },
    { text: "影色舞.mp4", size: 74, color: "#FFFFFF" },
  ];
  const wi = Math.max(0, Math.min(morphSteps.length - 1, Math.floor((t - s0 - 0.7) / (BEAT * 2))));
  const curMorph = morphSteps[wi];
  const sinceChange = t - (s0 + 0.7 + wi * BEAT * 2);
  const intro = clamp((t - s0) / 0.9);
  const panelsIn = clamp((t - s0 - 0.7) / 0.35);

  // ① frame math: value = spring(frame) — the whole curve is a pure function of the frame number
  const SPR = { fps: FPS, mass: 1, stiffness: 140, damping: 6 };
  const curve = Array.from({ length: SPRING_N + 1 }, (_, i) => spring({ frame: i, ...SPR }));
  const pf = clamp(lb * FPS, 0, SPRING_N);
  const v = spring({ frame: pf, ...SPR });

  // ③ imperative timeline: one bar of choreography, seeked to the playhead every frame
  const seekMs = lb * 1000;
  const barMs = BEAT * 4 * 1000;
  const segs = [
    { n: "滑入", a: 0, d: 300 },
    { n: "起跳", a: 370, d: 370 },
    { n: "歪头", a: 740, d: 370 },
    { n: "滑出", a: 1110, d: 300 },
  ];

  return (
    <AbsoluteFill>
      <Canvas
        fill
        mode="2d"
        draw={(ctx: Ctx) => {
          drawBG(ctx, t, PAL.magenta, { bokeh: 1, fence: 0.45, floor: 0.5, b });
          chapter(ctx, F, "舞", "M O T I O N", intro, b);
          if (panelsIn <= 0) return;
          const P = E.out2(panelsIn);
          const heads = [
            ["① 物理弹性", "弹簧曲线算位置，起跳落地自然带感"],
            ["② 丝滑变形", "只改文字内容，流畅过渡自动搞定"],
            ["③ 精准卡点", "按毫秒编排动作，每个节拍分毫不差"],
          ];
          for (let i = 0; i < 3; i++) {
            const x = 110 + i * 590;
            box(ctx, x, 230, 520, 560, { color: "#F4F1FF", width: 3, b, seed: i * 5, progress: P, fill: "rgba(14,6,30,0.55)" });
            htext(ctx, heads[i][0], x + 260, 282, { font: F.bold, size: 40, color: [PINK2, YEL, MINT][i], align: "center", b, progress: panelsIn, seed: i });
            htext(ctx, heads[i][1], x + 260, 332, { font: F.body, size: 24, color: "#D9D3FF", align: "center", b, progress: panelsIn, seed: i + 7 });
          }

          // ---- ① spring curve with a playhead, driving the guitar's position
          const gx = 160, gy = 385, gw = 420, gh = 210;
          const yOf = (val: number) => gy + gh - (val / 1.6) * gh;
          line(ctx, gx, gy + gh, gx + gw + 10, gy + gh, { color: "#B9B2F0", width: 2, b, seed: 1, passes: 1 });
          line(ctx, gx, gy + gh, gx, gy - 6, { color: "#B9B2F0", width: 2, b, seed: 2, passes: 1 });
          ctx.save();
          ctx.setLineDash([8, 8]);
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx, yOf(1));
          ctx.lineTo(gx + gw, yOf(1));
          ctx.stroke();
          ctx.restore();
          htext(ctx, "1", gx - 18, yOf(1), { font: F.mono, size: 18, color: GREY, b });
          htext(ctx, "帧 →", gx + gw - 40, gy + gh + 22, { font: F.body, size: 18, color: GREY, b });
          ctx.save();
          ctx.strokeStyle = "rgba(255,158,196,0.35)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          curve.forEach((cv, i) => {
            const px = gx + (i / SPRING_N) * gw, py = yOf(cv);
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          });
          ctx.stroke();
          // the part already played, bright
          ctx.strokeStyle = PINK;
          ctx.lineWidth = 4.5;
          ctx.shadowColor = PINK;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          const upto = Math.floor(pf);
          for (let i = 0; i <= upto; i++) {
            const px = gx + (i / SPRING_N) * gw, py = yOf(curve[i]);
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.lineTo(gx + (pf / SPRING_N) * gw, yOf(v));
          ctx.stroke();
          ctx.restore();
          const hx = gx + (pf / SPRING_N) * gw;
          line(ctx, hx, gy - 4, hx, gy + gh, { color: "#FFFFFF", width: 2, b, seed: 9, passes: 1, alpha: 0.6 });
          ctx.save();
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(hx, yOf(v), 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          htext(ctx, `frame ${String(Math.round(pf)).padStart(2, "0")}  →  ${v.toFixed(2)}`, gx + 14, gy + 8, { font: F.mono, size: 22, color: "#FFFFFF", b });
          // guitar slides to the value (overshoot is visible as the bounce)
          const rail0 = 230, rail1 = 420;
          line(ctx, rail0 - 40, 705, rail1 + 80, 705, { color: "rgba(255,255,255,0.25)", width: 2, b, seed: 4, passes: 1 });
          img(ctx, R.I.guitar, lerp(rail0, rail1, v) + 20, 690, 96, { rot: -0.08 * (v - 1) * 4 });
          htext(ctx, "spring({ frame, stiffness: 140, damping: 6 })", 370, 760, { font: F.mono, size: 17, color: GREY, align: "center", b });

          // ---- ② code hint
          htext(ctx, "contentTransition={{ morph: true }}", 960, 760, { font: F.mono, size: 19, color: GREY, align: "center", b });
          // the only thing the author changes: the string literal
          const lit = `<Text>{"${curMorph.text}"}</Text>`;
          const flash = clamp(1 - sinceChange / 0.4);
          if (flash > 0) marker(ctx, 960 - measure(ctx, lit, F.mono, 24) / 2 - 8, 662, measure(ctx, lit, F.mono, 24) + 16, 34, PINK, 1, wi, 0.35 * flash);
          htext(ctx, lit, 960, 680, { font: F.mono, size: 24, color: "#FFFFFF", align: "center", b });

          // ---- ③ timeline track with labelled tweens + playhead
          const tx = 1330, tw = 440, ty = 660;
          segs.forEach((sg, i) => {
            const x0 = tx + (sg.a / barMs) * tw, x1 = tx + ((sg.a + sg.d) / barMs) * tw;
            const active = seekMs >= sg.a && seekMs < sg.a + sg.d + 60;
            box(ctx, x0, ty, x1 - x0 - 6, 34, { color: active ? MINT : "#8E86C8", width: active ? 3 : 2, b, seed: 30 + i, passes: 1, amp: 1, fill: active ? "rgba(127,240,216,0.35)" : "rgba(255,255,255,0.06)" });
            htext(ctx, sg.n, (x0 + x1) / 2 - 3, ty + 58, { font: F.body, size: 20, color: active ? MINT : "#B9B2F0", align: "center", b, seed: i });
          });
          const phx = tx + clamp(seekMs / barMs) * tw;
          line(ctx, phx, ty - 14, phx, ty + 46, { color: "#FFFFFF", width: 3, b, seed: 40, passes: 1 });
          htext(ctx, `seek ${String(Math.round(seekMs)).padStart(4, "0")} ms`, 1550, 632, { font: F.mono, size: 20, color: "#FFFFFF", align: "center", b });
          htext(ctx, "tl.tween({ from, to }, { atMs })", 1550, 760, { font: F.mono, size: 19, color: GREY, align: "center", b });
        }}
      />
      {panelsIn > 0 ? (
        <AbsoluteFill opacity={panelsIn}>
          {/* ② Keynote-style per-glyph morph: only the text changes, the transition is automatic */}
          <Column absolute left={700} top={380} width={520} height={260} align="center" justify="center">
            <Text key="morph" font={F.title} fontSize={curMorph.size} color={curMorph.color} contentTransition={{ morph: true, animation: { spring: { durationMs: 420, bounce: 0.14 }, oklab: true } }}>{curMorph.text}</Text>
          </Column>
          {/* ③ GSAP-like imperative timeline, seeked to the bar position every frame */}
          <Box absolute left={1460} top={430} width={180} height={180} radius={26} clip border={{ width: 3, color: MINT }}
            motion={(el) => {
              const tl = el.timeline("bar", { paused: true, seekMs });
              const inX = tl.tween({ from: -170, to: 0, durationMs: 300, ease: "easeOut" }, { atMs: 0 });
              const up = tl.tween({ from: 0, to: -70, durationMs: 170, ease: "easeOut" }, { atMs: 370 });
              const down = tl.tween({ from: 0, to: 70, durationMs: 200, ease: "bounce" }, { atMs: 540 });
              const tiltA = tl.tween({ from: 0, to: -22, durationMs: 150, ease: "easeOut" }, { atMs: 740 });
              const tiltB = tl.tween({ from: 0, to: 22, durationMs: 220, ease: "easeInOut" }, { atMs: 890 });
              const outX = tl.tween({ from: 0, to: 170, durationMs: 300, ease: "easeIn" }, { atMs: 1110 });
              const fade = tl.tween({ from: 1, to: 0, durationMs: 300, ease: "easeIn" }, { atMs: 1110 });
              const fadeIn = tl.tween({ from: 0, to: 1, durationMs: 200 }, { atMs: 0 });
              return { translateX: inX + outX, translateY: up + down, rotate: tiltA + tiltB, opacity: fade * fadeIn };
            }}>
            <Img src={R.I.face} width={180} height={180} fit="cover" />
          </Box>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
}
