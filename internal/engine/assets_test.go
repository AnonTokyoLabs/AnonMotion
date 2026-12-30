package engine

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/AnonTokyoLabs/haruhikage/audio"
)

func writeTestWAV(t *testing.T, path string, rate, channels int, pcm []int16) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatalf("create wav: %v", err)
	}
	err = audio.WriteWAVInt16(f, rate, channels, pcm)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		t.Fatalf("WriteWAVInt16: %v", err)
	}
}

func TestRemoteAssetHTTPCache(t *testing.T) {
	var hits atomic.Int32
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			img.SetRGBA(x, y, color.RGBA{12, 180, 240, 255})
		}
	}
	var pngBuf bytes.Buffer
	_ = png.Encode(&pngBuf, img)
	gifBytes := makeTestAnimatedGIF(t)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Path == "/logo.png" {
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(pngBuf.Bytes())
			return
		}
		if r.URL.Path == "/anim.gif" {
			w.Header().Set("Content-Type", "image/gif")
			_, _ = w.Write(gifBytes)
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	reg := newAssetRegistry(t.TempDir())
	if _, err := reg.LoadImage(srv.URL + "/logo.png"); err != nil {
		t.Fatalf("remote LoadImage 1: %v", err)
	}
	if _, err := reg.LoadImage(srv.URL + "/logo.png"); err != nil {
		t.Fatalf("remote LoadImage 2 (cached): %v", err)
	}
	if _, _, err := reg.LoadGif(srv.URL + "/anim.gif"); err != nil {
		t.Fatalf("remote LoadGif 1: %v", err)
	}
	if _, _, err := reg.LoadGif(srv.URL + "/anim.gif"); err != nil {
		t.Fatalf("remote LoadGif 2 (cached): %v", err)
	}
	if got := hits.Load(); got != 2 {
		t.Fatalf("expected exactly 2 HTTP fetches (1 per URL, 2nd cached), got %d", got)
	}
}

func TestLazyWAVLoadAndExactPCM(t *testing.T) {
	dir := t.TempDir()
	wavPath := filepath.Join(dir, "tone.wav")
	wantInt16 := make([]int16, 480*2)
	for i := range 480 {
		v := int16(math.Round(math.Sin(float64(i)*0.1) * 16000))
		wantInt16[i*2] = v
		wantInt16[i*2+1] = -v
	}
	writeTestWAV(t, wavPath, 48000, 2, wantInt16)

	reg := newAssetRegistry(dir)
	id, err := reg.LoadSound("tone.wav")
	if err != nil {
		t.Fatalf("LoadSound: %v", err)
	}
	if reg.SoundCount() != 1 {
		t.Fatalf("SoundCount = %d, want 1", reg.SoundCount())
	}

	meta, ok := reg.SoundMeta(id)
	if !ok {
		t.Fatalf("SoundMeta(%d) not found", id)
	}
	if meta.Rate != 48000 || meta.Channels != 2 || math.Abs(meta.DurationSeconds-0.01) > 1e-6 {
		t.Fatalf("unexpected SoundMeta: %+v", meta)
	}

	// Verify WAV was not eagerly decoded before Sound() access.
	reg.mu.RLock()
	lazy := reg.lazySounds[id]
	eagerSnd := lazy != nil && lazy.sound != nil
	reg.mu.RUnlock()
	if lazy == nil || eagerSnd {
		t.Fatalf("expected lazy sound entry to stay undecoded until Sound access")
	}

	snd, ok := reg.Sound(id)
	if !ok || snd == nil {
		t.Fatalf("Sound(%d) failed", id)
	}
	samples := snd.Samples()
	if snd.SampleRate() != 48000 || snd.Channels() != 2 || len(samples) != len(wantInt16) {
		t.Fatalf("unexpected Sound: rate=%d ch=%d len=%d", snd.SampleRate(), snd.Channels(), len(samples))
	}
	for i, w := range wantInt16 {
		wantF := float32(w) / 32768.0
		if diff := math.Abs(float64(samples[i] - wantF)); diff > 1e-6 {
			t.Fatalf("sample[%d] = %v, want %v", i, samples[i], wantF)
		}
	}
}
