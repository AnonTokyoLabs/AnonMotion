package ui

import (
	"math"
	"time"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

// AnimationOptions describes a spring or timed easing animation (matching TSX AnimationOptions).
type AnimationOptions struct {
	Spring    hk.SpringOptions
	Duration  time.Duration
	Ease      hk.Easing
	Delay     time.Duration
	Oklab     bool
	NonMotion bool
}

// Progress evaluates the normalized animation progress at elapsed time.
func (a AnimationOptions) Progress(elapsed time.Duration) float32 {
	if a.Delay > 0 {
		elapsed -= a.Delay
		if elapsed <= 0 {
			return 0
		}
	}
	if a.Duration > 0 && a.Spring == (hk.SpringOptions{}) {
		if elapsed >= a.Duration {
			return 1
		}
		t := float32(elapsed) / float32(a.Duration)
		ease := a.Ease
		if ease == nil {
			ease = hk.EaseOut
		}
		return ease(t)
	}
	sp := a.Spring
	if sp == (hk.SpringOptions{}) {
		sp = hk.Smooth
	}
	return float32(sp.Progress(elapsed))
}

// Done reports whether the animation has settled at elapsed time.
func (a AnimationOptions) Done(elapsed time.Duration) bool {
	if a.Delay > 0 {
		elapsed -= a.Delay
		if elapsed <= 0 {
			return false
		}
	}
	if a.Duration > 0 && a.Spring == (hk.SpringOptions{}) {
		return elapsed >= a.Duration
	}
	sp := a.Spring
	if sp == (hk.SpringOptions{}) {
		sp = hk.Smooth
	}
	settle := sp.SettleTime()
	return settle > 0 && elapsed >= settle
}

// TransitionOptions configures declarative enter/exit/layout/color transitions
// on an Element (matching TSX TransitionOptions).
type TransitionOptions struct {
	Animation    AnimationOptions
	Enter        *Transform
	EnterOpacity *float32
	EnterBlur    float32
	Exit         *Transform
	ExitOpacity  *float32
	ExitBlur     float32
	Position     bool
	Size         bool
	Colors       bool
	Shadows      bool
	Width        bool
	Height       bool
	Opacity      bool
	Pose         bool
	Fly          bool
	Match        string
}

// ContentTransitionOptions configures morph, numeric roll, or cross-fade
// transitions on Text elements (matching TSX ContentTransitionOptions).
type ContentTransitionOptions struct {
	Numeric   bool
	Morph     bool
	Animation AnimationOptions
}

// PoseOptions configures a spring/timed transform target pose on an Element
// (matching TSX PoseOptions).
type PoseOptions struct {
	Target    Transform
	Animation AnimationOptions
}

type contentTrack struct {
	lastText   string
	oldText    string
	lastLayout *hk.TextLayout
	oldLayout  *hk.TextLayout
	lastColor  hk.Color
	lastFrameX float32
	lastFrameY float32
	lastNow    time.Duration
	morph      hk.TextMorph
	start      time.Duration
	anim       AnimationOptions
	active     bool
	morphing   bool
	numeric    bool
	seen       bool
}

type elementTrack struct {
	seen         bool
	enterStart   time.Duration
	lastBox      hk.Rect
	posStart     time.Duration
	fromX, fromY float32
	posActive    bool
	lastBG       hk.Color
	bgStart      time.Duration
	fromBG       hk.Color
	bgActive     bool
	lastPose     Transform
	fromPose     Transform
	poseStart    time.Duration
	poseActive   bool
}

// AnimStore maintains deterministic frame-to-frame animation state for stateful
// UI compositions (ContentTransition morph/numeric, Transition, Pose).
type AnimStore struct {
	contents  map[string]*contentTrack
	elements  map[string]*elementTrack
	LastFrame int
}

// NewAnimStore creates an empty AnimStore.
func NewAnimStore() *AnimStore {
	return &AnimStore{
		contents:  make(map[string]*contentTrack),
		elements:  make(map[string]*elementTrack),
		LastFrame: -1,
	}
}

// Reset clears all animation tracks and resets LastFrame.
func (s *AnimStore) Reset() {
	clear(s.contents)
	clear(s.elements)
	s.LastFrame = -1
}

func (s *AnimStore) contentFor(key string) *contentTrack {
	tr := s.contents[key]
	if tr == nil {
		tr = &contentTrack{}
		s.contents[key] = tr
	}
	return tr
}

func (s *AnimStore) elementFor(key string) *elementTrack {
	tr := s.elements[key]
	if tr == nil {
		tr = &elementTrack{}
		s.elements[key] = tr
	}
	return tr
}

// IsTransitioning reports whether key currently has an active content or element transition.
func (s *AnimStore) IsTransitioning(key string, now time.Duration) bool {
	if s == nil || key == "" {
		return false
	}
	if ct := s.contents[key]; ct != nil && ct.active && !ct.anim.Done(now-ct.start) {
		return true
	}
	if tr := s.elements[key]; tr != nil && (tr.posActive || tr.bgActive || tr.poseActive) {
		return true
	}
	return false
}

func lerp32(a, b, t float32) float32 { return a + (b-a)*t }

func lerpTransform(a, b Transform, k float32) Transform {
	one := func(v float32) float32 {
		if v == 0 {
			return 1
		}
		return v
	}
	out := Transform{
		X:           lerp32(a.X, b.X, k),
		Y:           lerp32(a.Y, b.Y, k),
		Z:           lerp32(a.Z, b.Z, k),
		XPercent:    lerp32(a.XPercent, b.XPercent, k),
		YPercent:    lerp32(a.YPercent, b.YPercent, k),
		Scale:       lerp32(one(a.Scale), one(b.Scale), k),
		ScaleX:      lerp32(one(a.ScaleX), one(b.ScaleX), k),
		ScaleY:      lerp32(one(a.ScaleY), one(b.ScaleY), k),
		Rotate:      lerp32(a.Rotate, b.Rotate, k),
		RotateX:     lerp32(a.RotateX, b.RotateX, k),
		RotateY:     lerp32(a.RotateY, b.RotateY, k),
		SkewX:       lerp32(a.SkewX, b.SkewX, k),
		SkewY:       lerp32(a.SkewY, b.SkewY, k),
		Perspective: b.Perspective,
		OriginX:     b.OriginX,
		OriginY:     b.OriginY,
		OriginXSet:  b.OriginXSet,
		OriginYSet:  b.OriginYSet,
	}
	if out.Perspective == 0 {
		out.Perspective = a.Perspective
	}
	if math.Abs(float64(out.Scale-1)) < 1e-5 {
		out.Scale = 0
	}
	if math.Abs(float64(out.ScaleX-1)) < 1e-5 {
		out.ScaleX = 0
	}
	if math.Abs(float64(out.ScaleY-1)) < 1e-5 {
		out.ScaleY = 0
	}
	return out
}
