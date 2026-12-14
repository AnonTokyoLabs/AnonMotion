package canvas

import (
	_ "embed"
	"math"
	"sync"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/AnonTokyoLabs/haruhikage/shader"
)

const triInstanceStride = 16

//go:embed shaders/tri.kage
var gpuTriShaderSrc string

//go:embed shaders/tri_grad.kage
var gpuTriGradShaderSrc string

var (
	getGPUTriShader     = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(gpuTriShaderSrc) })
	getGPUTriGradShader = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(gpuTriGradShaderSrc) })
)

func colorToVec4(c hk.Color) [4]float32 {
	s := c.SRGB()
	return [4]float32{float32(s.R) / 255.0, float32(s.G) / 255.0, float32(s.B) / 255.0, float32(s.A) / 255.0}
}

type GradMode uint8

const (
	GradLinear GradMode = 0
	GradRadial GradMode = 1
	GradConic  GradMode = 2
)

type GradSpec struct {
	Mode           GradMode
	X0, Y0, X1, Y1 float32 // linear: x1, radial: x1, conic: startAngleRad
	R0, R1         float32
	Stops          []hk.GradientStop
}

func (s GradSpec) isOpaque() bool {
	for _, st := range s.Stops {
		if st.Color.SRGB().A < 255 {
			return false
		}
	}
	return true
}

func gradDummyColor(grad GradSpec) hk.Color {
	if grad.isOpaque() {
		return hk.RGB(255, 255, 255)
	}
	return hk.RGBA(255, 255, 255, 0.5)
}

type TriGradBatch struct {
	Tris TriBatch
	grad GradSpec
}

func sampleStopList(stops []hk.GradientStop, maxN int) []hk.GradientStop {
	if len(stops) <= maxN {
		return stops
	}
	out := make([]hk.GradientStop, maxN)
	out[0], out[maxN-1] = stops[0], stops[len(stops)-1]
	for i := 1; i < maxN-1; i++ {
		out[i] = stops[int(math.Round(float64(i)*float64(len(stops)-1)/float64(maxN-1)))]
	}
	return out
}

func (g *TriGradBatch) Draw(p *hk.Painter) {
	if len(g.Tris.Quads) == 0 || len(g.grad.Stops) == 0 {
		return
	}
	data := g.Tris.data
	for i, q := range g.Tris.Quads {
		base := i * triInstanceStride
		data[base+9], data[base+10] = q.X, q.Y
	}
	stops := sampleStopList(g.grad.Stops, 8)
	var stopAt0, stopAt1 [4]float32
	var cols [8][4]float32
	for i, st := range stops {
		if i < 4 {
			stopAt0[i] = st.At
		} else {
			stopAt1[i-4] = st.At
		}
		cols[i] = colorToVec4(st.Color)
	}
	var gParams [4]float32
	switch g.grad.Mode {
	case GradLinear:
		dx, dy := g.grad.X1-g.grad.X0, g.grad.Y1-g.grad.Y0
		gParams = [4]float32{dx*dx + dy*dy}
	case GradRadial:
		gParams = [4]float32{g.grad.R0, g.grad.R1}
	}

	sh := getGPUTriGradShader()
	baseUniforms := func(g0, g1 [2]float32) shader.Options {
		return shader.Options{
			Uniforms: map[string]any{
				"GradMode": float32(g.grad.Mode), "G0": g0, "G1": g1, "GParams": gParams,
				"StopCount": float32(len(stops)), "StopAt0": stopAt0, "StopAt1": stopAt1,
				"C0": cols[0], "C1": cols[1], "C2": cols[2], "C3": cols[3],
				"C4": cols[4], "C5": cols[5], "C6": cols[6], "C7": cols[7],
			},
		}
	}

	for _, run := range g.Tris.runs {
		q := g.Tris.Quads[run.start : run.start+run.count]
		d := data[run.start*triInstanceStride : (run.start+run.count)*triInstanceStride]
		if run.cos == 1 && run.sin == 0 {
			var g1 [2]float32
			switch g.grad.Mode {
			case GradLinear:
				g1 = [2]float32{g.grad.X1 - g.grad.X0, g.grad.Y1 - g.grad.Y0}
			case GradRadial:
				g1 = [2]float32{g.grad.X1, g.grad.Y1}
			case GradConic:
				g1 = [2]float32{g.grad.X1, 0}
			}
			sh.DrawInstances(p, shader.Instances{Rects: q, Data: d, Stride: triInstanceStride}, baseUniforms([2]float32{g.grad.X0, g.grad.Y0}, g1))
			continue
		}
		c, s := run.cos, run.sin
		rG0 := rotPt([2]float32{g.grad.X0, g.grad.Y0}, c, s)
		var rG1 [2]float32
		switch g.grad.Mode {
		case GradLinear:
			rEnd := rotPt([2]float32{g.grad.X1, g.grad.Y1}, c, s)
			rG1 = [2]float32{rEnd[0] - rG0[0], rEnd[1] - rG0[1]}
		case GradRadial:
			rG1 = rotPt([2]float32{g.grad.X1, g.grad.Y1}, c, s)
		case GradConic:
			theta := float32(math.Atan2(float64(s), float64(c)))
			rG1 = [2]float32{g.grad.X1 - theta, 0}
		}
		opts := baseUniforms(rG0, rG1)
		p.Transform(hk.Matrix{A: c, B: s, C: -s, D: c}, func() {
			sh.DrawInstances(p, shader.Instances{Rects: q, Data: d, Stride: triInstanceStride}, opts)
		})
	}
}

type triStyle struct {
	rgba   [4]float32
	opaque bool
}

func makeTriStyle(c hk.Color) triStyle {
	s := c.SRGB()
	return triStyle{
		rgba:   [4]float32{float32(s.R) / 255.0, float32(s.G) / 255.0, float32(s.B) / 255.0, float32(s.A) / 255.0},
		opaque: s.A == 255,
	}
}

func triEdgeMode(isExt, opaque bool, pa, pb [2]float32) float32 {
	if isExt {
		return 1.0
	}
	if opaque {
		return 0.0
	}
	if pa[1] < pb[1] || (pa[1] == pb[1] && pa[0] < pb[0]) {
		return -1.0
	}
	return -2.0
}

type triRun struct {
	cos, sin float32
	start    int
	count    int
}

// 6 canonical 15-degree buckets over [0°, 90°) — rotating by k*90° produces
// the exact same tight OBB, so both +45° and -45° diagonal strokes share bucket 3.
var obbBucketCosSin = [6][2]float32{
	{1, 0},                                    // 0°
	{0.9659258262890683, 0.25881904510252074}, // 15°
	{0.8660254037844387, 0.5},                 // 30°
	{0.7071067811865476, 0.7071067811865476},  // 45°
	{0.5, 0.8660254037844387},                 // 60°
	{0.25881904510252074, 0.9659258262890683}, // 75°
}

func rotPt(p [2]float32, c, s float32) [2]float32 {
	return [2]float32{p[0]*c + p[1]*s, -p[0]*s + p[1]*c}
}

func triRotBounds(p0, p1, p2 [2]float32, c, s float32) (rp0, rp1, rp2 [2]float32, minX, minY, maxX, maxY, area float32) {
	if c == 1 && s == 0 {
		rp0, rp1, rp2 = p0, p1, p2
	} else {
		rp0, rp1, rp2 = rotPt(p0, c, s), rotPt(p1, c, s), rotPt(p2, c, s)
	}
	minX = float32(math.Floor(float64(min(rp0[0], rp1[0], rp2[0])) - 1.5))
	minY = float32(math.Floor(float64(min(rp0[1], rp1[1], rp2[1])) - 1.5))
	maxX = float32(math.Ceil(float64(max(rp0[0], rp1[0], rp2[0])) + 1.5))
	maxY = float32(math.Ceil(float64(max(rp0[1], rp1[1], rp2[1])) + 1.5))
	area = (maxX - minX) * (maxY - minY)
	return
}

func edgePlane(a, b [2]float32) (nx, ny, c float32) {
	ex, ey := b[0]-a[0], b[1]-a[1]
	lenSq := ex*ex + ey*ey
	if lenSq < 1e-8 {
		return 0, 0, -1
	}
	invLen := 1.0 / float32(math.Sqrt(float64(lenSq)))
	nx, ny = -ey*invLen, ex*invLen
	c = -(a[0]*nx + a[1]*ny)
	return
}

func nearestOBBBucket(uy float32) [2]float32 {
	switch {
	case uy < 0.13052619 || uy >= 0.99144486: // [0°, 7.5°) or [82.5°, 90°)
		return obbBucketCosSin[0]
	case uy < 0.38268343: // [7.5°, 22.5°) -> 15°
		return obbBucketCosSin[1]
	case uy < 0.60876143: // [22.5°, 37.5°) -> 30°
		return obbBucketCosSin[2]
	case uy < 0.79335334: // [37.5°, 52.5°) -> 45°
		return obbBucketCosSin[3]
	case uy < 0.92387953: // [52.5°, 67.5°) -> 60°
		return obbBucketCosSin[4]
	default: // [67.5°, 82.5°) -> 75°
		return obbBucketCosSin[5]
	}
}

type TriBatch struct {
	Quads []hk.Rect
	data  []float32
	runs  []triRun
}

func (b *TriBatch) reserve(extraTris int) {
	if extraTris <= 0 {
		return
	}
	if needQ := len(b.Quads) + extraTris; cap(b.Quads) < needQ {
		newCap := max(needQ, cap(b.Quads)*2)
		if newCap < 64 {
			newCap = 64
		}
		nq := make([]hk.Rect, len(b.Quads), newCap)
		copy(nq, b.Quads)
		b.Quads = nq
	}
	if needD := len(b.data) + extraTris*triInstanceStride; cap(b.data) < needD {
		newCap := max(needD, cap(b.data)*2)
		if newCap < 64*triInstanceStride {
			newCap = 64 * triInstanceStride
		}
		nd := make([]float32, len(b.data), newCap)
		copy(nd, b.data)
		b.data = nd
	}
}

func (b *TriBatch) addTriangle(p0, p1, p2 [2]float32, ext0, ext1, ext2 bool, style triStyle) {
	area2 := (p1[0]-p0[0])*(p2[1]-p0[1]) - (p1[1]-p0[1])*(p2[0]-p0[0])
	absArea2 := float32(math.Abs(float64(area2)))
	if absArea2 < 1e-4 {
		return
	}
	if area2 < 0 {
		p1, p2 = p2, p1
		ext0, ext2 = ext2, ext0
	}
	triArea := absArea2 * 0.5
	rp0, rp1, rp2, minX, minY, maxX, maxY, aabbArea := triRotBounds(p0, p1, p2, 1, 0)
	if maxX <= minX || maxY <= minY {
		return
	}
	useCos, useSin := float32(1), float32(0)

	// Decide orientation: keep tiny triangles in the active run to avoid
	// splitting diagonal stroke batches on joins/caps; rotate skinny diagonal
	// triangles into a tight quantized or exact OBB to eliminate AABB overdraw.
	if aabbArea <= 256 {
		if n := len(b.runs); n > 0 {
			last := b.runs[n-1]
			if last.cos != 1 || last.sin != 0 {
				rp0, rp1, rp2, minX, minY, maxX, maxY, _ = triRotBounds(p0, p1, p2, last.cos, last.sin)
				useCos, useSin = last.cos, last.sin
			}
		}
	} else if aabbArea > triArea*2.6 {
		chosen := false
		if n := len(b.runs); n > 0 {
			last := b.runs[n-1]
			if last.cos != 1 || last.sin != 0 {
				tr0, tr1, tr2, tMinX, tMinY, tMaxX, tMaxY, tArea := triRotBounds(p0, p1, p2, last.cos, last.sin)
				if tArea < aabbArea*0.85 && (tArea <= triArea*3.2 || tArea <= 1600) {
					rp0, rp1, rp2, minX, minY, maxX, maxY = tr0, tr1, tr2, tMinX, tMinY, tMaxX, tMaxY
					useCos, useSin = last.cos, last.sin
					chosen = true
				}
			}
		}
		if !chosen {
			e0x, e0y := p1[0]-p0[0], p1[1]-p0[1]
			e1x, e1y := p2[0]-p1[0], p2[1]-p1[1]
			e2x, e2y := p0[0]-p2[0], p0[1]-p2[1]
			d0, d1, d2 := e0x*e0x+e0y*e0y, e1x*e1x+e1y*e1y, e2x*e2x+e2y*e2y
			ex, ey, dMax := e0x, e0y, d0
			if d1 > dMax {
				ex, ey, dMax = e1x, e1y, d1
			}
			if d2 > dMax {
				ex, ey, dMax = e2x, e2y, d2
			}
			if dMax > 1e-6 {
				invL := 1.0 / float32(math.Sqrt(float64(dMax)))
				ux, uy := ex*invL, ey*invL
				// Fold unit vector into [0°, 90°) by multiples of 90°.
				if ux < 0 {
					ux, uy = -ux, -uy
				}
				if uy < 0 {
					ux, uy = -uy, ux
				}
				bk := nearestOBBBucket(uy)
				br0, br1, br2, bMinX, bMinY, bMaxX, bMaxY, bArea := triRotBounds(p0, p1, p2, bk[0], bk[1])
				if bArea > 2500 && bArea > triArea*3.5 {
					er0, er1, er2, eMinX, eMinY, eMaxX, eMaxY, eArea := triRotBounds(p0, p1, p2, ux, uy)
					if eArea < aabbArea*0.85 && eArea < bArea*0.85 {
						rp0, rp1, rp2, minX, minY, maxX, maxY = er0, er1, er2, eMinX, eMinY, eMaxX, eMaxY
						useCos, useSin = ux, uy
						chosen = true
					}
				}
				if !chosen && (bk[0] != 1 || bk[1] != 0) && bArea < aabbArea*0.85 {
					rp0, rp1, rp2, minX, minY, maxX, maxY = br0, br1, br2, bMinX, bMinY, bMaxX, bMaxY
					useCos, useSin = bk[0], bk[1]
				}
			}
		}
	}

	if maxX <= minX || maxY <= minY {
		return
	}
	v0 := [2]float32{rp0[0] - minX, rp0[1] - minY}
	v1 := [2]float32{rp1[0] - minX, rp1[1] - minY}
	v2 := [2]float32{rp2[0] - minX, rp2[1] - minY}
	nx0, ny0, c0 := edgePlane(v0, v1)
	nx1, ny1, c1 := edgePlane(v1, v2)
	nx2, ny2, c2 := edgePlane(v2, v0)
	col := style.rgba
	opaque := style.opaque

	idx := len(b.Quads)
	b.Quads = append(b.Quads, hk.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	b.data = append(b.data,
		nx0, ny0, c0,
		nx1, ny1, c1,
		nx2, ny2, c2,
		col[0], col[1], col[2], col[3],
		triEdgeMode(ext0, opaque, p0, p1), triEdgeMode(ext1, opaque, p1, p2), triEdgeMode(ext2, opaque, p2, p0),
	)
	if n := len(b.runs); n > 0 {
		last := &b.runs[n-1]
		if last.cos == useCos && last.sin == useSin && last.count < shader.MaxInstances {
			last.count++
			return
		}
	}
	b.runs = append(b.runs, triRun{cos: useCos, sin: useSin, start: idx, count: 1})
}

func quadRotBounds(p0, p1, p2, p3 [2]float32, c, s float32) (rp0, rp1, rp2, rp3 [2]float32, minX, minY, maxX, maxY, area float32) {
	if c == 1 && s == 0 {
		rp0, rp1, rp2, rp3 = p0, p1, p2, p3
	} else {
		rp0, rp1, rp2, rp3 = rotPt(p0, c, s), rotPt(p1, c, s), rotPt(p2, c, s), rotPt(p3, c, s)
	}
	minX = float32(math.Floor(float64(min(rp0[0], rp1[0], rp2[0], rp3[0])) - 1.5))
	minY = float32(math.Floor(float64(min(rp0[1], rp1[1], rp2[1], rp3[1])) - 1.5))
	maxX = float32(math.Ceil(float64(max(rp0[0], rp1[0], rp2[0], rp3[0])) + 1.5))
	maxY = float32(math.Ceil(float64(max(rp0[1], rp1[1], rp2[1], rp3[1])) + 1.5))
	area = (maxX - minX) * (maxY - minY)
	return
}

// addStrokeQuad emits a parallel-sided stroke segment (l0, r0, r1, l1) as a
// single GPU instance (instead of 2 triangles), eliminating 2x overlapping
// bounding-box overdraw and optionally rendering analytic round caps directly
// in the fragment shader without extra cap fan triangles.
func (b *TriBatch) addStrokeQuad(p0, l0, r0, r1, l1 [2]float32, dx, dy, nx, ny, hw float32, startExt, endExt, startRound, endRound bool, style triStyle) bool {
	lLen := (l1[0]-l0[0])*dx + (l1[1]-l0[1])*dy
	rLen := (r1[0]-r0[0])*dx + (r1[1]-r0[1])*dy
	if hw <= 0 || lLen <= 1e-4 || rLen <= 1e-4 {
		b.addTriangle(l0, r0, r1, startExt, true, false, style)
		b.addTriangle(l0, r1, l1, false, endExt, true, style)
		return false
	}
	// Bounding box corners extend by hw past round cap centers so the full
	// analytic semicircle is covered, while the cap planes stay at l0/r0/r1/l1.
	bl0c, br0c, br1c, bl1c := l0, r0, r1, l1
	extraLen := float32(0)
	if startRound {
		bl0c = [2]float32{l0[0] - dx*hw, l0[1] - dy*hw}
		br0c = [2]float32{r0[0] - dx*hw, r0[1] - dy*hw}
		extraLen += hw
	}
	if endRound {
		bl1c = [2]float32{l1[0] + dx*hw, l1[1] + dy*hw}
		br1c = [2]float32{r1[0] + dx*hw, r1[1] + dy*hw}
		extraLen += hw
	}
	quadArea := (lLen + rLen + 2*extraLen) * hw
	_, _, _, _, minX, minY, maxX, maxY, aabbArea := quadRotBounds(bl0c, br0c, br1c, bl1c, 1, 0)
	if maxX <= minX || maxY <= minY {
		return true
	}
	useCos, useSin := float32(1), float32(0)

	if aabbArea <= 256 {
		if n := len(b.runs); n > 0 {
			last := b.runs[n-1]
			if last.cos != 1 || last.sin != 0 {
				_, _, _, _, minX, minY, maxX, maxY, _ = quadRotBounds(bl0c, br0c, br1c, bl1c, last.cos, last.sin)
				useCos, useSin = last.cos, last.sin
			}
		}
	} else if aabbArea > quadArea*1.8 {
		chosen := false
		if n := len(b.runs); n > 0 {
			last := b.runs[n-1]
			if last.cos != 1 || last.sin != 0 {
				_, _, _, _, tMinX, tMinY, tMaxX, tMaxY, tArea := quadRotBounds(bl0c, br0c, br1c, bl1c, last.cos, last.sin)
				if tArea < aabbArea*0.85 && (tArea <= quadArea*2.6 || tArea <= 1600) {
					minX, minY, maxX, maxY = tMinX, tMinY, tMaxX, tMaxY
					useCos, useSin = last.cos, last.sin
					chosen = true
				}
			}
		}
		if !chosen {
			ux, uy := dx, dy
			if ux < 0 {
				ux, uy = -ux, -uy
			}
			if uy < 0 {
				ux, uy = -uy, ux
			}
			bk := nearestOBBBucket(uy)
			_, _, _, _, bMinX, bMinY, bMaxX, bMaxY, bArea := quadRotBounds(bl0c, br0c, br1c, bl1c, bk[0], bk[1])
			if bArea > 2500 && bArea > quadArea*2.8 {
				_, _, _, _, eMinX, eMinY, eMaxX, eMaxY, eArea := quadRotBounds(bl0c, br0c, br1c, bl1c, ux, uy)
				if eArea < aabbArea*0.85 && eArea < bArea*0.85 {
					minX, minY, maxX, maxY = eMinX, eMinY, eMaxX, eMaxY
					useCos, useSin = ux, uy
					chosen = true
				}
			}
			if !chosen && (bk[0] != 1 || bk[1] != 0) && bArea < aabbArea*0.85 {
				minX, minY, maxX, maxY = bMinX, bMinY, bMaxX, bMaxY
				useCos, useSin = bk[0], bk[1]
			}
		}
	}

	if maxX <= minX || maxY <= minY {
		return true
	}
	rp0, rn := p0, [2]float32{nx, ny}
	rl0, rr0, rr1, rl1 := l0, r0, r1, l1
	if useCos != 1 || useSin != 0 {
		rp0 = rotPt(p0, useCos, useSin)
		rn = rotPt(rn, useCos, useSin)
		rl0 = rotPt(l0, useCos, useSin)
		rr0 = rotPt(r0, useCos, useSin)
		rr1 = rotPt(r1, useCos, useSin)
		rl1 = rotPt(l1, useCos, useSin)
	}
	cCenter := -((rp0[0]-minX)*rn[0] + (rp0[1]-minY)*rn[1])
	vl0 := [2]float32{rl0[0] - minX, rl0[1] - minY}
	vr0 := [2]float32{rr0[0] - minX, rr0[1] - minY}
	vr1 := [2]float32{rr1[0] - minX, rr1[1] - minY}
	vl1 := [2]float32{rl1[0] - minX, rl1[1] - minY}
	snx, sny, sc := edgePlane(vl0, vr0)
	enx, eny, ec := edgePlane(vr1, vl1)
	col := style.rgba
	opaque := style.opaque

	m1 := triEdgeMode(startExt, opaque, l0, r0)
	if startRound {
		m1 = 2.0
	}
	m2 := triEdgeMode(endExt, opaque, r1, l1)
	if endRound {
		m2 = 2.0
	}

	idx := len(b.Quads)
	b.Quads = append(b.Quads, hk.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	b.data = append(b.data,
		rn[0], rn[1], cCenter,
		snx, sny, sc,
		enx, eny, ec,
		col[0], col[1], col[2], col[3],
		hw+2.0, m1, m2,
	)
	if n := len(b.runs); n > 0 {
		last := &b.runs[n-1]
		if last.cos == useCos && last.sin == useSin && last.count < shader.MaxInstances {
			last.count++
			return true
		}
	}
	b.runs = append(b.runs, triRun{cos: useCos, sin: useSin, start: idx, count: 1})
	return true
}

// addRoundDot emits a single-point round stroke cap as 1 analytic circle instance.
func (b *TriBatch) addRoundDot(p [2]float32, hw float32, style triStyle) {
	if hw <= 0 {
		return
	}
	useCos, useSin := float32(1), float32(0)
	rp := p
	if n := len(b.runs); n > 0 {
		last := b.runs[n-1]
		if last.cos != 1 || last.sin != 0 {
			useCos, useSin = last.cos, last.sin
			rp = rotPt(p, useCos, useSin)
		}
	}
	minX := float32(math.Floor(float64(rp[0]-hw) - 1.5))
	minY := float32(math.Floor(float64(rp[1]-hw) - 1.5))
	maxX := float32(math.Ceil(float64(rp[0]+hw) + 1.5))
	maxY := float32(math.Ceil(float64(rp[1]+hw) + 1.5))
	cx, cy := rp[0]-minX, rp[1]-minY
	col := style.rgba

	idx := len(b.Quads)
	b.Quads = append(b.Quads, hk.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	// d0 = pos.y - cy, d1 = pos.x - cx, d2 = -(pos.x - cx) => ax = -abs(pos.x - cx).
	b.data = append(b.data,
		0, 1, -cy,
		1, 0, -cx,
		-1, 0, cx,
		col[0], col[1], col[2], col[3],
		hw+2.0, 2.0, 2.0,
	)
	if n := len(b.runs); n > 0 {
		last := &b.runs[n-1]
		if last.cos == useCos && last.sin == useSin && last.count < shader.MaxInstances {
			last.count++
			return
		}
	}
	b.runs = append(b.runs, triRun{cos: useCos, sin: useSin, start: idx, count: 1})
}

func (b *TriBatch) Draw(p *hk.Painter) {
	if len(b.Quads) == 0 {
		return
	}
	sh := getGPUTriShader()
	for _, run := range b.runs {
		q := b.Quads[run.start : run.start+run.count]
		d := b.data[run.start*triInstanceStride : (run.start+run.count)*triInstanceStride]
		if run.cos == 1 && run.sin == 0 {
			sh.DrawInstances(p, shader.Instances{Rects: q, Data: d, Stride: triInstanceStride}, shader.Options{})
			continue
		}
		c, s := run.cos, run.sin
		p.Transform(hk.Matrix{A: c, B: s, C: -s, D: c}, func() {
			sh.DrawInstances(p, shader.Instances{Rects: q, Data: d, Stride: triInstanceStride}, shader.Options{})
		})
	}
}

func appendTriGradBatchCmd(cmds *[]DrawCmd, tmp TriBatch, grad GradSpec) {
	if len(tmp.Quads) > 0 {
		*cmds = append(*cmds, DrawCmd{Kind: CmdTriGradBatch, TriGrads: &TriGradBatch{Tris: tmp, grad: grad}})
	}
}

type ringBBox struct{ minX, minY, maxX, maxY float32 }

func computeRingBBox(r [][2]float32) ringBBox {
	rb := geom.RingBounds(r)
	return ringBBox{rb.X, rb.Y, rb.X + rb.W, rb.Y + rb.H}
}

func RingsBounds(rings [][][2]float32) hk.Rect { return geom.RingsBounds(rings) }

func TriangulateRingInto(dst *TriBatch, ring [][2]float32, col hk.Color) bool {
	style := makeTriStyle(col)
	if len(ring) > 3 {
		dst.reserve(len(ring) - 2)
	}
	return geom.EarClip(ring, nil, func(a, b, c [2]float32, e0, e1, e2 bool) {
		dst.addTriangle(a, b, c, e0, e1, e2, style)
	})
}

func TriangulateRingsInto(dst *TriBatch, rawRings [][][2]float32, col hk.Color, evenOdd bool) bool {
	style := makeTriStyle(col)
	return geom.TriangulateRings(rawRings, evenOdd, func(a, b, c [2]float32, e0, e1, e2 bool) {
		dst.addTriangle(a, b, c, e0, e1, e2, style)
	})
}

func estimateRingTris(rings [][][2]float32) int {
	est := 0
	for _, r := range rings {
		if len(r) >= 3 {
			est += len(r) - 2
		}
	}
	return est
}

func TryEmitGPUFillRings(cmds *[]DrawCmd, rings [][][2]float32, col hk.Color, evenOdd bool) bool {
	if len(rings) == 0 {
		return true
	}
	est := estimateRingTris(rings)
	if n := len(*cmds); n > 0 && (*cmds)[n-1].Kind == CmdTriBatch {
		dst := (*cmds)[n-1].Tris
		prevQ, prevD, prevR := len(dst.Quads), len(dst.data), len(dst.runs)
		prevLastCount := 0
		if prevR > 0 {
			prevLastCount = dst.runs[prevR-1].count
		}
		dst.reserve(est)
		if !TriangulateRingsInto(dst, rings, col, evenOdd) {
			dst.Quads = dst.Quads[:prevQ]
			dst.data = dst.data[:prevD]
			dst.runs = dst.runs[:prevR]
			if prevR > 0 {
				dst.runs[prevR-1].count = prevLastCount
			}
			return false
		}
		return true
	}
	dst := &TriBatch{}
	dst.reserve(est)
	if !TriangulateRingsInto(dst, rings, col, evenOdd) {
		return false
	}
	if len(dst.Quads) > 0 {
		*cmds = append(*cmds, DrawCmd{Kind: CmdTriBatch, Tris: dst})
	}
	return true
}

func TryEmitGPUFillRingsGrad(cmds *[]DrawCmd, rings [][][2]float32, grad GradSpec, evenOdd bool) bool {
	if len(grad.Stops) == 0 {
		return false
	}
	if len(rings) == 0 {
		return true
	}
	var tmp TriBatch
	tmp.reserve(estimateRingTris(rings))
	if !TriangulateRingsInto(&tmp, rings, gradDummyColor(grad), evenOdd) {
		return false
	}
	appendTriGradBatchCmd(cmds, tmp, grad)
	return true
}
