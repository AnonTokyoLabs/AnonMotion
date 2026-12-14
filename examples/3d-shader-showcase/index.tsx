import { Composition, AbsoluteFill, useFrame, useAssets, Box, Text } from "anonmotion";
import { glow, vignette } from "@anonmotion/effects";
import {
  ThreeCanvas,
  Step,
  useThree,
  HemisphereLight,
  DirectionalLight,
  PointLight,
  FogExp2,
  Group,
  Mesh,
  InstancedMesh,
  ShaderMaterial,
  RenderTexture,
  TorusKnotGeometry,
  TorusGeometry,
  CylinderGeometry,
  BoxGeometry,
  PlaneGeometry,
  IcosahedronGeometry,
  DoubleSide,
  AdditiveBlending,
  composeInstanceMatrices,
} from "@anonmotion/three";
import {
  shader,
  vec2,
  vec3,
  vec4,
  sin,
  cos,
  dot,
  pow,
  abs,
  floor,
  fract,
  mix,
  smoothstep,
  saturate,
  length,
  float,
  type Vec2,
  type Vec3,
  type Float,
} from "@anonmotion/shader";

// Reusable "use gpu" helpers — identical syntax for both 2D and 3D shaders!
function hash12(p: Vec2): Float {
  "use gpu";
  let q = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  q = q.add(dot(q, q.yzx.add(33.33)));
  return fract((q.x + q.y) * q.z);
}

function vnoise(p: Vec2): Float {
  "use gpu";
  const i = floor(p);
  let f = fract(p);
  f = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0)));
  return mix(
    mix(hash12(i), hash12(i.add(vec2(1.0, 0.0))), f.x),
    mix(hash12(i.add(vec2(0.0, 1.0))), hash12(i.add(vec2(1.0, 1.0))), f.x),
    f.y,
  );
}

function fbm(p: Vec2): Float {
  "use gpu";
  let sum = 0.0;
  let amp = 0.5;
  let q = p;
  for (let i = 0; i < 4; i++) {
    sum += amp * vnoise(q);
    q = q.mul(2.05).add(vec2(13.7, 29.1));
    amp *= 0.5;
  }
  return sum;
}

function palette(t: Float): Vec3 {
  "use gpu";
  const a = vec3(0.5, 0.5, 0.55);
  const b = vec3(0.45, 0.42, 0.48);
  const c = vec3(1.0, 1.0, 1.0);
  const d = vec3(0.0, 0.33, 0.67);
  return a.add(b.mul(cos(c.mul(t).add(d).mul(6.2831853))));
}

const GRID = 15;
const GRID_COUNT = GRID * GRID;

let _cachedTileMatrices: Float32Array | null = null;
function getTileMatrices(): Float32Array {
  if (_cachedTileMatrices) return _cachedTileMatrices;
  const positions = new Float32Array(GRID_COUNT * 3);
  for (let gz = 0; gz < GRID; gz++) {
    for (let gx = 0; gx < GRID; gx++) {
      const i = (gz * GRID + gx) * 3;
      positions[i] = (gx - 7) * 0.68;
      positions[i + 1] = -1.35;
      positions[i + 2] = (gz - 7) * 0.68;
    }
  }
  _cachedTileMatrices = composeInstanceMatrices(positions);
  return _cachedTileMatrices;
}

function LiveShaderHUD() {
  const f = useFrame();
  const s3d = useThree();
  const stepName = s3d.activeStep ? s3d.activeStep.id.toUpperCase() : "ORBIT";
  return (
    <Box
      fill
      bg="#0b1224"
      borderWidth={6}
      borderColor="#38bdf8"
      radius={24}
      p={28}
      justify="between"
    >
      <Box direction="row" justify="between" align="center" w="100%">
        <Text fontSize={26} bold color="#38bdf8">GPU SHADER 3D</Text>
        <Text fontSize={22} bold color="#f472b6">{stepName}</Text>
      </Box>
      <Box gap={8}>
        <Text fontSize={54} bold color="#f8fafc">FRAME {String(f.index).padStart(3, "0")}</Text>
        <Text fontSize={22} color="#94a3b8">CLOSURES · PBR · DISPLACE · HDR</Text>
      </Box>
      <Box direction="row" gap={12}>
        <Box w={140} h={14} radius={7} bg="#38bdf8" />
        <Box w={90} h={14} radius={7} bg="#f472b6" />
        <Box w={60} h={14} radius={7} bg="#fbbf24" />
      </Box>
    </Box>
  );
}

function ShaderShowcase3D() {
  const f = useFrame();
  const a = useAssets<{
    knotGeo: any;
    ringGeo: any;
    holoCylGeo: any;
    tileGeo: any;
    panelGeo: any;
    icoGeo: any;
  }>();
  const tileMatrices = getTileMatrices();

  const t = f.seconds;
  const beat = Math.pow(1 - ((f.exact % 30) / 30), 2.5);
  const holoTint = vec3(0.22, 0.85, 1.0);
  const goldCol = vec3(1.0, 0.72, 0.25);
  const obsidianCol = vec3(0.05, 0.07, 0.12);
  const accentPink = vec3(1.0, 0.28, 0.68);

  // 1) Additive Hologram energy cylinder via shader.material({ displace, surface })
  const holoMat = shader.material({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    displace: (v) => {
      const wave = sin(v.worldPos.y * 6.0 - t * 5.0) * (0.04 + 0.03 * beat);
      return v.worldPos.add(v.worldNormal.mul(wave));
    },
    surface: (ctx) => {
      const scan = 0.55 + 0.45 * sin(ctx.worldPos.y * 38.0 - t * 8.0);
      const fres = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 2.4);
      const edgeFade = smoothstep(0.0, 0.2, ctx.uv.y) * smoothstep(1.0, 0.8, ctx.uv.y);
      const rgb = mix(holoTint, accentPink, fres).mul((0.25 + 1.8 * fres) * scan);
      return vec4(rgb, saturate((0.16 + 0.75 * fres) * edgeFade));
    },
  });

  // 2) Wireframe energy icosahedron via shorthand shader.material((ctx) => ..., opts)
  const wireMat = shader.material(
    (ctx) => {
      const p = 0.6 + 0.4 * sin(ctx.worldPos.y * 4.0 + t * 4.0);
      return vec4(mix(holoTint, accentPink, p).mul(1.35), 0.75);
    },
    { wireframe: true, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending },
  );

  // 3) 100% GPU-animated InstancedMesh wave floor (static matrices, animated via v.instanceIndex!)
  const gridMat = shader.material({
    displace: (v) => {
      const idx = float(v.instanceIndex);
      const gx = floor(idx / 15.0) - 7.0;
      const gz = idx - floor(idx / 15.0) * 15.0 - 7.0;
      const dist = length(vec2(gx, gz));
      const lift = sin(dist * 0.75 - t * 3.8) * 0.28 + cos(gx * 0.5 + t * 2.0) * 0.08;
      return v.worldPos.add(vec3(0.0, lift, 0.0));
    },
    surface: (ctx) => {
      const idx = float(ctx.instanceIndex);
      const gx = floor(idx / 15.0) - 7.0;
      const gz = idx - floor(idx / 15.0) * 15.0 - 7.0;
      const dist = length(vec2(gx, gz));
      const wave = 0.5 + 0.5 * sin(dist * 0.75 - t * 3.8);
      const base = mix(vec3(0.08, 0.13, 0.24), vec3(0.24, 0.42, 0.68), wave);
      const lit = ctx.pbr(base, 0.28, 0.7);
      const ringGlow = smoothstep(0.68, 0.99, wave) * smoothstep(9.5, 1.5, dist);
      const emissive = palette(dist * 0.08 - t * 0.25).mul(ringGlow * 1.15);
      return vec4(lit.add(emissive), 1.0);
    },
  });

  return (
    <Box fill bg="#040711">
      <AbsoluteFill fill effects={[glow({ threshold: 0.85, intensity: 0.38, radius: 14 }), vignette({ amount: 0.35, radius: 0.45 })]}>
        <ThreeCanvas fill msaa={4} shadows="pcf" environment="room" environmentIntensity={1.15} toneMapping="aces" toneMappingExposure={1.08} clearColor="#050814">
          <Step id="hero-orbit" duration={60} position={[Math.sin(t * 0.5) * 2.2, 2.3, 6.8]} lookAt={[0, 0.35, 0]} fov={40} />
          <Step id="close-sculpture" duration={60} transitionDuration={30} easing="easeInOutCubic" position={[-2.2, 1.35, 4.4]} lookAt={[0, 0.5, 0]} fov={36} />

          <FogExp2 color="#050814" density={0.055} />
          <HemisphereLight color="#dbeafe" groundColor="#1e1b4b" intensity={0.45} />
          <DirectionalLight
            position={[6, 10, 7]}
            color="#fff7ed"
            intensity={2.4}
            castShadow
            shadow={{ mapSize: 1024, radius: 2.2, camera: { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 } }}
          />
          <PointLight position={[Math.cos(t * 2.0) * 3.2, 2.0, Math.sin(t * 2.0) * 3.2]} color="#f472b6" intensity={6.0} distance={12} />
          <PointLight position={[-3.2, 1.4, 2.4]} color="#38bdf8" intensity={5.0} distance={12} />

          {/* Hero Sculpture: Procedural displaced liquid-gold/obsidian PBR + glowing veins */}
          <Group position={[0, 0.75, 0]} rotation={[t * 0.35, t * 0.55, 0]}>
            <Mesh geometry={a.knotGeo} castShadow receiveShadow>
              <ShaderMaterial
                displace={(v) => {
                  const pulse = sin(v.localPos.x * 5.0 + v.localPos.y * 5.0 - t * 3.5) * 0.035;
                  return v.worldPos.add(v.worldNormal.mul(pulse));
                }}
                surface={(ctx) => {
                  const n = fbm(ctx.uv.mul(vec2(10.0, 4.0)).add(vec2(t * 0.18, -t * 0.1)));
                  const vein = smoothstep(0.54, 0.62, n);
                  const ridge = 1.0 - smoothstep(0.0, 0.06, abs(n - 0.57));
                  const albedo = mix(obsidianCol, goldCol, vein);
                  const rough = mix(0.28, 0.08, vein);
                  const metal = mix(0.35, 0.96, vein);
                  const lit = ctx.pbr(albedo, rough, metal);
                  const fres = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 3.2);
                  const emissive = mix(goldCol, accentPink, fres).mul(ridge * 1.9 + fres * 0.45);
                  return vec4(lit.add(emissive), 1.0);
                }}
              />
            </Mesh>

            {/* Displace-only metallic ring reusing built-in PBR pixel shader */}
            <Mesh geometry={a.ringGeo} rotation={[Math.PI * 0.35, 0, 0]} castShadow>
              <ShaderMaterial
                color="#e2e8f0"
                roughness={0.12}
                metalness={0.95}
                displace={(v) => {
                  const wobble = sin(v.localPos.x * 3.0 + t * 4.0) * 0.04;
                  return v.worldPos.add(vec3(0.0, wobble, 0.0));
                }}
              />
            </Mesh>
          </Group>

          {/* Hologram energy cylinder */}
          <Mesh geometry={a.holoCylGeo} position={[0, 0.75, 0]} rotation={[0, -t * 0.4, 0]} material={holoMat} />

          {/* Floating Wireframe accent icosahedron */}
          <Mesh geometry={a.icoGeo} position={[-2.9, 1.7, -0.6]} rotation={[t * 0.6, t * 0.8, 0]} material={wireMat} />

          {/* GPU-warped <RenderTexture> HUD billboard */}
          <Mesh position={[2.85, 1.35, -0.3]} rotation={[0, -0.38, 0]} geometry={a.panelGeo}>
            <ShaderMaterial
              transparent
              side={DoubleSide}
              displace={(v) => {
                const curve = cos(v.localPos.x * 1.4) * 0.12 + sin(v.localPos.y * 3.0 - t * 3.0) * 0.015;
                return v.worldPos.add(v.worldNormal.mul(curve));
              }}
              surface={(ctx) => {
                const tex = ctx.map.sample(ctx.uv);
                const scan = 0.9 + 0.1 * sin(ctx.uv.y * 120.0 - t * 10.0);
                const fres = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 2.5);
                return vec4(tex.rgb.mul(scan).add(holoTint.mul(fres * 0.55)), 0.95);
              }}
            >
              <RenderTexture attach="map" width={512} height={320}>
                <LiveShaderHUD />
              </RenderTexture>
            </ShaderMaterial>
          </Mesh>

          {/* 15x15 InstancedMesh wave floor animated 100% on GPU */}
          <InstancedMesh
            geometry={a.tileGeo}
            count={GRID_COUNT}
            matrices={tileMatrices}
            receiveShadow
            material={gridMat}
          />
        </ThreeCanvas>
      </AbsoluteFill>

      {/* Subtle 2D top-left title badge */}
      <Box position="absolute" top={36} left={48} w={450} h={48} direction="row" align="center" gap={12} bg="rgba(15,23,42,0.78)" borderWidth={1} borderColor="rgba(56,189,248,0.45)" radius={24} px={20}>
        <Box w={10} h={10} radius={5} bg="#38bdf8" />
        <Text fontSize={20} bold color="#f8fafc">@anonmotion/shader × @anonmotion/three</Text>
      </Box>
    </Box>
  );
}

export default (
  <Composition
    width={1920}
    height={1080}
    fps={60}
    duration={120}
    component={ShaderShowcase3D}
    setup={(assets) => ({
      knotGeo: assets.geometry(new TorusKnotGeometry(1.0, 0.31, 144, 28)),
      ringGeo: assets.geometry(new TorusGeometry(2.05, 0.045, 16, 96)),
      holoCylGeo: assets.geometry(new CylinderGeometry(2.35, 2.35, 2.1, 64, 16, true)),
      tileGeo: assets.geometry(new BoxGeometry(0.56, 0.16, 0.56)),
      panelGeo: assets.geometry(new PlaneGeometry(2.4, 1.5, 16, 8)),
      icoGeo: assets.geometry(new IcosahedronGeometry(0.68, 1)),
    })}
  />
);
