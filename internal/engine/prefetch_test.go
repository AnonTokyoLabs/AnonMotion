package engine

import (
	"context"
	"testing"
)

func TestPrefetchSequenceCanvasIsolation(t *testing.T) {
	entry := testdataPath("prefetch", "sequence_isolation.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	pool := startPrefetchPool(context.Background(), eng, 0, 6, 2)
	defer pool.close()

	pf0 := pool.take(0)
	if pf0 == nil || pf0.err != nil {
		t.Fatalf("frame 0 prefetch failed: %+v", pf0)
	}
	if len(pf0.canvases) != 1 {
		t.Fatalf("frame 0: got %d canvases, want 1 (inactive Sequence must not be evaluated)", len(pf0.canvases))
	}

	pf4 := pool.take(4)
	if pf4 == nil || pf4.err != nil {
		t.Fatalf("frame 4 prefetch failed: %+v", pf4)
	}
	if len(pf4.canvases) != 1 {
		t.Fatalf("frame 4: got %d canvases, want 1 (inactive Sequence must not leak)", len(pf4.canvases))
	}
	if len(pf4.canvases[0]) <= len(pf0.canvases[0]) {
		t.Fatalf("frame 4 canvas cmds (%d) should exceed frame 0 (%d), indicating Sequence 1 ran", len(pf4.canvases[0]), len(pf0.canvases[0]))
	}
}
