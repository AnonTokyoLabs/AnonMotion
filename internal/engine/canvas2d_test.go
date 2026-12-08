package engine

import (
	"testing"

	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/egoist/mygo/plugins/render"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func TestCanvas2DGPUZeroCPUFallbackAndGolden(t *testing.T) {
	var quadBatch amcanvas.TriBatch
	quad := [][2]float32{{0, 0}, {100, 0}, {100, 50}, {0, 50}}
	if !amcanvas.TriangulateRingInto(&quadBatch, quad, s.RGB(255, 0, 0)) || len(quadBatch.Quads) != 2 {
		t.Fatalf("convex quad triangulation failed: got %d tris", len(quadBatch.Quads))
	}

	outer := [][2]float32{{0, 0}, {240, 0}, {240, 120}, {0, 120}}
	hole1 := [][2]float32{{20, 20}, {90, 20}, {90, 100}, {20, 100}}
	hole2 := [][2]float32{{140, 20}, {210, 20}, {210, 100}, {140, 100}}
	var multiHole amcanvas.TriBatch
	if !amcanvas.TriangulateRingsInto(&multiHole, [][][2]float32{outer, hole1, hole2}, s.RGBA(10, 10, 10, 0.7), true) {
		t.Fatalf("multi-hole triangulation failed")
	}
	if len(multiHole.Quads) < 10 {
		t.Fatalf("expected >=10 triangles for rect with 2 holes, got %d", len(multiHole.Quads))
	}

	entry := testdataPath("canvas2d_gpu", "scene.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	vm, err := eng.createVM(defaultWorkerMemoryLimit)
	if err != nil {
		t.Fatalf("createVM: %v", err)
	}
	propsRaw, _ := eng.currentProps()
	if err := vm.bindComposition(propsRaw, eng.assetsJSON); err != nil {
		t.Fatalf("bindComposition: %v", err)
	}
	pf := vm.precomputeFrame(0)
	if pf.err != nil {
		t.Fatalf("precomputeFrame: %v", pf.err)
	}
	if len(pf.canvases) == 0 {
		t.Fatalf("expected at least 1 recorded Canvas2D command list")
	}
	var gpuTriBatches, gpuGradBatches int
	for _, cmds := range pf.canvases {
		for _, c := range cmds {
			switch c.Kind {
			case amcanvas.CmdFillPath, amcanvas.CmdFillPathGrad, amcanvas.CmdFillPathRadial, amcanvas.CmdFillPathConic,
				amcanvas.CmdStrokePath, amcanvas.CmdStrokePathGrad, amcanvas.CmdStrokePathConic:
				t.Fatalf("Canvas2D emitted CPU mask-atlas fallback command kind=%d", c.Kind)
			case amcanvas.CmdTriBatch:
				gpuTriBatches++
			case amcanvas.CmdTriGradBatch:
				gpuGradBatches++
			}
		}
	}
	if gpuTriBatches == 0 || gpuGradBatches < 4 {
		t.Fatalf("expected GPU tri & grad batches (linear+radial+conic+strokeGrad), got tri=%d grad=%d",
			gpuTriBatches, gpuGradBatches)
	}

	img, err := render.Still(eng.Composition(), 0, render.Options{})
	if err != nil {
		t.Fatalf("render.Still: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS render error: %v", eng.Err())
	}
	assertGoldenPNG(t, testdataPath("canvas2d_gpu", "golden.png"), img, 3, 0.002)
}

func TestCanvas2DTextBaselineMiddleAlignment(t *testing.T) {
	for _, tc := range []struct {
		text   string
		family string
		size   float32
	}{
		{"认证", "Microsoft YaHei", 68},
		{"GPU", "", 40},
	} {
		fm := amcanvas.FontLineMetricsCached(tc.text, tc.family, tc.size, 900, false)
		if fm.Baseline <= 0 || fm.Height <= 0 {
			t.Fatalf("invalid font metrics for %q (%s): %+v", tc.text, tc.family, fm)
		}
		yTarget := float32(100)
		yAdj := yTarget - (fm.Baseline - tc.size*0.37)
		tt := ui.NewTester(func() {
			ui.Box().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(s.RGB(0, 0, 0))).Draw(func(p *ui.Painter, _ ui.Rect) {
				p.RichText(20, yAdj, 1000, ui.Span{
					Text: tc.text,
					Style: s.Of(s.Font(tc.family),
						s.FontSize(tc.size),
						s.FontWeight(900),
						s.TextColor(s.RGB(255, 255, 255))),
				})
			})
		}, 240, 200)
		tt.SetScale(1)
		tt.Frame()
		img := tt.Image()
		minY, maxY := 200, -1
		for y := 0; y < 200; y++ {
			for x := 0; x < 240; x++ {
				if img.RGBAAt(x, y).R > 20 {
					if y < minY {
						minY = y
					}
					if y > maxY {
						maxY = y
					}
				}
			}
		}
		if maxY < minY {
			t.Fatalf("no glyph pixels rendered for %q", tc.text)
		}
		mid := float32(minY+maxY) * 0.5
		if diff := mid - yTarget; diff < -3 || diff > 3 {
			t.Fatalf("%q (%s %.0fpx) middle baseline drifted: ink=[%d..%d] mid=%.1f want=%.1f (diff=%+.1fpx)",
				tc.text, tc.family, tc.size, minY, maxY, mid, yTarget, diff)
		}
	}
}

func TestCanvas2DFlattenAndDashPolys(t *testing.T) {
	stream := []float32{amcanvas.PathM, 0, 0, amcanvas.PathL, 100, 0}
	polys := amcanvas.FlattenStrokePolys(stream, 0, len(stream))
	if len(polys) != 1 || len(polys[0]) != 2 {
		t.Fatalf("unexpected flattened line: %+v", polys)
	}
	dashed := amcanvas.DashPolys(polys, []float32{10, 10}, 0)
	if len(dashed) != 5 {
		t.Fatalf("got %d dashes for 100px line with [10,10], want 5", len(dashed))
	}
	var cmds []amcanvas.DrawCmd
	if !amcanvas.TryEmitGPUStrokeRibbon(&cmds, dashed, 2.0, 0, 0, 10, s.RGBA(255, 255, 255, 0.5)) || len(cmds) != 1 || cmds[0].Kind != amcanvas.CmdTriBatch {
		t.Fatalf("translucent dashes must emit pure GPU amcanvas.CmdTriBatch ribbon, got %+v", cmds)
	}

	cubic := []float32{amcanvas.PathM, 0, 0, amcanvas.PathC, 0, 100, 100, 100, 100, 0}
	cPolys := amcanvas.FlattenStrokePolys(cubic, 0, len(cubic))
	if len(cPolys) != 1 || len(cPolys[0]) < 6 {
		t.Fatalf("expected adaptive subdivision of cubic curve, got %d points", len(cPolys[0]))
	}
}

func TestCanvas2DModePath2DAndVirtualCanvas(t *testing.T) {
	entry := testdataPath("canvas2d_gpu", "path2d_virtual.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img, err := render.Still(eng.Composition(), 1, render.Options{})
	if err != nil {
		t.Fatalf("Still: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS err: %v", err)
	}
	if img == nil || len(img.Pix) < 8 {
		t.Fatalf("Canvas 2D rendered empty image")
	}
}
