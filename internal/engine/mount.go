package engine

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

var (
	keyZIndex            = engine.InternKey("zIndex")
	keyFill              = engine.InternKey("fill")
	keyFillWidth         = engine.InternKey("fillWidth")
	keyFillHeight        = engine.InternKey("fillHeight")
	keyAbsolute          = engine.InternKey("absolute")
	keyTop               = engine.InternKey("top")
	keyRight             = engine.InternKey("right")
	keyBottom            = engine.InternKey("bottom")
	keyLeft              = engine.InternKey("left")
	keyMargin            = engine.InternKey("margin")
	keyM                 = engine.InternKey("m")
	keyW                 = engine.InternKey("w")
	keyH                 = engine.InternKey("h")
	keySize              = engine.InternKey("size")
	keyWidthPercent      = engine.InternKey("widthPercent")
	keyHeightPercent     = engine.InternKey("heightPercent")
	keyGap               = engine.InternKey("gap")
	keyPadding           = engine.InternKey("padding")
	keyP                 = engine.InternKey("p")
	keyAlign             = engine.InternKey("align")
	keyAlignItems        = engine.InternKey("alignItems")
	keyJustify           = engine.InternKey("justify")
	keyJustifyContent    = engine.InternKey("justifyContent")
	keyFlexDirection     = engine.InternKey("flexDirection")
	keyDisplay           = engine.InternKey("display")
	keyPosition          = engine.InternKey("position")
	keyObjectFit         = engine.InternKey("objectFit")
	keyOpacity           = engine.InternKey("opacity")
	keyContentTransition = engine.InternKey("contentTransition")
)

func effectivePropFloat(r *engine.Realm, propsObj *engine.Object, k engine.PropertyKey) (float64, bool) {
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if v, ok := propFloat(r, styleObj, k); ok {
			return v, true
		}
	}
	return propFloat(r, propsObj, k)
}

func effectivePropInt(r *engine.Realm, propsObj *engine.Object, k engine.PropertyKey) (int, bool) {
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if v, ok := propInt(r, styleObj, k); ok {
			return v, true
		}
	}
	return propInt(r, propsObj, k)
}

func effectivePropString(r *engine.Realm, propsObj *engine.Object, k engine.PropertyKey) (string, bool) {
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if v, ok := propString(r, styleObj, k); ok {
			return v, true
		}
	}
	return propString(r, propsObj, k)
}

func hasEffectivePropKey(r *engine.Realm, propsObj *engine.Object, k engine.PropertyKey) bool {
	if hasPropKey(r, propsObj, k) {
		return true
	}
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		return hasPropKey(r, styleObj, k)
	}
	return false
}

func effectiveIsAbsolute(r *engine.Realm, propsObj *engine.Object) bool {
	if propsObj == nil {
		return false
	}
	if propBoolOr(r, propsObj, "absolute", false) {
		return true
	}
	if pos, ok := effectivePropString(r, propsObj, keyPosition); ok && strings.EqualFold(strings.TrimSpace(pos), "absolute") {
		return true
	}
	return false
}

func isInvisibleStatic(r *engine.Realm, propsObj *engine.Object) bool {
	if propsObj == nil {
		return false
	}
	op, ok := effectivePropFloat(r, propsObj, keyOpacity)
	if !ok || op > 0 {
		return false
	}
	return !hasPropKey(r, propsObj, keyTransition) &&
		!hasPropKey(r, propsObj, keyContentTransition) &&
		!hasPropKey(r, propsObj, keyPose) &&
		!hasPropKey(r, propsObj, keyMotion)
}

type siblingStack struct {
	band         int
	sawAbs       bool
	sawFill      bool
	layerStage   bool
	fullViewport bool
}

func (vm *workerVM) withChildStack(layerStage bool, fn func()) {
	vm.stacks.Push(siblingStack{layerStage: layerStage})
	defer vm.stacks.Pop()
	fn()
}

func (vm *workerVM) withViewportStack(layerStage, fullViewport bool, fn func()) {
	vm.stacks.Push(siblingStack{layerStage: layerStage, fullViewport: fullViewport})
	defer vm.stacks.Pop()
	fn()
}

func (vm *workerVM) assignSiblingZ(el *ui.Element, userZ int, hasUserZ, isAbs bool) {
	band := 0
	if st := vm.stacks.Top(); st != nil {
		if !isAbs && st.sawAbs {
			st.band++
			st.sawAbs = false
		}
		if isAbs {
			st.sawAbs = true
		}
		band = st.band
	}
	if !hasUserZ && band == 0 {
		return
	}
	el.Style.ZIndex = scaleUserZIndex(userZ, band)
	el.Style.ZIndexSet = true
}

func (vm *workerVM) assignAnimKey(parent, el *ui.Element, tag string, keyVal engine.Value) {
	if el == nil || !vm.eng.HasStatefulUI() {
		return
	}
	parentKey := ""
	idx := 0
	if parent != nil {
		parentKey = parent.Key
		idx = len(parent.Children)
	}
	if !keyVal.IsNullish() {
		if ks, err := vm.rt.Realm().ToString(keyVal); err == nil {
			el.Key = parentKey + "/" + tag + "#" + ks.GoString()
			return
		}
	}
	el.Key = parentKey + "/" + tag + ":" + strconv.Itoa(idx)
}

func hasPropKey(r *engine.Realm, o *engine.Object, k engine.PropertyKey) bool {
	if o == nil {
		return false
	}
	_, ok := propVal(r, o, k)
	return ok
}

func hasExplicitFlexLayoutProps(r *engine.Realm, o *engine.Object) bool {
	if o == nil {
		return false
	}
	return hasEffectivePropKey(r, o, keyGap) ||
		hasEffectivePropKey(r, o, keyPadding) || hasEffectivePropKey(r, o, keyP) ||
		hasEffectivePropKey(r, o, keyAlign) || hasEffectivePropKey(r, o, keyAlignItems) ||
		hasEffectivePropKey(r, o, keyJustify) || hasEffectivePropKey(r, o, keyJustifyContent) ||
		hasEffectivePropKey(r, o, keyFlexDirection)
}

// shouldOverlayFill reports whether a `fill` child mounted directly inside a
// compositing stage (<Layer>, <Sequence>, <Camera>, or composition root) should
// overlay the full stage rather than sharing column flex height with an earlier
// `fill` sibling (e.g. multiple stacked `<Canvas fill>` layers).
func (vm *workerVM) shouldOverlayFill(r *engine.Realm, propsObj *engine.Object) bool {
	st := vm.stacks.Top()
	if propsObj == nil || st == nil {
		return false
	}
	if !st.layerStage || !propBoolOr(r, propsObj, "fill", false) {
		return false
	}
	for _, k := range []engine.PropertyKey{
		keyAbsolute, keyPosition, keyTop, keyRight, keyBottom, keyLeft,
		keyMargin, keyM, keyWidth, keyW, keyHeight, keyH,
		keySize, keyWidthPercent, keyHeightPercent,
	} {
		if hasEffectivePropKey(r, propsObj, k) {
			return false
		}
	}
	if !st.sawFill {
		st.sawFill = true
		return false
	}
	return true
}

func applyOverlayFillStyle(el *ui.Element) {
	el.Style.Absolute = true
	el.Style.Top = ui.Px(0)
	el.Style.Right = ui.Px(0)
	el.Style.Bottom = ui.Px(0)
	el.Style.Left = ui.Px(0)
}

func outerFillsAxes(r *engine.Realm, propsObj *engine.Object, overlayFill bool) (fillW, fillH bool) {
	if overlayFill {
		return true, true
	}
	if propsObj == nil {
		return false, false
	}
	hasFill := propBoolOr(r, propsObj, "fill", false)
	fillW = hasFill || propBoolOr(r, propsObj, "fillWidth", false) ||
		hasEffectivePropKey(r, propsObj, keyWidth) || hasEffectivePropKey(r, propsObj, keyW) ||
		hasEffectivePropKey(r, propsObj, keySize) || hasEffectivePropKey(r, propsObj, keyWidthPercent) ||
		(hasEffectivePropKey(r, propsObj, keyLeft) && hasEffectivePropKey(r, propsObj, keyRight))
	fillH = hasFill || propBoolOr(r, propsObj, "fillHeight", false) ||
		hasEffectivePropKey(r, propsObj, keyHeight) || hasEffectivePropKey(r, propsObj, keyH) ||
		hasEffectivePropKey(r, propsObj, keySize) || hasEffectivePropKey(r, propsObj, keyHeightPercent) ||
		(hasEffectivePropKey(r, propsObj, keyTop) && hasEffectivePropKey(r, propsObj, keyBottom))
	return fillW, fillH
}

func applyInnerFill(el *ui.Element, fillW, fillH bool) {
	if fillW {
		el.Style.Width = ui.Fill()
	}
	if fillH {
		el.Style.Height = ui.Fill()
	}
}

func propDuration(r *engine.Realm, o *engine.Object) int {
	if o == nil {
		return 0
	}
	if v, ok := propInt(r, o, keyDuration); ok {
		return v
	}
	if v, ok := propInt(r, o, keyDurationInFrames); ok {
		return v
	}
	return 0
}

func (vm *workerVM) resolveAssetSrc(r *engine.Realm, propsObj *engine.Object, tag, kind string) (int64, bool, error) {
	if propsObj == nil {
		return 0, false, fmt.Errorf("%s requires a src prop", tag)
	}
	srcVal, ok := propVal(r, propsObj, keySrc)
	if !ok {
		return 0, false, fmt.Errorf("%s requires a src prop", tag)
	}
	if srcVal.IsString() {
		pathStr := srcVal.AsString().GoString()
		if pathStr == "" {
			return 0, true, fmt.Errorf("%s src path is empty", tag)
		}
		muted := propBoolOr(r, propsObj, "muted", false) || propBoolOr(r, propsObj, "noAudio", false)
		id, err := vm.eng.assets.LoadCached(kind, pathStr, VideoOptions{FPS: vm.eng.spec.FPS, NoAudio: muted})
		return id, true, err
	}
	id, ok := extractAssetID(r, srcVal, kind)
	if !ok {
		return 0, false, fmt.Errorf("%s src must be a %s handle or file path/URL", tag, kind)
	}
	return id, false, nil
}

func applyImageFit(r *engine.Realm, img *ui.Element, propsObj *engine.Object) {
	if fitStr, ok := effectivePropString(r, propsObj, keyObjectFit); ok {
		img.ObjectFit = parseImageFit(fitStr)
		return
	}
	if fitStr, ok := propString(r, propsObj, engine.InternKey("fit")); ok {
		img.ObjectFit = parseImageFit(fitStr)
	}
}

func videoTargetFrame(r *engine.Realm, propsObj *engine.Object) int {
	frameIdx := propFloatOr(r, propsObj, "frame", 0)
	startFrom := propFloatOr(r, propsObj, "startFrom", 0)
	if tb, ok := propFloat(r, propsObj, engine.InternKey("trimBefore")); ok {
		startFrom = tb
	}
	rate := propFloatOr(r, propsObj, "playbackRate", 1)
	if rate <= 0 {
		rate = 1
	}
	return max(0, int(math.Floor(frameIdx*rate+startFrom)))
}

func (vm *workerVM) mountSubFrame(parent *ui.Element, sub hk.Frame, children engine.Value) error {
	vm.pushFrame(sub)
	defer vm.popFrame()
	return vm.mountValue(parent, children)
}

func (vm *workerVM) mountPrecompTag(r *engine.Realm, tag string, propsObj *engine.Object, childrenVal engine.Value) error {
	pf := vm.precompOut
	switch tag {
	case "Canvas":
		if propsObj != nil {
			if drawFn, ok := propVal(r, propsObj, engine.InternKey("draw")); ok && engine.IsCallable(drawFn) {
				mode := propStrOr(r, propsObj, "mode", "")
				var cmds []amcanvas.DrawCmd
				var err error
				if mode == "2d" || mode == "2D" {
					cmds, err = vm.recordCanvas2DCommands(drawFn)
				} else {
					cmds, err = vm.recordCanvasCommands(drawFn)
				}
				if err != nil {
					return err
				}
				pf.canvases = append(pf.canvases, cmds)
			}
		}
		return vm.mountValue(nil, childrenVal)
	case "PixelCanvas":
		bmp, _, _, err := vm.buildPixelBitmap(r, propsObj)
		if err != nil {
			return err
		}
		pf.bitmaps = append(pf.bitmaps, bmp)
		return vm.mountValue(nil, childrenVal)
	case "__Canvas3D":
		if propsObj != nil {
			s3Obj, err := vm.evalScene3DProp(r, propsObj)
			if err != nil {
				return err
			}
			if s3Obj != nil {
				frame, rtBindings, vcBindings, maxRTSlot, err := vm.decodeScene3DObject(r, s3Obj)
				if err != nil {
					return err
				}
				pf.scenes3D = append(pf.scenes3D, &precompScene3D{
					frame:      frame,
					rtBindings: rtBindings,
					vcBindings: vcBindings,
					maxRTSlot:  maxRTSlot,
				})
			}
		}
		return vm.mountValue(nil, childrenVal)
	case "__Video", "Video":
		if propsObj != nil {
			if id, _, err := vm.resolveAssetSrc(r, propsObj, "Video", "video"); err == nil {
				if vc, ok := vm.eng.assets.Video(id); ok {
					vc.Prefetch(videoTargetFrame(r, propsObj))
				}
			}
		}
		return nil
	case "Text", "Spacer", "Img", "img", "br", "Path", "__Gif", "Gif":
		return nil
	default:
		return vm.mountValue(nil, childrenVal)
	}
}

func (vm *workerVM) currentTextStyle() inheritedTextStyle {
	st, _ := vm.textStyles.Peek()
	return st
}

func (vm *workerVM) withTextStyle(style inheritedTextStyle, fn func()) {
	vm.textStyles.Push(style)
	defer vm.textStyles.Pop()
	fn()
}

func (vm *workerVM) mountTextNode(parent *ui.Element, text string) {
	if text == "" || parent == nil {
		return
	}
	el := ui.Text(text)
	vm.assignAnimKey(parent, el, "Text", moejs.Undefined())
	parent.Add(el)
	vm.currentTextStyle().apply(el)
	vm.assignSiblingZ(el, 0, false, false)
}

var htmlContainerTags = adt.NewSet(
	"div", "section", "main", "article",
	"header", "footer", "nav", "aside",
)

func htmlTextTagStyle(tag string) (inheritedTextStyle, bool) {
	switch tag {
	case "span", "p", "label", "code", "pre":
		return inheritedTextStyle{}, true
	case "h1":
		return inheritedTextStyle{hasFontSize: true, fontSize: 32, hasBold: true, bold: true}, true
	case "h2":
		return inheritedTextStyle{hasFontSize: true, fontSize: 24, hasBold: true, bold: true}, true
	case "h3":
		return inheritedTextStyle{hasFontSize: true, fontSize: 18.72, hasBold: true, bold: true}, true
	case "h4":
		return inheritedTextStyle{hasFontSize: true, fontSize: 16, hasBold: true, bold: true}, true
	case "h5":
		return inheritedTextStyle{hasFontSize: true, fontSize: 13.28, hasBold: true, bold: true}, true
	case "h6":
		return inheritedTextStyle{hasFontSize: true, fontSize: 10.72, hasBold: true, bold: true}, true
	case "strong", "b":
		return inheritedTextStyle{hasBold: true, bold: true}, true
	case "em", "i":
		return inheritedTextStyle{hasItalic: true, italic: true}, true
	default:
		return inheritedTextStyle{}, false
	}
}

func overlayTagDefaults(base, def inheritedTextStyle) inheritedTextStyle {
	if def.hasFontSize {
		base.hasFontSize, base.fontSize = true, def.fontSize
	}
	if def.hasBold {
		base.hasBold, base.bold = true, def.bold
	}
	if def.hasItalic {
		base.hasItalic, base.italic = true, def.italic
	}
	return base
}

func isTextOnlyValue(r *engine.Realm, v engine.Value) bool {
	if v.IsNullish() || v.IsBool() || v.IsString() || v.IsNumber() {
		return true
	}
	if !v.IsObject() {
		return true
	}
	if isArr, err := r.IsArray(v); err == nil && isArr {
		o := v.AsObject()
		n, err := r.LengthOfArrayLike(o)
		if err != nil {
			return false
		}
		for i := range n {
			item, err := o.Get(r, engine.IndexKey(uint32(i)), v)
			if err != nil || !isTextOnlyValue(r, item) {
				return false
			}
		}
		return true
	}
	return false
}

// mountValue walks a JSX descriptor (or array/primitive) top-down and builds
// ui.Element nodes under parent. When vm.audioOnly or vm.precompOut is active,
// it walks the exact same control flow without constructing ui.Elements.
func (vm *workerVM) mountValue(parent *ui.Element, v engine.Value) error {
	if v.IsNullish() || v.IsBool() {
		return nil
	}
	r := vm.rt.Realm()

	if v.IsString() || v.IsNumber() {
		if vm.audioOnly || vm.precompOut != nil {
			return nil
		}
		s, err := r.ToString(v)
		if err != nil {
			return err
		}
		vm.mountTextNode(parent, s.GoString())
		return nil
	}
	if !v.IsObject() {
		return nil
	}
	obj := v.AsObject()

	if isArr, err := r.IsArray(v); err == nil && isArr {
		n, err := r.LengthOfArrayLike(obj)
		if err != nil {
			return err
		}
		if vm.audioOnly || vm.precompOut != nil {
			for i := range n {
				item, err := obj.Get(r, engine.IndexKey(uint32(i)), v)
				if err != nil {
					return err
				}
				if err := vm.mountValue(nil, item); err != nil {
					return err
				}
			}
			return nil
		}
		var textBuf strings.Builder
		flushText := func() {
			if textBuf.Len() > 0 {
				vm.mountTextNode(parent, textBuf.String())
				textBuf.Reset()
			}
		}
		for i := range n {
			item, err := obj.Get(r, engine.IndexKey(uint32(i)), v)
			if err != nil {
				return err
			}
			if item.IsNullish() || item.IsBool() {
				continue
			}
			if item.IsString() || item.IsNumber() {
				s, err := r.ToString(item)
				if err != nil {
					return err
				}
				textBuf.WriteString(s.GoString())
				continue
			}
			flushText()
			if err := vm.mountValue(parent, item); err != nil {
				return err
			}
		}
		flushText()
		return nil
	}

	marker, err := obj.Get(r, keyAM, v)
	if err != nil || !marker.IsTrue() {
		return nil
	}
	nodeType, err := obj.Get(r, keyType, v)
	if err != nil {
		return err
	}
	propsVal, err := obj.Get(r, keyProps, v)
	if err != nil {
		return err
	}
	var propsObj *engine.Object
	if propsVal.IsObject() {
		propsObj = propsVal.AsObject()
	}
	keyVal, _ := obj.Get(r, keyKey, v)

	// Lazy Function Component: invoked NOW so useFrame() sees the exact active Sequence!
	if engine.IsCallable(nodeType) {
		if vm.audioOnly && canSkipAudioFreeComponent(r, nodeType, propsVal) {
			return nil
		}
		arg := propsVal
		if arg.IsNullish() {
			arg = engine.ObjectValue(r.NewObject())
		}
		res, err := vm.rt.CallFunction(nodeType, moejs.Undefined(), arg)
		if err != nil {
			return err
		}
		return vm.mountValue(parent, res)
	}

	if !nodeType.IsString() {
		return fmt.Errorf("anonmotion: unsupported JSX node type %s", nodeType.String())
	}
	tag := nodeType.AsString().GoString()

	var childrenVal engine.Value = moejs.Undefined()
	if propsObj != nil {
		if cv, err := propsObj.Get(r, keyChildren, propsVal); err == nil {
			childrenVal = cv
		}
	}

	switch tag {
	case "__Fragment", "Fragment":
		return vm.mountValue(parent, childrenVal)
	case "__ContextProvider":
		return vm.mountContextProvider(parent, r, propsObj, childrenVal)
	case "__Sequence", "Sequence":
		return vm.mountSequence(parent, r, propsObj, keyVal, childrenVal)
	case "__Series", "Series":
		return vm.mountSeries(parent, r, childrenVal)
	case "__Loop", "Loop":
		return vm.mountLoop(parent, r, propsObj, keyVal, childrenVal)
	case "__Layer":
		return vm.mountLayer(parent, r, propsObj, keyVal, childrenVal)
	case "__Camera":
		return vm.mountCamera(parent, r, propsObj, keyVal, childrenVal)
	}

	if vm.audioOnly {
		if (tag == "__Video" || tag == "Video") && propsObj != nil && !propBoolOr(r, propsObj, "muted", false) {
			if id, isStr, err := vm.resolveAssetSrc(r, propsObj, "Video", "video"); err == nil && isStr {
				if vc, ok := vm.eng.assets.Video(id); ok && vc.AudioSoundID() > 0 {
					if err := vm.emitAudioCue(r, vc.AudioSoundID(), propsObj, propsVal); err != nil {
						return err
					}
				}
			}
		}
		if !childrenVal.IsNullish() {
			return vm.mountValue(nil, childrenVal)
		}
		return nil
	}
	if vm.precompOut != nil {
		return vm.mountPrecompTag(r, tag, propsObj, childrenVal)
	}

	overlayFill := vm.shouldOverlayFill(r, propsObj)
	isAbs := overlayFill || effectiveIsAbsolute(r, propsObj)
	userZ, hasUserZ := 0, false
	if propsObj != nil {
		userZ, hasUserZ = effectivePropInt(r, propsObj, keyZIndex)
	}
	if isAbs && isInvisibleStatic(r, propsObj) {
		el := ui.Box()
		el.Style.Absolute = true
		el.Style.Width = ui.Px(0)
		el.Style.Height = ui.Px(0)
		vm.assignAnimKey(parent, el, tag, keyVal)
		parent.Add(el)
		vm.assignSiblingZ(el, userZ, hasUserZ, true)
		return nil
	}

	effectsChain, err := collectEffectsProp(vm, propsObj)
	if err != nil {
		return err
	}

	mountInner := func(dst *ui.Element, singleEffect hk.LayerEffect, wrapped, fillW, fillH bool) error {
		var el *ui.Element
		isContainer := false
		childTextStyle := mergeInheritedTextStyle(vm.currentTextStyle(), r, propsObj)

		switch tag {
		case "Text":
			txt, err := collectText(r, childrenVal)
			if err != nil {
				return err
			}
			el = ui.Text(txt)
			vm.currentTextStyle().apply(el)
		default:
			if tagDefStyle, isHTMLText := htmlTextTagStyle(tag); isHTMLText {
				if isTextOnlyValue(r, childrenVal) {
					txt, err := collectText(r, childrenVal)
					if err != nil {
						return err
					}
					el = ui.Text(txt)
					overlayTagDefaults(vm.currentTextStyle(), tagDefStyle).apply(el)
				} else {
					el, isContainer = ui.Row(), true
					childTextStyle = mergeInheritedTextStyle(overlayTagDefaults(vm.currentTextStyle(), tagDefStyle), r, propsObj)
				}
			} else if htmlContainerTags.Has(tag) {
				el, isContainer = ui.Box(), true
				if disp, ok := effectivePropString(r, propsObj, keyDisplay); ok {
					d := strings.ToLower(strings.TrimSpace(disp))
					if (d == "flex" || d == "inline-flex") && !hasEffectivePropKey(r, propsObj, keyFlexDirection) {
						el.Style.FlexDirection = ui.FlexRow
					}
				}
			} else {
				switch tag {
				case "Column":
					el, isContainer = ui.Column(), true
				case "Row":
					el, isContainer = ui.Row(), true
				case "Box":
					el, isContainer = ui.Box(), true
				case "br":
					el = ui.Text("")
				case "Spacer":
					el = ui.Spacer()
				case "Img", "img":
					id, _, err := vm.resolveAssetSrc(r, propsObj, tag, "image")
					if err != nil {
						return err
					}
					bmp, ok := vm.eng.assets.Image(id)
					if !ok {
						return fmt.Errorf("%s: unknown image handle %d", tag, id)
					}
					el = ui.Image(bmp)
					applyImageFit(r, el, propsObj)
				case "__Video", "Video":
					id, isStr, err := vm.resolveAssetSrc(r, propsObj, "Video", "video")
					if err != nil {
						return err
					}
					vc, ok := vm.eng.assets.Video(id)
					if !ok {
						return fmt.Errorf("Video: unknown video handle %d", id)
					}
					if isStr && !propBoolOr(r, propsObj, "muted", false) && vc.AudioSoundID() > 0 {
						if err := vm.emitAudioCue(r, vc.AudioSoundID(), propsObj, propsVal); err != nil {
							return err
						}
					}
					targetFrame := videoTargetFrame(r, propsObj)
					bmp, err := vc.FrameAtForRender(targetFrame, vm.rootFrameIdx, vm.eng.spec.MotionBlur.Samples <= 1)
					if err != nil {
						return fmt.Errorf("Video frame %d: %w", targetFrame, err)
					}
					el = ui.Image(bmp)
					applyImageFit(r, el, propsObj)
				case "__Gif", "Gif":
					id, _, err := vm.resolveAssetSrc(r, propsObj, "Gif", "gif")
					if err != nil {
						return err
					}
					gc, ok := vm.eng.assets.Gif(id)
					if !ok {
						return fmt.Errorf("Gif: unknown gif handle %d", id)
					}
					loop := propBoolOr(r, propsObj, "loop", true)
					rate := propFloatOr(r, propsObj, "playbackRate", 1)
					if rate <= 0 {
						rate = 1
					}
					var bmp *hk.Bitmap
					if explicitFrame, ok := propFloat(r, propsObj, engine.InternKey("gifFrame")); ok {
						bmp = gc.FrameAtIndex(int(math.Floor(explicitFrame)), loop)
					} else {
						sec := 0.0
						if f, ok := vm.currentFrame(); ok {
							frameIdx := propFloatOr(r, propsObj, "frame", float64(f.Index())) + propFloatOr(r, propsObj, "startFrom", 0)
							fps := f.FPS
							if fps <= 0 {
								fps = 30
							}
							sec = (frameIdx / fps) * rate
						}
						bmp = gc.FrameAtSeconds(sec, loop)
					}
					if bmp == nil {
						return fmt.Errorf("Gif: empty gif clip %d", id)
					}
					el = ui.Image(bmp)
					applyImageFit(r, el, propsObj)
				case "Path":
					if el, err = vm.buildPathElement(r, propsObj); err != nil {
						return err
					}
				case "Canvas":
					if el, err = vm.buildCanvasElement(r, propsObj, wrapped); err != nil {
						return err
					}
					isContainer = true
				case "PixelCanvas":
					if el, err = vm.buildPixelCanvasElement(r, propsObj); err != nil {
						return err
					}
				case "ShaderFill":
					if el, err = vm.buildShaderFillElement(r, propsObj); err != nil {
						return err
					}
					isContainer = true
				case "__Canvas3D":
					var rtSlots []*hk.Bitmap
					if el, rtSlots, err = vm.buildCanvas3DElement(r, propsObj); err != nil {
						return err
					}
					if el.Key == "" {
						vm.assignAnimKey(dst, el, tag, keyVal)
					}
					dst.Add(el)
					if len(rtSlots) > 0 && !childrenVal.IsNullish() {
						prevRT := vm.renderTexSlots
						vm.renderTexSlots = rtSlots
						var childErr error
						vm.withTextStyle(childTextStyle, func() {
							vm.withChildStack(false, func() {
								childErr = vm.mountValue(el, childrenVal)
							})
						})
						vm.renderTexSlots = prevRT
						if childErr != nil {
							return childErr
						}
					}
					goto postAttach
				case "__RenderTexture":
					if el, err = vm.buildRenderTextureElement(r, propsObj); err != nil {
						return err
					}
					isContainer = true
				default:
					return fmt.Errorf("anonmotion: unknown element <%s>", tag)
				}
			}
		}

		if el.Key == "" {
			vm.assignAnimKey(dst, el, tag, keyVal)
		}
		dst.Add(el)

	postAttach:
		var skip adt.Set[string]
		if wrapped {
			skip = wrappedOuterProps // the outer effect wrapper owns layout, transforms, and opacity
			applyInnerFill(el, fillW, fillH)
		} else {
			if overlayFill {
				applyOverlayFillStyle(el)
				skip = skipFillProp
			}
			vm.assignSiblingZ(el, userZ, hasUserZ, isAbs)
		}
		if err := applyPropsSkipping(vm, el, propsObj, skip); err != nil {
			return err
		}
		if singleEffect != nil {
			el.Style.Effect = singleEffect
		}
		if isContainer && !childrenVal.IsNullish() {
			var childErr error
			vm.withTextStyle(childTextStyle, func() {
				vm.withChildStack(false, func() {
					childErr = vm.mountValue(el, childrenVal)
				})
			})
			return childErr
		}
		return nil
	}

	if len(effectsChain) == 0 {
		return mountInner(parent, nil, false, false, false)
	}
	if handled, err := vm.tryMountPooledLeafEffects(parent, r, tag, propsObj, propsVal, childrenVal, effectsChain, overlayFill, isAbs, userZ, hasUserZ); handled || err != nil {
		return err
	}
	if len(effectsChain) == 1 {
		return mountInner(parent, effectsChain[0], false, false, false)
	}
	fillW, fillH := outerFillsAxes(r, propsObj, overlayFill)
	var wrapChain func(dst *ui.Element, idx int) error
	wrapChain = func(dst *ui.Element, idx int) error {
		if idx == 0 {
			return mountInner(dst, effectsChain[0], true, fillW, fillH)
		}
		box := ui.Box()
		box.Style.Effect = effectsChain[idx]
		vm.assignAnimKey(dst, box, "EffectWrap", keyVal)
		dst.Add(box)
		if idx == len(effectsChain)-1 {
			var outerSkip adt.Set[string]
			if overlayFill {
				applyOverlayFillStyle(box)
				outerSkip = skipFillProp
			}
			if err := applyOuterProps(r, box, propsObj, wrappedOuterProps, outerSkip); err != nil {
				return err
			}
			vm.assignSiblingZ(box, userZ, hasUserZ, isAbs)
		} else {
			applyInnerFill(box, fillW, fillH)
		}
		return wrapChain(box, idx-1)
	}
	return wrapChain(parent, len(effectsChain)-1)
}

func (vm *workerVM) mountContextProvider(parent *ui.Element, r *engine.Realm, propsObj *engine.Object, childrenVal engine.Value) error {
	if id, ok := propInt(r, propsObj, keyAssetID); ok {
		val, _ := propsObj.Get(r, keyValue, engine.ObjectValue(propsObj))
		vm.contextStack.Push(contextEntry{id: int64(id), val: val})
		defer vm.contextStack.Pop()
	}
	return vm.mountValue(parent, childrenVal)
}

func (vm *workerVM) mountSequenceWindow(parent *ui.Element, f hk.Frame, from, duration, premountFor, postmountFor int, layoutNone bool, keyVal, childrenVal engine.Value) error {
	sub := f.Shift(from, duration)
	active := sub.Shows()
	fIdx := f.Index()
	inPremount := !active && premountFor > 0 && fIdx >= from-premountFor && fIdx < from
	inPostmount := !active && postmountFor > 0 && duration > 0 && fIdx >= from+duration && fIdx < from+duration+postmountFor
	mounted := active || inPremount || inPostmount

	if vm.audioOnly {
		if !active {
			return nil
		}
		return vm.mountSubFrame(nil, sub, childrenVal)
	}
	if vm.precompOut != nil {
		if !mounted {
			return nil
		}
		return vm.mountSubFrame(nil, sub, childrenVal)
	}

	hidden := inPremount || inPostmount
	mountChildren := func(dst *ui.Element) error {
		if !hidden {
			return vm.mountSubFrame(dst, sub, childrenVal)
		}
		prevMute := vm.muteAudio
		vm.muteAudio = true
		defer func() { vm.muteAudio = prevMute }()
		return vm.mountSubFrame(dst, sub, childrenVal)
	}

	if layoutNone {
		if !mounted {
			return nil
		}
		if !hidden {
			return mountChildren(parent)
		}
		el := ui.Box()
		el.Style.Opacity = 0
		el.Style.OpacitySet = true
		vm.assignAnimKey(parent, el, "Sequence", keyVal)
		parent.Add(el)
		return mountChildren(el)
	}

	var childErr error
	parentFull := false
	if st := vm.stacks.Top(); st != nil {
		parentFull = st.fullViewport
	}
	// Always mount the Layer even while inactive to preserve sibling identity
	// and Enter/Exit transitions.
	el := ui.Layer()
	if hidden {
		el.Style.Opacity = 0
		el.Style.OpacitySet = true
	}
	vm.assignAnimKey(parent, el, "Sequence", keyVal)
	parent.Add(el)
	vm.assignSiblingZ(el, 0, false, true)
	if mounted {
		vm.withViewportStack(true, parentFull, func() {
			childErr = mountChildren(el)
		})
	}
	return childErr
}

func (vm *workerVM) mountSequence(parent *ui.Element, r *engine.Realm, propsObj *engine.Object, keyVal, childrenVal engine.Value) error {
	f, ok := vm.currentFrame()
	if !ok {
		return fmt.Errorf("<Sequence> requires an active frame")
	}
	from, duration := 0, propDuration(r, propsObj)
	premountFor, postmountFor := 0, 0
	layoutNone := false
	if propsObj != nil {
		from = propIntOr(r, propsObj, "from", 0)
		premountFor = max(0, propIntOr(r, propsObj, "premountFor", 0))
		postmountFor = max(0, propIntOr(r, propsObj, "postmountFor", 0))
		layoutNone = propStrOr(r, propsObj, "layout", "") == "none"
	}
	return vm.mountSequenceWindow(parent, f, from, duration, premountFor, postmountFor, layoutNone, keyVal, childrenVal)
}

func (vm *workerVM) mountSeries(parent *ui.Element, r *engine.Realm, childrenVal engine.Value) error {
	f, ok := vm.currentFrame()
	if !ok {
		return fmt.Errorf("<Series> requires an active frame")
	}
	items, err := flattenValues(r, childrenVal)
	if err != nil {
		return err
	}
	cursor := 0
	for _, item := range items {
		if !item.IsObject() {
			continue
		}
		obj := item.AsObject()
		nt, _ := obj.Get(r, keyType, item)
		if !nt.IsString() || (nt.AsString().GoString() != "__SeriesSequence" && nt.AsString().GoString() != "Series.Sequence") {
			if vm.precompOut != nil {
				continue
			}
			return fmt.Errorf("<Series> children must be <Series.Sequence>")
		}
		pv, _ := obj.Get(r, keyProps, item)
		kv, _ := obj.Get(r, keyKey, item)
		var po *engine.Object
		var subChildren engine.Value = moejs.Undefined()
		if pv.IsObject() {
			po = pv.AsObject()
			if cv, err := po.Get(r, keyChildren, pv); err == nil {
				subChildren = cv
			}
		}
		duration := propDuration(r, po)
		offset, premountFor, postmountFor := 0, 0, 0
		layoutNone := false
		if po != nil {
			offset = propIntOr(r, po, "offset", 0)
			premountFor = max(0, propIntOr(r, po, "premountFor", 0))
			postmountFor = max(0, propIntOr(r, po, "postmountFor", 0))
			layoutNone = propStrOr(r, po, "layout", "") == "none"
		}
		from := max(0, cursor+offset)
		if err := vm.mountSequenceWindow(parent, f, from, duration, premountFor, postmountFor, layoutNone, kv, subChildren); err != nil {
			return err
		}
		if duration > 0 {
			cursor = from + duration
		}
	}
	return nil
}

func (vm *workerVM) mountLoop(parent *ui.Element, r *engine.Realm, propsObj *engine.Object, keyVal, childrenVal engine.Value) error {
	f, ok := vm.currentFrame()
	if !ok {
		return fmt.Errorf("<Loop> requires an active frame")
	}
	duration := propDuration(r, propsObj)
	if duration <= 0 {
		if vm.precompOut != nil {
			return nil
		}
		return fmt.Errorf("<Loop> requires a positive duration")
	}
	fIdx := f.Index()
	active := fIdx >= 0
	layoutNone := false
	if propsObj != nil {
		layoutNone = propStrOr(r, propsObj, "layout", "") == "none"
		if tv, ok := propFloat(r, propsObj, engine.InternKey("times")); ok && !math.IsInf(tv, 1) {
			if tv <= 0 || float64(fIdx) >= tv*float64(duration) {
				active = false
			}
		}
	}
	sub := f.Loop(duration)
	if layoutNone || vm.audioOnly || vm.precompOut != nil {
		if !active {
			return nil
		}
		return vm.mountSubFrame(parent, sub, childrenVal)
	}
	var childErr error
	el := ui.Layer()
	vm.assignAnimKey(parent, el, "Loop", keyVal)
	parent.Add(el)
	vm.assignSiblingZ(el, 0, false, true)
	if active {
		vm.withChildStack(true, func() {
			childErr = vm.mountSubFrame(el, sub, childrenVal)
		})
	}
	return childErr
}

func (vm *workerVM) mountLayer(parent *ui.Element, r *engine.Realm, propsObj *engine.Object, keyVal, childrenVal engine.Value) error {
	if vm.audioOnly || vm.precompOut != nil {
		return vm.mountValue(nil, childrenVal)
	}
	userZ, hasUserZ := 0, false
	if propsObj != nil {
		userZ, hasUserZ = effectivePropInt(r, propsObj, keyZIndex)
	}
	if isInvisibleStatic(r, propsObj) {
		el := ui.Layer()
		vm.assignAnimKey(parent, el, "Layer", keyVal)
		parent.Add(el)
		vm.assignSiblingZ(el, userZ, hasUserZ, true)
		return nil
	}
	effectsChain, err := collectEffectsProp(vm, propsObj)
	if err != nil {
		return err
	}
	isStage := !hasExplicitFlexLayoutProps(r, propsObj)
	parentFull := false
	if st := vm.stacks.Top(); st != nil {
		parentFull = st.fullViewport
	}
	isFullViewport := parentFull && canHoistRootLayerEffects(r, propsObj)
	childTextStyle := mergeInheritedTextStyle(vm.currentTextStyle(), r, propsObj)
	if isFullViewport && len(effectsChain) > 0 {
		for k, fx := range effectsChain {
			if fx != nil {
				if m := fx.EffectMargin(); m.X > 0 || m.Y > 0 {
					effectsChain[k] = zeroMarginEffect{inner: fx}
				}
			}
		}
	}
	var mountLayered func(dst *ui.Element, idx int) error
	mountLayered = func(dst *ui.Element, idx int) error {
		el := ui.Layer()
		vm.assignAnimKey(dst, el, "Layer", keyVal)
		dst.Add(el)
		if len(effectsChain) <= 1 {
			vm.assignSiblingZ(el, userZ, hasUserZ, true)
			if err := applyProps(vm, el, propsObj); err != nil {
				return err
			}
			if len(effectsChain) == 1 {
				el.Style.Effect = effectsChain[0]
			}
			var childErr error
			vm.withTextStyle(childTextStyle, func() {
				vm.withViewportStack(isStage, isFullViewport, func() {
					childErr = vm.mountValue(el, childrenVal)
				})
			})
			return childErr
		}
		if idx == len(effectsChain)-1 {
			if err := applyOuterProps(r, el, propsObj, wrappedOuterLayerProps, nil); err != nil {
				return err
			}
			vm.assignSiblingZ(el, userZ, hasUserZ, true)
			el.Style.Effect = effectsChain[idx]
		} else if idx > 0 {
			el.Style.Effect = effectsChain[idx]
		} else {
			if err := applyPropsSkipping(vm, el, propsObj, wrappedOuterLayerProps); err != nil {
				return err
			}
			el.Style.Effect = effectsChain[0]
			var childErr error
			vm.withTextStyle(childTextStyle, func() {
				vm.withViewportStack(isStage, isFullViewport, func() {
					childErr = vm.mountValue(el, childrenVal)
				})
			})
			return childErr
		}
		return mountLayered(el, idx-1)
	}
	return mountLayered(parent, max(0, len(effectsChain)-1))
}

// mountCamera renders a virtual viewport transform (x, y, zoom, rotation) over
// its children — ideal for giant-canvas explainers and pen-following shots.
func (vm *workerVM) mountCamera(parent *ui.Element, r *engine.Realm, propsObj *engine.Object, keyVal, childrenVal engine.Value) error {
	if vm.audioOnly || vm.precompOut != nil {
		return vm.mountValue(nil, childrenVal)
	}
	el := ui.Layer()
	vm.assignAnimKey(parent, el, "Camera", keyVal)
	parent.Add(el)
	userZ, hasUserZ := 0, false
	x, y, rot, zoom, ox, oy := 0.0, 0.0, 0.0, 1.0, 0.5, 0.5
	if propsObj != nil {
		userZ, hasUserZ = propInt(r, propsObj, keyZIndex)
		x = propFloatOr(r, propsObj, "x", 0)
		y = propFloatOr(r, propsObj, "y", 0)
		if z := propFloatOr(r, propsObj, "zoom", 1); z > 0 {
			zoom = z
		}
		rot = propFloatOr(r, propsObj, "rotation", 0)
		ox = propFloatOr(r, propsObj, "originX", 0.5)
		oy = propFloatOr(r, propsObj, "originY", 0.5)
	}
	vm.assignSiblingZ(el, userZ, hasUserZ, true)
	var list []ui.Transform
	if zoom != 1 {
		list = append(list, ui.Transform{Scale: float32(zoom)})
	}
	if rot != 0 {
		list = append(list, ui.Transform{Rotate: float32(rot)})
	}
	if x != 0 || y != 0 {
		list = append(list, ui.Transform{X: float32(-x), Y: float32(-y)})
	}
	el.Style.Pose.OriginX, el.Style.Pose.OriginXSet = float32(ox), true
	el.Style.Pose.OriginY, el.Style.Pose.OriginYSet = float32(oy), true
	if len(list) > 0 {
		el.Style.Transforms = list
	}
	if err := applyProps(vm, el, propsObj); err != nil {
		return err
	}
	isStage := !hasExplicitFlexLayoutProps(r, propsObj)
	childTextStyle := mergeInheritedTextStyle(vm.currentTextStyle(), r, propsObj)
	var childErr error
	vm.withTextStyle(childTextStyle, func() {
		vm.withChildStack(isStage, func() {
			childErr = vm.mountValue(el, childrenVal)
		})
	})
	return childErr
}

// buildPathElement creates a Box whose draw-only callback paints an SVG path
// with optional Trim(from, to) stroke animation and fill.
func (vm *workerVM) buildPathElement(r *engine.Realm, propsObj *engine.Object) (*ui.Element, error) {
	el := ui.Box()
	if propsObj == nil {
		return el, nil
	}
	dStr, ok := propString(r, propsObj, keyD)
	if !ok || dStr == "" {
		return el, nil
	}
	basePath, err := vm.eng.assets.CachedPath(dStr)
	if err != nil {
		return el, fmt.Errorf("<Path d=...>: %w", err)
	}

	pathToDraw := basePath
	if tv, ok := propVal(r, propsObj, keyTrim); ok {
		if nums, err := jsFloatSlice(r, tv); err == nil && len(nums) == 2 {
			pathToDraw = basePath.Clone().Trim(float32(nums[0]), float32(nums[1]))
		} else if n, err := r.ToNumber(tv); err == nil {
			pathToDraw = basePath.Clone().Trim(0, float32(n))
		}
	}

	strokeWidth := float32(propFloatOr(r, propsObj, "strokeWidth", 2))
	var strokeCol, fillCol hk.Color
	hasStroke, hasFill := false, false
	if sc, ok := propString(r, propsObj, keyStroke); ok && sc != "" {
		if strokeCol, err = parseColor(sc); err != nil {
			return el, err
		}
		hasStroke = true
	}
	if fc, ok := propString(r, propsObj, keyFillColor); ok && fc != "" {
		if fillCol, err = parseColor(fc); err != nil {
			return el, err
		}
		hasFill = true
	}
	pathScale := float32(1)
	if ps, ok := propFloat(r, propsObj, keyPathScale); ok && ps > 0 {
		pathScale = float32(ps)
	}

	el.Draw = func(p *hk.Painter, rect hk.Rect) {
		drawFn := func() {
			if hasFill {
				p.FillPath(pathToDraw, fillCol)
			}
			if hasStroke {
				p.StrokePath(pathToDraw, strokeWidth, strokeCol)
			}
		}
		if pathScale != 1 || rect.X != 0 || rect.Y != 0 {
			p.Transform(hk.Translation(rect.X, rect.Y).Then(hk.Scaling(pathScale, pathScale)).Around(0, 0), drawFn)
		} else {
			drawFn()
		}
	}
	return el, nil
}

func collectText(r *engine.Realm, v engine.Value) (string, error) {
	if v.IsNullish() || v.IsBool() {
		return "", nil
	}
	if v.IsString() || v.IsNumber() {
		s, err := r.ToString(v)
		if err != nil {
			return "", err
		}
		return s.GoString(), nil
	}
	if !v.IsObject() {
		return "", nil
	}
	if isArr, err := r.IsArray(v); err != nil || !isArr {
		return "", nil
	}
	o := v.AsObject()
	n, err := r.LengthOfArrayLike(o)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	for i := range n {
		item, err := o.Get(r, engine.IndexKey(uint32(i)), v)
		if err != nil {
			return "", err
		}
		part, err := collectText(r, item)
		if err != nil {
			return "", err
		}
		b.WriteString(part)
	}
	return b.String(), nil
}

func flattenValues(r *engine.Realm, v engine.Value) ([]engine.Value, error) {
	if v.IsNullish() || v.IsBool() {
		return nil, nil
	}
	if v.IsObject() {
		if isArr, err := r.IsArray(v); err == nil && isArr {
			o := v.AsObject()
			n, err := r.LengthOfArrayLike(o)
			if err != nil {
				return nil, err
			}
			var out []engine.Value
			for i := range n {
				item, err := o.Get(r, engine.IndexKey(uint32(i)), v)
				if err != nil {
					return nil, err
				}
				sub, err := flattenValues(r, item)
				if err != nil {
					return nil, err
				}
				out = append(out, sub...)
			}
			return out, nil
		}
	}
	return []engine.Value{v}, nil
}

// canSkipAudioFreeComponent reports whether calling nodeType(propsVal) can be
// safely omitted during audio-only soundtrack passes.
func canSkipAudioFreeComponent(r *engine.Realm, nodeType, propsVal engine.Value) bool {
	if !nodeType.IsObject() {
		return false
	}
	if noAudio, err := nodeType.AsObject().Get(r, keyNoAudio, nodeType); err != nil || !noAudio.IsTrue() {
		return false
	}
	return propsVal.IsNullish() || (propsVal.IsObject() && isAudioFreeValue(r, propsVal, 0))
}

func isAudioFreeValue(r *engine.Realm, v engine.Value, depth int) bool {
	if v.IsNullish() || v.IsBool() || v.IsString() || v.IsNumber() {
		return true
	}
	if depth > 6 || engine.IsCallable(v) {
		return false
	}
	if !v.IsObject() {
		return true
	}
	obj := v.AsObject()
	if isArr, err := r.IsArray(v); err == nil && isArr {
		n, err := r.LengthOfArrayLike(obj)
		if err != nil {
			return false
		}
		for i := range n {
			item, err := obj.Get(r, engine.IndexKey(uint32(i)), v)
			if err != nil || !isAudioFreeValue(r, item, depth+1) {
				return false
			}
		}
		return true
	}
	if ak, err := obj.Get(r, keyAssetKind, v); err == nil && ak.IsString() {
		return true
	}
	if marker, err := obj.Get(r, keyAM, v); err == nil && marker.IsTrue() {
		nt, err := obj.Get(r, keyType, v)
		if err != nil {
			return false
		}
		pv, _ := obj.Get(r, keyProps, v)
		if engine.IsCallable(nt) {
			noAudio, err := nt.AsObject().Get(r, keyNoAudio, nt)
			return err == nil && noAudio.IsTrue() && (pv.IsNullish() || (pv.IsObject() && isAudioFreeValue(r, pv, depth+1)))
		}
		if nt.IsString() {
			if !pv.IsObject() {
				return true
			}
			cv, err := pv.AsObject().Get(r, keyChildren, pv)
			return err == nil && isAudioFreeValue(r, cv, depth+1)
		}
		return false
	}
	for _, k := range obj.OwnEnumerableStringKeys() {
		val, err := obj.Get(r, k, v)
		if err != nil || !isAudioFreeValue(r, val, depth+1) {
			return false
		}
	}
	return true
}
