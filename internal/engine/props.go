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
	if c, ok := cssNamedColors[lower]; ok {
		return c, nil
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
			if err := applySingleProp(r, el, name, v); err != nil {
				return err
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
	"end":    ui.End, "flex-end": ui.End, "right": ui.End, "bottom": ui.End,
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
	var borderCol ui.Color
	hasBorderW, hasBorderCol := false, false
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
		if err := applySingleProp(r, el, name, v); err != nil {
			return err
		}
	}
	if hasBorderW || hasBorderCol {
		if !hasBorderW {
			borderW = 1
		}
		el.Border(borderW, borderCol)
	}
	return nil
}

type inheritedTextStyle struct {
	hasFontSize      bool
	fontSize         float32
	hasColor         bool
	color            ui.Color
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
	textAlign        ui.Align
}

func (s inheritedTextStyle) apply(el ui.Element) {
	if s.hasFontSize {
		el.FontSize(s.fontSize)
	}
	if s.hasColor {
		el.TextColor(s.color)
	}
	if s.hasFont {
		el.Font(s.font)
	}
	if s.hasFontWeight {
		el.FontWeight(s.fontWeight)
	}
	if s.hasBold && s.bold {
		el.Bold()
	}
	if s.hasItalic && s.italic {
		el.Italic()
	}
	if s.hasLetterSpacing {
		el.LetterSpacing(s.letterSpacing)
	}
	if s.hasLineHeight {
		el.LineHeight(s.lineHeight)
	}
	if s.hasTextAlign {
		el.TextAlign(s.textAlign)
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
	flagProps = map[string]func(ui.Element) ui.Element{
		"fill": ui.Element.Fill, "fillWidth": ui.Element.FillWidth, "fillHeight": ui.Element.FillHeight,
		"absolute": ui.Element.Absolute, "clip": ui.Element.Clip,
		"bold": ui.Element.Bold, "italic": ui.Element.Italic, "backfaceHidden": ui.Element.BackfaceHidden,
	}
	lengthProps = map[string]struct {
		px  func(ui.Element, float32) ui.Element
		pct func(ui.Element, float32) ui.Element
	}{
		"width":     {ui.Element.Width, ui.Element.WidthPercent},
		"w":         {ui.Element.Width, ui.Element.WidthPercent},
		"height":    {ui.Element.Height, ui.Element.HeightPercent},
		"h":         {ui.Element.Height, ui.Element.HeightPercent},
		"minWidth":  {ui.Element.MinWidth, ui.Element.MinWidthPercent},
		"maxWidth":  {ui.Element.MaxWidth, ui.Element.MaxWidthPercent},
		"minHeight": {ui.Element.MinHeight, ui.Element.MinHeightPercent},
		"maxHeight": {ui.Element.MaxHeight, ui.Element.MaxHeightPercent},
		"top":       {ui.Element.Top, ui.Element.TopPercent},
		"right":     {ui.Element.Right, ui.Element.RightPercent},
		"bottom":    {ui.Element.Bottom, ui.Element.BottomPercent},
		"left":      {ui.Element.Left, ui.Element.LeftPercent},
		"flexBasis": {ui.Element.Basis, ui.Element.BasisPercent},
	}
	floatProps = map[string]func(ui.Element, float32) ui.Element{
		"widthPercent": ui.Element.WidthPercent, "heightPercent": ui.Element.HeightPercent,
		"grow": ui.Element.Grow, "flex": ui.Element.Grow, "flexGrow": ui.Element.Grow,
		"flexShrink": ui.Element.Shrink, "gap": ui.Element.Gap,
		"paddingTop": ui.Element.PaddingTop, "paddingRight": ui.Element.PaddingRight,
		"paddingBottom": ui.Element.PaddingBottom, "paddingLeft": ui.Element.PaddingLeft,
		"marginTop": ui.Element.MarginTop, "marginRight": ui.Element.MarginRight,
		"marginBottom": ui.Element.MarginBottom, "marginLeft": ui.Element.MarginLeft,
		"opacity": ui.Element.Opacity, "blur": ui.Element.Blur,
		"fontSize": ui.Element.FontSize, "letterSpacing": ui.Element.LetterSpacing, "lineHeight": ui.Element.LineHeight,
		"translateZ": ui.Element.TranslateZ, "rotate": ui.Element.Rotate,
		"rotateX": ui.Element.RotateX, "rotateY": ui.Element.RotateY, "perspective": ui.Element.Perspective,
	}
	alignProps = map[string]func(ui.Element, ui.Align) ui.Element{
		"align": ui.Element.AlignItems, "alignItems": ui.Element.AlignItems,
		"alignSelf": ui.Element.AlignSelf,
		"justify":   ui.Element.Justify, "justifyContent": ui.Element.Justify,
		"textAlign": ui.Element.TextAlign,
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
		"background": ui.Element.Background, "bg": ui.Element.Background, "backgroundColor": ui.Element.Background,
		"color": ui.Element.TextColor, "textColor": ui.Element.TextColor,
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

func applyCSSTransformString(el ui.Element, s string) {
	s = strings.TrimSpace(s)
	if s == "" || strings.EqualFold(s, "none") {
		return
	}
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
				el.TranslatePercent(v0, v1)
			} else {
				el.Translate(v0, v1)
			}
		case "translatex":
			if pct0 {
				el.TranslatePercent(v0, 0)
			} else {
				el.Translate(v0, 0)
			}
		case "translatey":
			if pct0 {
				el.TranslatePercent(0, v0)
			} else {
				el.Translate(0, v0)
			}
		case "translatez":
			el.TranslateZ(v0)
		case "scale":
			if ok1 {
				el.Scale(v0, v1)
			} else {
				el.Scale(v0, v0)
			}
		case "scalex":
			el.Scale(v0, 1)
		case "scaley":
			el.Scale(1, v0)
		case "rotate", "rotatez":
			el.Rotate(v0)
		case "rotatex":
			el.RotateX(v0)
		case "rotatey":
			el.RotateY(v0)
		case "skew":
			el.Skew(v0, v1)
		case "skewx":
			el.Skew(v0, 0)
		case "skewy":
			el.Skew(0, v0)
		case "perspective":
			el.Perspective(v0)
		}
	}
}

func applySingleProp(r *engine.Realm, el ui.Element, name string, v engine.Value) error {
	if lp, ok := lengthProps[name]; ok {
		if n, isPct, valid := parseCSSLength(r, v); valid {
			if isPct {
				lp.pct(el, n)
			} else {
				lp.px(el, n)
			}
		}
		return nil
	}
	if fn, ok := floatProps[name]; ok {
		if n, ok := parseCSSPx(r, v); ok {
			fn(el, n)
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
		if v.IsString() {
			fields := strings.Fields(v.AsString().GoString())
			var nums []float32
			for _, f := range fields {
				if p, err := strconv.ParseFloat(strings.TrimSuffix(f, "px"), 64); err == nil && !math.IsNaN(p) {
					nums = append(nums, float32(p))
				}
			}
			if len(nums) > 0 {
				fn(el, nums...)
			}
		} else if nums, err := jsFloat32Slice(r, v); err == nil && len(nums) > 0 {
			fn(el, nums...)
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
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
		} else if n, err := r.ToNumber(v); err == nil && !math.IsNaN(n) {
			fn(el, float32(n), float32(n))
		}
		return nil
	}

	switch name {
	case "fontWeight":
		if w, ok := parseFontWeight(r, v); ok {
			el.FontWeight(w)
		}
	case "fontStyle":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "italic") {
			el.Italic()
		}
	case "textDecoration":
		if s, err := r.ToString(v); err == nil {
			dec := strings.ToLower(s.GoString())
			if strings.Contains(dec, "underline") {
				el.Underline()
			}
			if strings.Contains(dec, "line-through") {
				el.Strikethrough()
			}
		}
	case "flexDirection":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "row":
				el.Row()
			case "row-reverse":
				el.Row().Reverse()
			case "column":
				el.Column()
			case "column-reverse":
				el.Column().Reverse()
			}
		}
	case "flexWrap":
		if s, err := r.ToString(v); err == nil {
			switch strings.ToLower(strings.TrimSpace(s.GoString())) {
			case "wrap":
				el.Wrap()
			case "wrap-reverse":
				el.WrapReverse()
			}
		}
	case "position":
		if s, err := r.ToString(v); err == nil && strings.EqualFold(strings.TrimSpace(s.GoString()), "absolute") {
			el.Absolute()
		}
	case "overflow":
		if s, err := r.ToString(v); err == nil {
			ov := strings.ToLower(strings.TrimSpace(s.GoString()))
			if ov == "hidden" || ov == "clip" {
				el.Clip()
			}
		}
	case "transform":
		if s, err := r.ToString(v); err == nil {
			applyCSSTransformString(el, s.GoString())
		}
	case "gradient", "backgroundGradient":
		if v.IsObject() {
			g, err := parseLinearGradient(r, v.AsObject())
			if err != nil {
				return err
			}
			el.LinearGradient(g)
		}
	case "border":
		if v.IsString() {
			// Parse CSS shorthand e.g. "2px solid red" or "1px solid #fff"
			fields := strings.Fields(v.AsString().GoString())
			if len(fields) >= 1 {
				w := float32(1)
				if f, err := strconv.ParseFloat(strings.TrimSuffix(fields[0], "px"), 64); err == nil {
					w = float32(f)
				}
				var col ui.Color
				if len(fields) >= 3 {
					col, _ = parseColor(strings.Join(fields[2:], " "))
				} else if len(fields) == 2 {
					col, _ = parseColor(fields[1])
				}
				el.Border(w, col)
			}
		} else if v.IsObject() {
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
		if n, ok := parseCSSPx(r, v); ok {
			el.Translate(n, 0)
		}
	case "translateY":
		if n, ok := parseCSSPx(r, v); ok {
			el.Translate(0, n)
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
