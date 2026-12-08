package canvas

import (
	_ "embed"
	"math"
	"sync"

	mygostyle "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

//go:embed shaders/radial_circle.kage
var gpuRadialCircleShaderSrc string

const radialCircleInstanceStride = 14

var getGPURadialCircleShader = sync.OnceValue(func() *shader.Shader {
	return shader.MustCompile(gpuRadialCircleShaderSrc)
})

// RadialCircleBatch batches consecutive concentric radial-gradient circles
// (e.g. soft bokeh discs, spotlights, glows) into a single analytic SDF
// instanced draw call without polygon tessellation or stop-table SSBO reads.
type RadialCircleBatch struct {
	Quads []ui.Rect
	data  []float32
}

func (b *RadialCircleBatch) Draw(p *ui.Painter) {
	if len(b.Quads) == 0 {
		return
	}
	sh := getGPURadialCircleShader()
	for start := 0; start < len(b.Quads); start += shader.MaxInstances {
		end := min(start+shader.MaxInstances, len(b.Quads))
		sh.DrawInstances(p, shader.Instances{
			Rects:  b.Quads[start:end],
			Data:   b.data[start*radialCircleInstanceStride : end*radialCircleInstanceStride],
			Stride: radialCircleInstanceStride,
		}, shader.Options{})
	}
}

func premulSRGB(c mygostyle.Color) [4]float32 {
	s := c.SRGB()
	a := float32(s.A) / 255.0
	return [4]float32{
		(float32(s.R) / 255.0) * a,
		(float32(s.G) / 255.0) * a,
		(float32(s.B) / 255.0) * a,
		a,
	}
}

func extractRadialRamp(stops []ui.GradientStop) (c0, c1 [4]float32, t0, t1 float32, ok bool) {
	switch len(stops) {
	case 1:
		c := premulSRGB(stops[0].Color)
		return c, c, 0, 1, true
	case 2:
		if stops[0].At > stops[1].At {
			return [4]float32{}, [4]float32{}, 0, 0, false
		}
		return premulSRGB(stops[0].Color), premulSRGB(stops[1].Color), stops[0].At, stops[1].At, true
	case 3:
		if stops[0].At > stops[1].At || stops[1].At > stops[2].At {
			return [4]float32{}, [4]float32{}, 0, 0, false
		}
		s0, s1, s2 := stops[0].Color.SRGB(), stops[1].Color.SRGB(), stops[2].Color.SRGB()
		if s0 == s1 {
			return premulSRGB(stops[1].Color), premulSRGB(stops[2].Color), stops[1].At, stops[2].At, true
		}
		if s1 == s2 {
			return premulSRGB(stops[0].Color), premulSRGB(stops[1].Color), stops[0].At, stops[1].At, true
		}
	}
	return [4]float32{}, [4]float32{}, 0, 0, false
}

// TryEmitGPURadialCircle emits an analytic single-quad SDF radial-gradient circle
// into a merged CmdRadialCircleBatch when rect+rad is a circle and g is a
// concentric 2-stop or plateau 3-stop radial gradient.
func TryEmitGPURadialCircle(cmds *[]DrawCmd, rect ui.Rect, rad float32, g GradSpec) bool {
	if g.Mode != GradRadial || rect.W <= 0 || rect.H <= 0 || g.R1 <= 0 || g.R0 < 0 || g.R0 >= g.R1 {
		return false
	}
	if math.Abs(float64(rect.W-rect.H)) > 1e-3 {
		return false
	}
	r := rect.W * 0.5
	if rad < r-1e-3 {
		return false
	}
	cx, cy := rect.X+r, rect.Y+r
	if math.Abs(float64(g.X0-g.X1)) > 1e-3 || math.Abs(float64(g.Y0-g.Y1)) > 1e-3 {
		return false
	}
	if math.Abs(float64(g.X1-cx)) > 1e-2 || math.Abs(float64(g.Y1-cy)) > 1e-2 {
		return false
	}
	c0, c1, s0, s1, ok := extractRadialRamp(g.Stops)
	if !ok {
		return false
	}
	if c0[3] <= 0 && c1[3] <= 0 {
		return true
	}
	remap := func(at float32) float32 {
		if g.R0 > 0 {
			return (g.R0 + at*(g.R1-g.R0)) / g.R1
		}
		return at
	}
	tStart, tEnd := remap(s0), remap(s1)
	span := tEnd - tStart
	invSpan := float32(1e6)
	if span > 1e-6 {
		invSpan = 1.0 / span
	}

	minX := float32(math.Floor(float64(cx-r) - 1.5))
	minY := float32(math.Floor(float64(cy-r) - 1.5))
	maxX := float32(math.Ceil(float64(cx+r) + 1.5))
	maxY := float32(math.Ceil(float64(cy+r) + 1.5))
	if maxX <= minX || maxY <= minY {
		return true
	}

	var dst *RadialCircleBatch
	if n := len(*cmds); n > 0 && (*cmds)[n-1].Kind == CmdRadialCircleBatch && (*cmds)[n-1].RadialCircles != nil {
		dst = (*cmds)[n-1].RadialCircles
	} else {
		dst = &RadialCircleBatch{}
		*cmds = append(*cmds, DrawCmd{Kind: CmdRadialCircleBatch, RadialCircles: dst})
	}
	dst.Quads = append(dst.Quads, ui.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	dst.data = append(dst.data,
		c0[0], c0[1], c0[2], c0[3],
		c1[0], c1[1], c1[2], c1[3],
		cx-minX, cy-minY, r, 1.0/g.R1, tStart, invSpan,
	)
	return true
}
