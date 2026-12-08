package canvas

import (
	"math"
	"sort"
	"sync"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	mygostyle "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

const triInstanceStride = 13

const gpuEdgeCovSrc = `
func edgeCov(p vec2, a vec2, b vec2, mode float) float {
	e := b - a
	lenSq := dot(e, e)
	if lenSq < 1e-8 {
		return 0.0
	}
	n := vec2(-e.y, e.x) / sqrt(lenSq)
	d := dot(p - a, n)
	if mode > 0.5 {
		return clamp(d + 0.5, 0.0, 1.0)
	}
	if mode > -0.5 {
		return step(-0.03, d)
	}
	if mode > -1.5 {
		return step(0.0, d)
	}
	return 1.0 - step(0.0, -d)
}
`

const gpuTriFragCovSrc = `
	v0 := vec2(instanceData(0), instanceData(1))
	v1 := vec2(instanceData(2), instanceData(3))
	v2 := vec2(instanceData(4), instanceData(5))
	c0 := edgeCov(pos, v0, v1, instanceData(10))
	if c0 <= 0.0 {
		return vec4(0.0)
	}
	c1 := edgeCov(pos, v1, v2, instanceData(11))
	if c1 <= 0.0 {
		return vec4(0.0)
	}
	c2 := edgeCov(pos, v2, v0, instanceData(12))
	cov := min(c0, min(c1, c2))
	if cov <= 0.0 {
		return vec4(0.0)
	}
`

const gpuTriShaderSrc = `package main` + gpuEdgeCovSrc + `
func Fragment(dst vec4, pos vec2) vec4 {` + gpuTriFragCovSrc + `
	a := instanceData(9) * cov
	return vec4(instanceData(6)*a, instanceData(7)*a, instanceData(8)*a, a)
}
`

const gpuTriGradShaderSrc = `package main

var GradMode float
var G0 vec2
var G1 vec2
var GParams vec4
var StopCount float
var StopAt0 vec4
var StopAt1 vec4
var C0 vec4
var C1 vec4
var C2 vec4
var C3 vec4
var C4 vec4
var C5 vec4
var C6 vec4
var C7 vec4
` + gpuEdgeCovSrc + `
func evalGrad(t float) vec4 {
	if StopCount <= 1.5 || t <= StopAt0.x {
		return C0
	}
	if StopCount <= 2.5 || t <= StopAt0.y {
		return mix(C0, C1, clamp((t-StopAt0.x)/max(StopAt0.y-StopAt0.x, 1e-5), 0.0, 1.0))
	}
	if StopCount <= 3.5 || t <= StopAt0.z {
		return mix(C1, C2, clamp((t-StopAt0.y)/max(StopAt0.z-StopAt0.y, 1e-5), 0.0, 1.0))
	}
	if StopCount <= 4.5 || t <= StopAt0.w {
		return mix(C2, C3, clamp((t-StopAt0.z)/max(StopAt0.w-StopAt0.z, 1e-5), 0.0, 1.0))
	}
	if StopCount <= 5.5 || t <= StopAt1.x {
		return mix(C3, C4, clamp((t-StopAt0.w)/max(StopAt1.x-StopAt0.w, 1e-5), 0.0, 1.0))
	}
	if StopCount <= 6.5 || t <= StopAt1.y {
		return mix(C4, C5, clamp((t-StopAt1.x)/max(StopAt1.y-StopAt1.x, 1e-5), 0.0, 1.0))
	}
	if StopCount <= 7.5 || t <= StopAt1.z {
		return mix(C5, C6, clamp((t-StopAt1.y)/max(StopAt1.z-StopAt1.y, 1e-5), 0.0, 1.0))
	}
	return mix(C6, C7, clamp((t-StopAt1.z)/max(StopAt1.w-StopAt1.z, 1e-5), 0.0, 1.0))
}

func ignDither(p vec2) float {
	return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5
}

func Fragment(dst vec4, pos vec2) vec4 {` + gpuTriFragCovSrc + `
	worldPos := vec2(instanceData(6), instanceData(7)) + pos
	t := 0.0
	if GradMode < 0.5 {
		t = clamp(dot(worldPos-G0, G1)/max(GParams.x, 1e-5), 0.0, 1.0)
	} else if GradMode < 1.5 {
		r0, r1 := GParams.x, GParams.y
		c, dr, d := G1-G0, r1-r0, worldPos-G0
		cc := dot(c, c)
		if cc < 1e-5 {
			t = clamp((length(d)-r0)/max(abs(dr), 1e-5), 0.0, 1.0)
		} else {
			A, hb, C := cc-dr*dr, dot(d, c)+r0*dr, dot(d, d)-r0*r0
			if abs(A) < 1e-5 {
				if abs(hb) < 1e-5 {
					return vec4(0.0)
				}
				t = C / (2.0 * hb)
				if r0+t*dr < 0.0 {
					return vec4(0.0)
				}
			} else {
				disc := hb*hb - A*C
				if disc < 0.0 {
					return vec4(0.0)
				}
				sd := sqrt(disc)
				tPos, tNeg := (hb+sd)/A, (hb-sd)/A
				if r0+tPos*dr >= 0.0 && (r0+tNeg*dr < 0.0 || tPos >= tNeg) {
					t = tPos
				} else if r0+tNeg*dr >= 0.0 {
					t = tNeg
				} else {
					return vec4(0.0)
				}
			}
			t = clamp(t, 0.0, 1.0)
		}
	} else {
		t = fract((atan2(worldPos.y-G0.y, worldPos.x-G0.x) - G1.x) / 6.28318530718)
	}
	col := evalGrad(t)
	rgb := clamp(col.rgb+vec3(ignDither(worldPos)/255.0), vec3(0.0), vec3(1.0))
	a := col.a * cov
	return vec4(rgb*a, a)
}
`

var (
	getGPUTriShader     = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(gpuTriShaderSrc) })
	getGPUTriGradShader = sync.OnceValue(func() *shader.Shader { return shader.MustCompile(gpuTriGradShaderSrc) })
)

func colorToVec4(c mygostyle.Color) [4]float32 {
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
	Stops          []ui.GradientStop
}

func (s GradSpec) isOpaque() bool {
	for _, st := range s.Stops {
		if st.Color.SRGB().A < 255 {
			return false
		}
	}
	return true
}

func gradDummyColor(grad GradSpec) mygostyle.Color {
	if grad.isOpaque() {
		return mygostyle.RGB(255, 255, 255)
	}
	return mygostyle.RGBA(255, 255, 255, 0.5)
}

type TriGradBatch struct {
	Tris TriBatch
	grad GradSpec
}

func sampleStopList(stops []ui.GradientStop, maxN int) []ui.GradientStop {
	if len(stops) <= maxN {
		return stops
	}
	out := make([]ui.GradientStop, maxN)
	out[0], out[maxN-1] = stops[0], stops[len(stops)-1]
	for i := 1; i < maxN-1; i++ {
		out[i] = stops[int(math.Round(float64(i)*float64(len(stops)-1)/float64(maxN-1)))]
	}
	return out
}

func (g *TriGradBatch) Draw(p *ui.Painter) {
	if len(g.Tris.Quads) == 0 || len(g.grad.Stops) == 0 {
		return
	}
	data := g.Tris.data
	for i, q := range g.Tris.Quads {
		base := i * triInstanceStride
		data[base+6], data[base+7] = q.X, q.Y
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
	var g1 [2]float32
	var gParams [4]float32
	switch g.grad.Mode {
	case GradLinear:
		dx, dy := g.grad.X1-g.grad.X0, g.grad.Y1-g.grad.Y0
		g1, gParams = [2]float32{dx, dy}, [4]float32{dx*dx + dy*dy}
	case GradRadial:
		g1, gParams = [2]float32{g.grad.X1, g.grad.Y1}, [4]float32{g.grad.R0, g.grad.R1}
	case GradConic:
		g1 = [2]float32{g.grad.X1, 0}
	}

	getGPUTriGradShader().DrawInstances(p, shader.Instances{Rects: g.Tris.Quads, Data: data, Stride: triInstanceStride}, shader.Options{
		Uniforms: map[string]any{
			"GradMode": float32(g.grad.Mode), "G0": [2]float32{g.grad.X0, g.grad.Y0}, "G1": g1, "GParams": gParams,
			"StopCount": float32(len(stops)), "StopAt0": stopAt0, "StopAt1": stopAt1,
			"C0": cols[0], "C1": cols[1], "C2": cols[2], "C3": cols[3],
			"C4": cols[4], "C5": cols[5], "C6": cols[6], "C7": cols[7],
		},
	})
}

type triStyle struct {
	rgba   [4]float32
	opaque bool
}

func makeTriStyle(c mygostyle.Color) triStyle {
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

type TriBatch struct {
	Quads []ui.Rect
	data  []float32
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
		nq := make([]ui.Rect, len(b.Quads), newCap)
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
	b.addTriangleDepth(p0, p1, p2, ext0, ext1, ext2, style, 0)
}

func (b *TriBatch) addTriangleDepth(p0, p1, p2 [2]float32, ext0, ext1, ext2 bool, style triStyle, depth int) {
	area2 := (p1[0]-p0[0])*(p2[1]-p0[1]) - (p1[1]-p0[1])*(p2[0]-p0[0])
	absArea2 := float32(math.Abs(float64(area2)))
	if absArea2 < 1e-4 {
		return
	}
	if area2 < 0 {
		p1, p2 = p2, p1
		ext0, ext2 = ext2, ext0
	}
	minX := float32(math.Floor(float64(min(p0[0], p1[0], p2[0])) - 1.5))
	minY := float32(math.Floor(float64(min(p0[1], p1[1], p2[1])) - 1.5))
	maxX := float32(math.Ceil(float64(max(p0[0], p1[0], p2[0])) + 1.5))
	maxY := float32(math.Ceil(float64(max(p0[1], p1[1], p2[1])) + 1.5))
	if maxX <= minX || maxY <= minY {
		return
	}
	if depth < 3 {
		bboxArea := (maxX - minX) * (maxY - minY)
		triArea := absArea2 * 0.5
		if bboxArea > 16000 && bboxArea > triArea*4.5 {
			d01 := (p1[0]-p0[0])*(p1[0]-p0[0]) + (p1[1]-p0[1])*(p1[1]-p0[1])
			d12 := (p2[0]-p1[0])*(p2[0]-p1[0]) + (p2[1]-p1[1])*(p2[1]-p1[1])
			d20 := (p0[0]-p2[0])*(p0[0]-p2[0]) + (p0[1]-p2[1])*(p0[1]-p2[1])
			if d01 >= d12 && d01 >= d20 {
				m := [2]float32{0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1])}
				b.addTriangleDepth(p0, m, p2, ext0, false, ext2, style, depth+1)
				b.addTriangleDepth(m, p1, p2, ext0, ext1, false, style, depth+1)
				return
			}
			if d12 >= d20 {
				m := [2]float32{0.5 * (p1[0] + p2[0]), 0.5 * (p1[1] + p2[1])}
				b.addTriangleDepth(p0, p1, m, ext0, ext1, false, style, depth+1)
				b.addTriangleDepth(p0, m, p2, false, ext1, ext2, style, depth+1)
				return
			}
			m := [2]float32{0.5 * (p2[0] + p0[0]), 0.5 * (p2[1] + p0[1])}
			b.addTriangleDepth(p0, p1, m, ext0, false, ext2, style, depth+1)
			b.addTriangleDepth(m, p1, p2, false, ext1, ext2, style, depth+1)
			return
		}
	}
	c := style.rgba
	opaque := style.opaque
	b.Quads = append(b.Quads, ui.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	b.data = append(b.data,
		p0[0]-minX, p0[1]-minY, p1[0]-minX, p1[1]-minY, p2[0]-minX, p2[1]-minY,
		c[0], c[1], c[2], c[3],
		triEdgeMode(ext0, opaque, p0, p1), triEdgeMode(ext1, opaque, p1, p2), triEdgeMode(ext2, opaque, p2, p0),
	)
}

func (b *TriBatch) Draw(p *ui.Painter) {
	if len(b.Quads) > 0 {
		getGPUTriShader().DrawInstances(p, shader.Instances{Rects: b.Quads, Data: b.data, Stride: triInstanceStride}, shader.Options{})
	}
}

func appendTriGradBatchCmd(cmds *[]DrawCmd, tmp TriBatch, grad GradSpec) {
	if len(tmp.Quads) > 0 {
		*cmds = append(*cmds, DrawCmd{Kind: CmdTriGradBatch, TriGrads: &TriGradBatch{Tris: tmp, grad: grad}})
	}
}

type ringBBox struct{ minX, minY, maxX, maxY float32 }

func (b ringBBox) overlaps(o ringBBox) bool {
	return b.minX < o.maxX && b.maxX > o.minX && b.minY < o.maxY && b.maxY > o.minY
}

func (b ringBBox) contains(pt [2]float32) bool {
	return pt[0] >= b.minX && pt[0] <= b.maxX && pt[1] >= b.minY && pt[1] <= b.maxY
}

func computeRingBBox(r [][2]float32) ringBBox {
	b := ringBBox{r[0][0], r[0][1], r[0][0], r[0][1]}
	for _, pt := range r[1:] {
		b.minX, b.maxX = min(b.minX, pt[0]), max(b.maxX, pt[0])
		b.minY, b.maxY = min(b.minY, pt[1]), max(b.maxY, pt[1])
	}
	return b
}

func RingsBounds(rings [][][2]float32) ui.Rect {
	b := ringBBox{math.MaxFloat32, math.MaxFloat32, -math.MaxFloat32, -math.MaxFloat32}
	for _, r := range rings {
		if len(r) == 0 {
			continue
		}
		rb := computeRingBBox(r)
		b.minX, b.maxX = min(b.minX, rb.minX), max(b.maxX, rb.maxX)
		b.minY, b.maxY = min(b.minY, rb.minY), max(b.maxY, rb.maxY)
	}
	if b.maxX <= b.minX || b.maxY <= b.minY {
		return ui.Rect{}
	}
	return ui.Rect{X: b.minX, Y: b.minY, W: b.maxX - b.minX, H: b.maxY - b.minY}
}

func makeAllTrue(n int) []bool {
	out := make([]bool, n)
	for i := range out {
		out[i] = true
	}
	return out
}

func cross2D(a, b, c [2]float32) float32 { return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]) }

func pointInTriCCW(p, a, b, c [2]float32) bool {
	return cross2D(a, b, p) >= -1e-5 && cross2D(b, c, p) >= -1e-5 && cross2D(c, a, p) >= -1e-5
}

func ringSignedArea2(ring [][2]float32) float64 {
	var area2 float64
	for i, a := range ring {
		b := ring[(i+1)%len(ring)]
		area2 += float64(a[0])*float64(b[1]) - float64(b[0])*float64(a[1])
	}
	return area2
}

func reverseRingCopy(ring [][2]float32) [][2]float32 {
	n := len(ring)
	out := make([][2]float32, n)
	for i := range n {
		out[i] = ring[n-1-i]
	}
	return out
}

func pointInRing(pt [2]float32, ring [][2]float32) bool {
	inside := false
	for i, j := 0, len(ring)-1; i < len(ring); j, i = i, i+1 {
		yi, yj := ring[i][1], ring[j][1]
		if (yi > pt[1]) != (yj > pt[1]) && pt[0] < ring[i][0]+(pt[1]-yi)*(ring[j][0]-ring[i][0])/(yj-yi) {
			inside = !inside
		}
	}
	return inside
}

func bridgeHoleIntoContour(outer [][2]float32, outerExt []bool, hole [][2]float32) ([][2]float32, []bool, bool) {
	if len(outer) < 3 || len(hole) < 3 {
		return outer, outerExt, false
	}
	if ringSignedArea2(hole) > 0 {
		hole = reverseRingCopy(hole)
	}
	on := len(outer)
	if len(outerExt) != on {
		outerExt = makeAllTrue(on)
	}
	mIdx := 0
	for i := 1; i < len(hole); i++ {
		if hole[i][0] > hole[mIdx][0] {
			mIdx = i
		}
	}
	M := hole[mIdx]

	bestX, bestEdge, bestExactVert := float32(math.MaxFloat32), -1, -1
	for i := range on {
		a, b := outer[i], outer[(i+1)%on]
		if math.Abs(float64(a[1]-M[1])) < 1e-4 && a[0] >= M[0]-1e-4 {
			if a[0] < bestX {
				bestX, bestEdge, bestExactVert = a[0], i, i
			}
			continue
		}
		if (a[1] <= M[1] && b[1] >= M[1]) || (b[1] <= M[1] && a[1] >= M[1]) {
			if dy := b[1] - a[1]; math.Abs(float64(dy)) >= 1e-6 {
				if ix := a[0] + (M[1]-a[1])/dy*(b[0]-a[0]); ix >= M[0]-1e-4 && ix < bestX {
					bestX, bestEdge, bestExactVert = ix, i, -1
				}
			}
		}
	}
	if bestEdge < 0 {
		return outer, outerExt, false
	}
	pIdx := bestExactVert
	if pIdx < 0 {
		pIdx = bestEdge
		if e1 := (bestEdge + 1) % on; outer[e1][0] > outer[bestEdge][0] {
			pIdx = e1
		}
	}
	P, I := outer[pIdx], [2]float32{bestX, M[1]}
	if bestCos := float32(-2); math.Abs(float64(cross2D(M, I, P))) > 1e-4 {
		tA, tB, tC := M, I, P
		if cross2D(tA, tB, tC) < 0 {
			tB, tC = tC, tB
		}
		for i, v := range outer {
			if i == pIdx || !pointInTriCCW(v, tA, tB, tC) {
				continue
			}
			dx, dy := v[0]-M[0], v[1]-M[1]
			if l := float32(math.Hypot(float64(dx), float64(dy))); l > 1e-5 && dx/l > bestCos {
				bestCos, pIdx = dx/l, i
			}
		}
	}

	hn := len(hole)
	combined := make([][2]float32, 0, on+hn+2)
	edgeExt := make([]bool, 0, on+hn+2)
	for i := 0; i <= pIdx; i++ {
		combined = append(combined, outer[i])
		edgeExt = append(edgeExt, i < pIdx && outerExt[i])
	}
	for k := 0; k <= hn; k++ {
		combined = append(combined, hole[(mIdx+k)%hn])
		edgeExt = append(edgeExt, k < hn)
	}
	for i := pIdx; i < on; i++ {
		combined = append(combined, outer[i])
		edgeExt = append(edgeExt, outerExt[i])
	}
	return combined, edgeExt, true
}

type triScratch struct {
	idx     []int
	edgeExt []bool
}

var triScratchPool = adt.NewPool(func() *triScratch {
	return &triScratch{}
})

func TriangulateRingInto(dst *TriBatch, ring [][2]float32, col mygostyle.Color) bool {
	return triangulateRingWithFlagsInto(dst, ring, nil, makeTriStyle(col))
}

func triangulateRingWithFlagsInto(dst *TriBatch, ring [][2]float32, initEdgeExt []bool, style triStyle) bool {
	n := len(ring)
	if n < 3 {
		return true
	}
	if n == 3 {
		e0, e1, e2 := true, true, true
		if len(initEdgeExt) == 3 {
			e0, e1, e2 = initEdgeExt[0], initEdgeExt[1], initEdgeExt[2]
		}
		dst.addTriangle(ring[0], ring[1], ring[2], e0, e1, e2, style)
		return true
	}
	area2 := ringSignedArea2(ring)
	if math.Abs(area2) < 1e-4 {
		return true
	}
	if n == 4 && initEdgeExt == nil {
		p0, p1, p2, p3 := ring[0], ring[1], ring[2], ring[3]
		if area2 < 0 {
			p1, p3 = p3, p1
		}
		if cross2D(p0, p1, p2) >= 0 && cross2D(p1, p2, p3) >= 0 && cross2D(p2, p3, p0) >= 0 && cross2D(p3, p0, p1) >= 0 {
			dst.addTriangle(p0, p1, p2, true, true, false, style)
			dst.addTriangle(p0, p2, p3, false, true, true, style)
			return true
		}
	}

	dst.reserve(n - 2)
	sc := triScratchPool.Get()
	if cap(sc.idx) < n {
		sc.idx = make([]int, n)
	} else {
		sc.idx = sc.idx[:n]
	}
	if cap(sc.edgeExt) < n {
		sc.edgeExt = make([]bool, n)
	} else {
		sc.edgeExt = sc.edgeExt[:n]
	}
	idx := sc.idx
	edgeExt := sc.edgeExt
	defer func() {
		if cap(sc.idx) <= 4096 && cap(sc.edgeExt) <= 4096 {
			triScratchPool.Put(sc)
		}
	}()

	for i := range n {
		if area2 > 0 {
			idx[i] = i
			if len(initEdgeExt) == n {
				edgeExt[i] = initEdgeExt[i]
			} else {
				edgeExt[i] = true
			}
		} else {
			idx[i] = n - 1 - i
			if len(initEdgeExt) == n {
				edgeExt[i] = initEdgeExt[(n-2-i+n)%n]
			} else {
				edgeExt[i] = true
			}
		}
	}

	m := n
	removeVert := func(i, prev int, newPrevExt bool) {
		copy(idx[i:], idx[i+1:m])
		copy(edgeExt[i:], edgeExt[i+1:m])
		if prev < i {
			edgeExt[prev] = newPrevExt
		} else {
			edgeExt[m-2] = newPrevExt
		}
		m--
	}

	for guard := m * 3; m > 3 && guard > 0; guard-- {
		bestEarIdx, bestEarPrev, bestEarNext := -1, 0, 0
		bestEarArea := float32(math.MaxFloat32)
		bestRelaxIdx, bestRelaxCr := -1, float32(-1)
		removedCollinear := false
		for i := range m {
			prev, next := (i-1+m)%m, (i+1)%m
			pa, pb, pc := ring[idx[prev]], ring[idx[i]], ring[idx[next]]
			cr := cross2D(pa, pb, pc)
			if cr <= 1e-5 {
				if cr >= -1e-5 && edgeExt[prev] && edgeExt[i] && (pb[0]-pa[0])*(pc[0]-pb[0])+(pb[1]-pa[1])*(pc[1]-pb[1]) > 0 {
					removeVert(i, prev, true)
					removedCollinear = true
					break
				}
				continue
			}
			if cr > bestRelaxCr {
				bestRelaxCr, bestRelaxIdx = cr, i
			}
			tb := ringBBox{min(pa[0], pb[0], pc[0]), min(pa[1], pb[1], pc[1]), max(pa[0], pb[0], pc[0]), max(pa[1], pb[1], pc[1])}
			earArea := (tb.maxX - tb.minX + 3) * (tb.maxY - tb.minY + 3)
			if earArea >= bestEarArea {
				continue
			}
			hasInside := false
			for j := range m {
				if j == prev || j == i || j == next {
					continue
				}
				pt := ring[idx[j]]
				if pt != pa && pt != pb && pt != pc && tb.contains(pt) && pointInTriCCW(pt, pa, pb, pc) {
					hasInside = true
					break
				}
			}
			if hasInside {
				continue
			}
			bestEarArea = earArea
			bestEarIdx, bestEarPrev, bestEarNext = i, prev, next
		}
		if removedCollinear {
			continue
		}
		if bestEarIdx >= 0 {
			pa, pb, pc := ring[idx[bestEarPrev]], ring[idx[bestEarIdx]], ring[idx[bestEarNext]]
			dst.addTriangle(pa, pb, pc, edgeExt[bestEarPrev], edgeExt[bestEarIdx], false, style)
			removeVert(bestEarIdx, bestEarPrev, false)
		} else {
			i := max(0, bestRelaxIdx)
			prev, next := (i-1+m)%m, (i+1)%m
			dst.addTriangle(ring[idx[prev]], ring[idx[i]], ring[idx[next]], edgeExt[prev], edgeExt[i], false, style)
			removeVert(i, prev, false)
		}
	}
	if m == 3 {
		dst.addTriangle(ring[idx[0]], ring[idx[1]], ring[idx[2]], edgeExt[0], edgeExt[1], edgeExt[2], style)
	}
	return true
}

func TriangulateRingsInto(dst *TriBatch, rawRings [][][2]float32, col mygostyle.Color, evenOdd bool) bool {
	style := makeTriStyle(col)
	if len(rawRings) <= 1 {
		if len(rawRings) == 1 {
			return triangulateRingWithFlagsInto(dst, rawRings[0], nil, style)
		}
		return true
	}
	type ringMeta struct {
		pts           [][2]float32
		area, absArea float64
		box           ringBBox
	}
	metas := make([]ringMeta, 0, len(rawRings))
	for _, r := range rawRings {
		if len(r) < 3 {
			continue
		}
		if a := ringSignedArea2(r); math.Abs(a) >= 1e-4 {
			metas = append(metas, ringMeta{pts: r, area: a, absArea: math.Abs(a), box: computeRingBBox(r)})
		}
	}
	if len(metas) <= 1 {
		if len(metas) == 1 {
			return triangulateRingWithFlagsInto(dst, metas[0].pts, nil, style)
		}
		return true
	}

	triAll := func() bool {
		for _, m := range metas {
			triangulateRingWithFlagsInto(dst, m.pts, nil, style)
		}
		return true
	}
	disjoint := true
	for i := 0; i < len(metas) && disjoint; i++ {
		for j := i + 1; j < len(metas); j++ {
			if metas[i].box.overlaps(metas[j].box) {
				disjoint = false
				break
			}
		}
	}
	if disjoint {
		return triAll()
	}
	if !evenOdd {
		posCount, negCount := 0, 0
		for _, m := range metas {
			if m.area > 0 {
				posCount++
			} else {
				negCount++
			}
		}
		if posCount == 0 || negCount == 0 {
			return triAll()
		}
	}

	sort.Slice(metas, func(i, j int) bool { return metas[i].absArea > metas[j].absArea })
	parent, depth, isHole := make([]int, len(metas)), make([]int, len(metas)), make([]bool, len(metas))
	holesByParent := make(map[int][]int)
	for i := range metas {
		parent[i] = -1
		pt := metas[i].pts[0]
		for j := i - 1; j >= 0; j-- {
			if metas[j].box.contains(pt) && pointInRing(pt, metas[j].pts) {
				parent[i], depth[i] = j, depth[j]+1
				break
			}
		}
		if p := parent[i]; p >= 0 {
			if evenOdd {
				isHole[i] = depth[i]%2 == 1
			} else if !isHole[p] && (metas[i].area > 0) != (metas[p].area > 0) {
				isHole[i] = true
			}
			if isHole[i] {
				holesByParent[p] = append(holesByParent[p], i)
			}
		}
	}

	for i := range metas {
		if isHole[i] {
			continue
		}
		holes := holesByParent[i]
		if len(holes) == 0 {
			triangulateRingWithFlagsInto(dst, metas[i].pts, nil, style)
			continue
		}
		outer := metas[i].pts
		if metas[i].area < 0 {
			outer = reverseRingCopy(outer)
		}
		outerExt := makeAllTrue(len(outer))
		sort.Slice(holes, func(a, b int) bool { return metas[holes[a]].box.maxX > metas[holes[b]].box.maxX })
		for _, hi := range holes {
			outer, outerExt, _ = bridgeHoleIntoContour(outer, outerExt, metas[hi].pts)
		}
		triangulateRingWithFlagsInto(dst, outer, outerExt, style)
	}
	return true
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

func TryEmitGPUFillRings(cmds *[]DrawCmd, rings [][][2]float32, col mygostyle.Color, evenOdd bool) bool {
	if len(rings) == 0 {
		return true
	}
	est := estimateRingTris(rings)
	if n := len(*cmds); n > 0 && (*cmds)[n-1].Kind == CmdTriBatch {
		dst := (*cmds)[n-1].Tris
		prevQ, prevD := len(dst.Quads), len(dst.data)
		dst.reserve(est)
		if !TriangulateRingsInto(dst, rings, col, evenOdd) {
			dst.Quads = dst.Quads[:prevQ]
			dst.data = dst.data[:prevD]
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
