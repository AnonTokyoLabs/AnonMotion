package canvas

import (
	"image"
	"math"
	"testing"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
)

// addTriangleAxisAligned emits a triangle strictly in the axis-aligned (cos=1, sin=0)
// frame as a ground-truth reference for OBB pixel equivalence tests.
func (b *TriBatch) addTriangleAxisAligned(p0, p1, p2 [2]float32, ext0, ext1, ext2 bool, style triStyle) {
	area2 := (p1[0]-p0[0])*(p2[1]-p0[1]) - (p1[1]-p0[1])*(p2[0]-p0[0])
	if math.Abs(float64(area2)) < 1e-4 {
		return
	}
	if area2 < 0 {
		p1, p2 = p2, p1
		ext0, ext2 = ext2, ext0
	}
	rp0, rp1, rp2, minX, minY, maxX, maxY, _ := triRotBounds(p0, p1, p2, 1, 0)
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
	b.Quads = append(b.Quads, geom.Rect{X: minX, Y: minY, W: maxX - minX, H: maxY - minY})
	b.data = append(b.data,
		nx0, ny0, c0,
		nx1, ny1, c1,
		nx2, ny2, c2,
		col[0], col[1], col[2], col[3],
		triEdgeMode(ext0, opaque, p0, p1), triEdgeMode(ext1, opaque, p1, p2), triEdgeMode(ext2, opaque, p2, p0),
	)
	if n := len(b.runs); n > 0 && b.runs[n-1].cos == 1 && b.runs[n-1].sin == 0 {
		b.runs[n-1].count++
		return
	}
	b.runs = append(b.runs, triRun{cos: 1, sin: 0, start: idx, count: 1})
}

func sumQuadArea(quads []geom.Rect) float64 {
	var total float64
	for _, q := range quads {
		total += float64(q.W) * float64(q.H)
	}
	return total
}

func renderDraw(w, h int, scale float32, fn func(p *hk.Painter)) *image.RGBA {
	pw := max(int(math.Ceil(float64(float32(w)*scale))), 1)
	ph := max(int(math.Ceil(float64(float32(h)*scale))), 1)
	img, err := hk.Still(hk.Composition{
		Width:      pw,
		Height:     ph,
		Scale:      scale,
		Frames:     1,
		Background: hk.RGB(10, 12, 24),
		Draw: func(p *hk.Painter, _ hk.Frame) {
			fn(p)
		},
	}, 0, hk.Options{Renderer: hk.CPU})
	if err != nil {
		panic(err)
	}
	return img
}

func assertImagesClose(t *testing.T, label string, got, want *image.RGBA, maxChDiff int, maxDiffRatio float64) {
	t.Helper()
	if got.Bounds() != want.Bounds() {
		t.Fatalf("%s: bounds mismatch got=%v want=%v", label, got.Bounds(), want.Bounds())
	}
	total := got.Bounds().Dx() * got.Bounds().Dy()
	bad, worst := 0, 0
	for i := 0; i < len(got.Pix); i += 4 {
		d := 0
		for c := range 4 {
			diff := int(got.Pix[i+c]) - int(want.Pix[i+c])
			if diff < 0 {
				diff = -diff
			}
			if diff > d {
				d = diff
			}
		}
		if d > worst {
			worst = d
		}
		if d > maxChDiff {
			bad++
		}
	}
	ratio := float64(bad) / float64(max(total, 1))
	if ratio > maxDiffRatio {
		t.Fatalf("%s: %d/%d pixels (%.4f%%) exceeded channel diff %d (worst=%d)",
			label, bad, total, ratio*100, maxChDiff, worst)
	}
}

func TestTriBatchOBBAreaAndRunMerging(t *testing.T) {
	// 1. Long diagonal needle triangle (like manga burst ray): exact OBB should emit
	// 1 quad with >10x less area than its AABB.
	p0 := [2]float32{200, 200}
	p1 := [2]float32{1050, 1050}
	p2 := [2]float32{208, 192}
	var obb, aabb TriBatch
	st := makeTriStyle(hk.RGBA(255, 255, 255, 0.25))
	obb.addTriangle(p0, p1, p2, true, true, true, st)
	aabb.addTriangleAxisAligned(p0, p1, p2, true, true, true, st)

	if len(obb.Quads) != 1 {
		t.Fatalf("expected 1 OBB quad for needle triangle, got %d", len(obb.Quads))
	}
	if len(obb.runs) != 1 || (obb.runs[0].cos == 1 && obb.runs[0].sin == 0) {
		t.Fatalf("expected rotated OBB run for needle triangle, got %+v", obb.runs)
	}
	ratio := sumQuadArea(aabb.Quads) / sumQuadArea(obb.Quads)
	if ratio < 10 {
		t.Fatalf("expected >=10x area reduction on diagonal needle, got %.2fx (aabb=%.0f obb=%.0f)",
			ratio, sumQuadArea(aabb.Quads), sumQuadArea(obb.Quads))
	}

	// 2. Cross-hatched +45° and -45° polylines (like chain-link fence):
	// both directions fold into the same 45° bucket and tiny round joins inherit
	// the active run, keeping the entire fence in 1 single rotated DrawInstances run.
	var polys [][][2]float32
	for k := range 8 {
		off := float32(k * 60)
		var posLine, negLine [][2]float32
		for step := range 10 {
			d := float32(step * 40)
			posLine = append(posLine, [2]float32{off + d, 20 + d})
			negLine = append(negLine, [2]float32{400 + off - d, 20 + d})
		}
		polys = append(polys, posLine, negLine)
	}
	var fenceOBB TriBatch
	ExpandStrokePolysInto(&fenceOBB, polys, 3.0, 1, 1, 10, hk.RGBA(10, 10, 30, 0.45))
	if len(fenceOBB.runs) != 1 {
		t.Fatalf("expected +45°/-45° fence with round joins to merge into 1 OBB run, got %d runs: %+v",
			len(fenceOBB.runs), fenceOBB.runs)
	}
	if math.Abs(float64(fenceOBB.runs[0].cos-obbBucketCosSin[3][0])) > 1e-4 {
		t.Fatalf("expected 45° bucket run, got cos=%v sin=%v", fenceOBB.runs[0].cos, fenceOBB.runs[0].sin)
	}
}

func TestTriBatchOBBPixelEquivalence(t *testing.T) {
	// Include triangles across all quadrants and near top-right (where R(-theta) yields negative Y).
	tris := [][3][2]float32{
		{{20, 20}, {220, 180}, {28, 12}},   // ~39° needle
		{{240, 15}, {70, 175}, {246, 22}},  // ~137° needle (negative rotated Y)
		{{10, 100}, {250, 130}, {10, 110}}, // shallow ~7° needle
		{{120, 10}, {145, 190}, {128, 10}}, // steep ~82° needle
	}
	styles := []triStyle{
		makeTriStyle(hk.RGB(240, 120, 200)),
		makeTriStyle(hk.RGBA(120, 230, 255, 0.55)),
	}
	for _, scale := range []float32{1, 2} {
		var obb, ref TriBatch
		for i, tr := range tris {
			st := styles[i%len(styles)]
			obb.addTriangle(tr[0], tr[1], tr[2], true, true, true, st)
			ref.addTriangleAxisAligned(tr[0], tr[1], tr[2], true, true, true, st)
		}
		// Verify at least one rotated run was exercised.
		hasRot := false
		for _, r := range obb.runs {
			if r.cos != 1 || r.sin != 0 {
				hasRot = true
				break
			}
		}
		if !hasRot {
			t.Fatalf("scale=%v: test failed to trigger any rotated OBB run", scale)
		}
		got := renderDraw(260, 200, scale, obb.Draw)
		want := renderDraw(260, 200, scale, ref.Draw)
		assertImagesClose(t, "TriBatch OBB vs AABB", got, want, 4, 0.003)
	}
}

func TestTriGradBatchOBBPixelEquivalence(t *testing.T) {
	stops := []hk.GradientStop{
		{At: 0, Color: hk.RGB(255, 80, 140)},
		{At: 0.5, Color: hk.RGB(120, 220, 255)},
		{At: 1, Color: hk.RGBA(40, 30, 120, 0.6)},
	}
	grads := []struct {
		name string
		spec GradSpec
	}{
		{"linear", GradSpec{Mode: GradLinear, X0: 20, Y0: 20, X1: 240, Y1: 180, Stops: stops}},
		{"radial", GradSpec{Mode: GradRadial, X0: 130, Y0: 100, X1: 130, Y1: 100, R0: 10, R1: 140, Stops: stops}},
		{"conic", GradSpec{Mode: GradConic, X0: 130, Y0: 100, X1: 0.4, Stops: stops}},
	}
	// Two skinny diagonal triangles that trigger rotated OBB runs.
	tris := [][3][2]float32{
		{{20, 20}, {230, 180}, {32, 12}},
		{{235, 25}, {35, 175}, {244, 34}},
	}
	for _, tc := range grads {
		t.Run(tc.name, func(t *testing.T) {
			var obb, ref TriBatch
			st := makeTriStyle(gradDummyColor(tc.spec))
			for _, tr := range tris {
				obb.addTriangle(tr[0], tr[1], tr[2], true, true, true, st)
				ref.addTriangleAxisAligned(tr[0], tr[1], tr[2], true, true, true, st)
			}
			obbGrad := &TriGradBatch{Tris: obb, grad: tc.spec}
			refGrad := &TriGradBatch{Tris: ref, grad: tc.spec}
			got := renderDraw(260, 200, 1, obbGrad.Draw)
			want := renderDraw(260, 200, 1, refGrad.Draw)
			assertImagesClose(t, "TriGradBatch "+tc.name, got, want, 4, 0.003)
		})
	}
}

func TestRadialCircleBatchPixelEquivalenceAndMerging(t *testing.T) {
	// 3 circles: softCircle bokeh plateau (0, 0.62, 1), 2-stop radial, and inner-radius R0 > 0.
	type circleCase struct {
		cx, cy, r float32
		spec      GradSpec
	}
	cases := []circleCase{
		{
			cx: 70, cy: 70, r: 52,
			spec: GradSpec{
				Mode: GradRadial, X0: 70, Y0: 70, X1: 70, Y1: 70, R0: 0, R1: 52,
				Stops: []hk.GradientStop{
					{At: 0, Color: hk.RGBA(140, 123, 255, 0.35)},
					{At: 0.62, Color: hk.RGBA(140, 123, 255, 0.35)},
					{At: 1, Color: hk.RGBA(0, 0, 0, 0)},
				},
			},
		},
		{
			cx: 130, cy: 95, r: 60,
			spec: GradSpec{
				Mode: GradRadial, X0: 130, Y0: 95, X1: 130, Y1: 95, R0: 0, R1: 60,
				Stops: []hk.GradientStop{
					{At: 0, Color: hk.RGBA(255, 158, 196, 0.65)},
					{At: 1, Color: hk.RGBA(20, 40, 120, 0.1)},
				},
			},
		},
		{
			cx: 195, cy: 110, r: 45,
			spec: GradSpec{
				Mode: GradRadial, X0: 195, Y0: 110, X1: 195, Y1: 110, R0: 12, R1: 45,
				Stops: []hk.GradientStop{
					{At: 0, Color: hk.RGBA(255, 255, 255, 0.5)},
					{At: 1, Color: hk.RGBA(0, 0, 0, 0)},
				},
			},
		},
	}

	var cmds []DrawCmd
	for _, tc := range cases {
		rect := geom.Rect{X: tc.cx - tc.r, Y: tc.cy - tc.r, W: tc.r * 2, H: tc.r * 2}
		if !TryEmitGPURadialCircle(&cmds, rect, tc.r, tc.spec) {
			t.Fatalf("expected TryEmitGPURadialCircle to accept concentric circle %+v", tc)
		}
	}
	if len(cmds) != 1 || cmds[0].Kind != CmdRadialCircleBatch || len(cmds[0].RadialCircleBatch().Quads) != 3 {
		t.Fatalf("expected 3 circles merged into 1 CmdRadialCircleBatch, got %+v", cmds)
	}

	// Non-concentric or 4-stop gradients must fall back cleanly.
	var fallback []DrawCmd
	if TryEmitGPURadialCircle(&fallback, geom.Rect{X: 0, Y: 0, W: 100, H: 100}, 50, GradSpec{
		Mode: GradRadial, X0: 40, Y0: 50, X1: 50, Y1: 50, R0: 0, R1: 50,
		Stops: []hk.GradientStop{{At: 0, Color: hk.RGB(255, 0, 0)}, {At: 1, Color: hk.RGBA(0, 0, 0, 0)}},
	}) {
		t.Fatalf("expected off-center radial gradient to fall back")
	}

	got := renderDraw(260, 200, 1, func(p *hk.Painter) {
		cmds[0].RadialCircleBatch().Draw(p)
	})
	want := renderDraw(260, 200, 1, func(p *hk.Painter) {
		for _, tc := range cases {
			rect := geom.Rect{X: tc.cx - tc.r, Y: tc.cy - tc.r, W: tc.r * 2, H: tc.r * 2}
			stops := tc.spec.Stops
			if tc.spec.R0 > 0 {
				remapped := make([]hk.GradientStop, 0, len(stops)+1)
				remapped = append(remapped, hk.GradientStop{At: 0, Color: stops[0].Color})
				for _, st := range stops {
					remapped = append(remapped, hk.GradientStop{At: (tc.spec.R0 + st.At*(tc.spec.R1-tc.spec.R0)) / tc.spec.R1, Color: st.Color})
				}
				stops = remapped
			}
			p.FillGradient(rect, hk.RadialGradient{Center: geom.Point{X: 0.5, Y: 0.5}, Radius: tc.spec.R1, Stops: stops}, tc.r)
		}
	})
	assertImagesClose(t, "RadialCircleBatch vs FillRadialGradient", got, want, 2, 0.001)
}
