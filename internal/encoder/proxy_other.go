//go:build !linux

package encoder

import (
	"fmt"
	"os"
	"os/exec"
)

func execFFmpegProxy(realBin string, args, env []string) {
	cmd := exec.Command(realBin, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.Env = env
	if err := cmd.Run(); err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			os.Exit(ee.ExitCode())
		}
		fmt.Fprintf(os.Stderr, "anonmotion ffmpeg proxy: %v\n", err)
		os.Exit(1)
	}
	os.Exit(0)
}
