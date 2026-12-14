package media

import (
	"bytes"
	"fmt"
	"image"
	"image/draw"
	"image/gif"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"sort"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

// GifClip holds a decoded, fully composited animated GIF (or animated WebP)
// frame table with exact per-frame cumulative timestamps.
type GifClip struct {
	Width      int
	Height     int
	Frames     []*hk.Bitmap
	EndsMs     []float64
	DurationMs float64
	LoopCount  int // 0 = infinite, -1 = once, >0 = repeat count
}

func (g *GifClip) FrameAtSeconds(sec float64, loop bool) *hk.Bitmap {
	if g == nil || len(g.Frames) == 0 {
		return nil
	}
	if len(g.Frames) == 1 || g.DurationMs <= 0 {
		return g.Frames[0]
	}
	ms := sec * 1000.0
	if loop {
		ms = math.Mod(ms, g.DurationMs)
		if ms < 0 {
			ms += g.DurationMs
		}
	} else if ms < 0 {
		return g.Frames[0]
	} else if ms >= g.DurationMs {
		return g.Frames[len(g.Frames)-1]
	}
	idx := sort.Search(len(g.EndsMs), func(i int) bool { return g.EndsMs[i] > ms })
	return g.Frames[min(idx, len(g.Frames)-1)]
}

func (g *GifClip) FrameAtIndex(idx int, loop bool) *hk.Bitmap {
	if g == nil || len(g.Frames) == 0 {
		return nil
	}
	n := len(g.Frames)
	if loop {
		return g.Frames[((idx%n)+n)%n]
	}
	return g.Frames[max(0, min(idx, n-1))]
}

// DecodeGIFFile decodes a local GIF (pure Go with full disposal compositing)
// or falls back to ffmpeg for animated WebP/APNG files.
func DecodeGIFFile(fullPath string) (*GifClip, error) {
	data, err := os.ReadFile(fullPath)
	if err != nil {
		return nil, err
	}
	if len(data) >= 6 && (bytes.HasPrefix(data, []byte("GIF87a")) || bytes.HasPrefix(data, []byte("GIF89a"))) {
		return DecodePureGoGIF(data)
	}
	return decodeAnimatedViaFFmpeg(fullPath)
}

func DecodePureGoGIF(data []byte) (*GifClip, error) {
	g, err := gif.DecodeAll(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("gif.DecodeAll: %w", err)
	}
	if len(g.Image) == 0 {
		return nil, fmt.Errorf("gif contains 0 frames")
	}
	w, h := g.Config.Width, g.Config.Height
	if w <= 0 || h <= 0 {
		b := g.Image[0].Bounds()
		w, h = b.Dx(), b.Dy()
	}
	if w <= 0 || h <= 0 {
		return nil, fmt.Errorf("invalid gif dimensions %dx%d", w, h)
	}

	rect := image.Rect(0, 0, w, h)
	canvas, prev := image.NewRGBA(rect), image.NewRGBA(rect)
	frames := make([]*hk.Bitmap, 0, len(g.Image))
	endsMs := make([]float64, 0, len(g.Image))
	cumMs := 0.0

	for i, src := range g.Image {
		var disp byte
		if i < len(g.Disposal) {
			disp = g.Disposal[i]
		}
		if disp == gif.DisposalPrevious {
			copy(prev.Pix, canvas.Pix)
		}
		draw.Draw(canvas, src.Bounds(), src, src.Bounds().Min, draw.Over)
		snap := image.NewRGBA(rect)
		copy(snap.Pix, canvas.Pix)
		frames = append(frames, hk.NewBitmap(snap))

		delayCs := 10
		if i < len(g.Delay) && g.Delay[i] > 1 {
			delayCs = g.Delay[i]
		}
		cumMs += float64(delayCs) * 10.0
		endsMs = append(endsMs, cumMs)

		switch disp {
		case gif.DisposalBackground:
			draw.Draw(canvas, src.Bounds(), image.Transparent, image.Point{}, draw.Src)
		case gif.DisposalPrevious:
			copy(canvas.Pix, prev.Pix)
		}
	}
	return &GifClip{Width: w, Height: h, Frames: frames, EndsMs: endsMs, DurationMs: cumMs, LoopCount: g.LoopCount}, nil
}

func decodeAnimatedViaFFmpeg(fullPath string) (*GifClip, error) {
	w, h, fps, _, _, _, err := probeVideoMeta(fullPath)
	if err != nil {
		return nil, fmt.Errorf("animated image probe %q: %w", filepath.Base(fullPath), err)
	}
	if fps <= 0 || fps > 120 {
		fps = 15
	}
	if w <= 0 || h <= 0 {
		return nil, fmt.Errorf("animated image %q: invalid dimensions %dx%d", filepath.Base(fullPath), w, h)
	}
	raw, err := exec.Command("ffmpeg", "-v", "error", "-i", fullPath, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1").Output()
	if err != nil {
		return nil, fmt.Errorf("ffmpeg decode %q: %w", filepath.Base(fullPath), err)
	}
	frameBytes := w * h * 4
	nFrames := len(raw) / frameBytes
	if nFrames == 0 {
		return nil, fmt.Errorf("animated image %q produced 0 frames", filepath.Base(fullPath))
	}
	frameMs := 1000.0 / fps
	frames := make([]*hk.Bitmap, nFrames)
	endsMs := make([]float64, nFrames)
	rect := image.Rect(0, 0, w, h)
	for i := range nFrames {
		img := image.NewRGBA(rect)
		copy(img.Pix, raw[i*frameBytes:(i+1)*frameBytes])
		frames[i] = hk.NewBitmap(img)
		endsMs[i] = float64(i+1) * frameMs
	}
	return &GifClip{Width: w, Height: h, Frames: frames, EndsMs: endsMs, DurationMs: float64(nFrames) * frameMs}, nil
}
