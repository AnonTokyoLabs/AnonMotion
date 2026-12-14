package engine

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/MoeForge/moejs/engine"
)

// parseColor safely parses CSS-like color strings (#rgb, #rgba, #rrggbb,
// #rrggbbaa, rgb(...), rgba(...), oklch(...), transparent) without panicking.
func parseColor(s string) (hk.Color, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return hk.Color{}, nil
	}
	if strings.EqualFold(s, "transparent") {
		return hk.Transparent, nil
	}
	if s[0] == '#' {
		hex := s[1:]
		n := len(hex)
		if n != 3 && n != 4 && n != 6 && n != 8 {
			return hk.Color{}, fmt.Errorf("invalid hex color %q", s)
		}
		short := n <= 4
		ch := [4]uint8{0, 0, 0, 255}
		step := 2
		if short {
			step = 1
		}
		for i := 0; i < n/step; i++ {
			part := hex[i*step : (i+1)*step]
			if short {
				part += part
			}
			v, err := strconv.ParseUint(part, 16, 8)
			if err != nil {
				return hk.Color{}, fmt.Errorf("invalid hex color %q", s)
			}
			ch[i] = uint8(v)
		}
		if n == 3 || n == 6 {
			return hk.RGB(ch[0], ch[1], ch[2]), nil
		}
		return hk.RGBA(ch[0], ch[1], ch[2], float32(ch[3])/255.0), nil
	}

	lower := strings.ToLower(s)
	if strings.HasSuffix(lower, ")") {
		if strings.HasPrefix(lower, "rgba(") || strings.HasPrefix(lower, "rgb(") {
			hasA := lower[3] == 'a'
			inner := s[4:]
			if hasA {
				inner = s[5:]
			}
			parts := strings.Split(inner[:len(inner)-1], ",")
			want := 3
			if hasA {
				want = 4
			}
			if len(parts) == want {
				var vals [4]float64
				ok := true
				for i := range want {
					v, err := strconv.ParseFloat(strings.TrimSpace(parts[i]), 64)
					if err != nil {
						ok = false
						break
					}
					vals[i] = v
				}
				if ok {
					if hasA {
						return hk.RGBA(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2]), float32(vals[3])), nil
					}
					return hk.RGB(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2])), nil
				}
			}
		} else if strings.HasPrefix(lower, "oklch(") {
			inner := strings.TrimSpace(s[6 : len(s)-1])
			alpha := float32(1)
			if before, after, hasSlash := strings.Cut(inner, "/"); hasSlash {
				inner = strings.TrimSpace(before)
				if a, err := strconv.ParseFloat(strings.TrimSpace(after), 64); err == nil {
					alpha = float32(a)
				}
			}
			fields := strings.Fields(inner)
			if len(fields) == 3 {
				l, e1 := strconv.ParseFloat(strings.TrimSuffix(fields[0], "%"), 64)
				if strings.HasSuffix(fields[0], "%") {
					l /= 100
				}
				c, e2 := strconv.ParseFloat(fields[1], 64)
				h, e3 := strconv.ParseFloat(strings.TrimSuffix(fields[2], "deg"), 64)
				if e1 == nil && e2 == nil && e3 == nil {
					col := hk.Oklch(float32(l), float32(c), float32(h))
					if alpha < 1 {
						col = col.Alpha(alpha)
					}
					return col, nil
				}
			}
		}
	}
	if c, ok := cssNamedColors[lower]; ok {
		return c, nil
	}
	return hk.Color{}, fmt.Errorf("unsupported color format %q", s)
}

// userZIndexStride separates explicit user zIndex values so that implicit
// sibling stacking bands (used to preserve JSX paint order when in-flow
// elements follow absolute/<Layer>/<Sequence> siblings) never collide with
// explicit user zIndex values.
const userZIndexStride = 4096

func scaleUserZIndex(userZ, band int) int {
	const maxBand = userZIndexStride - 1
	b := max(0, min(band, maxBand))
	const maxUserZ = (math.MaxInt32 - maxBand) / userZIndexStride
	const minUserZ = math.MinInt32 / userZIndexStride
	uz := max(minUserZ, min(userZ, maxUserZ))
	return uz*userZIndexStride + b
}

// wrappedOuterProps are owned by the outermost GPU effect wrapper box of a
// multi-effect `effects={[e1, e2, ...]}` chain so that layout geometry,
// transforms, opacity, blur, and declarative transitions apply once to the
// final effected output rather than being duplicated or clipped inside an
// intermediate effect layer.
var wrappedOuterProps = adt.NewSet(
	"fill", "fillWidth", "fillHeight",
	"width", "w", "height", "h", "size",
	"widthPercent", "heightPercent",
	"minWidth", "maxWidth", "minHeight", "maxHeight",
	"grow", "flex", "flexGrow", "flexShrink", "flexBasis",
	"alignSelf", "margin", "m",
	"marginTop", "marginRight", "marginBottom", "marginLeft",
	"absolute", "position", "top", "right", "bottom", "left",
	"opacity", "blur",
	"transform",
	"translate", "translateX", "translateY", "translatePercent", "translateZ",
	"scale", "rotate", "rotateX", "rotateY", "skew",
	"transformOrigin", "perspective", "backfaceHidden",
	"transition", "pose",
)

// wrappedOuterLayerProps are owned by the outermost Layer of a multi-effect
// `<Layer effects={[e1, e2, ...]}>` chain.
var wrappedOuterLayerProps = adt.NewSet(
	"top", "right", "bottom", "left",
	"width", "w", "height", "h", "size",
	"widthPercent", "heightPercent",
	"minWidth", "maxWidth", "minHeight", "maxHeight",
	"margin", "m",
	"marginTop", "marginRight", "marginBottom", "marginLeft",
	"opacity", "blur",
	"transform",
	"translate", "translateX", "translateY", "translatePercent", "translateZ",
	"scale", "rotate", "rotateX", "rotateY", "skew",
	"transformOrigin", "perspective", "backfaceHidden",
	"transition", "pose",
)

var skipFillProp = adt.NewSet("fill")

func propStyleObj(r *engine.Realm, propsObj *engine.Object) *engine.Object {
	if propsObj == nil {
		return nil
	}
	if sv, ok := propVal(r, propsObj, keyStyle); ok && sv.IsObject() {
		return sv.AsObject()
	}
	return nil
}

func applyOuterObjProps(r *engine.Realm, el *ui.Element, obj *engine.Object, allowed, extraSkip adt.Set[string]) error {
	if obj == nil {
		return nil
	}
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if !allowed.Has(name) || extraSkip.Has(name) || name == "transition" || name == "pose" {
			continue
		}
		v, err := obj.Get(r, k, engine.ObjectValue(obj))
		if err != nil {
			return err
		}
		if !v.IsNullish() {
			if err := applySingleProp(r, &el.Style, name, v); err != nil {
				return err
			}
		}
	}
	return nil
}

// applyOuterProps applies the subset of props in allowed (minus extraSkip) onto
// the outermost wrapper element of a multi-effect chain.
func applyOuterProps(r *engine.Realm, el *ui.Element, propsObj *engine.Object, allowed, extraSkip adt.Set[string]) error {
	if propsObj == nil {
		return nil
	}
	if err := applyOuterObjProps(r, el, propsObj, allowed, extraSkip); err != nil {
		return err
	}
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if err := applyOuterObjProps(r, el, styleObj, allowed, extraSkip); err != nil {
			return err
		}
	}
	if allowed.Has("transition") {
		if tv, ok := propVal(r, propsObj, keyTransition); ok && tv.IsObject() {
			applyTransitionProp(r, el, tv.AsObject())
		}
	}
	if allowed.Has("pose") {
		if pv, ok := propVal(r, propsObj, keyPose); ok && pv.IsObject() {
			applyPoseProp(r, el, pv.AsObject())
		}
	}
	return nil
}

func formatColor(c hk.Color) string {
	s := c.SRGB()
	return fmt.Sprintf("#%02x%02x%02x%02x", s.R, s.G, s.B, s.A)
}

func clampU8(v float64) uint8 {
	if v <= 0 {
		return 0
	}
	if v >= 255 {
		return 255
	}
	return uint8(math.Round(v))
}

func parseImageFit(s string) hk.Fit {
	switch strings.ToLower(s) {
	case "contain":
		return hk.Contain
	case "fill", "stretch":
		return hk.FillBox
	case "none", "natural":
		return hk.NaturalSize
	default:
		return hk.Cover
	}
}

var alignTable = map[string]ui.Align{
	"start": ui.AlignStart, "flex-start": ui.AlignStart, "left": ui.AlignStart, "top": ui.AlignStart,
	"center": ui.AlignCenter,
	"end":    ui.AlignEnd, "flex-end": ui.AlignEnd, "right": ui.AlignEnd, "bottom": ui.AlignEnd,
	"stretch": ui.AlignStretch,
	"between": ui.AlignBetween, "space-between": ui.AlignBetween,
	"around": ui.AlignAround, "space-around": ui.AlignAround,
	"evenly": ui.AlignEvenly, "space-evenly": ui.AlignEvenly,
}

func parseAlign(s string) (ui.Align, bool) {
	a, ok := alignTable[strings.ToLower(s)]
	return a, ok
}

func alignToTextAlign(a ui.Align) (hk.TextAlign, bool) {
	switch a {
	case ui.AlignStart:
		return hk.AlignStart, true
	case ui.AlignCenter:
		return hk.AlignCenter, true
	case ui.AlignEnd:
		return hk.AlignEnd, true
	default:
		return hk.AlignStart, false
	}
}

func parseTextAlign(s string) (hk.TextAlign, bool) {
	a, ok := parseAlign(s)
	if !ok {
		return hk.AlignStart, false
	}
	return alignToTextAlign(a)
}

func presetSpring(name string) hk.SpringOptions {
	switch strings.ToLower(name) {
	case "smooth":
		return hk.Smooth
	case "bouncy":
		return hk.Bouncy
	default:
		return hk.Snappy
	}
}

func parseSpringObj(r *engine.Realm, o *engine.Object, fallback hk.SpringOptions) hk.SpringOptions {
	sp := fallback
	if preset, ok := propString(r, o, keyPreset); ok {
		sp = presetSpring(preset)
	}
	if ms, ok := propFloat(r, o, keyDurationMs); ok && ms > 0 {
		sp.Duration = time.Duration(ms * float64(time.Millisecond))
	} else if d, ok := propFloat(r, o, keyDuration); ok && d > 0 {
		sp.Duration = time.Duration(d * float64(time.Millisecond))
	}
	if b, ok := propFloat(r, o, keyBounce); ok {
		sp.Bounce = b
	}
	hasPhysical := false
	if m, ok := propFloat(r, o, keyMass); ok && m > 0 {
		sp.Mass, hasPhysical = m, true
	}
	if st, ok := propFloat(r, o, keyStiffness); ok && st > 0 {
		sp.Stiffness, hasPhysical = st, true
	}
	if da, ok := propFloat(r, o, keyDamping); ok && da > 0 {
		sp.Damping, hasPhysical = da, true
	}
	if hasPhysical {
		sp.Duration, sp.Bounce = 0, 0
		if sp.Mass <= 0 {
			sp.Mass = 1
		}
		if sp.Stiffness <= 0 {
			sp.Stiffness = 100
		}
		if sp.Damping <= 0 {
			sp.Damping = 10
		}
	}
	return sp
}

func parseEasingName(name string) hk.Easing {
	switch strings.ReplaceAll(strings.ToLower(strings.TrimSpace(name)), "-", "") {
	case "linear":
		return hk.Linear
	case "ease", "easein":
		return hk.EaseIn
	case "easeout":
		return hk.EaseOut
	case "easeinout":
		return hk.EaseInOut
	case "bounce":
		return hk.Bounce(hk.EaseOut)
	default:
		return nil
	}
}

func parseEasingVal(r *engine.Realm, v engine.Value) (hk.Easing, error) {
	if v.IsNullish() {
		return nil, nil
	}
	if v.IsString() {
		return parseEasingName(v.AsString().GoString()), nil
	}
	if v.IsObject() {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 4 {
			return hk.CubicBezier(float32(nums[0]), float32(nums[1]), float32(nums[2]), float32(nums[3])), nil
		}
	}
	return nil, nil
}

func parseAnimationVal(r *engine.Realm, v engine.Value) ui.AnimationOptions {
	if v.IsString() {
		return ui.AnimationOptions{Spring: presetSpring(v.AsString().GoString())}
	}
	if v.IsObject() {
		return parseAnimationObj(r, v.AsObject())
	}
	return ui.AnimationOptions{Spring: hk.Snappy}
}

func parseAnimationObj(r *engine.Realm, o *engine.Object) ui.AnimationOptions {
	var a ui.AnimationOptions
	if preset, ok := propString(r, o, keyPreset); ok {
		a.Spring = presetSpring(preset)
	}
	if spVal, ok := propVal(r, o, engine.InternKey("spring")); ok {
		if spVal.IsString() {
			a.Spring = presetSpring(spVal.AsString().GoString())
		} else if spVal.IsObject() {
			a.Spring = parseSpringObj(r, spVal.AsObject(), hk.Snappy)
		}
	}
	if d := propDurMs(r, o, "durationMs", 0); d > 0 {
		if a.Spring == (hk.SpringOptions{}) {
			a.Duration = d
		} else {
			a.Spring.Duration = d
		}
	}
	if ev, ok := propVal(r, o, keyEase); ok {
		a.Ease, _ = parseEasingVal(r, ev)
	} else if ev, ok := propVal(r, o, keyEasing); ok {
		a.Ease, _ = parseEasingVal(r, ev)
	}
	a.Delay = propDurMs(r, o, "delayMs", 0)
	a.Oklab = propBoolOr(r, o, "oklab", false)
	a.NonMotion = propBoolOr(r, o, "nonMotion", false)
	return a
}

var ignoredProps = adt.NewSet(
	"children", "key", "style", "motion", "transition", "contentTransition", "pose",
	"effect", "effects", "glass", "backdropBlur", "zIndex",
	"from", "duration", "durationInFrames", "offset", "layout", "name", "premountFor", "postmountFor", "times",
	"checked", "value", "min", "max", "src",
	"d", "trim", "stroke", "strokeWidth", "fillColor", "pathScale",
	"draw", "pixelWidth", "pixelHeight", "pixels", "shader", "uniforms", "fit", "alt", "className",
	"x", "y", "zoom", "rotation", "originX", "originY",
)

// applyProps applies layout, visual, typography, transform, and declarative
// motion properties from a JS props object onto a ui.Element.
func applyProps(vm *workerVM, el *ui.Element, propsObj *engine.Object) error {
	return applyPropsSkipping(vm, el, propsObj, nil)
}

// applyPropsSkipping is applyProps but also skips the property names in skip.
func applyPropsSkipping(vm *workerVM, el *ui.Element, propsObj *engine.Object, skip adt.Set[string]) error {
	if propsObj == nil {
		return nil
	}
	r := vm.rt.Realm()
	if err := applyPropsLoop(r, el, propsObj, true, skip); err != nil {
		return err
	}
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if err := applyPropsLoop(r, el, styleObj, false, skip); err != nil {
			return err
		}
	}

	if gv, ok := propVal(r, propsObj, engine.InternKey("glass")); ok && !gv.IsNullish() && !gv.IsFalse() {
		if err := applyGlassProp(vm, el, gv); err != nil {
			return err
		}
	}
	if bv, ok := propVal(r, propsObj, engine.InternKey("backdropBlur")); ok && !bv.IsNullish() {
		applyBackdropBlurProp(r, el, bv)
	}
	if ev, ok := propVal(r, propsObj, engine.InternKey("effect")); ok && !ev.IsNullish() {
		if err := applyEffectProp(vm, el, ev); err != nil {
			return err
		}
	}
	if !skip.Has("transition") {
		if tv, ok := propVal(r, propsObj, keyTransition); ok && tv.IsObject() {
			applyTransitionProp(r, el, tv.AsObject())
		}
	}
	if ctv, ok := propVal(r, propsObj, keyContentTrans); ok && ctv.IsObject() {
		applyContentTransitionProp(r, el, ctv.AsObject())
	}
	if !skip.Has("pose") {
		if pv, ok := propVal(r, propsObj, keyPose); ok && pv.IsObject() {
			applyPoseProp(r, el, pv.AsObject())
		}
	}
	if mv, ok := propVal(r, propsObj, keyMotion); ok && engine.IsCallable(mv) {
		if err := runMotionCallback(vm, el, mv); err != nil {
			return err
		}
	}
	return nil
}

func applyPropsLoop(r *engine.Realm, el *ui.Element, obj *engine.Object, skipReserved bool, extraSkip adt.Set[string]) error {
	var borderW float32
	var borderCol hk.Color
	hasBorderW, hasBorderCol := false, false
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if skipReserved {
			if ignoredProps.Has(name) {
				continue
			}
		} else if name == "zIndex" {
			continue
		}
		if extraSkip.Has(name) {
			continue
		}
		v, err := obj.Get(r, k, engine.ObjectValue(obj))
		if err != nil {
			return err
		}
		if v.IsNullish() {
			continue
		}
		if name == "borderWidth" {
			if n, ok := parseCSSPx(r, v); ok {
				borderW, hasBorderW = n, true
			}
			continue
		}
		if name == "borderColor" {
			if s, err := r.ToString(v); err == nil {
				c, err := parseColor(s.GoString())
				if err != nil {
					return err
				}
				borderCol, hasBorderCol = c, true
			}
			continue
		}
		if err := applySingleProp(r, &el.Style, name, v); err != nil {
			return err
		}
	}
	if hasBorderW || hasBorderCol {
		if hasBorderW {
			el.Style.BorderWidth = borderW
		} else if el.Style.BorderWidth <= 0 {
			el.Style.BorderWidth = 1
		}
		if hasBorderCol {
			el.Style.BorderColor = borderCol
		}
	}
	return nil
}

type inheritedTextStyle struct {
	hasFontSize      bool
	fontSize         float32
	hasColor         bool
	color            hk.Color
	hasFont          bool
	font             string
	hasFontWeight    bool
	fontWeight       int
	hasBold          bool
	bold             bool
	hasItalic        bool
	italic           bool
	hasLetterSpacing bool
	letterSpacing    float32
	hasLineHeight    bool
	lineHeight       float32
	hasTextAlign     bool
	textAlign        hk.TextAlign
}

func (s inheritedTextStyle) apply(el *ui.Element) {
	st := &el.Style
	if s.hasFontSize {
		st.FontSize = s.fontSize
	}
	if s.hasColor {
		st.TextColor = s.color
	}
	if s.hasFont {
		st.FontFamily = s.font
	}
	if s.hasFontWeight {
		st.FontWeight = s.fontWeight
	}
	if s.hasBold && s.bold {
		st.FontWeight = 700
	}
	if s.hasItalic && s.italic {
		st.Italic = true
		st.ItalicSet = true
	}
	if s.hasLetterSpacing {
		st.LetterSpacing = s.letterSpacing
		st.LetterSpacingSet = true
	}
	if s.hasLineHeight {
		st.LineHeight = s.lineHeight
	}
	if s.hasTextAlign {
		st.TextAlign = s.textAlign
		st.TextAlignSet = true
	}
}

func overlayTextStyleFromObj(s *inheritedTextStyle, r *engine.Realm, obj *engine.Object) {
	if obj == nil {
		return
	}
	if v, ok := propVal(r, obj, keyFontSize); ok {
		if n, ok := parseCSSPx(r, v); ok {
			s.hasFontSize, s.fontSize = true, n
		}
	}
	if str, ok := propString(r, obj, keyColor); ok {
		if c, err := parseColor(str); err == nil {
			s.hasColor, s.color = true, c
		}
	} else if str, ok := propString(r, obj, keyTextColor); ok {
		if c, err := parseColor(str); err == nil {
			s.hasColor, s.color = true, c
		}
	}
	if str, ok := propString(r, obj, keyFontFamily); ok {
		s.hasFont, s.font = true, str
	} else if str, ok := propString(r, obj, keyFont); ok {
		s.hasFont, s.font = true, str
	}
	if v, ok := propVal(r, obj, keyFontWeight); ok {
		if w, ok := parseFontWeight(r, v); ok {
			s.hasFontWeight, s.fontWeight = true, w
		}
	}
	if b, ok := propBool(r, obj, keyBold); ok {
		s.hasBold, s.bold = true, b
	}
	if b, ok := propBool(r, obj, keyItalic); ok {
		s.hasItalic, s.italic = true, b
	}
	if str, ok := propString(r, obj, keyFontStyle); ok {
		s.hasItalic, s.italic = true, strings.EqualFold(strings.TrimSpace(str), "italic")
	}
	if v, ok := propVal(r, obj, keyLetterSpacing); ok {
		if n, ok := parseCSSPx(r, v); ok {
			s.hasLetterSpacing, s.letterSpacing = true, n
		}
	}
	if v, ok := propVal(r, obj, keyLineHeight); ok {
		if n, ok := parseCSSPx(r, v); ok {
			s.hasLineHeight, s.lineHeight = true, n
		}
	}
	if str, ok := propString(r, obj, keyTextAlign); ok {
		if a, ok := parseTextAlign(str); ok {
			s.hasTextAlign, s.textAlign = true, a
		}
	}
}

func mergeInheritedTextStyle(base inheritedTextStyle, r *engine.Realm, propsObj *engine.Object) inheritedTextStyle {
	if propsObj == nil {
		return base
	}
	overlayTextStyleFromObj(&base, r, propsObj)
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		overlayTextStyleFromObj(&base, r, styleObj)
	}
	return base
}

var (
	keyFontSize      = engine.InternKey("fontSize")
	keyColor         = engine.InternKey("color")
	keyTextColor     = engine.InternKey("textColor")
	keyFontFamily    = engine.InternKey("fontFamily")
	keyFont          = engine.InternKey("font")
	keyFontWeight    = engine.InternKey("fontWeight")
	keyBold          = engine.InternKey("bold")
	keyItalic        = engine.InternKey("italic")
	keyFontStyle     = engine.InternKey("fontStyle")
	keyLetterSpacing = engine.InternKey("letterSpacing")
	keyLineHeight    = engine.InternKey("lineHeight")
	keyTextAlign     = engine.InternKey("textAlign")
)

func parseCSSPx(r *engine.Realm, v engine.Value) (float32, bool) {
	if v.IsNumber() {
		if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			return float32(n), true
		}
		return 0, false
	}
	if v.IsString() {
		s := strings.TrimSpace(v.AsString().GoString())
		s = strings.TrimSuffix(s, "px")
		if f, err := strconv.ParseFloat(strings.TrimSpace(s), 64); err == nil && !math.IsNaN(f) {
			return float32(f), true
		}
	}
	return 0, false
}

func parseCSSLength(r *engine.Realm, v engine.Value) (val float32, isPct, ok bool) {
	if v.IsString() {
		s := strings.TrimSpace(v.AsString().GoString())
		if strings.HasSuffix(s, "%") {
			if f, err := strconv.ParseFloat(strings.TrimSpace(s[:len(s)-1]), 64); err == nil && !math.IsNaN(f) {
				return float32(f), true, true
			}
			return 0, false, false
		}
		s = strings.TrimSuffix(s, "px")
		if f, err := strconv.ParseFloat(strings.TrimSpace(s), 64); err == nil && !math.IsNaN(f) {
			return float32(f), false, true
		}
		return 0, false, false
	}
	if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
		return float32(n), false, true
	}
	return 0, false, false
}

func parseFontWeight(r *engine.Realm, v engine.Value) (int, bool) {
	if v.IsString() {
		s := strings.ToLower(strings.TrimSpace(v.AsString().GoString()))
		switch s {
		case "thin":
			return 100, true
		case "extralight":
			return 200, true
		case "light":
			return 300, true
		case "normal", "regular":
			return 400, true
		case "medium":
			return 500, true
		case "semibold":
			return 600, true
		case "bold":
			return 700, true
		case "extrabold":
			return 800, true
		case "black":
			return 900, true
		default:
			if n, err := strconv.Atoi(s); err == nil && n > 0 {
				return n, true
			}
			return 0, false
		}
	}
	if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) && n > 0 {
		return int(math.Round(n)), true
	}
	return 0, false
}

func applyCSSTransformString(st *ui.Style, s string) {
	s = strings.TrimSpace(s)
	if s == "" || strings.EqualFold(s, "none") {
		return
	}
	var list []ui.Transform
	for len(s) > 0 {
		open := strings.IndexByte(s, '(')
		if open < 0 {
			break
		}
		closeIdx := strings.IndexByte(s[open+1:], ')')
		if closeIdx < 0 {
			break
		}
		name := strings.ToLower(strings.TrimSpace(s[:open]))
		argStr := strings.TrimSpace(s[open+1 : open+1+closeIdx])
		s = strings.TrimSpace(s[open+1+closeIdx+1:])

		rawParts := strings.Split(argStr, ",")
		parseNum := func(raw string) (float32, bool, bool) {
			t := strings.TrimSpace(raw)
			if strings.HasSuffix(t, "%") {
				f, err := strconv.ParseFloat(strings.TrimSpace(t[:len(t)-1]), 64)
				return float32(f), true, err == nil
			}
			for _, suf := range [...]string{"px", "deg", "rad", "turn"} {
				if strings.HasSuffix(t, suf) {
					f, err := strconv.ParseFloat(strings.TrimSpace(t[:len(t)-len(suf)]), 64)
					if err != nil {
						return 0, false, false
					}
					switch suf {
					case "rad":
						f = f * 180 / math.Pi
					case "turn":
						f = f * 360
					}
					return float32(f), false, true
				}
			}
			f, err := strconv.ParseFloat(t, 64)
			return float32(f), false, err == nil
		}

		v0, pct0, ok0 := float32(0), false, false
		v1, pct1, ok1 := float32(0), false, false
		if len(rawParts) >= 1 {
			v0, pct0, ok0 = parseNum(rawParts[0])
		}
		if len(rawParts) >= 2 {
			v1, pct1, ok1 = parseNum(rawParts[1])
		}
		if !ok0 {
			continue
		}
		switch name {
		case "translate":
			if pct0 || pct1 {
				list = append(list, ui.Transform{XPercent: v0, YPercent: v1})
			} else {
				list = append(list, ui.Transform{X: v0, Y: v1})
			}
		case "translatex":
			if pct0 {
				list = append(list, ui.Transform{XPercent: v0})
			} else {
				list = append(list, ui.Transform{X: v0})
			}
		case "translatey":
			if pct0 {
				list = append(list, ui.Transform{YPercent: v0})
			} else {
				list = append(list, ui.Transform{Y: v0})
			}
		case "translatez":
			list = append(list, ui.Transform{Z: v0})
		case "scale":
			if ok1 {
				list = append(list, ui.Transform{ScaleX: v0, ScaleY: v1})
			} else {
				list = append(list, ui.Transform{Scale: v0})
			}
		case "scalex":
			list = append(list, ui.Transform{ScaleX: v0, ScaleY: 1})
		case "scaley":
			list = append(list, ui.Transform{ScaleX: 1, ScaleY: v0})
		case "rotate", "rotatez":
			list = append(list, ui.Transform{Rotate: v0})
		case "rotatex":
			list = append(list, ui.Transform{RotateX: v0})
		case "rotatey":
			list = append(list, ui.Transform{RotateY: v0})
		case "skew":
			list = append(list, ui.Transform{SkewX: v0, SkewY: v1})
		case "skewx":
			list = append(list, ui.Transform{SkewX: v0})
		case "skewy":
			list = append(list, ui.Transform{SkewY: v0})
		case "perspective":
			list = append(list, ui.Transform{Perspective: v0})
		}
	}
	if len(list) > 0 {
		st.Transforms = list
	}
}

func parseEdgeNums(r *engine.Realm, v engine.Value) []float32 {
	if v.IsString() {
		fields := strings.Fields(v.AsString().GoString())
		var nums []float32
		for _, f := range fields {
			if p, err := strconv.ParseFloat(strings.TrimSuffix(f, "px"), 64); err == nil && !math.IsNaN(p) {
				nums = append(nums, float32(p))
			}
		}
		return nums
	}
	if nums, err := jsFloat32Slice(r, v); err == nil && len(nums) > 0 {
		return nums
	}
	if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
		return []float32{float32(n)}
	}
	return nil
}

func parseUILength(r *engine.Realm, v engine.Value) (ui.Length, bool) {
	n, isPct, valid := parseCSSLength(r, v)
	if !valid {
		return ui.Length{}, false
	}
	if isPct {
		return ui.Pct(n), true
	}
	return ui.Px(n), true
}

func applySingleProp(r *engine.Realm, st *ui.Style, name string, v engine.Value) error {
	switch name {
	// Boolean flags
	case "fill":
		if v.IsTrue() {
			st.Width = ui.Fill()
			st.Height = ui.Fill()
		}
	case "fillWidth":
		if v.IsTrue() {
			st.Width = ui.Fill()
		}
	case "fillHeight":
		if v.IsTrue() {
			st.Height = ui.Fill()
		}
	case "absolute":
		if v.IsTrue() {
			st.Absolute = true
		}
	case "clip":
		if v.IsTrue() {
			st.Clip = true
		}
	case "bold":
		if v.IsTrue() {
			st.FontWeight = 700
		}
	case "italic":
		if v.IsTrue() {
			st.Italic = true
			st.ItalicSet = true
		}
	case "backfaceHidden":
		if v.IsTrue() {
			st.BackfaceHidden = true
		}

	// Lengths
	case "width", "w":
		if l, ok := parseUILength(r, v); ok {
			st.Width = l
		}
	case "height", "h":
		if l, ok := parseUILength(r, v); ok {
			st.Height = l
		}
	case "minWidth":
		if l, ok := parseUILength(r, v); ok {
			st.MinWidth = l
		}
	case "maxWidth":
		if l, ok := parseUILength(r, v); ok {
			st.MaxWidth = l
		}
	case "minHeight":
		if l, ok := parseUILength(r, v); ok {
			st.MinHeight = l
		}
	case "maxHeight":
		if l, ok := parseUILength(r, v); ok {
			st.MaxHeight = l
		}
	case "top":
		if l, ok := parseUILength(r, v); ok {
			st.Top = l
		}
	case "right":
		if l, ok := parseUILength(r, v); ok {
			st.Right = l
		}
	case "bottom":
		if l, ok := parseUILength(r, v); ok {
			st.Bottom = l
		}
	case "left":
		if l, ok := parseUILength(r, v); ok {
			st.Left = l
		}
	case "flexBasis":
		if l, ok := parseUILength(r, v); ok {
			st.FlexBasis = l
		}

	// Float / scalar props
	case "widthPercent":
		if n, ok := parseCSSPx(r, v); ok {
			st.Width = ui.Pct(n)
		}
	case "heightPercent":
		if n, ok := parseCSSPx(r, v); ok {
			st.Height = ui.Pct(n)
		}
	case "grow", "flex", "flexGrow":
		if n, ok := parseCSSPx(r, v); ok {
			st.FlexGrow = n
		}
	case "flexShrink":
		if n, ok := parseCSSPx(r, v); ok {
			if n == 0 {
				st.NoShrink = true
			} else {
				st.FlexShrink = n
				st.FlexShrinkSet = true
				st.NoShrink = false
			}
		}
	case "gap":
		if n, ok := parseCSSPx(r, v); ok {
			st.Gap = n
		}
	case "paddingTop":
		if n, ok := parseCSSPx(r, v); ok {
			st.Padding[0] = n
		}
	case "paddingRight":
		if n, ok := parseCSSPx(r, v); ok {
			st.Padding[1] = n
		}
	case "paddingBottom":
		if n, ok := parseCSSPx(r, v); ok {
			st.Padding[2] = n
		}
	case "paddingLeft":
		if n, ok := parseCSSPx(r, v); ok {
			st.Padding[3] = n
		}
	case "marginTop":
		if n, ok := parseCSSPx(r, v); ok {
			st.Margin[0] = n
		}
	case "marginRight":
		if n, ok := parseCSSPx(r, v); ok {
			st.Margin[1] = n
		}
	case "marginBottom":
		if n, ok := parseCSSPx(r, v); ok {
			st.Margin[2] = n
		}
	case "marginLeft":
		if n, ok := parseCSSPx(r, v); ok {
			st.Margin[3] = n
		}
	case "opacity":
		if n, ok := parseCSSPx(r, v); ok {
			st.Opacity = n
			st.OpacitySet = true
		}
	case "blur":
		if n, ok := parseCSSPx(r, v); ok {
			st.Blur = n
		}
	case "fontSize":
		if n, ok := parseCSSPx(r, v); ok {
			st.FontSize = n
		}
	case "letterSpacing":
		if n, ok := parseCSSPx(r, v); ok {
			st.LetterSpacing = n
			st.LetterSpacingSet = true
		}
	case "lineHeight":
		if n, ok := parseCSSPx(r, v); ok {
			st.LineHeight = n
		}
	case "translateZ":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.Z = n
		}
	case "rotate":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.Rotate = n
		}
	case "rotateX":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.RotateX = n
		}
	case "rotateY":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.RotateY = n
		}
	case "perspective":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.Perspective = n
		}
	case "translateX":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.X = n
		}
	case "translateY":
		if n, ok := parseCSSPx(r, v); ok {
			st.Pose.Y = n
		}

	// Alignment
	case "align", "alignItems":
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseAlign(s.GoString()); ok {
				st.Align = a
			}
		}
	case "alignSelf":
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseAlign(s.GoString()); ok {
				st.AlignSelf = a
			}
		}
	case "justify", "justifyContent":
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseAlign(s.GoString()); ok {
				st.Justify = a
			}
		}
	case "textAlign":
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseTextAlign(s.GoString()); ok {
				st.TextAlign = a
				st.TextAlignSet = true
			}
		}

	// Edge shorthand props
	case "padding", "p":
		if nums := parseEdgeNums(r, v); len(nums) > 0 {
			st.SetPadding(nums)
		}
	case "margin", "m":
		if nums := parseEdgeNums(r, v); len(nums) > 0 {
			st.SetMargin(nums)
		}
	case "radius", "borderRadius":
		if nums := parseEdgeNums(r, v); len(nums) > 0 {
			st.SetBorderRadius(nums)
		}

	// Pair props
	case "translate":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Pose.X, st.Pose.Y = float32(nums[0]), float32(nums[1])
		}
	case "translatePercent":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Pose.XPercent, st.Pose.YPercent = float32(nums[0]), float32(nums[1])
		}
	case "skew":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Pose.SkewX, st.Pose.SkewY = float32(nums[0]), float32(nums[1])
		}
	case "transformOrigin":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Pose.OriginX, st.Pose.OriginXSet = float32(nums[0]), true
			st.Pose.OriginY, st.Pose.OriginYSet = float32(nums[1]), true
		}

	// Pair or scalar props
	case "size":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Width, st.Height = ui.Px(float32(nums[0])), ui.Px(float32(nums[1]))
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			st.Width, st.Height = ui.Px(float32(n)), ui.Px(float32(n))
		}
	case "scale":
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			st.Pose.ScaleX, st.Pose.ScaleY = float32(nums[0]), float32(nums[1])
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			st.Pose.ScaleX, st.Pose.ScaleY = float32(n), float32(n)
		}

	// Colors
	case "background", "bg", "backgroundColor":
		if s, err := r.ToString(v); err == nil {
			c, err := parseColor(s.GoString())
			if err != nil {
				return err
			}
			st.Background = c
		}
	case "color", "textColor":
		if s, err := r.ToString(v); err == nil {
			c, err := parseColor(s.GoString())
			if err != nil {
				return err
			}
			st.TextColor = c
		}

	// Rich props
	case "fontWeight":
		if w, ok := parseFontWeight(r, v); ok {
			st.FontWeight = w
		}
	case "fontStyle":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "italic") {
			st.Italic = true
			st.ItalicSet = true
		}
	case "textDecoration":
		if s, err := r.ToString(v); err == nil {
			dec := strings.ToLower(s.GoString())
			if strings.Contains(dec, "underline") {
				st.Underline = true
				st.UnderlineSet = true
			}
			if strings.Contains(dec, "line-through") {
				st.Strikethrough = true
				st.StrikethroughSet = true
			}
		}
	case "flexDirection":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "row":
				st.FlexDirection = ui.FlexRow
			case "row-reverse":
				st.FlexDirection = ui.FlexRowReverse
			case "column":
				st.FlexDirection = ui.FlexColumn
			case "column-reverse":
				st.FlexDirection = ui.FlexColumnReverse
			}
		}
	case "flexWrap":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "wrap":
				st.FlexWrap = ui.WrapNormal
			case "wrap-reverse":
				st.FlexWrap = ui.WrapReverse
			}
		}
	case "position":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "absolute") {
			st.Absolute = true
		}
	case "overflow":
		if s, err := r.ToString(v); err == nil {
			ov := strings.ToLower(strings.TrimSpace(s.GoString()))
			if ov == "hidden" || ov == "clip" {
				st.Clip = true
			}
		}
	case "transform":
		if s, err := r.ToString(v); err == nil {
			applyCSSTransformString(st, s.GoString())
		}
	case "gradient", "backgroundGradient":
		if v.IsObject() {
			g, err := parseLinearGradient(r, v.AsObject())
			if err != nil {
				return err
			}
			st.Gradient = &g
		}
	case "border":
		if v.IsString() {
			fields := strings.Fields(v.AsString().GoString())
			if len(fields) >= 1 {
				w := float32(1)
				if f, err := strconv.ParseFloat(strings.TrimSuffix(fields[0], "px"), 64); err == nil {
					w = float32(f)
				}
				var col hk.Color
				if len(fields) >= 3 {
					col, _ = parseColor(strings.Join(fields[2:], " "))
				} else if len(fields) == 2 {
					col, _ = parseColor(fields[1])
				}
				st.BorderWidth = w
				st.BorderColor = col
			}
		} else if v.IsObject() {
			o := v.AsObject()
			w, _ := propFloat(r, o, keyWidth)
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			st.BorderWidth = float32(w)
			st.BorderColor = c
		}
	case "shadow":
		if v.IsObject() {
			o := v.AsObject()
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			st.Shadow = &ui.Shadow{
				X:      float32(propFloatOr(r, o, "x", 0)),
				Y:      float32(propFloatOr(r, o, "y", 0)),
				Blur:   float32(propFloatOr(r, o, "blur", 0)),
				Spread: float32(propFloatOr(r, o, "spread", 0)),
				Color:  c,
				Inset:  propBoolOr(r, o, "inset", false),
			}
		}
	case "font", "fontFamily":
		if s, err := r.ToString(v); err == nil {
			st.FontFamily = s.GoString()
		}
	case "textStroke":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				st.TextStroke = &hk.TextStrokeSpec{
					Width: float32(propFloatOr(r, o, "width", 0)),
					Color: col,
				}
			}
		}
	case "textShadow":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				st.TextShadow = &hk.TextShadowSpec{
					X:     float32(propFloatOr(r, o, "x", 0)),
					Y:     float32(propFloatOr(r, o, "y", 0)),
					Blur:  float32(propFloatOr(r, o, "blur", 0)),
					Color: col,
				}
			}
		}
	case "zIndex":
		if n, err := r.ToNumber(v); err == nil {
			st.ZIndex = scaleUserZIndex(int(math.Round(n)), 0)
			st.ZIndexSet = true
		}
	}
	return nil
}

func parseLinearGradient(r *engine.Realm, o *engine.Object) (hk.LinearGradient, error) {
	var g hk.LinearGradient
	if s, ok := propString(r, o, keyFrom); ok {
		c, err := parseColor(s)
		if err != nil {
			return g, err
		}
		g.From = c
	}
	if s, ok := propString(r, o, keyTo); ok {
		c, err := parseColor(s)
		if err != nil {
			return g, err
		}
		g.To = c
	}
	if angle, ok := propFloat(r, o, engine.InternKey("angle")); ok {
		g.Angle = float32(angle)
	}
	if oklab, ok := propBool(r, o, keyOklab); ok {
		g.Oklab = oklab
	}
	return g, nil
}

// --- Low-allocation moejs property helpers ---

func propVal(r *engine.Realm, o *engine.Object, k engine.PropertyKey) (engine.Value, bool) {
	v, err := o.Get(r, k, engine.ObjectValue(o))
	if err != nil || v.IsNullish() {
		return engine.Undefined(), false
	}
	return v, true
}

func propFloat(r *engine.Realm, o *engine.Object, k engine.PropertyKey) (float64, bool) {
	v, ok := propVal(r, o, k)
	if !ok {
		return 0, false
	}
	n, err := r.ToNumber(v)
	if err != nil || math.IsNaN(n) {
		return 0, false
	}
	return n, true
}

func propInt(r *engine.Realm, o *engine.Object, k engine.PropertyKey) (int, bool) {
	n, ok := propFloat(r, o, k)
	if !ok {
		return 0, false
	}
	return int(math.Round(n)), true
}

func propString(r *engine.Realm, o *engine.Object, k engine.PropertyKey) (string, bool) {
	v, ok := propVal(r, o, k)
	if !ok {
		return "", false
	}
	s, err := r.ToString(v)
	if err != nil {
		return "", false
	}
	return s.GoString(), true
}

func propBool(r *engine.Realm, o *engine.Object, k engine.PropertyKey) (bool, bool) {
	v, ok := propVal(r, o, k)
	if !ok {
		return false, false
	}
	if v.IsBool() {
		return v.AsBool(), true
	}
	return v.IsTrue(), true
}

func jsFloatSlice(r *engine.Realm, v engine.Value) ([]float64, error) {
	return jsSlice(r, v, (*engine.Realm).ToNumber)
}

func jsFloat32Slice(r *engine.Realm, v engine.Value) ([]float32, error) {
	return jsSlice(r, v, func(r *engine.Realm, iv engine.Value) (float32, error) {
		f, err := r.ToNumber(iv)
		return float32(f), err
	})
}

func jsStringSlice(r *engine.Realm, v engine.Value) ([]string, error) {
	return jsSlice(r, v, func(r *engine.Realm, iv engine.Value) (string, error) {
		s, err := r.ToString(iv)
		if err != nil {
			return "", err
		}
		return s.GoString(), nil
	})
}

func asString(v any) (string, bool) {
	s, ok := v.(string)
	return s, ok
}

func asInt(v any) (int, bool) {
	switch x := v.(type) {
	case int64:
		return int(x), true
	case int:
		return x, true
	case float64:
		return int(math.Round(x)), true
	default:
		return 0, false
	}
}

func asFloat(v any) (float64, bool) {
	switch x := v.(type) {
	case float64:
		return x, true
	case int64:
		return float64(x), true
	case int:
		return float64(x), true
	default:
		return 0, false
	}
}
