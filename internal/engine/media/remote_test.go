package media

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFetchGoogleFontFileUsesDiskCache(t *testing.T) {
	dir, err := remoteCacheDir()
	if err != nil {
		t.Fatalf("remoteCacheDir: %v", err)
	}
	const (
		family  = "AnonMotionTestCachedFont"
		weight  = 500
		italic  = false
		fontURL = "https://fonts.gstatic.com/s/anonmotiontestcachedfont/v1/test.ttf"
	)
	metaKey := fmt.Sprintf("gfont|%s|%d|%v", strings.ToLower(family), weight, italic)
	metaSum := sha256.Sum256([]byte(metaKey))
	metaPath := filepath.Join(dir, "gfont-"+hex.EncodeToString(metaSum[:16])+".url")

	ttfPath, err := remoteCachePath(dir, fontURL, ".ttf")
	if err != nil {
		t.Fatalf("remoteCachePath: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Remove(metaPath)
		_ = os.Remove(ttfPath)
	})

	if err := os.WriteFile(ttfPath, []byte("FAKE_TTF_DATA"), 0o644); err != nil {
		t.Fatalf("write fake ttf: %v", err)
	}
	if err := os.WriteFile(metaPath, []byte(fontURL+"\n"), 0o644); err != nil {
		t.Fatalf("write meta: %v", err)
	}

	got, err := FetchGoogleFontFile(family, weight, italic)
	if err != nil {
		t.Fatalf("FetchGoogleFontFile should hit disk cache without network: %v", err)
	}
	if got != ttfPath {
		t.Fatalf("FetchGoogleFontFile = %q, want %q", got, ttfPath)
	}
}
