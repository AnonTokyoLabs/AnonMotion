package adt

import (
	"fmt"
	"math"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

func TestSyncMapExpandPruneAndOverflow(t *testing.T) {
	var m SyncMap[int, int]
	const N = 2000

	for i := range N {
		if prev, loaded := m.Swap(i, i*10); loaded || prev != 0 {
			t.Fatalf("Swap(%d) = (%d, %v), want (0, false)", i, prev, loaded)
		}
	}
	for i := range N {
		if v, ok := m.Load(i); !ok || v != i*10 {
			t.Fatalf("Load(%d) = (%d, %v), want (%d, true)", i, v, ok, i*10)
		}
	}
	for i := range N {
		if prev, loaded := m.Swap(i, i*20); !loaded || prev != i*10 {
			t.Fatalf("Swap update(%d) = (%d, %v), want (%d, true)", i, prev, loaded, i*10)
		}
	}

	seen := NewSetWithCap[int](N)
	for k, v := range m.All() {
		if v != k*20 {
			t.Fatalf("All(): key %d has val %d, want %d", k, v, k*20)
		}
		seen.Add(k)
	}
	if seen.Len() != N {
		t.Fatalf("All() visited %d keys, want %d", seen.Len(), N)
	}

	// Early stop in All()
	stopCount := 0
	for range m.All() {
		stopCount++
		if stopCount == 5 {
			break
		}
	}
	if stopCount != 5 {
		t.Fatalf("early break visited %d, want 5", stopCount)
	}

	// Delete all entries and ensure root becomes empty via bottom-up pruning.
	for i := range N {
		if v, loaded := m.LoadAndDelete(i); !loaded || v != i*20 {
			t.Fatalf("LoadAndDelete(%d) = (%d, %v), want (%d, true)", i, v, loaded, i*20)
		}
		if _, loaded := m.LoadAndDelete(i); loaded {
			t.Fatalf("second LoadAndDelete(%d) should miss", i)
		}
	}
	if root := m.root.Load(); root == nil || !root.empty() {
		t.Fatalf("expected pruned empty root after deleting all keys")
	}

	// Clear on populated map.
	m.Store(1, 1)
	m.Store(2, 2)
	m.Clear()
	if _, ok := m.Load(1); ok {
		t.Fatalf("expected empty map after Clear")
	}

	// Forced hash-collision overflow chain test (identical hash on 3 entries).
	const collideHash = uint64(0xdeadbeefcafebabe)
	e1 := newTrieEntry("k1", 1, collideHash)
	e2 := newTrieEntry("k2", 2, collideHash)
	e3 := newTrieEntry("k3", 3, collideHash)
	root := &trieIndirect[string, int]{}
	n12 := expandTrie(e1, e2, collideHash, 60, root)
	n123 := expandTrie(n12.entry(), e3, collideHash, 60, root)
	head := n123.entry()
	for _, tc := range []struct {
		k string
		v int
	}{{"k1", 1}, {"k2", 2}, {"k3", 3}} {
		if got, ok := head.lookup(tc.k); !ok || got != tc.v {
			t.Fatalf("overflow lookup(%q) = (%d, %v), want (%d, true)", tc.k, got, ok, tc.v)
		}
	}
	head, prev, swapped := head.swap("k2", 22)
	if !swapped || prev != 2 {
		t.Fatalf("overflow swap(k2) = (%d, %v)", prev, swapped)
	}
	if got, ok := head.lookup("k2"); !ok || got != 22 {
		t.Fatalf("overflow lookup(k2) after swap = (%d, %v)", got, ok)
	}
	vDel, head, okDel := head.delete("k2")
	if !okDel || vDel != 22 {
		t.Fatalf("overflow loadAndDelete(k2) = (%d, %v)", vDel, okDel)
	}
	if _, ok := head.lookup("k2"); ok {
		t.Fatalf("k2 should be deleted from overflow chain")
	}
	// Delete head & tail
	_, head, _ = head.delete("k3")
	_, head, _ = head.delete("k1")
	if head != nil {
		t.Fatalf("expected nil head after deleting all overflow entries")
	}

	// NaN keys must not panic.
	var fm SyncMap[float64, int]
	for range 32 {
		fm.Store(math.NaN(), 1)
	}
	if _, ok := fm.Load(math.NaN()); ok {
		t.Fatalf("Load(NaN) should miss")
	}
}

func TestSyncMapConcurrentStress(t *testing.T) {
	var m SyncMap[int, int]
	const workers = 8
	const keys = 256
	const iters = 2000

	var wg sync.WaitGroup
	for w := range workers {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for step := range iters {
				k := (step*31 + id*17) % keys
				switch step % 6 {
				case 0:
					m.Store(k, step)
				case 1:
					m.Load(k)
				case 2:
					m.LoadOrStore(k, step)
				case 3:
					m.Swap(k, step)
				case 4:
					m.Delete(k)
				case 5:
					if step%60 == 0 {
						m.Range(func(_, _ int) bool { return true })
					} else {
						m.LoadOrCompute(k, func() int { return step })
					}
				}
			}
		}(w)
	}
	wg.Wait()
}

// --- Benchmarks comparing stdlib sync.Map vs adt.SyncMap on AnonMotion workloads ---

type stdOnceCache[K comparable, V any] struct {
	m sync.Map
}

func (c *stdOnceCache[K, V]) GetOrLoad(key K, fn func() (V, error)) (V, error) {
	if raw, ok := c.m.Load(key); ok {
		e := raw.(*onceEntry[V])
		e.once.Do(func() { e.val, e.err = fn() })
		return e.val, e.err
	}
	actual, _ := c.m.LoadOrStore(key, &onceEntry[V]{})
	e := actual.(*onceEntry[V])
	e.once.Do(func() { e.val, e.err = fn() })
	return e.val, e.err
}

func BenchmarkSyncMap_PtrHotHit(b *testing.B) {
	type ctxKey struct{ id int }
	type vmVal struct{ id int }
	keys := make([]*ctxKey, 8)
	vals := make([]*vmVal, 8)
	var stdM sync.Map
	var adtM SyncMap[*ctxKey, *vmVal]
	for i := range keys {
		keys[i] = &ctxKey{id: i}
		vals[i] = &vmVal{id: i}
		stdM.Store(keys[i], vals[i])
		adtM.Store(keys[i], vals[i])
	}

	b.Run("stdlib_syncMap/serial", func(b *testing.B) {
		var sink *vmVal
		for i := range b.N {
			v, _ := stdM.Load(keys[i&7])
			sink = v.(*vmVal)
		}
		_ = sink
	})
	b.Run("adt_SyncMap/serial", func(b *testing.B) {
		var sink *vmVal
		for i := range b.N {
			v, _ := adtM.Load(keys[i&7])
			sink = v
		}
		_ = sink
	})
	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink *vmVal
			i := 0
			for pb.Next() {
				v, _ := stdM.Load(keys[i&7])
				sink = v.(*vmVal)
				i++
			}
			_ = sink
		})
	})
	b.Run("adt_SyncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink *vmVal
			i := 0
			for pb.Next() {
				v, _ := adtM.Load(keys[i&7])
				sink = v
				i++
			}
			_ = sink
		})
	})
}

func BenchmarkSyncMap_IntHotHit(b *testing.B) {
	var stdM sync.Map
	var adtM SyncMap[int, []int]
	for i := range 16 {
		s := make([]int, i+1)
		stdM.Store(i, s)
		adtM.Store(i, s)
	}
	b.Run("stdlib_syncMap/serial", func(b *testing.B) {
		var sink int
		for i := range b.N {
			v, _ := stdM.Load(i & 15)
			sink += len(v.([]int))
		}
		_ = sink
	})
	b.Run("adt_SyncMap/serial", func(b *testing.B) {
		var sink int
		for i := range b.N {
			v, _ := adtM.Load(i & 15)
			sink += len(v)
		}
		_ = sink
	})
	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := stdM.Load(i & 15)
				sink += len(v.([]int))
				i++
			}
			_ = sink
		})
	})
	b.Run("adt_SyncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := adtM.Load(i & 15)
				sink += len(v)
				i++
			}
			_ = sink
		})
	})
}

func BenchmarkSyncMap_ShortStrHotHit(b *testing.B) {
	keys := make([]string, 64)
	var stdM sync.Map
	var adtM SyncMap[string, int]
	for i := range keys {
		keys[i] = fmt.Sprintf("shader_ast_id_%04d_v1", i)
		stdM.Store(keys[i], i)
		adtM.Store(keys[i], i)
	}
	b.Run("stdlib_syncMap/serial", func(b *testing.B) {
		var sink int
		for i := range b.N {
			v, _ := stdM.Load(keys[i&63])
			sink += v.(int)
		}
		_ = sink
	})
	b.Run("adt_SyncMap/serial", func(b *testing.B) {
		var sink int
		for i := range b.N {
			v, _ := adtM.Load(keys[i&63])
			sink += v
		}
		_ = sink
	})
	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := stdM.Load(keys[i&63])
				sink += v.(int)
				i++
			}
			_ = sink
		})
	})
	b.Run("adt_SyncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := adtM.Load(keys[i&63])
				sink += v
				i++
			}
			_ = sink
		})
	})
}

func BenchmarkSyncMap_LongStrHotHit(b *testing.B) {
	// Simulates kagegen.compiledCache / svgStreamCache (1 KiB shader / SVG path keys).
	prefix := strings.Repeat("var U_Time float; func Fragment(pos vec4, src vec2, color vec4) vec4 { return color }\n", 12)
	keys := make([]string, 32)
	var stdM sync.Map
	var adtM SyncMap[string, int]
	for i := range keys {
		keys[i] = fmt.Sprintf("%s// variant %04d", prefix, i)
		stdM.Store(keys[i], i)
		adtM.Store(keys[i], i)
	}
	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := stdM.Load(keys[i&31])
				sink += v.(int)
				i++
			}
			_ = sink
		})
	})
	b.Run("adt_SyncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int
			i := 0
			for pb.Next() {
				v, _ := adtM.Load(keys[i&31])
				sink += v
				i++
			}
			_ = sink
		})
	})
}

func BenchmarkOnceCache_HotHit(b *testing.B) {
	keys := make([]string, 64)
	var stdC stdOnceCache[string, int64]
	var adtC OnceCache[string, int64]
	for i := range keys {
		keys[i] = fmt.Sprintf("M0 0 L%d %d Z", i*10, i*20)
		_, _ = stdC.GetOrLoad(keys[i], func() (int64, error) { return int64(i), nil })
		_, _ = adtC.GetOrLoad(keys[i], func() (int64, error) { return int64(i), nil })
	}
	noop := func() (int64, error) { return 0, nil }

	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int64
			i := 0
			for pb.Next() {
				v, _ := stdC.GetOrLoad(keys[i&63], noop)
				sink += v
				i++
			}
			_ = sink
		})
	})
	b.Run("adt_OnceCache/parallel", func(b *testing.B) {
		b.RunParallel(func(pb *testing.PB) {
			var sink int64
			i := 0
			for pb.Next() {
				v, _ := adtC.GetOrLoad(keys[i&63], noop)
				sink += v
				i++
			}
			_ = sink
		})
	})
}

func BenchmarkSyncMap_Mixed99Read1Write(b *testing.B) {
	keys := make([]string, 128)
	var stdM sync.Map
	var adtM SyncMap[string, int]
	for i := range keys {
		keys[i] = fmt.Sprintf("key_%04d", i)
		stdM.Store(keys[i], i)
		adtM.Store(keys[i], i)
	}

	b.Run("stdlib_syncMap/parallel", func(b *testing.B) {
		var seq atomic.Uint64
		b.RunParallel(func(pb *testing.PB) {
			id := int(seq.Add(1))
			i := id * 13
			for pb.Next() {
				k := keys[i&127]
				if i%100 == 0 {
					stdM.Store(k, i)
				} else {
					stdM.Load(k)
				}
				i++
			}
		})
	})
	b.Run("adt_SyncMap/parallel", func(b *testing.B) {
		var seq atomic.Uint64
		b.RunParallel(func(pb *testing.PB) {
			id := int(seq.Add(1))
			i := id * 13
			for pb.Next() {
				k := keys[i&127]
				if i%100 == 0 {
					adtM.Store(k, i)
				} else {
					adtM.Load(k)
				}
				i++
			}
		})
	})
}
