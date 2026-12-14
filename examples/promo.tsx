import {
  Box,
  Column,
  Composition,
  AbsoluteFill,
  Row,
  Spacer,
  Still,
  Text,
  audio,
  createContext,
  useAssets,
  useContext,
  useFrame,
  useVideoConfig,
  type SoundHandle,
  interpolate,
  interpolateColors,
  spring,
  StaggeredMotion,
  AnimatedText,
  GradientTransition,
  Easing,
} from "anonmotion";
import { Path } from "@anonmotion/paths";
import { Particles, Spawner, Behavior } from "@anonmotion/particles";
import { TransitionSeries, linearTiming, slide, fade } from "@anonmotion/transitions";
import { glow, shine, vignette } from "@anonmotion/effects";

const DEFAULT_THEME = {
  ink: "#0b1120",
  cardBg: "#111827",
  muted: "#94a3b8",
  accent: "#22d3ee",
};

const PromoTheme = createContext(DEFAULT_THEME);

interface PromoProps {
  brand: string;
  tagline: string;
}

interface PromoAssets {
  pluckHigh: SoundHandle;
  pluckMid: SoundHandle;
  pluckLow: SoundHandle;
}

export function Promo(props: PromoProps) {
  const res = useAssets<PromoAssets>();
  return (
    <PromoTheme value={DEFAULT_THEME}>
      <AbsoluteFill effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}>
        <GradientTransition
          fill
          duration={180}
          gradients={[
            { type: "linear", angle: 160, colors: ["#071024", "#0d1b36"] },
            { type: "linear", angle: 135, colors: ["#09142c", "#0c2540"] },
            { type: "linear", angle: 180, colors: ["#081529", "#0d2b3b"] },
          ]}
        >
          <TransitionSeries>
            {/* Scene 1: Bouncy spring + Keynote-style Morph text transition */}
            <TransitionSeries.Sequence durationInFrames={75} name="title">
              <TitleScene brand={props.brand} tagline={props.tagline} sound={res.pluckHigh} />
            </TransitionSeries.Sequence>

            <TransitionSeries.Transition
              presentation={slide({ direction: "from-right" })}
              timing={linearTiming({ durationInFrames: 15, easing: Easing.inOut(Easing.cubic) })}
            />

            {/* Scene 2: MyGo Timeline + Oklab color + Native Widgets + GPU Shine */}
            <TransitionSeries.Sequence durationInFrames={80} name="widget-card">
              <WidgetCardScene sound={res.pluckMid} />
            </TransitionSeries.Sequence>

            <TransitionSeries.Transition
              presentation={fade()}
              timing={linearTiming({ durationInFrames: 10, easing: Easing.out(Easing.cubic) })}
            />

            {/* Scene 3: SVG Path.Trim + StaggeredMotion pills + GPU Glow */}
            <TransitionSeries.Sequence durationInFrames={50} name="outro">
              <OutroScene sound={res.pluckLow} />
            </TransitionSeries.Sequence>
          </TransitionSeries>
        </GradientTransition>
      </AbsoluteFill>
    </PromoTheme>
  );
}

export function PromoPoster(props: PromoProps) {
  return (
    <AbsoluteFill
      effects={[vignette({ amount: 0.35, radius: 0.55, softness: 0.65 })]}
      style={{ justifyContent: "center", alignItems: "center", gap: 18, backgroundColor: DEFAULT_THEME.ink }}
    >
      <Text
        fontSize={92}
        bold
        letterSpacing={-2.5}
        color="#38bdf8"
        effects={[glow({ radius: 18, intensity: 0.45, threshold: 0.55, color: "#38bdf8" })]}
      >
        {props.brand}
      </Text>
      <Text fontSize={26} color={DEFAULT_THEME.muted}>
        {props.tagline}
      </Text>
    </AbsoluteFill>
  );
}

const PROMO_DEFAULT_PROPS: PromoProps = {
  brand: "AnonMotion",
  tagline: "MyGo Native GPU Motion + MoeJS TSX",
};

export default () => (
  <>
    <Composition
      id="anonmotion-promo"
      component={Promo}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={180}
      scale={2}
      dark={true}
      background={DEFAULT_THEME.ink}
      defaultProps={PROMO_DEFAULT_PROPS}
      setup={(assets) => ({
        pluckHigh: assets.pluck({ freq: 523.25, duration: 0.45, gain: 0.25 }),
        pluckMid: assets.pluck({ freq: 440, duration: 0.5, gain: 0.22 }),
        pluckLow: assets.pluck({ freq: 329.63, duration: 0.55, gain: 0.24 }),
      })}
    />
    <Still
      id="anonmotion-promo-poster"
      component={PromoPoster}
      width={1920}
      height={1080}
      scale={2}
      dark={true}
      background={DEFAULT_THEME.ink}
      defaultProps={PROMO_DEFAULT_PROPS}
    />
  </>
);

function TitleScene({ brand, tagline, sound }: { brand: string; tagline: string; sound: SoundHandle }) {
  const f = useFrame();
  const { viewport: vp } = useVideoConfig();
  const theme = useContext(PromoTheme);
  audio(sound, { volume: 0.85 });

  const pop = spring({ preset: "bouncy" });

  // Keynote-style character Morph triggered at frame 34!
  const headline = f.index < 34 ? brand : "Native GPU Video";

  return (
    <AbsoluteFill>
      <Particles centered startFrame={60}>
        <Spawner
          id="title-motes"
          rate={0.32}
          max={20}
          lifespan={72}
          lifespanVariance={18}
          position={[vp.cx, vp.cy + 40]}
          shape="rect"
          area={{ width: vp.width * 0.9, height: vp.height * 0.85 }}
          velocity={{ y: -0.55, varianceX: 0.25, varianceY: 0.2 }}
          scale={1}
          scaleVariance={0.45}
        >
          <Box width={5} height={5} radius={999} bg={theme.accent} />
          <Box width={4} height={4} radius={999} bg="#38bdf8" />
          <Box width={3} height={3} radius={999} bg="#e2e8f0" />
        </Spawner>
        <Behavior
          wiggle={{ magnitude: 0.06, frequency: 0.35, z: false }}
          drag={0.98}
          opacity={[0, 0.42, 0.35, 0]}
          scale={[0.4, 1, 0.3]}
        />
      </Particles>
      <Column fill align="center" justify="center" gap={16}>
        <Text
          key="hero-title"
          fontSize={88}
          bold
          letterSpacing={-2.5}
          scale={0.65 + 0.35 * pop}
          opacity={Math.min(pop * 1.5, 1)}
          color={interpolateColors(f.exact, [28, 46], ["#f8fafc", "#38bdf8"], { oklab: true })}
          contentTransition={{ morph: true, spring: "snappy" }}
          effects={[glow({ radius: 18, intensity: 0.45, threshold: 0.55, color: "#38bdf8" })]}
        >
          {headline}
        </Text>
        <AnimatedText
          fontSize={24}
          color={theme.muted}
          transition={{
            split: "word",
            splitStagger: 2,
            delay: 10,
            duration: 14,
            y: [20, 0],
            opacity: [0, 1],
            easing: Easing.out(Easing.cubic),
          }}
        >
          {tagline}
        </AnimatedText>
      </Column>
    </AbsoluteFill>
  );
}

function TogglePill({ progress, accent }: { progress: number; accent: string }) {
  const trackColor = interpolateColors(progress, [0, 1], ["#334155", accent], { oklab: true });
  return (
    <Box width={40} height={22} radius={11} background={trackColor} flexShrink={0}>
      <Box
        absolute
        top={3}
        left={3 + progress * 18}
        width={16}
        height={16}
        radius={8}
        background="#ffffff"
        shadow={{ x: 0, y: 1, blur: 3, color: "rgba(0,0,0,0.3)" }}
      />
    </Box>
  );
}

function SliderBar({ value, accent }: { value: number; accent: string }) {
  const f = Math.max(0, Math.min(1, value));
  return (
    <Box height={20} justify="center">
      <Box height={6} radius={3} background="#334155" clip>
        <Box width={`${(f * 100).toFixed(2)}%`} height={6} radius={3} background={accent} />
      </Box>
      <Box
        absolute
        top={2}
        left={`${(f * 95).toFixed(2)}%`}
        width={20}
        height={16}
        radius={8}
        background="#f8fafc"
        shadow={{ x: 0, y: 1.5, blur: 6, color: "rgba(0,0,0,0.35)" }}
      />
    </Box>
  );
}

function ProgressBar({ value, color }: { value: number; color: string }) {
  const f = Math.max(0, Math.min(1, value));
  return (
    <Box height={6} radius={3} background="#334155" clip>
      <Box width={`${(f * 100).toFixed(2)}%`} height={6} radius={3} background={color} />
    </Box>
  );
}

function Pill({ children }: { children: string }) {
  return (
    <Box padding={[3, 10]} radius={999} background="rgba(248,250,252,0.1)" flexShrink={0}>
      <Text fontSize={12} fontWeight={600} color="#cbd5e1">{children}</Text>
    </Box>
  );
}

function ActionButton({ children, primary, accent }: { children: string; primary?: boolean; accent?: string }) {
  return (
    <Box
      padding={[7, 14]}
      radius={8}
      flexShrink={0}
      background={primary ? (accent || "#22d3ee") : "#1f2937"}
      border={primary ? undefined : { width: 1, color: "#374151" }}
    >
      <Text fontSize={13} fontWeight={600} color={primary ? "#042f2e" : "#e5e7eb"}>
        {children}
      </Text>
    </Box>
  );
}

function WidgetCardScene({ sound }: { sound: SoundHandle }) {
  const f = useFrame();
  const theme = useContext(PromoTheme);
  audio(sound, { volume: 0.7 });

  const level = interpolate(f.exact, [10, 56], [0.12, 0.92], { easing: Easing.inOut(Easing.cubic) });
  const done = interpolate(f.exact, [18, 68], [0, 1], { easing: Easing.out(Easing.cubic) });
  const sheenProgress = interpolate(f.exact, [18, 54], [0, 1], { easing: Easing.inOut(Easing.cubic) });
  const gpuEnabled = f.index >= 28;
  const switchProg = spring({ frame: Math.max(0, f.index - 28), fps: f.fps, config: { damping: 16, stiffness: 260 } });
  const pct = Math.round(level * 100);

  return (
    <Column fill align="center" justify="center">
      <Column
        key="export-card"
        width={480}
        padding={28}
        gap={18}
        radius={24}
        background={theme.cardBg}
        shadow={{ x: 0, y: 24, blur: 60, color: "rgba(0,0,0,0.55)" }}
        effects={[shine({ progress: sheenProgress, width: 0.22, intensity: 0.22, angle: 32, color: "#bae6fd" })]}
        // Imperative Motion escape hatch: Timeline + Oklab AnimateColor!
        motion={(el) => {
          const tl = el.timeline("card-intro");
          const riseY = tl.tween({ from: 76, to: 0, durationMs: 420, ease: "easeOut" });
          const alpha = tl.tween({ from: 0, to: 1, durationMs: 260 }, { withPreviousMs: 0 });
          const borderCol = el.animateColor(
            "border",
            gpuEnabled ? "#22d3ee" : "#1f2937",
            { durationMs: 320, oklab: true }
          );
          return {
            translateY: riseY,
            opacity: alpha,
            border: { width: 1.5, color: borderCol },
          };
        }}
      >
        <Row align="center">
          <Text fontSize={24} bold>Hardware Render</Text>
          <Spacer />
          <TogglePill progress={gpuEnabled ? switchProg : 0} accent={theme.accent} />
        </Row>

        <Row align="center" gap={8}>
          <Text color={theme.muted}>Bitrate Quality</Text>
          <Spacer />
          <Text
            key="pct-counter"
            bold
            color={theme.accent}
            contentTransition={{ numeric: true, spring: "snappy" }}
          >
            {`${pct}%`}
          </Text>
        </Row>

        <SliderBar value={level} accent={theme.accent} />
        <ProgressBar value={done} color={theme.accent} />

        <Row gap={10} align="center">
          <Pill>{`frame ${f.index}`}</Pill>
          <Spacer />
          <ActionButton>Cancel</ActionButton>
          <ActionButton primary accent={theme.accent}>Export MP4</ActionButton>
        </Row>
      </Column>
    </Column>
  );
}

function OutroScene({ sound }: { sound: SoundHandle }) {
  const f = useFrame();
  const { viewport: vp } = useVideoConfig();
  const theme = useContext(PromoTheme);
  audio(sound, { volume: 0.75 });

  const checkDraw = interpolate(f.exact, [0, 22], [0, 1], { easing: Easing.out(Easing.cubic) });
  const badges = ["Metal", "Direct3D 11", "OpenGL", "CPU", "MoeJS"];

  return (
    <AbsoluteFill>
      <Particles centered perspective={800}>
        <Spawner
          id="outro-burst"
          burst={26}
          delay={14}
          position={[vp.cx, vp.cy - 92]}
          shape="circle"
          area={{ width: 14, height: 14 }}
          velocity={{ spread: 360, speed: 6.2, speedVariance: 3.4 }}
          lifespan={36}
          lifespanVariance={8}
          scale={1}
          scaleVariance={0.35}
        >
          <Box width={7} height={7} radius={999} bg={theme.accent} />
          <Box width={9} height={4} radius={2} bg="#38bdf8" />
          <Box width={6} height={6} radius={1} rotate={45} bg="#f8fafc" />
        </Spawner>
        <Behavior
          gravity={{ y: 0.14 }}
          drag={0.93}
          spin={{ x: 6, z: 8, varianceZ: 4 }}
          opacity={[0, 1, 0.85, 0]}
          scale={[0.5, 1.15, 0.2]}
        />
      </Particles>
      <Column fill align="center" justify="center" gap={20}>
        <Path
          width={64}
          height={64}
          d="M8 34 L24 50 L56 14"
          trim={[0, checkDraw]}
          stroke={theme.accent}
          strokeWidth={5}
          effects={[glow({ radius: 14, intensity: 0.85, threshold: 0.2, color: theme.accent })]}
        />
        <AnimatedText
          fontSize={50}
          bold
          color="#f8fafc"
          transition={{
            split: "word",
            splitStagger: 2,
            delay: 4,
            duration: 14,
            y: [16, 0],
            opacity: [0, 1],
            easing: Easing.out(Easing.cubic),
          }}
        >
          Zero Browser. Pure Go + TSX.
        </AnimatedText>
        <StaggeredMotion
          direction="row"
          gap={12}
          transition={{
            delay: 6,
            stagger: 4,
            duration: 16,
            y: [28, 0],
            opacity: [0, 1],
            scale: [0.9, 1],
            easing: Easing.out(Easing.cubic),
          }}
        >
          {badges.map((name) => (
            <Box
              key={name}
              padding={[10, 18]}
              radius={14}
              background="rgba(34, 211, 238, 0.12)"
              border={{ width: 1, color: "rgba(34, 211, 238, 0.35)" }}
            >
              <Text fontSize={20} bold color={theme.accent}>{name}</Text>
            </Box>
          ))}
        </StaggeredMotion>
        <AnimatedText
          fontSize={16}
          color={theme.muted}
          transition={{
            delay: 18,
            duration: 12,
            y: [8, 0],
            opacity: [0, 1],
            easing: Easing.out(Easing.cubic),
          }}
        >
          github.com/egoist/mygo + github.com/MoeForge/moejs
        </AnimatedText>
      </Column>
    </AbsoluteFill>
  );
}
