package encoder

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
)

var (
	ffmpegProxySupported atomic.Bool
	ffmpegProxyEnvMu     sync.Mutex
)

const (
	envFFmpegPrefix         = "ANONMOTION_FFMPEG_"
	envFFmpegProxy          = envFFmpegPrefix + "PROXY"
	envFFmpegBin            = envFFmpegPrefix + "BIN"
	envFFmpegPreArgs        = envFFmpegPrefix + "PRE_ARGS"
	envFFmpegVideoArgs      = envFFmpegPrefix + "VIDEO_ARGS"
	envFFmpegStripFaststart = envFFmpegPrefix + "NO_FASTSTART"
)

// InitFFmpegProxy enables zero-copy BGRA/NV12 hardware-encoder argument rewriting
// when render.Video invokes FFmpeg. Call at the very start of main().
func InitFFmpegProxy() bool {
	if os.Getenv(envFFmpegProxy) != "1" {
		ffmpegProxySupported.Store(true)
		return false
	}
	realBin := os.Getenv(envFFmpegBin)
	if realBin == "" {
		realBin = "ffmpeg"
	}
	args := rewriteFFmpegAllArgs(os.Args[1:], unmarshalEnvArgs(envFFmpegPreArgs), unmarshalEnvArgs(envFFmpegVideoArgs))
	if os.Getenv(envFFmpegStripFaststart) == "1" {
		args = stripFFmpegFaststart(args)
	}
	cleanEnv := slices.DeleteFunc(os.Environ(), func(kv string) bool {
		return strings.HasPrefix(kv, envFFmpegPrefix)
	})
	execFFmpegProxy(realBin, args, cleanEnv)
	return true
}

func unmarshalEnvArgs(key string) []string {
	var out []string
	if raw := os.Getenv(key); raw != "" {
		_ = json.Unmarshal([]byte(raw), &out)
	}
	return out
}

func withProxyEnv(ffmpegPath string, preArgs, videoArgs []string, stripFaststart bool) func() {
	preJSON, _ := json.Marshal(preArgs)
	argsJSON, _ := json.Marshal(videoArgs)
	pairs := map[string]string{
		envFFmpegProxy:     "1",
		envFFmpegBin:       ffmpegPath,
		envFFmpegPreArgs:   string(preJSON),
		envFFmpegVideoArgs: string(argsJSON),
	}
	if stripFaststart {
		pairs[envFFmpegStripFaststart] = "1"
	}
	return withTempEnv(pairs)
}

func stripFFmpegFaststart(args []string) []string {
	out := make([]string, 0, len(args))
	for i := 0; i < len(args); i++ {
		if args[i] == "-movflags" && i+1 < len(args) && args[i+1] == "+faststart" {
			i++
			continue
		}
		out = append(out, args[i])
	}
	return out
}

func rewriteFFmpegAllArgs(inArgs, preArgs, newVideoArgs []string) []string {
	args := rewriteFFmpegVideoArgs(inArgs, newVideoArgs)
	if len(preArgs) == 0 {
		return args
	}
	insertAt := max(0, slices.IndexFunc(args, func(a string) bool { return a == "-f" || a == "-i" }))
	return slices.Concat(args[:insertAt], preArgs, args[insertAt:])
}

func inputPixFmtIsNV12(inArgs []string) bool {
	for i := 0; i+1 < len(inArgs) && inArgs[i] != "-i"; i++ {
		if inArgs[i] == "-pix_fmt" && inArgs[i+1] == "nv12" {
			return true
		}
	}
	return false
}

func rewriteFFmpegVideoArgs(inArgs, newVideoArgs []string) []string {
	cvIdx := slices.Index(inArgs, "-c:v")
	if len(newVideoArgs) == 0 || cvIdx < 0 {
		return inArgs
	}
	if inputPixFmtIsNV12(inArgs) {
		adj := slices.Clone(newVideoArgs)
		for j := 0; j+1 < len(adj); j++ {
			if adj[j] == "-vf" && strings.Contains(adj[j+1], "scale_vaapi=format=nv12") {
				adj[j+1] = "format=nv12,hwupload"
			}
		}
		newVideoArgs = adj
	}
	i := cvIdx
	for i < len(inArgs) {
		switch inArgs[i] {
		case "-c:v", "-preset", "-pix_fmt", "-tag:v", "-crf", "-b:v", "-profile:v", "-row-mt":
			i += 2
			continue
		}
		break
	}
	return slices.Concat(inArgs[:cvIdx], newVideoArgs, inArgs[min(i, len(inArgs)):])
}

func withTempEnv(pairs map[string]string) func() {
	ffmpegProxyEnvMu.Lock()
	type prev struct {
		val string
		ok  bool
	}
	saved := make(map[string]prev, len(pairs))
	for k, v := range pairs {
		pv, ok := os.LookupEnv(k)
		saved[k] = prev{pv, ok}
		_ = os.Setenv(k, v)
	}
	return func() {
		for k, p := range saved {
			if p.ok {
				_ = os.Setenv(k, p.val)
			} else {
				_ = os.Unsetenv(k)
			}
		}
		ffmpegProxyEnvMu.Unlock()
	}
}
