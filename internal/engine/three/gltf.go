package three

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
)

// ModelPart is one flattened static mesh primitive inside a loaded glTF/GLB model.
type ModelPart struct {
	Mesh       *hk.Mesh3D
	Material   hk.Material3D
	LocalWorld [16]float32 // column-major
}

// Model3D holds an immutable glTF 2.0 / GLB scene (static or rigged/animated)
// ready for zero-copy instancing and deterministic evaluation across workers.
type Model3D struct {
	Parts      []ModelPart
	BoundsMin  [3]float32
	BoundsMax  [3]float32
	Nodes      []GLTFNode
	SceneOrder []int
	MeshPrims  [][]GLTFPrimitive
	Skins      []GLTFSkin
	Animations []GLTFAnimation
	IsRigged   bool
}

// Minimal glTF 2.0 schema structs (pure Go, zero cgo).
type gltfDoc struct {
	ExtensionsRequired []string        `json:"extensionsRequired"`
	Scene              *int            `json:"scene"`
	Scenes             []gltfScene     `json:"scenes"`
	Nodes              []gltfNode      `json:"nodes"`
	Meshes             []gltfMesh      `json:"meshes"`
	Skins              []gltfSkin      `json:"skins"`
	Animations         []gltfAnimation `json:"animations"`
	Accessors          []gltfAccessor  `json:"accessors"`
	BufferViews        []gltfBufView   `json:"bufferViews"`
	Buffers            []gltfBuffer    `json:"buffers"`
	Materials          []gltfMaterial  `json:"materials"`
	Textures           []gltfTexture   `json:"textures"`
	Images             []gltfImage     `json:"images"`
	Samplers           []gltfSampler   `json:"samplers"`
}

type gltfScene struct {
	Nodes []int `json:"nodes"`
}
type gltfNode struct {
	Name        string    `json:"name"`
	Children    []int     `json:"children"`
	Mesh        *int      `json:"mesh"`
	Skin        *int      `json:"skin"`
	Matrix      []float64 `json:"matrix"`
	Translation []float64 `json:"translation"`
	Rotation    []float64 `json:"rotation"`
	Scale       []float64 `json:"scale"`
	Weights     []float64 `json:"weights"`
}
type gltfMesh struct {
	Name       string          `json:"name"`
	Primitives []gltfPrimitive `json:"primitives"`
	Weights    []float64       `json:"weights"`
}
type gltfPrimitive struct {
	Attributes map[string]int   `json:"attributes"`
	Indices    *int             `json:"indices"`
	Material   *int             `json:"material"`
	Mode       *int             `json:"mode"`
	Targets    []map[string]int `json:"targets"`
	Extensions map[string]any   `json:"extensions"`
}
type gltfSkin struct {
	Name                string `json:"name"`
	InverseBindMatrices *int   `json:"inverseBindMatrices"`
	Skeleton            *int   `json:"skeleton"`
	Joints              []int  `json:"joints"`
}
type gltfAnimation struct {
	Name     string             `json:"name"`
	Channels []gltfAnimChannel  `json:"channels"`
	Samplers []gltfAnimSampler  `json:"samplers"`
}
type gltfAnimChannel struct {
	Sampler int            `json:"sampler"`
	Target  gltfAnimTarget `json:"target"`
}
type gltfAnimTarget struct {
	Node *int   `json:"node"`
	Path string `json:"path"`
}
type gltfAnimSampler struct {
	Input         int    `json:"input"`
	Interpolation string `json:"interpolation"`
	Output        int    `json:"output"`
}
type gltfAccessor struct {
	BufferView    *int   `json:"bufferView"`
	ByteOffset    int    `json:"byteOffset"`
	ComponentType int    `json:"componentType"`
	Count         int    `json:"count"`
	Type          string `json:"type"`
	Normalized    bool   `json:"normalized"`
}
type gltfBufView struct {
	Buffer     int `json:"buffer"`
	ByteOffset int `json:"byteOffset"`
	ByteLength int `json:"byteLength"`
	ByteStride int `json:"byteStride"`
}
type gltfBuffer struct {
	URI        string `json:"uri"`
	ByteLength int    `json:"byteLength"`
}
type gltfTexInfo struct {
	Index      int            `json:"index"`
	Scale      *float64       `json:"scale"`
	Strength   *float64       `json:"strength"`
	Extensions map[string]any `json:"extensions"`
}
type gltfPBR struct {
	BaseColorFactor          []float64    `json:"baseColorFactor"`
	BaseColorTexture         *gltfTexInfo `json:"baseColorTexture"`
	MetallicFactor           *float64     `json:"metallicFactor"`
	RoughnessFactor          *float64     `json:"roughnessFactor"`
	MetallicRoughnessTexture *gltfTexInfo `json:"metallicRoughnessTexture"`
}
type gltfMaterial struct {
	PBRMetallicRoughness *gltfPBR       `json:"pbrMetallicRoughness"`
	NormalTexture        *gltfTexInfo   `json:"normalTexture"`
	OcclusionTexture     *gltfTexInfo   `json:"occlusionTexture"`
	EmissiveTexture      *gltfTexInfo   `json:"emissiveTexture"`
	EmissiveFactor       []float64      `json:"emissiveFactor"`
	AlphaMode            string         `json:"alphaMode"`
	AlphaCutoff          *float64       `json:"alphaCutoff"`
	DoubleSided          bool           `json:"doubleSided"`
	Extensions           map[string]any `json:"extensions"`
}
type gltfTexture struct {
	Source  *int `json:"source"`
	Sampler *int `json:"sampler"`
}
type gltfImage struct {
	URI        string `json:"uri"`
	MimeType   string `json:"mimeType"`
	BufferView *int   `json:"bufferView"`
}
type gltfSampler struct {
	MagFilter int `json:"magFilter"`
	WrapS     int `json:"wrapS"`
	WrapT     int `json:"wrapT"`
}

// LoadGLTFFile loads a static .glb or .gltf file from disk.
func LoadGLTFFile(path string) (*Model3D, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("gltf: read %q: %w", path, err)
	}
	return DecodeGLTF(data, filepath.Dir(path))
}

// DecodeGLTF parses a .glb binary or .gltf JSON payload into a static Model3D.
func DecodeGLTF(data []byte, baseDir string) (*Model3D, error) {
	var jsonBytes, binChunk []byte
	if len(data) >= 12 && binary.LittleEndian.Uint32(data[0:4]) == 0x46546C67 {
		// Binary GLB container
		version := binary.LittleEndian.Uint32(data[4:8])
		if version != 2 {
			return nil, fmt.Errorf("gltf: unsupported GLB version %d", version)
		}
		off := 12
		for off+8 <= len(data) {
			chunkLen := int(binary.LittleEndian.Uint32(data[off : off+4]))
			chunkType := binary.LittleEndian.Uint32(data[off+4 : off+8])
			off += 8
			if off+chunkLen > len(data) {
				return nil, errors.New("gltf: truncated GLB chunk")
			}
			switch chunkType {
			case 0x4E4F534A: // "JSON"
				jsonBytes = data[off : off+chunkLen]
			case 0x004E4942: // "BIN\0"
				binChunk = data[off : off+chunkLen]
			}
			off += chunkLen
		}
		if len(jsonBytes) == 0 {
			return nil, errors.New("gltf: GLB missing JSON chunk")
		}
	} else {
		jsonBytes = data
	}

	var doc gltfDoc
	if err := json.Unmarshal(jsonBytes, &doc); err != nil {
		return nil, fmt.Errorf("gltf: parse JSON: %w", err)
	}
	for _, ext := range doc.ExtensionsRequired {
		if ext == "KHR_draco_mesh_compression" {
			return nil, errors.New("gltf: Draco-compressed glTF is not supported in pure-Go mode; re-export without Draco compression")
		}
	}

	// Resolve raw binary buffers.
	buffers := make([][]byte, len(doc.Buffers))
	for i, b := range doc.Buffers {
		if b.URI == "" {
			if i == 0 && binChunk != nil {
				buffers[i] = binChunk
				continue
			}
			return nil, fmt.Errorf("gltf: buffer %d has no URI or BIN chunk", i)
		}
		raw, err := loadGLTFURI(b.URI, baseDir)
		if err != nil {
			return nil, fmt.Errorf("gltf: buffer %d: %w", i, err)
		}
		buffers[i] = raw
	}

	// Lazily decode image bitmaps.
	decodedImgs := make([]*hk.Bitmap, len(doc.Images))
	getImage := func(idx int) *hk.Bitmap {
		if idx < 0 || idx >= len(doc.Images) {
			return nil
		}
		if decodedImgs[idx] != nil {
			return decodedImgs[idx]
		}
		img := doc.Images[idx]
		var raw []byte
		if img.BufferView != nil {
			bvIdx := *img.BufferView
			if bvIdx >= 0 && bvIdx < len(doc.BufferViews) {
				bv := doc.BufferViews[bvIdx]
				if bv.Buffer >= 0 && bv.Buffer < len(buffers) && bv.ByteOffset+bv.ByteLength <= len(buffers[bv.Buffer]) {
					raw = buffers[bv.Buffer][bv.ByteOffset : bv.ByteOffset+bv.ByteLength]
				}
			}
		} else if img.URI != "" {
			raw, _ = loadGLTFURI(img.URI, baseDir)
		}
		if len(raw) == 0 {
			return nil
		}
		bmp, err := hk.DecodeBitmap(raw)
		if err != nil {
			return nil
		}
		decodedImgs[idx] = bmp
		return bmp
	}

	// Build TextureSlot3D from gltfTexInfo (note: glTF UVs already have top-left origin -> FlipY = false!).
	buildTexSlot := func(ti *gltfTexInfo, srgb bool) hk.TextureSlot3D {
		if ti == nil || ti.Index < 0 || ti.Index >= len(doc.Textures) {
			return hk.TextureSlot3D{}
		}
		tex := doc.Textures[ti.Index]
		if tex.Source == nil {
			return hk.TextureSlot3D{}
		}
		bmp := getImage(*tex.Source)
		if bmp == nil {
			return hk.TextureSlot3D{}
		}
		slot := hk.TextureSlot3D{
			Bitmap: bmp,
			WrapS:  hk.WrapRepeat,
			WrapT:  hk.WrapRepeat,
			Repeat: [2]float32{1, 1},
			FlipY:  false, // glTF UV (0,0) is top-left, matching D3D11 directly!
			SRGB:   srgb,
		}
		if tex.Sampler != nil && *tex.Sampler >= 0 && *tex.Sampler < len(doc.Samplers) {
			smp := doc.Samplers[*tex.Sampler]
			slot.WrapS = gltfWrap(smp.WrapS)
			slot.WrapT = gltfWrap(smp.WrapT)
			slot.Nearest = smp.MagFilter == 9728
		}
		if xform, ok := ti.Extensions["KHR_texture_transform"].(map[string]any); ok {
			if sc, ok := xform["scale"].([]any); ok && len(sc) >= 2 {
				slot.Repeat = [2]float32{asF32(sc[0], 1), asF32(sc[1], 1)}
			}
			if off, ok := xform["offset"].([]any); ok && len(off) >= 2 {
				slot.Offset = [2]float32{asF32(off[0], 0), asF32(off[1], 0)}
			}
			if rot, ok := xform["rotation"].(float64); ok {
				slot.Rotation = float32(rot)
			}
		}
		return slot
	}

	// Build Material3D list.
	materials := make([]hk.Material3D, len(doc.Materials))
	for i, gm := range doc.Materials {
		mat := hk.Material3D{
			Kind:            hk.MaterialPBR,
			Color:           [4]float32{1, 1, 1, 1},
			Roughness:       1,
			Metalness:       1,
			EnvMapIntensity: 1,
			NormalScale:     [2]float32{1, 1},
			AOIntensity:     1,
			Side:            hk.SideFront,
			DepthTest:       true,
			DepthWrite:      true,
			ToneMapped:      true,
		}
		if gm.DoubleSided {
			mat.Side = hk.SideDouble
		}
		if gm.PBRMetallicRoughness != nil {
			pbr := gm.PBRMetallicRoughness
			if len(pbr.BaseColorFactor) >= 4 {
				mat.Color = [4]float32{
					float32(pbr.BaseColorFactor[0]), float32(pbr.BaseColorFactor[1]),
					float32(pbr.BaseColorFactor[2]), float32(pbr.BaseColorFactor[3]),
				}
			}
			if pbr.MetallicFactor != nil {
				mat.Metalness = float32(*pbr.MetallicFactor)
			}
			if pbr.RoughnessFactor != nil {
				mat.Roughness = float32(*pbr.RoughnessFactor)
			}
			mat.Map = buildTexSlot(pbr.BaseColorTexture, true)
			if pbr.MetallicRoughnessTexture != nil {
				mr := buildTexSlot(pbr.MetallicRoughnessTexture, false)
				mat.RoughnessMap = mr
				mat.MetalnessMap = mr
			}
		}
		if gm.NormalTexture != nil {
			mat.NormalMap = buildTexSlot(gm.NormalTexture, false)
			if gm.NormalTexture.Scale != nil {
				s := float32(*gm.NormalTexture.Scale)
				mat.NormalScale = [2]float32{s, s}
			}
		}
		if gm.OcclusionTexture != nil {
			mat.AOMap = buildTexSlot(gm.OcclusionTexture, false)
			if gm.OcclusionTexture.Strength != nil {
				mat.AOIntensity = float32(*gm.OcclusionTexture.Strength)
			}
		}
		if len(gm.EmissiveFactor) >= 3 {
			mat.Emissive = [4]float32{float32(gm.EmissiveFactor[0]), float32(gm.EmissiveFactor[1]), float32(gm.EmissiveFactor[2]), 1}
		}
		if gm.EmissiveTexture != nil {
			mat.EmissiveMap = buildTexSlot(gm.EmissiveTexture, true)
		}
		switch gm.AlphaMode {
		case "MASK":
			mat.AlphaTest = 0.5
			if gm.AlphaCutoff != nil {
				mat.AlphaTest = float32(*gm.AlphaCutoff)
			}
		case "BLEND":
			mat.Transparent = true
			mat.DepthWrite = false
		}
		if _, unlit := gm.Extensions["KHR_materials_unlit"]; unlit {
			mat.Kind = hk.MaterialBasic
		}
		if cc, ok := gm.Extensions["KHR_materials_clearcoat"].(map[string]any); ok {
			mat.Kind = hk.MaterialPBR
			mat.Clearcoat = asF32(cc["clearcoatFactor"], 0)
			mat.ClearcoatRoughness = asF32(cc["clearcoatRoughnessFactor"], 0.1)
		}
		if es, ok := gm.Extensions["KHR_materials_emissive_strength"].(map[string]any); ok {
			mat.Emissive[3] = asF32(es["emissiveStrength"], 1)
		}
		materials[i] = mat
	}

	// Build mesh primitives once (keeping skinning & morph target data for rigged playback).
	builtMeshes := make([][]GLTFPrimitive, len(doc.Meshes))
	defaultMat := hk.Material3D{
		Kind: hk.MaterialPBR, Color: [4]float32{1, 1, 1, 1},
		Roughness: 0.5, Metalness: 0, EnvMapIntensity: 1, NormalScale: [2]float32{1, 1}, AOIntensity: 1,
		Side: hk.SideFront, DepthTest: true, DepthWrite: true, ToneMapped: true,
	}
	hasAnyRigOrMorph := len(doc.Skins) > 0 || len(doc.Animations) > 0
	for mi, gm := range doc.Meshes {
		for _, prim := range gm.Primitives {
			if prim.Mode != nil && *prim.Mode != 4 {
				continue // skip non-triangle primitives
			}
			if _, draco := prim.Extensions["KHR_draco_mesh_compression"]; draco {
				return nil, errors.New("gltf: Draco-compressed primitive is not supported in pure-Go mode")
			}
			posIdx, hasPos := prim.Attributes["POSITION"]
			if !hasPos {
				continue
			}
			positions, err := readVec3Accessor(&doc, buffers, posIdx)
			if err != nil || len(positions) == 0 {
				continue
			}
			nVerts := len(positions)
			var normals [][3]float32
			if ni, ok := prim.Attributes["NORMAL"]; ok {
				normals, _ = readVec3Accessor(&doc, buffers, ni)
			}
			var uvs [][2]float32
			if uiIdx, ok := prim.Attributes["TEXCOORD_0"]; ok {
				uvs, _ = readVec2Accessor(&doc, buffers, uiIdx)
			}
			var tangents [][4]float32
			if ti, ok := prim.Attributes["TANGENT"]; ok {
				tangents, _ = readVec4Accessor(&doc, buffers, ti)
			}
			var joints [][4]uint16
			if ji, ok := prim.Attributes["JOINTS_0"]; ok {
				joints, _ = readJointsAccessor(&doc, buffers, ji)
			}
			var weights [][4]float32
			if wi, ok := prim.Attributes["WEIGHTS_0"]; ok {
				weights, _ = readVec4Accessor(&doc, buffers, wi)
			}
			var targets []GLTFMorphTarget
			if len(prim.Targets) > 0 {
				hasAnyRigOrMorph = true
				targets = make([]GLTFMorphTarget, len(prim.Targets))
				for ti, tgt := range prim.Targets {
					if pi, ok := tgt["POSITION"]; ok {
						targets[ti].Positions, _ = readVec3Accessor(&doc, buffers, pi)
					}
					if ni, ok := tgt["NORMAL"]; ok {
						targets[ti].Normals, _ = readVec3Accessor(&doc, buffers, ni)
					}
				}
			}
			var indices []uint32
			if prim.Indices != nil {
				indices, err = readIndexAccessor(&doc, buffers, *prim.Indices)
				if err != nil {
					continue
				}
			} else {
				indices = make([]uint32, nVerts)
				for k := range nVerts {
					indices[k] = uint32(k)
				}
			}
			if len(normals) != nVerts {
				normals = computeSmoothNormals(positions, indices)
			}
			verts := make([]hk.Vertex3D, nVerts)
			for k := range nVerts {
				verts[k].Pos = positions[k]
				verts[k].Normal = normals[k]
				if k < len(uvs) {
					verts[k].UV = uvs[k]
				}
			}
			mat := defaultMat
			if prim.Material != nil && *prim.Material >= 0 && *prim.Material < len(materials) {
				mat = materials[*prim.Material]
			}
			builtMeshes[mi] = append(builtMeshes[mi], GLTFPrimitive{
				StaticMesh: hk.NewMesh3D(verts, tangents, indices),
				Vertices:   verts,
				Tangents:   tangents,
				Indices:    indices,
				Joints:     joints,
				Weights:    weights,
				Targets:    targets,
				Material:   mat,
			})
		}
	}

	// Parse nodes, skins, and animations for rigged glTF evaluation.
	nodes := make([]GLTFNode, len(doc.Nodes))
	for i := range doc.Nodes {
		nd := &doc.Nodes[i]
		gn := GLTFNode{
			Name:      nd.Name,
			Parent:    -1,
			Children:  nd.Children,
			Mesh:      -1,
			Skin:      -1,
			RestRot:   [4]float32{0, 0, 0, 1},
			RestScale: [3]float32{1, 1, 1},
		}
		if nd.Mesh != nil {
			gn.Mesh = *nd.Mesh
		}
		if nd.Skin != nil {
			gn.Skin = *nd.Skin
		}
		if len(nd.Matrix) == 16 {
			gn.HasMatrix = true
			for k := range 16 {
				gn.RestMatrix[k] = float32(nd.Matrix[k])
			}
		} else {
			if len(nd.Translation) >= 3 {
				gn.RestTrans = [3]float32{float32(nd.Translation[0]), float32(nd.Translation[1]), float32(nd.Translation[2])}
			}
			if len(nd.Rotation) >= 4 {
				gn.RestRot = quatNormf([4]float32{float32(nd.Rotation[0]), float32(nd.Rotation[1]), float32(nd.Rotation[2]), float32(nd.Rotation[3])})
			}
			if len(nd.Scale) >= 3 {
				gn.RestScale = [3]float32{float32(nd.Scale[0]), float32(nd.Scale[1]), float32(nd.Scale[2])}
			}
		}
		if len(nd.Weights) > 0 {
			gn.RestWeights = make([]float32, len(nd.Weights))
			for k, w := range nd.Weights {
				gn.RestWeights[k] = float32(w)
			}
		} else if gn.Mesh >= 0 && gn.Mesh < len(doc.Meshes) && len(doc.Meshes[gn.Mesh].Weights) > 0 {
			mw := doc.Meshes[gn.Mesh].Weights
			gn.RestWeights = make([]float32, len(mw))
			for k, w := range mw {
				gn.RestWeights[k] = float32(w)
			}
		}
		nodes[i] = gn
	}
	for i := range nodes {
		for _, ch := range nodes[i].Children {
			if ch >= 0 && ch < len(nodes) {
				nodes[ch].Parent = i
			}
		}
	}

	skins := make([]GLTFSkin, len(doc.Skins))
	for i, sk := range doc.Skins {
		gs := GLTFSkin{Name: sk.Name, Skeleton: -1, Joints: sk.Joints}
		if sk.Skeleton != nil {
			gs.Skeleton = *sk.Skeleton
		}
		if sk.InverseBindMatrices != nil {
			gs.InverseBind, _ = readMat4Accessor(&doc, buffers, *sk.InverseBindMatrices)
		}
		skins[i] = gs
	}

	anims := make([]GLTFAnimation, len(doc.Animations))
	for i, an := range doc.Animations {
		ga := GLTFAnimation{Name: an.Name}
		for _, ch := range an.Channels {
			if ch.Target.Node == nil || ch.Sampler < 0 || ch.Sampler >= len(an.Samplers) {
				continue
			}
			smp := an.Samplers[ch.Sampler]
			times, err := readScalarAccessor(&doc, buffers, smp.Input)
			if err != nil || len(times) == 0 {
				continue
			}
			vals, stride, err := readAnimOutputAccessor(&doc, buffers, smp.Output, len(times), smp.Interpolation)
			if err != nil || stride <= 0 {
				continue
			}
			interp := smp.Interpolation
			if interp == "" {
				interp = "LINEAR"
			}
			if lastT := times[len(times)-1]; lastT > ga.Duration {
				ga.Duration = lastT
			}
			ga.Channels = append(ga.Channels, GLTFAnimChannel{
				Node:          *ch.Target.Node,
				Path:          ch.Target.Path,
				Interpolation: interp,
				Times:         times,
				Values:        vals,
				Stride:        stride,
			})
		}
		anims[i] = ga
	}

	// Traverse scene hierarchy and flatten parts with world transforms + bounds.
	model := &Model3D{
		BoundsMin:  [3]float32{math.MaxFloat32, math.MaxFloat32, math.MaxFloat32},
		BoundsMax:  [3]float32{-math.MaxFloat32, -math.MaxFloat32, -math.MaxFloat32},
		Nodes:      nodes,
		MeshPrims:  builtMeshes,
		Skins:      skins,
		Animations: anims,
		IsRigged:   hasAnyRigOrMorph,
	}
	ident := [16]float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
	var walkNode func(idx int, parent [16]float32)
	walkNode = func(idx int, parent [16]float32) {
		if idx < 0 || idx >= len(doc.Nodes) {
			return
		}
		model.SceneOrder = append(model.SceneOrder, idx)
		nd := doc.Nodes[idx]
		local := nodeLocalMatrix(&nd)
		world := mulMat4Col(parent, local)
		if nd.Mesh != nil && *nd.Mesh >= 0 && *nd.Mesh < len(builtMeshes) {
			for _, bp := range builtMeshes[*nd.Mesh] {
				model.Parts = append(model.Parts, ModelPart{
					Mesh: bp.StaticMesh, Material: bp.Material, LocalWorld: world,
				})
				for _, p := range [][3]float32{{world[12], world[13], world[14]}} {
					for k := range 3 {
						if p[k] < model.BoundsMin[k] {
							model.BoundsMin[k] = p[k]
						}
						if p[k] > model.BoundsMax[k] {
							model.BoundsMax[k] = p[k]
						}
					}
				}
			}
		}
		for _, ch := range nd.Children {
			walkNode(ch, world)
		}
	}

	sceneIdx := 0
	if doc.Scene != nil {
		sceneIdx = *doc.Scene
	}
	if sceneIdx >= 0 && sceneIdx < len(doc.Scenes) {
		for _, rootNode := range doc.Scenes[sceneIdx].Nodes {
			walkNode(rootNode, ident)
		}
	} else {
		for i := range doc.Nodes {
			walkNode(i, ident)
		}
	}
	if len(model.Parts) == 0 {
		model.BoundsMin = [3]float32{}
		model.BoundsMax = [3]float32{}
	}
	return model, nil
}

func loadGLTFURI(uri, baseDir string) ([]byte, error) {
	if strings.HasPrefix(uri, "data:") {
		comma := strings.IndexByte(uri, ',')
		if comma < 0 {
			return nil, errors.New("malformed data URI")
		}
		return base64.StdEncoding.DecodeString(uri[comma+1:])
	}
	return os.ReadFile(filepath.Join(baseDir, filepath.FromSlash(uri)))
}

func gltfWrap(mode int) hk.Wrap3D {
	switch mode {
	case 33071: // CLAMP_TO_EDGE
		return hk.WrapClamp
	case 33648: // MIRRORED_REPEAT
		return hk.WrapMirror
	default: // 10497 REPEAT or 0 default
		return hk.WrapRepeat
	}
}

func asF32(v any, def float32) float32 {
	if f, ok := v.(float64); ok {
		return float32(f)
	}
	return def
}

func accessorSlice(doc *gltfDoc, buffers [][]byte, idx int) ([]byte, int, gltfAccessor, error) {
	if idx < 0 || idx >= len(doc.Accessors) {
		return nil, 0, gltfAccessor{}, fmt.Errorf("accessor %d out of range", idx)
	}
	acc := doc.Accessors[idx]
	if acc.BufferView == nil || *acc.BufferView < 0 || *acc.BufferView >= len(doc.BufferViews) {
		return nil, 0, acc, fmt.Errorf("accessor %d missing bufferView", idx)
	}
	bv := doc.BufferViews[*acc.BufferView]
	if bv.Buffer < 0 || bv.Buffer >= len(buffers) {
		return nil, 0, acc, fmt.Errorf("bufferView %d invalid buffer", *acc.BufferView)
	}
	buf := buffers[bv.Buffer]
	start := bv.ByteOffset + acc.ByteOffset
	if start < 0 || start > len(buf) {
		return nil, 0, acc, errors.New("accessor offset out of bounds")
	}
	return buf[start:], bv.ByteStride, acc, nil
}

func readFloat32Comp(b []byte, compType int, norm bool) float32 {
	switch compType {
	case 5126: // FLOAT
		return math.Float32frombits(binary.LittleEndian.Uint32(b))
	case 5121: // UNSIGNED_BYTE
		v := float32(b[0])
		if norm {
			return v / 255.0
		}
		return v
	case 5123: // UNSIGNED_SHORT
		v := float32(binary.LittleEndian.Uint16(b))
		if norm {
			return v / 65535.0
		}
		return v
	case 5122: // SHORT
		v := float32(int16(binary.LittleEndian.Uint16(b)))
		if norm {
			return max(v/32767.0, -1)
		}
		return v
	case 5120: // BYTE
		v := float32(int8(b[0]))
		if norm {
			return max(v/127.0, -1)
		}
		return v
	default:
		return 0
	}
}

func compByteSize(compType int) int {
	switch compType {
	case 5120, 5121:
		return 1
	case 5122, 5123:
		return 2
	default:
		return 4
	}
}

func readVec2Accessor(doc *gltfDoc, buffers [][]byte, idx int) ([][2]float32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * 2
	}
	out := make([][2]float32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs*2 > len(raw) {
			break
		}
		out[i] = [2]float32{readFloat32Comp(raw[o:], acc.ComponentType, acc.Normalized), readFloat32Comp(raw[o+cs:], acc.ComponentType, acc.Normalized)}
	}
	return out, nil
}

func readVec3Accessor(doc *gltfDoc, buffers [][]byte, idx int) ([][3]float32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * 3
	}
	out := make([][3]float32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs*3 > len(raw) {
			break
		}
		out[i] = [3]float32{
			readFloat32Comp(raw[o:], acc.ComponentType, acc.Normalized),
			readFloat32Comp(raw[o+cs:], acc.ComponentType, acc.Normalized),
			readFloat32Comp(raw[o+2*cs:], acc.ComponentType, acc.Normalized),
		}
	}
	return out, nil
}

func readVec4Accessor(doc *gltfDoc, buffers [][]byte, idx int) ([][4]float32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * 4
	}
	out := make([][4]float32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs*4 > len(raw) {
			break
		}
		out[i] = [4]float32{
			readFloat32Comp(raw[o:], acc.ComponentType, acc.Normalized),
			readFloat32Comp(raw[o+cs:], acc.ComponentType, acc.Normalized),
			readFloat32Comp(raw[o+2*cs:], acc.ComponentType, acc.Normalized),
			readFloat32Comp(raw[o+3*cs:], acc.ComponentType, acc.Normalized),
		}
	}
	return out, nil
}

func readIndexAccessor(doc *gltfDoc, buffers [][]byte, idx int) ([]uint32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs
	}
	out := make([]uint32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs > len(raw) {
			break
		}
		switch acc.ComponentType {
		case 5121:
			out[i] = uint32(raw[o])
		case 5123:
			out[i] = uint32(binary.LittleEndian.Uint16(raw[o:]))
		case 5125:
			out[i] = binary.LittleEndian.Uint32(raw[o:])
		}
	}
	return out, nil
}

func readJointsAccessor(doc *gltfDoc, buffers [][]byte, idx int) ([][4]uint16, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * 4
	}
	out := make([][4]uint16, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs*4 > len(raw) {
			break
		}
		for k := range 4 {
			switch acc.ComponentType {
			case 5121: // UNSIGNED_BYTE
				out[i][k] = uint16(raw[o+k])
			case 5123: // UNSIGNED_SHORT
				out[i][k] = binary.LittleEndian.Uint16(raw[o+k*2:])
			case 5125: // UNSIGNED_INT
				out[i][k] = uint16(binary.LittleEndian.Uint32(raw[o+k*4:]))
			}
		}
	}
	return out, nil
}

func readScalarAccessor(doc *gltfDoc, buffers [][]byte, idx int) ([]float32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs
	}
	out := make([]float32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs > len(raw) {
			break
		}
		out[i] = readFloat32Comp(raw[o:], acc.ComponentType, acc.Normalized)
	}
	return out, nil
}

func readMat4Accessor(doc *gltfDoc, buffers [][]byte, idx int) ([][16]float32, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, err
	}
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * 16
	}
	out := make([][16]float32, acc.Count)
	for i := range acc.Count {
		o := i * stride
		if o+cs*16 > len(raw) {
			break
		}
		for k := range 16 {
			out[i][k] = readFloat32Comp(raw[o+k*cs:], acc.ComponentType, acc.Normalized)
		}
	}
	return out, nil
}

func accessorNumComponents(typ string) int {
	switch typ {
	case "VEC2":
		return 2
	case "VEC3":
		return 3
	case "VEC4":
		return 4
	case "MAT4":
		return 16
	default:
		return 1
	}
}

func readAnimOutputAccessor(doc *gltfDoc, buffers [][]byte, idx, nTimes int, interp string) ([]float32, int, error) {
	raw, stride, acc, err := accessorSlice(doc, buffers, idx)
	if err != nil {
		return nil, 0, err
	}
	nc := accessorNumComponents(acc.Type)
	cs := compByteSize(acc.ComponentType)
	if stride == 0 {
		stride = cs * nc
	}
	out := make([]float32, acc.Count*nc)
	for i := range acc.Count {
		o := i * stride
		if o+cs*nc > len(raw) {
			break
		}
		for k := range nc {
			out[i*nc+k] = readFloat32Comp(raw[o+k*cs:], acc.ComponentType, acc.Normalized)
		}
	}
	if nTimes <= 0 {
		return out, nc, nil
	}
	totalPerKey := len(out) / nTimes
	if interp == "CUBICSPLINE" {
		return out, totalPerKey / 3, nil
	}
	return out, totalPerKey, nil
}

func computeSmoothNormals(pos [][3]float32, idxs []uint32) [][3]float32 {
	out := make([][3]float32, len(pos))
	for t := 0; t+2 < len(idxs); t += 3 {
		i0, i1, i2 := idxs[t], idxs[t+1], idxs[t+2]
		if int(i0) >= len(pos) || int(i1) >= len(pos) || int(i2) >= len(pos) {
			continue
		}
		a, b, c := pos[i0], pos[i1], pos[i2]
		e1 := [3]float32{b[0] - a[0], b[1] - a[1], b[2] - a[2]}
		e2 := [3]float32{c[0] - a[0], c[1] - a[1], c[2] - a[2]}
		n := [3]float32{e1[1]*e2[2] - e1[2]*e2[1], e1[2]*e2[0] - e1[0]*e2[2], e1[0]*e2[1] - e1[1]*e2[0]}
		for _, idx := range [3]uint32{i0, i1, i2} {
			out[idx][0] += n[0]
			out[idx][1] += n[1]
			out[idx][2] += n[2]
		}
	}
	for i := range out {
		l := float32(math.Sqrt(float64(out[i][0]*out[i][0] + out[i][1]*out[i][1] + out[i][2]*out[i][2])))
		if l > 1e-6 {
			out[i][0] /= l
			out[i][1] /= l
			out[i][2] /= l
		} else {
			out[i] = [3]float32{0, 1, 0}
		}
	}
	return out
}

func nodeLocalMatrix(nd *gltfNode) [16]float32 {
	if len(nd.Matrix) == 16 {
		var m [16]float32
		for i := range 16 {
			m[i] = float32(nd.Matrix[i])
		}
		return m
	}
	var tx, ty, tz float32
	if len(nd.Translation) >= 3 {
		tx, ty, tz = float32(nd.Translation[0]), float32(nd.Translation[1]), float32(nd.Translation[2])
	}
	qx, qy, qz, qw := float32(0), float32(0), float32(0), float32(1)
	if len(nd.Rotation) >= 4 {
		qx, qy, qz, qw = float32(nd.Rotation[0]), float32(nd.Rotation[1]), float32(nd.Rotation[2]), float32(nd.Rotation[3])
	}
	sx, sy, sz := float32(1), float32(1), float32(1)
	if len(nd.Scale) >= 3 {
		sx, sy, sz = float32(nd.Scale[0]), float32(nd.Scale[1]), float32(nd.Scale[2])
	}
	return lin.ComposeTRS(lin.Vec3{tx, ty, tz}, lin.Quat{qx, qy, qz, qw}, lin.Vec3{sx, sy, sz})
}

func mulMat4Col(a, b [16]float32) [16]float32 { return lin.Mat4(a).Mul(b) }
