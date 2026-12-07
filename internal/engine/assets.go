package engine

import (
	"encoding/binary"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"

	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	ammedia "github.com/AnonTokyoLabs/AnonMotion/internal/engine/media"
	"github.com/egoist/mygo/audio"
	"github.com/egoist/mygo/plugins/render"
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/shader"
)

type VideoOptions = ammedia.VideoOptions
type VideoClip = ammedia.VideoClip
type GifClip = ammedia.GifClip

var registeredFonts sync.Map

type cachedAssetID struct {
	once sync.Once
	id   int64
	err  error
}

// AssetRegistry holds preloaded or lazily cached, immutable media assets
// (sounds, bitmaps, custom Kage GPU shaders, and SVG paths) shared safely across
// all render workers.
type AssetRegistry struct {
	rootDir string
	nextID  atomic.Int64

	mu           sync.RWMutex
	sounds       map[int64]*render.Sound
	soundPCM     map[int64]*amaudio.PCM
	images       map[int64]*ui.Bitmap
	imagesWarmed bool
	gifs         map[int64]*GifClip
	videos       map[int64]*VideoClip
	shaders      map[int64]*shader.Shader
	paths        map[string]*ui.Path

	imageCache sync.Map // map[string]*cachedAssetID
	soundCache sync.Map // map[string]*cachedAssetID
	gifCache   sync.Map // map[string]*cachedAssetID
	videoCache sync.Map // map[string]*cachedAssetID
}

// WarmImages pre-generates image mipmaps synchronously before multi-worker rendering.
func (a *AssetRegistry) WarmImages() {
	a.mu.Lock()
	if a.imagesWarmed || len(a.images) == 0 {
		a.mu.Unlock()
		return
	}
	bmps := make([]*ui.Bitmap, 0, len(a.images))
	for _, b := range a.images {
		if b != nil {
			bmps = append(bmps, b)
		}
	}
	a.imagesWarmed = true
	a.mu.Unlock()
	if len(bmps) == 0 {
		return
	}
	amcanvas.WarmBitmaps(bmps)
}

func newAssetRegistry(rootDir string) *AssetRegistry {
	return &AssetRegistry{
		rootDir:  rootDir,
		sounds:   make(map[int64]*render.Sound),
		soundPCM: make(map[int64]*amaudio.PCM),
		images:   make(map[int64]*ui.Bitmap),
		gifs:     make(map[int64]*GifClip),
		videos:   make(map[int64]*VideoClip),
		shaders:  make(map[int64]*shader.Shader),
		paths:    make(map[string]*ui.Path),
	}
}

func regGet[T any](a *AssetRegistry, m map[int64]T, id int64) (T, bool) {
	a.mu.RLock()
	v, ok := m[id]
	a.mu.RUnlock()
	return v, ok
}

func regPut[T any](a *AssetRegistry, m map[int64]T, val T) int64 {
	id := a.nextID.Add(1)
	a.mu.Lock()
	m[id] = val
	a.mu.Unlock()
	return id
}

func regLen[T any](a *AssetRegistry, m map[int64]T) int {
	a.mu.RLock()
	n := len(m)
	a.mu.RUnlock()
	return n
}

func (a *AssetRegistry) registerSound(rate, ch int, samples []float32) int64 {
	id := a.nextID.Add(1)
	a.mu.Lock()
	a.sounds[id] = render.SoundOf(rate, ch, samples)
	a.soundPCM[id] = &amaudio.PCM{Rate: rate, Channels: ch, Samples: samples}
	a.mu.Unlock()
	return id
}

// DuckSound creates a new immutable SoundHandle with sidechain ducking / spectral
// carving applied to targetID driven by sidechainID.
func (a *AssetRegistry) DuckSound(targetID, sidechainID int64, cfg amaudio.DuckConfig) (int64, error) {
	targetPCM, ok := a.SoundPCM(targetID)
	if !ok || targetPCM == nil {
		return 0, fmt.Errorf("assets.duck: unknown target sound handle %d", targetID)
	}
	sidechainPCM, ok := a.SoundPCM(sidechainID)
	if !ok || sidechainPCM == nil {
		return 0, fmt.Errorf("assets.duck: unknown sidechain sound handle %d", sidechainID)
	}
	out := amaudio.DuckPCM(targetPCM, sidechainPCM, cfg)
	return a.registerSound(out.Rate, out.Channels, out.Samples), nil
}

func (a *AssetRegistry) resolvePath(rel string) string {
	if filepath.IsAbs(rel) {
		return rel
	}
	return filepath.Join(a.rootDir, filepath.FromSlash(rel))
}

func (a *AssetRegistry) resolveFile(pathOrURL, fallbackExt string) (string, error) {
	if ammedia.IsRemoteURL(pathOrURL) {
		return ammedia.FetchRemoteToCache(pathOrURL, fallbackExt)
	}
	return a.resolvePath(pathOrURL), nil
}

func (a *AssetRegistry) loadCached(cache *sync.Map, key string, fn func() (int64, error)) (int64, error) {
	actual, _ := cache.LoadOrStore(key, &cachedAssetID{})
	entry := actual.(*cachedAssetID)
	entry.once.Do(func() {
		entry.id, entry.err = fn()
	})
	return entry.id, entry.err
}

// LoadSoundCached decodes and caches an audio file by path/URL safely across workers.
func (a *AssetRegistry) LoadSoundCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.loadCached(&a.soundCache, key, func() (int64, error) {
		return a.LoadSound(path)
	})
}

// LoadImageCached decodes and caches an image file by path/URL safely across workers.
func (a *AssetRegistry) LoadImageCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.loadCached(&a.imageCache, key, func() (int64, error) {
		return a.LoadImage(path)
	})
}

// LoadGifCached decodes and caches a GIF/WebP animation by path/URL safely across workers.
func (a *AssetRegistry) LoadGifCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.loadCached(&a.gifCache, key, func() (int64, error) {
		id, _, err := a.LoadGif(path)
		return id, err
	})
}

// LoadVideoCached opens and caches a video file by path/URL + options safely across workers.
func (a *AssetRegistry) LoadVideoCached(path string, opts VideoOptions) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	cacheKey := fmt.Sprintf("%s|%.4f|%dx%d|%dx%d|%v|%v", key, opts.FPS, opts.Width, opts.Height, opts.MaxWidth, opts.MaxHeight, opts.NoAudio, opts.Crop)
	return a.loadCached(&a.videoCache, cacheKey, func() (int64, error) {
		id, _, err := a.LoadVideo(path, opts)
		return id, err
	})
}

// LoadCached dispatches a cached media load by asset kind ("image", "audio"/"sound", "gif", "video").
func (a *AssetRegistry) LoadCached(kind, path string, videoOpts VideoOptions) (int64, error) {
	switch kind {
	case "image":
		return a.LoadImageCached(path)
	case "audio", "sound":
		return a.LoadSoundCached(path)
	case "gif":
		return a.LoadGifCached(path)
	case "video":
		return a.LoadVideoCached(path, videoOpts)
	default:
		return 0, fmt.Errorf("unsupported asset kind %q", kind)
	}
}

// LoadSound decodes a WAV/MP3/etc. audio file (local path or HTTP/HTTPS URL)
// into both a *render.Sound and raw PCM samples.
func (a *AssetRegistry) LoadSound(path string) (int64, error) {
	full, err := a.resolveFile(path, ".mp3")
	if err != nil {
		return 0, fmt.Errorf("assets.sound(%q): %w", path, err)
	}
	f, err := os.Open(full)
	if err != nil {
		return 0, fmt.Errorf("assets.sound(%q): %w", path, err)
	}
	defer f.Close()
	dec, _, err := audio.NewDecoder(f)
	if err != nil {
		samples, rate, keep, ferr := decodeAudioWithFFmpeg(full)
		if ferr != nil {
			return 0, fmt.Errorf("assets.sound(%q): %w (ffmpeg fallback: %v)", path, err, ferr)
		}
		return a.registerSound(rate, keep, samples), nil
	}
	ch, rate := dec.Channels(), dec.SampleRate()
	if ch < 1 || rate <= 0 {
		return 0, fmt.Errorf("assets.sound(%q): invalid audio format", path)
	}
	keep := min(ch, 2)
	var samples []float32
	if n := dec.Len(); n > 0 && n < 1<<26 {
		samples = make([]float32, 0, n*int64(keep))
	}
	buf := make([]float32, 4096/ch*ch)
	for {
		n, rerr := dec.Read(buf)
		n -= n % ch
		for i := 0; i < n; i += ch {
			samples = append(samples, buf[i:i+keep]...)
		}
		if rerr != nil {
			break
		}
	}
	return a.registerSound(rate, keep, samples), nil
}

func decodeAudioWithFFmpeg(fullPath string) ([]float32, int, int, error) {
	const rate, ch = 48000, 2
	raw, err := exec.Command("ffmpeg", "-v", "error", "-i", fullPath, "-f", "f32le", "-acodec", "pcm_f32le", "-ar", "48000", "-ac", "2", "pipe:1").Output()
	if err != nil {
		return nil, 0, 0, err
	}
	n := len(raw) / 4
	samples := make([]float32, n)
	for i := range n {
		samples[i] = math.Float32frombits(binary.LittleEndian.Uint32(raw[i*4 : i*4+4]))
	}
	return samples, rate, ch, nil
}

// SynthesizePluck generates a clean percussive pluck sound.
func (a *AssetRegistry) SynthesizePluck(freq, durationSec, gain float64) int64 {
	if freq <= 0 {
		freq = 440
	}
	if durationSec <= 0 {
		durationSec = 0.5
	}
	if gain <= 0 {
		gain = 0.28
	}
	const rate = 48000
	pcm := make([]float32, max(1, int(math.Round(rate*durationSec))))
	for i := range pcm {
		t := float64(i) / rate
		env := math.Exp(-7*t) * min(t/0.004, 1)
		pcm[i] = float32(gain * env * (math.Sin(2*math.Pi*freq*t) + 0.35*math.Sin(2*math.Pi*freq*2*t)))
	}
	return a.registerSound(rate, 1, pcm)
}

// LoadImage decodes an image file (local path or HTTP/HTTPS URL) into a reusable *ui.Bitmap.
func (a *AssetRegistry) LoadImage(path string) (int64, error) {
	full, err := a.resolveFile(path, ".png")
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	bmp, err := ui.DecodeBitmap(data)
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	return regPut(a, a.images, bmp), nil
}

func (a *AssetRegistry) Sound(id int64) (*render.Sound, bool)   { return regGet(a, a.sounds, id) }
func (a *AssetRegistry) SoundPCM(id int64) (*amaudio.PCM, bool) { return regGet(a, a.soundPCM, id) }
func (a *AssetRegistry) Image(id int64) (*ui.Bitmap, bool)      { return regGet(a, a.images, id) }
func (a *AssetRegistry) Gif(id int64) (*GifClip, bool)          { return regGet(a, a.gifs, id) }
func (a *AssetRegistry) Video(id int64) (*VideoClip, bool)      { return regGet(a, a.videos, id) }
func (a *AssetRegistry) Shader(id int64) (*shader.Shader, bool) { return regGet(a, a.shaders, id) }
func (a *AssetRegistry) SoundCount() int                        { return regLen(a, a.sounds) }
func (a *AssetRegistry) VideoCount() int                        { return regLen(a, a.videos) }

func (a *AssetRegistry) ImageSize(id int64) (int, int, bool) {
	bmp, ok := a.Image(id)
	if !ok {
		return 0, 0, false
	}
	w, h := bmp.Size()
	return w, h, true
}

// LoadGif decodes an animated GIF (pure Go with full disposal compositing)
// or animated WebP (via ffmpeg) from a local path or HTTP/HTTPS URL.
func (a *AssetRegistry) LoadGif(path string) (int64, *GifClip, error) {
	full, err := a.resolveFile(path, ".gif")
	if err != nil {
		return 0, nil, fmt.Errorf("assets.gif(%q): %w", path, err)
	}
	gc, err := ammedia.DecodeGIFFile(full)
	if err != nil {
		return 0, nil, fmt.Errorf("assets.gif(%q): %w", path, err)
	}
	return regPut(a, a.gifs, gc), gc, nil
}

// LoadVideo opens a video file (local path or HTTP/HTTPS URL) for streaming frame-accurate decoding via ffmpeg.
func (a *AssetRegistry) LoadVideo(path string, opts VideoOptions) (int64, *VideoClip, error) {
	full, err := a.resolveFile(path, ".mp4")
	if err != nil {
		return 0, nil, fmt.Errorf("assets.video(%q): %w", path, err)
	}
	vc, hasAudio, err := ammedia.NewVideoClip(full, opts)
	if err != nil {
		return 0, nil, fmt.Errorf("assets.video(%q): %w", path, err)
	}
	if hasAudio && !opts.NoAudio {
		if samples, rate, keep, aerr := decodeAudioWithFFmpeg(full); aerr == nil && len(samples) > 0 {
			vc.SetAudioSoundID(a.registerSound(rate, keep, samples))
		}
	}
	return regPut(a, a.videos, vc), vc, nil
}

// WarmVideos starts asynchronous background decoding from frame 0 on all registered VideoClips.
func (a *AssetRegistry) WarmVideos() {
	a.mu.RLock()
	clips := make([]*VideoClip, 0, len(a.videos))
	for _, vc := range a.videos {
		clips = append(clips, vc)
	}
	a.mu.RUnlock()
	for _, vc := range clips {
		vc.StartPrewarm()
	}
}

// CompileShader compiles a user-authored Kage GPU shader once and registers it.
func (a *AssetRegistry) CompileShader(src string) (int64, error) {
	sh, err := shader.Compile(src)
	if err != nil {
		return 0, fmt.Errorf("assets.shader: %w", err)
	}
	return regPut(a, a.shaders, sh), nil
}

// LoadShaderFile loads and compiles a Kage shader from a file relative to rootDir.
func (a *AssetRegistry) LoadShaderFile(path string) (int64, error) {
	data, err := os.ReadFile(a.resolvePath(path))
	if err != nil {
		return 0, fmt.Errorf("assets.shaderFile(%q): %w", path, err)
	}
	return a.CompileShader(string(data))
}

// LoadFont loads a TTF/OTF font file (local path or HTTP/HTTPS URL) and registers it with MyGo under family.
func (a *AssetRegistry) LoadFont(path, family string) (string, error) {
	full, err := a.resolveFile(path, ".ttf")
	if err != nil {
		return "", fmt.Errorf("assets.font(%q): %w", path, err)
	}
	if family == "" {
		base := filepath.Base(full)
		family = strings.TrimSuffix(base, filepath.Ext(base))
	}
	key := full + "|" + family
	if _, loaded := registeredFonts.Load(key); loaded {
		return family, nil
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return "", fmt.Errorf("assets.font(%q): %w", path, err)
	}
	if err := ui.RegisterFont(data, family); err != nil {
		return "", fmt.Errorf("assets.font(%q, %q): %w", path, family, err)
	}
	registeredFonts.Store(key, struct{}{})
	return family, nil
}

// CachedPath parses and caches an SVG path data string across frames/workers.
func (a *AssetRegistry) CachedPath(d string) (*ui.Path, error) {
	a.mu.RLock()
	p, ok := a.paths[d]
	a.mu.RUnlock()
	if ok {
		return p, nil
	}
	parsed, err := ui.ParsePath(d)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	a.paths[d] = parsed
	a.mu.Unlock()
	return parsed, nil
}

// LoadGoogleFont fetches and caches a Google Font family TTF and registers it with MyGo.
func (a *AssetRegistry) LoadGoogleFont(family string, weight int, italic bool) (string, error) {
	family = strings.TrimSpace(family)
	if family == "" {
		return "", fmt.Errorf("assets.googleFont: family is required")
	}
	if weight <= 0 {
		weight = 400
	}
	key := fmt.Sprintf("gfont|%s|%d|%v", family, weight, italic)
	if _, loaded := registeredFonts.Load(key); loaded {
		return family, nil
	}
	localTTF, err := ammedia.FetchGoogleFontFile(family, weight, italic)
	if err != nil {
		return "", fmt.Errorf("assets.googleFont(%q): %w", family, err)
	}
	fam, err := a.LoadFont(localTTF, family)
	if err != nil {
		return "", err
	}
	registeredFonts.Store(key, struct{}{})
	return fam, nil
}
