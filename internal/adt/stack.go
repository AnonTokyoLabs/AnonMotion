package adt

// Stack is a lightweight slice-backed LIFO stack that zeros popped/reset slots
// so pointer-bearing elements are not retained by the backing array.
type Stack[T any] []T

// Push appends v onto the top of the stack.
func (s *Stack[T]) Push(v T) {
	*s = append(*s, v)
}

// Pop removes and returns the top element, or the zero value and false if empty.
func (s *Stack[T]) Pop() (T, bool) {
	st := *s
	n := len(st)
	if n == 0 {
		var zero T
		return zero, false
	}
	v := st[n-1]
	var zero T
	st[n-1] = zero
	*s = st[:n-1]
	return v, true
}

// Peek returns the top element without removing it, or zero and false if empty.
func (s Stack[T]) Peek() (T, bool) {
	if len(s) == 0 {
		var zero T
		return zero, false
	}
	return s[len(s)-1], true
}

// Top returns a pointer to the top element for in-place inspection/mutation,
// or nil if the stack is empty.
func (s Stack[T]) Top() *T {
	if len(s) == 0 {
		return nil
	}
	return &s[len(s)-1]
}

// Len returns the number of elements in the stack.
func (s Stack[T]) Len() int { return len(s) }

// IsEmpty reports whether the stack is empty.
func (s Stack[T]) IsEmpty() bool { return len(s) == 0 }

// Reset clears all elements while preserving the underlying slice capacity.
func (s *Stack[T]) Reset() {
	clear(*s)
	*s = (*s)[:0]
}
