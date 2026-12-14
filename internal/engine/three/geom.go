package three

import (
	"encoding/binary"
	"fmt"
	"hash/fnv"
	"math"
	"unsafe"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
)

// Geometry kind IDs shared with stdlib/3d/geom.ts.
const (
	GeomPlane        = 0
	GeomBox          = 1
	GeomSphere       = 2
	GeomCylinder     = 3
	GeomTorus        = 4
	GeomTorusKnot    = 5
	GeomCircle       = 6
	GeomRing         = 7
	GeomLathe        = 8
	GeomCapsule      = 9
	GeomIcosahedron  = 10
	GeomOctahedron   = 11
	GeomTetrahedron  = 12
	GeomDodecahedron = 13
	GeomExtrude      = 14
	GeomTube         = 15
)

// HashGeometrySpec computes a deterministic cache key for a procedural geometry
// call so repeated constructors across workers or frames share one Mesh3D.
func HashGeometrySpec(kind int, params, extra []float32) uint64 {
	h := fnv.New64a()
	var hdr [12]byte
	binary.LittleEndian.PutUint32(hdr[0:], uint32(kind))
	binary.LittleEndian.PutUint32(hdr[4:], uint32(len(params)))
	binary.LittleEndian.PutUint32(hdr[8:], uint32(len(extra)))
	_, _ = h.Write(hdr[:])
	// Domain tag separating procedural spec keys from raw-vertex hashes.
	_, _ = h.Write([]byte("AM3D_PROC_V1"))
	writeF32 := func(s []float32) {
		if len(s) > 0 {
			_, _ = h.Write(unsafe.Slice((*byte)(unsafe.Pointer(&s[0])), len(s)*4))
		}
	}
	writeF32(params)
	writeF32(extra)
	return h.Sum64()
}

func paramAt(p []float32, idx int, def float64) float64 {
	if idx < len(p) && !math.IsNaN(float64(p[idx])) {
		return float64(p[idx])
	}
	return def
}

// BuildGeometry builds any of the 16 built-in Three.js-compatible procedural
// 3D geometries directly in pure Go, avoiding interpreted JS vertex loops.
func BuildGeometry(kind int, params, extra []float32) (*hk.Mesh3D, error) {
	switch kind {
	case GeomPlane:
		return buildPlane(
			paramAt(params, 0, 1),
			paramAt(params, 1, 1),
			int(paramAt(params, 2, 1)),
			int(paramAt(params, 3, 1)),
		), nil
	case GeomBox:
		return buildBox(
			paramAt(params, 0, 1),
			paramAt(params, 1, 1),
			paramAt(params, 2, 1),
			int(paramAt(params, 3, 1)),
			int(paramAt(params, 4, 1)),
			int(paramAt(params, 5, 1)),
		), nil
	case GeomSphere:
		return buildSphere(
			paramAt(params, 0, 1),
			int(paramAt(params, 1, 32)),
			int(paramAt(params, 2, 16)),
			paramAt(params, 3, 0),
			paramAt(params, 4, math.Pi*2),
			paramAt(params, 5, 0),
			paramAt(params, 6, math.Pi),
		), nil
	case GeomCylinder:
		return buildCylinder(
			paramAt(params, 0, 1),
			paramAt(params, 1, 1),
			paramAt(params, 2, 1),
			int(paramAt(params, 3, 32)),
			int(paramAt(params, 4, 1)),
			paramAt(params, 5, 0) > 0.5,
			paramAt(params, 6, 0),
			paramAt(params, 7, math.Pi*2),
		), nil
	case GeomTorus:
		return buildTorus(
			paramAt(params, 0, 1),
			paramAt(params, 1, 0.4),
			int(paramAt(params, 2, 16)),
			int(paramAt(params, 3, 48)),
			paramAt(params, 4, math.Pi*2),
		), nil
	case GeomTorusKnot:
		return buildTorusKnot(
			paramAt(params, 0, 1),
			paramAt(params, 1, 0.4),
			int(paramAt(params, 2, 64)),
			int(paramAt(params, 3, 8)),
			paramAt(params, 4, 2),
			paramAt(params, 5, 3),
		), nil
	case GeomCircle:
		return buildCircle(
			paramAt(params, 0, 1),
			int(paramAt(params, 1, 32)),
			paramAt(params, 2, 0),
			paramAt(params, 3, math.Pi*2),
		), nil
	case GeomRing:
		return buildRing(
			paramAt(params, 0, 0.5),
			paramAt(params, 1, 1),
			int(paramAt(params, 2, 32)),
			int(paramAt(params, 3, 1)),
			paramAt(params, 4, 0),
			paramAt(params, 5, math.Pi*2),
		), nil
	case GeomLathe:
		return buildLathe(
			extra,
			int(paramAt(params, 0, 16)),
			paramAt(params, 1, 0),
			paramAt(params, 2, math.Pi*2),
		), nil
	case GeomCapsule:
		return buildCapsule(
			paramAt(params, 0, 1),
			paramAt(params, 1, 1),
			int(paramAt(params, 2, 8)),
			int(paramAt(params, 3, 16)),
		), nil
	case GeomIcosahedron:
		return buildIcosahedron(paramAt(params, 0, 1), int(paramAt(params, 1, 0))), nil
	case GeomOctahedron:
		return buildOctahedron(paramAt(params, 0, 1), int(paramAt(params, 1, 0))), nil
	case GeomTetrahedron:
		return buildTetrahedron(paramAt(params, 0, 1), int(paramAt(params, 1, 0))), nil
	case GeomDodecahedron:
		return buildDodecahedron(paramAt(params, 0, 1), int(paramAt(params, 1, 0))), nil
	case GeomExtrude:
		return buildExtrude(
			extra,
			paramAt(params, 0, 1),
			paramAt(params, 1, 0) > 0.5,
			paramAt(params, 2, -1),
			paramAt(params, 3, -1),
		), nil
	case GeomTube:
		return buildTube(
			extra,
			int(paramAt(params, 0, 64)),
			paramAt(params, 1, 1),
			int(paramAt(params, 2, 8)),
			paramAt(params, 3, 0) > 0.5,
			paramAt(params, 4, 0) > 0.5,
			paramAt(params, 5, 0.5),
		), nil
	default:
		return nil, fmt.Errorf("three: unknown procedural geometry kind %d", kind)
	}
}

// ComputeVertexNormals computes smooth area-weighted vertex normals in Go.
func ComputeVertexNormals(positions []float32, indices []uint32) []float32 {
	vCount := len(positions) / 3
	out := make([]float32, vCount*3)
	if vCount == 0 {
		return out
	}
	triCount := vCount / 3
	if len(indices) > 0 {
		triCount = len(indices) / 3
	}
	for t := 0; t < triCount; t++ {
		var i0, i1, i2 int
		if len(indices) > 0 {
			i0, i1, i2 = int(indices[t*3]), int(indices[t*3+1]), int(indices[t*3+2])
		} else {
			i0, i1, i2 = t*3, t*3+1, t*3+2
		}
		if i0 >= vCount || i1 >= vCount || i2 >= vCount {
			continue
		}
		ax, ay, az := positions[i0*3], positions[i0*3+1], positions[i0*3+2]
		bx, by, bz := positions[i1*3], positions[i1*3+1], positions[i1*3+2]
		cx, cy, cz := positions[i2*3], positions[i2*3+1], positions[i2*3+2]
		e1x, e1y, e1z := bx-ax, by-ay, bz-az
		e2x, e2y, e2z := cx-ax, cy-ay, cz-az
		nx := e1y*e2z - e1z*e2y
		ny := e1z*e2x - e1x*e2z
		nz := e1x*e2y - e1y*e2x
		out[i0*3] += nx
		out[i0*3+1] += ny
		out[i0*3+2] += nz
		out[i1*3] += nx
		out[i1*3+1] += ny
		out[i1*3+2] += nz
		out[i2*3] += nx
		out[i2*3+1] += ny
		out[i2*3+2] += nz
	}
	for i := 0; i < vCount; i++ {
		o := i * 3
		l := float32(math.Sqrt(float64(out[o]*out[o] + out[o+1]*out[o+1] + out[o+2]*out[o+2])))
		if l > 1e-8 {
			inv := 1 / l
			out[o] *= inv
			out[o+1] *= inv
			out[o+2] *= inv
		} else {
			out[o+1] = 1
		}
	}
	return out
}

// MergeMeshes concatenates multiple static Mesh3D instances directly in Go.
func MergeMeshes(meshes []*hk.Mesh3D) *hk.Mesh3D {
	totalV, totalI := 0, 0
	for _, m := range meshes {
		if m == nil {
			continue
		}
		totalV += m.VertexCount()
		totalI += m.IndexCount()
	}
	verts := make([]hk.Vertex3D, 0, totalV)
	idx := make([]uint32, 0, totalI)
	for _, m := range meshes {
		if m == nil {
			continue
		}
		base := uint32(len(verts))
		verts = append(verts, m.Vertices...)
		for _, k := range m.Indices {
			idx = append(idx, k+base)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

// MeshToArrays unpacks a Mesh3D into flat slices for lazy JS BufferGeometry hydration.
func MeshToArrays(m *hk.Mesh3D) (pos, norm, uv []float32, idx []uint32) {
	if m == nil {
		return nil, nil, nil, nil
	}
	verts := m.Vertices
	n := len(verts)
	pos = make([]float32, n*3)
	norm = make([]float32, n*3)
	uv = make([]float32, n*2)
	for i, v := range verts {
		pos[i*3], pos[i*3+1], pos[i*3+2] = v.Pos[0], v.Pos[1], v.Pos[2]
		norm[i*3], norm[i*3+1], norm[i*3+2] = v.Normal[0], v.Normal[1], v.Normal[2]
		uv[i*2], uv[i*2+1] = v.UV[0], v.UV[1]
	}
	srcIdx := m.Indices
	idx = make([]uint32, len(srcIdx))
	copy(idx, srcIdx)
	return pos, norm, uv, idx
}

func buildPlane(width, height float64, ws, hs int) *hk.Mesh3D {
	gx, gy := max(1, ws), max(1, hs)
	gx1, gy1 := gx+1, gy+1
	wHalf, hHalf := width*0.5, height*0.5
	sw, sh := width/float64(gx), height/float64(gy)
	verts := make([]hk.Vertex3D, 0, gx1*gy1)
	for iy := 0; iy < gy1; iy++ {
		y := float64(iy)*sh - hHalf
		v := float32(1.0 - float64(iy)/float64(gy))
		for ix := 0; ix < gx1; ix++ {
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(float64(ix)*sw - wHalf), float32(-y), 0},
				Normal: [3]float32{0, 0, 1},
				UV:     [2]float32{float32(float64(ix) / float64(gx)), v},
			})
		}
	}
	idx := make([]uint32, 0, gx*gy*6)
	for iy := 0; iy < gy; iy++ {
		for ix := 0; ix < gx; ix++ {
			a := uint32(ix + gx1*iy)
			b := uint32(ix + gx1*(iy+1))
			c := uint32(ix + 1 + gx1*(iy+1))
			d := uint32(ix + 1 + gx1*iy)
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildBox(width, height, depth float64, ws, hs, ds int) *hk.Mesh3D {
	gx, gy, gz := max(1, ws), max(1, hs), max(1, ds)
	verts := make([]hk.Vertex3D, 0, 2*((gz+1)*(gy+1)+(gx+1)*(gz+1)+(gx+1)*(gy+1)))
	idx := make([]uint32, 0, 12*(gz*gy+gx*gz+gx*gy))
	buildFace := func(u, v, w int, udir, vdir, pw, ph, pd float64, segX, segY int) {
		sw, sh := pw/float64(segX), ph/float64(segY)
		wHalf, hHalf, dHalf := pw*0.5, ph*0.5, pd*0.5
		gx1, gy1 := segX+1, segY+1
		base := uint32(len(verts))
		var nSign float32 = 1
		if pd < 0 {
			nSign = -1
		}
		var nVec [3]float32
		nVec[w] = nSign
		for iy := 0; iy < gy1; iy++ {
			py := float64(iy)*sh - hHalf
			uvY := float32(1.0 - float64(iy)/float64(segY))
			for ix := 0; ix < gx1; ix++ {
				px := float64(ix)*sw - wHalf
				var p [3]float32
				p[u] = float32(px * udir)
				p[v] = float32(py * vdir)
				p[w] = float32(dHalf)
				verts = append(verts, hk.Vertex3D{
					Pos:    p,
					Normal: nVec,
					UV:     [2]float32{float32(float64(ix) / float64(segX)), uvY},
				})
			}
		}
		for iy := 0; iy < segY; iy++ {
			for ix := 0; ix < segX; ix++ {
				a := base + uint32(ix+gx1*iy)
				b := base + uint32(ix+gx1*(iy+1))
				c := base + uint32(ix+1+gx1*(iy+1))
				d := base + uint32(ix+1+gx1*iy)
				idx = append(idx, a, b, d, b, c, d)
			}
		}
	}
	buildFace(2, 1, 0, -1, -1, depth, height, width, gz, gy)  // +X
	buildFace(2, 1, 0, 1, -1, depth, height, -width, gz, gy)  // -X
	buildFace(0, 2, 1, 1, 1, width, depth, height, gx, gz)    // +Y
	buildFace(0, 2, 1, 1, -1, width, depth, -height, gx, gz)  // -Y
	buildFace(0, 1, 2, 1, -1, width, height, depth, gx, gy)   // +Z
	buildFace(0, 1, 2, -1, -1, width, height, -depth, gx, gy) // -Z
	return hk.NewMesh3D(verts, nil, idx)
}

func buildSphere(radius float64, ws, hs int, phiStart, phiLength, thetaStart, thetaLength float64) *hk.Mesh3D {
	wSeg, hSeg := max(3, ws), max(2, hs)
	thetaEnd := math.Min(thetaStart+thetaLength, math.Pi)
	stride := wSeg + 1
	verts := make([]hk.Vertex3D, 0, (hSeg+1)*stride)
	for iy := 0; iy <= hSeg; iy++ {
		v := float64(iy) / float64(hSeg)
		uOff := 0.0
		if iy == 0 && thetaStart == 0 {
			uOff = 0.5 / float64(wSeg)
		} else if iy == hSeg && thetaEnd == math.Pi {
			uOff = -0.5 / float64(wSeg)
		}
		th := thetaStart + v*thetaLength
		sinTh, cosTh := math.Sin(th), math.Cos(th)
		for ix := 0; ix <= wSeg; ix++ {
			u := float64(ix) / float64(wSeg)
			ph := phiStart + u*phiLength
			px := -radius * math.Cos(ph) * sinTh
			py := radius * cosTh
			pz := radius * math.Sin(ph) * sinTh
			l := math.Sqrt(px*px + py*py + pz*pz)
			if l < 1e-9 {
				l = 1
			}
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(px), float32(py), float32(pz)},
				Normal: [3]float32{float32(px / l), float32(py / l), float32(pz / l)},
				UV:     [2]float32{float32(u + uOff), float32(1 - v)},
			})
		}
	}
	idx := make([]uint32, 0, hSeg*wSeg*6)
	for iy := 0; iy < hSeg; iy++ {
		for ix := 0; ix < wSeg; ix++ {
			a := uint32(iy*stride + ix + 1)
			b := uint32(iy*stride + ix)
			c := uint32((iy+1)*stride + ix)
			d := uint32((iy+1)*stride + ix + 1)
			if iy != 0 || thetaStart > 0 {
				idx = append(idx, a, b, d)
			}
			if iy != hSeg-1 || thetaEnd < math.Pi {
				idx = append(idx, b, c, d)
			}
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildCylinder(rt, rb, height float64, radSeg, hSeg int, openEnded bool, thetaStart, thetaLength float64) *hk.Mesh3D {
	rs, hs := max(3, radSeg), max(1, hSeg)
	halfH := height * 0.5
	slope := (rb - rt) / height
	stride := rs + 1
	verts := make([]hk.Vertex3D, 0, (hs+1)*stride+4*rs+4)
	idx := make([]uint32, 0, rs*hs*6+rs*6)
	for y := 0; y <= hs; y++ {
		v := float64(y) / float64(hs)
		r := v*(rb-rt) + rt
		py := float32(-v*height + halfH)
		for x := 0; x <= rs; x++ {
			u := float64(x) / float64(rs)
			theta := u*thetaLength + thetaStart
			st, ct := math.Sin(theta), math.Cos(theta)
			nl := math.Sqrt(st*st + slope*slope + ct*ct)
			if nl < 1e-9 {
				nl = 1
			}
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(r * st), py, float32(r * ct)},
				Normal: [3]float32{float32(st / nl), float32(slope / nl), float32(ct / nl)},
				UV:     [2]float32{float32(u), float32(1 - v)},
			})
		}
	}
	for x := 0; x < rs; x++ {
		for y := 0; y < hs; y++ {
			a := uint32(y*stride + x)
			b := uint32((y+1)*stride + x)
			c := uint32((y+1)*stride + x + 1)
			d := uint32(y*stride + x + 1)
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	buildCap := func(top bool) {
		r := rb
		sign := -1.0
		if top {
			r = rt
			sign = 1.0
		}
		if r <= 0 {
			return
		}
		centerStart := uint32(len(verts))
		ny := float32(sign)
		py := float32(halfH * sign)
		for x := 0; x < rs; x++ {
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{0, py, 0},
				Normal: [3]float32{0, ny, 0},
				UV:     [2]float32{0.5, 0.5},
			})
		}
		centerEnd := uint32(len(verts))
		for x := 0; x <= rs; x++ {
			u := float64(x) / float64(rs)
			theta := u*thetaLength + thetaStart
			ct, st := math.Cos(theta), math.Sin(theta)
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(r * st), py, float32(r * ct)},
				Normal: [3]float32{0, ny, 0},
				UV:     [2]float32{float32(ct*0.5 + 0.5), float32(st*0.5*sign + 0.5)},
			})
		}
		for x := 0; x < rs; x++ {
			c := centerStart + uint32(x)
			i := centerEnd + uint32(x)
			if top {
				idx = append(idx, i, i+1, c)
			} else {
				idx = append(idx, i+1, i, c)
			}
		}
	}
	if !openEnded {
		buildCap(true)
		buildCap(false)
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildTorus(radius, tube float64, radSeg, tubSeg int, arc float64) *hk.Mesh3D {
	rs, ts := max(3, radSeg), max(3, tubSeg)
	verts := make([]hk.Vertex3D, 0, (rs+1)*(ts+1))
	for j := 0; j <= rs; j++ {
		v := (float64(j) / float64(rs)) * math.Pi * 2
		cv, sv := math.Cos(v), math.Sin(v)
		for i := 0; i <= ts; i++ {
			u := (float64(i) / float64(ts)) * arc
			cu, su := math.Cos(u), math.Sin(u)
			cx, cy := radius*cu, radius*su
			px, py, pz := (radius+tube*cv)*cu, (radius+tube*cv)*su, tube*sv
			nx, ny, nz := px-cx, py-cy, pz
			nl := math.Sqrt(nx*nx + ny*ny + nz*nz)
			if nl < 1e-9 {
				nl = 1
			}
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(px), float32(py), float32(pz)},
				Normal: [3]float32{float32(nx / nl), float32(ny / nl), float32(nz / nl)},
				UV:     [2]float32{float32(float64(i) / float64(ts)), float32(float64(j) / float64(rs))},
			})
		}
	}
	idx := make([]uint32, 0, rs*ts*6)
	stride := uint32(ts + 1)
	for j := uint32(1); j <= uint32(rs); j++ {
		for i := uint32(1); i <= uint32(ts); i++ {
			a := stride*j + i - 1
			b := stride*(j-1) + i - 1
			c := stride*(j-1) + i
			d := stride*j + i
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildTorusKnot(radius, tube float64, tubSeg, radSeg int, p, q float64) *hk.Mesh3D {
	ts, rs := max(3, tubSeg), max(3, radSeg)
	verts := make([]hk.Vertex3D, 0, (ts+1)*(rs+1))
	evalCurve := func(u float64) [3]float64 {
		cu, su := math.Cos(u), math.Sin(u)
		qu := (q / p) * u
		cs := math.Cos(qu)
		return [3]float64{radius * (2 + cs) * 0.5 * cu, radius * (2 + cs) * 0.5 * su, radius * math.Sin(qu) * 0.5}
	}
	for i := 0; i <= ts; i++ {
		u := (float64(i) / float64(ts)) * p * math.Pi * 2
		p1 := evalCurve(u)
		p2 := evalCurve(u + 0.01)
		T := [3]float64{p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]}
		N := [3]float64{p2[0] + p1[0], p2[1] + p1[1], p2[2] + p1[2]}
		B := norm3f64(cross3f64(T, N))
		N = norm3f64(cross3f64(B, T))
		for j := 0; j <= rs; j++ {
			v := (float64(j) / float64(rs)) * math.Pi * 2
			cx, cy := -tube*math.Cos(v), tube*math.Sin(v)
			vx := p1[0] + cx*N[0] + cy*B[0]
			vy := p1[1] + cx*N[1] + cy*B[1]
			vz := p1[2] + cx*N[2] + cy*B[2]
			dx, dy, dz := vx-p1[0], vy-p1[1], vz-p1[2]
			nl := math.Sqrt(dx*dx + dy*dy + dz*dz)
			if nl < 1e-9 {
				nl = 1
			}
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(vx), float32(vy), float32(vz)},
				Normal: [3]float32{float32(dx / nl), float32(dy / nl), float32(dz / nl)},
				UV:     [2]float32{float32(float64(i) / float64(ts)), float32(float64(j) / float64(rs))},
			})
		}
	}
	idx := make([]uint32, 0, ts*rs*6)
	stride := uint32(rs + 1)
	for j := uint32(1); j <= uint32(ts); j++ {
		for i := uint32(1); i <= uint32(rs); i++ {
			a := stride*(j-1) + (i - 1)
			b := stride*j + (i - 1)
			c := stride*j + i
			d := stride*(j-1) + i
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildCircle(radius float64, segments int, thetaStart, thetaLength float64) *hk.Mesh3D {
	seg := max(3, segments)
	verts := make([]hk.Vertex3D, 0, seg+2)
	verts = append(verts, hk.Vertex3D{
		Pos: [3]float32{0, 0, 0}, Normal: [3]float32{0, 0, 1}, UV: [2]float32{0.5, 0.5},
	})
	for s := 0; s <= seg; s++ {
		a := thetaStart + (float64(s)/float64(seg))*thetaLength
		x, y := radius*math.Cos(a), radius*math.Sin(a)
		verts = append(verts, hk.Vertex3D{
			Pos:    [3]float32{float32(x), float32(y), 0},
			Normal: [3]float32{0, 0, 1},
			UV:     [2]float32{float32((x/radius + 1) * 0.5), float32((y/radius + 1) * 0.5)},
		})
	}
	idx := make([]uint32, 0, seg*3)
	for i := uint32(1); i <= uint32(seg); i++ {
		idx = append(idx, i, i+1, 0)
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildRing(innerRadius, outerRadius float64, thetaSeg, phiSeg int, thetaStart, thetaLength float64) *hk.Mesh3D {
	ts, ps := max(3, thetaSeg), max(1, phiSeg)
	rStep := (outerRadius - innerRadius) / float64(ps)
	verts := make([]hk.Vertex3D, 0, (ps+1)*(ts+1))
	for j := 0; j <= ps; j++ {
		r := innerRadius + float64(j)*rStep
		for i := 0; i <= ts; i++ {
			a := thetaStart + (float64(i)/float64(ts))*thetaLength
			x, y := r*math.Cos(a), r*math.Sin(a)
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(x), float32(y), 0},
				Normal: [3]float32{0, 0, 1},
				UV:     [2]float32{float32((x/outerRadius + 1) * 0.5), float32((y/outerRadius + 1) * 0.5)},
			})
		}
	}
	idx := make([]uint32, 0, ps*ts*6)
	stride := uint32(ts + 1)
	for j := uint32(0); j < uint32(ps); j++ {
		row := j * stride
		for i := uint32(0); i < uint32(ts); i++ {
			a := row + i
			b := row + i + stride
			c := row + i + stride + 1
			d := row + i + 1
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildLathe(ptsXY []float32, segments int, phiStart, phiLength float64) *hk.Mesh3D {
	n := len(ptsXY) / 2
	if n < 2 {
		return buildPlane(1, 1, 1, 1)
	}
	seg := max(3, segments)
	initN := make([][2]float64, n)
	for j := 0; j < n; j++ {
		var dx, dy float64
		if j == 0 {
			dx, dy = float64(ptsXY[2]-ptsXY[0]), float64(ptsXY[3]-ptsXY[1])
		} else if j == n-1 {
			dx, dy = float64(ptsXY[j*2]-ptsXY[(j-1)*2]), float64(ptsXY[j*2+1]-ptsXY[(j-1)*2+1])
		} else {
			dx, dy = float64(ptsXY[(j+1)*2]-ptsXY[(j-1)*2]), float64(ptsXY[(j+1)*2+1]-ptsXY[(j-1)*2+1])
		}
		nl := math.Hypot(dx, dy)
		if nl < 1e-9 {
			nl = 1
		}
		initN[j] = [2]float64{dy / nl, -dx / nl}
	}
	verts := make([]hk.Vertex3D, 0, (seg+1)*n)
	for i := 0; i <= seg; i++ {
		phi := phiStart + (float64(i)/float64(seg))*phiLength
		sp, cp := math.Sin(phi), math.Cos(phi)
		u := float32(float64(i) / float64(seg))
		for j := 0; j < n; j++ {
			px, py := float64(ptsXY[j*2]), float64(ptsXY[j*2+1])
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(px * sp), float32(py), float32(px * cp)},
				Normal: [3]float32{float32(initN[j][0] * sp), float32(initN[j][1]), float32(initN[j][0] * cp)},
				UV:     [2]float32{u, float32(float64(j) / float64(max(1, n-1)))},
			})
		}
	}
	idx := make([]uint32, 0, seg*(n-1)*6)
	for i := 0; i < seg; i++ {
		for j := 0; j < n-1; j++ {
			base := uint32(j + i*n)
			a := base
			b := base + uint32(n)
			c := base + uint32(n) + 1
			d := base + 1
			idx = append(idx, a, b, d, c, d, b)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildCapsule(radius, length float64, capSeg, radSeg int) *hk.Mesh3D {
	cs := max(2, capSeg)
	half := length * 0.5
	pts := make([]float32, 0, (cs+1)*4)
	for i := 0; i <= cs; i++ {
		a := -math.Pi*0.5 + (float64(i)/float64(cs))*(math.Pi*0.5)
		pts = append(pts, float32(math.Cos(a)*radius), float32(math.Sin(a)*radius-half))
	}
	for i := 0; i <= cs; i++ {
		a := (float64(i) / float64(cs)) * (math.Pi * 0.5)
		pts = append(pts, float32(math.Cos(a)*radius), float32(math.Sin(a)*radius+half))
	}
	return buildLathe(pts, radSeg, 0, math.Pi*2)
}

func buildPolyhedron(rawVerts []float64, faces []int, radius float64, detail int) *hk.Mesh3D {
	cols := max(1, detail+1)
	vAt := func(i int) [3]float64 {
		return [3]float64{rawVerts[i*3], rawVerts[i*3+1], rawVerts[i*3+2]}
	}
	lerp3 := func(a, b [3]float64, t float64) [3]float64 {
		return [3]float64{a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t, a[2] + (b[2]-a[2])*t}
	}
	verts := make([]hk.Vertex3D, 0, (len(faces)/3)*cols*cols*3)
	idx := make([]uint32, 0, (len(faces)/3)*cols*cols*3)
	pushV := func(v [3]float64) {
		n := norm3f64(v)
		verts = append(verts, hk.Vertex3D{
			Pos:    [3]float32{float32(n[0] * radius), float32(n[1] * radius), float32(n[2] * radius)},
			Normal: [3]float32{float32(n[0]), float32(n[1]), float32(n[2])},
			UV: [2]float32{
				float32(math.Atan2(n[2], -n[0])/(2*math.Pi) + 0.5),
				float32(math.Asin(math.Max(-1, math.Min(1, n[1])))/math.Pi + 0.5),
			},
		})
	}
	for f := 0; f < len(faces); f += 3 {
		a, b, c := vAt(faces[f]), vAt(faces[f+1]), vAt(faces[f+2])
		grid := make([][][3]float64, cols+1)
		for i := 0; i <= cols; i++ {
			aj := lerp3(a, c, float64(i)/float64(cols))
			bj := lerp3(b, c, float64(i)/float64(cols))
			rows := cols - i
			row := make([][3]float64, rows+1)
			for j := 0; j <= rows; j++ {
				if j == 0 && i == cols {
					row[j] = aj
				} else if rows > 0 {
					row[j] = lerp3(aj, bj, float64(j)/float64(rows))
				} else {
					row[j] = aj
				}
			}
			grid[i] = row
		}
		for i := 0; i < cols; i++ {
			for j := 0; j < 2*(cols-i)-1; j++ {
				k := j / 2
				vi := uint32(len(verts))
				if j%2 == 0 {
					pushV(grid[i][k+1])
					pushV(grid[i+1][k])
					pushV(grid[i][k])
				} else {
					pushV(grid[i][k+1])
					pushV(grid[i+1][k+1])
					pushV(grid[i+1][k])
				}
				idx = append(idx, vi, vi+1, vi+2)
			}
		}
	}
	if detail == 0 {
		// Flat face normals for crisp un-subdivided polyhedra.
		for t := 0; t+2 < len(idx); t += 3 {
			i0, i1, i2 := idx[t], idx[t+1], idx[t+2]
			p0, p1, p2 := verts[i0].Pos, verts[i1].Pos, verts[i2].Pos
			e1 := [3]float64{float64(p1[0] - p0[0]), float64(p1[1] - p0[1]), float64(p1[2] - p0[2])}
			e2 := [3]float64{float64(p2[0] - p0[0]), float64(p2[1] - p0[1]), float64(p2[2] - p0[2])}
			fn := norm3f64(cross3f64(e1, e2))
			nf := [3]float32{float32(fn[0]), float32(fn[1]), float32(fn[2])}
			verts[i0].Normal, verts[i1].Normal, verts[i2].Normal = nf, nf, nf
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildIcosahedron(radius float64, detail int) *hk.Mesh3D {
	t := (1 + math.Sqrt(5)) * 0.5
	return buildPolyhedron(
		[]float64{-1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1},
		[]int{0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
			3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1},
		radius, detail,
	)
}

func buildOctahedron(radius float64, detail int) *hk.Mesh3D {
	return buildPolyhedron(
		[]float64{1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1},
		[]int{0, 2, 4, 0, 4, 3, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 1, 3, 4, 1, 4, 2},
		radius, detail,
	)
}

func buildTetrahedron(radius float64, detail int) *hk.Mesh3D {
	return buildPolyhedron(
		[]float64{1, 1, 1, -1, -1, 1, -1, 1, -1, 1, -1, -1},
		[]int{2, 1, 0, 0, 3, 2, 1, 3, 0, 2, 3, 1},
		radius, detail,
	)
}

func buildDodecahedron(radius float64, detail int) *hk.Mesh3D {
	t := (1 + math.Sqrt(5)) * 0.5
	r := 1 / t
	return buildPolyhedron(
		[]float64{-1, -1, -1, -1, -1, 1, -1, 1, -1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1,
			0, -r, -t, 0, -r, t, 0, r, -t, 0, r, t, -r, -t, 0, -r, t, 0, r, -t, 0, r, t, 0, -t, 0, -r, t, 0, -r, -t, 0, r, t, 0, r},
		[]int{3, 11, 7, 3, 7, 15, 3, 15, 13, 7, 19, 17, 7, 17, 6, 7, 6, 15, 17, 4, 8, 17, 8, 10, 17, 10, 6,
			8, 0, 16, 8, 16, 2, 8, 2, 10, 0, 12, 1, 0, 1, 18, 0, 18, 16, 6, 10, 2, 6, 2, 13, 6, 13, 15,
			2, 16, 18, 2, 18, 3, 2, 3, 13, 18, 1, 9, 18, 9, 11, 18, 11, 3, 4, 14, 12, 4, 12, 0, 4, 0, 8,
			11, 9, 5, 11, 5, 19, 11, 19, 7, 19, 5, 14, 19, 14, 4, 19, 4, 17, 1, 12, 14, 1, 14, 5, 1, 5, 9},
		radius, detail,
	)
}

func triangulate2DCCW(pts [][2]float64) []uint32 {
	n := len(pts)
	if n < 3 {
		return nil
	}
	indices := make([]int, n)
	for i := range n {
		indices[i] = i
	}
	cross := func(a, b, c [2]float64) float64 {
		return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])
	}
	inTri := func(p, a, b, c [2]float64) bool {
		return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0
	}
	out := make([]uint32, 0, (n-2)*3)
	guard := n * n
	for len(indices) > 3 && guard > 0 {
		guard--
		clipped := false
		m := len(indices)
		for i := 0; i < m; i++ {
			i0, i1, i2 := indices[(i+m-1)%m], indices[i], indices[(i+1)%m]
			a, b, c := pts[i0], pts[i1], pts[i2]
			if cross(a, b, c) <= 1e-8 {
				continue
			}
			anyInside := false
			for j := 0; j < m; j++ {
				k := indices[j]
				if k == i0 || k == i1 || k == i2 {
					continue
				}
				if inTri(pts[k], a, b, c) {
					anyInside = true
					break
				}
			}
			if !anyInside {
				out = append(out, uint32(i0), uint32(i1), uint32(i2))
				indices = append(indices[:i], indices[i+1:]...)
				clipped = true
				break
			}
		}
		if !clipped {
			break
		}
	}
	if len(indices) == 3 {
		out = append(out, uint32(indices[0]), uint32(indices[1]), uint32(indices[2]))
	}
	return out
}

func buildExtrude(ptsXY []float32, depth float64, bevelOn bool, bThick, bSize float64) *hk.Mesh3D {
	n := len(ptsXY) / 2
	if n < 3 {
		return buildBox(1, 1, depth, 1, 1, 1)
	}
	pts := make([][2]float64, n)
	for i := range n {
		pts[i] = [2]float64{float64(ptsXY[i*2]), float64(ptsXY[i*2+1])}
	}
	if len(pts) > 1 {
		f, l := pts[0], pts[len(pts)-1]
		if math.Hypot(f[0]-l[0], f[1]-l[1]) < 1e-6 {
			pts = pts[:len(pts)-1]
			n = len(pts)
		}
	}
	if n < 3 {
		return buildBox(1, 1, depth, 1, 1, 1)
	}
	if bevelOn {
		if bThick < 0 {
			bThick = math.Min(0.1, depth*0.15)
		}
		if bSize < 0 {
			bSize = bThick
		}
	} else {
		bThick, bSize = 0, 0
	}

	area := 0.0
	minX, minY, maxX, maxY := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for i := range n {
		a, b := pts[i], pts[(i+1)%n]
		area += a[0]*b[1] - b[0]*a[1]
		minX, minY = math.Min(minX, a[0]), math.Min(minY, a[1])
		maxX, maxY = math.Max(maxX, a[0]), math.Max(maxY, a[1])
	}
	if area < 0 {
		for l, r := 0, n-1; l < r; l, r = l+1, r-1 {
			pts[l], pts[r] = pts[r], pts[l]
		}
	}
	spanX, spanY := math.Max(maxX-minX, 1e-5), math.Max(maxY-minY, 1e-5)
	tris := triangulate2DCCW(pts)

	out2D := make([][2]float64, n)
	for i := range n {
		p0, p1, p2 := pts[(i+n-1)%n], pts[i], pts[(i+1)%n]
		e1x, e1y := p1[0]-p0[0], p1[1]-p0[1]
		e2x, e2y := p2[0]-p1[0], p2[1]-p1[1]
		l1, l2 := math.Hypot(e1x, e1y), math.Hypot(e2x, e2y)
		if l1 < 1e-9 {
			l1 = 1
		}
		if l2 < 1e-9 {
			l2 = 1
		}
		nx, ny := e1y/l1+e2y/l2, -(e1x/l1 + e2x/l2)
		nl := math.Hypot(nx, ny)
		if nl < 1e-9 {
			nl = 1
		}
		out2D[i] = [2]float64{nx / nl, ny / nl}
	}

	makeRing := func(off, z float64) [][3]float64 {
		r := make([][3]float64, n)
		for i, p := range pts {
			r[i] = [3]float64{p[0] + out2D[i][0]*off, p[1] + out2D[i][1]*off, z}
		}
		return r
	}
	var rings [][][3]float64
	if bevelOn {
		rings = [][][3]float64{makeRing(0, -bThick), makeRing(bSize, 0), makeRing(bSize, depth), makeRing(0, depth+bThick)}
	} else {
		rings = [][][3]float64{makeRing(0, 0), makeRing(0, depth)}
	}

	verts := make([]hk.Vertex3D, 0, 2*n+(len(rings)-1)*n*4)
	idx := make([]uint32, 0, len(tris)*2+(len(rings)-1)*n*6)

	// Back cap (-Z)
	backZ := float32(rings[0][0][2])
	vi := uint32(len(verts))
	for i := range n {
		verts = append(verts, hk.Vertex3D{
			Pos:    [3]float32{float32(pts[i][0]), float32(pts[i][1]), backZ},
			Normal: [3]float32{0, 0, -1},
			UV:     [2]float32{float32((pts[i][0] - minX) / spanX), float32((pts[i][1] - minY) / spanY)},
		})
	}
	for t := 0; t < len(tris); t += 3 {
		idx = append(idx, vi+tris[t], vi+tris[t+2], vi+tris[t+1])
	}

	// Front cap (+Z)
	frontZ := float32(rings[len(rings)-1][0][2])
	vi = uint32(len(verts))
	for i := range n {
		verts = append(verts, hk.Vertex3D{
			Pos:    [3]float32{float32(pts[i][0]), float32(pts[i][1]), frontZ},
			Normal: [3]float32{0, 0, 1},
			UV:     [2]float32{float32((pts[i][0] - minX) / spanX), float32((pts[i][1] - minY) / spanY)},
		})
	}
	for t := 0; t < len(tris); t += 3 {
		idx = append(idx, vi+tris[t], vi+tris[t+1], vi+tris[t+2])
	}

	// Side & bevel strips
	nRings := float32(len(rings) - 1)
	for r := 0; r < len(rings)-1; r++ {
		r0, r1 := rings[r], rings[r+1]
		v0, v1 := float32(r)/nRings, float32(r+1)/nRings
		for i := range n {
			j := (i + 1) % n
			a, b, c, d := r0[i], r0[j], r1[j], r1[i]
			e1 := [3]float64{b[0] - a[0], b[1] - a[1], b[2] - a[2]}
			e2 := [3]float64{d[0] - a[0], d[1] - a[1], d[2] - a[2]}
			nn := norm3f64(cross3f64(e1, e2))
			nf := [3]float32{float32(nn[0]), float32(nn[1]), float32(nn[2])}
			u0, u1 := float32(i)/float32(n), float32(i+1)/float32(n)
			base := uint32(len(verts))
			verts = append(verts,
				hk.Vertex3D{Pos: [3]float32{float32(a[0]), float32(a[1]), float32(a[2])}, Normal: nf, UV: [2]float32{u0, v0}},
				hk.Vertex3D{Pos: [3]float32{float32(b[0]), float32(b[1]), float32(b[2])}, Normal: nf, UV: [2]float32{u1, v0}},
				hk.Vertex3D{Pos: [3]float32{float32(c[0]), float32(c[1]), float32(c[2])}, Normal: nf, UV: [2]float32{u1, v1}},
				hk.Vertex3D{Pos: [3]float32{float32(d[0]), float32(d[1]), float32(d[2])}, Normal: nf, UV: [2]float32{u0, v1}},
			)
			idx = append(idx, base, base+1, base+2, base, base+2, base+3)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func buildTube(ptsXYZ []float32, tubSeg int, radius float64, radSeg int, closed, isCatmullRom bool, tension float64) *hk.Mesh3D {
	nPts := len(ptsXYZ) / 3
	if nPts < 2 {
		return buildCylinder(radius, radius, 1, radSeg, 1, false, 0, math.Pi*2)
	}
	ts, rs := max(2, tubSeg), max(3, radSeg)
	centers := make([][3]float64, ts+1)
	tangents := make([][3]float64, ts+1)

	if isCatmullRom {
		for i := 0; i <= ts; i++ {
			u := float32(i) / float32(ts)
			p, tan, _ := EvalCatmullRom3D(ptsXYZ, closed, float32(tension), u)
			centers[i] = [3]float64{float64(p[0]), float64(p[1]), float64(p[2])}
			tangents[i] = norm3f64([3]float64{float64(tan[0]), float64(tan[1]), float64(tan[2])})
		}
	} else {
		samplePoly := func(u float64) [3]float64 {
			if u <= 0 {
				return [3]float64{float64(ptsXYZ[0]), float64(ptsXYZ[1]), float64(ptsXYZ[2])}
			}
			if u >= 1 {
				o := (nPts - 1) * 3
				return [3]float64{float64(ptsXYZ[o]), float64(ptsXYZ[o+1]), float64(ptsXYZ[o+2])}
			}
			f := u * float64(nPts-1)
			i := min(nPts-2, int(math.Floor(f)))
			frac := f - float64(i)
			o0, o1 := i*3, (i+1)*3
			return [3]float64{
				float64(ptsXYZ[o0]) + (float64(ptsXYZ[o1])-float64(ptsXYZ[o0]))*frac,
				float64(ptsXYZ[o0+1]) + (float64(ptsXYZ[o1+1])-float64(ptsXYZ[o0+1]))*frac,
				float64(ptsXYZ[o0+2]) + (float64(ptsXYZ[o1+2])-float64(ptsXYZ[o0+2]))*frac,
			}
		}
		for i := 0; i <= ts; i++ {
			u := float64(i) / float64(ts)
			centers[i] = samplePoly(u)
			p1 := samplePoly(math.Max(0, u-1e-4))
			p2 := samplePoly(math.Min(1, u+1e-4))
			tangents[i] = norm3f64([3]float64{p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]})
		}
	}

	// Parallel-transport Frenet frames (matching Three.js Curve.computeFrenetFrames).
	normals := make([][3]float64, ts+1)
	binormals := make([][3]float64, ts+1)
	var initAxis [3]float64
	tx, ty, tz := math.Abs(tangents[0][0]), math.Abs(tangents[0][1]), math.Abs(tangents[0][2])
	minC := math.Inf(1)
	if tx <= minC {
		minC = tx
		initAxis = [3]float64{1, 0, 0}
	}
	if ty <= minC {
		minC = ty
		initAxis = [3]float64{0, 1, 0}
	}
	if tz <= minC {
		initAxis = [3]float64{0, 0, 1}
	}
	vec := norm3f64(cross3f64(tangents[0], initAxis))
	normals[0] = norm3f64(cross3f64(tangents[0], vec))
	binormals[0] = norm3f64(cross3f64(tangents[0], normals[0]))

	for i := 1; i <= ts; i++ {
		normals[i] = normals[i-1]
		axis := cross3f64(tangents[i-1], tangents[i])
		if math.Sqrt(dot3f64(axis, axis)) > 1e-6 {
			axis = norm3f64(axis)
			theta := math.Acos(clampf64(dot3f64(tangents[i-1], tangents[i]), -1, 1))
			normals[i] = rotAxis3f64(normals[i], axis, theta)
		}
		binormals[i] = norm3f64(cross3f64(tangents[i], normals[i]))
	}
	if closed {
		theta := math.Acos(clampf64(dot3f64(normals[0], normals[ts]), -1, 1)) / float64(ts)
		if dot3f64(tangents[0], cross3f64(normals[0], normals[ts])) > 0 {
			theta = -theta
		}
		for i := 1; i <= ts; i++ {
			normals[i] = rotAxis3f64(normals[i], tangents[i], theta*float64(i))
			binormals[i] = norm3f64(cross3f64(tangents[i], normals[i]))
		}
	}

	verts := make([]hk.Vertex3D, 0, (ts+1)*(rs+1))
	for i := 0; i <= ts; i++ {
		P, N, B := centers[i], normals[i], binormals[i]
		u := float32(float64(i) / float64(ts))
		for j := 0; j <= rs; j++ {
			v := (float64(j) / float64(rs)) * math.Pi * 2
			sinV, cosV := math.Sin(v), -math.Cos(v)
			nx := cosV*N[0] + sinV*B[0]
			ny := cosV*N[1] + sinV*B[1]
			nz := cosV*N[2] + sinV*B[2]
			nl := math.Sqrt(nx*nx + ny*ny + nz*nz)
			if nl < 1e-9 {
				nl = 1
			}
			nx, ny, nz = nx/nl, ny/nl, nz/nl
			verts = append(verts, hk.Vertex3D{
				Pos:    [3]float32{float32(P[0] + radius*nx), float32(P[1] + radius*ny), float32(P[2] + radius*nz)},
				Normal: [3]float32{float32(nx), float32(ny), float32(nz)},
				UV:     [2]float32{u, float32(float64(j) / float64(rs))},
			})
		}
	}
	idx := make([]uint32, 0, ts*rs*6)
	stride := uint32(rs + 1)
	for j := uint32(1); j <= uint32(ts); j++ {
		for i := uint32(1); i <= uint32(rs); i++ {
			a := stride*(j-1) + (i - 1)
			b := stride*j + (i - 1)
			c := stride*j + i
			d := stride*(j-1) + i
			idx = append(idx, a, b, d, b, c, d)
		}
	}
	return hk.NewMesh3D(verts, nil, idx)
}

func cross3f64(a, b [3]float64) [3]float64 { return lin.Vec3f64(a).Cross(b) }
func dot3f64(a, b [3]float64) float64      { return lin.Vec3f64(a).Dot(b) }
func norm3f64(v [3]float64) [3]float64     { return lin.Vec3f64(v).Norm() }
func rotAxis3f64(v, axis [3]float64, angle float64) [3]float64 {
	return lin.Vec3f64(v).RotAxis(axis, angle)
}

func clampf64(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
