package three

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"os"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/haruhikage/scene3d"
)

// LoadHDRIFile decodes a Radiance RGBE (.hdr) equirectangular environment map
// into an immutable linear RGBA32F hk.EnvMap3D.
func LoadHDRIFile(path string) (*scene3d.EnvMap, int, int, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("hdri: read %q: %w", path, err)
	}
	return DecodeHDRI(data)
}

// DecodeHDRI parses a Radiance .hdr (RGBE) byte stream into a linear RGBA32F EnvMap3D.
func DecodeHDRI(data []byte) (*scene3d.EnvMap, int, int, error) {
	// Parse ASCII header lines until blank line, followed by resolution line ("-Y H +X W").
	pos := 0
	readLine := func() (string, bool) {
		if pos >= len(data) {
			return "", false
		}
		nl := bytes.IndexByte(data[pos:], '\n')
		if nl < 0 {
			s := string(data[pos:])
			pos = len(data)
			return strings.TrimRight(s, "\r"), true
		}
		s := string(data[pos : pos+nl])
		pos += nl + 1
		return strings.TrimRight(s, "\r"), true
	}

	first, ok := readLine()
	if !ok || (!strings.HasPrefix(first, "#?RADIANCE") && !strings.HasPrefix(first, "#?RGBE")) {
		return nil, 0, 0, errors.New("hdri: missing #?RADIANCE or #?RGBE magic header")
	}
	for {
		line, ok := readLine()
		if !ok {
			return nil, 0, 0, errors.New("hdri: unexpected EOF in header")
		}
		if line == "" {
			break
		}
	}
	resLine, ok := readLine()
	if !ok {
		return nil, 0, 0, errors.New("hdri: missing resolution line")
	}
	fields := strings.Fields(resLine)
	if len(fields) != 4 {
		return nil, 0, 0, fmt.Errorf("hdri: invalid resolution line %q", resLine)
	}
	var w, h int
	var flipY, flipX bool
	for i := 0; i < 4; i += 2 {
		val, err := strconv.Atoi(fields[i+1])
		if err != nil || val <= 0 || val > 16384 {
			return nil, 0, 0, fmt.Errorf("hdri: invalid dimension %q", fields[i+1])
		}
		switch fields[i] {
		case "-Y":
			h, flipY = val, false
		case "+Y":
			h, flipY = val, true
		case "+X":
			w, flipX = val, false
		case "-X":
			w, flipX = val, true
		default:
			return nil, 0, 0, fmt.Errorf("hdri: unsupported axis token %q", fields[i])
		}
	}
	if w <= 0 || h <= 0 {
		return nil, 0, 0, errors.New("hdri: zero width or height")
	}

	rgba := make([]float32, w*h*4)
	scan := make([]byte, w*4)

	for y := range h {
		dstY := y
		if flipY {
			dstY = h - 1 - y
		}
		if pos+4 > len(data) {
			return nil, 0, 0, fmt.Errorf("hdri: truncated scanline %d", y)
		}
		// New-style adaptive RLE check: 2, 2, highByte(w), lowByte(w)
		if w >= 8 && w <= 0x7fff && data[pos] == 2 && data[pos+1] == 2 && (data[pos+2]&0x80) == 0 {
			scanW := int(data[pos+2])<<8 | int(data[pos+3])
			if scanW != w {
				return nil, 0, 0, fmt.Errorf("hdri: scanline width mismatch %d != %d", scanW, w)
			}
			pos += 4
			for ch := range 4 {
				x := 0
				for x < w {
					if pos >= len(data) {
						return nil, 0, 0, fmt.Errorf("hdri: truncated RLE at row %d", y)
					}
					count := int(data[pos])
					pos++
					if count > 128 {
						run := count - 128
						if pos >= len(data) || x+run > w {
							return nil, 0, 0, fmt.Errorf("hdri: invalid RLE run at row %d", y)
						}
						val := data[pos]
						pos++
						for range run {
							scan[x*4+ch] = val
							x++
						}
					} else {
						if count == 0 || pos+count > len(data) || x+count > w {
							return nil, 0, 0, fmt.Errorf("hdri: invalid RLE literal at row %d", y)
						}
						for range count {
							scan[x*4+ch] = data[pos]
							pos++
							x++
						}
					}
				}
			}
		} else {
			// Uncompressed RGBE scanline
			if pos+w*4 > len(data) {
				return nil, 0, 0, fmt.Errorf("hdri: truncated raw scanline %d", y)
			}
			copy(scan, data[pos:pos+w*4])
			pos += w * 4
		}

		for x := range w {
			dstX := x
			if flipX {
				dstX = w - 1 - x
			}
			r, g, b, e := scan[x*4], scan[x*4+1], scan[x*4+2], scan[x*4+3]
			off := (dstY*w + dstX) * 4
			if e == 0 {
				rgba[off], rgba[off+1], rgba[off+2], rgba[off+3] = 0, 0, 0, 1
			} else {
				scale := float32(math.Ldexp(1.0, int(e)-136)) // 2^(e-128) / 256
				rgba[off] = (float32(r) + 0.5) * scale
				rgba[off+1] = (float32(g) + 0.5) * scale
				rgba[off+2] = (float32(b) + 0.5) * scale
				rgba[off+3] = 1
			}
		}
	}

	return scene3d.NewEnvMap(w, h, rgba), w, h, nil
}
