// Package ui implements AnonMotion's per-frame flexbox element tree, layout
// solver, declarative motion tracks, and painting onto a haruhikage.Painter.
package ui

import (
	"runtime"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/glass"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/AnonTokyoLabs/haruhikage/math/lin"
)

// LenKind specifies how a Length is resolved during layout.
type LenKind uint8

const (
	LenAuto LenKind = iota
	LenPx
	LenPct
	LenFill
)

// Length represents a CSS-like dimension (auto, px, %, or fill).
type Length struct {
	Kind LenKind
	Val  float32
}

// Px returns a fixed pixel Length.
func Px(v float32) Length { return Length{Kind: LenPx, Val: v} }

// Pct returns a percentage Length relative to the containing block.
func Pct(v float32) Length { return Length{Kind: LenPct, Val: v} }

// Fill returns a Length that fills 100% of the containing block.
func Fill() Length { return Length{Kind: LenFill} }

// IsSet reports whether the length is non-auto.
func (l Length) IsSet() bool { return l.Kind != LenAuto }

// Resolve resolves l against a containing block size base.
func (l Length) Resolve(base float32) (float32, bool) {
	switch l.Kind {
	case LenPx:
		return l.Val, true
	case LenPct:
		if base >= layoutInf {
			return 0, false
		}
		return base * l.Val / 100, true
	case LenFill:
		if base >= layoutInf {
			return 0, false
		}
		return base, true
	default:
		return 0, false
	}
}

// Align matches TSX Align ("start" | "center" | "end" | "stretch" | "between" | "around" | "evenly").
type Align uint8

const (
	AlignNone Align = iota
	AlignStart
	AlignCenter
	AlignEnd
	AlignStretch
	AlignBetween
	AlignAround
	AlignEvenly
)

// FlexDirection matches TSX flexDirection ("column" | "column-reverse" | "row" | "row-reverse").
type FlexDirection uint8

const (
	FlexColumn FlexDirection = iota
	FlexColumnReverse
	FlexRow
	FlexRowReverse
)

// IsRow reports whether the main axis is horizontal.
func (d FlexDirection) IsRow() bool { return d == FlexRow || d == FlexRowReverse }

// IsReverse reports whether items are laid out in reverse main-axis order.
func (d FlexDirection) IsReverse() bool { return d == FlexRowReverse || d == FlexColumnReverse }

// WrapMode matches TSX flexWrap ("nowrap" | "wrap" | "wrap-reverse").
type WrapMode uint8

const (
	WrapNone WrapMode = iota
	WrapNormal
	WrapReverse
)

// Shadow configures an outer or inset rounded-rect shadow (matching TSX `shadow`).
type Shadow struct {
	X, Y, Blur, Spread float32
	Color              hk.Color
	Inset              bool
}

// Transform describes a 2D/3D projective transform step or pose.
type Transform struct {
	X, Y, Z            float32
	XPercent, YPercent float32
	Scale              float32
	ScaleX, ScaleY     float32
	Rotate             float32
	RotateX, RotateY   float32
	SkewX, SkewY       float32
	Perspective        float32
	OriginX, OriginY   float32
	OriginXSet         bool
	OriginYSet         bool
}

// IsZero reports whether the transform performs no geometric change.
func (t *Transform) IsZero() bool {
	return t.X == 0 && t.Y == 0 && t.Z == 0 &&
		t.XPercent == 0 && t.YPercent == 0 &&
		t.Scale == 0 && t.ScaleX == 0 && t.ScaleY == 0 &&
		t.Rotate == 0 && t.RotateX == 0 && t.RotateY == 0 &&
		t.SkewX == 0 && t.SkewY == 0 && t.Perspective == 0
}

// Style holds layout, visual, transform, and inherited typography properties
// for an Element (mirroring StyleProps).
type Style struct {
	// Layout
	Width, Height        Length
	MinWidth, MaxWidth   Length
	MinHeight, MaxHeight Length
	FlexDirection        FlexDirection
	FlexWrap             WrapMode
	FlexGrow             float32
	FlexShrink           float32
	FlexShrinkSet        bool
	NoShrink             bool
	FlexBasis            Length
	Gap                  float32
	Align                Align
	AlignSelf            Align
	Justify              Align
	Absolute             bool
	Top, Right           Length
	Bottom, Left         Length
	Padding              [4]float32 // T, R, B, L
	Margin               [4]float32 // T, R, B, L
	ZIndex               int
	ZIndexSet            bool
	Clip                 bool
	Hidden               bool

	// Visual
	Background   hk.Color
	Gradient     *hk.LinearGradient
	BorderWidth  float32
	BorderColor  hk.Color
	BorderRadius [4]float32 // TL, TR, BR, BL
	Shadow       *Shadow
	Opacity      float32
	OpacitySet   bool
	Blur         float32
	Glass        *glass.Glass
	BackdropBlur *glass.Blur
	Effects      []hk.LayerEffect

	// Transforms
	Pose           Transform
	Transforms     []Transform
	BackfaceHidden bool

	// Typography (inherited)
	FontFamily       string
	FontSize         float32
	FontWeight       int
	Italic           bool
	ItalicSet        bool
	TextColor        hk.Color
	TextAlign        hk.TextAlign
	TextAlignSet     bool
	LetterSpacing    float32
	LetterSpacingSet bool
	LineHeight       float32
	Underline        bool
	UnderlineSet     bool
	Strikethrough    bool
	StrikethroughSet bool
	NoWrap           bool
	NoWrapSet        bool
	MaxLines         int
	SingleLine       bool
	TextStroke       *hk.TextStrokeSpec
	TextShadow       *hk.TextShadowSpec
}

// Edges returns the combined padding + border widths (left, top, right, bottom).
func (s *Style) Edges() (l, t, r, b float32) {
	bw := s.BorderWidth
	return s.Padding[3] + bw, s.Padding[0] + bw, s.Padding[1] + bw, s.Padding[2] + bw
}

// Borders returns the uniform 4-side border widths array.
func (s *Style) Borders() [4]float32 {
	if s.BorderWidth <= 0 {
		return [4]float32{}
	}
	w := s.BorderWidth
	return [4]float32{w, w, w, w}
}

// ShrinkFactor returns the effective flex-shrink factor (default 1, 0 if NoShrink).
func (s *Style) ShrinkFactor() float32 {
	if s.NoShrink {
		return 0
	}
	if s.FlexShrinkSet {
		return max(s.FlexShrink, 0)
	}
	return 1
}

// SetPadding sets CSS shorthand padding (1, 2, 3, or 4 values: T, R, B, L).
func (s *Style) SetPadding(vals []float32) {
	switch len(vals) {
	case 1:
		s.Padding = [4]float32{vals[0], vals[0], vals[0], vals[0]}
	case 2:
		s.Padding = [4]float32{vals[0], vals[1], vals[0], vals[1]}
	case 3:
		s.Padding = [4]float32{vals[0], vals[1], vals[2], vals[1]}
	default:
		if len(vals) >= 4 {
			s.Padding = [4]float32{vals[0], vals[1], vals[2], vals[3]}
		}
	}
}

// SetMargin sets CSS shorthand margin (1, 2, 3, or 4 values: T, R, B, L).
func (s *Style) SetMargin(vals []float32) {
	switch len(vals) {
	case 1:
		s.Margin = [4]float32{vals[0], vals[0], vals[0], vals[0]}
	case 2:
		s.Margin = [4]float32{vals[0], vals[1], vals[0], vals[1]}
	case 3:
		s.Margin = [4]float32{vals[0], vals[1], vals[2], vals[1]}
	default:
		if len(vals) >= 4 {
			s.Margin = [4]float32{vals[0], vals[1], vals[2], vals[3]}
		}
	}
}

// SetBorderRadius sets CSS shorthand corner radii (1, 2, 3, or 4 values: TL, TR, BR, BL).
func (s *Style) SetBorderRadius(vals []float32) {
	switch len(vals) {
	case 1:
		s.BorderRadius = [4]float32{vals[0], vals[0], vals[0], vals[0]}
	case 2:
		s.BorderRadius = [4]float32{vals[0], vals[1], vals[0], vals[1]}
	case 3:
		s.BorderRadius = [4]float32{vals[0], vals[1], vals[2], vals[1]}
	default:
		if len(vals) >= 4 {
			s.BorderRadius = [4]float32{vals[0], vals[1], vals[2], vals[3]}
		}
	}
}

// Theme defines default palette and typography metrics for layout containers and text.
type Theme struct {
	Dark       bool
	Background hk.Color
	Surface    hk.Color
	Border     hk.Color
	Text       hk.Color
	TextMuted  hk.Color
	Accent     hk.Color
	AccentText hk.Color
	Radius     float32
	FontSize   float32
	FontFamily string
}

func defaultFontSize() float32 {
	if runtime.GOOS == "darwin" {
		return 13
	}
	return 14
}

// ThemeFor returns the default Dark or Light theme.
func ThemeFor(dark bool) *Theme {
	if dark {
		return &Theme{
			Dark:       true,
			Background: hk.RGB(0x18, 0x18, 0x1b),
			Surface:    hk.RGB(0x27, 0x27, 0x2a),
			Border:     hk.RGB(0x3f, 0x3f, 0x46),
			Text:       hk.RGB(0xf4, 0xf4, 0xf5),
			TextMuted:  hk.RGB(0xa1, 0xa1, 0xaa),
			Accent:     hk.RGB(0x3b, 0x82, 0xf6),
			AccentText: hk.RGB(0xff, 0xff, 0xff),
			Radius:     6,
			FontSize:   defaultFontSize(),
		}
	}
	return &Theme{
		Dark:       false,
		Background: hk.RGB(0xff, 0xff, 0xff),
		Surface:    hk.RGB(0xf4, 0xf4, 0xf5),
		Border:     hk.RGB(0xd9, 0xd9, 0xde),
		Text:       hk.RGB(0x18, 0x18, 0x1b),
		TextMuted:  hk.RGB(0x71, 0x71, 0x7a),
		Accent:     hk.RGB(0x25, 0x63, 0xeb),
		AccentText: hk.RGB(0xff, 0xff, 0xff),
		Radius:     6,
		FontSize:   defaultFontSize(),
	}
}

// ElementKind identifies whether an Element is a box container, text leaf, or image leaf.
type ElementKind uint8

const (
	KindBox ElementKind = iota
	KindText
	KindImage
)

// Element is a single node in the per-frame UI tree laid out and painted
// directly onto a haruhikage.Painter.
type Element struct {
	Kind     ElementKind
	Parent   *Element
	Children []*Element
	Style    Style

	// Content for leaf kinds
	Text           string
	ImageSrc       hk.ImageSource
	ObjectFit      hk.Fit
	ImageGrayscale bool
	Draw           func(p *hk.Painter, r geom.Rect)
	DrawOver       func(p *hk.Painter, r geom.Rect)

	// Animation metadata (mirroring BaseElementProps)
	Key               string
	Transition        *TransitionOptions
	ContentTransition *ContentTransitionOptions
	Pose              *PoseOptions

	// Computed layout (relative to parent border box)
	X, Y, W, H float32

	// Layout caches (valid for the current frame pass)
	measuredW   bool
	imax, imin  float32
	shapedW     float32
	shapedValid bool
	shaped      *hk.TextLayout
	resolvedTS  resolvedTextStyle
	tsResolved  bool
}

type resolvedTextStyle struct {
	ts            hk.TextStyle
	color         hk.Color
	underline     bool
	strikethrough bool
	stroke        *hk.TextStrokeSpec
	shadow        *hk.TextShadowSpec
}

// Box creates a column flex container element (matching TSX <Box> / <div>).
func Box() *Element {
	return &Element{Kind: KindBox}
}

// Column creates a column flex container element (matching TSX <Column>).
func Column() *Element {
	return &Element{Kind: KindBox}
}

// Row creates a row flex container element with center cross-axis alignment (matching TSX <Row>).
func Row() *Element {
	el := &Element{Kind: KindBox}
	el.Style.FlexDirection = FlexRow
	el.Style.Align = AlignCenter
	return el
}

// Layer creates an absolutely positioned full-bleed overlay container (matching TSX <Layer> / <AbsoluteFill>).
func Layer() *Element {
	el := &Element{Kind: KindBox}
	el.Style.Absolute = true
	el.Style.Top = Px(0)
	el.Style.Right = Px(0)
	el.Style.Bottom = Px(0)
	el.Style.Left = Px(0)
	return el
}

// Spacer creates a flexible spacer element with FlexGrow=1 (matching TSX <Spacer>).
func Spacer() *Element {
	el := &Element{Kind: KindBox}
	el.Style.FlexGrow = 1
	return el
}

// Text creates a text leaf element (matching TSX <Text> / <span>).
func Text(s string) *Element {
	return &Element{Kind: KindText, Text: s}
}

// Image creates an image leaf element sized to src's intrinsic dimensions (matching TSX <Img> / <Image> / <img>).
func Image(src hk.ImageSource) *Element {
	el := &Element{Kind: KindImage, ImageSrc: src, ObjectFit: hk.Contain}
	iw, ih := hk.ImageSize(src)
	if iw > 0 || ih > 0 {
		el.Style.Width = Px(max(iw, 0.01))
		el.Style.Height = Px(max(ih, 0.01))
	}
	return el
}

// Add attaches child to el and returns child.
func (el *Element) Add(child *Element) *Element {
	if child == nil {
		return nil
	}
	child.Parent = el
	el.Children = append(el.Children, child)
	return child
}

// --- 2D & 3D Transform matrix math ---

func stepMatrix4(t *Transform, w, h float32) lin.Mat4f64 {
	m := lin.Translate4f64(float64(t.X+t.XPercent/100*w), float64(t.Y+t.YPercent/100*h), 0)
	if t.Perspective > 0 {
		m = m.Mul(lin.Perspective4f64(float64(t.Perspective)))
	}
	if t.Z != 0 {
		m = m.Mul(lin.Translate4f64(0, 0, float64(t.Z)))
	}
	if t.RotateY != 0 {
		m = m.Mul(lin.RotateY4f64(float64(t.RotateY)))
	}
	if t.RotateX != 0 {
		m = m.Mul(lin.RotateX4f64(float64(t.RotateX)))
	}
	if t.Rotate != 0 {
		m = m.Mul(lin.RotateZ4f64(float64(t.Rotate)))
	}
	if t.SkewX != 0 || t.SkewY != 0 {
		m = m.Mul(lin.Skew4f64(float64(t.SkewX), float64(t.SkewY)))
	}
	sx, sy := float64(t.Scale), float64(t.Scale)
	if sx == 0 {
		sx, sy = 1, 1
	}
	if t.ScaleX != 0 {
		sx *= float64(t.ScaleX)
	}
	if t.ScaleY != 0 {
		sy *= float64(t.ScaleY)
	}
	if sx != 1 || sy != 1 {
		m = m.Mul(lin.Scale4f64(sx, sy, 1))
	}
	return m
}

func flattenMat4(m lin.Mat4f64) (geom.Matrix, bool) {
	a, b, c, d, x, y, g, h, behind, ok := m.Flatten2D()
	if !ok {
		return geom.Matrix{}, false
	}
	return geom.Matrix{A: a, B: b, C: c, D: d, X: x, Y: y, G: g, H: h, Behind: behind}, true
}

// computeElementMatrix computes the combined 2D/3D projective transform matrix
// for st over box r. Returns (matrix, hasTransform, hiddenByBackface).
func computeElementMatrix(st *Style, r geom.Rect, extraDX, extraDY float32) (geom.Matrix, bool, bool) {
	hasList := len(st.Transforms) > 0
	hasPose := !st.Pose.IsZero() || extraDX != 0 || extraDY != 0
	if !hasList && !hasPose {
		return geom.Identity, false, false
	}
	ox, oy := r.X+r.W/2, r.Y+r.H/2
	if st.Pose.OriginXSet {
		ox = r.X + st.Pose.OriginX*r.W
	}
	if st.Pose.OriginYSet {
		oy = r.Y + st.Pose.OriginY*r.H
	}
	m := lin.Identity4f64()
	if hasList {
		for i := range st.Transforms {
			m = stepMatrix4(&st.Transforms[i], r.W, r.H).Mul(m)
		}
	}
	if hasPose {
		p := st.Pose
		p.X += extraDX
		p.Y += extraDY
		m = stepMatrix4(&p, r.W, r.H).Mul(m)
	}
	if st.BackfaceHidden && m.FacesAway() {
		return geom.Matrix{}, false, true
	}
	flat, ok := flattenMat4(m)
	if !ok {
		return geom.Matrix{}, false, true
	}
	if flat == geom.Identity && !flat.Behind {
		return geom.Identity, false, false
	}
	// Wrap around pivot (ox, oy): T(ox, oy) * flat * T(-ox, -oy)
	res := geom.Translation(-ox, -oy).Then(flat).Then(geom.Translation(ox, oy))
	res.Behind = flat.Behind
	return res, true, false
}
