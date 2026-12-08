package adt

import "sync"

// SyncMap is a type-safe generic wrapper around sync.Map.
type SyncMap[K comparable, V any] struct {
	m sync.Map
}

// Load returns the value stored for key, or zero and false if not present.
func (s *SyncMap[K, V]) Load(key K) (V, bool) {
	raw, ok := s.m.Load(key)
	if !ok {
		var zero V
		return zero, false
	}
	return raw.(V), true
}

// Store sets the value for key.
func (s *SyncMap[K, V]) Store(key K, val V) {
	s.m.Store(key, val)
}

// LoadOrStore returns the existing value for key if present, or stores and
// returns val otherwise. loaded is true if the value was loaded.
func (s *SyncMap[K, V]) LoadOrStore(key K, val V) (actual V, loaded bool) {
	raw, loaded := s.m.LoadOrStore(key, val)
	return raw.(V), loaded
}

// LoadOrCompute returns the cached value for key, invoking fn to compute and
// store it on a cache miss. Concurrent callers for the same missing key may
// both run fn; only the first stored value is returned.
func (s *SyncMap[K, V]) LoadOrCompute(key K, fn func() V) V {
	if v, ok := s.Load(key); ok {
		return v
	}
	v := fn()
	actual, _ := s.LoadOrStore(key, v)
	return actual
}

// Delete removes key from the map.
func (s *SyncMap[K, V]) Delete(key K) {
	s.m.Delete(key)
}

// Range calls fn sequentially for each key and value present in the map.
// If fn returns false, iteration stops.
func (s *SyncMap[K, V]) Range(fn func(K, V) bool) {
	s.m.Range(func(k, v any) bool {
		return fn(k.(K), v.(V))
	})
}

type onceEntry[V any] struct {
	once sync.Once
	val  V
	err  error
}

// OnceCache memoizes fallible per-key loads with single-flight semantics:
// at most one goroutine executes fn per key, and concurrent callers block
// until it completes and receive the same (value, error).
type OnceCache[K comparable, V any] struct {
	m sync.Map
}

// GetOrLoad returns the memoized result for key, running fn at most once.
func (c *OnceCache[K, V]) GetOrLoad(key K, fn func() (V, error)) (V, error) {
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
