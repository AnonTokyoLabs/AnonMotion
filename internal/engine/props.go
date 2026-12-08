package engine

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// parseColor safely parses CSS-like color strings (#rgb, #rgba, #rrggbb,
// #rrggbbaa, rgb(...), rgba(...), oklch(...), transparent) without panicking.
func parseColor(s string) (style.Color, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return style.Color{}, nil
	}
	if strings.EqualFold(s, "transparent") {
		return style.Transparent, nil
	}
	if s[0] == '#' {
		hex := s[1:]
		n := len(hex)
		if n != 3 && n != 4 && n != 6 && n != 8 {
			return style.Color{}, fmt.Errorf("invalid hex color %q", s)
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
				return style.Color{}, fmt.Errorf("invalid hex color %q", s)
			}
			ch[i] = uint8(v)
		}
		if n == 3 || n == 6 {
			return style.RGB(ch[0], ch[1], ch[2]), nil
		}
		return style.RGBA(ch[0], ch[1], ch[2], float32(ch[3])/255.0), nil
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
						return style.RGBA(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2]), float32(vals[3])), nil
					}
					return style.RGB(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2])), nil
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
					col := style.Oklch(float32(l), float32(c), float32(h))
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
	return style.Color{}, fmt.Errorf("unsupported color format %q", s)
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
var wrappedOuterProps = map[string]struct{}{
	"fill": {}, "fillWidth": {}, "fillHeight": {},
	"width": {}, "w": {}, "height": {}, "h": {}, "size": {},
	"widthPercent": {}, "heightPercent": {},
	"minWidth": {}, "maxWidth": {}, "minHeight": {}, "maxHeight": {},
	"grow": {}, "flex": {}, "flexGrow": {}, "flexShrink": {}, "flexBasis": {},
	"alignSelf": {}, "margin": {}, "m": {},
	"marginTop": {}, "marginRight": {}, "marginBottom": {}, "marginLeft": {},
	"absolute": {}, "position": {}, "top": {}, "right": {}, "bottom": {}, "left": {},
	"opacity": {}, "blur": {},
	"transform": {},
	"translate": {}, "translateX": {}, "translateY": {}, "translatePercent": {}, "translateZ": {},
	"scale": {}, "rotate": {}, "rotateX": {}, "rotateY": {}, "skew": {},
	"transformOrigin": {}, "perspective": {}, "backfaceHidden": {},
	"transition": {}, "pose": {},
}

// wrappedOuterLayerProps are owned by the outermost Layer of a multi-effect
// `<Layer effects={[e1, e2, ...]}>` chain.
var wrappedOuterLayerProps = map[string]struct{}{
	"top": {}, "right": {}, "bottom": {}, "left": {},
	"width": {}, "w": {}, "height": {}, "h": {}, "size": {},
	"widthPercent": {}, "heightPercent": {},
	"minWidth": {}, "maxWidth": {}, "minHeight": {}, "maxHeight": {},
	"margin": {}, "m": {},
	"marginTop": {}, "marginRight": {}, "marginBottom": {}, "marginLeft": {},
	"opacity": {}, "blur": {},
	"transform": {},
	"translate": {}, "translateX": {}, "translateY": {}, "translatePercent": {}, "translateZ": {},
	"scale": {}, "rotate": {}, "rotateX": {}, "rotateY": {}, "skew": {},
	"transformOrigin": {}, "perspective": {}, "backfaceHidden": {},
	"transition": {}, "pose": {},
}

var skipFillProp = map[string]struct{}{
	"fill": {},
}

func propStyleObj(r *engine.Realm, propsObj *engine.Object) *engine.Object {
	if propsObj == nil {
		return nil
	}
	if sv, ok := propVal(r, propsObj, keyStyle); ok && sv.IsObject() {
		return sv.AsObject()
	}
	return nil
}

func applyOuterObjProps(r *engine.Realm, el ui.Element, obj *engine.Object, allowed, extraSkip map[string]struct{}) error {
	if obj == nil {
		return nil
	}
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if _, ok := allowed[name]; !ok {
			continue
		}
		if _, skip := extraSkip[name]; skip {
			continue
		}
		if name == "transition" || name == "pose" {
			continue
		}
		v, err := obj.Get(r, k, engine.ObjectValue(obj))
		if err != nil {
			return err
		}
		if !v.IsNullish() {
			var attrs []style.Attr
			if err := applySingleProp(r, &attrs, name, v); err != nil {
				return err
			}
			if len(attrs) > 0 {
				el.Style(attrs...)
			}
		}
	}
	return nil
}

// applyOuterProps applies the subset of props in allowed (minus extraSkip) onto
// the outermost wrapper element of a multi-effect chain.
func applyOuterProps(r *engine.Realm, el ui.Element, propsObj *engine.Object, allowed, extraSkip map[string]struct{}) error {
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
	if _, ok := allowed["transition"]; ok {
		if tv, ok := propVal(r, propsObj, keyTransition); ok && tv.IsObject() {
			applyTransitionProp(r, el, tv.AsObject())
		}
	}
	if _, ok := allowed["pose"]; ok {
		if pv, ok := propVal(r, propsObj, keyPose); ok && pv.IsObject() {
			applyPoseProp(r, el, pv.AsObject())
		}
	}
	return nil
}

func formatColor(c style.Color) string {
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

func parseImageFit(s string) ui.Fit {
	switch strings.ToLower(s) {
	case "contain":
		return ui.Contain
	case "fill", "stretch":
		return ui.FillBox
	case "none", "natural":
		return ui.NaturalSize
	default:
		return ui.Cover
	}
}

var alignTable = map[string]style.Alignment{
	"start": style.Start, "flex-start": style.Start, "left": style.Start, "top": style.Start,
	"center": style.Center,
	"end":    style.End, "flex-end": style.End, "right": style.End, "bottom": style.End,
	"stretch": style.Stretch,
	"between": style.SpaceBetween, "space-between": style.SpaceBetween,
	"around": style.SpaceAround, "space-around": style.SpaceAround,
	"evenly": style.SpaceEvenly, "space-evenly": style.SpaceEvenly,
}

func parseAlign(s string) (style.Alignment, bool) {
	a, ok := alignTable[strings.ToLower(s)]
	return a, ok
}

func presetSpring(name string) ui.SpringOptions {
	switch strings.ToLower(name) {
	case "smooth":
		return ui.Smooth.Spring
	case "bouncy":
		return ui.Bouncy.Spring
	default:
		return ui.Snappy.Spring
	}
}

func parseSpringObj(r *engine.Realm, o *engine.Object, fallback ui.SpringOptions) ui.SpringOptions {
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

func easeOut(fn ui.Easing) ui.Easing {
	return func(t float32) float32 { return 1 - fn(1-t) }
}

func easeInOut(fn ui.Easing) ui.Easing {
	return func(t float32) float32 {
		if t < 0.5 {
			return fn(t*2) / 2
		}
		return 1 - fn((1-t)*2)/2
	}
}

func easeBounceOut(t float32) float32 {
	switch {
	case t < 1/2.75:
		return 7.5625 * t * t
	case t < 2/2.75:
		t2 := t - 1.5/2.75
		return 7.5625*t2*t2 + 0.75
	case t < 2.5/2.75:
		t2 := t - 2.25/2.75
		return 7.5625*t2*t2 + 0.9375
	default:
		t2 := t - 2.625/2.75
		return 7.5625*t2*t2 + 0.984375
	}
}

func easeElasticIn(t float32) float32 {
	if t <= 0 {
		return 0
	}
	if t >= 1 {
		return 1
	}
	ft := float64(t)
	return float32(-math.Pow(2, 10*ft-10) * math.Sin((ft*10-10.75)*(2*math.Pi/3)))
}

var namedEasings = func() map[string]ui.Easing {
	quad := ui.Easing(func(t float32) float32 { return t * t })
	cubic := ui.Easing(func(t float32) float32 { return t * t * t })
	quart := ui.Easing(func(t float32) float32 { return t * t * t * t })
	quint := ui.Easing(func(t float32) float32 { return t * t * t * t * t })
	sine := ui.Easing(func(t float32) float32 { return float32(1 - math.Cos(float64(t)*math.Pi/2)) })
	expo := ui.Easing(func(t float32) float32 {
		if t <= 0 {
			return 0
		}
		return float32(math.Pow(2, 10*(float64(t)-1)))
	})
	circ := ui.Easing(func(t float32) float32 {
		v := 1 - float64(t)*float64(t)
		if v < 0 {
			v = 0
		}
		return float32(1 - math.Sqrt(v))
	})
	back := ui.Easing(func(t float32) float32 {
		const s = 1.70158
		return t * t * ((s+1)*t - s)
	})
	bounceIn := easeOut(easeBounceOut)
	return map[string]ui.Easing{
		"linear":           ui.Linear,
		"ease":             ui.EaseIn,
		"easein":           ui.EaseIn,
		"easeout":          ui.EaseOut,
		"easeinout":        ui.EaseInOut,
		"bounce":           easeBounceOut,
		"easeinquad":       quad,
		"easeoutquad":      easeOut(quad),
		"easeinoutquad":    easeInOut(quad),
		"easeincubic":      cubic,
		"easeoutcubic":     easeOut(cubic),
		"easeinoutcubic":   easeInOut(cubic),
		"easeinquart":      quart,
		"easeoutquart":     easeOut(quart),
		"easeinoutquart":   easeInOut(quart),
		"easeinquint":      quint,
		"easeoutquint":     easeOut(quint),
		"easeinoutquint":   easeInOut(quint),
		"easeinsine":       sine,
		"easeoutsine":      easeOut(sine),
		"easeinoutsine":    easeInOut(sine),
		"easeinexpo":       expo,
		"easeoutexpo":      easeOut(expo),
		"easeinoutexpo":    easeInOut(expo),
		"easeincirc":       circ,
		"easeoutcirc":      easeOut(circ),
		"easeinoutcirc":    easeInOut(circ),
		"easeinback":       back,
		"easeoutback":      easeOut(back),
		"easeinoutback":    easeInOut(back),
		"easeinelastic":    easeElasticIn,
		"easeoutelastic":   easeOut(easeElasticIn),
		"easeinoutelastic": easeInOut(easeElasticIn),
		"easeinbounce":     bounceIn,
		"easeoutbounce":    easeBounceOut,
		"easeinoutbounce":  easeInOut(bounceIn),
	}
}()

func parseEasingName(name string) ui.Easing {
	key := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(name)), "-", "")
	return namedEasings[key]
}

func parseEasingVal(r *engine.Realm, v engine.Value) (ui.Easing, error) {
	if v.IsNullish() {
		return nil, nil
	}
	if v.IsString() {
		return parseEasingName(v.AsString().GoString()), nil
	}
	if v.IsObject() {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 4 {
			return ui.CubicBezier(float32(nums[0]), float32(nums[1]), float32(nums[2]), float32(nums[3])), nil
		}
	}
	return nil, nil
}

func parseAnimationVal(r *engine.Realm, v engine.Value) ui.Animation {
	if v.IsString() {
		return ui.Animation{Spring: presetSpring(v.AsString().GoString())}
	}
	if v.IsObject() {
		return parseAnimationObj(r, v.AsObject())
	}
	return ui.Snappy
}

func parseAnimationObj(r *engine.Realm, o *engine.Object) ui.Animation {
	var a ui.Animation
	if preset, ok := propString(r, o, keyPreset); ok {
		a.Spring = presetSpring(preset)
	}
	if spVal, ok := propVal(r, o, engine.InternKey("spring")); ok {
		if spVal.IsString() {
			a.Spring = presetSpring(spVal.AsString().GoString())
		} else if spVal.IsObject() {
			a.Spring = parseSpringObj(r, spVal.AsObject(), ui.Snappy.Spring)
		}
	}
	if d := propDurMs(r, o, "durationMs", 0); d > 0 {
		if a.Spring == (ui.SpringOptions{}) {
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

var ignoredProps = map[string]struct{}{
	"children": {}, "key": {}, "style": {}, "motion": {}, "transition": {}, "contentTransition": {}, "pose": {},
	"effect": {}, "effects": {}, "glass": {}, "backdropBlur": {}, "zIndex": {},
	"from": {}, "duration": {}, "durationInFrames": {}, "offset": {}, "layout": {}, "name": {}, "premountFor": {}, "postmountFor": {}, "times": {},
	"checked": {}, "value": {}, "min": {}, "max": {}, "src": {},
	"d": {}, "trim": {}, "stroke": {}, "strokeWidth": {}, "fillColor": {}, "pathScale": {},
	"draw": {}, "pixelWidth": {}, "pixelHeight": {}, "pixels": {}, "shader": {}, "uniforms": {}, "fit": {}, "alt": {}, "className": {},
	"x": {}, "y": {}, "zoom": {}, "rotation": {}, "originX": {}, "originY": {},
}

// applyProps applies layout, visual, typography, transform, and declarative
// motion properties from a JS props object onto a live mygo/ui Element.
func applyProps(vm *workerVM, el ui.Element, propsObj *engine.Object) error {
	return applyPropsSkipping(vm, el, propsObj, nil)
}

// applyPropsSkipping is applyProps but also skips the property names in skip.
func applyPropsSkipping(vm *workerVM, el ui.Element, propsObj *engine.Object, skip map[string]struct{}) error {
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
	if _, skipped := skip["transition"]; !skipped {
		if tv, ok := propVal(r, propsObj, keyTransition); ok && tv.IsObject() {
			applyTransitionProp(r, el, tv.AsObject())
		}
	}
	if ctv, ok := propVal(r, propsObj, keyContentTrans); ok && ctv.IsObject() {
		applyContentTransitionProp(r, el, ctv.AsObject())
	}
	if _, skipped := skip["pose"]; !skipped {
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

func applyPropsLoop(r *engine.Realm, el ui.Element, obj *engine.Object, skipReserved bool, extraSkip map[string]struct{}) error {
	var borderW float32
	var borderCol style.Color
	hasBorderW, hasBorderCol := false, false
	attrs := make([]style.Attr, 0, 8)
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if skipReserved {
			if _, skip := ignoredProps[name]; skip {
				continue
			}
		} else if name == "zIndex" {
			continue
		}
		if _, skip := extraSkip[name]; skip {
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
		if err := applySingleProp(r, &attrs, name, v); err != nil {
			return err
		}
	}
	if hasBorderW || hasBorderCol {
		if !hasBorderW {
			borderW = 1
		}
		attrs = append(attrs, style.BorderWidth(borderW), style.BorderColor(borderCol))
	}
	if len(attrs) > 0 {
		el.Style(attrs...)
	}
	return nil
}

type inheritedTextStyle struct {
	hasFontSize      bool
	fontSize         float32
	hasColor         bool
	color            style.Color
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
	textAlign        style.Alignment
}

func (s inheritedTextStyle) apply(el ui.Element) {
	var attrs [9]style.Attr
	n := 0
	if s.hasFontSize {
		attrs[n] = style.FontSize(s.fontSize)
		n++
	}
	if s.hasColor {
		attrs[n] = style.TextColor(s.color)
		n++
	}
	if s.hasFont {
		attrs[n] = style.Font(s.font)
		n++
	}
	if s.hasFontWeight {
		attrs[n] = style.FontWeight(style.Weight(s.fontWeight))
		n++
	}
	if s.hasBold && s.bold {
		attrs[n] = style.FontWeight(style.Bold)
		n++
	}
	if s.hasItalic && s.italic {
		attrs[n] = style.Italic(true)
		n++
	}
	if s.hasLetterSpacing {
		attrs[n] = style.LetterSpacing(s.letterSpacing)
		n++
	}
	if s.hasLineHeight {
		attrs[n] = style.LineHeight(s.lineHeight)
		n++
	}
	if s.hasTextAlign {
		attrs[n] = style.TextAlign(s.textAlign)
		n++
	}
	if n > 0 {
		el.Style(attrs[:n]...)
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
		if a, ok := parseAlign(str); ok {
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

var (
	flagProps = map[string]style.Attr{
		"fill":           style.Of(style.Width(style.Fill), style.Height(style.Fill)),
		"fillWidth":      style.Width(style.Fill),
		"fillHeight":     style.Height(style.Fill),
		"absolute":       style.Position(style.Absolute),
		"clip":           style.Overflow(style.Clip),
		"bold":           style.FontWeight(style.Bold),
		"italic":         style.Italic(true),
		"backfaceHidden": style.BackfaceHidden(true),
	}
	lengthProps = map[string]struct {
		fn     func(style.Length) style.Attr
		offset bool
	}{
		"width":     {fn: style.Width[style.Length]},
		"w":         {fn: style.Width[style.Length]},
		"height":    {fn: style.Height[style.Length]},
		"h":         {fn: style.Height[style.Length]},
		"minWidth":  {fn: style.MinWidth[style.Length]},
		"maxWidth":  {fn: style.MaxWidth[style.Length]},
		"minHeight": {fn: style.MinHeight[style.Length]},
		"maxHeight": {fn: style.MaxHeight[style.Length]},
		"top":       {fn: style.Top[style.Length], offset: true},
		"right":     {fn: style.Right[style.Length], offset: true},
		"bottom":    {fn: style.Bottom[style.Length], offset: true},
		"left":      {fn: style.Left[style.Length], offset: true},
		"flexBasis": {fn: style.Basis[style.Length]},
	}
	floatProps = map[string]func(float32) style.Attr{
		"widthPercent":  func(p float32) style.Attr { return style.Width(style.Percent(p)) },
		"heightPercent": func(p float32) style.Attr { return style.Height(style.Percent(p)) },
		"grow":          style.Grow[float32],
		"flex":          style.Grow[float32],
		"flexGrow":      style.Grow[float32],
		"flexShrink": func(v float32) style.Attr {
			if v == 0 {
				return style.NoShrink(true)
			}
			return style.Shrink(v)
		},
		"gap":           style.Gap[float32],
		"paddingTop":    style.PaddingTop[float32],
		"paddingRight":  style.PaddingRight[float32],
		"paddingBottom": style.PaddingBottom[float32],
		"paddingLeft":   style.PaddingLeft[float32],
		"marginTop":     style.MarginTop[float32],
		"marginRight":   style.MarginRight[float32],
		"marginBottom":  style.MarginBottom[float32],
		"marginLeft":    style.MarginLeft[float32],
		"opacity":       style.Opacity[float32],
		"blur":          style.Blur[float32],
		"fontSize":      style.FontSize[float32],
		"letterSpacing": style.LetterSpacing[float32],
		"lineHeight":    style.LineHeight[float32],
		"translateZ":    style.TranslateZ[float32],
		"rotate":        style.Rotate[float32],
		"rotateX":       style.RotateX[float32],
		"rotateY":       style.RotateY[float32],
		"perspective":   style.Perspective[float32],
	}
	alignProps = map[string]func(style.Alignment) style.Attr{
		"align":          style.Align[style.Alignment],
		"alignItems":     style.Align[style.Alignment],
		"alignSelf":      style.AlignSelf[style.Alignment],
		"justify":        style.Justify[style.Alignment],
		"justifyContent": style.Justify[style.Alignment],
		"textAlign":      style.TextAlign[style.Alignment],
	}
	edgeProps = map[string]func([]float32) style.Attr{
		"padding":      func(v []float32) style.Attr { return style.Padding(style.Pad(v...)) },
		"p":            func(v []float32) style.Attr { return style.Padding(style.Pad(v...)) },
		"margin":       func(v []float32) style.Attr { return style.Margin(style.Pad(v...)) },
		"m":            func(v []float32) style.Attr { return style.Margin(style.Pad(v...)) },
		"radius":       func(v []float32) style.Attr { return style.Radius(v[0], v[1:]...) },
		"borderRadius": func(v []float32) style.Attr { return style.Radius(v[0], v[1:]...) },
	}
	pairProps = map[string]func(float32, float32) style.Attr{
		"translate":        style.Translate,
		"translatePercent": style.TranslatePercent,
		"skew":             style.Skew,
		"transformOrigin":  style.Origin,
	}
	pairOrScalarProps = map[string]func(float32, float32) style.Attr{
		"size":  func(w, h float32) style.Attr { return style.Of(style.Width(w), style.Height(h)) },
		"scale": func(x, y float32) style.Attr { return style.Of(style.ScaleX(x), style.ScaleY(y)) },
	}
	colorProps = map[string]func(style.Color) style.Attr{
		"background":      style.Background[style.Color],
		"bg":              style.Background[style.Color],
		"backgroundColor": style.Background[style.Color],
		"color":           style.TextColor[style.Color],
		"textColor":       style.TextColor[style.Color],
	}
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

func applyCSSTransformString(attrs *[]style.Attr, s string) {
	s = strings.TrimSpace(s)
	if s == "" || strings.EqualFold(s, "none") {
		return
	}
	var list []style.Transform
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
				list = append(list, style.Transform{XPercent: v0, YPercent: v1})
			} else {
				list = append(list, style.Transform{X: v0, Y: v1})
			}
		case "translatex":
			if pct0 {
				list = append(list, style.Transform{XPercent: v0})
			} else {
				list = append(list, style.Transform{X: v0})
			}
		case "translatey":
			if pct0 {
				list = append(list, style.Transform{YPercent: v0})
			} else {
				list = append(list, style.Transform{Y: v0})
			}
		case "translatez":
			list = append(list, style.Transform{Z: v0})
		case "scale":
			if ok1 {
				list = append(list, style.Transform{ScaleX: v0, ScaleY: v1})
			} else {
				list = append(list, style.Transform{Scale: v0})
			}
		case "scalex":
			list = append(list, style.Transform{ScaleX: v0, ScaleY: 1})
		case "scaley":
			list = append(list, style.Transform{ScaleX: 1, ScaleY: v0})
		case "rotate", "rotatez":
			list = append(list, style.Transform{Rotate: v0})
		case "rotatex":
			list = append(list, style.Transform{RotateX: v0})
		case "rotatey":
			list = append(list, style.Transform{RotateY: v0})
		case "skew":
			list = append(list, style.Transform{SkewX: v0, SkewY: v1})
		case "skewx":
			list = append(list, style.Transform{SkewX: v0})
		case "skewy":
			list = append(list, style.Transform{SkewY: v0})
		case "perspective":
			list = append(list, style.Transform{Perspective: v0})
		}
	}
	if len(list) > 0 {
		*attrs = append(*attrs, ui.Transforms(list))
	}
}

func applySingleProp(r *engine.Realm, attrs *[]style.Attr, name string, v engine.Value) error {
	if lp, ok := lengthProps[name]; ok {
		if n, isPct, valid := parseCSSLength(r, v); valid {
			if isPct {
				*attrs = append(*attrs, lp.fn(style.Percent(n)))
			} else if lp.offset {
				*attrs = append(*attrs, lp.fn(style.Offset(n)))
			} else {
				*attrs = append(*attrs, lp.fn(style.Px(n)))
			}
		}
		return nil
	}
	if fn, ok := floatProps[name]; ok {
		if n, ok := parseCSSPx(r, v); ok {
			*attrs = append(*attrs, fn(n))
		}
		return nil
	}
	if attr, ok := flagProps[name]; ok {
		if v.IsTrue() {
			*attrs = append(*attrs, attr)
		}
		return nil
	}
	if fn, ok := colorProps[name]; ok {
		if s, err := r.ToString(v); err == nil {
			c, err := parseColor(s.GoString())
			if err != nil {
				return err
			}
			*attrs = append(*attrs, fn(c))
		}
		return nil
	}
	if fn, ok := alignProps[name]; ok {
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseAlign(s.GoString()); ok {
				*attrs = append(*attrs, fn(a))
			}
		}
		return nil
	}
	if fn, ok := edgeProps[name]; ok {
		if v.IsString() {
			fields := strings.Fields(v.AsString().GoString())
			var nums []float32
			for _, f := range fields {
				if p, err := strconv.ParseFloat(strings.TrimSuffix(f, "px"), 64); err == nil && !math.IsNaN(p) {
					nums = append(nums, float32(p))
				}
			}
			if len(nums) > 0 {
				*attrs = append(*attrs, fn(nums))
			}
		} else if nums, err := jsFloat32Slice(r, v); err == nil && len(nums) > 0 {
			*attrs = append(*attrs, fn(nums))
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			*attrs = append(*attrs, fn([]float32{float32(n)}))
		}
		return nil
	}
	if fn, ok := pairProps[name]; ok {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			*attrs = append(*attrs, fn(float32(nums[0]), float32(nums[1])))
		}
		return nil
	}
	if fn, ok := pairOrScalarProps[name]; ok {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			*attrs = append(*attrs, fn(float32(nums[0]), float32(nums[1])))
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			*attrs = append(*attrs, fn(float32(n), float32(n)))
		}
		return nil
	}

	switch name {
	case "fontWeight":
		if w, ok := parseFontWeight(r, v); ok {
			*attrs = append(*attrs, style.FontWeight(style.Weight(w)))
		}
	case "fontStyle":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "italic") {
			*attrs = append(*attrs, style.Italic(true))
		}
	case "textDecoration":
		if s, err := r.ToString(v); err == nil {
			dec := strings.ToLower(s.GoString())
			if strings.Contains(dec, "underline") {
				*attrs = append(*attrs, style.Underline(true))
			}
			if strings.Contains(dec, "line-through") {
				*attrs = append(*attrs, style.Strikethrough(true))
			}
		}
	case "flexDirection":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "row":
				*attrs = append(*attrs, style.Direction(style.Horizontal))
			case "row-reverse":
				*attrs = append(*attrs, style.Direction(style.Horizontal), style.Reverse(true))
			case "column":
				*attrs = append(*attrs, style.Direction(style.Vertical))
			case "column-reverse":
				*attrs = append(*attrs, style.Direction(style.Vertical), style.Reverse(true))
			}
		}
	case "flexWrap":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "wrap":
				*attrs = append(*attrs, style.Wrap(true))
			case "wrap-reverse":
				*attrs = append(*attrs, style.WrapReverse(true))
			}
		}
	case "position":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "absolute") {
			*attrs = append(*attrs, style.Position(style.Absolute))
		}
	case "overflow":
		if s, err := r.ToString(v); err == nil {
			ov := strings.ToLower(strings.TrimSpace(s.GoString()))
			if ov == "hidden" || ov == "clip" {
				*attrs = append(*attrs, style.Overflow(style.Clip))
			}
		}
	case "transform":
		if s, err := r.ToString(v); err == nil {
			applyCSSTransformString(attrs, s.GoString())
		}
	case "gradient", "backgroundGradient":
		if v.IsObject() {
			g, err := parseLinearGradient(r, v.AsObject())
			if err != nil {
				return err
			}
			*attrs = append(*attrs, ui.GradientFill(g))
		}
	case "border":
		if v.IsString() {
			fields := strings.Fields(v.AsString().GoString())
			if len(fields) >= 1 {
				w := float32(1)
				if f, err := strconv.ParseFloat(strings.TrimSuffix(fields[0], "px"), 64); err == nil {
					w = float32(f)
				}
				var col style.Color
				if len(fields) >= 3 {
					col, _ = parseColor(strings.Join(fields[2:], " "))
				} else if len(fields) == 2 {
					col, _ = parseColor(fields[1])
				}
				*attrs = append(*attrs, style.BorderWidth(w), style.BorderColor(col))
			}
		} else if v.IsObject() {
			o := v.AsObject()
			w, _ := propFloat(r, o, keyWidth)
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			*attrs = append(*attrs, style.BorderWidth(float32(w)), style.BorderColor(c))
		}
	case "shadow":
		if v.IsObject() {
			o := v.AsObject()
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			*attrs = append(*attrs, style.Shadow(style.BoxShadow{
				X: float32(propFloatOr(r, o, "x", 0)), Y: float32(propFloatOr(r, o, "y", 0)),
				Blur: float32(propFloatOr(r, o, "blur", 0)), Spread: float32(propFloatOr(r, o, "spread", 0)),
				Color: c,
			}))
		}
	case "font", "fontFamily":
		if s, err := r.ToString(v); err == nil {
			*attrs = append(*attrs, style.Font(s.GoString()))
		}
	case "textStroke":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				*attrs = append(*attrs, ui.TextStroke(float32(propFloatOr(r, o, "width", 0)), col))
			}
		}
	case "textShadow":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				*attrs = append(*attrs, ui.TextShadow(
					float32(propFloatOr(r, o, "x", 0)), float32(propFloatOr(r, o, "y", 0)),
					float32(propFloatOr(r, o, "blur", 0)), col,
				))
			}
		}
	case "zIndex":
		if n, err := r.ToNumber(v); err == nil {
			*attrs = append(*attrs, style.ZIndex(scaleUserZIndex(int(math.Round(n)), 0)))
		}
	case "translateX":
		if n, ok := parseCSSPx(r, v); ok {
			*attrs = append(*attrs, style.X(n))
		}
	case "translateY":
		if n, ok := parseCSSPx(r, v); ok {
			*attrs = append(*attrs, style.Y(n))
		}
	}
	return nil
}

func parseLinearGradient(r *engine.Realm, o *engine.Object) (ui.LinearGradient, error) {
	var g ui.LinearGradient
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
