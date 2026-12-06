package engine

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/ui"
)

// parseColor safely parses CSS-like color strings (#rgb, #rgba, #rrggbb,
// #rrggbbaa, rgb(...), rgba(...), oklch(...), transparent) without panicking.
func parseColor(s string) (ui.Color, error) {
	s = strings.TrimSpace(s)
	if s == "" || strings.EqualFold(s, "transparent") {
		return ui.Color{}, nil
	}
	if s[0] == '#' {
		hex := s[1:]
		n := len(hex)
		if n != 3 && n != 4 && n != 6 && n != 8 {
			return ui.Color{}, fmt.Errorf("invalid hex color %q", s)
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
				return ui.Color{}, fmt.Errorf("invalid hex color %q", s)
			}
			ch[i] = uint8(v)
		}
		if n == 3 || n == 6 {
			return ui.RGB(ch[0], ch[1], ch[2]), nil
		}
		return ui.Color{R: ch[0], G: ch[1], B: ch[2], A: ch[3]}, nil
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
						return ui.RGBA(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2]), float32(vals[3])), nil
					}
					return ui.RGB(clampU8(vals[0]), clampU8(vals[1]), clampU8(vals[2])), nil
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
					col := ui.Oklch(float32(l), float32(c), float32(h))
					if alpha < 1 {
						col = col.Alpha(alpha)
					}
					return col, nil
				}
			}
		}
	}
	return ui.Color{}, fmt.Errorf("unsupported color format %q", s)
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
	"grow": {}, "alignSelf": {}, "margin": {}, "m": {},
	"absolute": {}, "top": {}, "right": {}, "bottom": {}, "left": {},
	"opacity": {}, "blur": {},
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
	"opacity": {}, "blur": {},
	"translate": {}, "translateX": {}, "translateY": {}, "translatePercent": {}, "translateZ": {},
	"scale": {}, "rotate": {}, "rotateX": {}, "rotateY": {}, "skew": {},
	"transformOrigin": {}, "perspective": {}, "backfaceHidden": {},
	"transition": {}, "pose": {},
}

var skipFillProp = map[string]struct{}{
	"fill": {},
}

// applyOuterProps applies the subset of props in allowed (minus extraSkip) onto
// the outermost wrapper element of a multi-effect chain.
func applyOuterProps(r *engine.Realm, el ui.Element, propsObj *engine.Object, allowed, extraSkip map[string]struct{}) error {
	if propsObj == nil {
		return nil
	}
	for _, k := range propsObj.OwnEnumerableStringKeys() {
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
		v, err := propsObj.Get(r, k, engine.ObjectValue(propsObj))
		if err != nil {
			return err
		}
		if !v.IsNullish() {
			if err := applySingleProp(r, el, name, v); err != nil {
				return err
			}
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

func formatColor(c ui.Color) string {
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

var alignTable = map[string]ui.Align{
	"start": ui.Start, "flex-start": ui.Start, "left": ui.Start, "top": ui.Start,
	"center": ui.Center,
	"end": ui.End, "flex-end": ui.End, "right": ui.End, "bottom": ui.End,
	"stretch": ui.Stretch,
	"between": ui.SpaceBetween, "space-between": ui.SpaceBetween,
	"around": ui.SpaceAround, "space-around": ui.SpaceAround,
	"evenly": ui.SpaceEvenly, "space-evenly": ui.SpaceEvenly,
}

func parseAlign(s string) (ui.Align, bool) {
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

func parseEasingName(name string) ui.Easing {
	switch strings.ToLower(name) {
	case "linear":
		return ui.Linear
	case "easein", "ease-in":
		return ui.EaseIn
	case "easeout", "ease-out":
		return ui.EaseOut
	case "easeinout", "ease-in-out":
		return ui.EaseInOut
	case "bounce":
		return ui.Bounce(ui.EaseOut)
	default:
		return nil
	}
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
	"children": {}, "key": {}, "motion": {}, "transition": {}, "contentTransition": {}, "pose": {},
	"effect": {}, "effects": {}, "glass": {}, "backdropBlur": {}, "zIndex": {},
	"from": {}, "duration": {}, "offset": {}, "layout": {}, "checked": {}, "value": {}, "min": {}, "max": {}, "src": {},
	"d": {}, "trim": {}, "stroke": {}, "strokeWidth": {}, "fillColor": {}, "pathScale": {},
	"draw": {}, "pixelWidth": {}, "pixelHeight": {}, "pixels": {}, "shader": {}, "uniforms": {}, "fit": {},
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
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if skipReserved {
			if _, skip := ignoredProps[name]; skip {
				continue
			}
		}
		if _, skip := extraSkip[name]; skip {
			continue
		}
		v, err := obj.Get(r, k, engine.ObjectValue(obj))
		if err != nil {
			return err
		}
		if !v.IsNullish() {
			if err := applySingleProp(r, el, name, v); err != nil {
				return err
			}
		}
	}
	return nil
}

var (
	flagProps = map[string]func(ui.Element) ui.Element{
		"fill": ui.Element.Fill, "fillWidth": ui.Element.FillWidth, "fillHeight": ui.Element.FillHeight,
		"absolute": ui.Element.Absolute, "clip": ui.Element.Clip,
		"bold": ui.Element.Bold, "italic": ui.Element.Italic, "backfaceHidden": ui.Element.BackfaceHidden,
	}
	floatProps = map[string]func(ui.Element, float32) ui.Element{
		"width": ui.Element.Width, "w": ui.Element.Width,
		"height": ui.Element.Height, "h": ui.Element.Height,
		"widthPercent": ui.Element.WidthPercent, "heightPercent": ui.Element.HeightPercent,
		"minWidth": ui.Element.MinWidth, "maxWidth": ui.Element.MaxWidth,
		"minHeight": ui.Element.MinHeight, "maxHeight": ui.Element.MaxHeight,
		"grow": ui.Element.Grow, "gap": ui.Element.Gap,
		"top": ui.Element.Top, "right": ui.Element.Right, "bottom": ui.Element.Bottom, "left": ui.Element.Left,
		"opacity": ui.Element.Opacity, "blur": ui.Element.Blur,
		"fontSize": ui.Element.FontSize, "letterSpacing": ui.Element.LetterSpacing, "lineHeight": ui.Element.LineHeight,
		"translateZ": ui.Element.TranslateZ, "rotate": ui.Element.Rotate,
		"rotateX": ui.Element.RotateX, "rotateY": ui.Element.RotateY, "perspective": ui.Element.Perspective,
	}
	intProps = map[string]func(ui.Element, int) ui.Element{
		"fontWeight": ui.Element.FontWeight,
	}
	alignProps = map[string]func(ui.Element, ui.Align) ui.Element{
		"align": ui.Element.AlignItems, "alignItems": ui.Element.AlignItems,
		"alignSelf": ui.Element.AlignSelf, "justify": ui.Element.Justify, "textAlign": ui.Element.TextAlign,
	}
	edgeProps = map[string]func(ui.Element, ...float32) ui.Element{
		"padding": ui.Element.Padding, "p": ui.Element.Padding,
		"margin": ui.Element.Margin, "m": ui.Element.Margin,
		"radius": ui.Element.Radius, "borderRadius": ui.Element.Radius,
	}
	pairProps = map[string]func(ui.Element, float32, float32) ui.Element{
		"translate": ui.Element.Translate, "translatePercent": ui.Element.TranslatePercent,
		"skew": ui.Element.Skew, "transformOrigin": ui.Element.TransformOrigin,
	}
	pairOrScalarProps = map[string]func(ui.Element, float32, float32) ui.Element{
		"size": ui.Element.Size, "scale": ui.Element.Scale,
	}
	colorProps = map[string]func(ui.Element, ui.Color) ui.Element{
		"background": ui.Element.Background, "bg": ui.Element.Background,
		"color": ui.Element.TextColor, "textColor": ui.Element.TextColor,
	}
)

func applySingleProp(r *engine.Realm, el ui.Element, name string, v engine.Value) error {
	if fn, ok := floatProps[name]; ok {
		if n, err := r.ToNumber(v); err == nil {
			fn(el, float32(n))
		}
		return nil
	}
	if fn, ok := flagProps[name]; ok {
		if v.IsTrue() {
			fn(el)
		}
		return nil
	}
	if fn, ok := colorProps[name]; ok {
		if s, err := r.ToString(v); err == nil {
			c, err := parseColor(s.GoString())
			if err != nil {
				return err
			}
			fn(el, c)
		}
		return nil
	}
	if fn, ok := alignProps[name]; ok {
		if s, err := r.ToString(v); err == nil {
			if a, ok := parseAlign(s.GoString()); ok {
				fn(el, a)
			}
		}
		return nil
	}
	if fn, ok := edgeProps[name]; ok {
		if nums, err := jsFloat32Slice(r, v); err == nil && len(nums) > 0 {
			fn(el, nums...)
		} else if n, err := r.ToNumber(v); err == nil {
			fn(el, float32(n))
		}
		return nil
	}
	if fn, ok := pairProps[name]; ok {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			fn(el, float32(nums[0]), float32(nums[1]))
		}
		return nil
	}
	if fn, ok := pairOrScalarProps[name]; ok {
		if nums, err := jsFloatSlice(r, v); err == nil && len(nums) == 2 {
			fn(el, float32(nums[0]), float32(nums[1]))
		} else if n, err := r.ToNumber(v); err == nil {
			fn(el, float32(n), float32(n))
		}
		return nil
	}
	if fn, ok := intProps[name]; ok {
		if n, err := r.ToNumber(v); err == nil {
			fn(el, int(n))
		}
		return nil
	}

	switch name {
	case "gradient", "backgroundGradient":
		if v.IsObject() {
			g, err := parseLinearGradient(r, v.AsObject())
			if err != nil {
				return err
			}
			el.LinearGradient(g)
		}
	case "border":
		if v.IsObject() {
			o := v.AsObject()
			w, _ := propFloat(r, o, keyWidth)
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			el.Border(float32(w), c)
		}
	case "shadow":
		if v.IsObject() {
			o := v.AsObject()
			c, err := parseColor(propStrOr(r, o, "color", ""))
			if err != nil {
				return err
			}
			el.Shadow(
				float32(propFloatOr(r, o, "x", 0)), float32(propFloatOr(r, o, "y", 0)),
				float32(propFloatOr(r, o, "blur", 0)), float32(propFloatOr(r, o, "spread", 0)), c,
			)
		}
	case "font", "fontFamily":
		if s, err := r.ToString(v); err == nil {
			el.Font(s.GoString())
		}
	case "textStroke":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				el.TextStroke(float32(propFloatOr(r, o, "width", 0)), col)
			}
		}
	case "textShadow":
		if v.IsObject() {
			o := v.AsObject()
			if col, err := parseColor(propStrOr(r, o, "color", "")); err == nil {
				el.TextShadow(
					float32(propFloatOr(r, o, "x", 0)), float32(propFloatOr(r, o, "y", 0)),
					float32(propFloatOr(r, o, "blur", 0)), col,
				)
			}
		}
	case "zIndex":
		if n, err := r.ToNumber(v); err == nil {
			el.ZIndex(scaleUserZIndex(int(math.Round(n)), 0))
		}
	case "translateX":
		if n, err := r.ToNumber(v); err == nil {
			el.Translate(float32(n), 0)
		}
	case "translateY":
		if n, err := r.ToNumber(v); err == nil {
			el.Translate(0, float32(n))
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
