package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

func runDoctor(args []string) error {
	return runDoctorTo(os.Stdout, args)
}

func runDoctorTo(w io.Writer, args []string) error {
	fs := flag.NewFlagSet("doctor", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	asJSON := fs.Bool("json", false, "output structured JSON report")
	fast := fs.Bool("fast", false, "skip FFmpeg hardware encoder probing")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 0 {
		return fmt.Errorf("doctor takes no positional arguments")
	}

	report := engine.RunDoctor(context.Background(), engine.DoctorOptions{
		SkipEncoderProbe: *fast,
	})
	if *asJSON {
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(report)
	}
	printDoctorReport(w, report)
	if report.Status == "error" {
		return fmt.Errorf("environment check failed")
	}
	return nil
}

func printDoctorReport(w io.Writer, r engine.DoctorReport) {
	fmt.Fprintf(w, "AnonMotion Doctor (%s)\n\n", strings.ToUpper(r.Status))

	fmt.Fprintf(w, "System:\n")
	fmt.Fprintf(w, "  OS / Arch      %s/%s\n", r.OS, r.Arch)
	fmt.Fprintf(w, "  Go Runtime     %s\n", r.GoVersion)
	fmt.Fprintf(w, "  CPUs           %d (GOMAXPROCS=%d)\n\n", r.CPUs, r.GOMAXPROCS)

	fmt.Fprintf(w, "Renderers:\n")
	autoLabel := r.Renderer.AutoName
	if autoLabel == "" {
		autoLabel = "unavailable"
	}
	if r.Renderer.AutoError != "" {
		fmt.Fprintf(w, "  Auto           [FAIL] %s\n", r.Renderer.AutoError)
	} else {
		fmt.Fprintf(w, "  Auto           [OK]   %s (probe: %.1fms)\n", autoLabel, r.Renderer.AutoProbeMs)
	}
	if r.Renderer.GPUAvailable {
		fmt.Fprintf(w, "  GPU            [OK]   %s\n", r.Renderer.GPUName)
		if r.HardwareEncoderEngines > 0 {
			fmt.Fprintf(w, "  HW Enc Engines [OK]   %d (auto -enc-workers)\n", r.HardwareEncoderEngines)
		}
	} else {
		reason := r.Renderer.GPUError
		if reason == "" {
			reason = "unavailable"
		}
		fmt.Fprintf(w, "  GPU            [WARN] %s\n", reason)
	}
	if r.Renderer.CPUAvailable {
		fmt.Fprintf(w, "  CPU            [OK]   available\n\n")
	} else {
		fmt.Fprintf(w, "  CPU            [FAIL] %s\n\n", r.Renderer.CPUError)
	}

	fmt.Fprintf(w, "External Tools:\n")
	printBinaryLine(w, "ffmpeg", r.FFmpeg)
	printBinaryLine(w, "ffprobe", r.FFprobe)
	if r.VAAPIDevice != "" {
		fmt.Fprintf(w, "  vaapi          [OK]   %s\n", r.VAAPIDevice)
	}
	fmt.Fprintln(w)

	if len(r.Encoders) > 0 {
		fmt.Fprintf(w, "FFmpeg Video Encoders:\n")
		if r.DefaultH264 != "" {
			fmt.Fprintf(w, "  Default H.264  %s\n", r.DefaultH264)
		}
		if r.DefaultHEVC != "" {
			fmt.Fprintf(w, "  Default HEVC   %s\n", r.DefaultHEVC)
		}
		for _, e := range r.Encoders {
			tag := "[--]"
			if e.Available {
				tag = "[OK]"
			}
			mark := " "
			if e.Selected {
				mark = "*"
			}
			note := ""
			if e.Note != "" {
				note = "  (" + e.Note + ")"
			}
			fmt.Fprintf(w, "  %s %-4s %-18s %-2s %s%s\n", mark, strings.ToUpper(e.Codec), e.Name, e.Kind, tag, note)
		}
		fmt.Fprintln(w)
	}

	fmt.Fprintf(w, "Disk Cache:\n")
	fmt.Fprintf(w, "  Directory      %s\n", r.Cache.RootDir)
	if r.Cache.Error != "" {
		fmt.Fprintf(w, "  Status         [WARN] %s\n", r.Cache.Error)
	} else if !r.Cache.Exists || r.Cache.Files == 0 {
		fmt.Fprintf(w, "  Usage          empty (0 B)\n")
	} else {
		fmt.Fprintf(w, "  Usage          %d files (%s)\n", r.Cache.Files, formatBytes(r.Cache.TotalBytes))
	}

	if len(r.Warnings) > 0 {
		fmt.Fprintf(w, "\nWarnings:\n")
		for _, warn := range r.Warnings {
			fmt.Fprintf(w, "  - %s\n", warn)
		}
	}
}

func printBinaryLine(w io.Writer, name string, st engine.BinaryStatus) {
	if !st.Found {
		fmt.Fprintf(w, "  %-14s [WARN] not found on PATH\n", name)
		return
	}
	if st.Version != "" {
		fmt.Fprintf(w, "  %-14s [OK]   %s (%s)\n", name, st.Path, st.Version)
	} else if st.Error != "" {
		fmt.Fprintf(w, "  %-14s [WARN] %s (%s)\n", name, st.Path, st.Error)
	} else {
		fmt.Fprintf(w, "  %-14s [OK]   %s\n", name, st.Path)
	}
}

func runClean(args []string) error {
	return runCleanTo(os.Stdout, args, engine.CleanOptions{})
}

func runCleanTo(w io.Writer, args []string, baseOpts engine.CleanOptions) error {
	fs := flag.NewFlagSet("clean", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	dryRun := fs.Bool("dry-run", false, "preview files to remove without deleting them")
	cacheOnly := fs.Bool("cache", false, "clean remote media & Google Fonts disk cache")
	tempOnly := fs.Bool("temp", false, "clean stray .anonmotion-* temporary files")
	asJSON := fs.Bool("json", false, "output structured JSON result")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 0 {
		return fmt.Errorf("clean takes no positional arguments")
	}

	opts := baseOpts
	opts.DryRun = *dryRun
	if *cacheOnly || *tempOnly {
		opts.IncludeCache = *cacheOnly
		opts.IncludeTemp = *tempOnly
	} else {
		opts.IncludeCache = true
		opts.IncludeTemp = true
	}

	res, err := engine.CleanCache(opts)
	if err != nil {
		return err
	}
	if *asJSON {
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(res)
	}

	verb := "Removed"
	if res.DryRun {
		verb = "Would remove"
	}
	for _, t := range res.Targets {
		fmt.Fprintf(w, "  %-6s %-48s %d files (%s)\n", t.Target, t.Path, t.FilesRemoved, formatBytes(t.BytesFreed))
	}
	if res.FilesRemoved == 0 {
		fmt.Fprintf(w, "Nothing to clean (0 B).\n")
	} else {
		fmt.Fprintf(w, "%s %d files, freeing %s.\n", verb, res.FilesRemoved, formatBytes(res.BytesFreed))
	}
	return nil
}

func runBenchmark(args []string) error {
	return runBenchmarkTo(os.Stdout, args)
}

func runBenchmarkTo(w io.Writer, args []string) error {
	fs := flag.NewFlagSet("benchmark", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	compID, propsRaw := bindCommonFlags(fs)
	framesFlag := fs.String("frames", "", "frame range START-END for entry file, or frame count N for synthetic benchmark (default 60)")
	width := fs.Int("width", 1920, "synthetic benchmark width (ignored when an entry file is provided)")
	height := fs.Int("height", 1080, "synthetic benchmark height (ignored when an entry file is provided)")
	runs := fs.Int("runs", 2, "timed runs per benchmark configuration")
	warmup := fs.Int("warmup", 1, "untimed warmup runs per configuration")
	renderersRaw := fs.String("renderers", "auto", "comma-separated renderers: auto, gpu, cpu")
	encodersRaw := fs.String("encoders", "", "comma-separated encoders: frames, system, ffmpeg, ffmpeg:<hwenc> (default: auto matrix)")
	workersRaw := fs.String("workers", "0", "comma-separated worker counts (0 = auto, e.g. 0 or 1,2,4,8)")
	codecRaw := fs.String("codec", "h264", "video codec: h264, hevc, prores, prores4444, vp9")
	preset := fs.String("preset", "", "software x264/x265 preset for ffmpeg software encoder")
	asJSON := fs.Bool("json", false, "output structured JSON report")

	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() > 1 {
		return fmt.Errorf("benchmark expects at most one entry script path")
	}
	entry := ""
	if fs.NArg() == 1 {
		entry = fs.Arg(0)
	}
	props, err := parsePropsJSON(*propsRaw)
	if err != nil {
		return err
	}

	cases, err := buildBenchmarkCases(*renderersRaw, *encodersRaw, *workersRaw, *codecRaw, *preset)
	if err != nil {
		return err
	}

	opts := engine.BenchmarkOptions{
		EntryPath:  entry,
		EngineOpts: engine.Options{CompositionID: *compID, Props: props},
		Width:      *width,
		Height:     *height,
		Runs:       *runs,
		Warmup:     *warmup,
		Cases:      cases,
	}

	if raw := strings.TrimSpace(*framesFlag); raw != "" {
		if entry == "" {
			n, err := strconv.Atoi(raw)
			if err != nil || n <= 0 {
				return fmt.Errorf("invalid -frames %q for synthetic benchmark: expected positive frame count", raw)
			}
			opts.From, opts.To = 0, n
		} else {
			// Load spec range bounds lazily after loading via parseFrameRange helper:
			// support START-END or single frame N directly here.
			from, to, err := parseBenchmarkEntryFrames(raw)
			if err != nil {
				return err
			}
			opts.From, opts.To = from, to
		}
	}

	if !*asJSON {
		opts.OnCaseStart = func(idx, total int, c engine.BenchmarkCase) {
			fmt.Fprintf(w, "[%d/%d] Running %s ...", idx+1, total, engine.FormatBenchmarkCaseLabel(c))
		}
		opts.OnCaseDone = func(_, _ int, r engine.BenchmarkCaseResult) {
			if r.Error != "" {
				fmt.Fprintf(w, " FAILED (%s)\n", r.Error)
			} else {
				fmt.Fprintf(w, " %.1f fps (median %.1fms)\n", r.FPS, r.MedianMs)
			}
		}
	}

	report, err := engine.RunBenchmark(context.Background(), opts)
	if err != nil {
		return err
	}
	if *asJSON {
		enc := json.NewEncoder(w)
		enc.SetIndent("", "  ")
		return enc.Encode(report)
	}
	printBenchmarkReport(w, report)
	return nil
}

func parseBenchmarkEntryFrames(raw string) (from, to int, err error) {
	if aStr, bStr, ok := strings.Cut(raw, "-"); ok {
		a, e1 := strconv.Atoi(strings.TrimSpace(aStr))
		b, e2 := strconv.Atoi(strings.TrimSpace(bStr))
		if e1 != nil || e2 != nil || a < 0 || b < a {
			return 0, 0, fmt.Errorf("invalid -frames %q: expected START-END or N", raw)
		}
		return a, b + 1, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return 0, 0, fmt.Errorf("invalid -frames %q: expected START-END or positive frame count N", raw)
	}
	return 0, n, nil
}

func buildBenchmarkCases(renderersRaw, encodersRaw, workersRaw, codecRaw, preset string) ([]engine.BenchmarkCase, error) {
	rendererTokens := splitCSV(renderersRaw)
	if len(rendererTokens) == 0 {
		rendererTokens = []string{"auto"}
	}
	renderers := make([]hk.Renderer, 0, len(rendererTokens))
	for _, tok := range rendererTokens {
		switch strings.ToLower(tok) {
		case "auto":
			renderers = append(renderers, hk.Auto)
		case "gpu":
			renderers = append(renderers, hk.GPU)
		case "cpu":
			renderers = append(renderers, hk.CPU)
		default:
			return nil, fmt.Errorf("invalid renderer %q (expected auto, gpu, cpu)", tok)
		}
	}

	encoderTokens := splitCSV(encodersRaw)
	if len(encoderTokens) == 0 {
		for _, def := range engine.DefaultBenchmarkCases() {
			encoderTokens = append(encoderTokens, def.Encoder)
		}
	}

	workerTokens := splitCSV(workersRaw)
	if len(workerTokens) == 0 {
		workerTokens = []string{"0"}
	}
	workers := make([]int, 0, len(workerTokens))
	for _, tok := range workerTokens {
		if strings.EqualFold(tok, "auto") {
			workers = append(workers, 0)
			continue
		}
		n, err := strconv.Atoi(tok)
		if err != nil || n < 0 {
			return nil, fmt.Errorf("invalid worker count %q (expected >= 0 or auto)", tok)
		}
		workers = append(workers, n)
	}

	codec := parseCodec(codecRaw)
	cases := make([]engine.BenchmarkCase, 0, len(renderers)*len(encoderTokens)*len(workers))
	for _, r := range renderers {
		for _, enc := range encoderTokens {
			for _, w := range workers {
				cases = append(cases, engine.BenchmarkCase{
					Renderer: r,
					Encoder:  strings.ToLower(enc),
					Codec:    codec,
					Workers:  w,
					Preset:   preset,
				})
			}
		}
	}
	return cases, nil
}

func splitCSV(raw string) []string {
	var out []string
	for _, part := range strings.Split(raw, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func printBenchmarkReport(w io.Writer, r engine.BenchmarkReport) {
	fmt.Fprintf(w, "\nAnonMotion Benchmark Summary\n")
	fmt.Fprintf(w, "  Composition    %s (%s)\n", r.CompositionID, r.Source)
	fmt.Fprintf(w, "  Config         %dx%d @ %.0ffps, %d frames, %d runs (+%d warmup), load %.1fms\n",
		r.Width, r.Height, r.FPS, r.Frames, r.RunsPerCase, r.WarmupRuns, r.LoadMs)
	fmt.Fprintf(w, "  Host           %s/%s, %d CPUs\n\n", r.OS, r.Arch, r.CPUs)

	fmt.Fprintf(w, "  %-8s %-14s %-18s %-7s %9s %9s %9s %9s\n",
		"RENDER", "ENCODER", "ACTUAL ENC", "WORKERS", "MIN", "MEDIAN", "AVG", "FPS")
	fmt.Fprintf(w, "  %s\n", strings.Repeat("-", 90))
	for _, c := range r.Results {
		wStr := "auto"
		if c.Workers > 0 {
			wStr = strconv.Itoa(c.Workers)
		}
		if c.Error != "" {
			fmt.Fprintf(w, "  %-8s %-14s %-18s %-7s ERROR: %s\n",
				c.Renderer, c.Encoder, c.SelectedEncoder, wStr, c.Error)
			continue
		}
		encCol := c.SelectedEncoder
		if encCol == "" {
			encCol = c.Encoder
		}
		if len(encCol) > 18 {
			encCol = encCol[:18]
		}
		fmt.Fprintf(w, "  %-8s %-14s %-18s %-7s %7.1fms %7.1fms %7.1fms %9.1f\n",
			c.Renderer, c.Encoder, encCol, wStr, c.MinMs, c.MedianMs, c.AvgMs, c.FPS)
	}
	fmt.Fprintln(w)
	if r.FastestVideoEnc != "" {
		fmt.Fprintf(w, "  Recommended video pipeline: %s\n", r.FastestVideoEnc)
	} else if r.FastestOverall != "" {
		fmt.Fprintf(w, "  Fastest configuration:      %s\n", r.FastestOverall)
	}
}

func formatBytes(n int64) string {
	const unit = 1024
	if n < unit {
		return fmt.Sprintf("%d B", n)
	}
	div, exp := int64(unit), 0
	for v := n / unit; v >= unit && exp < 4; v /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %ciB", float64(n)/float64(div), "KMGTPE"[exp])
}
