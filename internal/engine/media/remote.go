package media

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
)

var (
	remoteHTTPClient = &http.Client{Timeout: 30 * time.Second}
	remoteDownloadMu adt.SyncMap[string, *sync.Mutex]
	googleFontURLRe  = regexp.MustCompile(`url\((https://fonts\.gstatic\.com/[^)]+\.(?:ttf|otf))\)`)
)

func IsRemoteURL(s string) bool {
	lower := strings.ToLower(strings.TrimSpace(s))
	return strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://")
}

func httpGet(rawURL, ua string) (*http.Response, error) {
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", ua)
	resp, err := remoteHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		resp.Body.Close()
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return resp, nil
}

// CacheRootDir returns the base directory AnonMotion uses for disk caches
// without creating it on disk.
func CacheRootDir() string {
	base, err := os.UserCacheDir()
	if err != nil || base == "" {
		base = os.TempDir()
	}
	return filepath.Join(base, "anonmotion")
}

// RemoteCacheDir returns the directory used to cache downloaded remote media
// and fonts without creating it on disk.
func RemoteCacheDir() string {
	return filepath.Join(CacheRootDir(), "remote")
}

func remoteCacheDir() (string, error) {
	dir := RemoteCacheDir()
	return dir, os.MkdirAll(dir, 0o755)
}

func remoteCachePath(dir, rawURL, fallbackExt string) (string, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", fmt.Errorf("invalid remote URL %q: %w", rawURL, err)
	}
	ext := strings.ToLower(filepath.Ext(u.Path))
	if ext == "" || len(ext) > 8 {
		ext = fallbackExt
	}
	sum := sha256.Sum256([]byte(rawURL))
	return filepath.Join(dir, hex.EncodeToString(sum[:16])+ext), nil
}

func atomicReplace(tmp, dst string) error {
	if err := os.Rename(tmp, dst); err != nil {
		_ = os.Remove(dst)
		if err2 := os.Rename(tmp, dst); err2 != nil {
			_ = os.Remove(tmp)
			return err2
		}
	}
	return nil
}

// FetchRemoteToCache downloads rawURL to a deterministic disk-cached path.
func FetchRemoteToCache(rawURL, fallbackExt string) (string, error) {
	dir, err := remoteCacheDir()
	if err != nil {
		return "", fmt.Errorf("remote cache dir: %w", err)
	}
	dst, err := remoteCachePath(dir, rawURL, fallbackExt)
	if err != nil {
		return "", err
	}

	mu, _ := remoteDownloadMu.LoadOrStore(dst, &sync.Mutex{})
	mu.Lock()
	defer mu.Unlock()

	if st, err := os.Stat(dst); err == nil && st.Size() > 0 {
		return dst, nil
	}
	resp, err := httpGet(rawURL, "AnonMotion/1.0")
	if err != nil {
		return "", fmt.Errorf("fetch %q: %w", rawURL, err)
	}
	defer resp.Body.Close()

	tmp := dst + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		f.Close()
		_ = os.Remove(tmp)
		return "", fmt.Errorf("download %q: %w", rawURL, err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	if err := atomicReplace(tmp, dst); err != nil {
		return "", err
	}
	return dst, nil
}

// FetchGoogleFontFile downloads and caches a Google Font TTF/OTF locally.
func FetchGoogleFontFile(family string, weight int, italic bool) (string, error) {
	family = strings.TrimSpace(family)
	if family == "" {
		return "", fmt.Errorf("googleFont: family is required")
	}
	if weight <= 0 {
		weight = 400
	}
	dir, err := remoteCacheDir()
	if err != nil {
		return "", fmt.Errorf("googleFont(%q): remote cache dir: %w", family, err)
	}
	metaSum := sha256.Sum256([]byte(fmt.Sprintf("gfont|%s|%d|%v", strings.ToLower(family), weight, italic)))
	metaPath := filepath.Join(dir, "gfont-"+hex.EncodeToString(metaSum[:16])+".url")

	mu, _ := remoteDownloadMu.LoadOrStore(metaPath, &sync.Mutex{})
	mu.Lock()
	defer mu.Unlock()

	if raw, err := os.ReadFile(metaPath); err == nil {
		if dst, perr := remoteCachePath(dir, strings.TrimSpace(string(raw)), ".ttf"); perr == nil {
			if st, serr := os.Stat(dst); serr == nil && st.Size() > 0 {
				return dst, nil
			}
		}
	}

	spec := fmt.Sprintf("wght@%d", weight)
	if italic {
		spec = fmt.Sprintf("ital,wght@1,%d", weight)
	}
	cssURL := fmt.Sprintf("https://fonts.googleapis.com/css2?family=%s:%s&display=swap", url.QueryEscape(family), spec)
	resp, err := httpGet(cssURL, "Go-http-client/1.1")
	if err != nil {
		return "", fmt.Errorf("googleFont(%q): fetch CSS: %w", family, err)
	}
	defer resp.Body.Close()
	cssBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("googleFont(%q): read CSS: %w", family, err)
	}
	m := googleFontURLRe.FindSubmatch(cssBytes)
	if len(m) < 2 {
		return "", fmt.Errorf("googleFont(%q): no TTF/OTF URL found in CSS response", family)
	}
	fontURL := string(m[1])
	dst, err := FetchRemoteToCache(fontURL, ".ttf")
	if err != nil {
		return "", err
	}
	if tmpMeta := metaPath + ".part"; os.WriteFile(tmpMeta, []byte(fontURL+"\n"), 0o644) == nil {
		_ = atomicReplace(tmpMeta, metaPath)
	}
	return dst, nil
}
