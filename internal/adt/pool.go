package adt

import "sync"

// Pool is a type-safe generic wrapper around sync.Pool.
type Pool[T any] struct {
	p sync.Pool
}

// NewPool creates a Pool using newFn to construct values when the pool is empty.
func NewPool[T any](newFn func() T) *Pool[T] {
	return &Pool[T]{
		p: sync.Pool{
			New: func() any { return newFn() },
		},
	}
}

// Get retrieves an item from the pool or constructs one via New.
func (p *Pool[T]) Get() T {
	v := p.p.Get()
	if v == nil {
		var zero T
		return zero
	}
	return v.(T)
}

// Put returns v to the pool for reuse.
func (p *Pool[T]) Put(v T) {
	p.p.Put(v)
}
