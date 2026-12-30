package canvas

import (
	"math"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
)

// Inline path opcodes inside the Float32Array command stream shared with stdlib/canvas.ts.
const (
	PathM = 1
	PathL = 2
	PathQ = 3
	PathC = 4
	PathZ = 5
)

func BuildPolygonPath(pts [][2]float32, closed bool) *hk.Path {
	var p hk.Path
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

func BuildArcPath(cx, cy, r, startDeg, endDeg float64, sector bool) *hk.Path {
	var p hk.Path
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

	flatQuad := func(x0, y0, x1, y1, x2, y2 float32) {
		geom.FlattenQuad(x0, y0, x1, y1, x2, y2, flatTolSq, maxDepth, appendPt)
	}
	flatCubic := func(x0, y0, x1, y1, x2, y2, x3, y3 float32) {
		geom.FlattenCubic(x0, y0, x1, y1, x2, y2, x3, y3, flatTolSq, maxDepth, appendPt)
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
				flatQuad(cx, cy, x1, y1, x2, y2)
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
				flatCubic(cx, cy, x1, y1, x2, y2, x3, y3)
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
	pat, period := geom.NormalizeDash(pattern)
	if period <= 1e-5 {
		return polys
	}
	var d geom.Dasher[float32]
	var out [][][2]float32
	for _, pts := range polys {
		if len(pts) < 2 {
			continue
		}
		d.Dash(pts, false, pat, period, offset, func(seg [][2]float32, _ [2]float32, _ bool) {
			if len(seg) >= 2 {
				out = append(out, append([][2]float32(nil), seg...))
			}
		})
	}
	return out
}

// DetectAxisAlignedRect checks if rings consists of a single axis-aligned 4-vertex rectangle.
func DetectAxisAlignedRect(rings [][][2]float32) (geom.Rect, bool) {
	if len(rings) != 1 || len(rings[0]) != 4 {
		return geom.Rect{}, false
	}
	r := rings[0]
	b := geom.RingBounds(r)
	maxX, maxY := b.X+b.W, b.Y+b.H
	const eps = 1e-3
	for _, pt := range r {
		onX := math.Abs(float64(pt[0]-b.X)) < eps || math.Abs(float64(pt[0]-maxX)) < eps
		onY := math.Abs(float64(pt[1]-b.Y)) < eps || math.Abs(float64(pt[1]-maxY)) < eps
		if !onX || !onY {
			return geom.Rect{}, false
		}
	}
	if b.W <= 0 || b.H <= 0 {
		return geom.Rect{}, false
	}
	return b, true
}

func simplifyCollinearInPlace(pts [][2]float32) [][2]float32 {
	return geom.SimplifyCollinearInPlace(pts, 0.08*0.08)
}

func SimplifyCollinear(pts [][2]float32) [][2]float32 {
	return geom.SimplifyCollinear(pts, 0.08*0.08)
}

func EmitGPUStrokePolys(cmds *[]DrawCmd, polys [][][2]float32, lw float32, col hk.Color) {
	for _, pts := range polys {
		*cmds = append(*cmds, MakePolyline(pts, lw, col))
	}
}
