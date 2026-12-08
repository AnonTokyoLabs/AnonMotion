package adt

import (
	"slices"
	"sync"
	"sync/atomic"
	"testing"
)

func TestSetBasicAndAlgebra(t *testing.T) {
	var nilSet Set[string]
	if nilSet.Has("a") || nilSet.HasAny("a", "b") || nilSet.Len() != 0 || !nilSet.IsEmpty() {
		t.Fatalf("nil Set read invariants violated")
	}
	if got := nilSet.Slice(); got != nil {
		t.Fatalf("nil Set.Slice() = %v, want nil", got)
	}
	cloned := nilSet.Clone()
	cloned.Add("x")
	if !cloned.Has("x") || nilSet.Has("x") {
		t.Fatalf("Clone from nil Set failed")
	}

	s := NewSet("a", "b")
	if !s.AddNew("c") || s.AddNew("b") {
		t.Fatalf("AddNew semantics failed")
	}
	s.AddAll("d", "e")
	s.Delete("e")
	if s.Len() != 4 || !s.Has("d") || s.Has("e") || !s.HasAny("z", "c") {
		t.Fatalf("Set mutation checks failed: %v", s)
	}

	other := NewSet("c", "d", "f")
	u := s.Union(other).Slice()
	slices.Sort(u)
	if !slices.Equal(u, []string{"a", "b", "c", "d", "f"}) {
		t.Fatalf("Union = %v", u)
	}
	inter := s.Intersect(other).Slice()
	slices.Sort(inter)
	if !slices.Equal(inter, []string{"c", "d"}) {
		t.Fatalf("Intersect = %v", inter)
	}
	diff := s.Diff(other).Slice()
	slices.Sort(diff)
	if !slices.Equal(diff, []string{"a", "b"}) {
		t.Fatalf("Diff = %v", diff)
	}

	var iterated []string
	for v := range s.All() {
		iterated = append(iterated, v)
	}
	slices.Sort(iterated)
	if !slices.Equal(iterated, []string{"a", "b", "c", "d"}) {
		t.Fatalf("All() = %v", iterated)
	}

	s.Merge(other)
	if s.Len() != 5 || !s.Has("f") {
		t.Fatalf("Merge failed: %v", s)
	}
	s.Clear()
	if !s.IsEmpty() {
		t.Fatalf("Clear failed")
	}
}

func TestStack(t *testing.T) {
	var st Stack[int]
	if !st.IsEmpty() || st.Top() != nil {
		t.Fatalf("empty stack should report empty and nil Top")
	}
	if _, ok := st.Pop(); ok {
		t.Fatalf("Pop on empty stack should return false")
	}
	st.Push(10)
	st.Push(20)
	*st.Top() += 5
	if v, ok := st.Peek(); !ok || v != 25 {
		t.Fatalf("Peek = (%d, %v), want (25, true)", v, ok)
	}
	if v, ok := st.Pop(); !ok || v != 25 {
		t.Fatalf("Pop = (%d, %v), want (25, true)", v, ok)
	}
	st.Reset()
	if !st.IsEmpty() || st.Len() != 0 {
		t.Fatalf("Reset failed")
	}
}

func TestSyncMapAndOnceCache(t *testing.T) {
	var m SyncMap[string, int]
	if _, ok := m.Load("missing"); ok {
		t.Fatalf("expected miss")
	}
	m.Store("a", 1)
	if v, ok := m.Load("a"); !ok || v != 1 {
		t.Fatalf("Load(a) = (%d, %v)", v, ok)
	}
	if actual, loaded := m.LoadOrStore("a", 99); !loaded || actual != 1 {
		t.Fatalf("LoadOrStore(a) = (%d, %v)", actual, loaded)
	}
	if got := m.LoadOrCompute("b", func() int { return 42 }); got != 42 {
		t.Fatalf("LoadOrCompute(b) = %d", got)
	}
	count := 0
	m.Range(func(k string, v int) bool {
		count++
		return true
	})
	if count != 2 {
		t.Fatalf("Range visited %d entries, want 2", count)
	}
	m.Delete("a")
	if _, ok := m.Load("a"); ok {
		t.Fatalf("Delete failed")
	}

	var oc OnceCache[string, int]
	var calls atomic.Int32
	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			v, err := oc.GetOrLoad("k", func() (int, error) {
				calls.Add(1)
				return 77, nil
			})
			if err != nil || v != 77 {
				t.Errorf("GetOrLoad = (%d, %v)", v, err)
			}
		}()
	}
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatalf("OnceCache executed fn %d times, want 1", calls.Load())
	}
}

func TestPool(t *testing.T) {
	p := NewPool(func() *int {
		v := 7
		return &v
	})
	x := p.Get()
	if *x != 7 {
		t.Fatalf("Pool.Get = %d, want 7", *x)
	}
	*x = 99
	p.Put(x)
}

func TestBoundedCacheFIFOAndClear(t *testing.T) {
	fifo := NewBoundedCache[int, string](BoundedCacheOptions{
		InitCap:     2,
		MaxEntries:  3,
		FIFO:        true,
		SingleEntry: true,
	})
	fifo.Put(1, "one")
	fifo.Put(2, "two")
	fifo.Put(3, "three")
	fifo.Put(2, "two-updated") // update existing must not evict
	if fifo.Len() != 3 {
		t.Fatalf("Len = %d, want 3", fifo.Len())
	}
	fifo.Put(4, "four") // evicts 1
	if _, ok := fifo.Get(1); ok {
		t.Fatalf("expected key 1 to be evicted")
	}
	if v, ok := fifo.Get(2); !ok || v != "two-updated" {
		t.Fatalf("key 2 = (%q, %v)", v, ok)
	}
	fifo.Put(5, "five") // evicts 2
	if _, ok := fifo.Get(2); ok {
		t.Fatalf("expected key 2 to be evicted")
	}

	calls := 0
	v := fifo.GetOrCompute(99, func() (string, bool) {
		calls++
		return "transient", false
	})
	if v != "transient" || fifo.Len() != 3 {
		t.Fatalf("store=false should not insert into cache")
	}
	fifo.GetOrCompute(99, func() (string, bool) {
		calls++
		return "stored", true
	})
	fifo.GetOrCompute(99, func() (string, bool) {
		calls++
		return "again", true
	})
	if calls != 2 {
		t.Fatalf("expected 2 compute calls, got %d", calls)
	}
	fifo.Clear()
	if fifo.Len() != 0 {
		t.Fatalf("Clear failed: len=%d", fifo.Len())
	}

	bulk := NewBoundedCache[int, int](BoundedCacheOptions{MaxEntries: 2})
	bulk.Put(1, 10)
	bulk.Put(2, 20)
	bulk.Put(3, 30) // clears old map before inserting 3
	if bulk.Len() != 1 {
		t.Fatalf("bulk overflow Len = %d, want 1", bulk.Len())
	}
	if v, ok := bulk.Get(3); !ok || v != 30 {
		t.Fatalf("bulk Get(3) = (%d, %v)", v, ok)
	}
}
