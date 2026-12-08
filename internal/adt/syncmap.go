package adt

import (
	"hash/maphash"
	"iter"
	"math/bits"
	"reflect"
	"sync"
	"sync/atomic"
	"unsafe"
)

const (
	// 16-way branching matches Go's internal/sync.HashTrieMap sweet spot.
	trieBranchBits = 4
	trieBranchSize = 1 << trieBranchBits
	trieBranchMask = trieBranchSize - 1
)

// SyncMap is a simplified concurrent hash-trie map inspired by Go's
// internal/sync.HashTrieMap. Reads are lock-free and keys/values are stored
// unboxed with zero interface allocation.
//
// The zero SyncMap is empty and ready to use. It must not be copied after first use.
type SyncMap[K comparable, V any] struct {
	root       atomic.Pointer[trieIndirect[K, V]]
	initMu     sync.Mutex
	seed       maphash.Seed
	seed64     uint64
	fastWord64 bool
}

func (m *SyncMap[K, V]) init() *trieIndirect[K, V] {
	if r := m.root.Load(); r != nil {
		return r
	}
	return m.initSlow()
}

//go:noinline
func (m *SyncMap[K, V]) initSlow() *trieIndirect[K, V] {
	m.initMu.Lock()
	defer m.initMu.Unlock()
	if r := m.root.Load(); r != nil {
		return r
	}
	m.seed = maphash.MakeSeed()
	m.seed64 = maphash.String(m.seed, "anonmotion/adt.SyncMap")
	var zero K
	if unsafe.Sizeof(zero) == 8 {
		switch reflect.TypeFor[K]().Kind() {
		case reflect.Int, reflect.Uint, reflect.Uintptr, reflect.Pointer, reflect.UnsafePointer, reflect.Int64, reflect.Uint64:
			m.fastWord64 = true
		}
	}
	r := &trieIndirect[K, V]{}
	m.root.Store(r)
	return r
}

func (m *SyncMap[K, V]) hash(key K) uint64 {
	if m.fastWord64 {
		hi, lo := bits.Mul64(*(*uint64)(unsafe.Pointer(&key))^m.seed64^0xa0761d6478bd642f, 0xe7037ed1a0b428db)
		hi2, lo2 := bits.Mul64(hi^lo, 0x8ebc6af09c88c6e3)
		return hi2 ^ lo2
	}
	return maphash.Comparable(m.seed, key)
}

// Load returns the value stored for key, or zero and false if not present.
func (m *SyncMap[K, V]) Load(key K) (V, bool) {
	i := m.root.Load()
	if i == nil {
		var zero V
		return zero, false
	}
	hash := m.hash(key)
	for shift := uint(64); shift != 0; {
		shift -= trieBranchBits
		n := i.children[(hash>>shift)&trieBranchMask].Load()
		if n == nil {
			var zero V
			return zero, false
		}
		if n.isEntry {
			return n.entry().lookup(key)
		}
		i = n.indirect()
	}
	var zero V
	return zero, false
}

// Store sets the value for key.
func (m *SyncMap[K, V]) Store(key K, val V) {
	_, _ = m.Swap(key, val)
}

// Swap sets the value for key and returns the previous value if any.
// loaded reports whether the key was previously present.
func (m *SyncMap[K, V]) Swap(key K, val V) (previous V, loaded bool) {
	root := m.init()
	hash := m.hash(key)
	i, shift, slot, n := m.lockSlot(root, hash)
	defer i.mu.Unlock()

	var oldEntry *trieEntry[K, V]
	if n != nil {
		oldEntry = n.entry()
		if newHead, oldVal, swapped := oldEntry.swap(key, val); swapped {
			slot.Store(&newHead.trieNode)
			return oldVal, true
		}
	}
	insertEntry(slot, oldEntry, newTrieEntry(key, val, hash), shift, i)
	var zero V
	return zero, false
}

// LoadOrStore returns the existing value for key if present, or stores and
// returns val otherwise. loaded is true if the value was loaded.
func (m *SyncMap[K, V]) LoadOrStore(key K, val V) (actual V, loaded bool) {
	if v, ok := m.Load(key); ok {
		return v, true
	}
	root := m.init()
	hash := m.hash(key)
	i, shift, slot, n := m.lockSlot(root, hash)
	defer i.mu.Unlock()

	var oldEntry *trieEntry[K, V]
	if n != nil {
		oldEntry = n.entry()
		if v, ok := oldEntry.lookup(key); ok {
			return v, true
		}
	}
	insertEntry(slot, oldEntry, newTrieEntry(key, val, hash), shift, i)
	return val, false
}

// LoadOrCompute returns the cached value for key, invoking fn to compute and
// store it on a cache miss. Concurrent callers for the same missing key may
// both run fn; only the first stored value is returned.
func (m *SyncMap[K, V]) LoadOrCompute(key K, fn func() V) V {
	if v, ok := m.Load(key); ok {
		return v
	}
	actual, _ := m.LoadOrStore(key, fn())
	return actual
}

// LoadAndDelete deletes the value for key, returning the previous value if any.
// loaded reports whether the key was present.
func (m *SyncMap[K, V]) LoadAndDelete(key K) (val V, loaded bool) {
	if _, ok := m.Load(key); !ok {
		var zero V
		return zero, false
	}
	root := m.root.Load()
	if root == nil {
		var zero V
		return zero, false
	}
	hash := m.hash(key)
	i, shift, slot, n := m.lockSlot(root, hash)
	if n == nil {
		i.mu.Unlock()
		var zero V
		return zero, false
	}

	v, next, ok := n.entry().delete(key)
	if !ok {
		i.mu.Unlock()
		var zero V
		return zero, false
	}
	if next != nil {
		slot.Store(&next.trieNode)
		i.mu.Unlock()
		return v, true
	}
	slot.Store(nil)

	// Prune empty non-root indirect nodes bottom-up (child-before-parent lock order).
	for i.parent != nil && i.empty() {
		shift += trieBranchBits
		parent := i.parent
		parent.mu.Lock()
		i.dead.Store(true)
		parent.children[(hash>>shift)&trieBranchMask].Store(nil)
		i.mu.Unlock()
		i = parent
	}
	i.mu.Unlock()
	return v, true
}

// Delete removes key from the map.
func (m *SyncMap[K, V]) Delete(key K) {
	_, _ = m.LoadAndDelete(key)
}

// Clear removes all entries from the map.
func (m *SyncMap[K, V]) Clear() {
	if m.root.Load() != nil {
		m.root.Store(&trieIndirect[K, V]{})
	}
}

// Range calls fn sequentially for each key and value present in the map.
// If fn returns false, iteration stops.
func (m *SyncMap[K, V]) Range(fn func(K, V) bool) {
	if root := m.root.Load(); root != nil {
		iterTrie(root, fn)
	}
}

// All returns an iterator over each key and value present in the map.
func (m *SyncMap[K, V]) All() iter.Seq2[K, V] {
	return func(yield func(K, V) bool) {
		m.Range(yield)
	}
}

// lockSlot descends to the leaf slot for hash and returns its locked parent.
func (m *SyncMap[K, V]) lockSlot(root *trieIndirect[K, V], hash uint64) (i *trieIndirect[K, V], shift uint, slot *atomic.Pointer[trieNode[K, V]], n *trieNode[K, V]) {
	for {
		i = root
		for shift = 64; shift != 0; {
			shift -= trieBranchBits
			slot = &i.children[(hash>>shift)&trieBranchMask]
			n = slot.Load()
			if n == nil || n.isEntry {
				break
			}
			i = n.indirect()
		}
		i.mu.Lock()
		n = slot.Load()
		if !i.dead.Load() && (n == nil || n.isEntry) {
			return i, shift, slot, n
		}
		i.mu.Unlock()
		root = m.root.Load()
	}
}

func insertEntry[K comparable, V any](slot *atomic.Pointer[trieNode[K, V]], oldEntry, newEntry *trieEntry[K, V], shift uint, parent *trieIndirect[K, V]) {
	if oldEntry == nil {
		slot.Store(&newEntry.trieNode)
		return
	}
	slot.Store(expandTrie(oldEntry, newEntry, newEntry.hash, shift, parent))
}

func expandTrie[K comparable, V any](oldEntry, newEntry *trieEntry[K, V], newHash uint64, shift uint, parent *trieIndirect[K, V]) *trieNode[K, V] {
	oldHash := oldEntry.hash
	if oldHash == newHash || shift == 0 {
		newEntry.overflow.Store(oldEntry)
		return &newEntry.trieNode
	}
	top := &trieIndirect[K, V]{parent: parent}
	cur := top
	for {
		shift -= trieBranchBits
		oi := (oldHash >> shift) & trieBranchMask
		ni := (newHash >> shift) & trieBranchMask
		if oi != ni {
			cur.children[oi].Store(&oldEntry.trieNode)
			cur.children[ni].Store(&newEntry.trieNode)
			break
		}
		if shift == 0 {
			newEntry.overflow.Store(oldEntry)
			cur.children[oi].Store(&newEntry.trieNode)
			break
		}
		next := &trieIndirect[K, V]{parent: cur}
		cur.children[oi].Store(&next.trieNode)
		cur = next
	}
	return &top.trieNode
}

func iterTrie[K comparable, V any](i *trieIndirect[K, V], yield func(K, V) bool) bool {
	for j := range i.children {
		n := i.children[j].Load()
		if n == nil {
			continue
		}
		if !n.isEntry {
			if !iterTrie(n.indirect(), yield) {
				return false
			}
			continue
		}
		for e := n.entry(); e != nil; e = e.overflow.Load() {
			if !yield(e.key, e.value) {
				return false
			}
		}
	}
	return true
}

// trieNode is the header embedded as the first field of trieIndirect and trieEntry.
type trieNode[K comparable, V any] struct {
	isEntry bool
}

func (n *trieNode[K, V]) entry() *trieEntry[K, V]       { return (*trieEntry[K, V])(unsafe.Pointer(n)) }
func (n *trieNode[K, V]) indirect() *trieIndirect[K, V] { return (*trieIndirect[K, V])(unsafe.Pointer(n)) }

type trieIndirect[K comparable, V any] struct {
	trieNode[K, V]
	dead     atomic.Bool
	mu       sync.Mutex
	parent   *trieIndirect[K, V]
	children [trieBranchSize]atomic.Pointer[trieNode[K, V]]
}

func (i *trieIndirect[K, V]) empty() bool {
	for j := range i.children {
		if i.children[j].Load() != nil {
			return false
		}
	}
	return true
}

type trieEntry[K comparable, V any] struct {
	trieNode[K, V]
	overflow atomic.Pointer[trieEntry[K, V]]
	hash     uint64
	key      K
	value    V
}

func newTrieEntry[K comparable, V any](key K, val V, hash uint64) *trieEntry[K, V] {
	return &trieEntry[K, V]{trieNode: trieNode[K, V]{isEntry: true}, hash: hash, key: key, value: val}
}

func (e *trieEntry[K, V]) lookup(key K) (V, bool) {
	for ; e != nil; e = e.overflow.Load() {
		if e.key == key {
			return e.value, true
		}
	}
	var zero V
	return zero, false
}

func (head *trieEntry[K, V]) swap(key K, val V) (*trieEntry[K, V], V, bool) {
	if head.key == key {
		e := newTrieEntry(key, val, head.hash)
		e.overflow.Store(head.overflow.Load())
		return e, head.value, true
	}
	for prev := &head.overflow; ; {
		e := prev.Load()
		if e == nil {
			var zero V
			return head, zero, false
		}
		if e.key == key {
			eNew := newTrieEntry(key, val, e.hash)
			eNew.overflow.Store(e.overflow.Load())
			prev.Store(eNew)
			return head, e.value, true
		}
		prev = &e.overflow
	}
}

func (head *trieEntry[K, V]) delete(key K) (V, *trieEntry[K, V], bool) {
	if head.key == key {
		return head.value, head.overflow.Load(), true
	}
	for prev := &head.overflow; ; {
		e := prev.Load()
		if e == nil {
			var zero V
			return zero, head, false
		}
		if e.key == key {
			prev.Store(e.overflow.Load())
			return e.value, head, true
		}
		prev = &e.overflow
	}
}

type onceEntry[V any] struct {
	done atomic.Bool
	once sync.Once
	val  V
	err  error
}

// OnceCache memoizes fallible per-key loads with single-flight semantics:
// at most one goroutine executes fn per key, and concurrent callers block
// until it completes and receive the same (value, error).
type OnceCache[K comparable, V any] struct {
	m SyncMap[K, *onceEntry[V]]
}

// GetOrLoad returns the memoized result for key, running fn at most once.
func (c *OnceCache[K, V]) GetOrLoad(key K, fn func() (V, error)) (V, error) {
	if e, ok := c.m.Load(key); ok && e.done.Load() {
		return e.val, e.err
	}
	return c.getOrLoadSlow(key, fn)
}

//go:noinline
func (c *OnceCache[K, V]) getOrLoadSlow(key K, fn func() (V, error)) (V, error) {
	e, _ := c.m.LoadOrStore(key, &onceEntry[V]{})
	e.once.Do(func() {
		defer e.done.Store(true)
		e.val, e.err = fn()
	})
	return e.val, e.err
}
