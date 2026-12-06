package canvas

import (
	"math"
	"strconv"
	"sync"
)

var svgStreamCache sync.Map // map[string][]float32

// ParseSVGPathToStream parses an SVG path `d` string into the flat inline
// Canvas 2D path float32 stream (PathM/L/Q/C/Z), cached per unique string.
func ParseSVGPathToStream(d string) []float32 {
	if d == "" {
		return nil
	}
	if v, ok := svgStreamCache.Load(d); ok {
		return v.([]float32)
	}
	out := decodeSVGPathStream(d)
	svgStreamCache.Store(d, out)
	return out
}

type svgLexer struct {
	s string
	i int
}

func (l *svgLexer) skipWS() {
	for l.i < len(l.s) {
		switch l.s[l.i] {
		case ' ', '\t', '\n', '\r', ',':
			l.i++
		default:
			return
		}
	}
}

func (l *svgLexer) hasMore() bool {
	l.skipWS()
	return l.i < len(l.s)
}

func (l *svgLexer) peekIsCmd() bool {
	l.skipWS()
	if l.i >= len(l.s) {
		return false
	}
	c := l.s[l.i]
	return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')
}

func (l *svgLexer) nextCmd() byte {
	l.skipWS()
	c := l.s[l.i]
	l.i++
	return c
}

func (l *svgLexer) nextFlag() (float64, bool) {
	l.skipWS()
	if l.i >= len(l.s) {
		return 0, false
	}
	if c := l.s[l.i]; c == '0' || c == '1' {
		l.i++
		return float64(c - '0'), true
	}
	return l.nextNum()
}

func (l *svgLexer) nextNum() (float64, bool) {
	l.skipWS()
	if l.i >= len(l.s) {
		return 0, false
	}
	start := l.i
	if l.s[l.i] == '+' || l.s[l.i] == '-' {
		l.i++
	}
	seenDigit, seenDot := false, false
	for l.i < len(l.s) {
		c := l.s[l.i]
		if c >= '0' && c <= '9' {
			seenDigit = true
			l.i++
		} else if c == '.' && !seenDot {
			seenDot = true
			l.i++
		} else {
			break
		}
	}
	if !seenDigit {
		l.i = start
		return 0, false
	}
	if l.i < len(l.s) && (l.s[l.i] == 'e' || l.s[l.i] == 'E') {
		expPos := l.i
		l.i++
		if l.i < len(l.s) && (l.s[l.i] == '+' || l.s[l.i] == '-') {
			l.i++
		}
		expDigits := false
		for l.i < len(l.s) && l.s[l.i] >= '0' && l.s[l.i] <= '9' {
			expDigits = true
			l.i++
		}
		if !expDigits {
			l.i = expPos
		}
	}
	v, err := strconv.ParseFloat(l.s[start:l.i], 64)
	return v, err == nil
}

func (l *svgLexer) nextNums(dst []float64) bool {
	for i := range dst {
		v, ok := l.nextNum()
		if !ok {
			return false
		}
		dst[i] = v
	}
	return true
}

func addRelPairs(a []float64, cx, cy float64) {
	for i := 0; i+1 < len(a); i += 2 {
		a[i] += cx
		a[i+1] += cy
	}
}

func decodeSVGPathStream(d string) []float32 {
	lx := svgLexer{s: d}
	var out []float32
	var cx, cy, sx, sy, lastCPX, lastCPY float64
	var lastCmd, cmd byte
	var a [6]float64

	reflectCP := func(c1, c2 byte) (float64, float64) {
		u := lastCmd &^ 0x20
		if u == c1 || u == c2 {
			return 2*cx - lastCPX, 2*cy - lastCPY
		}
		return cx, cy
	}

	for lx.hasMore() {
		if lx.peekIsCmd() {
			cmd = lx.nextCmd()
		} else if cmd == 0 {
			break
		}
		rel := cmd >= 'a'
		switch cmd &^ 0x20 {
		case 'M':
			if !lx.nextNums(a[:2]) {
				return out
			}
			if rel {
				addRelPairs(a[:2], cx, cy)
			}
			cx, cy, sx, sy, lastCPX, lastCPY = a[0], a[1], a[0], a[1], a[0], a[1]
			out = append(out, PathM, float32(cx), float32(cy))
			lastCmd = cmd
			if rel {
				cmd = 'l'
			} else {
				cmd = 'L'
			}
		case 'L':
			if !lx.nextNums(a[:2]) {
				return out
			}
			if rel {
				addRelPairs(a[:2], cx, cy)
			}
			cx, cy, lastCPX, lastCPY = a[0], a[1], a[0], a[1]
			out = append(out, PathL, float32(cx), float32(cy))
			lastCmd = cmd
		case 'H':
			v, ok := lx.nextNum()
			if !ok {
				return out
			}
			if rel {
				v += cx
			}
			cx, lastCPX, lastCPY = v, v, cy
			out = append(out, PathL, float32(cx), float32(cy))
			lastCmd = cmd
		case 'V':
			v, ok := lx.nextNum()
			if !ok {
				return out
			}
			if rel {
				v += cy
			}
			cy, lastCPX, lastCPY = v, cx, v
			out = append(out, PathL, float32(cx), float32(cy))
			lastCmd = cmd
		case 'Q':
			if !lx.nextNums(a[:4]) {
				return out
			}
			if rel {
				addRelPairs(a[:4], cx, cy)
			}
			out = append(out, PathQ, float32(a[0]), float32(a[1]), float32(a[2]), float32(a[3]))
			lastCPX, lastCPY, cx, cy, lastCmd = a[0], a[1], a[2], a[3], cmd
		case 'T':
			if !lx.nextNums(a[:2]) {
				return out
			}
			if rel {
				addRelPairs(a[:2], cx, cy)
			}
			x1, y1 := reflectCP('Q', 'T')
			out = append(out, PathQ, float32(x1), float32(y1), float32(a[0]), float32(a[1]))
			lastCPX, lastCPY, cx, cy, lastCmd = x1, y1, a[0], a[1], cmd
		case 'C':
			if !lx.nextNums(a[:6]) {
				return out
			}
			if rel {
				addRelPairs(a[:6], cx, cy)
			}
			out = append(out, PathC, float32(a[0]), float32(a[1]), float32(a[2]), float32(a[3]), float32(a[4]), float32(a[5]))
			lastCPX, lastCPY, cx, cy, lastCmd = a[2], a[3], a[4], a[5], cmd
		case 'S':
			if !lx.nextNums(a[:4]) {
				return out
			}
			if rel {
				addRelPairs(a[:4], cx, cy)
			}
			x1, y1 := reflectCP('C', 'S')
			out = append(out, PathC, float32(x1), float32(y1), float32(a[0]), float32(a[1]), float32(a[2]), float32(a[3]))
			lastCPX, lastCPY, cx, cy, lastCmd = a[0], a[1], a[2], a[3], cmd
		case 'A':
			if !lx.nextNums(a[:3]) {
				return out
			}
			largeArc, ok4 := lx.nextFlag()
			sweep, ok5 := lx.nextFlag()
			if !ok4 || !ok5 || !lx.nextNums(a[3:5]) {
				return out
			}
			if rel {
				addRelPairs(a[3:5], cx, cy)
			}
			out = appendSVGArcCubics(out, cx, cy, a[0], a[1], a[2], largeArc != 0, sweep != 0, a[3], a[4])
			cx, cy, lastCPX, lastCPY, lastCmd = a[3], a[4], a[3], a[4], cmd
		case 'Z':
			out = append(out, PathZ)
			cx, cy, lastCPX, lastCPY, lastCmd, cmd = sx, sy, sx, sy, cmd, 0
		default:
			return out
		}
	}
	return out
}

// appendSVGArcCubics converts an SVG elliptical arc (W3C F.6.5-F.6.6) into cubic Beziers.
func appendSVGArcCubics(out []float32, x1, y1, rx, ry, rotDeg float64, largeArc, sweep bool, x2, y2 float64) []float32 {
	if math.Abs(x1-x2) < 1e-6 && math.Abs(y1-y2) < 1e-6 {
		return out
	}
	rx, ry = math.Abs(rx), math.Abs(ry)
	if rx < 1e-6 || ry < 1e-6 {
		return append(out, PathL, float32(x2), float32(y2))
	}

	phi := rotDeg * math.Pi / 180.0
	cosP, sinP := math.Cos(phi), math.Sin(phi)
	dx2, dy2 := (x1-x2)*0.5, (y1-y2)*0.5
	x1p, y1p := cosP*dx2+sinP*dy2, -sinP*dx2+cosP*dy2
	rxSq, rySq, x1pSq, y1pSq := rx*rx, ry*ry, x1p*x1p, y1p*y1p
	if lambda := x1pSq/rxSq + y1pSq/rySq; lambda > 1 {
		s := math.Sqrt(lambda)
		rx, ry = rx*s, ry*s
		rxSq, rySq = rx*rx, ry*ry
	}
	num := max(0.0, rxSq*rySq-rxSq*y1pSq-rySq*x1pSq)
	den := rxSq*y1pSq + rySq*x1pSq
	coef := 0.0
	if den > 1e-12 {
		coef = math.Sqrt(num / den)
	}
	if largeArc == sweep {
		coef = -coef
	}
	cxp, cyp := coef*(rx*y1p/ry), coef*-(ry*x1p/rx)
	cx, cy := cosP*cxp-sinP*cyp+(x1+x2)*0.5, sinP*cxp+cosP*cyp+(y1+y2)*0.5

	ux, uy := (x1p-cxp)/rx, (y1p-cyp)/ry
	vx, vy := (-x1p-cxp)/rx, (-y1p-cyp)/ry
	theta1 := math.Atan2(uy, ux)
	dTheta := math.Atan2(ux*vy-uy*vx, ux*vx+uy*vy)
	if !sweep && dTheta > 0 {
		dTheta -= 2 * math.Pi
	} else if sweep && dTheta < 0 {
		dTheta += 2 * math.Pi
	}

	segs := max(1, int(math.Ceil(math.Abs(dTheta)/(math.Pi/2))))
	delta := dTheta / float64(segs)
	alpha := (4.0 / 3.0) * math.Tan(delta/4.0)
	mapPt := func(px, py float64) (float32, float32) {
		return float32(cx + cosP*rx*px - sinP*ry*py), float32(cy + sinP*rx*px + cosP*ry*py)
	}
	for i := range segs {
		t0 := theta1 + float64(i)*delta
		t1 := t0 + delta
		c0, s0, c1, s1 := math.Cos(t0), math.Sin(t0), math.Cos(t1), math.Sin(t1)
		cp1x, cp1y := mapPt(c0-alpha*s0, s0+alpha*c0)
		cp2x, cp2y := mapPt(c1+alpha*s1, s1-alpha*c1)
		ex, ey := mapPt(c1, s1)
		out = append(out, PathC, cp1x, cp1y, cp2x, cp2y, ex, ey)
	}
	return out
}
