package engine

import (
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestStdlibModularImports(t *testing.T) {
	entry := testdataPath("stdlib", "modular_imports.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	for _, frameIdx := range []int{0, 35, 60} {
		img, err := render.Still(eng.Composition(), frameIdx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still(frame=%d): %v", frameIdx, err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error on frame %d: %v", frameIdx, jsErr)
		}
		if img.Bounds().Dx() != 640 || img.Bounds().Dy() != 360 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
	}
}

func TestVideoConfigViewport(t *testing.T) {
	entry := testdataPath("stdlib", "viewport_rect.tsx")

	t.Run("LandscapeScale1", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{CompositionID: "landscape"})
		if err != nil {
			t.Fatalf("LoadFile(%s): %v", entry, err)
		}
		img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still: %v", err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error: %v", jsErr)
		}
		if img.Bounds().Dx() != 640 || img.Bounds().Dy() != 360 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
		// Centered green box (#22c55e => 34,197,94) at (320, 180)
		center := img.RGBAAt(320, 180)
		if center.R > 45 || center.G < 185 || center.B > 105 {
			t.Fatalf("expected green box at center (320,180), got %v", center)
		}
		// Background (#102030 => 16,32,48) at corner (10, 10)
		corner := img.RGBAAt(10, 10)
		if corner.R > 25 || corner.G > 42 || corner.B < 38 {
			t.Fatalf("expected background at (10,10), got %v", corner)
		}
	})

	t.Run("PortraitScale2", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{CompositionID: "portrait-scaled"})
		if err != nil {
			t.Fatalf("LoadFile(%s): %v", entry, err)
		}
		img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still: %v", err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error: %v", jsErr)
		}
		if img.Bounds().Dx() != 240 || img.Bounds().Dy() != 400 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
		// Centered rose box (#f43f5e => 244,63,94) at physical center (120, 200)
		center := img.RGBAAt(120, 200)
		if center.R < 230 || center.G > 80 || center.B < 80 {
			t.Fatalf("expected rose box at physical center (120,200), got %v", center)
		}
		// Outside the centered box (physical [100..140, 180..220]) at (10, 10) should be background (#0f172a)
		corner := img.RGBAAt(10, 10)
		if corner.R > 25 || corner.G > 35 || corner.B > 55 {
			t.Fatalf("expected dark background at (10,10), got %v", corner)
		}
	})
}

func TestEasingNamedCurves(t *testing.T) {
	entry := testdataPath("stdlib", "easing_curves.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	for _, frameIdx := range []int{0, 15, 30} {
		img, err := render.Still(eng.Composition(), frameIdx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still(frame=%d): %v", frameIdx, err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error on frame %d: %v", frameIdx, jsErr)
		}
		if img.Bounds().Dx() != 320 || img.Bounds().Dy() != 180 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
	}
}

func TestInterpolateKeyframes(t *testing.T) {
	entry := testdataPath("stdlib", "interpolate_keyframes.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	for _, frameIdx := range []int{0, 15, 30} {
		img, err := render.Still(eng.Composition(), frameIdx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still(frame=%d): %v", frameIdx, err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error on frame %d: %v", frameIdx, jsErr)
		}
		if img.Bounds().Dx() != 200 || img.Bounds().Dy() != 160 {
			t.Fatalf("unexpected image size: %v", img.Bounds())
		}
	}
}

func TestRandomHelpers(t *testing.T) {
	entry := testdataPath("stdlib", "random_helpers.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still: %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error: %v", jsErr)
	}
	if img.Bounds().Dx() != 200 || img.Bounds().Dy() != 160 {
		t.Fatalf("unexpected image size: %v", img.Bounds())
	}
}

func TestMotionComponents(t *testing.T) {
	entry := testdataPath("stdlib", "motion_components.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img0, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=0): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 0: %v", jsErr)
	}
	img15, err := render.Still(eng.Composition(), 15, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=15): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 15: %v", jsErr)
	}
	img30, err := render.Still(eng.Composition(), 30, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=30): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 30: %v", jsErr)
	}

	// Verify GradientTransition actually morphed background from blue (#1d4ed8) at frame 0
	// (angle=0 is bottom-to-top in CSS/MyGo) toward warm orange (#f97316, angle=90 left-to-right)
	// at frame 30 on bottom-left pixel (4, 315).
	c0 := img0.RGBAAt(4, 315)
	c15 := img15.RGBAAt(4, 315)
	c30 := img30.RGBAAt(4, 315)
	if !(c0.B > c0.R+80) {
		t.Fatalf("frame 0 bottom-left expected blue-dominant gradient, got %v", c0)
	}
	if !(c30.R > c30.B+120) {
		t.Fatalf("frame 30 bottom-left expected warm orange gradient, got %v", c30)
	}
	if c15 == c0 || c15 == c30 {
		t.Fatalf("frame 15 gradient did not interpolate smoothly: c0=%v c15=%v c30=%v", c0, c15, c30)
	}
}

func TestScene3D(t *testing.T) {
	entry := testdataPath("stdlib", "scene_3d.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	img0, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=0): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 0: %v", jsErr)
	}
	_, err = render.Still(eng.Composition(), 40, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=40): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 40: %v", jsErr)
	}
	img55, err := render.Still(eng.Composition(), 55, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("render.Still(frame=55): %v", err)
	}
	if jsErr := eng.Err(); jsErr != nil {
		t.Fatalf("JS runtime error on frame 55: %v", jsErr)
	}

	// Frame 0: camera is at Step 0 ("intro", green #22c55e) -> centered at (160, 100)
	c0 := img0.RGBAAt(160, 72)
	if c0.R > 60 || c0.G < 180 || c0.B > 110 {
		t.Fatalf("frame 0 expected green Step 0 box near center (160,72), got %v", c0)
	}
	// Frame 55: camera arrived at Step 1 ("second", rose #f43f5e) -> centered at (160, 100)
	c55 := img55.RGBAAt(160, 72)
	if c55.R < 220 || c55.G > 85 || c55.B < 75 {
		t.Fatalf("frame 55 expected rose Step 1 box near center (160,72), got %v", c55)
	}
}

func TestParticles(t *testing.T) {
	entry := testdataPath("stdlib", "particles.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}

	renderAt := func(frameIdx int) (int, int, int, int) {
		t.Helper()
		img, err := render.Still(eng.Composition(), frameIdx, render.Options{Renderer: render.CPU})
		if err != nil {
			t.Fatalf("render.Still(frame=%d): %v", frameIdx, err)
		}
		if jsErr := eng.Err(); jsErr != nil {
			t.Fatalf("JS runtime error on frame %d: %v", frameIdx, jsErr)
		}
		// Ballistic green probe (#22c55e) starts at (40,40), vx=8, gy=0.4:
		// x(n) = 40 + 8*n, y(n) = 40 + 0.4 * n*(n+1)/2
		px := 40 + 8*frameIdx
		py := 40 + int(0.4*float64(frameIdx*(frameIdx+1))/2.0)
		c := img.RGBAAt(px, py)
		if c.R > 60 || c.G < 180 || c.B > 110 {
			t.Fatalf("frame %d expected green ballistic particle at (%d,%d), got %v", frameIdx, px, py, c)
		}
		// Amber render-fn particle (#f59e0b) stationary at (280, 40)
		ca := img.RGBAAt(280, 40)
		if ca.R < 220 || ca.G < 140 || ca.B > 40 {
			t.Fatalf("frame %d expected amber render-fn particle at (280,40), got %v", frameIdx, ca)
		}
		// Pink custom renderParticle (#ec4899) stationary at (280, 160)
		cp := img.RGBAAt(280, 160)
		if cp.R < 210 || cp.G > 90 || cp.B < 130 {
			t.Fatalf("frame %d expected pink renderParticle box at (280,160), got %v", frameIdx, cp)
		}
		return int(c.R), int(c.G), int(c.B), int(c.A)
	}

	renderAt(0)
	renderAt(10)
	renderAt(25)
}
