package engine

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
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
