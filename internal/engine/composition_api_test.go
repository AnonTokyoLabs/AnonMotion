package engine_test

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	render "github.com/AnonTokyoLabs/haruhikage"
	hkaudio "github.com/AnonTokyoLabs/haruhikage/audio"
)

type pixelWant struct {
	x, y    int
	r, g, b uint8
	tol     uint8
}

func compPath(name string) string {
	return filepath.Join("testdata", "composition_api", name)
}

func loadComp(t *testing.T, path string, opts engine.Options) *engine.Engine {
	t.Helper()
	eng, err := engine.LoadFile(path, opts)
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", path, err)
	}
	return eng
}

func cpuStill(t *testing.T, eng *engine.Engine, frame int) *image.RGBA {
	t.Helper()
	img, err := render.Still(eng.Composition(), frame, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still(%d): %v", frame, err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("frame %d runtime error: %v", frame, err)
	}
	return img
}

func assertPixels(t *testing.T, img *image.RGBA, wants ...pixelWant) {
	t.Helper()
	for _, w := range wants {
		c := img.RGBAAt(w.x, w.y)
		dr := max(c.R, w.r) - min(c.R, w.r)
		dg := max(c.G, w.g) - min(c.G, w.g)
		db := max(c.B, w.b) - min(c.B, w.b)
		if dr > w.tol || dg > w.tol || db > w.tol {
			t.Fatalf("pixel (%d,%d) = %v, want rgb(%d,%d,%d) ±%d", w.x, w.y, c, w.r, w.g, w.b, w.tol)
		}
	}
}

func setupTempFixture(t *testing.T, fixtureName string) (dir, entryPath string) {
	t.Helper()
	dir = t.TempDir()
	src, err := os.ReadFile(compPath(fixtureName))
	if err != nil {
		t.Fatalf("read fixture %s: %v", fixtureName, err)
	}
	entryPath = filepath.Join(dir, "index.tsx")
	if err := os.WriteFile(entryPath, src, 0o644); err != nil {
		t.Fatalf("write entry: %v", err)
	}
	return dir, entryPath
}

func writeSolidPNG(t *testing.T, path string, size int, c color.RGBA) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir %s: %v", path, err)
	}
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = c.R, c.G, c.B, c.A
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func hasAudio(pcm []int16) bool {
	return slices.ContainsFunc(pcm, func(s int16) bool { return s != 0 })
}

func TestCompositionEntriesAndStyling(t *testing.T) {
	t.Run("PureNamedComponent", func(t *testing.T) {
		path := compPath("pure_component.tsx")
		specs, err := engine.ListCompositions(path)
		if err != nil || len(specs) != 1 || specs[0].ID != "MyComposition" {
			t.Fatalf("unexpected specs: err=%v specs=%+v", err, specs)
		}
		eng := loadComp(t, path, engine.Options{})
		img0 := cpuStill(t, eng, 0)
		img45 := cpuStill(t, eng, 45)
		assertPixels(t, img0, pixelWant{10, 10, 255, 255, 255, 5})
		dark := 0
		for y := 440; y < 640; y++ {
			for x := 300; x < 1620; x++ {
				c := img0.RGBAAt(x, y)
				if c.R < 200 || c.G < 200 || c.B < 200 {
					dark++
				}
			}
		}
		if dark < 500 || bytes.Equal(img0.Pix, img45.Pix) {
			t.Fatalf("unexpected text render: dark=%d equalFrames=%v", dark, bytes.Equal(img0.Pix, img45.Pix))
		}
	})

	t.Run("FolderAndUseAssets", func(t *testing.T) {
		path := compPath("multi_folder.tsx")
		specs, err := engine.ListCompositions(path)
		if err != nil || len(specs) != 2 || specs[0].ID != "alpha" || specs[1].ID != "beta" || specs[1].FPS != 24 {
			t.Fatalf("unexpected specs: err=%v specs=%+v", err, specs)
		}
		eng := loadComp(t, path, engine.Options{CompositionID: "beta"})
		assertPixels(t, cpuStill(t, eng, 0), pixelWant{5, 5, 102, 51, 153, 15})
	})

	t.Run("HTMLAndCSSStyle", func(t *testing.T) {
		eng := loadComp(t, compPath("html_style.tsx"), engine.Options{})
		assertPixels(t, cpuStill(t, eng, 0),
			pixelWant{60, 60, 255, 0, 0, 35},
			pixelWant{156, 60, 0, 0, 255, 35},
		)
	})
}

func TestStringSrcStaticFilesAndPrefetch(t *testing.T) {
	t.Run("ImageAndAudioStringSrc", func(t *testing.T) {
		dir, entry := setupTempFixture(t, "media_string_src.tsx")
		writeSolidPNG(t, filepath.Join(dir, "green.png"), 32, color.RGBA{16, 220, 40, 255})
		wav := make([]int16, 22050)
		for i := range wav {
			wav[i] = int16(0.4 * 32767 * math.Sin(2*math.Pi*440*float64(i)/44100))
		}
		f, err := os.Create(filepath.Join(dir, "tone.wav"))
		if err != nil {
			t.Fatalf("create wav: %v", err)
		}
		err = hkaudio.WriteWAVInt16(f, 44100, 1, wav)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			t.Fatalf("WriteWAVInt16: %v", err)
		}
		eng := loadComp(t, entry, engine.Options{
			Props: map[string]any{"imgPath": "green.png", "wavPath": "tone.wav"},
		})
		if !eng.HasAudio() {
			t.Fatalf("expected HasAudio() == true")
		}
		assertPixels(t, cpuStill(t, eng, 0), pixelWant{60, 60, 16, 220, 40, 50})
		pcm, err := eng.MixSoundtrackPCM(0, 12)
		if err != nil || !hasAudio(pcm) {
			t.Fatalf("MixSoundtrackPCM: err=%v hasAudio=%v", err, hasAudio(pcm))
		}
	})

	t.Run("GetStaticFilesAndPrefetch", func(t *testing.T) {
		dir, entry := setupTempFixture(t, "static_files_and_prefetch.tsx")
		writeSolidPNG(t, filepath.Join(dir, "public", "images", "hero.png"), 16, color.RGBA{20, 210, 50, 255})
		eng := loadComp(t, entry, engine.Options{})
		assertPixels(t, cpuStill(t, eng, 0),
			pixelWant{32, 32, 20, 210, 50, 45},
			pixelWant{96, 32, 0, 0, 255, 35},
		)
	})
}

func TestSpringLoopSequenceAndLazyComponent(t *testing.T) {
	t.Run("SpringOptions", func(t *testing.T) {
		eng := loadComp(t, compPath("spring_options.tsx"), engine.Options{})
		img0 := cpuStill(t, eng, 0)
		img5 := cpuStill(t, eng, 5)
		img20 := cpuStill(t, eng, 20)

		assertPixels(t, img0,
			pixelWant{10, 10, 0, 0, 0, 0},
			pixelWant{50, 10, 0, 0, 0, 0},
			pixelWant{70, 10, 255, 255, 0, 0},
			pixelWant{90, 10, 0, 255, 255, 0},
		)
		assertPixels(t, img20,
			pixelWant{50, 10, 0, 0, 255, 0},
			pixelWant{70, 10, 0, 0, 0, 0},
		)
		if img5.RGBAAt(10, 10).R < 50 {
			t.Fatalf("implicit spring did not advance at frame 5: %v", img5.RGBAAt(10, 10))
		}
		if img5.RGBAAt(30, 10).G != 0 || img20.RGBAAt(30, 10).G < 150 {
			t.Fatalf("delayed spring mismatch: f5=%v f20=%v", img5.RGBAAt(30, 10), img20.RGBAAt(30, 10))
		}
		if img20.RGBAAt(90, 10).G > 80 {
			t.Fatalf("reversed natural spring did not decay by frame 20: %v", img20.RGBAAt(90, 10))
		}
	})

	t.Run("LoopAndSequence", func(t *testing.T) {
		eng := loadComp(t, compPath("loop_and_sequence.tsx"), engine.Options{})
		r0 := cpuStill(t, eng, 0).RGBAAt(20, 20).R
		r5 := cpuStill(t, eng, 5).RGBAAt(20, 20).R
		r10 := cpuStill(t, eng, 10).RGBAAt(20, 20).R
		if r0 < 40 || r0 != r5 || r10 != 0 {
			t.Fatalf("Loop(times=2) mismatch: r0=%d r5=%d r10=%d", r0, r5, r10)
		}

		assertPixels(t, cpuStill(t, eng, 8), pixelWant{60, 20, 0, 0, 0, 0})
		assertPixels(t, cpuStill(t, eng, 12), pixelWant{60, 20, 0, 240, 0, 40}, pixelWant{20, 60, 255, 255, 0, 35})
		assertPixels(t, cpuStill(t, eng, 16), pixelWant{60, 20, 0, 0, 0, 0})
		assertPixels(t, cpuStill(t, eng, 2), pixelWant{20, 60, 0, 0, 255, 35})

		if pre, err := eng.MixSoundtrackPCM(0, 10); err != nil || hasAudio(pre) {
			t.Fatalf("premount leaked audio: err=%v hasAudio=%v", err, hasAudio(pre))
		}
		if act, err := eng.MixSoundtrackPCM(10, 16); err != nil || !hasAudio(act) {
			t.Fatalf("active sequence missing audio: err=%v hasAudio=%v", err, hasAudio(act))
		}
	})

	t.Run("LazyComponent", func(t *testing.T) {
		path := compPath("lazy_project.tsx")
		specs, err := engine.ListCompositions(path)
		if err != nil || len(specs) != 2 || specs[1].ID != "lazy-good" {
			t.Fatalf("unexpected specs: err=%v specs=%+v", err, specs)
		}
		eng := loadComp(t, path, engine.Options{CompositionID: "lazy-good"})
		hasLazyFile := slices.ContainsFunc(eng.Files(), func(f string) bool {
			return strings.HasSuffix(filepath.ToSlash(f), "lazy_good.tsx")
		})
		if !eng.HasAudio() || !hasLazyFile {
			t.Fatalf("lazy metadata missing: hasAudio=%v files=%v", eng.HasAudio(), eng.Files())
		}
		seen := 0
		err = render.Frames(context.Background(), eng.Composition(), render.Options{Renderer: render.CPU, Workers: 3}, func(_ int, img *image.RGBA) error {
			seen++
			assertPixels(t, img, pixelWant{4, 4, 0, 128, 128, 20})
			return nil
		})
		if err != nil || eng.Err() != nil || seen != 15 {
			t.Fatalf("lazy render failed: err=%v js=%v seen=%d", err, eng.Err(), seen)
		}
	})
}

func TestStillContextScaleAndCancelRender(t *testing.T) {
	t.Run("StillContextScaleInputProps", func(t *testing.T) {
		path := compPath("still_and_hooks.tsx")
		specs, err := engine.ListCompositions(path)
		if err != nil || len(specs) != 1 || specs[0].ID != "poster" || specs[0].Frames != 1 || specs[0].FPS != 1 {
			t.Fatalf("unexpected <Still> spec: err=%v specs=%+v", err, specs)
		}
		eng := loadComp(t, path, engine.Options{Props: map[string]any{"accent": "cyan"}})
		assertPixels(t, cpuStill(t, eng, 0),
			pixelWant{20, 20, 255, 0, 0, 35},
			pixelWant{70, 20, 0, 0, 255, 35},
			pixelWant{120, 20, 255, 255, 0, 35},
			pixelWant{170, 20, 0, 255, 0, 35},
			pixelWant{100, 75, 0, 255, 255, 35},
		)
	})

	t.Run("CancelRender", func(t *testing.T) {
		eng := loadComp(t, compPath("cancel_render.tsx"), engine.Options{})
		assertPixels(t, cpuStill(t, eng, 0), pixelWant{10, 10, 0, 128, 0, 30})
		_, _ = render.Still(eng.Composition(), 2, render.Options{Renderer: render.CPU})
		if err := eng.Err(); err == nil || !strings.Contains(err.Error(), "missing required frame payload") {
			t.Fatalf("expected cancelRender error, got %v", err)
		}
	})
}
