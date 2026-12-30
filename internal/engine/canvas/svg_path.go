package canvas

import (
	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

var svgStreamCache adt.SyncMap[string, []float32]

// ParseSVGPathToStream parses an SVG path `d` string into the flat inline
// Canvas 2D path float32 stream (PathM/L/Q/C/Z), cached per unique string.
func ParseSVGPathToStream(d string) []float32 {
	if d == "" {
		return nil
	}
	return svgStreamCache.LoadOrCompute(d, func() []float32 {
		p, _ := hk.ParsePath(d)
		if p == nil {
			return nil
		}
		var out []float32
		p.Walk(func(op hk.PathOp, pts [][2]float32) {
			switch op {
			case hk.PathMove:
				out = append(out, PathM, pts[0][0], pts[0][1])
			case hk.PathLine:
				out = append(out, PathL, pts[0][0], pts[0][1])
			case hk.PathQuad:
				out = append(out, PathQ, pts[0][0], pts[0][1], pts[1][0], pts[1][1])
			case hk.PathCubic:
				out = append(out, PathC, pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1])
			case hk.PathClose:
				out = append(out, PathZ)
			}
		})
		return out
	})
}
