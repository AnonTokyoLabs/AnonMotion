package three

import (
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
	"github.com/AnonTokyoLabs/haruhikage/scene3d"
)

// PackInstances builds []scene3d.Instance directly from zero-copy Float32Array
// backing slices, performing optional parentWorld * instMatrix multiplication
// in compiled Go instead of interpreted JS loops.
func PackInstances(parentWorld, matrices, colors, emissives []float32, count int) []scene3d.Instance {
	return PackInstancesInto(nil, parentWorld, matrices, colors, emissives, count)
}

// PackInstancesInto appends count instances into dst (reusing its backing array
// when capacity allows) and returns the newly appended sub-slice plus the grown
// arena slice, eliminating per-draw heap slice allocations in decodeScene3DObject.
func PackInstancesInto(arena []scene3d.Instance, parentWorld, matrices, colors, emissives []float32, count int) []scene3d.Instance {
	if count <= 0 {
		return nil
	}
	maxMat := len(matrices) / 16
	if count > maxMat {
		count = maxMat
	}
	if count <= 0 {
		return nil
	}
	start := len(arena)
	if cap(arena)-start < count {
		out := make([]scene3d.Instance, count)
		packInstancesLoop(out, parentWorld, matrices, colors, emissives, count)
		return out
	}
	out := arena[start : start+count : start+count]
	packInstancesLoop(out, parentWorld, matrices, colors, emissives, count)
	return out
}

func packInstancesLoop(out []scene3d.Instance, parentWorld, matrices, colors, emissives []float32, count int) {
	hasParent := len(parentWorld) >= 16 && !lin.IsIdentityMat4Slice(parentWorld)
	var pw lin.Mat4
	if hasParent {
		copy(pw[:], parentWorld[:16])
	}
	hasCol := len(colors) >= 4
	colN := len(colors) / 4
	hasEmis := len(emissives) >= 4
	emisN := len(emissives) / 4

	for i := 0; i < count; i++ {
		mo := i * 16
		var m [16]float32
		copy(m[:], matrices[mo:mo+16])
		if hasParent {
			m = pw.Mul(m)
		}
		out[i].World = m
		if hasCol && i < colN {
			co := i * 4
			out[i].Color = [4]float32{colors[co], colors[co+1], colors[co+2], colors[co+3]}
		} else {
			out[i].Color = [4]float32{1, 1, 1, 1}
		}
		if hasEmis && i < emisN {
			eo := i * 4
			out[i].Emissive = [4]float32{emissives[eo], emissives[eo+1], emissives[eo+2], emissives[eo+3]}
		}
	}
}

// ComposeMatrices writes count column-major 4x4 TRS matrices into out (len >= count*16)
// from flat Float32Arrays: positions (xyz*N), optional rotations (XYZ Euler rad*N),
// and optional scales (xyz*N or uniform scalar*N).
func ComposeMatrices(positions, rotations, scales []float32, count int, out []float32) {
	hasRot := len(rotations) >= count*3
	scaleStride := 0
	if len(scales) >= count*3 {
		scaleStride = 3
	} else if len(scales) >= count {
		scaleStride = 1
	}
	for i := 0; i < count; i++ {
		px, py, pz := positions[i*3], positions[i*3+1], positions[i*3+2]
		sx, sy, sz := float32(1), float32(1), float32(1)
		if scaleStride == 3 {
			sx, sy, sz = scales[i*3], scales[i*3+1], scales[i*3+2]
		} else if scaleStride == 1 {
			sx = scales[i]
			sy, sz = sx, sx
		}
		o := i * 16
		if !hasRot {
			out[o], out[o+1], out[o+2], out[o+3] = sx, 0, 0, 0
			out[o+4], out[o+5], out[o+6], out[o+7] = 0, sy, 0, 0
			out[o+8], out[o+9], out[o+10], out[o+11] = 0, 0, sz, 0
			out[o+12], out[o+13], out[o+14], out[o+15] = px, py, pz, 1
			continue
		}
		m := lin.ComposeEulerXYZ(
			lin.Vec3{px, py, pz},
			lin.Vec3{rotations[i*3], rotations[i*3+1], rotations[i*3+2]},
			lin.Vec3{sx, sy, sz},
		)
		copy(out[o:o+16], m[:])
	}
}
