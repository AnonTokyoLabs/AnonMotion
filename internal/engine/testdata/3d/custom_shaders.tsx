import { Composition, useFrame, useAssets, Box, Text } from "anonmotion";
import {
  ThreeCanvas,
  PerspectiveCamera,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  ShaderMaterial,
  RenderTexture,
  PlaneGeometry,
  SphereGeometry,
  BoxGeometry,
  DoubleSide,
  AdditiveBlending,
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
  saturate,
  mix,
  smoothstep,
  fract,
  floor,
  type Vec2,
  type Float,
} from "@anonmotion/shader";

// Shared "use gpu" helper usable in BOTH 2D shader(...) and 3D shader.material(...)!
function hash12(p: Vec2): Float {
  "use gpu";
  let q = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  q = q.add(dot(q, q.yzx.add(33.33)));
  return fract((q.x + q.y) * q.z);
}

function checkerPattern(uv: Vec2, cells: Float): Float {
  "use gpu";
  const g = floor(uv.mul(cells));
  return fract((g.x + g.y) * 0.5) * 2.0;
}

function CustomShadersTest() {
  const f = useFrame();
  const { planeGeo, sphereGeo, boxGeo } = useAssets<{
    planeGeo: any;
    sphereGeo: any;
    boxGeo: any;
  }>();

  const speed = 4.0;
  const holoTint = vec3(0.15, 0.95, 0.55); // bright emerald-cyan hologram
  const shiftX = 0.25;

  // 1) Functional shader.material({ displace, surface }) + AdditiveBlending + closure capture
  const holoMat = shader.material({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    displace: (v) => {
      const wave = sin(v.worldPos.y * 5.0 - f.seconds * speed) * 0.04;
      return v.worldPos.add(v.worldNormal.mul(wave));
    },
    surface: (ctx) => {
      const scan = 0.7 + 0.3 * sin(ctx.worldPos.y * 24.0 - f.seconds * speed);
      const fres = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 2.0);
      const n = hash12(floor(ctx.uv.mul(12.0)));
      return vec4(holoTint.mul(scan * (0.85 + 0.4 * fres + 0.05 * n)), 0.95);
    },
  });

  // 2) Shorthand shader.material((ctx) => ...)
  const wireMat = shader.material(
    (ctx) => vec4(vec3(0.95, 0.75, 0.15).mul(0.8 + 0.2 * checkerPattern(ctx.uv, 4.0)), 1.0),
    { wireframe: true, side: DoubleSide },
  );

  return (
    <ThreeCanvas fill msaa={4} shadows="pcf" environment="room" toneMapping="none" clearColor="#090d16">
      <PerspectiveCamera fov={42} position={[0, 0.2, 6.2]} lookAt={[0, 0, 0]} />
      <HemisphereLight color="#ffffff" groundColor="#1e293b" intensity={0.45} />
      <DirectionalLight
        position={[3, 6, 8]}
        intensity={2.0}
        castShadow
        shadow={{ mapSize: 512, radius: 1.5, camera: { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 } }}
      />

      {/* Left: Hologram plane using shader.material({ displace, surface }) + AdditiveBlending */}
      <Mesh geometry={planeGeo} position={[-2.1, 0, 0]} material={holoMat} />

      {/* Center: Declarative <ShaderMaterial> with <RenderTexture attach="map" /> + ctx.pbr(...) */}
      <Mesh geometry={planeGeo} position={[0, 0, 0]} castShadow receiveShadow>
        <ShaderMaterial
          side={DoubleSide}
          surface={(ctx) => {
            const tex = ctx.map.sample(ctx.uv);
            const lit = ctx.pbr(tex.rgb, 0.35, 0.1);
            return vec4(lit, 1.0);
          }}
        >
          <RenderTexture attach="map" width={128} height={128}>
            <Box fill bg="#ec4899" align="center" justify="center">
              <Text size={32} weight={700} color="#ffffff">SHD</Text>
            </Box>
          </RenderTexture>
        </ShaderMaterial>
      </Mesh>

      {/* Right: Displace-only <ShaderMaterial> reusing built-in PBR pixel shader! */}
      <Mesh geometry={sphereGeo} position={[1.95, 0, 0]} castShadow receiveShadow>
        <ShaderMaterial
          color="#38bdf8"
          roughness={0.2}
          metalness={0.6}
          displace={(v) => {
            const bump = cos(v.localPos.y * 6.0 + f.seconds * 2.0) * 0.04;
            return v.worldPos.add(vec3(shiftX, 0.0, 0.0)).add(v.worldNormal.mul(bump));
          }}
        />
      </Mesh>

      {/* Top-left wireframe box using shorthand shader.material */}
      <Mesh geometry={boxGeo} position={[-2.1, 1.45, -0.5]} rotation={[0.4, 0.6, 0]} material={wireMat} />
    </ThreeCanvas>
  );
}

export default (
  <Composition
    width={384}
    height={216}
    fps={30}
    duration={10}
    component={CustomShadersTest}
    setup={(assets) => ({
      planeGeo: assets.geometry(new PlaneGeometry(1.5, 1.5, 8, 8)),
      sphereGeo: assets.geometry(new SphereGeometry(0.68, 24, 16)),
      boxGeo: assets.geometry(new BoxGeometry(0.7, 0.7, 0.7)),
    })}
  />
);
