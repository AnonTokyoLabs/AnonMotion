package media

import (
	"bufio"
	"encoding/json"
	"fmt"
	"image"
	"io"
	"math"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

// VideoOptions controls how assets.video() decodes a video file into frames.
type VideoOptions struct {
	FPS       float64
	Width     int
	Height    int
	MaxWidth  int
	MaxHeight int
	Crop      [4]float64 // [top, right, bottom, left] normalized fractions in [0, 1)
	NoAudio   bool
}

const (
	maxVideoCacheBytes = 280 << 20 // 280 MiB per clip
	minVideoCacheCap   = 48
	maxVideoCacheCap   = 240
	videoSeekMargin    = 24
)

type cachedVideoFrame struct {
	pix []byte // NV12 (w*h*3/2) when !hasAlpha, or RGBA (w*h*4) when hasAlpha
}

type displaySlot struct {
	bmp      *hk.Bitmap
	clipIdx  int
	activePx []byte
}

// VideoClip is a thread-safe, asynchronous streaming video decoder backed by ffmpeg.
type VideoClip struct {
	path         string
	width        int
	height       int
	hasAlpha     bool
	frameBytes   int
	yBytes       int
	fps          float64
	duration     float64
	crop         [4]float64
	cacheCap     int
	readAhead    int
	audioSoundID int64

	pixPool *adt.Pool[[]byte]

	mu         sync.Mutex
	cond       *sync.Cond
	gen        uint64
	cmd        *exec.Cmd
	stdout     io.ReadCloser
	nextIdx    int
	wantIdx    int
	eof        bool
	lastPix    []byte
	lastIdx    int
	cache      map[int]cachedVideoFrame
	cacheOrder []int

	lastRenderFrame int
	usedSlots       int
	slots           []displaySlot
}

type ffprobeResult struct {
	Streams []struct {
		CodecType  string `json:"codec_type"`
		Width      int    `json:"width"`
		Height     int    `json:"height"`
		RFrameRate string `json:"r_frame_rate"`
		PixFmt     string `json:"pix_fmt"`
	} `json:"streams"`
	Format struct {
		Duration string `json:"duration"`
	} `json:"format"`
}

func pixFmtHasAlpha(pixFmt string) bool {
	p := strings.ToLower(strings.TrimSpace(pixFmt))
	for _, tok := range [...]string{"yuva", "rgba", "bgra", "argb", "abgr", "gbra", "ya"} {
		if strings.Contains(p, tok) {
			return true
		}
	}
	return false
}

func probeVideoMeta(fullPath string) (w, h int, fps, duration float64, hasAudio, hasAlpha bool, err error) {
	out, err := exec.Command("ffprobe", "-v", "error",
		"-show_entries", "stream=codec_type,width,height,r_frame_rate,pix_fmt:format=duration",
		"-of", "json", fullPath,
	).Output()
	if err != nil {
		return 0, 0, 0, 0, false, false, fmt.Errorf("ffprobe %q: %w", fullPath, err)
	}
	var res ffprobeResult
	if err := json.Unmarshal(out, &res); err != nil {
		return 0, 0, 0, 0, false, false, fmt.Errorf("parse ffprobe JSON: %w", err)
	}
	foundVideo := false
	for _, st := range res.Streams {
		switch st.CodecType {
		case "video":
			if !foundVideo {
				w, h, fps, hasAlpha, foundVideo = st.Width, st.Height, parseRationalFPS(st.RFrameRate), pixFmtHasAlpha(st.PixFmt), true
			}
		case "audio":
			hasAudio = true
		}
	}
	if !foundVideo {
		return 0, 0, 0, 0, false, false, fmt.Errorf("no video stream in %q", fullPath)
	}
	if fps <= 0 {
		fps = 30
	}
	if d, derr := strconv.ParseFloat(strings.TrimSpace(res.Format.Duration), 64); derr == nil && d > 0 {
		duration = d
	}
	return w, h, fps, duration, hasAudio, hasAlpha, nil
}

func ProbeVideoFull(fullPath string) (w, h int, fps, duration float64, hasAudio bool, err error) {
	w, h, fps, duration, hasAudio, _, err = probeVideoMeta(fullPath)
	return
}

func parseRationalFPS(s string) float64 {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0
	}
	if numStr, denStr, ok := strings.Cut(s, "/"); ok {
		num, e1 := strconv.ParseFloat(numStr, 64)
		den, e2 := strconv.ParseFloat(denStr, 64)
		if e1 == nil && e2 == nil && den > 0 {
			return num / den
		}
		return 0
	}
	v, _ := strconv.ParseFloat(s, 64)
	return v
}

func NewVideoClip(fullPath string, opts VideoOptions) (*VideoClip, bool, error) {
	srcW, srcH, srcFPS, dur, hasAudio, hasAlpha, err := probeVideoMeta(fullPath)
	if err != nil {
		return nil, false, err
	}
	if srcW <= 0 || srcH <= 0 {
		return nil, false, fmt.Errorf("invalid video dimensions %dx%d", srcW, srcH)
	}

	crop := opts.Crop
	for i := range crop {
		if crop[i] < 0 || crop[i] >= 1 {
			crop[i] = 0
		}
	}
	effW := int(math.Round(float64(srcW) * max(0.01, 1-crop[3]-crop[1])))
	effH := int(math.Round(float64(srcH) * max(0.01, 1-crop[0]-crop[2])))

	outW, outH := effW, effH
	if opts.Width > 0 && opts.Height > 0 {
		outW, outH = opts.Width, opts.Height
	} else if opts.Width > 0 {
		outW, outH = opts.Width, max(2, int(math.Round(float64(effH)*float64(opts.Width)/float64(effW))))
	} else if opts.Height > 0 {
		outH, outW = opts.Height, max(2, int(math.Round(float64(effW)*float64(opts.Height)/float64(effH))))
	}
	if opts.MaxWidth > 0 && outW > opts.MaxWidth {
		outH, outW = max(2, int(math.Round(float64(outH)*float64(opts.MaxWidth)/float64(outW)))), opts.MaxWidth
	}
	if opts.MaxHeight > 0 && outH > opts.MaxHeight {
		outW, outH = max(2, int(math.Round(float64(outW)*float64(opts.MaxHeight)/float64(outH)))), opts.MaxHeight
	}
	if !hasAlpha {
		outW, outH = max(2, (outW+1)&^1), max(2, (outH+1)&^1)
	}

	fps := opts.FPS
	if fps <= 0 {
		fps = srcFPS
	}
	yBytes := outW * outH
	frameBytes := yBytes * 4
	if !hasAlpha {
		frameBytes = yBytes * 3 / 2
	}
	cacheCap := max(minVideoCacheCap, min(maxVideoCacheBytes/max(frameBytes, 1), maxVideoCacheCap))

	vc := &VideoClip{
		path: fullPath, width: outW, height: outH, hasAlpha: hasAlpha,
		frameBytes: frameBytes, yBytes: yBytes, fps: fps, duration: dur, crop: crop,
		cacheCap: cacheCap, readAhead: max(16, cacheCap-6),
		lastIdx: -1, lastRenderFrame: -1, cache: make(map[int]cachedVideoFrame, cacheCap),
	}
	vc.cond = sync.NewCond(&vc.mu)
	vc.pixPool = adt.NewPool(func() []byte { return make([]byte, frameBytes) })
	runtime.SetFinalizer(vc, func(v *VideoClip) { v.Close() })
	return vc, hasAudio, nil
}

func (v *VideoClip) Size() (int, int)         { return v.width, v.height }
func (v *VideoClip) FPS() float64             { return v.fps }
func (v *VideoClip) Duration() float64        { return v.duration }
func (v *VideoClip) AudioSoundID() int64      { return v.audioSoundID }
func (v *VideoClip) SetAudioSoundID(id int64) { v.audioSoundID = id }

func (v *VideoClip) StartPrewarm() {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.cmd != nil || v.eof || len(v.cache) > 0 {
		return
	}
	_ = v.startStreamLocked(0)
	v.cond.Broadcast()
}

func (v *VideoClip) Close() {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.closeStreamLocked()
	v.cond.Broadcast()
}

func (v *VideoClip) closeStreamLocked() {
	v.gen++
	if v.stdout != nil {
		_ = v.stdout.Close()
		v.stdout = nil
	}
	if v.cmd != nil {
		if v.cmd.Process != nil {
			_ = v.cmd.Process.Kill()
		}
		_ = v.cmd.Wait()
		v.cmd = nil
	}
}

func (v *VideoClip) startStreamLocked(startFrame int) error {
	v.closeStreamLocked()
	v.eof = false

	filters := []string{fmt.Sprintf("fps=%.6f", v.fps)}
	if v.crop != ([4]float64{}) {
		cw, ch := max(0.01, 1-v.crop[3]-v.crop[1]), max(0.01, 1-v.crop[0]-v.crop[2])
		filters = append(filters, fmt.Sprintf("crop=iw*%.6f:ih*%.6f:iw*%.6f:ih*%.6f", cw, ch, v.crop[3], v.crop[0]))
	}
	pixFmt := "nv12"
	if v.hasAlpha {
		pixFmt = "rgba"
		filters = append(filters, fmt.Sprintf("scale=%d:%d:flags=bilinear", v.width, v.height))
	} else {
		filters = append(filters, fmt.Sprintf("scale=%d:%d:flags=fast_bilinear:out_color_matrix=bt709:out_range=tv", v.width, v.height))
	}

	args := []string{"-v", "error", "-threads", strconv.Itoa(min(max(runtime.NumCPU()/2, 4), 8))}
	if startFrame > 0 {
		args = append(args, "-ss", fmt.Sprintf("%.6f", float64(startFrame)/v.fps))
	}
	args = append(args, "-i", v.path, "-vf", strings.Join(filters, ","), "-f", "rawvideo", "-pix_fmt", pixFmt, "pipe:1")

	cmd := exec.Command("ffmpeg", args...)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return fmt.Errorf("ffmpeg stdout pipe: %w", err)
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("ffmpeg start: %w", err)
	}
	v.cmd, v.stdout, v.nextIdx = cmd, stdout, startFrame
	v.wantIdx = max(v.wantIdx, startFrame)
	go v.readAheadLoop(v.gen, stdout)
	return nil
}

func (v *VideoClip) readAheadLoop(gen uint64, stdout io.ReadCloser) {
	br := bufio.NewReaderSize(stdout, 1<<20)
	for {
		v.mu.Lock()
		for v.gen == gen && !v.eof && v.nextIdx > v.wantIdx+v.readAhead {
			v.cond.Wait()
		}
		if v.gen != gen || v.eof {
			v.mu.Unlock()
			return
		}
		curIdx := v.nextIdx
		v.mu.Unlock()

		pix := v.pixPool.Get()
		_, err := io.ReadFull(br, pix)

		v.mu.Lock()
		if v.gen != gen {
			v.mu.Unlock()
			v.pixPool.Put(pix)
			return
		}
		if err != nil {
			v.pixPool.Put(pix)
			v.eof = true
			if v.stdout == stdout {
				_ = v.stdout.Close()
				v.stdout = nil
			}
			if v.cmd != nil {
				_ = v.cmd.Wait()
				v.cmd = nil
			}
			v.cond.Broadcast()
			v.mu.Unlock()
			return
		}
		v.lastPix, v.lastIdx = pix, curIdx
		v.putCacheLocked(curIdx, cachedVideoFrame{pix: pix})
		v.nextIdx++
		v.cond.Broadcast()
		v.mu.Unlock()
	}
}

func sameBackingSlice(a, b []byte) bool {
	return len(a) > 0 && len(b) > 0 && &a[0] == &b[0]
}

func (v *VideoClip) isPixReferencedLocked(pix []byte) bool {
	if sameBackingSlice(pix, v.lastPix) {
		return true
	}
	for i := range v.slots {
		if sameBackingSlice(pix, v.slots[i].activePx) {
			return true
		}
	}
	return false
}

func (v *VideoClip) isPixCachedLocked(pix []byte) bool {
	for _, cf := range v.cache {
		if sameBackingSlice(pix, cf.pix) {
			return true
		}
	}
	return false
}

func (v *VideoClip) putCacheLocked(idx int, cf cachedVideoFrame) {
	if _, exists := v.cache[idx]; exists {
		return
	}
	if len(v.cacheOrder) >= v.cacheCap {
		evict := v.cacheOrder[0]
		v.cacheOrder = v.cacheOrder[1:]
		if old, ok := v.cache[evict]; ok {
			delete(v.cache, evict)
			if len(old.pix) == v.frameBytes && !v.isPixReferencedLocked(old.pix) {
				v.pixPool.Put(old.pix)
			}
		}
	}
	v.cache[idx] = cf
	v.cacheOrder = append(v.cacheOrder, idx)
}

func (v *VideoClip) applyPixToBitmap(bmp *hk.Bitmap, pix []byte) {
	if v.hasAlpha {
		bmp.Update(&image.RGBA{Pix: pix, Stride: v.width * 4, Rect: image.Rect(0, 0, v.width, v.height)})
		return
	}
	bmp.UpdateYUV(&hk.YUVImage{
		Format: hk.NV12, Width: v.width, Height: v.height,
		Planes:  [3][]byte{pix[:v.yBytes], pix[v.yBytes:]},
		Strides: [3]int{v.width, v.width},
		Matrix:  hk.BT709,
	})
}

func (v *VideoClip) newFreshBitmap(pix []byte) *hk.Bitmap {
	owned := append([]byte(nil), pix...)
	if v.hasAlpha {
		return hk.NewBitmap(&image.RGBA{Pix: owned, Stride: v.width * 4, Rect: image.Rect(0, 0, v.width, v.height)})
	}
	bmp := hk.NewBitmap(image.NewRGBA(image.Rect(0, 0, 1, 1)))
	v.applyPixToBitmap(bmp, owned)
	return bmp
}

func (v *VideoClip) ensureStreamLocked(frameIdx int) error {
	if v.cmd == nil || frameIdx < v.nextIdx || frameIdx > v.nextIdx+videoSeekMargin {
		if err := v.startStreamLocked(frameIdx); err != nil {
			return err
		}
	}
	v.wantIdx = max(v.wantIdx, frameIdx)
	v.cond.Broadcast()
	return nil
}

// Prefetch triggers non-blocking asynchronous decoding ahead of frameIdx.
func (v *VideoClip) Prefetch(frameIdx int) {
	frameIdx = max(0, frameIdx)
	v.mu.Lock()
	defer v.mu.Unlock()
	if _, ok := v.cache[frameIdx]; ok {
		if frameIdx > v.wantIdx {
			v.wantIdx = frameIdx
			v.cond.Broadcast()
		}
		return
	}
	if v.eof && frameIdx >= v.nextIdx {
		return
	}
	_ = v.ensureStreamLocked(frameIdx)
}

func (v *VideoClip) acquirePixLocked(frameIdx int) ([]byte, int, error) {
	if cf, ok := v.cache[frameIdx]; ok {
		if frameIdx > v.wantIdx {
			v.wantIdx = frameIdx
			v.cond.Broadcast()
		}
		return cf.pix, frameIdx, nil
	}
	if v.eof && frameIdx >= v.nextIdx && len(v.lastPix) == v.frameBytes {
		return v.lastPix, v.lastIdx, nil
	}
	if err := v.ensureStreamLocked(frameIdx); err != nil {
		return nil, 0, err
	}

	for {
		if cf, ok := v.cache[frameIdx]; ok {
			return cf.pix, frameIdx, nil
		}
		if v.eof {
			if len(v.lastPix) == v.frameBytes {
				return v.lastPix, v.lastIdx, nil
			}
			if frameIdx > 0 && v.duration > 0 {
				if lastIdx := max(0, int(math.Floor(v.duration*v.fps))-2); lastIdx < frameIdx {
					if err := v.startStreamLocked(lastIdx); err == nil {
						v.wantIdx = lastIdx
						v.cond.Broadcast()
						for !v.eof {
							if cf, ok := v.cache[lastIdx]; ok {
								return cf.pix, lastIdx, nil
							}
							v.cond.Wait()
						}
						if len(v.lastPix) == v.frameBytes {
							return v.lastPix, v.lastIdx, nil
						}
					}
				}
			}
			blank := make([]byte, v.frameBytes)
			v.lastPix, v.lastIdx = blank, frameIdx
			return blank, frameIdx, nil
		}
		v.cond.Wait()
	}
}

func (v *VideoClip) FrameAt(frameIdx int) (*hk.Bitmap, error) {
	return v.FrameAtForRender(frameIdx, -1, false)
}

func (v *VideoClip) FrameAtForRender(frameIdx, renderFrame int, reuse bool) (*hk.Bitmap, error) {
	frameIdx = max(0, frameIdx)
	v.mu.Lock()
	defer v.mu.Unlock()
	pix, resolvedIdx, err := v.acquirePixLocked(frameIdx)
	if err != nil {
		return nil, err
	}
	if !reuse {
		return v.newFreshBitmap(pix), nil
	}

	if renderFrame != v.lastRenderFrame {
		v.lastRenderFrame, v.usedSlots = renderFrame, 0
	}
	for i := 0; i < v.usedSlots && i < len(v.slots); i++ {
		if v.slots[i].clipIdx == resolvedIdx && v.slots[i].bmp != nil {
			return v.slots[i].bmp, nil
		}
	}
	slotIdx := v.usedSlots
	v.usedSlots++
	for len(v.slots) <= slotIdx {
		v.slots = append(v.slots, displaySlot{clipIdx: -1})
	}
	slot := &v.slots[slotIdx]
	if slot.bmp == nil {
		slot.bmp = hk.NewBitmap(image.NewRGBA(image.Rect(0, 0, 1, 1)))
	}
	if slot.clipIdx != resolvedIdx || !sameBackingSlice(slot.activePx, pix) {
		prevPix := slot.activePx
		v.applyPixToBitmap(slot.bmp, pix)
		slot.clipIdx, slot.activePx = resolvedIdx, pix
		if len(prevPix) == v.frameBytes && !sameBackingSlice(prevPix, pix) &&
			!v.isPixCachedLocked(prevPix) && !v.isPixReferencedLocked(prevPix) {
			v.pixPool.Put(prevPix)
		}
	}
	return slot.bmp, nil
}
