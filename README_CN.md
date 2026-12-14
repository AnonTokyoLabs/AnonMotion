<div align="center">

# 🎸 AnonMotion

**以 TSX/TS 编写视频的原生 GPU 渲染引擎 —— 纯 Go 实现、零浏览器、零 Node.js**

[![Go](https://img.shields.io/badge/Go-Pure%20Go%20(CGO__ENABLED%3D0)-00ADD8?style=flat-square&logo=go&logoColor=white)](#快速上手)
[![GPU](https://img.shields.io/badge/GPU-Metal%20%7C%20D3D11%20%7C%20OpenGL%20%7C%20CPU-38bdf8?style=flat-square)](#核心特性一览)
[![TSX](https://img.shields.io/badge/Authoring-TypeScript%20%2F%20TSX-f472b6?style=flat-square)](#快速上手)
[![Effects](https://img.shields.io/badge/GPU%20Effects-77%20Built--in-a78bfa?style=flat-square)](#核心特性一览)

<p align="center">
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037004_rip/card_after_training.png" width="32%" alt="千早爱音 — 迷いながら" />
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037011_rip/card_after_training.png" width="32%" alt="千早爱音" />
  <img src="https://bestdori.com/assets/jp/characters/resourceset/res037008_rip/card_after_training.png" width="32%" alt="千早爱音" />
</p>

> *项目名源自 **《BanG Dream! It's MyGO!!!!!》** 的 **千早爱音（Anon）**。* 🎸

**[English](./README.md)** · **简体中文** · **[完整文档](./docs/README.md)**

</div>

---

## ✨ 什么是 AnonMotion？

**AnonMotion** 是一款面向 **TypeScript / TSX** 的**原生 GPU 编程式视频渲染引擎**。你可以像写前端组件一样用代码编排动画、动效片头、数据可视化与产品演示视频，却**完全不需要无头浏览器，也不需要 Node.js 运行时**。

在底层，AnonMotion 使用内置的 `esbuild` 直接在进程内编译 TSX 模块，通过隔离的纯 Go JavaScript 虚拟机在多核上并发求值，再直接调用系统原生 GPU（**Metal** / **Direct3D 11** / **OpenGL**，支持 CPU 回退）逐帧光栅化与编码。整个引擎可编译为**单个零 cgo（`CGO_ENABLED=0`）可执行文件**。

*项目名 **AnonMotion** 源自 **《BanG Dream! It's MyGO!!!!!》** 的 **千早爱音（Anon）**。*

---

## 🚀 核心优势：对比某基于无头浏览器的传统 TSX 视频框架

如果你曾使用过某款基于 **Node.js + 无头浏览器（Chromium）** 的知名 TSX 编程式视频框架，AnonMotion 既保留了令人舒适的声明式组件开发体验，又从架构底层彻底摆脱了浏览器渲染的沉重包袱：

| 对比维度 | AnonMotion（原生 GPU + 纯 Go） | 某基于无头浏览器 / Node.js 的传统 TSX 视频框架 |
|---|---|---|
| **运行时与依赖** | **单一纯 Go 可执行文件**（`CGO_ENABLED=0`），零 Node.js、零 Chromium、零 `node_modules` | 强依赖 Node.js、海量 npm 依赖及 300MB+ 的无头 Chromium 二进制文件 |
| **渲染架构** | **原生 GPU 直出**（Metal / Direct3D 11 / OpenGL），帧数据直通编码管线 | 启动多个浏览器标签页做 DOM/CSS 排版，再通过 CDP 截图回传像素，IPC 序列化开销高 |
| **冷启动与预览体验** | **毫秒级启动**；自带原生桌面 GPU Studio，支持 250ms 自动热重载 | 启动打包开发服务器 + 拉起浏览器实例，启动慢、内存占用高 |
| **多核吞吐与渲染速度** | **Pass-1 音频剪枝**（纯视觉子树自动跳过）+ 多核 JS 预取线程池直供 GPU/编码器（1080p 像素/矢量管线可达 **200+ fps**） | 多开浏览器进程争抢 CPU 与内存，长视频或高帧率导出耗时陡增 |
| **硬件视频编码** | 自动探测本机 **NVENC / QSV / AMF / VideoToolbox** 硬编，支持零拷贝 BGRA 管道直连 FFmpeg | 通常依赖 CPU 软编，或需要繁琐的浏览器 GPU Flag 与编码调优 |
| **GPU 着色器与特效** | 支持直接用 **纯 TypeScript 编写原生 GPU 着色器**（`@anonmotion/shader`），内置 **77 种可组合 GPU 特效**、Liquid Glass 液态玻璃折射与 CRT 显像管仿真 | 依赖浏览器 WebGL / CSS Filter，在 CI 或无头环境下极易遇到驱动兼容与沙箱限制 |
| **动画表达能力** | **三层动画体系**：无状态帧函数 + Oklab 感知色插值、Keynote 风格文字 Morph 与 Magic Move 跨场景飞跃、类 GSAP 命令式时间轴 | 以逐帧插值和 CSS 变换为主 |
| **内置音频合成** | 原生 **48kHz 立体声程序化音频合成器**（鼓点、和弦、弹拨、音效、WAV 拟音混音、纯 Go FFT 频谱分析），与 JSON/TS 节拍表单一数据源同步 | 依赖外部预制音频文件或浏览器 Web Audio 变通方案 |
| **云端 / CI 部署** | 极简容器丢入单文件即可跑，无需配置 Xvfb、Chromium 沙箱或 `/dev/shm` | Docker 镜像庞大，容器内浏览器崩溃与字体/GPU 适配成本高 |
| **迁移成本** | 除标准 `@anonmotion/*` 模块外，内置主流 TSX 视频生态的兼容模块别名，平滑上手 | 深度绑定浏览器 DOM 与 Node 生态 |

---

## 🎨 核心特性一览

### 1. 五层视觉原语，按需取用
- **Tier 0 · 原生 UI 与液态玻璃**：`Column`、`Row`、`Box`、`Text`、`Image`/`Img`（JPG/PNG/WebP）、基础 HTML 标签（`div`、`span`、`p`、`h1`–`h6`、`img`）、`style={{ ... }}` 样式对象与 CSS 命名颜色、自定义本地/远程/Google 字体、毛玻璃与液态玻璃（`glass` / `backdropBlur`），以及真实可动画的原生控件（`Switch`、`Slider`、`Progress`、`Badge`、`Button`）。
- **Tier 1 · 矢量图形与 HTML5 Canvas 2D**：高兼容度的 `<Canvas mode="2d">`（`save`/`restore`、贝塞尔曲线、线性/径向/锥形渐变、`clip`、`measureText`、9 参数 `drawImage`、`Path2D`、`createVirtualCanvas`）、GPU SVG 路径修剪（`<Path d trim />`）、纯 TS Lottie 矢量播放（`<Lottie>`）以及 2D 镜头（`<Camera>`）。
- **Tier 2 · 整数像素艺术与 CRT 仿真**：`<PixelCanvas>` 支持最近邻整数倍放大、1-bit 中日韩/Unicode 像素字形栅格化（`rasterizeGlyph`），以及原生 GPU CRT 曲面畸变、扫描线、荧光辉光与消磁特效。
- **Tier 3 · 纯 TypeScript 编写 GPU 着色器**：通过 `@anonmotion/shader` 中的 `shader` / `shader.color` / `shader.layer` / `shader.distort` 与 `"use gpu"` 辅助函数直接用 TypeScript 编写片段与后处理着色器（支持闭包自动提取 uniform 与图片插槽），在 Go 端原生编译为跨平台 GPU Kage 着色器，可配合 `<ShaderFill>`、`<PixelCanvas>` 或 `effects={[...]}` 使用。
- **Tier 4 · 77 种可链式组合的 GPU 特效**：通过 `effects={[...]}` 一键叠加 **色彩（Color）、模糊与阴影（Blur & Shadow）、转场揭示（Reveal）、扭曲（Distort）、风格化（Stylize）、程序化生成（Generate）、空间变换（Transform）** 七大类共 77 种 GPU 特效（如 `glow`、`shine`、`vignette`、`chromaticAberration`、`glitch`、`halftone`、`filmBurn`、`duotone`、`thermalVision`、`liquidContours`、`rainFall`、`lightning`、`pixelate`、`fisheye` 等），按需编译并全局缓存。

### 2. 三层动效系统
1. **无状态帧数学**：`useFrame()`、`interpolate()`、感知均匀的 Oklab 色彩插值 `interpolateColors()`、物理弹簧 `spring()` / `springIn()`、抽帧动画 `stepFrame()`（模拟 12fps / 8fps 手绘赛璐璐与像素节奏）以及 `<Trail>` / `<CameraMotionBlur>` 运动模糊。
2. **声明式过渡动画**：Keynote 风格逐字形变 `contentTransition={{ morph: true }}`、数字滚动计数器（`numeric: true`）、Magic Move 共享元素飞跃（`transition={{ match, fly: true }}`）以及 `<TransitionSeries>` 场景转场（`fade`、`slide`、`wipe`、`flip`、`clockWipe`）。
3. **命令式时间轴**：通过 `motion={(el) => ...}` 编写类 GSAP 编排（`afterPreviousMs`、`withPreviousMs`、`atLabel`）、多段关键帧 `el.keyframes()` 与 Oklab 颜色动画 `el.animateColor()`。

### 3. 音频合成、字幕与多媒体工具
- 在 `setup(assets)` 中通过 `assets.track()` 直接用代码合成配乐与音效（`kick`、`snare`、`note`、`chord`、`pluck`、`whoosh`、`pop`、`sparkle`、混合真实 WAV 采样 `sample()` 以及静音切口 `mute()`）。
- `@anonmotion/media-utils` 内置纯 Go FFT 频谱分析 `visualizeAudio` 与波形 `visualizeAudioWaveform`。
- `@anonmotion/captions` 支持 SRT/VTT 字幕解析与逐词卡拉 OK / 短视频字幕分页。
- `@anonmotion/gif` 支持逐帧精确同步的 GIF / 动图 WebP 播放。

### 4. 原生 GPU Studio 与可嵌入 Go 播放器
- **AnonMotion Studio（`anonmotion preview`）**：原生桌面 GPU 实时预览窗口，支持 250ms 自动热重载、48kHz 音画同步、变速与倒放（`-10×..10×`）、`[in, out]` 区间循环裁剪以及多合成切换。
- **可嵌入原生播放器（`github.com/AnonTokyoLabs/AnonMotion/player`）**：可将 TSX 视频合成直接嵌入任意原生 Go 桌面应用中实时播放，提供完整的 `PlayerRef` 命令式控制（`Play`、`Pause`、`SeekTo`、`SetInputProps`、`SetPlaybackRate`、`SetInOutFrames`、`AddEventListener`）。

---

## ⚡ 快速上手

### 环境要求
- **Go 1.27+**（纯 Go 编译，`CGO_ENABLED=0`）
- **FFmpeg**（*可选：用于 `-ffmpeg` 硬件加速编码以及 `.gif` / `.webp` / `.mp3` 导出；系统编码器、`.wav` 与 PNG 静帧/序列开箱即用*）

### 安装与运行

```bash
# 安装单个纯 Go 可执行文件（零 cgo、零 Node.js、零浏览器）
CGO_ENABLED=0 go install ./cmd/anonmotion

# 创建模块化多文件视频工程脚手架
anonmotion init my-film

# 打开原生 GPU Studio 实时预览（带音频与热重载）
anonmotion preview my-film/src/index.tsx

# 导出单帧静图用于快速核验构图
anonmotion still -frame 45 -o hero.png my-film/src/index.tsx

# 导出 1080p MP4 视频（可加 -ffmpeg 启用硬件加速编码）
anonmotion render -o out.mp4 my-film/src/index.tsx
```

> **Windows PowerShell 示例**：
> ```powershell
> $env:CGO_ENABLED = "0"
> go install ./cmd/anonmotion
> anonmotion preview examples/promo.tsx
> ```

### 最小 TSX 视频合成示例

```tsx
import {
  AbsoluteFill,
  Column,
  Composition,
  Easing,
  Text,
  audio,
  interpolate,
  interpolateColors,
  spring,
  useAssets,
  useFrame,
  type SoundHandle,
} from "anonmotion";
import { glow, vignette } from "@anonmotion/effects";

function AnonTokyoIntro({ title }: { title: string }) {
  const f = useFrame();
  const res = useAssets<{ chime: SoundHandle }>();
  audio(res.chime, { volume: 0.85 });

  const pop = spring({ preset: "bouncy" });
  const subAlpha = interpolate(f.exact, [12, 26], [0, 1], {
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}>
      <Column fill align="center" justify="center" gap={16}>
        <Text
          fontSize={88}
          bold
          scale={0.7 + 0.3 * pop}
          color={interpolateColors(f.exact, [20, 48], ["#f8fafc", "#f472b6"], { oklab: true })}
          effects={[glow({ radius: 18, intensity: 0.45, threshold: 0.5, color: "#f472b6" })]}
        >
          {title}
        </Text>
        <Text fontSize={24} color="#94a3b8" opacity={subAlpha}>
          纯 Go · 原生 GPU · 零浏览器
        </Text>
      </Column>
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="anon-tokyo-intro"
    component={AnonTokyoIntro}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={120}
    scale={2}
    dark
    background="#0b1120"
    defaultProps={{ title: "ANON TOKYO" }}
    setup={(assets) => ({
      chime: assets.pluck({ freq: 523.25, duration: 0.5, gain: 0.25 }),
    })}
  />
);
```

---

## 🛠️ 命令行（CLI）速查

```text
anonmotion render    [flags] <entry.tsx>   导出视频（.mp4/.mov/.webm/.gif/.webp/.wav/.mp3）或 PNG 序列（frames/%04d.png）
anonmotion still     [flags] <entry.tsx>   渲染指定单帧为 PNG 图片
anonmotion preview   [flags] <entry.tsx>   启动原生 GPU Studio 预览窗口（支持热重载）
anonmotion list      <entry.tsx>           列出单合成或多合成入口文件中的所有合成
anonmotion stdlib                          查看所有内置标准库模块及别名
anonmotion init      <dir>                 初始化模块化 AnonMotion 视频项目
anonmotion doctor    [flags]               诊断 GPU/CPU 渲染器、FFmpeg、硬件编码器及磁盘缓存
anonmotion benchmark [flags] [entry.tsx]   压测渲染器/编码器/并发组合吞吐性能（支持内置场景或入口文件）
anonmotion clean     [flags]               清理远程资源/字体磁盘缓存及残留临时文件
```

**常用参数**：
- `-id <ID>`：从多合成入口文件（`<Composition />` / `<Folder>`）中选择指定合成
- `-props '<JSON>'`：在渲染或预览时动态覆盖 `defaultProps`
- `-frames <START-END|N>`：仅渲染指定帧区间（如 `-frames 60-180`）
- `-codec <h264|hevc|prores|prores4444|vp9>`：指定视频编码格式（`prores4444` / `.gif` / `.webp` 支持透明通道）
- `-renderer <auto|gpu|cpu>`：选择 GPU 或 CPU 渲染后端
- `-ffmpeg` / `-hwenc <auto|nvenc|qsv|amf|videotoolbox|none>`：启用异步 FFmpeg 管线与硬件编码自动探测
- `-in N` / `-out N` / `-rate F` / `-muted`：预览裁剪区间与倍速/倒放控制（支持负倍率倒放）

---

## 📦 内置标准库（`//go:embed`）

所有 TypeScript 标准库均直接内嵌在 Go 二进制中，执行 `anonmotion stdlib` 可查看完整列表：

| 模块名 | 功能说明 |
|---|---|
| `anonmotion` | 核心 Remotion 风格 API：`Composition`、`Still`、`Folder`、`Sequence`、`Series`、`Loop`、`Freeze`、`AbsoluteFill`、`Camera`、`Column`、`Row`、`Box`、`Spacer`、`Text`、`Img`、`Video`、`OffthreadVideo`、`Audio`、`AnimatedImage`、`useCurrentFrame`、`useFrame`、`useVideoConfig`、`useAssets`、`audio`、`random`、`staticFile`、`Easing`、`interpolate`、`interpolateColors`、`spring`、`measureSpring`、`stepFrame`、`makeTransform`（同时原生支持带类型提示的 HTML 标签 `div`、`span`、`p`、`h1`–`h6`、`img`） |
| `@anonmotion/canvas` | `<Canvas>`、`<PixelCanvas>`、HTML5 Canvas 2D 运行时、`Path2D`、`createVirtualCanvas`（基于扁平 `Float32Array` 指令缓冲） |
| `@anonmotion/shader` | `<ShaderFill>` 及纯 TypeScript 编写 GPU 着色器（`shader` / `shader.color` / `shader.layer` / `shader.distort`、`"use gpu"`、`comptime`），由 Go 原生编译 |
| `@anonmotion/effects` | 79 种可组合 GPU 特效，覆盖色彩、模糊阴影、转场揭示、扭曲、风格化、程序化生成与空间变换 |
| `@anonmotion/transitions` | `TransitionSeries`、`linearTiming`、`springTiming`、`fade`、`slide`、`wipe`、`flip`、`clockWipe` |
| `@anonmotion/shapes` & `@anonmotion/paths` | `<Path>`、SVG 几何生成器（`makeStar`、`makePie` 等）与路径测量/演进（`getLength`、`evolvePath` 等） |
| `@anonmotion/noise` & `@anonmotion/layout-utils` | 确定性 Simplex 噪声（`noise2D/3D/4D`）、`measureText`、`fitText`、`fillTextBox`、`rasterizeGlyph` |
| `@anonmotion/player` | 可嵌套在 TSX 合成中的 `<Player>` 预览组件 |
| `@anonmotion/lottie` & `@anonmotion/gif` | 基于 GPU Canvas 2D 的纯 TS Lottie 矢量播放器与逐帧同步 GIF/WebP 播放（`<Gif>`） |
| `@anonmotion/motion-blur` | 元素级运动残影 `<Trail>` 与局部快门运动模糊 `<CameraMotionBlur>` |
| `@anonmotion/media-utils` & `@anonmotion/captions` | 纯 Go FFT 频谱分析 `visualizeAudio`、波形绘制、SRT/VTT 解析与逐词卡拉 OK 字幕 |
| `@anonmotion/fonts` & `@anonmotion/google-fonts` | 本地/远程字体加载器（`loadFont`）与带缓存的 Google Fonts 加载器（`loadGoogleFont`） |
| `@anonmotion/three` | 硬件 GPU 3D & 2.5D 引擎（`<ThreeCanvas>`、`useThree`、Three.js 数学与场景图、PBR、阴影、GLTF/HDRI） |
| `@anonmotion/particles` | 声明式与确定性粒子系统（`<Particles>`、`simulateParticles`） |

---

## 🖥️ 在 Go 原生应用中嵌入实时 GPU 播放器

```go
eng, _ := engine.LoadFile("examples/promo.tsx", engine.Options{})
p := player.New(eng, player.Options{
    Controls: true,
    AutoPlay: true,
    Loop:     true,
})
defer p.Close()

// 在原生界面中实时更新 Props 或命令式控制播放进度：
_ = p.SetInputProps(map[string]any{"brand": "ANON TOKYO"})
p.SeekTo(30)
```

完整可运行的桌面端嵌入示例请参考 [`examples/player-demo/main.go`](examples/player-demo/main.go)（含实时 `SetInputProps`、裁剪开关与事件日志）。

---

## 🎬 内置示例项目

| 示例路径 | 内容亮点 | 运行命令 |
|---|---|---|
| [`examples/promo.tsx`](examples/promo.tsx) | 综合宣传片：Keynote 文字 Morph、时间轴编排、Oklab 变色、原生控件与 GPU 扫光/辉光 | `go run ./cmd/anonmotion preview examples/promo.tsx` |
| [`examples/effects-showcase.tsx`](examples/effects-showcase.tsx) | 七大类 GPU 特效可视化对比墙 | `go run ./cmd/anonmotion still -frame 45 -o out/effects.png examples/effects-showcase.tsx` |
| [`examples/project.tsx`](examples/project.tsx) | **15 种动态设计风格**大型工程示例（扁平矢量、线条艺术、等距视角、3D 光线步进、赛璐璐抖线、拼贴、流体、形变、包豪斯、合成波、极光玻璃、花字、回形针、8-bit 像素 CRT、科幻 HUD） | `go run ./cmd/anonmotion list examples/project.tsx` |
| [`examples/player-demo/main.go`](examples/player-demo/main.go) | 在自定义原生桌面应用中嵌入实时 GPU 播放器的完整示例 | `CGO_ENABLED=0 go run ./examples/player-demo` |

---

## 📚 完整文档

- **对外使用文档（[`docs/README.md`](docs/README.md)）**：[快速上手](docs/getting-started.md)、[合成与生命周期](docs/compositions.md)、[时间线与舞台](docs/timeline.md)、[动效与转场](docs/motion.md)、[音频合成与可视化](docs/audio.md)、[媒体与字体](docs/media.md)、[原生 UI / Canvas / 像素画布](docs/ui/README.md)、[GPU Shader 与 77 种特效](docs/shaders/README.md)、[渲染与硬件编码](docs/rendering.md)、[Studio 与播放器嵌入](docs/studio-and-player.md) 与 [CLI 参考](docs/cli.md)。
- **内部开发文档（[`docs/dev/README.md`](docs/dev/README.md)）**：面向贡献者与维护者的工程文档 —— [整体架构](docs/dev/architecture.md)、[Shader 编译器与特效扩展](docs/dev/shader-compiler.md)、[Canvas / 媒体 / 音频底层实现](docs/dev/canvas-and-media.md) 以及 [测试与标准库开发流程](docs/dev/testing-and-stdlib.md)。
- **Agent Skills（[`skills/`](skills/)）**：面向 AI 编程助手的 AnonMotion 视频开发技能包 —— [`anonmotion-usage`](skills/anonmotion-usage/SKILL.md)、[`anonmotion-visuals`](skills/anonmotion-visuals/SKILL.md)、[`anonmotion-motion`](skills/anonmotion-motion/SKILL.md)、[`anonmotion-shaders`](skills/anonmotion-shaders/SKILL.md) 与 [`anonmotion-audio`](skills/anonmotion-audio/SKILL.md)。

---

<div align="center">

*纯 Go · 原生 GPU · **AnonMotion*** 🎸

</div>
