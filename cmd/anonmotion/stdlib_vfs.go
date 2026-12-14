package main

import (
	"fmt"
	"io"
	"io/fs"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/stdlib"
	"github.com/AnonTokyoLabs/AnonMotion/types"
)

// stdlibVFS mounts the embedded TypeScript declarations under "types/"
// and embedded standard library source files under "src/" as a read-only io/fs.FS.
type stdlibVFS struct{}

var (
	_ fs.FS         = stdlibVFS{}
	_ fs.ReadDirFS  = stdlibVFS{}
	_ fs.ReadFileFS = stdlibVFS{}
)

func cleanVFSPath(p string) string {
	p = strings.TrimSpace(strings.ReplaceAll(p, "\\", "/"))
	if p == "" || p == "/" || p == "." {
		return "."
	}
	p = strings.TrimPrefix(path.Clean("/"+p), "/")
	if p == "" {
		return "."
	}
	return p
}

func (v stdlibVFS) splitMount(name string) (mount string, subFS fs.FS, inner string, ok bool) {
	p := cleanVFSPath(name)
	switch {
	case p == "types":
		return "types", types.FS, ".", true
	case strings.HasPrefix(p, "types/"):
		return "types", types.FS, strings.TrimPrefix(p, "types/"), true
	case p == "src":
		return "src", stdlib.FS, ".", true
	case strings.HasPrefix(p, "src/"):
		return "src", stdlib.FS, strings.TrimPrefix(p, "src/"), true
	default:
		return "", nil, "", false
	}
}

func (v stdlibVFS) Open(name string) (fs.File, error) {
	p := cleanVFSPath(name)
	if p == "." {
		return &vfsRootDir{entries: v.rootEntries()}, nil
	}
	_, subFS, inner, ok := v.splitMount(p)
	if !ok {
		return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
	}
	return subFS.Open(inner)
}

func (v stdlibVFS) ReadDir(name string) ([]fs.DirEntry, error) {
	p := cleanVFSPath(name)
	if p == "." {
		return v.rootEntries(), nil
	}
	mount, subFS, inner, ok := v.splitMount(p)
	if !ok {
		return nil, &fs.PathError{Op: "readdir", Path: name, Err: fs.ErrNotExist}
	}
	raw, err := fs.ReadDir(subFS, inner)
	if err != nil {
		return nil, err
	}
	var out []fs.DirEntry
	for _, e := range raw {
		if mount == "types" && !e.IsDir() && !strings.HasSuffix(e.Name(), ".d.ts") {
			continue
		}
		if mount == "src" && !e.IsDir() && !strings.HasSuffix(e.Name(), ".ts") {
			continue
		}
		out = append(out, e)
	}
	return out, nil
}

func (v stdlibVFS) ReadFile(name string) ([]byte, error) {
	p := cleanVFSPath(name)
	_, subFS, inner, ok := v.splitMount(p)
	if !ok || inner == "." {
		return nil, &fs.PathError{Op: "readfile", Path: name, Err: fs.ErrNotExist}
	}
	return fs.ReadFile(subFS, inner)
}

func (v stdlibVFS) rootEntries() []fs.DirEntry {
	return []fs.DirEntry{
		vfsStaticDirEntry("types"),
		vfsStaticDirEntry("src"),
	}
}

type vfsStaticDirEntry string

func (d vfsStaticDirEntry) Name() string               { return string(d) }
func (d vfsStaticDirEntry) IsDir() bool                { return true }
func (d vfsStaticDirEntry) Type() fs.FileMode          { return fs.ModeDir }
func (d vfsStaticDirEntry) Info() (fs.FileInfo, error) { return vfsDirInfo(d), nil }

type vfsDirInfo string

func (d vfsDirInfo) Name() string       { return string(d) }
func (d vfsDirInfo) Size() int64        { return 0 }
func (d vfsDirInfo) Mode() fs.FileMode  { return fs.ModeDir | 0o555 }
func (d vfsDirInfo) ModTime() time.Time { return time.Time{} }
func (d vfsDirInfo) IsDir() bool        { return true }
func (d vfsDirInfo) Sys() any           { return nil }

type vfsRootDir struct {
	entries []fs.DirEntry
	offset  int
}

func (d *vfsRootDir) Stat() (fs.FileInfo, error) { return vfsDirInfo("."), nil }
func (d *vfsRootDir) Read([]byte) (int, error)   { return 0, io.EOF }
func (d *vfsRootDir) Close() error               { return nil }
func (d *vfsRootDir) ReadDir(n int) ([]fs.DirEntry, error) {
	if n <= 0 {
		out := d.entries[d.offset:]
		d.offset = len(d.entries)
		return out, nil
	}
	if d.offset >= len(d.entries) {
		return nil, io.EOF
	}
	end := min(d.offset+n, len(d.entries))
	out := d.entries[d.offset:end]
	d.offset = end
	return out, nil
}

type vfsEntry struct {
	Path  string
	Lines int
	Bytes int
}

type vfsSearchHit struct {
	Path string
	Line int
	Text string
}

func vfsList(vfs stdlibVFS, target string) ([]vfsEntry, error) {
	root := cleanVFSPath(target)
	if _, err := fs.Stat(vfs, root); err != nil {
		return nil, fmt.Errorf("stdlib path not found: %q (run `anonmotion stdlib -ls` to list files)", target)
	}
	var entries []vfsEntry
	err := fs.WalkDir(vfs, root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		raw, err := vfs.ReadFile(p)
		if err != nil {
			return err
		}
		text := strings.ReplaceAll(string(raw), "\r\n", "\n")
		lines := strings.Count(text, "\n")
		if len(text) > 0 && !strings.HasSuffix(text, "\n") {
			lines++
		}
		entries = append(entries, vfsEntry{Path: p, Lines: lines, Bytes: len(raw)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	// Show types/ before src/, then alphabetical.
	slices.SortFunc(entries, func(a, b vfsEntry) int {
		aTypes := strings.HasPrefix(a.Path, "types/")
		bTypes := strings.HasPrefix(b.Path, "types/")
		if aTypes != bTypes {
			if aTypes {
				return -1
			}
			return 1
		}
		return strings.Compare(a.Path, b.Path)
	})
	return entries, nil
}

func vfsSearch(vfs stdlibVFS, query, scope string) ([]vfsSearchHit, error) {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return nil, nil
	}
	root := cleanVFSPath(scope)
	if scope == "" {
		root = "types"
	}
	entries, err := vfsList(vfs, root)
	if err != nil {
		return nil, err
	}
	var hits []vfsSearchHit
	for _, e := range entries {
		raw, err := vfs.ReadFile(e.Path)
		if err != nil {
			return nil, err
		}
		lines := strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n")
		for i, line := range lines {
			if strings.Contains(strings.ToLower(line), q) {
				hits = append(hits, vfsSearchHit{
					Path: e.Path,
					Line: i + 1,
					Text: strings.TrimSpace(line),
				})
			}
		}
	}
	return hits, nil
}

func vfsResolveAndRead(vfs stdlibVFS, target string) (resolved string, content string, isDir bool, err error) {
	p := cleanVFSPath(target)
	if info, statErr := fs.Stat(vfs, p); statErr == nil {
		if info.IsDir() {
			return p, "", true, nil
		}
		raw, readErr := vfs.ReadFile(p)
		if readErr != nil {
			return "", "", false, readErr
		}
		return p, strings.ReplaceAll(string(raw), "\r\n", "\n"), false, nil
	}
	// Bare filename shortcuts: "effects.d.ts" -> "types/effects.d.ts", "easing.ts" -> "src/easing.ts"
	for _, prefix := range []string{"types/", "src/"} {
		cand := prefix + p
		if info, statErr := fs.Stat(vfs, cand); statErr == nil && !info.IsDir() {
			raw, readErr := vfs.ReadFile(cand)
			if readErr != nil {
				return "", "", false, readErr
			}
			return cand, strings.ReplaceAll(string(raw), "\r\n", "\n"), false, nil
		}
	}
	// Module name fallback: "anonmotion", "effects", "@anonmotion/three", "transitions", "layout-utils"
	if canonical, decl, declErr := types.Declaration(target); declErr == nil {
		return canonical, decl, false, nil
	}
	return "", "", false, fmt.Errorf("stdlib path or module not found: %q (run `anonmotion stdlib -ls` to list files)", target)
}

func sliceLines(content, spec string) (string, error) {
	spec = strings.TrimSpace(spec)
	if spec == "" {
		return content, nil
	}
	lines := strings.Split(strings.TrimSuffix(content, "\n"), "\n")
	total := len(lines)
	if total == 0 {
		return "", nil
	}
	start, end := 1, total
	if aStr, bStr, ok := strings.Cut(spec, "-"); ok {
		if aStr = strings.TrimSpace(aStr); aStr != "" {
			n, err := strconv.Atoi(aStr)
			if err != nil || n < 1 {
				return "", fmt.Errorf("invalid -lines %q: expected START-END or N", spec)
			}
			start = n
		}
		if bStr = strings.TrimSpace(bStr); bStr != "" {
			n, err := strconv.Atoi(bStr)
			if err != nil || n < 1 {
				return "", fmt.Errorf("invalid -lines %q: expected START-END or N", spec)
			}
			end = n
		}
	} else {
		n, err := strconv.Atoi(spec)
		if err != nil || n < 1 {
			return "", fmt.Errorf("invalid -lines %q: expected START-END or N", spec)
		}
		start, end = n, n
	}
	if start > total {
		return "", fmt.Errorf("-lines %q out of range (file has %d lines)", spec, total)
	}
	if end > total {
		end = total
	}
	if start > end {
		return "", fmt.Errorf("invalid -lines %q: start %d > end %d", spec, start, end)
	}
	var b strings.Builder
	for i := start; i <= end; i++ {
		fmt.Fprintf(&b, "%4d: %s\n", i, lines[i-1])
	}
	return b.String(), nil
}
