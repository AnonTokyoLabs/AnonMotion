package adt

import "sync"

// BoundedCache is a thread-safe generic cache with an optional maximum entry
// cap, either FIFO ring-buffer eviction or whole-map clear on overflow, and
// optional serialized computation on cache misses.
type BoundedCache[K comparable, V any] struct {
	mu          sync.RWMutex
	computeMu   sync.Mutex
	m           map[K]V
	ring        []K
	head        int
	count       int
	maxEntries  int
	fifo        bool
	singleEntry bool
}

// BoundedCacheOptions configures a BoundedCache.
type BoundedCacheOptions struct {
	InitCap     int  // initial map capacity hint
	MaxEntries  int  // <= 0 means unbounded
	FIFO        bool // true: O(1) ring-buffer FIFO eviction; false: clear on overflow
	SingleEntry bool // true: serialize miss computations via an internal mutex
}

// NewBoundedCache creates a new BoundedCache with opts.
func NewBoundedCache[K comparable, V any](opts BoundedCacheOptions) *BoundedCache[K, V] {
	c := &BoundedCache[K, V]{
		m:           make(map[K]V, max(0, opts.InitCap)),
		maxEntries:  opts.MaxEntries,
		fifo:        opts.FIFO,
		singleEntry: opts.SingleEntry,
	}
	if opts.FIFO && opts.MaxEntries > 0 {
		c.ring = make([]K, opts.MaxEntries)
	}
	return c
}

// Get looks up key in the cache.
func (c *BoundedCache[K, V]) Get(key K) (V, bool) {
	c.mu.RLock()
	v, ok := c.m[key]
	c.mu.RUnlock()
	return v, ok
}

// Put stores val under key, evicting according to the configured policy if full.
func (c *BoundedCache[K, V]) Put(key K, val V) {
	c.mu.Lock()
	c.putLocked(key, val)
	c.mu.Unlock()
}

func (c *BoundedCache[K, V]) putLocked(key K, val V) {
	if _, exists := c.m[key]; exists {
		c.m[key] = val
		return
	}
	if c.maxEntries > 0 {
		if c.fifo {
			if c.count >= c.maxEntries {
				evictKey := c.ring[c.head]
				delete(c.m, evictKey)
				c.ring[c.head] = key
				c.head = (c.head + 1) % c.maxEntries
			} else {
				tail := (c.head + c.count) % c.maxEntries
				c.ring[tail] = key
				c.count++
			}
		} else if len(c.m) >= c.maxEntries {
			clear(c.m)
		}
	}
	c.m[key] = val
}

// GetOrCompute returns the cached value for key, or calls compute() on miss.
// If compute returns store=true, the returned value is cached under key.
func (c *BoundedCache[K, V]) GetOrCompute(key K, compute func() (V, bool)) V {
	if v, ok := c.Get(key); ok {
		return v
	}
	if c.singleEntry {
		c.computeMu.Lock()
		defer c.computeMu.Unlock()
		if v, ok := c.Get(key); ok {
			return v
		}
	}
	v, store := compute()
	if !store {
		return v
	}
	c.mu.Lock()
	c.putLocked(key, v)
	c.mu.Unlock()
	return v
}

// Len returns the number of entries currently cached.
func (c *BoundedCache[K, V]) Len() int {
	c.mu.RLock()
	n := len(c.m)
	c.mu.RUnlock()
	return n
}

// Clear removes all entries from the cache.
func (c *BoundedCache[K, V]) Clear() {
	c.mu.Lock()
	clear(c.m)
	clear(c.ring)
	c.head = 0
	c.count = 0
	c.mu.Unlock()
}
