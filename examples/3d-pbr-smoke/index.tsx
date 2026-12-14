import { Composition, AbsoluteFill, Box, Text, Easing, useFrame, useAssets, useVideoConfig } from "anonmotion";
import {
  ThreeCanvas,
  Step,
  Group,
  Mesh,
  InstancedMesh,
  Element3D,
  RenderTexture,
  MeshBasicMaterial,
  HemisphereLight,
  DirectionalLight,
  PointLight,
  SpotLight,
  Fog,
  BoxGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusKnotGeometry,
  BackSide,
  NeutralToneMapping,
  cameraShake,
  projectToScreen,
  orbitCamera,
  composeInstanceMatrices,
  useThree,
} from "@anonmotion/three";
import { shader, vec3, vec4, dot, mix, pow, saturate, smoothstep } from "@anonmotion/shader";
import { vignette, glow } from "@anonmotion/effects";

// User-land cel-shading + BackSide inverted-hull outline built with shader.material
const celKnotMaterial = shader.material({
  surface: (ctx) => {
    const base = vec3(0.04, 0.49, 0.94);   // #38bdf8 sky-blue (linear)
    const shade = vec3(0.015, 0.08, 0.65); // #1d4ed8 cobalt shadow (linear)
    const rimCol = vec3(0.75, 0.92, 1.0);
    const ndl = dot(ctx.worldNormal, ctx.keyLightDir) * 0.5 + 0.5;
    const band = smoothstep(0.45, 0.55, ndl * ctx.shadow);
    const lit = mix(shade, base, band).mul(ctx.keyLightColor.mul(0.55).add(ctx.ambientColor).add(0.25));
    const rim = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 3.0);
    return vec4(lit.add(rimCol.mul(rim * 0.65)), 1.0);
  },
});

const knotOutlineMaterial = shader.material({
  side: BackSide,
  displace: (v) => v.worldPos.add(v.worldNormal.mul(0.025)),
  surface: () => vec4(0.004, 0.008, 0.02, 1.0),
});

function buildRingInstances(t: number, count: number): { matrices: Float32Array; colors: Float32Array } {
  const positions = new Float32Array(count * 3);
  const rotations = new Float32Array(count * 3);
  const colors = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const frac = i / count;
    const angle = frac * Math.PI * 2 + t * 0.7;
    const radius = 3.2 + Math.sin(frac * Math.PI * 6 + t * 2) * 0.35;
    const p = i * 3;
    positions[p] = Math.cos(angle) * radius;
    positions[p + 1] = Math.sin(frac * Math.PI * 4 + t * 1.5) * 0.65 + 0.6;
    positions[p + 2] = Math.sin(angle) * radius;
    rotations[p + 1] = angle + t;

    // Metallic cyan -> violet gradient in linear RGB
    const c = i * 4;
    colors[c] = 0.25 + 0.65 * Math.abs(Math.sin(frac * Math.PI));
    colors[c + 1] = 0.55 + 0.35 * Math.cos(frac * Math.PI * 2);
    colors[c + 2] = 0.95;
    colors[c + 3] = 1.0;
  }
  const matrices = composeInstanceMatrices(positions, rotations);
  return { matrices, colors };
}

function StageReadout() {
  const f = useFrame();
  const { activeStep } = useThree();
  return (
    <Box fill bg="#0b1224" align="center" justify="center" gap={6}>
      <Text fontSize={44} bold color="#38bdf8">ANONMOTION 3D</Text>
      <Text fontSize={22} color="#f472b6">
        PBR + MSAA + SHADOWS · {activeStep ? activeStep.id.toUpperCase() : "CAM"} · F{f.index}
      </Text>
    </Box>
  );
}

function Smoke3DPBR() {
  const f = useFrame();
  const cfg = useVideoConfig();
  const { floorGeo, wallGeo, ballGeo, knotGeo, cubeGeo } = useAssets<{
    floorGeo: any; wallGeo: any; ballGeo: any; knotGeo: any; cubeGeo: any;
  }>();
  const t = f.seconds;
  const { matrices, colors } = buildRingInstances(t, 100);
  const shake = cameraShake({ time: t, seed: "smoke-3d", amplitude: 0.025, frequency: 1.6 });

  // Reference camera for projecting a 2D HUD callout onto the hero sphere
  const hudCam = orbitCamera({ target: [0, 0.7, 0], radius: 7.5, azimuth: t * 0.5, polar: Math.PI * 0.42, fov: 40, aspect: cfg.width / cfg.height });
  const heroPos: [number, number, number] = [Math.sin(t * 1.4) * 1.1, 1.0 + Math.sin(t * 2.8) * 0.2, 0];
  const anchor = projectToScreen(heroPos, hudCam, cfg);

  return (
    <AbsoluteFill effects={[vignette({ amount: 0.25 }), glow({ threshold: 0.9, intensity: 0.35 })]}>
      <ThreeCanvas
        fill
        msaa={4}
        shadows="pcf"
        toneMapping={NeutralToneMapping}
        environment="room"
        clearColor="#070b14"
        shake={shake}
        easing={Easing.inOut(Easing.cubic)}
        stepDuration={30}
        transitionDuration={20}
      >
        <Step id="hero-wide" position={[-3.2, 1.6, 7.6]} lookAt={[0, 0.7, 0]} focalLength={35} duration={30} />
        <Step id="hero-close" position={[3.6, 2.2, 6.2]} lookAt={[0, 0.8, 0]} focalLength={45} duration={30} transitionDuration={24} />

        <Fog color="#070b14" near={10} far={32} />
        <HemisphereLight color="#fff8f0" groundColor="#1e293b" intensity={0.55} />
        <DirectionalLight
          position={[6, 10, 9]}
          intensity={1.7}
          castShadow
          shadow={{
            mapSize: 2048,
            radius: 2.5,
            normalBias: 0.02,
            camera: { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 36 },
          }}
        />
        <SpotLight position={[-5, 6, 4]} target={[0, 0.8, 0]} color="#38bdf8" intensity={14} angle={0.5} penumbra={0.5} />
        <PointLight position={[Math.sin(t * 2.5) * 3.5, 1.8, Math.cos(t * 2.5) * 2.5]} color="#f472b6" intensity={5} distance={12} />

        {/* Shadow-receiving studio floor */}
        <Mesh
          geometry={floorGeo}
          position={[0, -0.5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          material={{ type: "standard", color: "#1e293b", roughness: 0.75, metalness: 0.15 }}
        />

        {/* 2D-in-3D live stage screen via <RenderTexture> */}
        <Mesh geometry={wallGeo} position={[0, 2.1, -4.2]} receiveShadow>
          <MeshBasicMaterial>
            <RenderTexture attach="map" width={512} height={256}>
              <StageReadout />
            </RenderTexture>
          </MeshBasicMaterial>
        </Mesh>

        {/* Z-buffered 2D UI card directly inside 3D space via <Element3D> */}
        <Element3D
          width={260}
          height={72}
          pixelsPerUnit={140}
          position={[heroPos[0], heroPos[1] + 1.35, heroPos[2]]}
          rotateY={Math.sin(t * 1.4) * 14}
          bg="rgba(15,23,42,0.84)"
          radius={14}
          border={{ width: 2, color: "#38bdf8" }}
          align="center"
          justify="center"
        >
          <Text fontSize={22} bold color="#f8fafc">CLEARCOAT PBR</Text>
        </Element3D>

        {/* Clearcoat glass/lacquer hero sphere */}
        <Group position={heroPos} rotation={[0, t * 1.2, 0]}>
          <Mesh
            geometry={ballGeo}
            castShadow
            receiveShadow
            material={{
              type: "physical",
              color: "#e11d48",
              roughness: 0.14,
              metalness: 0.25,
              clearcoat: 1.0,
              clearcoatRoughness: 0.03,
              emissive: "#881337",
              emissiveIntensity: 0.14,
            }}
          />
        </Group>

        {/* User-land cel-shaded TorusKnot + BackSide displaced outline */}
        <Group position={[-2.2, 0.9, 0.6]} rotation={[t * 0.8, t * 1.1, 0]}>
          <Mesh geometry={knotGeo} castShadow receiveShadow material={celKnotMaterial} />
          <Mesh geometry={knotGeo} material={knotOutlineMaterial} />
        </Group>

        {/* 100 metallic instances */}
        <InstancedMesh
          geometry={cubeGeo}
          count={100}
          matrices={matrices}
          colors={colors}
          castShadow
          receiveShadow
          material={{ type: "standard", metalness: 0.85, roughness: 0.22 }}
        />
      </ThreeCanvas>

      {/* 2D HUD overlay composited seamlessly over 3D */}
      <Box absolute top={28} left={36} bg="rgba(15,23,42,0.72)" px={16} py={8} radius={10}>
        <Text fontSize={22} bold color="#f8fafc">3D PBR SMOKE · F{f.index} · HUD({Math.round(anchor.x)},{Math.round(anchor.y)})</Text>
      </Box>
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="smoke-3d-pbr"
    component={Smoke3DPBR}
    width={1920}
    height={1080}
    fps={60}
    durationInFrames={60}
    setup={(assets) => ({
      floorGeo: assets.geometry(new PlaneGeometry(26, 26)),
      wallGeo: assets.geometry(new PlaneGeometry(7.2, 3.6)),
      ballGeo: assets.geometry(new SphereGeometry(0.95, 48, 32)),
      knotGeo: assets.geometry(new TorusKnotGeometry(0.55, 0.18, 64, 12)),
      cubeGeo: assets.geometry(new BoxGeometry(0.24, 0.24, 0.24)),
    })}
  />
);
