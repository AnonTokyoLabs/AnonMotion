package canvas

import (
	_ "embed"
	"math"
	"sync"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/AnonTokyoLabs/haruhikage/shader"
)

//go:embed shaders/radial_circle.ts
var gpuRadialCircleShaderSrc string

const radialCircleInstanceStride = 14

var getGPURadialCircleShader = sync.OnceValue(func() *shader.Shader {
	return shader.MustCompile(gpuRadialCircleShaderSrc)
})

// RadialCircleBatch batches consecutive concentric radial-gradient circles
// (e.g. soft bokeh discs, spotlights, glows) into a single analytic SDF
// instanced draw call without polygon tessellation or stop-table SSBO reads.
type RadialCircleBatch struct {
	Quads []geom.Rect
	data  []float32
}

func (b *RadialCircleBatch) Draw(p *hk.Painter) {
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

func premulSRGB(c hk.Color) [4]float32 {
	a := float32(c.A) / 255.0
	return [4]float32{
		(float32(c.R) / 255.0) * a,
		(float32(c.G) / 255.0) * a,
		(float32(c.B) / 255.0) * a,
		a,
	}
}

func extractRadialRamp(stops []hk.GradientStop) (c0, c1 [4]float32, t0, t1 float32, ok bool) {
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
		c0, c1, c2 := stops[0].Color, stops[1].Color, stops[2].Color
		if c0.R == c1.R && c0.G == c1.G && c0.B == c1.B && c0.A == c1.A {
			return premulSRGB(c1), premulSRGB(c2), stops[1].At, stops[2].At, true
		}
		if c1.R == c2.R && c1.G == c2.G && c1.B == c2.B && c1.A == c2.A {
			return premulSRGB(c0), premulSRGB(c1), stops[0].At, stops[1].At, true
		}
	}
	return [4]float32{}, [4]float32{}, 0, 0, false
}

// TryEmitGPURadialCircle emits an analytic single-quad SDF radial-gradient circle
// into a merged CmdRadialCircleBatch when rect+rad is a circle and g is a
// concentric 2-stop or plateau 3-stop radial gradient.
func TryEmitGPURadialCircle(cmds *[]DrawCmd, rect geom.Rect, rad float32, g GradSpec) bool {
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
	if n := len(*cmds); n > 0 && (*cmds)[n-1].Kind == CmdRadialCircleBatch {
		dst = (*cmds)[n-1].RadialCircleBatch()
	}
	if dst == nil {
		dst = &RadialCircleBatch{}
		*cmds = append(*cmds, MakeRadialCircleBatch(dst))
	}
	dst.Quads = append(dst.Quads, geom.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	dst.data = append(dst.data,
		c0[0], c0[1], c0[2], c0[3],
		c1[0], c1[1], c1[2], c1[3],
		cx-minX, cy-minY, r, 1.0/g.R1, tStart, invSpan,
	)
	return true
}
