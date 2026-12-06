package engine

import "testing"

func TestProjectSingleCompositionPruning(t *testing.T) {
	projPath := testdataPath("loader", "project_pruning", "project.tsx")
	eng, err := LoadFile(projPath, Options{CompositionID: "comp-a"})
	if err != nil {
		t.Fatalf("LoadFile with CompositionID=comp-a failed (pruning did not skip comp-b): %v", err)
	}
	if eng.Spec().ID != "comp-a" {
		t.Fatalf("got ID %q, want comp-a", eng.Spec().ID)
	}
	if eng.NeedsPrefetchPool() {
		t.Fatal("pure-UI composition comp-a should not need prefetchPool")
	}
}
