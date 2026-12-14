package types_test

import (
	"strings"
	"testing"

	"github.com/AnonTokyoLabs/AnonMotion/stdlib"
	"github.com/AnonTokyoLabs/AnonMotion/types"
)

func TestEveryPublicStdlibModuleHasDeclaration(t *testing.T) {
	for _, m := range stdlib.Modules {
		if m.Internal {
			continue
		}
		canon, decl, err := types.Declaration(m.Canonical)
		if err != nil {
			t.Errorf("Declaration(%q) failed: %v", m.Canonical, err)
			continue
		}
		if canon != m.Canonical {
			t.Errorf("Declaration(%q) canonical = %q", m.Canonical, canon)
		}
		if !strings.Contains(decl, `declare module "`+m.Canonical+`"`) {
			t.Errorf("Declaration(%q) missing module header", m.Canonical)
		}
	}
}

func TestShortNameAndSearch(t *testing.T) {
	canon, decl, err := types.Declaration("effects")
	if err != nil {
		t.Fatalf("Declaration(effects): %v", err)
	}
	if canon != "@anonmotion/effects" || !strings.Contains(decl, "export const glow:") {
		t.Fatalf("unexpected effects declaration: canon=%q len=%d", canon, len(decl))
	}

	if canonThree, _, err := types.Declaration("three"); err != nil || canonThree != "@anonmotion/three" {
		t.Fatalf("Declaration(three) = (%q, %v)", canonThree, err)
	}
	if canonLU, _, err := types.Declaration("layout-utils"); err != nil || canonLU != "@anonmotion/layout-utils" {
		t.Fatalf("Declaration(layout-utils) = (%q, %v)", canonLU, err)
	}
	if canonF, _, err := types.Declaration("fonts"); err != nil || canonF != "@anonmotion/fonts" {
		t.Fatalf("Declaration(fonts) = (%q, %v)", canonF, err)
	}
	if canonGF, _, err := types.Declaration("google-fonts"); err != nil || canonGF != "@anonmotion/google-fonts" {
		t.Fatalf("Declaration(google-fonts) = (%q, %v)", canonGF, err)
	}
	if canonP, declP, err := types.Declaration("particles"); err != nil || canonP != "@anonmotion/particles" || !strings.Contains(declP, "export function simulateParticles(") {
		t.Fatalf("Declaration(particles) = (%q, len=%d, %v)", canonP, len(declP), err)
	}

	// Legacy compatibility aliases must no longer resolve.
	for _, legacy := range []string{"@anonmotion/ui", "@anonmotion/core", "@anonmotion/layout", "@anonmotion/3d", "anon:easing", "anonmotion/canvas"} {
		if _, _, err := types.Declaration(legacy); err == nil {
			t.Fatalf("expected legacy alias %q to be removed, but it still resolved", legacy)
		}
	}

	hits := types.Search("ThreeCanvas")
	if len(hits) == 0 {
		t.Fatalf("Search(ThreeCanvas) returned no hits")
	}
	found := false
	for _, h := range hits {
		if h.Module == "@anonmotion/three" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("Search(ThreeCanvas) did not match @anonmotion/three: %+v", hits)
	}
}
