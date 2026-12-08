package engine

import (
	"fmt"
	"math"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/MoeForge/moejs/engine"
	mygostyle "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

var rootLayerHoistBlockedProps = adt.NewSet(
	"zIndex", "effect", "glass", "backdropBlur",
	"motion", "clipPath", "mask", "overflow", "contentTransition",
)

func hasBlockedProp(obj *engine.Object, a, b adt.Set[string]) bool {
	if obj == nil {
		return false
	}
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if a.Has(name) || b.Has(name) {
			return true
		}
	}
	return false
}

// canHoistRootLayerEffects reports whether a root <Layer effects={[...]}> has
// no outer-layer geometry, transform, opacity, or special compositor props, so
// its effects can be safely attached directly to the retained root shells.
func canHoistRootLayerEffects(r *engine.Realm, propsObj *engine.Object) bool {
	if propsObj == nil {
		return true
	}
	if hasBlockedProp(propsObj, wrappedOuterLayerProps, rootLayerHoistBlockedProps) {
		return false
	}
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if hasBlockedProp(styleObj, wrappedOuterLayerProps, rootLayerHoistBlockedProps) {
			return false
		}
	}
	return true
}

var pooledLeafContentProps = adt.NewSet(
	"src", "fit", "objectFit", "effects", "key", "children",
	"mode", "draw",
	"d", "trim", "stroke", "strokeWidth", "fillColor", "pathScale",
	"frame", "startFrom", "trimBefore", "playbackRate", "loop", "gifFrame",
	"muted", "volume", "zIndex", "style",
)

func allPropsAllowedForPooledLeaf(obj *engine.Object) bool {
	if obj == nil {
		return true
	}
	for _, k := range obj.OwnEnumerableStringKeys() {
		name := k.GoString()
		if !wrappedOuterProps.Has(name) && !pooledLeafContentProps.Has(name) {
			return false
		}
	}
	return true
}

func canUsePooledLeafEffects(vm *workerVM, r *engine.Realm, tag string, propsObj *engine.Object, childrenVal engine.Value) bool {
	if vm.eng.spec.Scale != 0 && vm.eng.spec.Scale != 1 {
		return false
	}
	if !childrenVal.IsNullish() {
		return false
	}
	switch tag {
	case "Image", "Img", "img", "__Video", "Video", "__Gif", "Gif", "Canvas", "Path":
	default:
		return false
	}
	if !allPropsAllowedForPooledLeaf(propsObj) {
		return false
	}
	if styleObj := propStyleObj(r, propsObj); styleObj != nil {
		if !allPropsAllowedForPooledLeaf(styleObj) {
			return false
		}
	}
	return true
}

func canvasHasText(cmds []amcanvas.DrawCmd) bool {
	for i := range cmds {
		if cmds[i].Kind == amcanvas.CmdText {
			return true
		}
	}
	return false
}

func resolveImageFit(r *engine.Realm, propsObj *engine.Object) ui.Fit {
	if fitStr, ok := effectivePropString(r, propsObj, keyObjectFit); ok {
		return parseImageFit(fitStr)
	}
	if fitStr, ok := propString(r, propsObj, engine.InternKey("fit")); ok {
		return parseImageFit(fitStr)
	}
	return ui.Contain
}

func hasExplicitBoxSize(r *engine.Realm, propsObj *engine.Object, overlayFill bool) bool {
	if overlayFill || propsObj == nil {
		return true
	}
	for _, k := range []engine.PropertyKey{
		keyFill, keyFillWidth, keyFillHeight, keyWidth, keyW, keyHeight, keyH,
		keySize, keyWidthPercent, keyHeightPercent,
	} {
		if hasEffectivePropKey(r, propsObj, k) {
			return true
		}
	}
	return false
}

// paintPooledEffectChain draws drawContent through chain[0..N-1] using
// persistent per-VM ui.Canvas instances so Vulkan reuses their textures and
// gpu.Builder instance buffers across frames instead of reallocating them.
func (vm *workerVM) paintPooledEffectChain(
	p *ui.Painter,
	box ui.Rect,
	chain []ui.ElementEffect,
	slots []int,
	drawContent func(cp *ui.Painter, inner ui.Rect),
) {
	if len(chain) == 0 {
		drawContent(p, box)
		return
	}
	idx := len(chain) - 1
	fx := chain[idx]
	m := fx.EffectMargin()
	mx, my := max(m.X, 0), max(m.Y, 0)
	x0 := float32(math.Floor(float64(box.X - mx)))
	y0 := float32(math.Floor(float64(box.Y - my)))
	x1 := float32(math.Ceil(float64(box.X + box.W + mx)))
	y1 := float32(math.Ceil(float64(box.Y + box.H + my)))
	cw, ch := int(x1-x0), int(y1-y0)
	if cw <= 0 || ch <= 0 || cw > 8192 || ch > 8192 {
		drawContent(p, box)
		return
	}
	inset := ui.Point{X: box.X - x0, Y: box.Y - y0}
	cv := vm.acquireOffscreenCanvas(slots[idx], cw, ch)
	cv.Draw(p, func(cp *ui.Painter) {
		inner := ui.Rect{X: inset.X, Y: inset.Y, W: box.W, H: box.H}
		vm.paintPooledEffectChain(cp, inner, chain[:idx], slots[:idx], drawContent)
	})
	fx.PaintEffect(p, box, cv.Bitmap(), inset)
}

func (vm *workerVM) mountCanvasWithNativeEffects(
	r *engine.Realm,
	propsObj *engine.Object,
	recorded []amcanvas.DrawCmd,
	effectsChain []ui.ElementEffect,
	overlayFill, isAbs bool,
	userZ int,
	hasUserZ bool,
) (bool, error) {
	strokeCache := vm.strokeCache
	mountLeaf := func(fx ui.ElementEffect, wrapped, fillW, fillH bool) error {
		el := ui.Box()
		el.Draw(func(p *ui.Painter, box ui.Rect) {
			amcanvas.Replay(p, box, recorded, strokeCache)
		})
		var skip adt.Set[string]
		if wrapped {
			skip = wrappedOuterProps
			applyInnerFill(el, fillW, fillH)
		} else {
			if overlayFill {
				el.Style(mygostyle.Position(mygostyle.Absolute), mygostyle.Top(0), mygostyle.Right(0), mygostyle.Bottom(0), mygostyle.Left(0))
				skip = skipFillProp
			}
			vm.assignSiblingZ(el, userZ, hasUserZ, isAbs)
		}
		if err := applyPropsSkipping(vm, el, propsObj, skip); err != nil {
			return err
		}
		el.Effect(fx)
		return nil
	}
	if len(effectsChain) == 1 {
		return true, mountLeaf(effectsChain[0], false, false, false)
	}
	fillW, fillH := outerFillsAxes(r, propsObj, overlayFill)
	var wrapChain func(idx int) error
	wrapChain = func(idx int) error {
		if idx == 0 {
			return mountLeaf(effectsChain[0], true, fillW, fillH)
		}
		box := ui.Box().Effect(effectsChain[idx])
		if idx == len(effectsChain)-1 {
			var outerSkip adt.Set[string]
			if overlayFill {
				box.Style(mygostyle.Position(mygostyle.Absolute), mygostyle.Top(0), mygostyle.Right(0), mygostyle.Bottom(0), mygostyle.Left(0))
				outerSkip = skipFillProp
			}
			if err := applyOuterProps(r, box, propsObj, wrappedOuterProps, outerSkip); err != nil {
				return err
			}
			vm.assignSiblingZ(box, userZ, hasUserZ, isAbs)
		} else {
			applyInnerFill(box, fillW, fillH)
		}
		var innerErr error
		box.Children(func() { innerErr = wrapChain(idx - 1) })
		return innerErr
	}
	return true, wrapChain(len(effectsChain) - 1)
}

func (vm *workerVM) tryMountPooledLeafEffects(
	r *engine.Realm,
	tag string,
	propsObj *engine.Object,
	propsVal, childrenVal engine.Value,
	effectsChain []ui.ElementEffect,
	overlayFill, isAbs bool,
	userZ int,
	hasUserZ bool,
) (bool, error) {
	if !canUsePooledLeafEffects(vm, r, tag, propsObj, childrenVal) {
		return false, nil
	}

	var drawContent func(cp *ui.Painter, inner ui.Rect)
	var naturalW, naturalH float32

	switch tag {
	case "Image", "Img", "img":
		id, _, err := vm.resolveAssetSrc(r, propsObj, tag, "image")
		if err != nil {
			return true, err
		}
		bmp, ok := vm.eng.assets.Image(id)
		if !ok {
			return true, fmt.Errorf("%s: unknown image handle %d", tag, id)
		}
		fit := resolveImageFit(r, propsObj)
		bw, bh := bmp.Size()
		naturalW, naturalH = float32(bw), float32(bh)
		drawContent = func(cp *ui.Painter, inner ui.Rect) {
			cp.Image(bmp, inner, fit)
		}
	case "__Video", "Video":
		id, isStr, err := vm.resolveAssetSrc(r, propsObj, "Video", "video")
		if err != nil {
			return true, err
		}
		vc, ok := vm.eng.assets.Video(id)
		if !ok {
			return true, fmt.Errorf("Video: unknown video handle %d", id)
		}
		if isStr && !propBoolOr(r, propsObj, "muted", false) && vc.AudioSoundID() > 0 {
			if err := vm.emitAudioCue(r, vc.AudioSoundID(), propsObj, propsVal); err != nil {
				return true, err
			}
		}
		targetFrame := videoTargetFrame(r, propsObj)
		bmp, err := vc.FrameAtForRender(targetFrame, vm.rootFrameIdx, vm.eng.spec.MotionBlur.Samples <= 1)
		if err != nil {
			return true, fmt.Errorf("Video frame %d: %w", targetFrame, err)
		}
		fit := resolveImageFit(r, propsObj)
		bw, bh := bmp.Size()
		naturalW, naturalH = float32(bw), float32(bh)
		drawContent = func(cp *ui.Painter, inner ui.Rect) {
			cp.Image(bmp, inner, fit)
		}
	case "__Gif", "Gif":
		id, _, err := vm.resolveAssetSrc(r, propsObj, "Gif", "gif")
		if err != nil {
			return true, err
		}
		gc, ok := vm.eng.assets.Gif(id)
		if !ok {
			return true, fmt.Errorf("Gif: unknown gif handle %d", id)
		}
		loop := propBoolOr(r, propsObj, "loop", true)
		rate := propFloatOr(r, propsObj, "playbackRate", 1)
		if rate <= 0 {
			rate = 1
		}
		var bmp *ui.Bitmap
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
			return true, fmt.Errorf("Gif: empty gif clip %d", id)
		}
		fit := resolveImageFit(r, propsObj)
		bw, bh := bmp.Size()
		naturalW, naturalH = float32(bw), float32(bh)
		drawContent = func(cp *ui.Painter, inner ui.Rect) {
			cp.Image(bmp, inner, fit)
		}
	case "Canvas":
		if vm.skipCanvas || propsObj == nil {
			return false, nil
		}
		drawFn, ok := propVal(r, propsObj, engine.InternKey("draw"))
		if !ok || !engine.IsCallable(drawFn) {
			return false, nil
		}
		recorded, ok := vm.precomp.nextCanvas()
		if !ok {
			var err error
			if strings.EqualFold(propStrOr(r, propsObj, "mode", ""), "2d") {
				recorded, err = vm.recordCanvas2DCommands(drawFn)
			} else {
				recorded, err = vm.recordCanvasCommands(drawFn)
			}
			if err != nil {
				return true, err
			}
		}
		if canvasHasText(recorded) {
			// Fall back to native Element.Effect so MyGo sets layerOf != 0 and
			// disables LCD subpixel text antialiasing on transparent layers.
			return vm.mountCanvasWithNativeEffects(r, propsObj, recorded, effectsChain, overlayFill, isAbs, userZ, hasUserZ)
		}
		strokeCache := vm.strokeCache
		drawContent = func(cp *ui.Painter, inner ui.Rect) {
			amcanvas.Replay(cp, inner, recorded, strokeCache)
		}
	case "Path":
		if propsObj == nil {
			return false, nil
		}
		dStr, ok := propString(r, propsObj, keyD)
		if !ok || dStr == "" {
			return false, nil
		}
		basePath, err := vm.eng.assets.CachedPath(dStr)
		if err != nil {
			return true, fmt.Errorf("<Path d=...>: %w", err)
		}
		pathToDraw := basePath
		if tv, ok := propVal(r, propsObj, keyTrim); ok {
			if nums, err := jsFloatSlice(r, tv); err == nil && len(nums) == 2 {
				pathToDraw = basePath.Trim(float32(nums[0]), float32(nums[1]))
			} else if n, err := r.ToNumber(tv); err == nil {
				pathToDraw = basePath.Trim(0, float32(n))
			}
		}
		strokeWidth := float32(propFloatOr(r, propsObj, "strokeWidth", 2))
		var strokeCol, fillCol mygostyle.Color
		hasStroke, hasFill := false, false
		if sc, ok := propString(r, propsObj, keyStroke); ok && sc != "" {
			if strokeCol, err = parseColor(sc); err != nil {
				return true, err
			}
			hasStroke = true
		}
		if fc, ok := propString(r, propsObj, keyFillColor); ok && fc != "" {
			if fillCol, err = parseColor(fc); err != nil {
				return true, err
			}
			hasFill = true
		}
		pathScale := float32(1)
		if ps, ok := propFloat(r, propsObj, keyPathScale); ok && ps > 0 {
			pathScale = float32(ps)
		}
		drawContent = func(cp *ui.Painter, inner ui.Rect) {
			drawFn := func() {
				if hasFill {
					cp.FillPath(pathToDraw, fillCol)
				}
				if hasStroke {
					cp.StrokePath(pathToDraw, strokeWidth, strokeCol)
				}
			}
			if pathScale != 1 || inner.X != 0 || inner.Y != 0 {
				cp.Transform(ui.Translation(inner.X, inner.Y).Then(ui.Scaling(pathScale, pathScale)).Around(0, 0), drawFn)
			} else {
				drawFn()
			}
		}
	default:
		return false, nil
	}

	el := ui.Box()
	var skip adt.Set[string]
	if overlayFill {
		el.Style(mygostyle.Position(mygostyle.Absolute), mygostyle.Top(0), mygostyle.Right(0), mygostyle.Bottom(0), mygostyle.Left(0))
		skip = skipFillProp
	} else if naturalW > 0 && naturalH > 0 && !hasExplicitBoxSize(r, propsObj, false) {
		el.Style(mygostyle.Width(mygostyle.Length(naturalW)), mygostyle.Height(mygostyle.Length(naturalH)))
	}
	vm.assignSiblingZ(el, userZ, hasUserZ, isAbs)
	if err := applyPropsSkipping(vm, el, propsObj, skip); err != nil {
		return true, err
	}

	slots := make([]int, len(effectsChain))
	for i := range slots {
		slots[i] = vm.offscreenSlot
		vm.offscreenSlot++
	}
	chainCopy := append([]ui.ElementEffect(nil), effectsChain...)
	el.Draw(func(p *ui.Painter, rect ui.Rect) {
		vm.paintPooledEffectChain(p, rect, chainCopy, slots, drawContent)
	})
	return true, nil
}
