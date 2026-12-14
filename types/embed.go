// Package types embeds AnonMotion's authoritative TypeScript declaration files
// (*.d.ts) into the pure-Go binary so CLI users and agents can query exact
// standard library APIs via `anonmotion stdlib <module>`.
package types

import (
	"embed"
	"fmt"
	"io/fs"
	"slices"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/stdlib"
)

//go:embed *.d.ts
var FS embed.FS

// SearchMatch describes one matching line inside a module declaration.
type SearchMatch struct {
	Module string
	Line   int
	Text   string
}

var (
	moduleDecls map[string]string
	moduleOrder []string
)

func init() {
	moduleDecls = make(map[string]string, 24)
	entries, err := fs.ReadDir(FS, ".")
	if err != nil {
		return
	}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".d.ts") {
			continue
		}
		raw, err := FS.ReadFile(e.Name())
		if err != nil {
			continue
		}
		parseDeclBlocks(string(raw))
	}
	slices.Sort(moduleOrder)
}

func parseDeclBlocks(src string) {
	lines := strings.Split(strings.ReplaceAll(src, "\r\n", "\n"), "\n")
	for i := 0; i < len(lines); i++ {
		line := lines[i]
		if !strings.HasPrefix(line, `declare module "`) {
			continue
		}
		rest := strings.TrimPrefix(line, `declare module "`)
		endQuote := strings.IndexByte(rest, '"')
		if endQuote < 0 {
			continue
		}
		modName := rest[:endQuote]
		// Skip single-line re-export lines like:
		// declare module "@anonmotion/effects/*" { export * from "@anonmotion/effects"; }
		if strings.Contains(rest[endQuote:], "}") {
			continue
		}
		start := i
		for i++; i < len(lines); i++ {
			if lines[i] == "}" {
				break
			}
		}
		end := min(i+1, len(lines))
		block := strings.Join(lines[start:end], "\n")
		if _, exists := moduleDecls[modName]; !exists {
			moduleOrder = append(moduleOrder, modName)
		}
		moduleDecls[modName] = block
	}
}

// ResolveCanonical normalizes a canonical name or short module name
// (e.g. "effects", "three", "layout-utils", "anonmotion") into its canonical ID.
func ResolveCanonical(specifier string) (string, bool) {
	s := strings.TrimSpace(specifier)
	if s == "" {
		return "", false
	}
	if m, ok := stdlib.Resolve(s); ok {
		return m.Canonical, true
	}
	if m, ok := stdlib.Resolve("@anonmotion/" + s); ok {
		return m.Canonical, true
	}
	if _, ok := moduleDecls[s]; ok {
		return s, true
	}
	if _, ok := moduleDecls["@anonmotion/"+s]; ok {
		return "@anonmotion/" + s, true
	}
	return "", false
}

// Declaration returns the canonical module name and full TypeScript declaration
// block for any canonical module ID, alias, or bare short name (e.g. "effects").
func Declaration(specifier string) (string, string, error) {
	canonical, ok := ResolveCanonical(specifier)
	if !ok {
		return "", "", fmt.Errorf("unknown stdlib module %q (run `anonmotion stdlib` to list modules)", specifier)
	}
	decl, ok := moduleDecls[canonical]
	if !ok {
		// Fall back to parent module for @anonmotion/effects/<category>
		if strings.HasPrefix(canonical, "@anonmotion/effects/") {
			if d, ok2 := moduleDecls["@anonmotion/effects"]; ok2 {
				return "@anonmotion/effects", d, nil
			}
		}
		return "", "", fmt.Errorf("no TypeScript declaration found for module %q", canonical)
	}
	return canonical, decl, nil
}

// Search finds case-insensitive substring matches across all embedded .d.ts
// module declarations.
func Search(query string) []SearchMatch {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return nil
	}
	var hits []SearchMatch
	for _, mod := range moduleOrder {
		lines := strings.Split(moduleDecls[mod], "\n")
		for idx, line := range lines {
			if strings.Contains(strings.ToLower(line), q) {
				hits = append(hits, SearchMatch{
					Module: mod,
					Line:   idx + 1,
					Text:   strings.TrimSpace(line),
				})
			}
		}
	}
	return hits
}
