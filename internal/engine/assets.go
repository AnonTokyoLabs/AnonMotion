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

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	ammedia "github.com/AnonTokyoLabs/AnonMotion/internal/engine/media"
	amthree "github.com/AnonTokyoLabs/AnonMotion/internal/engine/three"
	"github.com/AnonTokyoLabs/haruhikage/audio"
	_ "github.com/AnonTokyoLabs/haruhikage/audio/aac"
	_ "github.com/AnonTokyoLabs/haruhikage/audio/flac"
	_ "github.com/AnonTokyoLabs/haruhikage/audio/mp3"
	_ "github.com/AnonTokyoLabs/haruhikage/audio/mp4"
	_ "github.com/AnonTokyoLabs/haruhikage/audio/vorbis"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/shader"
)

type VideoOptions = ammedia.VideoOptions
type VideoClip = ammedia.VideoClip
type GifClip = ammedia.GifClip

var registeredFonts adt.SyncMap[string, struct{}]

// SoundMeta holds lightweight header metadata for a registered sound asset.
type SoundMeta struct {
	Rate            int
	Channels        int
	DurationSeconds float64
}

type lazySoundEntry struct {
	meta     SoundMeta
	fullPath string
	once     sync.Once
	sound    *hk.Sound
	pcm      *amaudio.PCM
}

func (l *lazySoundEntry) load() (*hk.Sound, *amaudio.PCM) {
	l.once.Do(func() {
		samples, rate, keep, err := decodeSoundFile(l.fullPath)
		if err != nil {
			return
		}
		l.pcm = &amaudio.PCM{Rate: rate, Channels: keep, Samples: samples}
		l.sound = hk.SoundOf(rate, keep, samples)
	})
	return l.sound, l.pcm
}

// AssetRegistry holds preloaded or lazily cached, immutable media assets
// (sounds, bitmaps, custom Kage GPU shaders, and SVG paths) shared safely across
// all render workers.
type AssetRegistry struct {
	rootDir string
	nextID  atomic.Int64

	mu           sync.RWMutex
	sounds       map[int64]*hk.Sound
	soundPCM     map[int64]*amaudio.PCM
	lazySounds   map[int64]*lazySoundEntry
	images       map[int64]*hk.Bitmap
	imagesWarmed bool
	gifs         map[int64]*GifClip
	videos       map[int64]*VideoClip
	shaders      map[int64]*shader.Shader
	meshes3D     map[int64]*hk.Mesh3D
	mesh3DHashes map[uint64]int64
	models3D     map[int64]*amthree.Model3D
	hdris3D      map[int64]*hk.EnvMap3D
	hdriSizes    map[int64][2]int

	paths      adt.OnceCache[string, *hk.Path]
	imageCache adt.OnceCache[string, int64]
	soundCache adt.OnceCache[string, int64]
	gifCache   adt.OnceCache[string, int64]
	videoCache adt.OnceCache[string, int64]
	modelCache adt.OnceCache[string, int64]
	hdriCache  adt.OnceCache[string, int64]
}

// WarmImages pre-generates image mipmaps synchronously before multi-worker rendering.
func (a *AssetRegistry) WarmImages() {
	a.mu.Lock()
	if a.imagesWarmed || len(a.images) == 0 {
		a.mu.Unlock()
		return
	}
	bmps := make([]*hk.Bitmap, 0, len(a.images))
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
		rootDir:      rootDir,
		sounds:       make(map[int64]*hk.Sound),
		soundPCM:     make(map[int64]*amaudio.PCM),
		lazySounds:   make(map[int64]*lazySoundEntry),
		images:       make(map[int64]*hk.Bitmap),
		gifs:         make(map[int64]*GifClip),
		videos:       make(map[int64]*VideoClip),
		shaders:      make(map[int64]*shader.Shader),
		meshes3D:     make(map[int64]*hk.Mesh3D),
		mesh3DHashes: make(map[uint64]int64),
		models3D:     make(map[int64]*amthree.Model3D),
		hdris3D:      make(map[int64]*hk.EnvMap3D),
		hdriSizes:    make(map[int64][2]int),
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
	a.sounds[id] = hk.SoundOf(rate, ch, samples)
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

// LoadSoundCached decodes and caches an audio file by path/URL safely across workers.
func (a *AssetRegistry) LoadSoundCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.soundCache.GetOrLoad(key, func() (int64, error) {
		return a.LoadSound(path)
	})
}

// LoadImageCached decodes and caches an image file by path/URL safely across workers.
func (a *AssetRegistry) LoadImageCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.imageCache.GetOrLoad(key, func() (int64, error) {
		return a.LoadImage(path)
	})
}

// LoadGifCached decodes and caches a GIF/WebP animation by path/URL safely across workers.
func (a *AssetRegistry) LoadGifCached(path string) (int64, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	return a.gifCache.GetOrLoad(key, func() (int64, error) {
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
	return a.videoCache.GetOrLoad(cacheKey, func() (int64, error) {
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

// LoadSound registers an audio file (local path or HTTP/HTTPS URL). Formats with
// known duration from audio.NewDecoder are header-validated immediately and
// decoded lazily on first PCM/audio access so still renders skip decoding.
func (a *AssetRegistry) LoadSound(path string) (int64, error) {
	full, err := a.resolveFile(path, ".mp3")
	if err != nil {
		return 0, fmt.Errorf("assets.sound(%q): %w", path, err)
	}
	f, err := os.Open(full)
	if err != nil {
		return 0, fmt.Errorf("assets.sound(%q): %w", path, err)
	}
	dec, _, decErr := audio.NewDecoder(f)
	if decErr != nil {
		f.Close()
		samples, rate, keep, ferr := decodeAudioWithFFmpeg(full)
		if ferr != nil {
			return 0, fmt.Errorf("assets.sound(%q): %w (ffmpeg fallback: %v)", path, decErr, ferr)
		}
		return a.registerSound(rate, keep, samples), nil
	}
	ch, rate := dec.Channels(), dec.SampleRate()
	if ch < 1 || rate <= 0 {
		f.Close()
		return 0, fmt.Errorf("assets.sound(%q): invalid audio format", path)
	}
	keep := min(ch, 2)
	if length := dec.Len(); length > 0 {
		f.Close()
		return regPut(a, a.lazySounds, &lazySoundEntry{
			meta:     SoundMeta{Rate: rate, Channels: keep, DurationSeconds: float64(length) / float64(rate)},
			fullPath: full,
		}), nil
	}
	samples := readAllDecoder(dec, ch, keep)
	f.Close()
	return a.registerSound(rate, keep, samples), nil
}

func decodeSoundFile(fullPath string) ([]float32, int, int, error) {
	f, err := os.Open(fullPath)
	if err != nil {
		return nil, 0, 0, err
	}
	defer f.Close()
	dec, _, err := audio.NewDecoder(f)
	if err != nil {
		return decodeAudioWithFFmpeg(fullPath)
	}
	ch, rate := dec.Channels(), dec.SampleRate()
	if ch < 1 || rate <= 0 {
		return nil, 0, 0, fmt.Errorf("invalid audio format")
	}
	keep := min(ch, 2)
	return readAllDecoder(dec, ch, keep), rate, keep, nil
}

func readAllDecoder(dec audio.Decoder, ch, keep int) []float32 {
	var samples []float32
	if n := dec.Len(); n > 0 && n < 1<<26 {
		samples = make([]float32, 0, n*int64(keep))
	}
	buf := make([]float32, max(ch, (65536/ch)*ch))
	for {
		n, rerr := dec.Read(buf)
		n -= n % ch
		if keep == ch {
			samples = append(samples, buf[:n]...)
		} else {
			for i := 0; i < n; i += ch {
				samples = append(samples, buf[i:i+keep]...)
			}
		}
		if rerr != nil {
			break
		}
	}
	return samples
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

// LoadImage decodes an image file (local path or HTTP/HTTPS URL) into a reusable *hk.Bitmap.
func (a *AssetRegistry) LoadImage(path string) (int64, error) {
	full, err := a.resolveFile(path, ".png")
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	bmp, err := hk.DecodeBitmap(data)
	if err != nil {
		return 0, fmt.Errorf("assets.image(%q): %w", path, err)
	}
	return regPut(a, a.images, bmp), nil
}

func (a *AssetRegistry) Sound(id int64) (*hk.Sound, bool) {
	a.mu.RLock()
	if s, ok := a.sounds[id]; ok {
		a.mu.RUnlock()
		return s, true
	}
	lazy, hasLazy := a.lazySounds[id]
	a.mu.RUnlock()
	if !hasLazy {
		return nil, false
	}
	s, _ := lazy.load()
	return s, s != nil
}

func (a *AssetRegistry) SoundPCM(id int64) (*amaudio.PCM, bool) {
	a.mu.RLock()
	if p, ok := a.soundPCM[id]; ok {
		a.mu.RUnlock()
		return p, true
	}
	lazy, hasLazy := a.lazySounds[id]
	a.mu.RUnlock()
	if !hasLazy {
		return nil, false
	}
	_, p := lazy.load()
	return p, p != nil
}

func (a *AssetRegistry) SoundMeta(id int64) (SoundMeta, bool) {
	a.mu.RLock()
	if lazy, ok := a.lazySounds[id]; ok {
		a.mu.RUnlock()
		return lazy.meta, true
	}
	if p, ok := a.soundPCM[id]; ok && p != nil {
		meta := SoundMeta{Rate: p.Rate, Channels: p.Channels, DurationSeconds: p.DurationSeconds()}
		a.mu.RUnlock()
		return meta, true
	}
	a.mu.RUnlock()
	return SoundMeta{}, false
}

func (a *AssetRegistry) Image(id int64) (*hk.Bitmap, bool)         { return regGet(a, a.images, id) }
func (a *AssetRegistry) Gif(id int64) (*GifClip, bool)             { return regGet(a, a.gifs, id) }
func (a *AssetRegistry) Video(id int64) (*VideoClip, bool)         { return regGet(a, a.videos, id) }
func (a *AssetRegistry) Shader(id int64) (*shader.Shader, bool)    { return regGet(a, a.shaders, id) }
func (a *AssetRegistry) Mesh3D(id int64) (*hk.Mesh3D, bool)        { return regGet(a, a.meshes3D, id) }
func (a *AssetRegistry) Model3D(id int64) (*amthree.Model3D, bool) { return regGet(a, a.models3D, id) }
func (a *AssetRegistry) HDRI3D(id int64) (*hk.EnvMap3D, bool)      { return regGet(a, a.hdris3D, id) }
func (a *AssetRegistry) HDRISize(id int64) (int, int, bool) {
	sz, ok := regGet(a, a.hdriSizes, id)
	return sz[0], sz[1], ok
}

// RegisterMesh3D registers an immutable 3D mesh deduplicated by content hash
// so all worker VMs share a single CPU/GPU geometry upload.
func (a *AssetRegistry) RegisterMesh3D(hash uint64, build func() *hk.Mesh3D) int64 {
	a.mu.RLock()
	if id, ok := a.mesh3DHashes[hash]; ok {
		a.mu.RUnlock()
		return id
	}
	a.mu.RUnlock()

	mesh := build()
	a.mu.Lock()
	if id, ok := a.mesh3DHashes[hash]; ok {
		a.mu.Unlock()
		return id
	}
	id := a.nextID.Add(1)
	a.meshes3D[id] = mesh
	a.mesh3DHashes[hash] = id
	a.mu.Unlock()
	return id
}

// LoadGLTF loads a static .glb or .gltf model file (local or remote URL).
func (a *AssetRegistry) LoadGLTF(path string) (int64, *amthree.Model3D, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	id, err := a.modelCache.GetOrLoad(key, func() (int64, error) {
		full, err := a.resolveFile(path, ".glb")
		if err != nil {
			return 0, fmt.Errorf("assets.gltf(%q): %w", path, err)
		}
		m, err := amthree.LoadGLTFFile(full)
		if err != nil {
			return 0, fmt.Errorf("assets.gltf(%q): %w", path, err)
		}
		return regPut(a, a.models3D, m), nil
	})
	if err != nil {
		return 0, nil, err
	}
	m, _ := a.Model3D(id)
	return id, m, nil
}

// LoadHDRI loads a Radiance .hdr equirectangular HDRI environment map.
func (a *AssetRegistry) LoadHDRI(path string) (int64, int, int, error) {
	key := path
	if !ammedia.IsRemoteURL(path) {
		key = a.resolvePath(path)
	}
	id, err := a.hdriCache.GetOrLoad(key, func() (int64, error) {
		full, err := a.resolveFile(path, ".hdr")
		if err != nil {
			return 0, fmt.Errorf("assets.hdri(%q): %w", path, err)
		}
		env, w, h, err := amthree.LoadHDRIFile(full)
		if err != nil {
			return 0, fmt.Errorf("assets.hdri(%q): %w", path, err)
		}
		newID := a.nextID.Add(1)
		a.mu.Lock()
		a.hdris3D[newID] = env
		a.hdriSizes[newID] = [2]int{w, h}
		a.mu.Unlock()
		return newID, nil
	})
	if err != nil {
		return 0, 0, 0, err
	}
	w, h, _ := a.HDRISize(id)
	return id, w, h, nil
}

func (a *AssetRegistry) SoundCount() int {
	a.mu.RLock()
	n := len(a.sounds) + len(a.lazySounds)
	a.mu.RUnlock()
	return n
}
func (a *AssetRegistry) VideoCount() int { return regLen(a, a.videos) }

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
	if err := hk.RegisterFont(data, family); err != nil {
		return "", fmt.Errorf("assets.font(%q, %q): %w", path, family, err)
	}
	registeredFonts.Store(key, struct{}{})
	return family, nil
}

// CachedPath parses and caches an SVG path data string across frames/workers.
func (a *AssetRegistry) CachedPath(d string) (*hk.Path, error) {
	return a.paths.GetOrLoad(d, func() (*hk.Path, error) {
		return hk.ParsePath(d)
	})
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
