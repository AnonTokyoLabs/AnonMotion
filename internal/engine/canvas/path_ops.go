package canvas

import (
	"math"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// Inline path opcodes inside the Float32Array command stream shared with stdlib/canvas.ts.
const (
	PathM = 1
	PathL = 2
	PathQ = 3
	PathC = 4
	PathZ = 5
)

func BuildPolygonPath(pts [][2]float32, closed bool) *ui.Path {
	var p ui.Path
	if len(pts) == 0 {
		return &p
	}
	p.MoveTo(pts[0][0], pts[0][1])
	for i := 1; i < len(pts); i++ {
		p.LineTo(pts[i][0], pts[i][1])
	}
	if closed {
		p.Close()
	}
	return &p
}

func BuildArcPath(cx, cy, r, startDeg, endDeg float64, sector bool) *ui.Path {
	var p ui.Path
	diff := endDeg - startDeg
	steps := max(int(math.Ceil(math.Abs(diff)/5.0)), 4)
	if sector {
		p.MoveTo(float32(cx), float32(cy))
	}
	for i := 0; i <= steps; i++ {
		ang := (startDeg + diff*float64(i)/float64(steps)) * math.Pi / 180.0
		px, py := float32(cx+r*math.Cos(ang)), float32(cy+r*math.Sin(ang))
		if i == 0 && !sector {
			p.MoveTo(px, py)
		} else {
			p.LineTo(px, py)
		}
	}
	if sector {
		p.Close()
	}
	return &p
}

func AffineMatrixToTransform(a, b, c, d, e, f float64) ui.Matrix {
	sx := math.Hypot(a, b)
	if sx < 1e-7 {
		return ui.Translation(float32(e), float32(f))
	}
	theta := math.Atan2(b, a)
	cosT, sinT := math.Cos(theta), math.Sin(theta)
	u, sy := c*cosT+d*sinT, -c*sinT+d*cosT
	t := ui.Scaling(float32(sx), float32(sy))
	if math.Abs(sy) > 1e-7 {
		if phiDeg := math.Atan2(u, sy) * 180.0 / math.Pi; math.Abs(phiDeg) > 1e-4 {
			t = t.Then(ui.Skewing(float32(phiDeg), 0))
		}
	}
	if thetaDeg := theta * 180.0 / math.Pi; math.Abs(thetaDeg) > 1e-4 {
		t = t.Then(ui.Rotation(float32(thetaDeg)))
	}
	if math.Abs(e) > 1e-4 || math.Abs(f) > 1e-4 {
		t = t.Then(ui.Translation(float32(e), float32(f)))
	}
	return t
}

// flattenPathStream adaptively flattens an inline Canvas 2D path stream into
// either closed polygon rings (closedFill=true) or simplified stroke polylines.
func flattenPathStream(data []float32, pc, end int, closedFill bool) [][][2]float32 {
	flatTolSq, maxDepth := float32(0.20), 7
	if closedFill {
		flatTolSq, maxDepth = 0.25, 6
	}
	var out [][][2]float32
	var cur [][2]float32
	var cx, cy float32
	hasCur := false
	initCurCap := min(max((end-pc)/3+1, 8), 256)
	startCur := func(x, y float32) {
		cur = make([][2]float32, 1, initCurCap)
		cur[0] = [2]float32{x, y}
		hasCur = true
	}

	appendPt := func(x, y float32) {
		if closedFill && len(cur) > 0 {
			dx, dy := x-cur[len(cur)-1][0], y-cur[len(cur)-1][1]
			if dx*dx+dy*dy < 1e-6 {
				return
			}
		}
		cur = append(cur, [2]float32{x, y})
	}
	flush := func() {
		if closedFill {
			if len(cur) >= 3 {
				for len(cur) > 3 {
					dx, dy := cur[len(cur)-1][0]-cur[0][0], cur[len(cur)-1][1]-cur[0][1]
					if dx*dx+dy*dy < 1e-6 {
						cur = cur[:len(cur)-1]
					} else {
						break
					}
				}
				if len(cur) >= 3 {
					out = append(out, cur)
				}
			}
			cur, hasCur = nil, false
		} else {
			if len(cur) >= 2 {
				out = append(out, simplifyCollinearInPlace(cur))
			}
			cur = nil
		}
	}

	var flatQuad func(x0, y0, x1, y1, x2, y2 float32, depth int)
	flatQuad = func(x0, y0, x1, y1, x2, y2 float32, depth int) {
		mx, my := 0.5*(x0+x2)-x1, 0.5*(y0+y2)-y1
		if depth >= maxDepth || mx*mx+my*my <= flatTolSq {
			appendPt(x2, y2)
			return
		}
		x01, y01 := 0.5*(x0+x1), 0.5*(y0+y1)
		x12, y12 := 0.5*(x1+x2), 0.5*(y1+y2)
		x012, y012 := 0.5*(x01+x12), 0.5*(y01+y12)
		flatQuad(x0, y0, x01, y01, x012, y012, depth+1)
		flatQuad(x012, y012, x12, y12, x2, y2, depth+1)
	}

	var flatCubic func(x0, y0, x1, y1, x2, y2, x3, y3 float32, depth int)
	flatCubic = func(x0, y0, x1, y1, x2, y2, x3, y3 float32, depth int) {
		dx, dy := x3-x0, y3-y0
		d2 := float32(math.Abs(float64((x1-x3)*dy - (y1-y3)*dx)))
		d3 := float32(math.Abs(float64((x2-x3)*dy - (y2-y3)*dx)))
		if dSum := d2 + d3; depth >= maxDepth || dSum*dSum <= flatTolSq*(dx*dx+dy*dy)*4 {
			appendPt(x3, y3)
			return
		}
		x01, y01 := 0.5*(x0+x1), 0.5*(y0+y1)
		x12, y12 := 0.5*(x1+x2), 0.5*(y1+y2)
		x23, y23 := 0.5*(x2+x3), 0.5*(y2+y3)
		x012, y012 := 0.5*(x01+x12), 0.5*(y01+y12)
		x123, y123 := 0.5*(x12+x23), 0.5*(y12+y23)
		x0123, y0123 := 0.5*(x012+x123), 0.5*(y012+y123)
		flatCubic(x0, y0, x01, y01, x012, y012, x0123, y0123, depth+1)
		flatCubic(x0123, y0123, x123, y123, x23, y23, x3, y3, depth+1)
	}

	for i := pc; i < end; {
		op := int(data[i])
		i++
		switch op {
		case PathM:
			if i+1 >= end {
				i = end
				break
			}
			flush()
			cx, cy = data[i], data[i+1]
			i += 2
			startCur(cx, cy)
		case PathL:
			if i+1 >= end {
				i = end
				break
			}
			x, y := data[i], data[i+1]
			i += 2
			if !hasCur {
				startCur(x, y)
			} else {
				appendPt(x, y)
			}
			cx, cy = x, y
		case PathQ:
			if i+3 >= end {
				i = end
				break
			}
			x1, y1, x2, y2 := data[i], data[i+1], data[i+2], data[i+3]
			i += 4
			if !hasCur && !closedFill {
				cx, cy = x1, y1
				startCur(x1, y1)
			}
			if hasCur {
				flatQuad(cx, cy, x1, y1, x2, y2, 0)
			}
			cx, cy = x2, y2
		case PathC:
			if i+5 >= end {
				i = end
				break
			}
			x1, y1, x2, y2, x3, y3 := data[i], data[i+1], data[i+2], data[i+3], data[i+4], data[i+5]
			i += 6
			if !hasCur && !closedFill {
				cx, cy = x1, y1
				startCur(x1, y1)
			}
			if hasCur {
				flatCubic(cx, cy, x1, y1, x2, y2, x3, y3, 0)
			}
			cx, cy = x3, y3
		case PathZ:
			if closedFill {
				flush()
			} else {
				if len(cur) >= 2 {
					start := cur[0]
					if cx != start[0] || cy != start[1] {
						cur = append(cur, start)
					}
					cx, cy = start[0], start[1]
					flush()
				} else {
					cur = nil
				}
				hasCur = false
			}
		default:
			i = end
		}
	}
	flush()
	return out
}

func FlattenFillRings(data []float32, pc, end int) [][][2]float32 {
	return flattenPathStream(data, pc, end, true)
}

func FlattenStrokePolys(data []float32, pc, end int) [][][2]float32 {
	return flattenPathStream(data, pc, end, false)
}

// DashPolys applies a Canvas 2D line dash pattern and offset to flattened polylines.
func DashPolys(polys [][][2]float32, pattern []float32, offset float32) [][][2]float32 {
	if len(pattern) == 0 {
		return polys
	}
	pat := pattern
	if len(pat)%2 == 1 {
		pat = append(append(make([]float32, 0, len(pattern)*2), pattern...), pattern...)
	}
	var totalPat float64
	for _, d := range pat {
		totalPat += float64(d)
	}
	if totalPat <= 1e-5 {
		return polys
	}
	startOff := math.Mod(float64(offset), totalPat)
	if startOff < 0 {
		startOff += totalPat
	}

	var out [][][2]float32
	for _, pts := range polys {
		if len(pts) < 2 {
			continue
		}
		patIdx, rem, off := 0, float64(pat[0]), startOff
		for off > 0 {
			if off >= rem {
				off -= rem
				patIdx = (patIdx + 1) % len(pat)
				rem = float64(pat[patIdx])
			} else {
				rem -= off
				off = 0
			}
		}
		drawing := patIdx%2 == 0
		var cur [][2]float32
		if drawing {
			cur = append(cur, pts[0])
		}
		for i := 1; i < len(pts); i++ {
			ax, ay, bx, by := float64(pts[i-1][0]), float64(pts[i-1][1]), float64(pts[i][0]), float64(pts[i][1])
			segLen := math.Hypot(bx-ax, by-ay)
			if segLen <= 1e-6 {
				continue
			}
			for pos := 0.0; pos < segLen-1e-6; {
				step := min(rem, segLen-pos)
				pos += step
				rem -= step
				t := pos / segLen
				px, py := float32(ax+(bx-ax)*t), float32(ay+(by-ay)*t)
				if drawing {
					if len(cur) == 0 {
						t0 := (pos - step) / segLen
						cur = append(cur, [2]float32{float32(ax + (bx-ax)*t0), float32(ay + (by-ay)*t0)})
					}
					cur = append(cur, [2]float32{px, py})
				}
				if rem <= 1e-6 {
					if drawing && len(cur) >= 2 {
						out = append(out, cur)
						cur = nil
					}
					patIdx = (patIdx + 1) % len(pat)
					rem = float64(pat[patIdx])
					drawing = patIdx%2 == 0
					if drawing && pos < segLen-1e-6 {
						cur = [][2]float32{{px, py}}
					}
				}
			}
		}
		if drawing && len(cur) >= 2 {
			out = append(out, cur)
		}
	}
	return out
}

// DetectAxisAlignedRect checks if rings consists of a single axis-aligned 4-vertex rectangle.
func DetectAxisAlignedRect(rings [][][2]float32) (ui.Rect, bool) {
	if len(rings) != 1 || len(rings[0]) != 4 {
		return ui.Rect{}, false
	}
	r := rings[0]
	b := computeRingBBox(r)
	const eps = 1e-3
	for _, pt := range r {
		onX := math.Abs(float64(pt[0]-b.minX)) < eps || math.Abs(float64(pt[0]-b.maxX)) < eps
		onY := math.Abs(float64(pt[1]-b.minY)) < eps || math.Abs(float64(pt[1]-b.maxY)) < eps
		if !onX || !onY {
			return ui.Rect{}, false
		}
	}
	w, h := b.maxX-b.minX, b.maxY-b.minY
	if w <= 0 || h <= 0 {
		return ui.Rect{}, false
	}
	return ui.Rect{X: b.minX, Y: b.minY, W: w, H: h}, true
}

func simplifyCollinearInPlace(pts [][2]float32) [][2]float32 {
	if len(pts) <= 2 {
		return pts
	}
	const tolSq = 0.08 * 0.08
	w := 1
	anchor := pts[0]
	for i := 1; i < len(pts)-1; i++ {
		next := pts[i+1]
		dx, dy := next[0]-anchor[0], next[1]-anchor[1]
		lenSq := dx*dx + dy*dy
		if lenSq < 1e-6 {
			continue
		}
		if cross := (pts[i][0]-anchor[0])*dy - (pts[i][1]-anchor[1])*dx; cross*cross > tolSq*lenSq {
			pts[w] = pts[i]
			w++
			anchor = pts[i]
		}
	}
	pts[w] = pts[len(pts)-1]
	return pts[:w+1]
}

func SimplifyCollinear(pts [][2]float32) [][2]float32 {
	if len(pts) <= 2 {
		return pts
	}
	const tolSq = 0.08 * 0.08
	out := append(make([][2]float32, 0, len(pts)), pts[0])
	anchor := pts[0]
	for i := 1; i < len(pts)-1; i++ {
		next := pts[i+1]
		dx, dy := next[0]-anchor[0], next[1]-anchor[1]
		lenSq := dx*dx + dy*dy
		if lenSq < 1e-6 {
			continue
		}
		if cross := (pts[i][0]-anchor[0])*dy - (pts[i][1]-anchor[1])*dx; cross*cross > tolSq*lenSq {
			out = append(out, pts[i])
			anchor = pts[i]
		}
	}
	return append(out, pts[len(pts)-1])
}

func EmitGPUStrokePolys(cmds *[]DrawCmd, polys [][][2]float32, lw float32, col s.Color) {
	for _, pts := range polys {
		*cmds = append(*cmds, DrawCmd{Kind: CmdPolyline, Points: pts, Width: lw, Color: col})
	}
}
