package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/png"
	"io"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"runtime/pprof"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/encoder"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/AnonTokyoLabs/AnonMotion/internal/player"
	"github.com/AnonTokyoLabs/AnonMotion/internal/studio"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

func main() {
	log.SetFlags(0)
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}

	cmd, args := os.Args[1], os.Args[2:]
	var err error
	switch cmd {
	case "render":
		err = runRender(args)
	case "still":
		err = runStill(args)
	case "preview", "studio":
		err = runPreview(args)
	case "list", "ls":
		err = runList(args)
	case "stdlib", "modules":
		err = runStdlib(args)
	case "init":
		err = runInit(args)
	case "doctor":
		err = runDoctor(args)
	case "benchmark", "bench":
		err = runBenchmark(args)
	case "clean":
		err = runClean(args)
	case "-h", "--help", "help":
		usage()
		return
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q\n\n", cmd)
		usage()
		os.Exit(2)
	}
	if err != nil {
		log.Fatalf("error: %v", err)
	}
}

func usage() {
	fmt.Print(`AnonMotion — Programmable video rendering engine powered by MyGo + MoeJS

Usage:
  anonmotion render  [flags] <entry.tsx>   Render composition to video (.mp4/.mov/.webm) or images (frames/%04d.png)
  anonmotion still   [flags] <entry.tsx>   Render one or more frames to PNG in a single session
  anonmotion preview [flags] <entry.tsx>   Open native Studio preview window with hot reload
  anonmotion list      <entry.tsx>           List compositions in a single file or multi-composition entry
  anonmotion stdlib  [flags] [path]        Browse & search the embedded stdlib virtual FS (types/*.d.ts & src/*.ts)
  anonmotion init      <dir>                 Scaffold an engineered multi-file AnonMotion video project
  anonmotion doctor    [flags]               Check GPU/CPU renderers, FFmpeg, hardware encoders, and disk cache
  anonmotion benchmark [flags] [entry.tsx]   Benchmark renderer/encoder/worker throughput (built-in or entry file)
  anonmotion clean     [flags]               Remove cached remote assets/fonts and stray temporary files

Common flags:
  -id ID          Select composition id from a multi-composition entry file
  -props JSON     Override composition defaultProps (e.g. '{"title":"Hello"}')

Render flags:
  -o PATH         Output path (default "out.mp4"; supports .mp4/.mov/.webm/.gif/.webp/.wav/.mp3 or frames/%04d.png)
  -frames RANGE   Optional frame range: START-END (inclusive, e.g. 60-180) or single frame N
  -codec NAME     h264, hevc, prores, prores4444, vp9
  -renderer NAME  auto, gpu, cpu (default "auto")
  -workers N      Parallel frame workers (0 = auto)
  -enc-workers N  Concurrent video encoder sessions (0 = auto-detect hardware engines, 1 = single-pass)
  -ffmpeg         Encode using async ffmpeg pipeline instead of system encoder
  -hwenc MODE     Hardware encoder for -ffmpeg: auto, nvenc, qsv, vaapi, amf, videotoolbox, none (default "auto")
  -preset NAME    Software x264/x265 preset for -ffmpeg (default "fast")

Still flags:
  -frame N        Single frame index to render (default 0)
  -frames LIST    Batch frame list/ranges in one session: e.g. "0,45,120", "0,118-122,240", or "0-240:60"
  -o PATH         Output PNG path, printf pattern (e.g. out/stills/f%04d.png), or directory (e.g. out/stills/)
  -renderer NAME  auto, gpu, cpu (default "auto")
  -workers N      Parallel render workers (0 = auto: 1 GPU session or multi-worker CPU)

Preview / Player flags:
  -frame N        Initial frame (default 0)
  -in N           Optional inFrame trim start (-1 = unset)
  -out N          Optional outFrame trim end (-1 = unset)
  -rate F         Playback rate multiplier, e.g. 0.5, 1, 2, -1 (default 1)
  -autoplay       Auto-start playback (default true)
  -loop           Loop playback within [in, out] (default true)
  -muted          Start muted
  -no-controls    Hide built-in transport controls

Doctor flags:
  -fast           Skip FFmpeg hardware encoder probing
  -json           Output structured JSON report

Benchmark flags:
  -frames RANGE   Frame range START-END (for entry) or frame count N (for built-in synthetic benchmark, default 60)
  -width N        Synthetic benchmark width (default 1920)
  -height N       Synthetic benchmark height (default 1080)
  -runs N         Timed runs per configuration (default 2)
  -warmup N       Untimed warmup runs per configuration (default 1)
  -renderers LIST Comma-separated renderers: auto, gpu, cpu (default "auto")
  -encoders LIST  Comma-separated encoders: frames, system, ffmpeg, ffmpeg:<hwenc> (default: auto matrix)
  -workers LIST   Comma-separated worker counts (0 = auto, e.g. "0" or "1,2,4,8")
  -codec NAME     h264, hevc, prores, prores4444, vp9 (default "h264")
  -preset NAME    Software x264/x265 preset when using ffmpeg software encoding
  -json           Output structured JSON report

Clean flags:
  -dry-run        Preview files and space that would be freed without deleting
  -cache          Clean only remote media & Google Fonts disk cache
  -temp           Clean only stray .anonmotion-* temporary files
  -json           Output structured JSON result

Stdlib flags (virtual FS mounted at types/ and src/):
  -ls             List files in the virtual stdlib FS (optional path: types, src, src/effects)
  -search QUERY   Search lines across virtual stdlib files (default scope: types/; pass src or . as path)
  -lines RANGE    Slice 1-based line range when reading a file (e.g. 1-60 or 40-)
`)
}

func bindCommonFlags(fs *flag.FlagSet) (compID, propsRaw *string) {
	return fs.String("id", "", "composition id when loading a multi-composition entry"),
		fs.String("props", "", "JSON object overriding defaultProps")
}

func parseEntryAndOpts(fs *flag.FlagSet, args []string, compID, propsRaw *string) (string, engine.Options, error) {
	if err := fs.Parse(args); err != nil {
		return "", engine.Options{}, err
	}
	if fs.NArg() != 1 {
		return "", engine.Options{}, fmt.Errorf("%s expects exactly one entry script path", fs.Name())
	}
	props, err := parsePropsJSON(*propsRaw)
	if err != nil {
		return "", engine.Options{}, err
	}
	return fs.Arg(0), engine.Options{CompositionID: *compID, Props: props}, nil
}

func ensureParentDir(path string) error {
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		return os.MkdirAll(dir, 0o755)
	}
	return nil
}

func runStdlib(args []string) error {
	return runStdlibTo(os.Stdout, args)
}

func runStdlibTo(w io.Writer, args []string) error {
	fsFlags := flag.NewFlagSet("stdlib", flag.ContinueOnError)
	fsFlags.SetOutput(w)
	listMode := fsFlags.Bool("ls", false, "list files in the virtual stdlib FS")
	searchQuery := fsFlags.String("search", "", "search lines across virtual stdlib files")
	lineRange := fsFlags.String("lines", "", "1-based line range to display when reading a file (e.g. 1-60)")
	if err := fsFlags.Parse(args); err != nil {
		return err
	}

	var vfs stdlibVFS

	if q := strings.TrimSpace(*searchQuery); q != "" {
		scope := ""
		if fsFlags.NArg() > 1 {
			return fmt.Errorf("stdlib -search accepts at most one path scope")
		}
		if fsFlags.NArg() == 1 {
			scope = fsFlags.Arg(0)
		}
		hits, err := vfsSearch(vfs, q, scope)
		if err != nil {
			return err
		}
		if len(hits) == 0 {
			fmt.Fprintf(w, "No stdlib matches for %q.\n", q)
			return nil
		}
		for _, h := range hits {
			fmt.Fprintf(w, "%s:%d: %s\n", h.Path, h.Line, h.Text)
		}
		return nil
	}

	if *listMode || fsFlags.NArg() == 0 {
		target := "."
		if fsFlags.NArg() > 1 {
			return fmt.Errorf("stdlib -ls accepts at most one path")
		}
		if fsFlags.NArg() == 1 {
			target = fsFlags.Arg(0)
		}
		entries, err := vfsList(vfs, target)
		if err != nil {
			return err
		}
		for _, e := range entries {
			fmt.Fprintf(w, "%-28s %4d lines  %8s\n", e.Path, e.Lines, formatBytes(int64(e.Bytes)))
		}
		return nil
	}

	if fsFlags.NArg() > 1 {
		return fmt.Errorf("stdlib accepts at most one virtual path or module name")
	}

	resolved, content, isDir, err := vfsResolveAndRead(vfs, fsFlags.Arg(0))
	if err != nil {
		return err
	}
	if isDir {
		entries, err := vfsList(vfs, resolved)
		if err != nil {
			return err
		}
		for _, e := range entries {
			fmt.Fprintf(w, "%-28s %4d lines  %8s\n", e.Path, e.Lines, formatBytes(int64(e.Bytes)))
		}
		return nil
	}
	if strings.TrimSpace(*lineRange) != "" {
		sliced, err := sliceLines(content, *lineRange)
		if err != nil {
			return err
		}
		fmt.Fprint(w, sliced)
		return nil
	}
	fmt.Fprint(w, content)
	if !strings.HasSuffix(content, "\n") {
		fmt.Fprintln(w)
	}
	return nil
}

func runList(args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("list expects exactly one entry script path")
	}
	specs, err := engine.ListCompositions(args[0])
	if err != nil {
		return err
	}
	for i, s := range specs {
		fmt.Printf("%2d. %-24s %4dx%-4d  %2.0ffps  %3d frames (%.2fs)\n",
			i+1, s.ID, s.Width, s.Height, s.FPS, s.Frames, float64(s.Frames)/max(s.FPS, 1))
	}
	return nil
}

func parseRawFormat(s string) (hk.RawFormat, error) {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "rgb", "rgb24":
		return hk.RawRGB24, nil
	case "rgba", "rgba32":
		return hk.RawRGBA, nil
	case "bgra", "bgra32":
		return hk.RawBGRA, nil
	default:
		return 0, fmt.Errorf("unknown -raw format %q (expected rgb24, rgba, or bgra)", s)
	}
}

func runRender(args []string) error {
	fs := flag.NewFlagSet("render", flag.ExitOnError)
	compID, propsRaw := bindCommonFlags(fs)
	out := fs.String("o", "out.mp4", "output file (.mp4/.mov/.webm/.gif/.webp/.wav/.mp3, image pattern frames/%04d.png, or - with -raw)")
	framesRange := fs.String("frames", "", "optional frame range START-END (inclusive, e.g. 60-180) or single frame N")
	rawFmt := fs.String("raw", "", "stream raw pixel frames without container/image encoding: rgb24, rgba, bgra (use -o - for stdout)")
	codec := fs.String("codec", "", "video codec: h264, hevc, prores, prores4444, vp9")
	renderer := fs.String("renderer", "auto", "renderer: auto, gpu, cpu")
	workers := fs.Int("workers", 0, "parallel workers (0 = auto)")
	encWorkers := fs.Int("enc-workers", 0, "concurrent video encoder sessions (0 = auto-detect hardware engines, 1 = single-pass, >1 = chunked)")
	useFFmpeg := fs.Bool("ffmpeg", false, "encode using async ffmpeg pipeline")
	hwenc := fs.String("hwenc", "auto", "hardware encoder when using -ffmpeg: auto, nvenc, qsv, vaapi, amf, videotoolbox, none")
	preset := fs.String("preset", "", "software x264/x265 preset when using -ffmpeg (default fast)")
	cpuProf := fs.String("cpuprofile", "", "write CPU profile to file")

	entry, engOpts, err := parseEntryAndOpts(fs, args, compID, propsRaw)
	if err != nil {
		return err
	}
	stopProf, err := startCPUProfile(*cpuProf)
	if err != nil {
		return err
	}
	defer stopProf()

	var pixFmt hk.RawFormat
	isRaw := strings.TrimSpace(*rawFmt) != ""
	if isRaw {
		pixFmt, err = parseRawFormat(*rawFmt)
		if err != nil {
			return err
		}
	} else if *out == "-" {
		return fmt.Errorf("-o - requires -raw (rgb24, rgba, or bgra)")
	}

	logOut := io.Writer(os.Stdout)
	if *out == "-" {
		logOut = os.Stderr
	}

	loadStart := time.Now()
	eng, err := engine.LoadFile(entry, engOpts)
	if err != nil {
		return err
	}
	loadDur := time.Since(loadStart)
	comp, spec := eng.Composition(), eng.Spec()

	fromFrame, toFrame, err := parseFrameRange(*framesRange, spec.Frames)
	if err != nil {
		return err
	}
	ro := hk.Options{
		Renderer: parseRenderer(*renderer), Codec: parseCodec(*codec),
		Workers: *workers, From: fromFrame, To: toFrame,
		Progress: func(p hk.Progress) {
			if p.Done%max(int(spec.FPS/2), 1) == 0 || p.Done == p.Frames {
				rate := 0.0
				if p.Elapsed > 0 {
					rate = float64(p.Done) / p.Elapsed.Seconds()
				}
				fmt.Fprintf(logOut, "\r[%s] %d/%d frames (%.1f fps)", p.Renderer, p.Done, p.Frames, rate)
			}
		},
	}
	hwencSet := false
	fs.Visit(func(f *flag.Flag) {
		if f.Name == "hwenc" || f.Name == "preset" {
			hwencSet = true
		}
	})
	if *useFFmpeg || hwencSet {
		ro.Encoder = hk.FFmpeg
	}
	if *out != "-" {
		if err := ensureParentDir(*out); err != nil {
			return err
		}
	}

	var selectedEnc string
	start := time.Now()
	if isRaw {
		if eng.HasStatefulUI() {
			ro.Workers = 1
		}
		var rawDest io.Writer = os.Stdout
		var rawFile *os.File
		if *out != "-" {
			rawFile, err = os.Create(*out)
			if err != nil {
				return err
			}
			rawDest = rawFile
		}
		err = hk.Raw(context.Background(), comp, rawDest, pixFmt, ro)
		if rawFile != nil {
			if cerr := rawFile.Close(); err == nil {
				err = cerr
			}
		}
	} else if strings.Contains(*out, "%") {
		if eng.HasStatefulUI() {
			ro.Workers = 1
		}
		err = hk.Images(context.Background(), comp, *out, ro)
	} else {
		err = eng.RenderVideoWithOptions(context.Background(), *out, encoder.Options{
			Options: ro, EncWorkers: *encWorkers, HWEncoder: *hwenc, Preset: *preset, SelectedEncoder: &selectedEnc,
		})
	}
	fmt.Fprintln(logOut)
	if err != nil {
		return err
	}
	if jsErr := eng.Err(); jsErr != nil {
		return fmt.Errorf("JS error during render: %w", jsErr)
	}
	target := *out
	if target != "-" {
		if abs, aerr := filepath.Abs(*out); aerr == nil {
			target = abs
		}
	} else {
		target = "stdout (" + strings.ToLower(strings.TrimSpace(*rawFmt)) + ")"
	}
	encInfo := ""
	if selectedEnc != "" {
		encInfo = ", encoder: " + selectedEnc
	}
	renderedCount := toFrame - fromFrame
	if renderedCount <= 0 {
		renderedCount = spec.Frames
	}
	fmt.Fprintf(logOut, "Rendered %s (%s: %dx%d, %d frames @ %.0ffps%s) in %v (load/setup: %v)\n",
		target, spec.ID, spec.Width, spec.Height, renderedCount, spec.FPS, encInfo,
		time.Since(start).Round(time.Millisecond), loadDur.Round(time.Millisecond))
	return nil
}

func runStill(args []string) error {
	return runStillTo(os.Stdout, args)
}

func runStillTo(w io.Writer, args []string) error {
	fs := flag.NewFlagSet("still", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	compID, propsRaw := bindCommonFlags(fs)
	frameIdx := fs.Int("frame", 0, "single frame index to render")
	framesRaw := fs.String("frames", "", "batch frame list/ranges (e.g. 0,45,120 or 0,118-122,240 or 0-240:60)")
	out := fs.String("o", "still.png", "output PNG path, printf pattern (f%04d.png), or directory")
	renderer := fs.String("renderer", "auto", "renderer: auto, gpu, cpu")
	workers := fs.Int("workers", 0, "parallel render workers (0 = auto)")
	cpuProf := fs.String("cpuprofile", "", "write CPU profile to file")

	entry, engOpts, err := parseEntryAndOpts(fs, args, compID, propsRaw)
	if err != nil {
		return err
	}
	stopProf, err := startCPUProfile(*cpuProf)
	if err != nil {
		return err
	}
	defer stopProf()
	var frameSet, framesSet, outSet bool
	fs.Visit(func(f *flag.Flag) {
		switch f.Name {
		case "frame":
			frameSet = true
		case "frames":
			framesSet = true
		case "o":
			outSet = true
		}
	})
	if frameSet && framesSet {
		return fmt.Errorf("cannot specify both -frame and -frames")
	}

	loadStart := time.Now()
	eng, err := engine.LoadFile(entry, engOpts)
	if err != nil {
		return err
	}
	loadDur := time.Since(loadStart)
	spec := eng.Spec()

	var frames []int
	if framesSet {
		frames, err = parseStillFrames(*framesRaw, spec.Frames)
		if err != nil {
			return err
		}
	} else {
		if *frameIdx < 0 || *frameIdx >= spec.Frames {
			return fmt.Errorf("invalid -frame %d: out of range [0, %d)", *frameIdx, spec.Frames)
		}
		frames = []int{*frameIdx}
	}

	outPaths, err := resolveStillOutputPaths(*out, outSet, frames)
	if err != nil {
		return err
	}
	pathByFrame := make(map[int]string, len(frames))
	for i, f := range frames {
		pathByFrame[f] = outPaths[i]
		if err := ensureParentDir(outPaths[i]); err != nil {
			return err
		}
	}

	start := time.Now()
	if err := renderFramesToPNGs(context.Background(), eng, frames, hk.Options{
		Renderer: parseRenderer(*renderer),
		Workers:  *workers,
	}, func(f int) string { return pathByFrame[f] }); err != nil {
		return err
	}

	renderDur := time.Since(start)
	for i, f := range frames {
		abs, _ := filepath.Abs(outPaths[i])
		fmt.Fprintf(w, "Rendered %s frame %d -> %s (%dx%d)\n", spec.ID, f, abs, spec.Width, spec.Height)
	}
	if len(frames) > 1 {
		fmt.Fprintf(w, "Rendered %d stills (%s: %dx%d) in %v (load/setup: %v)\n",
			len(frames), spec.ID, spec.Width, spec.Height,
			renderDur.Round(time.Millisecond), loadDur.Round(time.Millisecond))
	}
	return nil
}

func startCPUProfile(path string) (func(), error) {
	if path == "" {
		return func() {}, nil
	}
	pf, err := os.Create(path)
	if err != nil {
		return nil, err
	}
	if err := pprof.StartCPUProfile(pf); err != nil {
		pf.Close()
		return nil, err
	}
	return func() { pprof.StopCPUProfile(); pf.Close() }, nil
}

func renderFramesToPNGs(
	ctx context.Context,
	eng *engine.Engine,
	frames []int,
	opts hk.Options,
	pathFor func(frame int) string,
) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	type pngJob struct {
		path string
		img  *image.RGBA
	}
	encWorkers := 1
	if len(frames) > 1 {
		encWorkers = min(len(frames), max(1, runtime.GOMAXPROCS(0)))
	}
	jobs := make(chan pngJob, encWorkers)
	var (
		encWG    sync.WaitGroup
		encErrMu sync.Mutex
		encErr   error
	)
	recordEncErr := func(e error) {
		if e == nil {
			return
		}
		encErrMu.Lock()
		if encErr == nil {
			encErr = e
			cancel()
		}
		encErrMu.Unlock()
	}
	for range encWorkers {
		encWG.Go(func() {
			enc := png.Encoder{CompressionLevel: png.BestSpeed}
			for job := range jobs {
				if err := writePNGWithEncoder(&enc, job.path, job.img); err != nil {
					recordEncErr(err)
				}
			}
		})
	}

	renderErr := eng.RenderStills(ctx, frames, opts, func(frame int, img *image.RGBA) error {
		select {
		case jobs <- pngJob{path: pathFor(frame), img: img}:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	})
	close(jobs)
	encWG.Wait()
	if encErr != nil {
		return encErr
	}
	return renderErr
}

func writePNGWithEncoder(enc *png.Encoder, path string, img *image.RGBA) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	encodeErr := enc.Encode(f, img)
	closeErr := f.Close()
	if encodeErr != nil {
		return encodeErr
	}
	return closeErr
}

func parseStillFrames(raw string, totalFrames int) ([]int, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, fmt.Errorf("invalid -frames %q: empty frame list", raw)
	}
	if totalFrames <= 0 {
		return nil, fmt.Errorf("composition has no frames (%d)", totalFrames)
	}
	parts := strings.Split(raw, ",")
	seen := make(map[int]struct{}, len(parts))
	out := make([]int, 0, len(parts))
	addFrame := func(n int) {
		if _, ok := seen[n]; ok {
			return
		}
		seen[n] = struct{}{}
		out = append(out, n)
	}

	for _, part := range parts {
		tok := strings.TrimSpace(part)
		if tok == "" {
			return nil, fmt.Errorf("invalid -frames %q: empty item", raw)
		}
		step := 1
		rangePart := tok
		if left, stepStr, hasStep := strings.Cut(tok, ":"); hasStep {
			s, err := strconv.Atoi(strings.TrimSpace(stepStr))
			if err != nil || s <= 0 {
				return nil, fmt.Errorf("invalid -frames %q: step %q must be a positive integer", raw, stepStr)
			}
			step = s
			rangePart = strings.TrimSpace(left)
			if !strings.Contains(rangePart, "-") {
				return nil, fmt.Errorf("invalid -frames %q: step syntax requires START-END:STEP", raw)
			}
		}
		if aStr, bStr, isRange := strings.Cut(rangePart, "-"); isRange {
			a, e1 := strconv.Atoi(strings.TrimSpace(aStr))
			b, e2 := strconv.Atoi(strings.TrimSpace(bStr))
			if e1 != nil || e2 != nil {
				return nil, fmt.Errorf("invalid -frames %q: bad range %q", raw, tok)
			}
			if a < 0 || b < 0 || a > b || b >= totalFrames {
				return nil, fmt.Errorf("invalid -frames %q: range %d-%d out of bounds [0, %d)", raw, a, b, totalFrames)
			}
			for n := a; n <= b; n += step {
				addFrame(n)
			}
			continue
		}
		n, err := strconv.Atoi(rangePart)
		if err != nil {
			return nil, fmt.Errorf("invalid -frames %q: bad frame index %q", raw, tok)
		}
		if n < 0 || n >= totalFrames {
			return nil, fmt.Errorf("invalid -frames %q: frame %d out of range [0, %d)", raw, n, totalFrames)
		}
		addFrame(n)
	}
	return out, nil
}

func hasPrintfVerb(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] != '%' {
			continue
		}
		if i+1 < len(s) && s[i+1] == '%' {
			i++
			continue
		}
		return true
	}
	return false
}

func formatStillPattern(pattern string, frame int) (string, error) {
	formatted := fmt.Sprintf(pattern, frame)
	if strings.Contains(formatted, "%!") {
		return "", fmt.Errorf("invalid -o pattern %q: expected a single integer format verb like %%d or %%04d", pattern)
	}
	return formatted, nil
}

func isDirOutSpec(p string) bool {
	if p == "" {
		return false
	}
	if strings.HasSuffix(p, "/") || strings.HasSuffix(p, `\`) {
		return true
	}
	info, err := os.Stat(p)
	return err == nil && info.IsDir()
}

func resolveStillOutputPaths(outSpec string, outExplicit bool, frames []int) ([]string, error) {
	if len(frames) == 0 {
		return nil, nil
	}
	if len(frames) == 1 {
		if hasPrintfVerb(outSpec) {
			p, err := formatStillPattern(outSpec, frames[0])
			if err != nil {
				return nil, err
			}
			return []string{p}, nil
		}
		if isDirOutSpec(outSpec) {
			return []string{filepath.Join(outSpec, fmt.Sprintf("f%04d.png", frames[0]))}, nil
		}
		return []string{outSpec}, nil
	}

	pattern := outSpec
	if !outExplicit {
		pattern = "still_f%04d.png"
	} else if !hasPrintfVerb(outSpec) {
		if isDirOutSpec(outSpec) || filepath.Ext(outSpec) == "" {
			pattern = filepath.Join(outSpec, "f%04d.png")
		} else {
			ext := filepath.Ext(outSpec)
			base := strings.TrimSuffix(outSpec, ext)
			pattern = base + "_f%04d" + ext
		}
	}

	paths := make([]string, len(frames))
	seen := make(map[string]struct{}, len(frames))
	for i, f := range frames {
		p, err := formatStillPattern(pattern, f)
		if err != nil {
			return nil, err
		}
		clean := filepath.Clean(p)
		if _, dup := seen[clean]; dup {
			return nil, fmt.Errorf("invalid -o pattern %q: multiple frames resolve to %q", outSpec, clean)
		}
		seen[clean] = struct{}{}
		paths[i] = p
	}
	return paths, nil
}

func runPreview(args []string) error {
	fs := flag.NewFlagSet("preview", flag.ExitOnError)
	compID, propsRaw := bindCommonFlags(fs)
	initFrame := fs.Int("frame", 0, "initial frame on mount")
	inFrame := fs.Int("in", -1, "optional inFrame trim start (-1 = unset)")
	outFrame := fs.Int("out", -1, "optional outFrame trim end (-1 = unset)")
	rate := fs.Float64("rate", 1.0, "playback rate (-10..10, non-zero)")
	autoPlay := fs.Bool("autoplay", true, "auto-start playback on open")
	loop := fs.Bool("loop", true, "loop playback")
	muted := fs.Bool("muted", false, "start muted")
	noControls := fs.Bool("no-controls", false, "hide transport controls")

	entry, engOpts, err := parseEntryAndOpts(fs, args, compID, propsRaw)
	if err != nil {
		return err
	}
	pOpts := studio.DefaultPlayerOptions()
	pOpts.InitialFrame, pOpts.PlaybackRate = *initFrame, *rate
	pOpts.AutoPlay, pOpts.Loop, pOpts.InitiallyMuted, pOpts.Controls = *autoPlay, *loop, *muted, !*noControls
	if *inFrame >= 0 {
		pOpts.InFrame = player.Int(*inFrame)
	}
	if *outFrame >= 0 {
		pOpts.OutFrame = player.Int(*outFrame)
	}
	return studio.RunWithOptions(entry, studio.Options{Engine: engOpts, Player: pOpts})
}

func runInit(args []string) error {
	dir := "."
	if len(args) > 0 {
		dir = args[0]
	}
	files := map[string]string{
		"src/theme.ts": `export const theme = {
  bg: "#0b1120",
  surface: "#111827",
  text: "#f8fafc",
  muted: "#94a3b8",
  accent: "#22d3ee",
};
`,
		"src/cues.json": `{
  "fps": 30,
  "durationInFrames": 150,
  "introDuration": 75,
  "outroOverlap": -15,
  "outroDuration": 90
}
`,
		"src/audio.ts": `import type { AssetsLoader } from "anonmotion";
import cues from "./cues.json";

export function buildSoundtrack(assets: AssetsLoader) {
  return assets.track(cues.durationInFrames / cues.fps, (t) => {
    t.chord(0, [261.63, 329.63, 392.0], { wave: "sine", duration: 2.2, gain: 0.16 });
    t.pop(0.15, 580, 0.25);
    t.whoosh(2.0, 0.35, 0.2);
    t.sparkle(2.5, 0.2);
  });
}
`,
		"src/scenes/Intro.tsx": `import { Column, Easing, Text, interpolate, spring, useFrame } from "anonmotion";
import { glow } from "@anonmotion/effects";
import { theme } from "../theme";

export function Intro({ title }: { title: string }) {
  const f = useFrame();
  const s = spring({ preset: "bouncy" });
  const subAlpha = interpolate(f.exact, [10, 24], [0, 1], { easing: Easing.out(Easing.cubic) });
  return (
    <Column fill align="center" justify="center" gap={12}>
      <Text
        fontSize={84}
        bold
        color={theme.text}
        scale={0.7 + 0.3 * s}
        effects={[glow({ radius: 14, intensity: 0.4, threshold: 0.5, color: theme.accent })]}
      >
        {title}
      </Text>
      <Text fontSize={24} color={theme.muted} opacity={subAlpha}>
        Modular AnonMotion Film
      </Text>
    </Column>
  );
}
`,
		"src/index.tsx": `import { AbsoluteFill, Column, Composition, Text, audio, interpolate, useAssets, useFrame, type SoundHandle } from "anonmotion";
import { TransitionSeries, linearTiming, fade } from "@anonmotion/transitions";
import { vignette } from "@anonmotion/effects";
import { theme } from "./theme";
import cues from "./cues.json";
import { buildSoundtrack } from "./audio";
import { Intro } from "./scenes/Intro";

function Outro() {
  const f = useFrame();
  return (
    <Column fill align="center" justify="center" opacity={interpolate(f.exact, [0, 15], [0, 1])}>
      <Text fontSize={54} bold color={theme.accent}>Ready to Render</Text>
    </Column>
  );
}

export function MyFilm(props: { title: string }) {
  const res = useAssets<{ bgm: SoundHandle }>();
  audio(res.bgm, { volume: 0.9 });
  return (
    <AbsoluteFill effects={[vignette({ amount: 0.3, radius: 0.55, softness: 0.6 })]}>
      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={cues.introDuration}>
          <Intro title={props.title} />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: Math.abs(cues.outroOverlap) })}
        />
        <TransitionSeries.Sequence durationInFrames={cues.outroDuration}>
          <Outro />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="my-film"
    component={MyFilm}
    width={1920}
    height={1080}
    fps={cues.fps}
    durationInFrames={cues.durationInFrames}
    scale={2}
    dark
    background={theme.bg}
    defaultProps={{ title: "Hello AnonMotion" }}
    setup={(assets) => ({ bgm: buildSoundtrack(assets) })}
  />
);
`,
	}
	for rel, content := range files {
		full := filepath.Join(dir, filepath.FromSlash(rel))
		if err := ensureParentDir(full); err != nil {
			return err
		}
		if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
			return err
		}
	}
	abs, _ := filepath.Abs(dir)
	fmt.Printf("Scaffolded modular AnonMotion project in %s\n", abs)
	return nil
}

func parseFrameRange(raw string, totalFrames int) (from, to int, err error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0, totalFrames, nil
	}
	if aStr, bStr, ok := strings.Cut(raw, "-"); ok {
		a, e1 := strconv.Atoi(strings.TrimSpace(aStr))
		b, e2 := strconv.Atoi(strings.TrimSpace(bStr))
		if e1 != nil || e2 != nil {
			return 0, 0, fmt.Errorf("invalid -frames %q: expected START-END or N", raw)
		}
		a, b = max(0, a), min(b, totalFrames-1)
		if a > b {
			return 0, 0, fmt.Errorf("invalid -frames %q: start %d > end %d (total %d)", raw, a, b, totalFrames)
		}
		return a, b + 1, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return 0, 0, fmt.Errorf("invalid -frames %q: expected START-END or N", raw)
	}
	if n < 0 || n >= totalFrames {
		return 0, 0, fmt.Errorf("invalid -frames %q: out of range [0, %d)", raw, totalFrames)
	}
	return n, n + 1, nil
}

func parsePropsJSON(raw string) (map[string]any, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return nil, fmt.Errorf("parse -props JSON: %w", err)
	}
	return m, nil
}

var rendererMap = map[string]hk.Renderer{"gpu": hk.GPU, "cpu": hk.CPU}
var codecMap = map[string]hk.Codec{
	"h264": hk.H264, "hevc": hk.HEVC, "h265": hk.HEVC,
	"prores": hk.ProRes, "prores4444": hk.ProRes4444, "vp9": hk.VP9,
}

func parseRenderer(s string) hk.Renderer {
	if r, ok := rendererMap[strings.ToLower(s)]; ok {
		return r
	}
	return hk.Auto
}

func parseCodec(s string) hk.Codec {
	if c, ok := codecMap[strings.ToLower(s)]; ok {
		return c
	}
	return hk.DefaultCodec
}
