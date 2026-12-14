package engine_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"image"
	"image/png"
	"path/filepath"
	"testing"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	render "github.com/AnonTokyoLabs/haruhikage"
)

func renderSinglePNG(t *testing.T, eng *engine.Engine, frame int, workers int) (*image.RGBA, []byte) {
	t.Helper()
	var img *image.RGBA
	err := eng.RenderStills(context.Background(), []int{frame}, render.Options{
		Renderer: render.GPU,
		Workers:  workers,
	}, func(_ int, m *image.RGBA) error {
		img = m
		return nil
	})
	if err != nil {
		t.Fatalf("render frame %d (workers=%d) failed: %v", frame, workers, err)
	}
	if img == nil {
		t.Fatalf("frame %d produced nil image", frame)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return img, buf.Bytes()
}

func Test3DMathCameraAndGeometries(t *testing.T) {
	eng, err := engine.LoadFile(filepath.Join("testdata", "3d", "math_and_camera.tsx"), engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile failed: %v", err)
	}
	img, _ := renderSinglePNG(t, eng, 2, 1)
	// Top-left corner must be dark navy clearColor (#0f172a), never blank white.
	bg := img.RGBAAt(4, 4)
	if bg.R > 40 || bg.G > 50 || bg.B > 70 {
		t.Fatalf("expected dark navy clearColor at corner, got RGBA(%d,%d,%d,%d)", bg.R, bg.G, bg.B, bg.A)
	}
	// Center pixel should be non-background cyan cube lit by directional light.
	c := img.RGBAAt(img.Bounds().Dx()/2, img.Bounds().Dy()/2)
	if (c.B < 40 && c.G < 40) || (c.R > 240 && c.G > 240 && c.B > 240) {
		t.Fatalf("expected lit 3D cube at center, got RGBA(%d,%d,%d,%d)", c.R, c.G, c.B, c.A)
	}
}

func Test3DRenderTextureVirtualCanvasAndMToon(t *testing.T) {
	eng, err := engine.LoadFile(filepath.Join("testdata", "3d", "render_texture_and_mtoon.tsx"), engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile failed: %v", err)
	}
	img, _ := renderSinglePNG(t, eng, 1, 1)
	w, h := img.Bounds().Dx(), img.Bounds().Dy()

	// Left plane (x ≈ 0.25*w, y ≈ 0.5*h): bright green from <RenderTexture>!
	left := img.RGBAAt(w/4, h/2)
	if left.G < 150 || left.R > 90 {
		t.Errorf("RenderTexture plane expected green at (%d,%d), got RGBA(%d,%d,%d,%d)", w/4, h/2, left.R, left.G, left.B, left.A)
	}
	// Right plane (x ≈ 0.85*w, y ≈ 0.5*h): pink from VirtualCanvas CanvasTexture!
	right := img.RGBAAt(w*85/100, h/2)
	if right.R < 170 || right.B < 100 {
		t.Errorf("VirtualCanvas CanvasTexture plane expected pink at (%d,%d), got RGBA(%d,%d,%d,%d)", w*85/100, h/2, right.R, right.G, right.B, right.A)
	}
	// User-land cel-shaded sphere near center-right (x ≈ 0.58*w, y ≈ 0.5*h): sky blue cel shade!
	mid := img.RGBAAt(w*58/100, h/2)
	if mid.B < 100 || mid.R > 220 {
		t.Errorf("Cel-shaded sphere expected blue-lit pixel at (%d,%d), got RGBA(%d,%d,%d,%d)", w*58/100, h/2, mid.R, mid.G, mid.B, mid.A)
	}
	// Z-buffered <Element3D> amber badge floating above center-right: verify non-background warm amber pixels exist.
	amberPx := 0
	for y := 0; y < h/2; y++ {
		for x := w / 3; x < w*3/4; x++ {
			px := img.RGBAAt(x, y)
			if px.R > 200 && px.G > 110 && px.B < 60 {
				amberPx++
			}
		}
	}
	if amberPx < 50 {
		t.Errorf("expected Z-buffered <Element3D> amber badge pixels in upper-center, got %d", amberPx)
	}
}

func Test3DImperativeThreeJSMode(t *testing.T) {
	eng, err := engine.LoadFile(filepath.Join("testdata", "3d", "imperative_three.tsx"), engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile failed: %v", err)
	}
	img, _ := renderSinglePNG(t, eng, 2, 1)
	bg := img.RGBAAt(4, 4)
	if bg.R > 40 || bg.G > 50 || bg.B > 70 {
		t.Fatalf("expected dark navy clearColor at corner, got RGBA(%d,%d,%d,%d)", bg.R, bg.G, bg.B, bg.A)
	}
	c := img.RGBAAt(img.Bounds().Dx()/2, img.Bounds().Dy()/2)
	// Hero sphere is pink (#f472b6) with clearcoat.
	if c.R < 100 || (c.R > 240 && c.G > 240 && c.B > 240) {
		t.Fatalf("expected imperative Three.js pink clearcoat sphere at center, got RGBA(%d,%d,%d,%d)", c.R, c.G, c.B, c.A)
	}
}

func Test3DGLTFAndHDRIEndToEnd(t *testing.T) {
	eng, err := engine.LoadFile(filepath.Join("testdata", "3d", "glb_and_hdri.tsx"), engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile glb_and_hdri failed: %v", err)
	}
	img, _ := renderSinglePNG(t, eng, 1, 1)
	w, h := img.Bounds().Dx(), img.Bounds().Dy()

	// Center hits the golden-yellow PBR GLB quad lit by directional + HDRI IBL.
	center := img.RGBAAt(w/2, h/2)
	if center.R < 150 || center.G < 120 || center.R <= center.B {
		t.Errorf("GLB PBR model center expected golden yellow, got RGBA(%d,%d,%d,%d)", center.R, center.G, center.B, center.A)
	}
	// Top-left corner hits the bright cyan HDRI skybox (background="environment").
	sky := img.RGBAAt(8, 8)
	if sky.B < 120 || sky.G < 100 || sky.B <= sky.R {
		t.Errorf("HDRI skybox top-left expected cyan sky, got RGBA(%d,%d,%d,%d)", sky.R, sky.G, sky.B, sky.A)
	}
}

// Test 4: Concurrency determinism (--workers=1 vs --workers=4 byte-exact SHA-256)
// and 1080p 4x MSAA + 2048 shadow map GPU throughput baseline.
func Test3DConcurrencyDeterminismAndPerf(t *testing.T) {
	smokePath := filepath.Join("..", "..", "examples", "3d-pbr-smoke", "index.tsx")

	eng1, err := engine.LoadFile(smokePath, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile smoke (1) failed: %v", err)
	}
	img1, png1 := renderSinglePNG(t, eng1, 30, 1)
	sum1 := sha256.Sum256(png1)

	// Render a multi-frame batch with Workers=4 and extract frame 30 to exercise
	// real parallel multi-device rendering across 4 D3D11 worker threads!
	eng4, err := engine.LoadFile(smokePath, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile smoke (4) failed: %v", err)
	}
	var img4 *image.RGBA
	var frame30Bytes []byte
	frames := []int{27, 28, 29, 30}
	err = eng4.RenderStills(context.Background(), frames, render.Options{
		Renderer: render.GPU,
		Workers:  4,
	}, func(idx int, m *image.RGBA) error {
		if idx == 30 {
			cp := image.NewRGBA(m.Bounds())
			copy(cp.Pix, m.Pix)
			img4 = cp
			var buf bytes.Buffer
			if err := png.Encode(&buf, cp); err != nil {
				return err
			}
			frame30Bytes = buf.Bytes()
		}
		return nil
	})
	if err != nil {
		t.Fatalf("parallel workers=4 render failed: %v", err)
	}
	sum4 := sha256.Sum256(frame30Bytes)

	t.Logf("frame 30 SHA-256 (workers=1): %s", hex.EncodeToString(sum1[:]))
	t.Logf("frame 30 SHA-256 (workers=4): %s", hex.EncodeToString(sum4[:]))
	if sum1 != sum4 {
		diffPx, maxDiff := 0, 0
		shown := 0
		b := img1.Bounds()
		for y := b.Min.Y; y < b.Max.Y; y++ {
			for x := b.Min.X; x < b.Max.X; x++ {
				c1, c4 := img1.RGBAAt(x, y), img4.RGBAAt(x, y)
				if c1 != c4 {
					diffPx++
					for _, d := range []int{int(c1.R) - int(c4.R), int(c1.G) - int(c4.G), int(c1.B) - int(c4.B), int(c1.A) - int(c4.A)} {
						if d < 0 {
							d = -d
						}
						if d > maxDiff {
							maxDiff = d
						}
					}
					if shown < 8 {
						t.Logf("  diff@(%d,%d): w1=%v w4=%v", x, y, c1, c4)
						shown++
					}
				}
			}
		}
		t.Fatalf("non-deterministic 3D render between workers=1 and workers=4! diffPx=%d maxDiff=%d\n  w=1: %x\n  w=4: %x", diffPx, maxDiff, sum1, sum4)
	}

	// Quick 20-frame 1080p throughput measurement (warm + timed).
	benchFrames := make([]int, 20)
	for i := range benchFrames {
		benchFrames[i] = i
	}
	start := time.Now()
	err = eng1.RenderStills(context.Background(), benchFrames, render.Options{
		Renderer: render.GPU,
		Workers:  1,
	}, func(_ int, _ *image.RGBA) error { return nil })
	if err != nil {
		t.Fatalf("perf run failed: %v", err)
	}
	elapsed := time.Since(start)
	t.Logf("1080p 4x MSAA + 2048 PCF Shadow + 100 InstancedMesh + RenderTexture + Glow/Vignette: 20 frames in %v (%.2f ms/frame end-to-end incl. JS+readback)",
		elapsed, float64(elapsed.Milliseconds())/20.0)
}

func Test3DHotPathStressAndLazyHydration(t *testing.T) {
	path := filepath.Join("testdata", "3d", "instanced_stress.tsx")
	eng1, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile instanced_stress.tsx failed: %v", err)
	}
	img1, bytes1 := renderSinglePNG(t, eng1, 7, 1)
	nonBg := 0
	b := img1.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			c := img1.RGBAAt(x, y)
			if int(c.R)-8 > 15 || int(c.G)-12 > 15 || int(c.B)-24 > 15 {
				nonBg++
			}
		}
	}
	if nonBg < 10000 {
		t.Fatalf("expected substantial 3D geometry in 2000-instance stress scene, got %d non-bg px", nonBg)
	}

	eng4, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile instanced_stress.tsx (w=4) failed: %v", err)
	}
	var bytes4 []byte
	var img4 *image.RGBA
	err = eng4.RenderStills(context.Background(), []int{0, 3, 7, 11, 14}, render.Options{
		Renderer: render.GPU,
		Workers:  4,
	}, func(idx int, img *image.RGBA) error {
		if idx == 7 {
			img4 = image.NewRGBA(img.Bounds())
			copy(img4.Pix, img.Pix)
			var buf bytes.Buffer
			if err := png.Encode(&buf, img); err != nil {
				return err
			}
			bytes4 = buf.Bytes()
		}
		return nil
	})
	if err != nil {
		t.Fatalf("stress parallel render (w=4) failed: %v", err)
	}
	if sha256.Sum256(bytes1) != sha256.Sum256(bytes4) {
		diffPx, maxDiff, shown := 0, 0, 0
		for y := b.Min.Y; y < b.Max.Y; y++ {
			for x := b.Min.X; x < b.Max.X; x++ {
				c1, c4 := img1.RGBAAt(x, y), img4.RGBAAt(x, y)
				if c1 != c4 {
					diffPx++
					for _, d := range []int{int(c1.R) - int(c4.R), int(c1.G) - int(c4.G), int(c1.B) - int(c4.B), int(c1.A) - int(c4.A)} {
						if d < 0 {
							d = -d
						}
						if d > maxDiff {
							maxDiff = d
						}
					}
					if shown < 8 {
						t.Logf("  diff@(%d,%d): w1=%v w4=%v", x, y, c1, c4)
						shown++
					}
				}
			}
		}
		t.Fatalf("2000-instance stress frame 7 differed between workers=1 and workers=4: diffPx=%d maxDiff=%d", diffPx, maxDiff)
	}

	// Measure 15-frame end-to-end throughput with 2,000 instances per frame.
	frames := make([]int, 15)
	for i := range frames {
		frames[i] = i
	}
	start := time.Now()
	if err := eng1.RenderStills(context.Background(), frames, render.Options{
		Renderer: render.GPU,
		Workers:  4,
	}, func(_ int, _ *image.RGBA) error { return nil }); err != nil {
		t.Fatalf("stress throughput run failed: %v", err)
	}
	elapsed := time.Since(start)
	t.Logf("2000 InstancedMesh + PathCamera + Go composeInstanceMatrices (640x360 4x MSAA PCF): 15 frames in %v (%.2f ms/frame)",
		elapsed, float64(elapsed.Milliseconds())/15.0)
}

func Test3DCustomShadersAndDeterminism(t *testing.T) {
	path := filepath.Join("testdata", "3d", "custom_shaders.tsx")

	eng1, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile custom_shaders (1) failed: %v", err)
	}
	img1, png1 := renderSinglePNG(t, eng1, 3, 1)
	sum1 := sha256.Sum256(png1)
	w, h := img1.Bounds().Dx(), img1.Bounds().Dy()

	// Background corner must stay dark navy (#090d16), never blank white.
	bg := img1.RGBAAt(4, 4)
	if bg.R > 30 || bg.G > 35 || bg.B > 50 {
		t.Fatalf("expected dark background at (4,4), got RGBA(%d,%d,%d,%d)", bg.R, bg.G, bg.B, bg.A)
	}
	// Left hologram plane (~24% x, 50% y): bright emerald-green AdditiveBlending custom surface!
	left := img1.RGBAAt(w*24/100, h/2)
	if left.G < 140 || left.G <= left.R+40 {
		t.Errorf("left custom hologram plane expected bright green, got RGBA(%d,%d,%d,%d)", left.R, left.G, left.B, left.A)
	}
	// Center <ShaderMaterial> + <RenderTexture attach="map"> + ctx.pbr(...): pink PBR-lit surface!
	// Sample slightly off-center so we hit the pink background rather than white text.
	center := img1.RGBAAt(w/2, h*38/100)
	if center.R < 110 || center.R <= center.G+35 {
		t.Errorf("center <ShaderMaterial>+<RenderTexture>+ctx.pbr expected pink, got RGBA(%d,%d,%d,%d)", center.R, center.G, center.B, center.A)
	}
	// Right displace-only <ShaderMaterial> shifted +0.25 along X (~78% x, 50% y): sky-blue PBR sphere!
	right := img1.RGBAAt(w*78/100, h/2)
	if right.B < 100 || right.B <= right.R {
		t.Errorf("right displace-only PBR sphere expected sky-blue, got RGBA(%d,%d,%d,%d)", right.R, right.G, right.B, right.A)
	}

	// Verify bit-exact determinism across Workers=4 parallel rendering.
	eng4, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile custom_shaders (4) failed: %v", err)
	}
	var png4 []byte
	err = eng4.RenderStills(context.Background(), []int{1, 2, 3, 4}, render.Options{
		Renderer: render.GPU,
		Workers:  4,
	}, func(idx int, m *image.RGBA) error {
		if idx == 3 {
			var b bytes.Buffer
			if err := png.Encode(&b, m); err != nil {
				return err
			}
			png4 = b.Bytes()
		}
		return nil
	})
	if err != nil {
		t.Fatalf("Workers=4 custom_shaders render failed: %v", err)
	}
	sum4 := sha256.Sum256(png4)
	if sum1 != sum4 {
		t.Fatalf("custom_shaders frame 3 nondeterministic: w1=%s vs w4=%s", hex.EncodeToString(sum1[:]), hex.EncodeToString(sum4[:]))
	}
	t.Logf("custom_shaders frame 3 SHA-256 (w=1 == w=4): %s", hex.EncodeToString(sum1[:]))
}

func Test3DSupersamplePrefetchAndVirtualCanvasCache(t *testing.T) {
	path := filepath.Join("testdata", "3d", "supersample_prefetch.tsx")

	eng1, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile supersample_prefetch (1) failed: %v", err)
	}
	if !eng1.NeedsPrefetchPool() {
		t.Fatalf("expected Scene3D composition to enable prefetch pool")
	}
	img1, png1 := renderSinglePNG(t, eng1, 4, 1)
	sum1 := sha256.Sum256(png1)
	w, h := img1.Bounds().Dx(), img1.Bounds().Dy()

	// Top-left corner must stay dark navy clear color.
	bg := img1.RGBAAt(4, 4)
	if bg.R > 35 || bg.G > 40 || bg.B > 65 {
		t.Fatalf("expected dark background at (4,4), got RGBA(%d,%d,%d,%d)", bg.R, bg.G, bg.B, bg.A)
	}
	// Left plane (~28% x, 50% y): cached VirtualCanvas sky-blue decal (#38bdf8).
	left := img1.RGBAAt(w*28/100, h/2)
	if left.B < 160 || left.B <= left.R+60 {
		t.Fatalf("expected cached VirtualCanvas sky-blue decal on left, got RGBA(%d,%d,%d,%d)", left.R, left.G, left.B, left.A)
	}
	// Right sphere (~72% x, 50% y): fast-path cel-shaded pink sphere!
	right := img1.RGBAAt(w*72/100, h/2)
	if right.R < 150 || right.R <= right.G+40 {
		t.Fatalf("expected fast-path cel pink sphere on right, got RGBA(%d,%d,%d,%d)", right.R, right.G, right.B, right.A)
	}

	// Verify multi-worker parallel rendering matches Workers=1 bit-for-bit across frames
	// (exercising lazy __scene3dEval, monomorphic Material3D fast-path, and vcBitmapCache).
	eng4, err := engine.LoadFile(path, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile supersample_prefetch (4) failed: %v", err)
	}
	var png4 []byte
	err = eng4.RenderStills(context.Background(), []int{0, 1, 2, 3, 4, 5}, render.Options{
		Renderer: render.GPU,
		Workers:  4,
	}, func(idx int, m *image.RGBA) error {
		if idx == 4 {
			var b bytes.Buffer
			if err := png.Encode(&b, m); err != nil {
				return err
			}
			png4 = b.Bytes()
		}
		return nil
	})
	if err != nil {
		t.Fatalf("Workers=4 supersample_prefetch render failed: %v", err)
	}
	sum4 := sha256.Sum256(png4)
	if sum1 != sum4 {
		t.Fatalf("supersample_prefetch frame 4 nondeterministic: w1=%s vs w4=%s", hex.EncodeToString(sum1[:]), hex.EncodeToString(sum4[:]))
	}
	t.Logf("supersample_prefetch frame 4 SHA-256 (w=1 == w=4): %s", hex.EncodeToString(sum1[:]))
}

func Test3DSkinnedMeshAndAnimationMixer(t *testing.T) {
	eng, err := engine.LoadFile(filepath.Join("testdata", "3d", "skinning_and_toon.tsx"), engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile skinning_and_toon failed: %v", err)
	}
	img0, _ := renderSinglePNG(t, eng, 0, 1)
	img15, _ := renderSinglePNG(t, eng, 15, 1)
	w, h := img0.Bounds().Dx(), img0.Bounds().Dy()

	// At frame 0 (t=0): bar stands straight upright -> upper-center (x=w/2, y=h*25/100) is bright cyan,
	// while mid-right (x=w*68/100, y=h*48/100) is dark background.
	top0 := img0.RGBAAt(w/2, h*25/100)
	right0 := img0.RGBAAt(w*68/100, h*48/100)
	if top0.B < 120 || top0.B <= top0.R+30 {
		t.Fatalf("frame 0 expected cyan upright SkinnedMesh at top-center, got RGBA(%d,%d,%d,%d)", top0.R, top0.G, top0.B, top0.A)
	}
	if right0.B > 60 {
		t.Fatalf("frame 0 expected dark bg at mid-right before bend, got RGBA(%d,%d,%d,%d)", right0.R, right0.G, right0.B, right0.A)
	}

	// At frame 15 (t=1s): TipBone bent -85 deg around Z to the right -> upper-center becomes dark bg,
	// and mid-right becomes bright cyan MeshToonMaterial!
	top15 := img15.RGBAAt(w/2, h*25/100)
	right15 := img15.RGBAAt(w*68/100, h*48/100)
	if top15.B > 60 {
		t.Fatalf("frame 15 expected dark bg at top-center after bend, got RGBA(%d,%d,%d,%d)", top15.R, top15.G, top15.B, top15.A)
	}
	if right15.B < 120 || right15.B <= right15.R+30 {
		t.Fatalf("frame 15 expected cyan bent SkinnedMesh at mid-right, got RGBA(%d,%d,%d,%d)", right15.R, right15.G, right15.B, right15.A)
	}
}
