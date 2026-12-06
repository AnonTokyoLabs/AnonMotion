package canvas

import (
	"math"

	"github.com/egoist/mygo/ui"
)

func wrapPi(d float64) float64 {
	for d > math.Pi {
		d -= 2 * math.Pi
	}
	for d < -math.Pi {
		d += 2 * math.Pi
	}
	return d
}

func emitArcFan(dst *TriBatch, anchor, center, startPt, endPt [2]float32, r float32, a0, sweep float64, minSteps, maxSteps int, col ui.Color) {
	steps := min(maxSteps, max(minSteps, int(math.Ceil(math.Abs(sweep)*float64(r)/2.2))))
	prev := startPt
	for s := 1; s <= steps; s++ {
		next := endPt
		if s < steps {
			ang := a0 + sweep*float64(s)/float64(steps)
			next = [2]float32{center[0] + float32(math.Cos(ang))*r, center[1] + float32(math.Sin(ang))*r}
		}
		dst.addTriangle(anchor, prev, next, false, true, false, col)
		prev = next
	}
}

// ExpandStrokePolysInto expands arbitrary flattened polylines into non-overlapping,
// crack-free GPU triangle instances honoring Canvas 2D lineWidth/cap/join/miterLimit.
func ExpandStrokePolysInto(dst *TriBatch, polys [][][2]float32, lw float32, capCode, joinCode int, miterLimit float32, col ui.Color) {
	hw := lw * 0.5
	if hw <= 0 {
		return
	}
	if miterLimit <= 0 {
		miterLimit = 10
	}

	for _, raw := range polys {
		if len(raw) == 0 {
			continue
		}
		pts := append(make([][2]float32, 0, len(raw)), raw[0])
		for _, pt := range raw[1:] {
			dx, dy := pt[0]-pts[len(pts)-1][0], pt[1]-pts[len(pts)-1][1]
			if dx*dx+dy*dy > 1e-6 {
				pts = append(pts, pt)
			}
		}

		if len(pts) == 1 {
			p := pts[0]
			if capCode == 1 {
				st := [2]float32{p[0] + hw, p[1]}
				emitArcFan(dst, p, p, st, st, hw, 0, 2*math.Pi, 8, 32, col)
			} else if capCode == 2 {
				tl, tr := [2]float32{p[0] - hw, p[1] - hw}, [2]float32{p[0] + hw, p[1] - hw}
				br, bl := [2]float32{p[0] + hw, p[1] + hw}, [2]float32{p[0] - hw, p[1] + hw}
				dst.addTriangle(tl, tr, br, true, true, false, col)
				dst.addTriangle(tl, br, bl, false, true, true, col)
			}
			continue
		}

		closed := false
		if len(pts) >= 3 {
			dx, dy := pts[len(pts)-1][0]-pts[0][0], pts[len(pts)-1][1]-pts[0][1]
			if dx*dx+dy*dy < 1e-4 {
				pts, closed = pts[:len(pts)-1], true
			}
		}
		if len(pts) < 2 {
			continue
		}

		segCount := len(pts) - 1
		if closed {
			segCount = len(pts)
		}
		type segInfo struct {
			p0, p1         [2]float32
			dx, dy, nx, ny float32
			length         float32
			l0, r0, l1, r1 [2]float32
		}
		segs := make([]segInfo, segCount)
		for i := range segCount {
			a, b := pts[i], pts[(i+1)%len(pts)]
			dx, dy := b[0]-a[0], b[1]-a[1]
			l := max(float32(1e-6), float32(math.Hypot(float64(dx), float64(dy))))
			ux, uy := dx/l, dy/l
			nx, ny := -uy, ux
			segs[i] = segInfo{
				p0: a, p1: b, dx: ux, dy: uy, nx: nx, ny: ny, length: l,
				l0: [2]float32{a[0] + nx*hw, a[1] + ny*hw}, r0: [2]float32{a[0] - nx*hw, a[1] - ny*hw},
				l1: [2]float32{b[0] + nx*hw, b[1] + ny*hw}, r1: [2]float32{b[0] - nx*hw, b[1] - ny*hw},
			}
		}

		if !closed && capCode == 2 {
			shift := func(p *[2]float32, dx, dy float32) { p[0] += dx; p[1] += dy }
			s0, sL := &segs[0], &segs[segCount-1]
			shift(&s0.l0, -s0.dx*hw, -s0.dy*hw)
			shift(&s0.r0, -s0.dx*hw, -s0.dy*hw)
			shift(&sL.l1, sL.dx*hw, sL.dy*hw)
			shift(&sL.r1, sL.dx*hw, sL.dy*hw)
		}

		type joinData struct {
			active                       bool
			anchor, outA, outB, center   [2]float32
			nA, nB                       [2]float32
		}
		joinCount := segCount - 1
		if closed {
			joinCount = segCount
		}
		joins := make([]joinData, joinCount)

		for j := range joinCount {
			a, b := &segs[j], &segs[(j+1)%segCount]
			p := a.p1
			cross := a.dx*b.dy - a.dy*b.dx
			dot := a.dx*b.dx + a.dy*b.dy
			if math.Abs(float64(cross)) < 1e-4 && dot > 0 {
				continue
			}
			leftOut := cross < 0
			anchor := p
			if denom := 1.0 + dot; denom > 0.08 && float32(math.Abs(float64(cross)))*hw/denom <= 0.49*min(a.length, b.length) {
				scale := hw / denom
				sign := float32(1)
				if leftOut {
					sign = -1
				}
				innerPt := [2]float32{p[0] + sign*(a.nx+b.nx)*scale, p[1] + sign*(a.ny+b.ny)*scale}
				if leftOut {
					a.r1, b.r0 = innerPt, innerPt
				} else {
					a.l1, b.l0 = innerPt, innerPt
				}
				anchor = innerPt
			}
			outA, outB := a.r1, b.r0
			nA, nB := [2]float32{-a.nx, -a.ny}, [2]float32{-b.nx, -b.ny}
			if leftOut {
				outA, outB = a.l1, b.l0
				nA, nB = [2]float32{a.nx, a.ny}, [2]float32{b.nx, b.ny}
			}
			joins[j] = joinData{active: true, anchor: anchor, outA: outA, outB: outB, center: p, nA: nA, nB: nB}
		}

		for i, s := range segs {
			startExt := !closed && i == 0 && capCode != 1
			endExt := !closed && i == segCount-1 && capCode != 1
			dst.addTriangle(s.l0, s.r0, s.r1, startExt, true, false, col)
			dst.addTriangle(s.l0, s.r1, s.l1, false, endExt, true, col)
		}
		for _, jn := range joins {
			if jn.active {
				emitStrokeJoin(dst, jn.anchor, jn.center, jn.outA, jn.outB, jn.nA, jn.nB, hw, joinCode, miterLimit, col)
			}
		}
		if !closed && capCode == 1 {
			semiCap := func(center, startPt, endPt [2]float32, outDX, outDY float32) {
				a0 := math.Atan2(float64(startPt[1]-center[1]), float64(startPt[0]-center[0]))
				diff := wrapPi(math.Atan2(float64(outDY), float64(outDX)) - a0)
				emitArcFan(dst, center, center, startPt, endPt, hw, a0, diff*2, 4, 20, col)
			}
			s0, sL := segs[0], segs[segCount-1]
			semiCap(s0.p0, s0.l0, s0.r0, -s0.dx, -s0.dy)
			semiCap(sL.p1, sL.r1, sL.l1, sL.dx, sL.dy)
		}
	}
}

func emitStrokeJoin(dst *TriBatch, anchor, center, outA, outB, nA, nB [2]float32, hw float32, joinCode int, miterLimit float32, col ui.Color) {
	switch joinCode {
	case 0: // Miter
		if denom := 1.0 + nA[0]*nB[0] + nA[1]*nB[1]; denom > 1e-4 && float32(math.Sqrt(2.0/float64(denom))) <= miterLimit {
			scale := hw / denom
			mPt := [2]float32{center[0] + (nA[0]+nB[0])*scale, center[1] + (nA[1]+nB[1])*scale}
			dst.addTriangle(anchor, outA, mPt, false, true, false, col)
			dst.addTriangle(anchor, mPt, outB, false, true, false, col)
			return
		}
		dst.addTriangle(anchor, outA, outB, false, true, false, col)
	case 1: // Round
		a0 := math.Atan2(float64(nA[1]), float64(nA[0]))
		diff := wrapPi(math.Atan2(float64(nB[1]), float64(nB[0])) - a0)
		emitArcFan(dst, anchor, center, outA, outB, hw, a0, diff, 2, 16, col)
	default: // Bevel
		dst.addTriangle(anchor, outA, outB, false, true, false, col)
	}
}

func TryEmitGPUStrokeRibbon(cmds *[]DrawCmd, polys [][][2]float32, lw float32, capCode, joinCode int, miterLimit float32, col ui.Color) bool {
	if len(polys) == 0 || lw <= 0 {
		return true
	}
	var tmp TriBatch
	ExpandStrokePolysInto(&tmp, polys, lw, capCode, joinCode, miterLimit, col)
	appendTriBatchCmd(cmds, &tmp)
	return true
}

func TryEmitGPUStrokeRibbonGrad(cmds *[]DrawCmd, polys [][][2]float32, lw float32, capCode, joinCode int, miterLimit float32, grad GradSpec) bool {
	if len(polys) == 0 || lw <= 0 || len(grad.Stops) == 0 {
		return len(polys) == 0
	}
	var tmp TriBatch
	ExpandStrokePolysInto(&tmp, polys, lw, capCode, joinCode, miterLimit, gradDummyColor(grad))
	appendTriGradBatchCmd(cmds, tmp, grad)
	return true
}
