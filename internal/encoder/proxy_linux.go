//go:build linux

package encoder

import (
	"fmt"
	"os"
	"os/exec"
	"syscall"
)

const linuxFSetPipeSz = 1031

func execFFmpegProxy(realBin string, args, env []string) {
	// Enlarge the rawvideo stdin pipe to 1 MiB (best-effort) so 1 MiB bufio
	// writes from MyGo's ffmpeg sink do not split across 16x 64 KiB pipe fills.
	_, _, _ = syscall.Syscall(syscall.SYS_FCNTL, os.Stdin.Fd(), linuxFSetPipeSz, 1<<20)

	realPath, err := exec.LookPath(realBin)
	if err != nil {
		fmt.Fprintf(os.Stderr, "anonmotion ffmpeg proxy: %v\n", err)
		os.Exit(1)
	}
	argv := append([]string{realBin}, args...)
	if err := syscall.Exec(realPath, argv, env); err != nil {
		fmt.Fprintf(os.Stderr, "anonmotion ffmpeg proxy: %v\n", err)
		os.Exit(1)
	}
}
