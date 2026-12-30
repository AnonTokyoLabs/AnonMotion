package three_test

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"math"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/three"
	"github.com/AnonTokyoLabs/haruhikage/scene3d"
)

func identMat4() [16]float32 {
	return [16]float32{
		1, 0, 0, 0,
		0, 1, 0, 0,
		0, 0, 1, 0,
		0, 0, 0, 1,
	}
}

func TestSkinMeshLBS(t *testing.T) {
	base := scene3d.NewMesh([]scene3d.Vertex{
		{Pos: [3]float32{0, 0, 0}, Normal: [3]float32{0, 0, 1}, UV: [2]float32{0, 0}},
		{Pos: [3]float32{0, 2, 0}, Normal: [3]float32{1, 0, 0}, UV: [2]float32{0, 1}},
		{Pos: [3]float32{1, 0, 0}, Normal: [3]float32{0, 0, 1}, UV: [2]float32{1, 0}},
	}, nil, []uint32{0, 1, 2})

	skinIdx := []uint32{
		0, 0, 0, 0, // v0 bound to bone 0
		1, 0, 0, 0, // v1 bound to bone 1
		0, 1, 0, 0, // v2 blended 50/50
	}
	skinWt := []float32{
		1, 0, 0, 0,
		1, 0, 0, 0,
		0.5, 0.5, 0, 0,
	}

	// Bone 0: identity; Bone 1: 90 deg CCW around +Z: (x, y) -> (-y, x)
	b0 := identMat4()
	b1 := [16]float32{
		0, 1, 0, 0,
		-1, 0, 0, 0,
		0, 0, 1, 0,
		0, 0, 0, 1,
	}
	bones := append(b0[:], b1[:]...)

	const key = uint64(0x12345)
	deformed := three.SkinMesh(base, skinIdx, skinWt, bones, identMat4(), identMat4(), key)
	if deformed.CacheKey() != key {
		t.Fatalf("expected CacheKey %#x, got %#x", key, deformed.CacheKey())
	}
	verts := deformed.Vertices
	// v1 (0,2,0) rotated +90 deg around Z -> (-2, 0, 0), normal (1,0,0) -> (0,1,0)
	if math.Abs(float64(verts[1].Pos[0]+2)) > 1e-4 || math.Abs(float64(verts[1].Pos[1])) > 1e-4 {
		t.Fatalf("v1 skin pos mismatch: got %v, want (-2,0,0)", verts[1].Pos)
	}
	if math.Abs(float64(verts[1].Normal[1]-1)) > 1e-4 {
		t.Fatalf("v1 skin normal mismatch: got %v, want (0,1,0)", verts[1].Normal)
	}
	// v2 (1,0,0) 50% ident (1,0,0) + 50% rot90 (0,1,0) -> (0.5, 0.5, 0)
	if math.Abs(float64(verts[2].Pos[0]-0.5)) > 1e-4 || math.Abs(float64(verts[2].Pos[1]-0.5)) > 1e-4 {
		t.Fatalf("v2 blended skin pos mismatch: got %v, want (0.5,0.5,0)", verts[2].Pos)
	}
}

func buildTestSkinnedGLB(t *testing.T) []byte {
	t.Helper()
	var bin bytes.Buffer
	appendF32 := func(vals ...float32) (off, length int) {
		for bin.Len()%4 != 0 {
			bin.WriteByte(0)
		}
		off = bin.Len()
		for _, v := range vals {
			_ = binary.Write(&bin, binary.LittleEndian, v)
		}
		return off, bin.Len() - off
	}
	appendU16 := func(vals ...uint16) (off, length int) {
		for bin.Len()%4 != 0 {
			bin.WriteByte(0)
		}
		off = bin.Len()
		for _, v := range vals {
			_ = binary.Write(&bin, binary.LittleEndian, v)
		}
		return off, bin.Len() - off
	}

	// 3 vertices forming a triangle; v0/v2 bound to joint 0, v1=(0,2,0) bound to joint 1 + morph target (+0, +1, 0)
	posOff, posLen := appendF32(
		0, 0, 0,
		0, 2, 0,
		1, 0, 0,
	)
	nrmOff, nrmLen := appendF32(
		0, 0, 1,
		0, 0, 1,
		0, 0, 1,
	)
	jntOff, jntLen := appendU16(
		0, 0, 0, 0,
		1, 0, 0, 0,
		0, 0, 0, 0,
	)
	wgtOff, wgtLen := appendF32(
		1, 0, 0, 0,
		1, 0, 0, 0,
		1, 0, 0, 0,
	)
	idxOff, idxLen := appendU16(0, 1, 2)
	morphOff, morphLen := appendF32(
		0, 0, 0,
		0, 1, 0, // v1 shifts +1 along Y when morph weight == 1
		0, 0, 0,
	)
	// Two identity inverse bind matrices
	id := identMat4()
	ibmVals := append(append([]float32(nil), id[:]...), id[:]...)
	ibmOff, ibmLen := appendF32(ibmVals...)

	// Animation timeline: [0, 1]
	timeOff, timeLen := appendF32(0, 1)
	// Joint 1 rotation: 0 deg -> +90 deg around Z: quat (0, 0, sin(pi/4), cos(pi/4))
	s45 := float32(math.Sin(math.Pi / 4))
	c45 := float32(math.Cos(math.Pi / 4))
	rotOff, rotLen := appendF32(
		0, 0, 0, 1,
		0, 0, s45, c45,
	)
	// Morph weights on mesh node: 0 -> 1
	mwOff, mwLen := appendF32(0, 1)

	for bin.Len()%4 != 0 {
		bin.WriteByte(0)
	}

	doc := map[string]any{
		"asset": map[string]any{"version": "2.0"},
		"scene": 0,
		"scenes": []any{
			map[string]any{"nodes": []int{0, 1}},
		},
		"nodes": []any{
			map[string]any{"name": "RootJoint", "children": []int{2}},  // 0
			map[string]any{"name": "SkinnedTri", "mesh": 0, "skin": 0}, // 1
			map[string]any{"name": "TipJoint"},                         // 2
		},
		"skins": []any{
			map[string]any{
				"name":                "Rig",
				"joints":              []int{0, 2},
				"inverseBindMatrices": 6,
			},
		},
		"meshes": []any{
			map[string]any{
				"weights": []float32{0},
				"primitives": []any{
					map[string]any{
						"attributes": map[string]int{
							"POSITION":  0,
							"NORMAL":    1,
							"JOINTS_0":  2,
							"WEIGHTS_0": 3,
						},
						"indices": 4,
						"targets": []any{
							map[string]int{"POSITION": 5},
						},
					},
				},
			},
		},
		"animations": []any{
			map[string]any{
				"name": "BendAndGrow",
				"samplers": []any{
					map[string]any{"input": 7, "interpolation": "LINEAR", "output": 8},
					map[string]any{"input": 7, "interpolation": "LINEAR", "output": 9},
				},
				"channels": []any{
					map[string]any{"sampler": 0, "target": map[string]any{"node": 2, "path": "rotation"}},
					map[string]any{"sampler": 1, "target": map[string]any{"node": 1, "path": "weights"}},
				},
			},
		},
		"buffers": []any{
			map[string]any{"byteLength": bin.Len()},
		},
		"bufferViews": []any{
			map[string]any{"buffer": 0, "byteOffset": posOff, "byteLength": posLen},
			map[string]any{"buffer": 0, "byteOffset": nrmOff, "byteLength": nrmLen},
			map[string]any{"buffer": 0, "byteOffset": jntOff, "byteLength": jntLen},
			map[string]any{"buffer": 0, "byteOffset": wgtOff, "byteLength": wgtLen},
			map[string]any{"buffer": 0, "byteOffset": idxOff, "byteLength": idxLen},
			map[string]any{"buffer": 0, "byteOffset": morphOff, "byteLength": morphLen},
			map[string]any{"buffer": 0, "byteOffset": ibmOff, "byteLength": ibmLen},
			map[string]any{"buffer": 0, "byteOffset": timeOff, "byteLength": timeLen},
			map[string]any{"buffer": 0, "byteOffset": rotOff, "byteLength": rotLen},
			map[string]any{"buffer": 0, "byteOffset": mwOff, "byteLength": mwLen},
		},
		"accessors": []any{
			map[string]any{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3"},
			map[string]any{"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC3"},
			map[string]any{"bufferView": 2, "componentType": 5123, "count": 3, "type": "VEC4"},
			map[string]any{"bufferView": 3, "componentType": 5126, "count": 3, "type": "VEC4"},
			map[string]any{"bufferView": 4, "componentType": 5123, "count": 3, "type": "SCALAR"},
			map[string]any{"bufferView": 5, "componentType": 5126, "count": 3, "type": "VEC3"},
			map[string]any{"bufferView": 6, "componentType": 5126, "count": 2, "type": "MAT4"},
			map[string]any{"bufferView": 7, "componentType": 5126, "count": 2, "type": "SCALAR"},
			map[string]any{"bufferView": 8, "componentType": 5126, "count": 2, "type": "VEC4"},
			map[string]any{"bufferView": 9, "componentType": 5126, "count": 2, "type": "SCALAR"},
		},
	}

	jsonBytes, err := json.Marshal(doc)
	if err != nil {
		t.Fatalf("marshal glTF json: %v", err)
	}
	for len(jsonBytes)%4 != 0 {
		jsonBytes = append(jsonBytes, ' ')
	}

	var glb bytes.Buffer
	totalLen := uint32(12 + 8 + len(jsonBytes) + 8 + bin.Len())
	_ = binary.Write(&glb, binary.LittleEndian, uint32(0x46546C67))
	_ = binary.Write(&glb, binary.LittleEndian, uint32(2))
	_ = binary.Write(&glb, binary.LittleEndian, totalLen)
	_ = binary.Write(&glb, binary.LittleEndian, uint32(len(jsonBytes)))
	_ = binary.Write(&glb, binary.LittleEndian, uint32(0x4E4F534A))
	glb.Write(jsonBytes)
	_ = binary.Write(&glb, binary.LittleEndian, uint32(bin.Len()))
	_ = binary.Write(&glb, binary.LittleEndian, uint32(0x004E4942))
	glb.Write(bin.Bytes())
	return glb.Bytes()
}

func TestGLTFSkinnedAndMorphAnimation(t *testing.T) {
	glb := buildTestSkinnedGLB(t)
	model, err := three.DecodeGLTF(glb, "")
	if err != nil {
		t.Fatalf("DecodeGLTF failed: %v", err)
	}
	if !model.IsRigged {
		t.Fatalf("expected model.IsRigged == true")
	}
	if len(model.Skins) != 1 || len(model.Animations) != 1 {
		t.Fatalf("expected 1 skin & 1 animation, got skins=%d anims=%d", len(model.Skins), len(model.Animations))
	}

	insts := []scene3d.Instance{{World: identMat4(), Color: [4]float32{1, 1, 1, 1}}}

	// At t=0: morph=0, joint1 rot=0 -> v1 stays at (0, 2, 0)
	draws0 := three.EvaluateGLTF(model, "BendAndGrow", 0, 0.0, false, nil, insts, 77, 0, true, true)
	if len(draws0) != 1 {
		t.Fatalf("t=0 expected 1 draw, got %d", len(draws0))
	}
	v1At0 := draws0[0].Mesh.Vertices[1].Pos
	if math.Abs(float64(v1At0[0])) > 1e-4 || math.Abs(float64(v1At0[1]-2)) > 1e-4 {
		t.Fatalf("t=0 v1 pos mismatch: got %v, want (0,2,0)", v1At0)
	}

	// At t=1: morph=1 -> pre-skin v1=(0, 3, 0), joint1 rot=+90 deg around Z -> (-3, 0, 0)!
	draws1 := three.EvaluateGLTF(model, "BendAndGrow", 0, 1.0, false, nil, insts, 77, 0, true, true)
	if len(draws1) != 1 {
		t.Fatalf("t=1 expected 1 draw, got %d", len(draws1))
	}
	v1At1 := draws1[0].Mesh.Vertices[1].Pos
	if math.Abs(float64(v1At1[0]+3)) > 1e-3 || math.Abs(float64(v1At1[1])) > 1e-3 {
		t.Fatalf("t=1 morphed+skinned v1 pos mismatch: got %v, want (-3,0,0)", v1At1)
	}
}
