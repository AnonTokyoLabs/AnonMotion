package engine

import (
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

var (
	cvKeyDraw        = engine.InternKey("draw")
	cvKeyMode        = engine.InternKey("mode")
	cvKeyOpacity     = engine.InternKey("opacity")
	cvKeyFontSize    = engine.InternKey("fontSize")
	cvKeyFontWeight  = engine.InternKey("fontWeight")
	cvKeyBold        = engine.InternKey("bold")
	cvKeyItalic      = engine.InternKey("italic")
	cvKeyFont        = engine.InternKey("font")
	cvKeyColor       = engine.InternKey("color")
	cvKeyAlign       = engine.InternKey("align")
	cvKeyStrokeColor = engine.InternKey("strokeColor")
	cvKeyStrokeWidth = engine.InternKey("strokeWidth")
	cvKeyShadow      = engine.InternKey("shadow")
	cvKeyOX          = engine.InternKey("ox")
	cvKeyOY          = engine.InternKey("oy")
	cvKeyX           = engine.InternKey("x")
	cvKeyY           = engine.InternKey("y")
	cvKeyBlur        = engine.InternKey("blur")
	cvKeyClose       = engine.InternKey("close")
	cvKeyTrim        = engine.InternKey("trim")
	cvKeyCap         = engine.InternKey("cap")
	cvKeyJoin        = engine.InternKey("join")
	cvKeyDash        = engine.InternKey("dash")
	cvKeyDashOffset  = engine.InternKey("dashOffset")
	cvKeyFillRule    = engine.InternKey("fillRule")
)

type canvasRecorder struct {
	cmds      []amcanvas.DrawCmd
	xfStack   adt.Stack[int]
	clipStack adt.Stack[int]
	alive     bool
}

// buildCanvasElement creates a Box and invokes draw(ctx) during the build pass
// to record pure-Go draw commands, which are replayed draw-only on GPU Painter.
func (vm *workerVM) buildCanvasElement(r *engine.Realm, propsObj *engine.Object, hasEffects bool) (*ui.Element, error) {
	el := ui.Box()
	if vm.audioOnly || vm.skipCanvas || propsObj == nil {
		return el, nil
	}
	drawFn, ok := propVal(r, propsObj, cvKeyDraw)
	if !ok || !engine.IsCallable(drawFn) {
		return el, nil
	}

	recorded, ok := vm.precomp.nextCanvas()
	if !ok {
		var err error
		if mode, ok := propString(r, propsObj, cvKeyMode); ok && strings.EqualFold(mode, "2d") {
			recorded, err = vm.recordCanvas2DCommands(drawFn)
		} else {
			recorded, err = vm.recordCanvasCommands(drawFn)
		}
		if err != nil {
			return el, err
		}
	}

	strokeCache := vm.strokeCache
	if !hasEffects {
		if op, ok := propFloat(r, propsObj, cvKeyOpacity); ok && op > 0 && op < 0.999 {
			slot := vm.offscreenSlot
			vm.offscreenSlot++
			el.Draw = func(p *hk.Painter, box geom.Rect) {
				cv := vm.acquireOffscreenCanvas(slot, max(1, int(math.Round(float64(box.W)))), max(1, int(math.Round(float64(box.H)))))
				cv.Draw(p, func(cp *hk.Painter) {
					amcanvas.Replay(cp, geom.Rect{W: box.W, H: box.H}, recorded, strokeCache)
				})
				p.Image(cv.Bitmap(), box, hk.FillBox)
			}
			return el, nil
		}
	}
	el.Draw = func(p *hk.Painter, box geom.Rect) {
		amcanvas.Replay(p, box, recorded, strokeCache)
	}
	return el, nil
}

func (vm *workerVM) ensureCanvasCtx() (moejs.Value, error) {
	if vm.canvasCtxVal.IsObject() {
		return vm.canvasCtxVal, nil
	}
	rec := &vm.canvasRec

	fn := func(h func(*engine.Realm, []engine.Value) error) any {
		return guardedVoid(&rec.alive, "Canvas draw context used after draw() callback returned", h)
	}
	pushXf := func(t geom.Matrix, ox, oy float32) {
		if ox != 0 || oy != 0 {
			t = t.Around(ox, oy)
		}
		if top := rec.xfStack.Top(); top != nil && *top > 0 {
			if n := len(rec.cmds); n > 0 && rec.cmds[n-1].Kind == amcanvas.CmdPushTransform {
				prev := rec.cmds[n-1].TransformMatrix()
				rec.cmds[n-1] = amcanvas.MakePushTransform(t.Then(prev), 0, 0)
				return
			}
		}
		rec.cmds = append(rec.cmds, amcanvas.MakePushTransform(t, 0, 0))
		if top := rec.xfStack.Top(); top != nil {
			*top++
		}
	}
	circleRect := func(r *engine.Realm, args []engine.Value) (geom.Rect, float32) {
		cx, cy, rad := argF32(r, args, 0, 0), argF32(r, args, 1, 0), argF32(r, args, 2, 0)
		return geom.Rect{X: cx - rad, Y: cy - rad, W: rad * 2, H: rad * 2}, rad
	}
	fillGrad := func(kind amcanvas.CmdKind) any {
		return fn(func(r *engine.Realm, args []engine.Value) error {
			rect, rad := argRect(r, args, 0), argF32(r, args, 5, 0)
			switch kind {
			case amcanvas.CmdFillGradRect:
				g, err := parseFullLinearGradient(vm, moejs.Arg(args, 4))
				if err != nil {
					return err
				}
				rec.cmds = append(rec.cmds, amcanvas.MakeFillGradRect(rect, g, rad))
			case amcanvas.CmdFillRadialRect:
				g, err := parseRadialGradient(vm, moejs.Arg(args, 4))
				if err != nil {
					return err
				}
				rec.cmds = append(rec.cmds, amcanvas.MakeFillRadialRect(rect, g, rad))
			case amcanvas.CmdFillConicRect:
				g, err := parseConicGradient(vm, moejs.Arg(args, 4))
				if err != nil {
					return err
				}
				rec.cmds = append(rec.cmds, amcanvas.MakeFillConicRect(rect, g, rad))
			}
			return nil
		})
	}

	ctxMap := map[string]any{
		"clear": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 0)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeFillRect(geom.Rect{W: -1, H: -1}, col, 0))
			}
			return err
		}),
		"fillRect": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 4)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeFillRect(argRect(r, args, 0), col, argF32(r, args, 5, 0)))
			}
			return err
		}),
		"strokeRect": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 4)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeStrokeRect(argRect(r, args, 0), col, argF32(r, args, 5, 1), argF32(r, args, 6, 0)))
			}
			return err
		}),
		"fillGradient":       fillGrad(amcanvas.CmdFillGradRect),
		"fillRadialGradient": fillGrad(amcanvas.CmdFillRadialRect),
		"fillConicGradient":  fillGrad(amcanvas.CmdFillConicRect),
		"shadow": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 9)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeShadow(
					argRect(r, args, 0), argF32(r, args, 4, 0),
					argF32(r, args, 5, 0), argF32(r, args, 6, 0),
					argF32(r, args, 7, 0), argF32(r, args, 8, 0), col,
				))
			}
			return err
		}),
		"fillCircle": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 3)
			if err == nil {
				rect, rad := circleRect(r, args)
				rec.cmds = append(rec.cmds, amcanvas.MakeFillRect(rect, col, rad))
			}
			return err
		}),
		"strokeCircle": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 3)
			if err == nil {
				rect, rad := circleRect(r, args)
				rec.cmds = append(rec.cmds, amcanvas.MakeStrokeRect(rect, col, argF32(r, args, 4, 2), rad))
			}
			return err
		}),
		"fillEllipse": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 4)
			if err != nil {
				return err
			}
			cx, cy, rx, ry := argNum(r, args, 0, 0), argNum(r, args, 1, 0), argNum(r, args, 2, 0), argNum(r, args, 3, 0)
			const segs = 48
			ring := make([][2]float32, segs)
			for i := range segs {
				ang := 2.0 * math.Pi * float64(i) / segs
				ring[i] = [2]float32{float32(cx + rx*math.Cos(ang)), float32(cy + ry*math.Sin(ang))}
			}
			amcanvas.TryEmitGPUFillRings(&rec.cmds, [][][2]float32{ring}, col, false)
			return nil
		}),
		"arc": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 5)
			if err != nil {
				return err
			}
			lw, fillSector := 2.0, false
			if a6 := moejs.Arg(args, 6); !a6.IsNullish() {
				if a6.IsBool() {
					fillSector = a6.AsBool()
				} else {
					lw = argNum(r, args, 6, 2)
				}
			}
			if a7 := moejs.Arg(args, 7); a7.IsBool() {
				fillSector = a7.AsBool()
			}
			p := amcanvas.BuildArcPath(argNum(r, args, 0, 0), argNum(r, args, 1, 0), argNum(r, args, 2, 0), argNum(r, args, 3, 0), argNum(r, args, 4, 0), fillSector)
			if fillSector {
				rec.cmds = append(rec.cmds, amcanvas.MakeFillPath(p, col))
			} else {
				rec.cmds = append(rec.cmds, amcanvas.MakeStrokePath(p, float32(lw), col))
			}
			return nil
		}),
		"line": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := vm.argColorCached(r, args, 4)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeLine(
					argF32(r, args, 0, 0), argF32(r, args, 1, 0),
					argF32(r, args, 2, 0), argF32(r, args, 3, 0),
					argF32(r, args, 5, 2), col,
				))
			}
			return err
		}),
		"polyline": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 2 {
				return err
			}
			col, err := vm.argColorCached(r, args, 1)
			if err != nil {
				return err
			}
			if moejs.Arg(args, 3).IsTrue() {
				pts = append(pts, pts[0])
			}
			rec.cmds = append(rec.cmds, amcanvas.MakePolyline(pts, argF32(r, args, 2, 2), col))
			return nil
		}),
		"fillPolygon": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 3 {
				return err
			}
			col, err := vm.argColorCached(r, args, 1)
			if err == nil {
				amcanvas.TryEmitGPUFillRings(&rec.cmds, [][][2]float32{pts}, col, false)
			}
			return err
		}),
		"strokePolygon": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 2 {
				return err
			}
			col, err := vm.argColorCached(r, args, 1)
			if err != nil {
				return err
			}
			closedPts := append(append(make([][2]float32, 0, len(pts)+1), pts...), pts[0])
			amcanvas.TryEmitGPUStrokeRibbon(&rec.cmds, [][][2]float32{closedPts}, argF32(r, args, 2, 2), 1, 1, 10, col)
			return nil
		}),
		"fillPath": fn(func(r *engine.Realm, args []engine.Value) error {
			p, err := vm.parsePathArg(r, moejs.Arg(args, 0), moejs.Arg(args, 2))
			if err != nil || p == nil {
				return err
			}
			col, err := vm.argColorCached(r, args, 1)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeFillPath(p, col))
			}
			return err
		}),
		"strokePath": fn(func(r *engine.Realm, args []engine.Value) error {
			p, err := vm.parsePathArg(r, moejs.Arg(args, 0), moejs.Arg(args, 3))
			if err != nil || p == nil {
				return err
			}
			col, err := vm.argColorCached(r, args, 1)
			if err == nil {
				rec.cmds = append(rec.cmds, amcanvas.MakeStrokePath(p, argF32(r, args, 2, 2), col))
			}
			return err
		}),
		"text": fn(func(r *engine.Realm, args []engine.Value) error {
			tc := &amcanvas.TextCmd{
				Text:     argStr(r, args, 0, ""),
				X0:       argF32(r, args, 1, 0),
				Y0:       argF32(r, args, 2, 0),
				FontSize: 20,
				Align:    hk.AlignStart,
			}
			col := hk.RGB(255, 255, 255)
			if a3 := moejs.Arg(args, 3); a3.IsObject() {
				o := a3.AsObject()
				if fs, ok := propFloat(r, o, cvKeyFontSize); ok && fs > 0 {
					tc.FontSize = float32(fs)
				}
				if fw, ok := propInt(r, o, cvKeyFontWeight); ok && fw > 0 {
					tc.FontWeight = fw
				}
				if b, ok := propBool(r, o, cvKeyBold); ok && b && tc.FontWeight == 0 {
					tc.FontWeight = 700
				}
				if it, ok := propBool(r, o, cvKeyItalic); ok {
					tc.Italic = it
				}
				if fam, ok := propString(r, o, cvKeyFont); ok {
					tc.FontFamily = fam
				}
				if cv, ok := propVal(r, o, cvKeyColor); ok && cv.IsString() {
					if c, err := vm.parseColorJS(cv.AsString()); err == nil && c.IsSet() {
						col = c
					}
				} else if cs, ok := propString(r, o, cvKeyColor); ok && cs != "" {
					if c, err := parseColor(cs); err == nil {
						col = c
					}
				}
				if al, ok := propString(r, o, cvKeyAlign); ok {
					if a, ok := parseTextAlign(al); ok {
						tc.Align = a
					}
				}
				if sc, ok := propString(r, o, cvKeyStrokeColor); ok && sc != "" {
					if c, err := parseColor(sc); err == nil {
						tc.StrokeCol, tc.HasStroke, tc.StrokeW = c, true, 2
					}
				}
				if sw, ok := propFloat(r, o, cvKeyStrokeWidth); ok && sw > 0 {
					tc.StrokeW = float32(sw)
				}
				if sv, ok := propVal(r, o, cvKeyShadow); ok && sv.IsObject() {
					if sx, sy, sb, scol, ok := parseShadowObj(r, sv.AsObject(), 1); ok {
						tc.ShadowX, tc.ShadowY, tc.ShadowBlur, tc.ShadowCol, tc.HasShadow = sx, sy, sb, scol, true
					}
				}
			}
			rec.cmds = append(rec.cmds, amcanvas.MakeText(tc, col))
			return nil
		}),
		"image": fn(func(r *engine.Realm, args []engine.Value) error {
			id, ok := extractAssetID(r, moejs.Arg(args, 0), "image")
			if !ok {
				return errors.New("ctx.image expects an image handle from setup(assets)")
			}
			bmp, ok := vm.eng.assets.Image(id)
			if !ok {
				return fmt.Errorf("ctx.image: unknown image handle %d", id)
			}
			fit := hk.Cover
			if a5 := moejs.Arg(args, 5); a5.IsString() {
				fit = parseImageFit(a5.AsString().GoString())
			}
			rec.cmds = append(rec.cmds, amcanvas.MakeImage(bmp, argRect(r, args, 1), fit))
			return nil
		}),
		"save": fn(func(_ *engine.Realm, _ []engine.Value) error {
			rec.xfStack.Push(0)
			rec.clipStack.Push(0)
			return nil
		}),
		"restore": fn(func(_ *engine.Realm, _ []engine.Value) error {
			pop := func(st *adt.Stack[int], kind amcanvas.CmdKind) {
				if cnt, ok := st.Pop(); ok {
					for range cnt {
						rec.cmds = append(rec.cmds, amcanvas.DrawCmd{Kind: kind})
					}
				}
			}
			pop(&rec.xfStack, amcanvas.CmdPopTransform)
			pop(&rec.clipStack, amcanvas.CmdPopClip)
			return nil
		}),
		"translate": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(geom.Translation(argF32(r, args, 0, 0), argF32(r, args, 1, 0)), 0, 0)
			return nil
		}),
		"rotate": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(geom.Rotation(argF32(r, args, 0, 0)), argF32(r, args, 1, 0), argF32(r, args, 2, 0))
			return nil
		}),
		"scale": fn(func(r *engine.Realm, args []engine.Value) error {
			sx := argF32(r, args, 0, 1)
			pushXf(geom.Scaling(sx, argF32(r, args, 1, sx)), argF32(r, args, 2, 0), argF32(r, args, 3, 0))
			return nil
		}),
		"skew": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(geom.Skewing(argF32(r, args, 0, 0), argF32(r, args, 1, 0)), 0, 0)
			return nil
		}),
		"clipRect": fn(func(r *engine.Realm, args []engine.Value) error {
			rec.cmds = append(rec.cmds, amcanvas.MakePushClip(argRect(r, args, 0), argF32(r, args, 4, 0)))
			if top := rec.clipStack.Top(); top != nil {
				*top++
			}
			return nil
		}),
	}

	ctxVal, err := vm.rt.FromGo(ctxMap)
	if err != nil {
		return moejs.Undefined(), err
	}
	vm.canvasCtxVal = ctxVal
	return ctxVal, nil
}

func (vm *workerVM) parseColorJS(sp *engine.String) (hk.Color, error) {
	if sp == nil {
		return hk.Color{}, nil
	}
	if sp == vm.lastColorJS {
		return vm.lastColor, nil
	}
	s := sp.GoString()
	if s == "" {
		return hk.Color{}, nil
	}
	if s == vm.lastColorStr {
		vm.lastColorJS = sp
		return vm.lastColor, nil
	}
	col, err := parseColor(s)
	if err == nil {
		vm.lastColorJS, vm.lastColorStr, vm.lastColor = sp, s, col
	}
	return col, err
}

func (vm *workerVM) recordCanvasCommands(drawFn engine.Value) ([]amcanvas.DrawCmd, error) {
	ctxVal, err := vm.ensureCanvasCtx()
	if err != nil {
		return nil, err
	}
	prev := vm.canvasRec
	initCap := vm.canvasCmdCap
	if initCap < 64 {
		initCap = 64
	}
	vm.canvasRec = canvasRecorder{
		cmds:  make([]amcanvas.DrawCmd, 0, initCap),
		alive: true,
	}
	defer func() {
		vm.canvasRec.alive = false
		vm.canvasRec = prev
		vm.lastColorJS = nil
	}()

	if _, err := vm.rt.CallFunction(drawFn, moejs.Undefined(), ctxVal); err != nil {
		return nil, err
	}
	cmds := vm.canvasRec.cmds
	if len(cmds) > vm.canvasCmdCap {
		vm.canvasCmdCap = len(cmds)
	}
	return cmds, nil
}

type pathOpts struct {
	closed   bool
	hasTrim  bool
	trimFrom float32
	trimTo   float32
	capStyle hk.LineCap
	join     hk.LineJoin
	dash     []float32
	dashOff  float32
	evenOdd  bool
	modified bool
}

func parsePathOpts(r *engine.Realm, optsArg engine.Value) pathOpts {
	o := pathOpts{
		trimTo:   1,
		capStyle: hk.RoundCap,
		join:     hk.RoundJoin,
	}
	if !optsArg.IsObject() {
		return o
	}
	obj := optsArg.AsObject()
	if closed, ok := propBool(r, obj, cvKeyClose); ok && closed {
		o.closed, o.modified = true, true
	}
	if tv, ok := propVal(r, obj, cvKeyTrim); ok {
		if tv.IsNumber() {
			f := float32(tv.AsNumber())
			if !math.IsNaN(float64(f)) {
				o.hasTrim, o.trimFrom, o.trimTo = true, 0, f
				if f != 1 {
					o.modified = true
				}
			}
		} else if tv.IsObject() {
			arr := tv.AsObject()
			if n, err := r.LengthOfArrayLike(arr); err == nil && n == 2 {
				v0, _ := arr.GetIndex(r, 0)
				v1, _ := arr.GetIndex(r, 1)
				a, _ := r.ToNumber(v0)
				b, _ := r.ToNumber(v1)
				o.hasTrim, o.trimFrom, o.trimTo = true, float32(a), float32(b)
				if o.trimFrom != 0 || o.trimTo != 1 {
					o.modified = true
				}
			}
		}
	}
	if capStr, ok := propString(r, obj, cvKeyCap); ok {
		switch strings.ToLower(capStr) {
		case "butt":
			o.capStyle, o.modified = hk.ButtCap, true
		case "square":
			o.capStyle, o.modified = hk.SquareCap, true
		default:
			o.capStyle = hk.RoundCap
		}
	}
	if joinStr, ok := propString(r, obj, cvKeyJoin); ok {
		switch strings.ToLower(joinStr) {
		case "miter":
			o.join, o.modified = hk.MiterJoin, true
		case "bevel":
			o.join, o.modified = hk.BevelJoin, true
		default:
			o.join = hk.RoundJoin
		}
	}
	if dv, ok := propVal(r, obj, cvKeyDash); ok && dv.IsObject() {
		arr := dv.AsObject()
		if n, err := r.LengthOfArrayLike(arr); err == nil && n > 0 {
			o.dash = make([]float32, n)
			for i := range n {
				el, _ := arr.GetIndex(r, uint32(i))
				if el.IsNumber() {
					o.dash[i] = float32(el.AsNumber())
				} else {
					fv, _ := r.ToNumber(el)
					o.dash[i] = float32(fv)
				}
			}
			if off, ok := propFloat(r, obj, cvKeyDashOffset); ok {
				o.dashOff = float32(off)
			}
			o.modified = true
		}
	}
	if fr, ok := propString(r, obj, cvKeyFillRule); ok && strings.EqualFold(fr, "evenodd") {
		o.evenOdd, o.modified = true, true
	}
	return o
}

func (vm *workerVM) parsePathArg(r *engine.Realm, pathArg, optsArg engine.Value) (*hk.Path, error) {
	return vm.buildPathArg(r, pathArg, parsePathOpts(r, optsArg))
}

func (vm *workerVM) buildPathArg(r *engine.Realm, pathArg engine.Value, opts pathOpts) (*hk.Path, error) {
	var p *hk.Path
	cached := false
	if pathArg.IsString() {
		d := pathArg.AsString().GoString()
		if d == "" {
			return nil, nil
		}
		var err error
		if p, err = vm.eng.assets.CachedPath(d); err != nil {
			return nil, err
		}
		cached = true
	} else if pathArg.IsObject() {
		pts, err := jsPointSlice(r, pathArg)
		if err != nil || len(pts) < 2 {
			return nil, err
		}
		p = amcanvas.BuildPolygonPath(pts, false)
	} else {
		return nil, nil
	}

	if opts.modified {
		if cached {
			p = p.Clone()
		}
		if opts.closed {
			p = p.Trim(0, 1)
			p.Close()
		}
		if opts.hasTrim {
			p = p.Trim(opts.trimFrom, opts.trimTo)
		}
		if opts.capStyle != hk.RoundCap {
			p.Cap(opts.capStyle)
		}
		if opts.join != hk.RoundJoin {
			p.Join(opts.join)
		}
		if len(opts.dash) > 0 {
			p.Dash(opts.dashOff, opts.dash...)
		}
		if opts.evenOdd {
			p.FillRule(hk.EvenOdd)
		}
	}
	return p, nil
}

func parseShadowObj(r *engine.Realm, o *engine.Object, alpha float64) (ox, oy, blur float32, col hk.Color, ok bool) {
	cs, hasCol := propString(r, o, cvKeyColor)
	if !hasCol || cs == "" {
		return 0, 0, 0, hk.Color{}, false
	}
	sc, err := parseColor(cs)
	if err != nil {
		return 0, 0, 0, hk.Color{}, false
	}
	x, hasOX := propFloat(r, o, cvKeyOX)
	if !hasOX {
		x, _ = propFloat(r, o, cvKeyX)
	}
	y, hasOY := propFloat(r, o, cvKeyOY)
	if !hasOY {
		y, _ = propFloat(r, o, cvKeyY)
	}
	b, _ := propFloat(r, o, cvKeyBlur)
	return float32(x), float32(y), float32(b), sc.Alpha(float32(alpha)), true
}

func jsPointSlice(r *engine.Realm, v engine.Value) ([][2]float32, error) {
	if !v.IsObject() {
		return nil, errors.New("expected array of [x, y] points")
	}
	o := v.AsObject()
	n, err := r.LengthOfArrayLike(o)
	if err != nil {
		return nil, err
	}
	pts := make([][2]float32, 0, n)
	for i := range n {
		iv, err := o.GetIndex(r, uint32(i))
		if err != nil || !iv.IsObject() {
			continue
		}
		po := iv.AsObject()
		xv, _ := po.GetIndex(r, 0)
		yv, _ := po.GetIndex(r, 1)
		var x, y float64
		if xv.IsNumber() {
			x = xv.AsNumber()
		} else {
			x, _ = r.ToNumber(xv)
		}
		if yv.IsNumber() {
			y = yv.AsNumber()
		} else {
			y, _ = r.ToNumber(yv)
		}
		pts = append(pts, [2]float32{float32(x), float32(y)})
	}
	return pts, nil
}

func decodeGradBase(vm *workerVM, v engine.Value, label string) (map[string]any, []hk.GradientStop, bool, error) {
	raw, err := vm.rt.ToGo(v)
	if err != nil {
		return nil, nil, false, err
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return nil, nil, false, fmt.Errorf("expected %s object", label)
	}
	var stops []hk.GradientStop
	if st, ok := m["stops"]; ok {
		if stops, err = parseGradientStopsAlpha(st, 1, true); err != nil {
			return nil, nil, false, err
		}
	}
	oklab, _ := m["oklab"].(bool)
	return m, stops, oklab, nil
}

func parseFromToColors(m map[string]any) (from, to hk.Color, err error) {
	if cs, ok := asString(m["from"]); ok && cs != "" {
		if from, err = parseColor(cs); err != nil {
			return
		}
	}
	if cs, ok := asString(m["to"]); ok && cs != "" {
		to, err = parseColor(cs)
	}
	return
}

func parseFullLinearGradient(vm *workerVM, v engine.Value) (hk.LinearGradient, error) {
	m, stops, oklab, err := decodeGradBase(vm, v, "gradient")
	if err != nil {
		return hk.LinearGradient{}, err
	}
	from, to, err := parseFromToColors(m)
	if err != nil {
		return hk.LinearGradient{}, err
	}
	ang, _ := asFloat(m["angle"])
	return hk.LinearGradient{From: from, To: to, Angle: float32(ang), Oklab: oklab, Stops: stops}, nil
}

func parseRadialGradient(vm *workerVM, v engine.Value) (hk.RadialGradient, error) {
	m, stops, oklab, err := decodeGradBase(vm, v, "radial gradient")
	if err != nil {
		return hk.RadialGradient{}, err
	}
	if len(stops) == 0 {
		c0, c1, err := parseFromToColors(m)
		if err != nil {
			return hk.RadialGradient{}, err
		}
		stops = []hk.GradientStop{{Color: c0, At: 0}, {Color: c1, At: 1}}
	}
	cx, _ := asFloat(m["centerX"])
	cy, _ := asFloat(m["centerY"])
	rad, _ := asFloat(m["radius"])
	return hk.RadialGradient{Center: geom.Point{X: float32(cx), Y: float32(cy)}, Radius: float32(rad), Oklab: oklab, Stops: stops}, nil
}

func parseConicGradient(vm *workerVM, v engine.Value) (hk.ConicGradient, error) {
	m, stops, oklab, err := decodeGradBase(vm, v, "conic gradient")
	if err != nil {
		return hk.ConicGradient{}, err
	}
	ang, _ := asFloat(m["angle"])
	cx, _ := asFloat(m["centerX"])
	cy, _ := asFloat(m["centerY"])
	return hk.ConicGradient{Center: geom.Point{X: float32(cx), Y: float32(cy)}, Angle: float32(ang), Oklab: oklab, Stops: stops}, nil
}
