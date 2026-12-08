package engine

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"image"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	ammedia "github.com/AnonTokyoLabs/AnonMotion/internal/engine/media"
	"github.com/egoist/mygo/plugins/render"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

//go:embed benchmark_scene.tsx
var builtinBenchmarkScene string

// BinaryStatus describes the availability and version of an external CLI tool.
type BinaryStatus struct {
	Found   bool   `json:"found"`
	Path    string `json:"path,omitempty"`
	Version string `json:"version,omitempty"`
	Error   string `json:"error,omitempty"`
}

// RendererStatus summarizes the probed GPU and CPU rasterizer backends.
type RendererStatus struct {
	AutoName     string  `json:"autoName,omitempty"`
	AutoProbeMs  float64 `json:"autoProbeMs,omitempty"`
	AutoError    string  `json:"autoError,omitempty"`
	GPUAvailable bool    `json:"gpuAvailable"`
	GPUName      string  `json:"gpuName,omitempty"`
	GPUError     string  `json:"gpuError,omitempty"`
	CPUAvailable bool    `json:"cpuAvailable"`
	CPUError     string  `json:"cpuError,omitempty"`
}

// EncoderStatus describes a single probed FFmpeg video encoder.
type EncoderStatus struct {
	Codec     string `json:"codec"`
	Name      string `json:"name"`
	Kind      string `json:"kind"` // "hw" or "sw"
	Available bool   `json:"available"`
	Selected  bool   `json:"selected,omitempty"`
	Note      string `json:"note,omitempty"`
}

// CacheInfo summarizes an on-disk cache directory.
type CacheInfo struct {
	RootDir    string `json:"rootDir"`
	RemoteDir  string `json:"remoteDir"`
	Exists     bool   `json:"exists"`
	Files      int    `json:"files"`
	TotalBytes int64  `json:"totalBytes"`
	Error      string `json:"error,omitempty"`
}

// DoctorReport contains the full environment health check output.
type DoctorReport struct {
	Status      string          `json:"status"` // "ok", "warn", "error"
	OS          string          `json:"os"`
	Arch        string          `json:"arch"`
	GoVersion   string          `json:"goVersion"`
	CPUs        int             `json:"cpus"`
	GOMAXPROCS  int             `json:"gomaxprocs"`
	Renderer    RendererStatus  `json:"renderer"`
	FFmpeg      BinaryStatus    `json:"ffmpeg"`
	FFprobe     BinaryStatus    `json:"ffprobe"`
	VAAPIDevice string          `json:"vaapiDevice,omitempty"`
	DefaultH264 string          `json:"defaultH264,omitempty"`
	DefaultHEVC string          `json:"defaultHEVC,omitempty"`
	Encoders    []EncoderStatus `json:"encoders,omitempty"`
	Cache       CacheInfo       `json:"cache"`
	Warnings    []string        `json:"warnings,omitempty"`
}

// DoctorOptions configures RunDoctor.
type DoctorOptions struct {
	// SkipEncoderProbe skips FFmpeg hardware encoder probing (faster offline check).
	SkipEncoderProbe bool
	// CacheRootDir overrides the default AnonMotion cache root directory.
	CacheRootDir string
}

// RunDoctor probes the local host environment: GPU/CPU renderers, FFmpeg/FFprobe,
// hardware video encoders, and disk cache usage.
func RunDoctor(ctx context.Context, opts DoctorOptions) DoctorReport {
	if ctx == nil {
		ctx = context.Background()
	}
	report := DoctorReport{
		Status:     "ok",
		OS:         runtime.GOOS,
		Arch:       runtime.GOARCH,
		GoVersion:  runtime.Version(),
		CPUs:       runtime.NumCPU(),
		GOMAXPROCS: runtime.GOMAXPROCS(0),
	}

	report.Renderer = probeRenderers(ctx)
	report.FFmpeg = probeBinary(ctx, "ffmpeg")
	report.FFprobe = probeBinary(ctx, "ffprobe")

	if runtime.GOOS == "linux" {
		report.VAAPIDevice = findVAAPIDevice()
	}

	if report.FFmpeg.Found && !opts.SkipEncoderProbe {
		h264Def, h264List := probeCodecEncoders(report.FFmpeg.Path, render.H264)
		hevcDef, hevcList := probeCodecEncoders(report.FFmpeg.Path, render.HEVC)
		report.DefaultH264 = h264Def
		report.DefaultHEVC = hevcDef
		report.Encoders = append(report.Encoders, h264List...)
		report.Encoders = append(report.Encoders, hevcList...)
	}

	cacheRoot := opts.CacheRootDir
	if cacheRoot == "" {
		cacheRoot = ammedia.CacheRootDir()
	}
	report.Cache = inspectCacheRoot(cacheRoot)

	if !report.Renderer.GPUAvailable && !report.Renderer.CPUAvailable {
		report.Status = "error"
		report.Warnings = append(report.Warnings, "neither GPU nor CPU renderer succeeded during probe")
	} else if !report.Renderer.GPUAvailable {
		report.Status = "warn"
		report.Warnings = append(report.Warnings, "GPU renderer unavailable; renders will fall back to CPU (use -renderer cpu to silence probing)")
	}
	if !report.FFmpeg.Found {
		if report.Status == "ok" {
			report.Status = "warn"
		}
		report.Warnings = append(report.Warnings, "ffmpeg not found on PATH (-ffmpeg hardware encoding, <Video>, .gif, .webp, and .mp3 exports require ffmpeg)")
	}
	if !report.FFprobe.Found {
		if report.Status == "ok" {
			report.Status = "warn"
		}
		report.Warnings = append(report.Warnings, "ffprobe not found on PATH (<Video> metadata probing and animated WebP fallback require ffprobe)")
	}
	return report
}

func probeRenderers(ctx context.Context) RendererStatus {
	var st RendererStatus
	probeComp := render.Composition{
		Width:  16,
		Height: 16,
		FPS:    30,
		Frames: 1,
		View: func(_ render.Frame) {
			ui.Box().Style(s.Width(s.Fill), s.Height(s.Fill), s.Background(s.RGB(15, 23, 42)))
		},
	}

	runProbe := func(r render.Renderer) (name string, dur time.Duration, err error) {
		start := time.Now()
		var got string
		err = render.Frames(ctx, probeComp, render.Options{
			Renderer: r,
			From:     0,
			To:       1,
			Workers:  1,
			Progress: func(p render.Progress) {
				if p.Renderer != "" {
					got = p.Renderer
				}
			},
		}, func(_ int, _ *image.RGBA) error { return nil })
		return got, time.Since(start), err
	}

	autoName, autoDur, autoErr := runProbe(render.Auto)
	st.AutoName = autoName
	st.AutoProbeMs = float64(autoDur.Microseconds()) / 1000.0
	if autoErr != nil {
		st.AutoError = autoErr.Error()
	}

	// If auto already used a non-CPU renderer, GPU is definitely available.
	if autoErr == nil && autoName != "" && !strings.EqualFold(strings.TrimSpace(autoName), "cpu") {
		st.GPUAvailable = true
		st.GPUName = autoName
	} else {
		gpuName, _, gpuErr := runProbe(render.GPU)
		if gpuErr == nil {
			st.GPUAvailable = true
			st.GPUName = gpuName
		} else {
			st.GPUError = gpuErr.Error()
		}
	}

	if autoErr == nil && strings.EqualFold(strings.TrimSpace(autoName), "cpu") {
		st.CPUAvailable = true
	} else {
		_, _, cpuErr := runProbe(render.CPU)
		if cpuErr == nil {
			st.CPUAvailable = true
		} else {
			st.CPUError = cpuErr.Error()
		}
	}
	return st
}

func probeBinary(ctx context.Context, name string) BinaryStatus {
	p, err := exec.LookPath(name)
	if err != nil {
		return BinaryStatus{Found: false, Error: err.Error()}
	}
	cctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(cctx, p, "-version").Output()
	if err != nil {
		return BinaryStatus{Found: true, Path: p, Error: err.Error()}
	}
	firstLine := strings.TrimSpace(strings.SplitN(string(out), "\n", 2)[0])
	return BinaryStatus{Found: true, Path: p, Version: firstLine}
}

func probeCodecEncoders(ffmpegPath string, codec render.Codec) (selected string, statuses []EncoderStatus) {
	isHEVC := codec == render.HEVC
	codecLabel := "h264"
	if isHEVC {
		codecLabel = "hevc"
	}
	selected, _, _, _ = probeHWEncoderFull(ffmpegPath, codec, "auto", "", 0, false, "bgra")

	for _, enc := range hwCandidates(isHEVC, "auto") {
		var ok bool
		var note string
		if strings.HasSuffix(enc, "_vaapi") {
			dev := findVAAPIDevice()
			if dev == "" {
				note = "no /dev/dri/renderD* device"
			} else {
				_, ok = probeVAAPIEncoder(ffmpegPath, enc, dev, "bgra")
				note = dev
			}
		} else {
			ok = probeEncoderAvailable(ffmpegPath, enc)
			if !ok && !ffmpegEncoderListed(ffmpegPath, enc) {
				note = "not built into ffmpeg"
			}
		}
		statuses = append(statuses, EncoderStatus{
			Codec:     codecLabel,
			Name:      enc,
			Kind:      "hw",
			Available: ok,
			Selected:  ok && enc == selected,
			Note:      note,
		})
	}

	swName := "libx264"
	if isHEVC {
		swName = "libx265"
	}
	swOK := ffmpegEncoderListed(ffmpegPath, swName)
	if !isHEVC && !swOK && ffmpegEncoderListed(ffmpegPath, "libopenh264") {
		swName = "libopenh264"
		swOK = true
	}
	statuses = append(statuses, EncoderStatus{
		Codec:     codecLabel,
		Name:      swName,
		Kind:      "sw",
		Available: swOK,
		Selected:  swOK && swName == selected,
	})
	return selected, statuses
}

func inspectCacheRoot(root string) CacheInfo {
	remoteDir := filepath.Join(root, "remote")
	info := CacheInfo{RootDir: root, RemoteDir: remoteDir}
	st, err := os.Stat(root)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			info.Error = err.Error()
		}
		return info
	}
	if !st.IsDir() {
		info.Error = "cache root is not a directory"
		return info
	}
	info.Exists = true
	files, bytes, err := dirStats(root)
	if err != nil {
		info.Error = err.Error()
	}
	info.Files = files
	info.TotalBytes = bytes
	return info
}

func dirStats(dir string) (files int, totalBytes int64, err error) {
	walkErr := filepath.WalkDir(dir, func(_ string, d os.DirEntry, werr error) error {
		if werr != nil {
			if errors.Is(werr, os.ErrNotExist) {
				return nil
			}
			return werr
		}
		if d.IsDir() {
			return nil
		}
		fi, err := d.Info()
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil
			}
			return err
		}
		files++
		totalBytes += fi.Size()
		return nil
	})
	return files, totalBytes, walkErr
}

// CleanOptions configures CleanCache.
type CleanOptions struct {
	DryRun       bool
	IncludeCache bool // clean AnonMotion disk cache (remote assets & Google fonts)
	IncludeTemp  bool // clean stray .anonmotion-* files in TempDir
	CacheRootDir string
	TempDir      string
}

// CleanTargetResult summarizes cleanup for a single target area.
type CleanTargetResult struct {
	Target       string `json:"target"`
	Path         string `json:"path"`
	FilesRemoved int    `json:"filesRemoved"`
	BytesFreed   int64  `json:"bytesFreed"`
}

// CleanResult summarizes what CleanCache removed (or would remove under DryRun).
type CleanResult struct {
	DryRun       bool                `json:"dryRun"`
	FilesRemoved int                 `json:"filesRemoved"`
	BytesFreed   int64               `json:"bytesFreed"`
	Targets      []CleanTargetResult `json:"targets"`
}

// CleanCache removes AnonMotion's cached remote assets/fonts and stray temp artifacts.
func CleanCache(opts CleanOptions) (CleanResult, error) {
	if !opts.IncludeCache && !opts.IncludeTemp {
		opts.IncludeCache = true
		opts.IncludeTemp = true
	}
	res := CleanResult{DryRun: opts.DryRun}

	if opts.IncludeCache {
		root := opts.CacheRootDir
		if root == "" {
			root = ammedia.CacheRootDir()
		}
		t := CleanTargetResult{Target: "cache", Path: root}
		if st, err := os.Stat(root); err == nil && st.IsDir() {
			files, bytes, err := dirStats(root)
			if err != nil {
				return res, fmt.Errorf("anonmotion clean: inspect cache %q: %w", root, err)
			}
			t.FilesRemoved = files
			t.BytesFreed = bytes
			if !opts.DryRun && files > 0 {
				entries, err := os.ReadDir(root)
				if err != nil {
					return res, fmt.Errorf("anonmotion clean: read cache %q: %w", root, err)
				}
				for _, entry := range entries {
					if err := os.RemoveAll(filepath.Join(root, entry.Name())); err != nil {
						return res, fmt.Errorf("anonmotion clean: remove %q: %w", entry.Name(), err)
					}
				}
			}
		}
		res.Targets = append(res.Targets, t)
		res.FilesRemoved += t.FilesRemoved
		res.BytesFreed += t.BytesFreed
	}

	if opts.IncludeTemp {
		tmpDir := opts.TempDir
		if tmpDir == "" {
			tmpDir = os.TempDir()
		}
		t := CleanTargetResult{Target: "temp", Path: tmpDir}
		entries, err := os.ReadDir(tmpDir)
		if err == nil {
			for _, entry := range entries {
				name := entry.Name()
				if !isAnonMotionTempName(name) {
					continue
				}
				full := filepath.Join(tmpDir, name)
				var fcount int
				var fbytes int64
				if entry.IsDir() {
					fcount, fbytes, _ = dirStats(full)
					if fcount == 0 {
						fcount = 1
					}
				} else if fi, statErr := entry.Info(); statErr == nil {
					fcount = 1
					fbytes = fi.Size()
				}
				t.FilesRemoved += fcount
				t.BytesFreed += fbytes
				if !opts.DryRun {
					if err := os.RemoveAll(full); err != nil {
						return res, fmt.Errorf("anonmotion clean: remove temp %q: %w", full, err)
					}
				}
			}
		}
		res.Targets = append(res.Targets, t)
		res.FilesRemoved += t.FilesRemoved
		res.BytesFreed += t.BytesFreed
	}

	return res, nil
}

func isAnonMotionTempName(name string) bool {
	return strings.HasPrefix(name, ".anonmotion-") || strings.HasPrefix(name, "anonmotion-bench-")
}

// BenchmarkCase defines one renderer / encoder / worker configuration to benchmark.
type BenchmarkCase struct {
	Renderer render.Renderer
	Encoder  string // "frames", "system", "ffmpeg", or "ffmpeg:<hwenc>" (e.g. "ffmpeg:nvenc", "ffmpeg:none")
	Codec    render.Codec
	Workers  int
	Preset   string
}

// BenchmarkOptions configures RunBenchmark.
type BenchmarkOptions struct {
	EntryPath   string // empty = built-in synthetic 1080p TSX benchmark
	EngineOpts  Options
	Width       int // synthetic mode only (default 1920)
	Height      int // synthetic mode only (default 1080)
	FPS         float64
	From        int
	To          int // exclusive; 0 = all frames (or 60 for synthetic)
	Runs        int // timed runs per case (default 2)
	Warmup      int // untimed warmup runs per case (default 1)
	Cases       []BenchmarkCase
	OnCaseStart func(idx, total int, c BenchmarkCase)
	OnCaseDone  func(idx, total int, r BenchmarkCaseResult)
}

// BenchmarkCaseResult records the timing metrics of a single benchmark matrix cell.
type BenchmarkCaseResult struct {
	Label           string    `json:"label"`
	Renderer        string    `json:"renderer"`
	RendererActual  string    `json:"rendererActual,omitempty"`
	Encoder         string    `json:"encoder"`
	SelectedEncoder string    `json:"selectedEncoder,omitempty"`
	Workers         int       `json:"workers"`
	Frames          int       `json:"frames"`
	RunsMs          []float64 `json:"runsMs,omitempty"`
	MinMs           float64   `json:"minMs,omitempty"`
	MedianMs        float64   `json:"medianMs,omitempty"`
	AvgMs           float64   `json:"avgMs,omitempty"`
	FPS             float64   `json:"fps,omitempty"`
	Error           string    `json:"error,omitempty"`
}

// BenchmarkReport summarizes a full benchmark run across one or more cases.
type BenchmarkReport struct {
	Source          string                `json:"source"`
	CompositionID   string                `json:"compositionId"`
	Width           int                   `json:"width"`
	Height          int                   `json:"height"`
	FPS             float64               `json:"fps"`
	Frames          int                   `json:"frames"`
	LoadMs          float64               `json:"loadMs"`
	RunsPerCase     int                   `json:"runsPerCase"`
	WarmupRuns      int                   `json:"warmupRuns"`
	OS              string                `json:"os"`
	Arch            string                `json:"arch"`
	CPUs            int                   `json:"cpus"`
	Results         []BenchmarkCaseResult `json:"results"`
	FastestOverall  string                `json:"fastestOverall,omitempty"`
	FastestVideoEnc string                `json:"fastestVideoEncoder,omitempty"`
}

// LoadBenchmarkEngine loads either the specified entry file or the built-in synthetic
// TSX benchmark composition.
func LoadBenchmarkEngine(opts BenchmarkOptions) (*Engine, string, error) {
	if opts.EntryPath != "" {
		eng, err := LoadFile(opts.EntryPath, opts.EngineOpts)
		if err != nil {
			return nil, "", err
		}
		return eng, opts.EntryPath, nil
	}
	w, h, fps, frames := opts.Width, opts.Height, opts.FPS, opts.To-opts.From
	if w <= 0 {
		w = 1920
	}
	if h <= 0 {
		h = 1080
	}
	if fps <= 0 {
		fps = 30
	}
	if frames <= 0 {
		frames = 60
	}
	engOpts := opts.EngineOpts
	props := map[string]any{
		"width":  w,
		"height": h,
		"fps":    fps,
		"frames": frames,
	}
	for k, v := range engOpts.Props {
		props[k] = v
	}
	engOpts.Props = props
	eng, err := LoadSource("builtin-benchmark.tsx", builtinBenchmarkScene, engOpts)
	if err != nil {
		return nil, "", err
	}
	return eng, "builtin:benchmark_scene.tsx", nil
}

// RunBenchmark executes the configured benchmark matrix and returns structured metrics.
func RunBenchmark(ctx context.Context, opts BenchmarkOptions) (BenchmarkReport, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if opts.Runs <= 0 {
		opts.Runs = 2
	}
	if opts.Warmup < 0 {
		opts.Warmup = 0
	}

	loadStart := time.Now()
	eng, srcLabel, err := LoadBenchmarkEngine(opts)
	if err != nil {
		return BenchmarkReport{}, err
	}
	loadMs := float64(time.Since(loadStart).Microseconds()) / 1000.0
	spec := eng.Spec()

	from, to := eng.clampFrameRange(opts.From, opts.To)
	if from >= to {
		return BenchmarkReport{}, fmt.Errorf("anonmotion benchmark: invalid frame range [%d, %d)", from, to)
	}
	frameCount := to - from

	cases := opts.Cases
	if len(cases) == 0 {
		cases = DefaultBenchmarkCases()
	}

	report := BenchmarkReport{
		Source:        srcLabel,
		CompositionID: spec.ID,
		Width:         spec.Width,
		Height:        spec.Height,
		FPS:           spec.FPS,
		Frames:        frameCount,
		LoadMs:        loadMs,
		RunsPerCase:   opts.Runs,
		WarmupRuns:    opts.Warmup,
		OS:            runtime.GOOS,
		Arch:          runtime.GOARCH,
		CPUs:          runtime.NumCPU(),
		Results:       make([]BenchmarkCaseResult, 0, len(cases)),
	}

	tmpDir, err := os.MkdirTemp("", "anonmotion-bench-*")
	if err != nil {
		return report, fmt.Errorf("anonmotion benchmark: create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	var bestAllFPS, bestVidFPS float64
	for i, c := range cases {
		if opts.OnCaseStart != nil {
			opts.OnCaseStart(i, len(cases), c)
		}
		res := runSingleBenchmarkCase(ctx, eng, tmpDir, i, from, to, opts.Warmup, opts.Runs, c)
		report.Results = append(report.Results, res)
		if res.Error == "" && res.FPS > bestAllFPS {
			bestAllFPS = res.FPS
			report.FastestOverall = res.Label
		}
		if res.Error == "" && c.Encoder != "frames" && res.FPS > bestVidFPS {
			bestVidFPS = res.FPS
			report.FastestVideoEnc = res.Label
		}
		if opts.OnCaseDone != nil {
			opts.OnCaseDone(i, len(cases), res)
		}
	}
	return report, nil
}

// DefaultBenchmarkCases builds a sensible default matrix based on whether FFmpeg is installed.
func DefaultBenchmarkCases() []BenchmarkCase {
	cases := []BenchmarkCase{
		{Renderer: render.Auto, Encoder: "frames", Codec: render.H264, Workers: 0},
		{Renderer: render.Auto, Encoder: "system", Codec: render.H264, Workers: 0},
	}
	if _, err := resolveFFmpegBin(""); err == nil {
		cases = append(cases, BenchmarkCase{Renderer: render.Auto, Encoder: "ffmpeg", Codec: render.H264, Workers: 0})
	}
	return cases
}

// FormatBenchmarkCaseLabel formats a readable identifier for a benchmark case.
func FormatBenchmarkCaseLabel(c BenchmarkCase) string {
	wStr := "auto"
	if c.Workers > 0 {
		wStr = fmt.Sprintf("%d", c.Workers)
	}
	return fmt.Sprintf("renderer=%s encoder=%s workers=%s", rendererName(c.Renderer), c.Encoder, wStr)
}

func rendererName(r render.Renderer) string {
	switch r {
	case render.GPU:
		return "gpu"
	case render.CPU:
		return "cpu"
	default:
		return "auto"
	}
}

func runSingleBenchmarkCase(
	ctx context.Context, eng *Engine, tmpDir string, idx, from, to, warmup, runs int, c BenchmarkCase,
) BenchmarkCaseResult {
	frames := to - from
	res := BenchmarkCaseResult{
		Label:    FormatBenchmarkCaseLabel(c),
		Renderer: rendererName(c.Renderer),
		Encoder:  c.Encoder,
		Workers:  c.Workers,
		Frames:   frames,
	}

	execOnce := func(runIdx int) (time.Duration, string, string, error) {
		var actualRenderer, selectedEnc string
		ro := render.Options{
			Renderer: c.Renderer,
			Codec:    c.Codec,
			Workers:  c.Workers,
			From:     from,
			To:       to,
			Progress: func(p render.Progress) {
				if p.Renderer != "" && actualRenderer == "" {
					actualRenderer = p.Renderer
				}
			},
		}

		start := time.Now()
		encMode := strings.ToLower(strings.TrimSpace(c.Encoder))
		switch {
		case encMode == "" || encMode == "frames":
			selectedEnc = "none (frames only)"
			err := eng.withVideoPass(ctx, from, to, c.Workers, false, func() error {
				frameOpts := ro
				if eng.spec.MotionBlur.Samples <= 1 {
					frameOpts.Workers = 1
				}
				return render.Frames(ctx, eng.Composition(), frameOpts, func(_ int, _ *image.RGBA) error {
					return nil
				})
			})
			return time.Since(start), actualRenderer, selectedEnc, err

		case encMode == "system":
			ro.Encoder = render.System
			selectedEnc = "system"
			outPath := filepath.Join(tmpDir, fmt.Sprintf("case-%d-run-%d.mp4", idx, runIdx))
			err := eng.RenderVideoWithOptions(ctx, outPath, VideoEncodeOptions{
				Options:         ro,
				SelectedEncoder: &selectedEnc,
			})
			_ = os.Remove(outPath)
			return time.Since(start), actualRenderer, selectedEnc, err

		case encMode == "ffmpeg" || strings.HasPrefix(encMode, "ffmpeg:"):
			ro.Encoder = render.FFmpeg
			hw := "auto"
			if rest, ok := strings.CutPrefix(encMode, "ffmpeg:"); ok && rest != "" {
				hw = rest
			}
			ext := ".mp4"
			if c.Codec == render.VP9 {
				ext = ".webm"
			} else if c.Codec == render.ProRes || c.Codec == render.ProRes4444 {
				ext = ".mov"
			}
			outPath := filepath.Join(tmpDir, fmt.Sprintf("case-%d-run-%d%s", idx, runIdx, ext))
			err := eng.RenderVideoWithOptions(ctx, outPath, VideoEncodeOptions{
				Options:         ro,
				HWEncoder:       hw,
				Preset:          c.Preset,
				SelectedEncoder: &selectedEnc,
			})
			_ = os.Remove(outPath)
			return time.Since(start), actualRenderer, selectedEnc, err

		default:
			return 0, "", "", fmt.Errorf("unknown benchmark encoder %q (expected frames, system, ffmpeg, or ffmpeg:<hwenc>)", c.Encoder)
		}
	}

	for w := 0; w < warmup; w++ {
		_, rName, sEnc, err := execOnce(-1 - w)
		if err != nil {
			res.Error = err.Error()
			return res
		}
		if rName != "" {
			res.RendererActual = rName
		}
		if sEnc != "" {
			res.SelectedEncoder = sEnc
		}
	}

	dursMs := make([]float64, 0, runs)
	for r := 0; r < runs; r++ {
		d, rName, sEnc, err := execOnce(r)
		if err != nil {
			res.Error = err.Error()
			return res
		}
		if rName != "" {
			res.RendererActual = rName
		}
		if sEnc != "" {
			res.SelectedEncoder = sEnc
		}
		dursMs = append(dursMs, float64(d.Microseconds())/1000.0)
	}

	res.RunsMs = dursMs
	sorted := slices.Clone(dursMs)
	slices.Sort(sorted)
	res.MinMs = sorted[0]
	mid := len(sorted) / 2
	if len(sorted)%2 == 1 {
		res.MedianMs = sorted[mid]
	} else {
		res.MedianMs = (sorted[mid-1] + sorted[mid]) / 2
	}
	var sum float64
	for _, v := range dursMs {
		sum += v
	}
	res.AvgMs = sum / float64(len(dursMs))
	if res.MedianMs > 0 {
		res.FPS = float64(frames) / (res.MedianMs / 1000.0)
	}
	return res
}
