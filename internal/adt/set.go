package adt

import "iter"

// Set is a generic hash set backed by a Go map.
// Read-only methods (Has, HasAny, Len, IsEmpty, Clone, All, Slice, Union,
// Intersect, Diff) are safe on a nil Set.
type Set[T comparable] map[T]struct{}

// NewSet creates a Set initialized with elems.
func NewSet[T comparable](elems ...T) Set[T] {
	s := make(Set[T], len(elems))
	for _, v := range elems {
		s[v] = struct{}{}
	}
	return s
}

// NewSetWithCap creates an empty Set with initial map capacity hint n.
func NewSetWithCap[T comparable](n int) Set[T] {
	return make(Set[T], n)
}

// Add inserts v into the set.
func (s Set[T]) Add(v T) {
	s[v] = struct{}{}
}

// AddAll inserts all elems into the set.
func (s Set[T]) AddAll(elems ...T) {
	for _, v := range elems {
		s[v] = struct{}{}
	}
}

// AddNew inserts v into the set and reports whether v was not previously present.
func (s Set[T]) AddNew(v T) bool {
	if _, ok := s[v]; ok {
		return false
	}
	s[v] = struct{}{}
	return true
}

// Delete removes v from the set.
func (s Set[T]) Delete(v T) {
	delete(s, v)
}

// Clear removes all elements from the set while retaining map storage.
func (s Set[T]) Clear() {
	clear(s)
}

// Has reports whether v is in the set.
func (s Set[T]) Has(v T) bool {
	if len(s) == 0 {
		return false
	}
	_, ok := s[v]
	return ok
}

// HasAny reports whether at least one element of elems is in the set.
func (s Set[T]) HasAny(elems ...T) bool {
	if len(s) == 0 {
		return false
	}
	for _, v := range elems {
		if _, ok := s[v]; ok {
			return true
		}
	}
	return false
}

// Len returns the number of elements in the set.
func (s Set[T]) Len() int { return len(s) }

// IsEmpty reports whether the set contains no elements.
func (s Set[T]) IsEmpty() bool { return len(s) == 0 }

// Clone returns a shallow copy of the set. Cloning a nil or empty set returns
// a non-nil empty set ready for mutation.
func (s Set[T]) Clone() Set[T] {
	out := make(Set[T], len(s))
	for k := range s {
		out[k] = struct{}{}
	}
	return out
}

// Merge inserts all elements from other into s.
func (s Set[T]) Merge(other Set[T]) {
	for k := range other {
		s[k] = struct{}{}
	}
}

// Union returns a new set containing all elements present in s or other.
func (s Set[T]) Union(other Set[T]) Set[T] {
	out := make(Set[T], len(s)+len(other))
	for k := range s {
		out[k] = struct{}{}
	}
	for k := range other {
		out[k] = struct{}{}
	}
	return out
}

// Intersect returns a new set containing elements present in both s and other.
func (s Set[T]) Intersect(other Set[T]) Set[T] {
	small, large := s, other
	if len(other) < len(s) {
		small, large = other, s
	}
	out := make(Set[T], len(small))
	for k := range small {
		if _, ok := large[k]; ok {
			out[k] = struct{}{}
		}
	}
	return out
}

// Diff returns a new set containing elements in s that are not in other.
func (s Set[T]) Diff(other Set[T]) Set[T] {
	out := make(Set[T], len(s))
	for k := range s {
		if _, ok := other[k]; !ok {
			out[k] = struct{}{}
		}
	}
	return out
}

// All returns an iterator over all elements in the set.
func (s Set[T]) All() iter.Seq[T] {
	return func(yield func(T) bool) {
		for k := range s {
			if !yield(k) {
				return
			}
		}
	}
}

// Slice returns the set's elements as a newly allocated slice.
func (s Set[T]) Slice() []T {
	if len(s) == 0 {
		return nil
	}
	out := make([]T, 0, len(s))
	for k := range s {
		out = append(out, k)
	}
	return out
}
