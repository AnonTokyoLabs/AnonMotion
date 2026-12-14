package engine

import (
	"runtime"
	"sync"
	"testing"

	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

func TestCanvas2DGPUZeroCPUFallbackAndGolden(t *testing.T) {
	var quadBatch amcanvas.TriBatch
	quad := [][2]float32{{0, 0}, {100, 0}, {100, 50}, {0, 50}}
	if !amcanvas.TriangulateRingInto(&quadBatch, quad, hk.RGB(255, 0, 0)) || len(quadBatch.Quads) != 2 {
		t.Fatalf("convex quad triangulation failed: got %d tris", len(quadBatch.Quads))
	}

	outer := [][2]float32{{0, 0}, {240, 0}, {240, 120}, {0, 120}}
	hole1 := [][2]float32{{20, 20}, {90, 20}, {90, 100}, {20, 100}}
	hole2 := [][2]float32{{140, 20}, {210, 20}, {210, 100}, {140, 100}}
	var multiHole amcanvas.TriBatch
	if !amcanvas.TriangulateRingsInto(&multiHole, [][][2]float32{outer, hole1, hole2}, hk.RGBA(10, 10, 10, 0.7), true) {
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

	img, err := hk.Still(eng.Composition(), 0, hk.Options{})
	if err != nil {
		t.Fatalf("hk.Still: %v", err)
	}
	if eng.Err() != nil {
		t.Fatalf("JS render error: %v", eng.Err())
	}
	// Full-frame check: bottom-left "GPU 2D" label varies with Windows ClearType
	// LCD subpixel fringes and non-Windows default sans-serif glyph metrics.
	fullTol := 0.02
	if runtime.GOOS != "windows" {
		fullTol = 0.06
	}
	assertGoldenPNG(t, testdataPath("canvas2d_gpu", "golden.png"), img, 3, fullTol)
	var whitePx, pinkPx int
	for y := 168; y < img.Bounds().Max.Y; y++ {
		for x := 0; x < 160; x++ {
			c := img.RGBAAt(x, y)
			if c.R > 235 && c.G > 235 && c.B > 235 {
				whitePx++
			} else if c.R > 220 && c.G < 110 && c.B > 60 && c.B < 160 {
				pinkPx++
			}
		}
	}
	if whitePx < 200 || pinkPx < 200 {
		t.Fatalf("expected GPU stroked text pixels on %s, got white=%d pink=%d", runtime.GOOS, whitePx, pinkPx)
	}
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
		comp := hk.Composition{
			Width: 240, Height: 200, FPS: 30, Frames: 1, Scale: 1,
			Background: hk.RGB(0, 0, 0),
			Draw: func(p *hk.Painter, _ hk.Frame) {
				lay := p.ShapeText(tc.text, hk.TextStyle{
					Family: tc.family, Size: tc.size, Weight: 900,
				}, 1000)
				p.Text(lay, 20, yAdj, hk.RGB(255, 255, 255))
			},
		}
		img, err := hk.Still(comp, 0, hk.Options{Renderer: hk.CPU})
		if err != nil {
			t.Fatalf("hk.Still: %v", err)
		}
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
	if !amcanvas.TryEmitGPUStrokeRibbon(&cmds, dashed, 2.0, 0, 0, 10, hk.RGBA(255, 255, 255, 0.5)) || len(cmds) != 1 || cmds[0].Kind != amcanvas.CmdTriBatch {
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
	img, err := hk.Still(eng.Composition(), 1, hk.Options{})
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

func TestRasterizeSpanConcurrencyAndAtlasGrowth(t *testing.T) {
	// 1. Large 144px multi-glyph span exceeds the initial 256x256 MaskAtlas and
	// must grow via MakeRoom rather than dropping trailing glyphs.
	var w float32
	spanComp := hk.Composition{
		Width: 1200, Height: 220, FPS: 30, Frames: 1, Scale: 1,
		Background: hk.RGB(0, 0, 0),
		Draw: func(p *hk.Painter, _ hk.Frame) {
			lay := p.ShapeText("ABCDEFGH", hk.TextStyle{Size: 144, Weight: 700, NoWrap: true}, 1200)
			w = lay.Width()
			p.Text(lay, 16, 16, hk.RGB(255, 255, 255))
		},
	}
	img, err := hk.Still(spanComp, 0, hk.Options{Renderer: hk.CPU})
	if err != nil {
		t.Fatalf("hk.Still(144px): %v", err)
	}
	if img == nil || w < 400 {
		t.Fatalf("expected wide 144px rasterized span, got w=%.1f img=%v", w, img != nil)
	}
	var leftInk, rightInk int
	midX := int(w/2) + 16
	for y := range 220 {
		for x := range 1200 {
			c := img.RGBAAt(x, y)
			if max(c.R, max(c.G, c.B)) > 40 {
				if x < midX {
					leftInk++
				} else {
					rightInk++
				}
			}
		}
	}
	if leftInk < 500 || rightInk < 500 {
		t.Fatalf("trailing glyphs dropped on 144px span (atlas overflow): leftInk=%d rightInk=%d (w=%.1f)", leftInk, rightInk, w)
	}

	// 2. Concurrent RasterizeGlyph calls while hk.Still runs concurrently.
	var wg sync.WaitGroup
	for g := range 4 {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			chars := []string{"0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "A", "B", "C", "D"}
			for i := range 24 {
				m := amcanvas.RasterizeGlyph(chars[(i+id)%len(chars)], 14+id*2, "", 105)
				if m == nil || m.Adv < 1 {
					t.Errorf("RasterizeGlyph returned empty mask")
					return
				}
			}
		}(g)
	}
	comp := hk.Composition{
		Width: 64, Height: 64, FPS: 30, Frames: 4,
		Draw: func(p *hk.Painter, _ hk.Frame) {
			p.Fill(hk.Rect{W: 64, H: 64}, hk.RGB(10, 20, 30), 0)
		},
	}
	for f := range 4 {
		if _, err := hk.Still(comp, f, hk.Options{Renderer: hk.CPU}); err != nil {
			t.Fatalf("hk.Still(%d): %v", f, err)
		}
	}
	wg.Wait()
}
