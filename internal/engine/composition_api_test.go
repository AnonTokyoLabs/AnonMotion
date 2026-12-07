package engine_test

import (
	"bytes"
	"context"
	"encoding/binary"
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
	"github.com/egoist/mygo/plugins/render"
)

func compFixturePath(name string) string {
	return filepath.Join("testdata", "composition_api", name)
}

func loadCompFixture(t *testing.T, name string, opts engine.Options) *engine.Engine {
	t.Helper()
	eng, err := engine.LoadFile(compFixturePath(name), opts)
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", name, err)
	}
	return eng
}

func renderCPUStill(t *testing.T, eng *engine.Engine, frame int) *image.RGBA {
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

func hasNonZeroPCM(pcm []int16) bool {
	return slices.ContainsFunc(pcm, func(s int16) bool { return s != 0 })
}

func TestPureNamedComponentWithStyleAndBareText(t *testing.T) {
	entry := compFixturePath("pure_component.tsx")
	specs, err := engine.ListCompositions(entry)
	if err != nil {
		t.Fatalf("ListCompositions: %v", err)
	}
	if len(specs) != 1 || specs[0].ID != "MyComposition" {
		t.Fatalf("unexpected specs: %+v", specs)
	}

	eng := loadCompFixture(t, "pure_component.tsx", engine.Options{})
	img0 := renderCPUStill(t, eng, 0)
	img45 := renderCPUStill(t, eng, 45)

	// Corner pixel must be pure CSS "white" (#ffffff).
	corner := img0.RGBAAt(10, 10)
	if corner.R < 250 || corner.G < 250 || corner.B < 250 {
		t.Fatalf("expected white background corner, got %v", corner)
	}
	// Center region must contain non-white rendered text pixels.
	darkPixels := 0
	for y := 440; y < 640; y++ {
		for x := 300; x < 1620; x++ {
			c := img0.RGBAAt(x, y)
			if c.R < 200 || c.G < 200 || c.B < 200 {
				darkPixels++
			}
		}
	}
	if darkPixels < 500 {
		t.Fatalf("expected large centered text pixels (>=500), got %d", darkPixels)
	}
	if bytes.Equal(img0.Pix, img45.Pix) {
		t.Fatalf("expected frame 0 and frame 45 to render different frame numbers")
	}
}

func TestMultiCompositionFolderAndUseAssets(t *testing.T) {
	specs, err := engine.ListCompositions(compFixturePath("multi_folder.tsx"))
	if err != nil {
		t.Fatalf("ListCompositions: %v", err)
	}
	if len(specs) != 2 {
		t.Fatalf("expected 2 compositions, got %d (%+v)", len(specs), specs)
	}
	if specs[0].ID != "alpha" || specs[0].Width != 320 || specs[0].Frames != 30 {
		t.Fatalf("unexpected alpha spec: %+v", specs[0])
	}
	if specs[1].ID != "beta" || specs[1].Width != 400 || specs[1].FPS != 24 || specs[1].Frames != 48 {
		t.Fatalf("unexpected beta spec: %+v", specs[1])
	}

	engBeta := loadCompFixture(t, "multi_folder.tsx", engine.Options{CompositionID: "beta"})
	img := renderCPUStill(t, engBeta, 0)
	// Background is CSS "rebeccapurple" (102, 51, 153).
	c := img.RGBAAt(5, 5)
	if c.R < 90 || c.R > 115 || c.G < 40 || c.G > 65 || c.B < 140 || c.B > 165 {
		t.Fatalf("expected rebeccapurple background at (5,5), got %v", c)
	}
}

func TestHTMLTagsAndCSSStyleLayout(t *testing.T) {
	eng := loadCompFixture(t, "html_style.tsx", engine.Options{})
	img := renderCPUStill(t, eng, 0)

	// First flex-row div is red at (20..100, 20..100).
	redPx := img.RGBAAt(60, 60)
	if redPx.R < 220 || redPx.G > 30 || redPx.B > 30 {
		t.Fatalf("expected red div at (60,60), got %v", redPx)
	}
	// Second flex-row div is blue to its right (20+80+16 = 116 .. 196, 20..100).
	bluePx := img.RGBAAt(156, 60)
	if bluePx.B < 220 || bluePx.R > 30 || bluePx.G > 30 {
		t.Fatalf("expected blue div to right of red div (display:flex row) at (156,60), got %v", bluePx)
	}
}

func TestStringSrcForImageAndAudio(t *testing.T) {
	dir := t.TempDir()
	fixtureBytes, err := os.ReadFile(compFixturePath("media_string_src.tsx"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	entryPath := filepath.Join(dir, "index.tsx")
	if err := os.WriteFile(entryPath, fixtureBytes, 0o644); err != nil {
		t.Fatalf("write entry: %v", err)
	}

	pngImg := image.NewRGBA(image.Rect(0, 0, 32, 32))
	for y := range 32 {
		for x := range 32 {
			pngImg.SetRGBA(x, y, color.RGBA{R: 16, G: 220, B: 40, A: 255})
		}
	}
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, pngImg); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "green.png"), pngBuf.Bytes(), 0o644); err != nil {
		t.Fatalf("write png: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "tone.wav"), buildTestSineWAV(44100, 0.5, 440), 0o644); err != nil {
		t.Fatalf("write wav: %v", err)
	}

	eng, err := engine.LoadFile(entryPath, engine.Options{
		Props: map[string]any{"imgPath": "green.png", "wavPath": "tone.wav"},
	})
	if err != nil {
		t.Fatalf("LoadFile: %v", err)
	}
	if !eng.HasAudio() {
		t.Fatalf("expected HasAudio() == true when importing Audio")
	}

	img := renderCPUStill(t, eng, 0)
	if gPx := img.RGBAAt(60, 60); gPx.G < 180 || gPx.R > 60 {
		t.Fatalf("expected green image pixel at (60,60), got %v", gPx)
	}

	pcm, err := eng.MixSoundtrackPCM(0, 12)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM: %v", err)
	}
	if !hasNonZeroPCM(pcm) {
		t.Fatalf("expected non-zero PCM audio from string-sourced <Audio>")
	}
}

func TestSpringOptionsAndImplicitFrame(t *testing.T) {
	eng := loadCompFixture(t, "spring_options.tsx", engine.Options{})
	img0 := renderCPUStill(t, eng, 0)
	img5 := renderCPUStill(t, eng, 5)
	img20 := renderCPUStill(t, eng, 20)

	// 1. Implicit frame/fps spring({ config }) must advance from 0 at frame 0 to >0 at frame 5.
	if r0 := img0.RGBAAt(10, 10).R; r0 != 0 {
		t.Fatalf("implicit spring at frame 0: R=%d, want 0", r0)
	}
	if r5 := img5.RGBAAt(10, 10).R; r5 < 50 {
		t.Fatalf("implicit spring at frame 5 did not advance: R=%d", r5)
	}
	// 2. Delayed spring (delay=10) stays 0 at frame 5 and advances by frame 20.
	if g5 := img5.RGBAAt(30, 10).G; g5 != 0 {
		t.Fatalf("delayed spring at frame 5: G=%d, want 0", g5)
	}
	if g20 := img20.RGBAAt(30, 10).G; g20 < 150 {
		t.Fatalf("delayed spring at frame 20: G=%d, want >=150", g20)
	}
	// 3. durationInFrames=20 spring: 0 at frame 0, 255 at frame 20.
	if b0 := img0.RGBAAt(50, 10).B; b0 != 0 {
		t.Fatalf("timed spring at frame 0: B=%d, want 0", b0)
	}
	if b20 := img20.RGBAAt(50, 10).B; b20 != 255 {
		t.Fatalf("timed spring at frame 20: B=%d, want 255", b20)
	}
	// 4. reverse + durationInFrames=20: 255 at frame 0, 0 at frame 20.
	if y0 := img0.RGBAAt(70, 10).R; y0 != 255 {
		t.Fatalf("reversed timed spring at frame 0: R=%d, want 255", y0)
	}
	if y20 := img20.RGBAAt(70, 10).R; y20 != 0 {
		t.Fatalf("reversed timed spring at frame 20: R=%d, want 0", y20)
	}
	// 5. reverse without durationInFrames: starts at 255 at frame 0, decays toward 0 by frame 20.
	if c0 := img0.RGBAAt(90, 10).G; c0 != 255 {
		t.Fatalf("reversed natural spring at frame 0: G=%d, want 255", c0)
	}
	if c20 := img20.RGBAAt(90, 10).G; c20 > 80 {
		t.Fatalf("reversed natural spring at frame 20: G=%d, want <=80", c20)
	}
}

func TestLoopTimesAndSequencePremountPostmount(t *testing.T) {
	eng := loadCompFixture(t, "loop_and_sequence.tsx", engine.Options{})

	// Loop(duration=5, times=2): frame 0 and frame 5 match; frame 10 is inactive.
	r0 := renderCPUStill(t, eng, 0).RGBAAt(20, 20).R
	r5 := renderCPUStill(t, eng, 5).RGBAAt(20, 20).R
	r10 := renderCPUStill(t, eng, 10).RGBAAt(20, 20).R
	if r0 < 40 || r0 != r5 {
		t.Fatalf("expected matching looped red at frames 0 and 5: r0=%d r5=%d", r0, r5)
	}
	if r10 != 0 {
		t.Fatalf("expected Loop(times=2, duration=5) to stop at frame 10, got R=%d", r10)
	}

	// Sequence(from=10, duration=6, premountFor=3, postmountFor=2):
	// premount (8) and postmount (16) stay hidden; active (12) renders green.
	if g8 := renderCPUStill(t, eng, 8).RGBAAt(60, 20).G; g8 != 0 {
		t.Fatalf("premount frame 8 leaked green pixels: G=%d", g8)
	}
	if g12 := renderCPUStill(t, eng, 12).RGBAAt(60, 20).G; g12 < 200 {
		t.Fatalf("active frame 12 expected green pixels, got G=%d", g12)
	}
	if g16 := renderCPUStill(t, eng, 16).RGBAAt(60, 20).G; g16 != 0 {
		t.Fatalf("postmount frame 16 leaked green pixels: G=%d", g16)
	}

	// Audio must stay silent during premount [0,10) and play inside active [10,16).
	prePCM, err := eng.MixSoundtrackPCM(0, 10)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM(0,10): %v", err)
	}
	if hasNonZeroPCM(prePCM) {
		t.Fatalf("expected silent audio before sequence active frame 10 (premount must not play audio)")
	}
	actPCM, err := eng.MixSoundtrackPCM(10, 16)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM(10,16): %v", err)
	}
	if !hasNonZeroPCM(actPCM) {
		t.Fatalf("expected audio inside active sequence window [10,16)")
	}

	// Series.Sequence with layout="none" inside Row: frame 2 shows blue, frame 12 shows yellow.
	if b2 := renderCPUStill(t, eng, 2).RGBAAt(20, 60).B; b2 < 220 {
		t.Fatalf("Series.Sequence part-1 expected blue at (20,60), got B=%d", b2)
	}
	y12 := renderCPUStill(t, eng, 12).RGBAAt(20, 60)
	if y12.R < 220 || y12.G < 220 || y12.B > 30 {
		t.Fatalf("Series.Sequence part-2 expected yellow at (20,60), got %v", y12)
	}
}

func TestCompositionLazyComponentDynamicImport(t *testing.T) {
	entry := compFixturePath("lazy_project.tsx")

	// ListCompositions must NOT evaluate either lazyComponent.
	specs, err := engine.ListCompositions(entry)
	if err != nil {
		t.Fatalf("ListCompositions: %v", err)
	}
	if len(specs) != 2 || specs[0].ID != "lazy-broken" || specs[1].ID != "lazy-good" {
		t.Fatalf("unexpected specs: %+v", specs)
	}

	// Selecting lazy-good dynamically imports lazy_good.tsx without touching lazy_broken.tsx.
	eng := loadCompFixture(t, "lazy_project.tsx", engine.Options{CompositionID: "lazy-good"})
	if !eng.HasAudio() {
		t.Fatalf("expected dynamically imported Audio in lazy_good.tsx to mark eng.HasAudio() == true")
	}
	if !slices.ContainsFunc(eng.Files(), func(f string) bool {
		return strings.HasSuffix(filepath.ToSlash(f), "lazy_good.tsx")
	}) {
		t.Fatalf("expected lazy_good.tsx to be tracked in eng.Files(), got %v", eng.Files())
	}

	// Render across parallel workers to verify shared Importer concurrency safety.
	seen := 0
	err = render.Frames(context.Background(), eng.Composition(), render.Options{Renderer: render.CPU, Workers: 3}, func(idx int, img *image.RGBA) error {
		seen++
		c := img.RGBAAt(4, 4)
		if c.R > 20 || c.G < 115 || c.G > 140 || c.B < 115 || c.B > 140 {
			t.Errorf("frame %d expected teal background at (4,4), got %v", idx, c)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("render.Frames: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("runtime error: %v", err)
	}
	if seen != 15 {
		t.Fatalf("expected 15 frames, got %d", seen)
	}
}

func buildTestSineWAV(sampleRate int, durSec, freq float64) []byte {
	numSamples := int(float64(sampleRate) * durSec)
	dataSize := numSamples * 2
	var buf bytes.Buffer
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+dataSize))
	buf.WriteString("WAVEfmt ")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))
	_ = binary.Write(&buf, binary.LittleEndian, uint32(sampleRate))
	_ = binary.Write(&buf, binary.LittleEndian, uint32(sampleRate*2))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(2))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(16))
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(dataSize))
	for i := range numSamples {
		s := int16(0.4 * 32767 * math.Sin(2*math.Pi*freq*float64(i)/float64(sampleRate)))
		_ = binary.Write(&buf, binary.LittleEndian, s)
	}
	return buf.Bytes()
}
