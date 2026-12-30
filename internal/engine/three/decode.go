package three

import (
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
	"github.com/AnonTokyoLabs/haruhikage/scene3d"
)

// Material flag bitmask encoded in MaterialBuf[19].
const (
	MatFlagTransparent = 1 << 0
	MatFlagDepthWrite  = 1 << 1
	MatFlagDepthTest   = 1 << 2
	MatFlagFlatShading = 1 << 3
	MatFlagToneMapped  = 1 << 4
	MatFlagWireframe   = 1 << 5
	MatFlagNoFog       = 1 << 6
)

// Fixed flat Float32Array lengths shared with stdlib/3d/scene.ts.
const (
	HeaderBufLen   = 22
	CameraBufLen   = 38
	MaterialBufLen = 24
)

// ApplyFrameHeaderBuf decodes the 22-float Scene3D header buffer into Frame3D.
func ApplyFrameHeaderBuf(dst *hk.Frame3D, b []float32) {
	if len(b) < HeaderBufLen {
		return
	}
	dst.MSAA = int(b[0])
	dst.ClearColor = [4]float32{b[1], b[2], b[3], b[4]}
	dst.ToneMapping = scene3d.ToneMapping(int(b[5]))
	dst.Exposure = b[6]
	dst.EnvPreset = scene3d.EnvPreset(int(b[7]))
	dst.EnvIntensity = b[9]
	dst.EnvRotation = b[10]
	dst.EnvBackground = b[11] > 0.5
	dst.EnvBackgroundBlur = b[12]
	dst.Fog = scene3d.Fog{
		Mode:    scene3d.FogMode(int(b[13])),
		Color:   [3]float32{b[14], b[15], b[16]},
		Near:    b[17],
		Far:     b[18],
		Density: b[19],
	}
	dst.Supersample = b[20]
	dst.Sharpen = b[21]
}

// DecodeCameraBuf decodes the 38-float Camera buffer into hk.Camera3D.
func DecodeCameraBuf(b []float32) scene3d.Camera {
	var cam scene3d.Camera
	if len(b) < CameraBufLen {
		cam.View = lin.Mat4Identity()
		cam.Proj = cam.View
		cam.Position = [3]float32{0, 0, 5}
		cam.Near, cam.Far, cam.GLDepth = 0.1, 500, true
		return cam
	}
	copy(cam.View[:], b[0:16])
	copy(cam.Proj[:], b[16:32])
	cam.Position = [3]float32{b[32], b[33], b[34]}
	cam.Near = b[35]
	cam.Far = b[36]
	cam.GLDepth = b[37] > 0.5
	return cam
}

// DecodeMaterialBuf decodes all scalar material floats from a single zero-copy
// Float32Array slice instead of per-property JS lookups per material per frame.
func DecodeMaterialBuf(b []float32) hk.Material3D {
	if len(b) < MaterialBufLen {
		return hk.Material3D{
			Kind: scene3d.MaterialPBR, Color: [4]float32{1, 1, 1, 1},
			Roughness: 0.5, EnvMapIntensity: 1, NormalScale: [2]float32{1, 1},
			AOIntensity: 1, DepthWrite: true, DepthTest: true, ToneMapped: true,
		}
	}
	flags := uint32(b[19])
	mat := hk.Material3D{
		Kind:               scene3d.MaterialKind(int(b[0])),
		Color:              [4]float32{b[1], b[2], b[3], b[4]},
		Emissive:           [4]float32{b[5], b[6], b[7], b[8]},
		Roughness:          b[9],
		Metalness:          b[10],
		Clearcoat:          b[11],
		ClearcoatRoughness: b[12],
		EnvMapIntensity:    b[13],
		NormalScale:        [2]float32{b[14], b[15]},
		AOIntensity:        b[16],
		AlphaTest:          b[17],
		Side:               scene3d.Side(int(b[18])),
		Blending:           scene3d.Blending(int(b[20])),
		Transparent:        flags&MatFlagTransparent != 0,
		DepthWrite:         flags&MatFlagDepthWrite != 0,
		DepthTest:          flags&MatFlagDepthTest != 0,
		FlatShading:        flags&MatFlagFlatShading != 0,
		ToneMapped:         flags&MatFlagToneMapped != 0,
		Wireframe:          flags&MatFlagWireframe != 0,
		NoFog:              flags&MatFlagNoFog != 0,
	}
	if len(b) >= 27 {
		mat.Specular = [3]float32{b[21], b[22], b[23]}
		mat.SpecularPower = b[24]
		mat.SphereMode = uint8(int(b[25]))
		mat.EdgeSize = b[26]
	}
	return mat
}
