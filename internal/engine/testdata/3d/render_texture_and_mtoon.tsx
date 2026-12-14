import { Composition, Box, Text, useFrame } from "anonmotion";
import { createVirtualCanvas } from "@anonmotion/canvas";
import {
  ThreeCanvas,
  PerspectiveCamera,
  DirectionalLight,
  AmbientLight,
  Group,
  Mesh,
  Element3D,
  MeshBasicMaterial,
  RenderTexture,
  CanvasTexture,
  PlaneGeometry,
  SphereGeometry,
  BackSide,
  NoToneMapping,
} from "@anonmotion/three";
import { shader, vec3, vec4, dot, mix, pow, saturate, smoothstep } from "@anonmotion/shader";

const screenGeo = new PlaneGeometry(2.8, 2.8);
const toonGeo = new SphereGeometry(0.65, 24, 16);

const celSphereMat = shader.material({
  surface: (ctx) => {
    const base = vec3(0.04, 0.49, 0.94);
    const shade = vec3(0.015, 0.04, 0.25);
    const rimCol = vec3(0.92, 0.96, 1.0);
    const ndl = dot(ctx.worldNormal, ctx.keyLightDir) * 0.5 + 0.5;
    const band = smoothstep(0.42, 0.52, ndl);
    const lit = mix(shade, base, band).mul(ctx.keyLightColor.mul(0.6).add(ctx.ambientColor).add(0.25));
    const rim = pow(1.0 - saturate(dot(ctx.worldNormal, ctx.viewDir)), 3.0);
    return vec4(lit.add(rimCol.mul(rim * 0.5)), 1.0);
  },
});

const celOutlineMat = shader.material({
  side: BackSide,
  displace: (v) => v.worldPos.add(v.worldNormal.mul(0.04)),
  surface: () => vec4(0.004, 0.008, 0.02, 1.0),
});

function RenderTextureAndMToon() {
  const f = useFrame();
  const vc = createVirtualCanvas(64, 64);
  const vctx = vc.getContext("2d");
  vctx.fillStyle = "#ec4899";
  vctx.fillRect(0, 0, 64, 64);
  const canvasTex = new CanvasTexture(vc);

  return (
    <ThreeCanvas fill msaa={4} toneMapping={NoToneMapping} clearColor="#090d16">
      <PerspectiveCamera fov={45} position={[0, 0, 5]} lookAt={[0, 0, 0]} />
      <AmbientLight color="#ffffff" intensity={0.25} />
      <DirectionalLight position={[4, 6, 8]} intensity={1.2} />

      {/* Left-center plane textured by a live 2D <RenderTexture> (bright green #22c55e) */}
      <Mesh geometry={screenGeo} position={[-1.0, 0, 0]}>
        <MeshBasicMaterial>
          <RenderTexture attach="map" width={128} height={128}>
            <Box fill bg="#22c55e" align="center" justify="center">
              <Text fontSize={20} bold color="#052e16">F{f.index}</Text>
            </Box>
          </RenderTexture>
        </MeshBasicMaterial>
      </Mesh>

      {/* Right plane textured by a VirtualCanvas CanvasTexture (pink #ec4899) */}
      <Mesh geometry={screenGeo} position={[1.8, 0, -0.2]} material={{ type: "basic", map: canvasTex }} />

      {/* Center user-land cel-shaded sphere with rim light and BackSide displaced outline */}
      <Group position={[0.4, 0, 1.2]}>
        <Mesh geometry={toonGeo} material={celSphereMat} />
        <Mesh geometry={toonGeo} material={celOutlineMat} />
      </Group>

      {/* Z-buffered <Element3D> badge floating above the scene */}
      <Element3D width={120} height={40} pixelsPerUnit={120} position={[0.4, 1.35, 1.0]} bg="#f59e0b" align="center" justify="center">
        <Text fontSize={14} bold color="#090d16">EL3D</Text>
      </Element3D>
    </ThreeCanvas>
  );
}

export default () => (
  <Composition id="rt-mtoon" component={RenderTextureAndMToon} width={256} height={160} fps={30} durationInFrames={3} />
);
