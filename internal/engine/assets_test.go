package engine

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"

	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
)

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
	if err := amaudio.WriteWAV(wavPath, 48000, 2, wantInt16); err != nil {
		t.Fatalf("WriteWAV: %v", err)
	}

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

	// Verify WAV was not eagerly decoded before Sound()/SoundPCM() access.
	reg.mu.RLock()
	lazy := reg.lazySounds[id]
	eagerPCM := lazy != nil && lazy.pcm != nil
	reg.mu.RUnlock()
	if lazy == nil || eagerPCM {
		t.Fatalf("expected lazy sound entry to stay undecoded until PCM access")
	}

	pcm, ok := reg.SoundPCM(id)
	if !ok || pcm == nil {
		t.Fatalf("SoundPCM(%d) failed", id)
	}
	if pcm.Rate != 48000 || pcm.Channels != 2 || len(pcm.Samples) != len(wantInt16) {
		t.Fatalf("unexpected PCM: rate=%d ch=%d len=%d", pcm.Rate, pcm.Channels, len(pcm.Samples))
	}
	for i, w := range wantInt16 {
		wantF := float32(w) / 32768.0
		if diff := math.Abs(float64(pcm.Samples[i] - wantF)); diff > 1e-6 {
			t.Fatalf("sample[%d] = %v, want %v", i, pcm.Samples[i], wantF)
		}
	}
	if snd, ok := reg.Sound(id); !ok || snd == nil {
		t.Fatalf("Sound(%d) failed after lazy decode", id)
	}
}
