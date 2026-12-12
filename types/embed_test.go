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

	if canon3d, _, err := types.Declaration("3d"); err != nil || canon3d != "@anonmotion/3d" {
		t.Fatalf("Declaration(3d) = (%q, %v)", canon3d, err)
	}
	if canonP, declP, err := types.Declaration("particles"); err != nil || canonP != "@anonmotion/particles" || !strings.Contains(declP, "export function simulateParticles(") {
		t.Fatalf("Declaration(particles) = (%q, len=%d, %v)", canonP, len(declP), err)
	}

	hits := types.Search("Scene3D")
	if len(hits) == 0 {
		t.Fatalf("Search(Scene3D) returned no hits")
	}
	found := false
	for _, h := range hits {
		if h.Module == "@anonmotion/3d" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("Search(Scene3D) did not match @anonmotion/3d: %+v", hits)
	}
}
