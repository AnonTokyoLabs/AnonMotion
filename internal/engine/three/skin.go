package three

import (
	"math"
	"sort"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
)

// GLTFMorphTarget holds sparse or dense per-vertex position/normal deltas for one glTF morph target.
type GLTFMorphTarget struct {
	Positions [][3]float32
	Normals   [][3]float32
}

// GLTFPrimitive holds one renderable primitive inside a glTF mesh (static or rigged/morphed).
type GLTFPrimitive struct {
	StaticMesh *hk.Mesh3D
	Vertices   []hk.Vertex3D
	Tangents   [][4]float32
	Indices    []uint32
	Joints     [][4]uint16
	Weights    [][4]float32
	Targets    []GLTFMorphTarget
	Material   hk.Material3D
}

// GLTFNode holds one node in the glTF scene graph for animated pose evaluation.
type GLTFNode struct {
	Name        string
	Parent      int
	Children    []int
	Mesh        int // -1 if none
	Skin        int // -1 if none
	HasMatrix   bool
	RestMatrix  [16]float32
	RestTrans   [3]float32
	RestRot     [4]float32
	RestScale   [3]float32
	RestWeights []float32
}

// GLTFSkin holds joint node indices and inverse bind matrices for one glTF skin.
type GLTFSkin struct {
	Name        string
	Skeleton    int
	Joints      []int
	InverseBind [][16]float32
}

// GLTFAnimChannel targets one node's translation/rotation/scale/weights via a sampler.
type GLTFAnimChannel struct {
	Node          int
	Path          string // "translation", "rotation", "scale", "weights"
	Interpolation string // "LINEAR", "STEP", "CUBICSPLINE"
	Times         []float32
	Values        []float32 // flat: 3/key (T/S), 4/key (R), M/key (weights); x3 for CUBICSPLINE
	Stride        int       // components per keyframe value (excluding tangents)
}

// GLTFAnimation is one named glTF animation clip.
type GLTFAnimation struct {
	Name     string
	Duration float32
	Channels []GLTFAnimChannel
}

// SkinMesh applies Three.js-compatible 4-bone linear blend skinning in pure Go
// and returns a reusable dynamic hk.Mesh3D (tagged with cacheKey for zero GPU
// buffer churn across frames).
func SkinMesh(
	base *hk.Mesh3D,
	skinIndices []uint32,
	skinWeights []float32,
	boneMatrices []float32,
	bindMatrix [16]float32,
	bindMatrixInv [16]float32,
	cacheKey uint64,
) *hk.Mesh3D {
	if base == nil || base.VertexCount() == 0 {
		return base
	}
	srcVerts := base.Vertices
	srcTans := base.Tangents
	srcIdx := base.Indices
	nVerts := len(srcVerts)
	nBones := len(boneMatrices) / 16
	if nBones == 0 || len(skinIndices) < nVerts*4 || len(skinWeights) < nVerts*4 {
		return base
	}

	// Pre-combine Three.js skinning transform per bone: M_i = bindMatrixInv * boneMat[i] * bindMatrix.
	useBind := bindMatrix != ([16]float32{}) && !isIdentMat4(bindMatrix)
	combined := make([][16]float32, nBones)
	for b := range nBones {
		var bm [16]float32
		copy(bm[:], boneMatrices[b*16:b*16+16])
		if useBind {
			combined[b] = mulMat4Col(bindMatrixInv, mulMat4Col(bm, bindMatrix))
		} else {
			combined[b] = bm
		}
	}

	outVerts := make([]hk.Vertex3D, nVerts)
	var outTans [][4]float32
	hasTan := len(srcTans) == nVerts
	if hasTan {
		outTans = make([][4]float32, nVerts)
	}

	for i := range nVerts {
		sv := srcVerts[i]
		p := sv.Pos
		n := sv.Normal
		base4 := i * 4
		var px, py, pz, nx, ny, nz, tx, ty, tz, wSum float32
		for k := range 4 {
			w := skinWeights[base4+k]
			if w == 0 {
				continue
			}
			bi := int(skinIndices[base4+k])
			if bi < 0 || bi >= nBones {
				continue
			}
			m := combined[bi]
			px += (m[0]*p[0] + m[4]*p[1] + m[8]*p[2] + m[12]) * w
			py += (m[1]*p[0] + m[5]*p[1] + m[9]*p[2] + m[13]) * w
			pz += (m[2]*p[0] + m[6]*p[1] + m[10]*p[2] + m[14]) * w
			nx += (m[0]*n[0] + m[4]*n[1] + m[8]*n[2]) * w
			ny += (m[1]*n[0] + m[5]*n[1] + m[9]*n[2]) * w
			nz += (m[2]*n[0] + m[6]*n[1] + m[10]*n[2]) * w
			if hasTan {
				t := srcTans[i]
				tx += (m[0]*t[0] + m[4]*t[1] + m[8]*t[2]) * w
				ty += (m[1]*t[0] + m[5]*t[1] + m[9]*t[2]) * w
				tz += (m[2]*t[0] + m[6]*t[1] + m[10]*t[2]) * w
			}
			wSum += w
		}
		if wSum > 1e-6 {
			invW := 1.0 / wSum
			p = [3]float32{px * invW, py * invW, pz * invW}
			n = norm3f([3]float32{nx, ny, nz})
			if hasTan {
				tn := norm3f([3]float32{tx, ty, tz})
				outTans[i] = [4]float32{tn[0], tn[1], tn[2], srcTans[i][3]}
			}
		} else if hasTan {
			outTans[i] = srcTans[i]
		}
		outVerts[i] = hk.Vertex3D{Pos: p, Normal: n, UV: sv.UV}
	}

	if cacheKey != 0 {
		return hk.NewDynamicMesh3D(cacheKey, outVerts, outTans, srcIdx)
	}
	return hk.NewMesh3D(outVerts, outTans, srcIdx)
}

// EvaluateGLTF evaluates an animated/skinned/morphed glTF 2.0 Model3D at timeSec
// and emits ready-to-submit hk.DrawCmd3D slices.
func EvaluateGLTF(
	model *Model3D,
	animName string,
	animIndex int,
	timeSec float64,
	loop bool,
	morphWeights []float32,
	parentInsts []hk.Instance3D,
	cacheKey uint64,
	renderOrder int32,
	castShadow, recvShadow bool,
) []hk.DrawCmd3D {
	if model == nil || len(parentInsts) == 0 {
		return nil
	}
	// Resolve animation clip (if requested or available).
	var clip *GLTFAnimation
	if len(model.Animations) > 0 {
		if animName != "" {
			for i := range model.Animations {
				if model.Animations[i].Name == animName {
					clip = &model.Animations[i]
					break
				}
			}
		} else if animIndex >= 0 && animIndex < len(model.Animations) {
			clip = &model.Animations[animIndex]
		}
	}

	// Fast static path when no animation, no skinning, and no morph overrides.
	if clip == nil && !model.IsRigged && len(morphWeights) == 0 {
		draws := make([]hk.DrawCmd3D, 0, len(model.Parts))
		for _, part := range model.Parts {
			partInsts := make([]hk.Instance3D, len(parentInsts))
			for k, in := range parentInsts {
				partInsts[k] = in
				partInsts[k].World = MulMat4Col(in.World, part.LocalWorld)
			}
			draws = append(draws, hk.DrawCmd3D{
				Mesh: part.Mesh, Material: part.Material, Instances: partInsts,
				RenderOrder: renderOrder, CastShadow: castShadow, ReceiveShadow: recvShadow,
			})
		}
		return draws
	}

	nNodes := len(model.Nodes)
	trans := make([][3]float32, nNodes)
	rots := make([][4]float32, nNodes)
	scales := make([][3]float32, nNodes)
	useMat := make([]bool, nNodes)
	weights := make([][]float32, nNodes)
	for i := range nNodes {
		nd := &model.Nodes[i]
		trans[i] = nd.RestTrans
		rots[i] = nd.RestRot
		scales[i] = nd.RestScale
		useMat[i] = nd.HasMatrix
		if len(nd.RestWeights) > 0 {
			weights[i] = append([]float32(nil), nd.RestWeights...)
		}
	}

	if clip != nil {
		t := float32(timeSec)
		if clip.Duration > 1e-6 {
			if loop {
				t = float32(math.Mod(timeSec, float64(clip.Duration)))
				if t < 0 {
					t += clip.Duration
				}
			} else if t < 0 {
				t = 0
			} else if t > clip.Duration {
				t = clip.Duration
			}
		}
		for ci := range clip.Channels {
			ch := &clip.Channels[ci]
			ni := ch.Node
			if ni < 0 || ni >= nNodes || len(ch.Times) == 0 || ch.Stride <= 0 {
				continue
			}
			useMat[ni] = false
			switch ch.Path {
			case "translation":
				v := evalGLTFChannelVec(ch, t, false)
				if len(v) >= 3 {
					trans[ni] = [3]float32{v[0], v[1], v[2]}
				}
			case "scale":
				v := evalGLTFChannelVec(ch, t, false)
				if len(v) >= 3 {
					scales[ni] = [3]float32{v[0], v[1], v[2]}
				}
			case "rotation":
				v := evalGLTFChannelVec(ch, t, true)
				if len(v) >= 4 {
					rots[ni] = quatNormf([4]float32{v[0], v[1], v[2], v[3]})
				}
			case "weights":
				v := evalGLTFChannelVec(ch, t, false)
				if len(v) > 0 {
					weights[ni] = v
				}
			}
		}
	}

	// Compute world matrices for all nodes via scene root traversal.
	worlds := make([][16]float32, nNodes)
	computed := make([]bool, nNodes)
	ident := [16]float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}
	var evalWorld func(ni int) [16]float32
	evalWorld = func(ni int) [16]float32 {
		if ni < 0 || ni >= nNodes {
			return ident
		}
		if computed[ni] {
			return worlds[ni]
		}
		var local [16]float32
		if useMat[ni] {
			local = model.Nodes[ni].RestMatrix
		} else {
			local = trsMat4(trans[ni], rots[ni], scales[ni])
		}
		if p := model.Nodes[ni].Parent; p >= 0 {
			worlds[ni] = mulMat4Col(evalWorld(p), local)
		} else {
			worlds[ni] = local
		}
		computed[ni] = true
		return worlds[ni]
	}
	for i := range nNodes {
		evalWorld(i)
	}

	// Emit draw commands for every node that references a mesh.
	var draws []hk.DrawCmd3D
	partSlot := uint64(0)
	for _, ni := range model.SceneOrder {
		if ni < 0 || ni >= nNodes {
			continue
		}
		nd := &model.Nodes[ni]
		if nd.Mesh < 0 || nd.Mesh >= len(model.MeshPrims) {
			continue
		}
		prims := model.MeshPrims[nd.Mesh]
		meshWorld := worlds[ni]
		var invMeshWorld [16]float32
		var jointMats [][16]float32
		hasSkin := nd.Skin >= 0 && nd.Skin < len(model.Skins)
		if hasSkin {
			skin := &model.Skins[nd.Skin]
			invMeshWorld = invertMat4Col(meshWorld)
			jointMats = make([][16]float32, len(skin.Joints))
			for j, jNode := range skin.Joints {
				jw := ident
				if jNode >= 0 && jNode < nNodes {
					jw = worlds[jNode]
				}
				ibm := ident
				if j < len(skin.InverseBind) {
					ibm = skin.InverseBind[j]
				}
				jointMats[j] = mulMat4Col(invMeshWorld, mulMat4Col(jw, ibm))
			}
		}

		activeW := weights[ni]
		if len(morphWeights) > 0 {
			activeW = morphWeights
		}

		for pi := range prims {
			pr := &prims[pi]
			partSlot++
			mesh := pr.StaticMesh
			needsMorph := len(pr.Targets) > 0 && hasNonZeroWeights(activeW)
			needsSkin := hasSkin && len(pr.Joints) == len(pr.Vertices) && len(pr.Weights) == len(pr.Vertices)
			if needsMorph || needsSkin {
				mesh = deformGLTFPrim(pr, activeW, jointMats, needsSkin, cacheKey+partSlot)
			}
			partInsts := make([]hk.Instance3D, len(parentInsts))
			for k, in := range parentInsts {
				partInsts[k] = in
				partInsts[k].World = MulMat4Col(in.World, meshWorld)
			}
			draws = append(draws, hk.DrawCmd3D{
				Mesh: mesh, Material: pr.Material, Instances: partInsts,
				RenderOrder: renderOrder, CastShadow: castShadow, ReceiveShadow: recvShadow,
			})
		}
	}
	return draws
}

func deformGLTFPrim(pr *GLTFPrimitive, morphW []float32, jointMats [][16]float32, doSkin bool, cacheKey uint64) *hk.Mesh3D {
	nVerts := len(pr.Vertices)
	outVerts := make([]hk.Vertex3D, nVerts)
	copy(outVerts, pr.Vertices)

	// 1. Apply morph target deltas first.
	for ti, w := range morphW {
		if ti >= len(pr.Targets) || math.Abs(float64(w)) < 1e-5 {
			continue
		}
		tgt := &pr.Targets[ti]
		for i := range min(len(tgt.Positions), nVerts) {
			outVerts[i].Pos[0] += tgt.Positions[i][0] * w
			outVerts[i].Pos[1] += tgt.Positions[i][1] * w
			outVerts[i].Pos[2] += tgt.Positions[i][2] * w
		}
		for i := range min(len(tgt.Normals), nVerts) {
			outVerts[i].Normal[0] += tgt.Normals[i][0] * w
			outVerts[i].Normal[1] += tgt.Normals[i][1] * w
			outVerts[i].Normal[2] += tgt.Normals[i][2] * w
		}
	}

	// 2. Apply LBS skinning.
	var outTans [][4]float32
	if len(pr.Tangents) == nVerts {
		outTans = make([][4]float32, nVerts)
		copy(outTans, pr.Tangents)
	}
	if doSkin {
		nJoints := len(jointMats)
		for i := range nVerts {
			p := outVerts[i].Pos
			n := outVerts[i].Normal
			js := pr.Joints[i]
			ws := pr.Weights[i]
			var px, py, pz, nx, ny, nz, tx, ty, tz, wSum float32
			for k := range 4 {
				w := ws[k]
				if w == 0 {
					continue
				}
				ji := int(js[k])
				if ji < 0 || ji >= nJoints {
					continue
				}
				m := jointMats[ji]
				px += (m[0]*p[0] + m[4]*p[1] + m[8]*p[2] + m[12]) * w
				py += (m[1]*p[0] + m[5]*p[1] + m[9]*p[2] + m[13]) * w
				pz += (m[2]*p[0] + m[6]*p[1] + m[10]*p[2] + m[14]) * w
				nx += (m[0]*n[0] + m[4]*n[1] + m[8]*n[2]) * w
				ny += (m[1]*n[0] + m[5]*n[1] + m[9]*n[2]) * w
				nz += (m[2]*n[0] + m[6]*n[1] + m[10]*n[2]) * w
				if outTans != nil {
					t := outTans[i]
					tx += (m[0]*t[0] + m[4]*t[1] + m[8]*t[2]) * w
					ty += (m[1]*t[0] + m[5]*t[1] + m[9]*t[2]) * w
					tz += (m[2]*t[0] + m[6]*t[1] + m[10]*t[2]) * w
				}
				wSum += w
			}
			if wSum > 1e-6 {
				invW := 1.0 / wSum
				outVerts[i].Pos = [3]float32{px * invW, py * invW, pz * invW}
				outVerts[i].Normal = norm3f([3]float32{nx, ny, nz})
				if outTans != nil {
					tn := norm3f([3]float32{tx, ty, tz})
					outTans[i] = [4]float32{tn[0], tn[1], tn[2], outTans[i][3]}
				}
			}
		}
	} else {
		for i := range nVerts {
			outVerts[i].Normal = norm3f(outVerts[i].Normal)
		}
	}

	if cacheKey != 0 {
		return hk.NewDynamicMesh3D(cacheKey, outVerts, outTans, pr.Indices)
	}
	return hk.NewMesh3D(outVerts, outTans, pr.Indices)
}

func evalGLTFChannelVec(ch *GLTFAnimChannel, t float32, isQuat bool) []float32 {
	times := ch.Times
	stride := ch.Stride
	n := len(times)
	cubic := ch.Interpolation == "CUBICSPLINE"
	keySize := stride
	valOff := 0
	if cubic {
		keySize = stride * 3
		valOff = stride
	}
	sliceKey := func(idx int) []float32 {
		base := idx*keySize + valOff
		if base+stride > len(ch.Values) {
			return nil
		}
		return ch.Values[base : base+stride]
	}
	if n == 1 || t <= times[0] {
		return append([]float32(nil), sliceKey(0)...)
	}
	if t >= times[n-1] {
		return append([]float32(nil), sliceKey(n-1)...)
	}
	i1 := sort.Search(n, func(i int) bool { return times[i] > t })
	i0 := i1 - 1
	if ch.Interpolation == "STEP" {
		return append([]float32(nil), sliceKey(i0)...)
	}
	dt := times[i1] - times[i0]
	if dt <= 1e-7 {
		return append([]float32(nil), sliceKey(i1)...)
	}
	s := (t - times[i0]) / dt
	out := make([]float32, stride)

	if cubic {
		b0 := i0 * keySize
		b1 := i1 * keySize
		if b1+keySize > len(ch.Values) {
			return append([]float32(nil), sliceKey(i0)...)
		}
		s2 := s * s
		s3 := s2 * s
		h00 := 2*s3 - 3*s2 + 1
		h10 := s3 - 2*s2 + s
		h01 := -2*s3 + 3*s2
		h11 := s3 - s2
		for k := range stride {
			v0 := ch.Values[b0+stride+k]
			outT0 := ch.Values[b0+2*stride+k] * dt
			inT1 := ch.Values[b1+k] * dt
			v1 := ch.Values[b1+stride+k]
			out[k] = h00*v0 + h10*outT0 + h01*v1 + h11*inT1
		}
		return out
	}

	v0 := sliceKey(i0)
	v1 := sliceKey(i1)
	if v0 == nil || v1 == nil {
		return out
	}
	if isQuat && stride == 4 {
		q := quatSlerpf([4]float32{v0[0], v0[1], v0[2], v0[3]}, [4]float32{v1[0], v1[1], v1[2], v1[3]}, s)
		copy(out, q[:])
		return out
	}
	for k := range stride {
		out[k] = v0[k] + (v1[k]-v0[k])*s
	}
	return out
}

func hasNonZeroWeights(w []float32) bool {
	for _, x := range w {
		if math.Abs(float64(x)) > 1e-5 {
			return true
		}
	}
	return false
}

func isIdentMat4(m [16]float32) bool                   { return lin.Mat4(m).IsIdentity() }
func norm3f(v [3]float32) [3]float32                   { return lin.Vec3(v).Norm() }
func quatNormf(q [4]float32) [4]float32                { return lin.Quat(q).Norm() }
func quatSlerpf(a, b [4]float32, t float32) [4]float32 { return lin.Quat(a).Slerp(b, t) }
func trsMat4(t [3]float32, q [4]float32, s [3]float32) [16]float32 {
	return lin.ComposeTRS(t, q, s)
}
func invertMat4Col(m [16]float32) [16]float32 { return lin.Mat4(m).Invert() }
