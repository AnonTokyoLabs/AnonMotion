package engine_test

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/egoist/mygo/plugins/render"
)

func TestPureNamedComponentWithStyleAndBareText(t *testing.T) {
	entry := filepath.Join("testdata", "composition_api", "pure_component.tsx")
	specs, err := engine.ListCompositions(entry)
	if err != nil {
		t.Fatalf("ListCompositions: %v", err)
	}
	if len(specs) != 1 || specs[0].ID != "MyComposition" {
		t.Fatalf("unexpected specs: %+v", specs)
	}

	eng, err := engine.LoadFile(entry, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile: %v", err)
	}
	comp := eng.Composition()
	img0, err := render.Still(comp, 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still(0): %v", err)
	}
	img45, err := render.Still(comp, 45, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still(45): %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("JS runtime error: %v", err)
	}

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
	entry := filepath.Join("testdata", "composition_api", "multi_folder.tsx")
	specs, err := engine.ListCompositions(entry)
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

	engBeta, err := engine.LoadFile(entry, engine.Options{CompositionID: "beta"})
	if err != nil {
		t.Fatalf("LoadFile(beta): %v", err)
	}
	img, err := render.Still(engBeta.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still(beta): %v", err)
	}
	if err := engBeta.Err(); err != nil {
		t.Fatalf("beta runtime error: %v", err)
	}
	// Background is CSS "rebeccapurple" (102, 51, 153).
	c := img.RGBAAt(5, 5)
	if c.R < 90 || c.R > 115 || c.G < 40 || c.G > 65 || c.B < 140 || c.B > 165 {
		t.Fatalf("expected rebeccapurple background at (5,5), got %v", c)
	}
}

func TestHTMLTagsAndCSSStyleLayout(t *testing.T) {
	entry := filepath.Join("testdata", "composition_api", "html_style.tsx")
	eng, err := engine.LoadFile(entry, engine.Options{})
	if err != nil {
		t.Fatalf("LoadFile: %v", err)
	}
	img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("runtime error: %v", err)
	}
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
	// Copy fixture TSX into temp dir alongside generated PNG and WAV assets.
	fixtureBytes, err := os.ReadFile(filepath.Join("testdata", "composition_api", "media_string_src.tsx"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	entryPath := filepath.Join(dir, "index.tsx")
	if err := os.WriteFile(entryPath, fixtureBytes, 0o644); err != nil {
		t.Fatalf("write entry: %v", err)
	}

	// Write a solid green 32x32 PNG.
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

	// Write a 0.5s 440Hz mono WAV.
	wavBytes := buildTestSineWAV(44100, 0.5, 440)
	if err := os.WriteFile(filepath.Join(dir, "tone.wav"), wavBytes, 0o644); err != nil {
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

	// Render still to verify <img src={staticFile("green.png")} />.
	img, err := render.Still(eng.Composition(), 0, render.Options{Renderer: render.CPU})
	if err != nil {
		t.Fatalf("Still: %v", err)
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("runtime error: %v", err)
	}
	gPx := img.RGBAAt(60, 60)
	if gPx.G < 180 || gPx.R > 60 {
		t.Fatalf("expected green image pixel at (60,60), got %v", gPx)
	}

	// Mix soundtrack to verify <Audio src={staticFile("tone.wav")} /> without setup().
	pcm, err := eng.MixSoundtrackPCM(0, 12)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM: %v", err)
	}
	nonZero := false
	for _, s := range pcm {
		if s != 0 {
			nonZero = true
			break
		}
	}
	if !nonZero {
		t.Fatalf("expected non-zero PCM audio from string-sourced <Audio>")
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
