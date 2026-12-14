package engine

import (
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

// buildCanvasElement creates a Box and invokes draw(ctx) during the build pass
// to record pure-Go draw commands, which are replayed draw-only on GPU Painter.
func (vm *workerVM) buildCanvasElement(r *engine.Realm, propsObj *engine.Object, wrapped bool) (*ui.Element, error) {
	el := ui.Box()
	if vm.audioOnly || vm.skipCanvas || propsObj == nil {
		return el, nil
	}
	drawFn, ok := propVal(r, propsObj, engine.InternKey("draw"))
	if !ok || !engine.IsCallable(drawFn) {
		return el, nil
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
			return el, err
		}
	}

	strokeCache := vm.strokeCache
	if !wrapped {
		if op, ok := propFloat(r, propsObj, engine.InternKey("opacity")); ok && op > 0 && op < 0.999 {
			slot := vm.offscreenSlot
			vm.offscreenSlot++
			el.Draw = func(p *hk.Painter, box hk.Rect) {
				cv := vm.acquireOffscreenCanvas(slot, max(1, int(math.Round(float64(box.W)))), max(1, int(math.Round(float64(box.H)))))
				cv.Draw(p, func(cp *hk.Painter) {
					amcanvas.Replay(cp, hk.Rect{W: box.W, H: box.H}, recorded, strokeCache)
				})
				p.Image(cv.Bitmap(), box, hk.FillBox)
			}
			return el, nil
		}
	}
	el.Draw = func(p *hk.Painter, box hk.Rect) {
		amcanvas.Replay(p, box, recorded, strokeCache)
	}
	return el, nil
}

func (vm *workerVM) recordCanvasCommands(drawFn engine.Value) ([]amcanvas.DrawCmd, error) {
	var cmds []amcanvas.DrawCmd
	var xfStack, clipStack adt.Stack[int]
	alive := true
	defer func() { alive = false }()

	fn := func(h func(*engine.Realm, []engine.Value) error) any {
		return guardedVoid(&alive, "Canvas draw context used after draw() callback returned", h)
	}
	pushXf := func(t hk.Matrix, ox, oy float32) {
		cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPushTransform, Transform: t, OX: ox, OY: oy})
		if top := xfStack.Top(); top != nil {
			*top++
		}
	}
	circleRect := func(r *engine.Realm, args []engine.Value) (hk.Rect, float32) {
		cx, cy, rad := argF32(r, args, 0, 0), argF32(r, args, 1, 0), argF32(r, args, 2, 0)
		return hk.Rect{X: cx - rad, Y: cy - rad, W: rad * 2, H: rad * 2}, rad
	}
	fillGrad := func(kind amcanvas.CmdKind) any {
		return fn(func(r *engine.Realm, args []engine.Value) error {
			cmd := amcanvas.DrawCmd{Kind: kind, Rect: argRect(r, args, 0), Radius: argF32(r, args, 5, 0)}
			var err error
			switch kind {
			case amcanvas.CmdFillGradRect:
				cmd.LinGrad, err = parseFullLinearGradient(vm, moejs.Arg(args, 4))
			case amcanvas.CmdFillRadialRect:
				cmd.RadGrad, err = parseRadialGradient(vm, moejs.Arg(args, 4))
			case amcanvas.CmdFillConicRect:
				cmd.ConicGrad, err = parseConicGradient(vm, moejs.Arg(args, 4))
			}
			if err != nil {
				return err
			}
			cmds = append(cmds, cmd)
			return nil
		})
	}

	ctxMap := map[string]any{
		"clear": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 0)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRect, Rect: hk.Rect{W: -1, H: -1}, Color: col})
			}
			return err
		}),
		"fillRect": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 4)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRect, Rect: argRect(r, args, 0), Color: col, Radius: argF32(r, args, 5, 0)})
			}
			return err
		}),
		"strokeRect": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 4)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdStrokeRect, Rect: argRect(r, args, 0), Color: col, Width: argF32(r, args, 5, 1), Radius: argF32(r, args, 6, 0)})
			}
			return err
		}),
		"fillGradient":       fillGrad(amcanvas.CmdFillGradRect),
		"fillRadialGradient": fillGrad(amcanvas.CmdFillRadialRect),
		"fillConicGradient":  fillGrad(amcanvas.CmdFillConicRect),
		"shadow": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 9)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{
					Kind: amcanvas.CmdShadow, Rect: argRect(r, args, 0), Radius: argF32(r, args, 4, 0),
					X0: argF32(r, args, 5, 0), Y0: argF32(r, args, 6, 0), Blur: argF32(r, args, 7, 0), Spread: argF32(r, args, 8, 0), Color: col,
				})
			}
			return err
		}),
		"fillCircle": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 3)
			if err == nil {
				rect, rad := circleRect(r, args)
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRect, Rect: rect, Radius: rad, Color: col})
			}
			return err
		}),
		"strokeCircle": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 3)
			if err == nil {
				rect, rad := circleRect(r, args)
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdStrokeRect, Rect: rect, Radius: rad, Color: col, Width: argF32(r, args, 4, 2)})
			}
			return err
		}),
		"fillEllipse": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 4)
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
			amcanvas.TryEmitGPUFillRings(&cmds, [][][2]float32{ring}, col, false)
			return nil
		}),
		"arc": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 5)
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
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillPath, Path: p, Color: col})
			} else {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdStrokePath, Path: p, Color: col, Width: float32(lw)})
			}
			return nil
		}),
		"line": fn(func(r *engine.Realm, args []engine.Value) error {
			col, err := argColor(r, args, 4)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{
					Kind: amcanvas.CmdLine, X0: argF32(r, args, 0, 0), Y0: argF32(r, args, 1, 0),
					X1: argF32(r, args, 2, 0), Y1: argF32(r, args, 3, 0), Color: col, Width: argF32(r, args, 5, 2),
				})
			}
			return err
		}),
		"polyline": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 2 {
				return err
			}
			col, err := argColor(r, args, 1)
			if err != nil {
				return err
			}
			if moejs.Arg(args, 3).IsTrue() {
				pts = append(pts, pts[0])
			}
			cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPolyline, Points: pts, Color: col, Width: argF32(r, args, 2, 2)})
			return nil
		}),
		"fillPolygon": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 3 {
				return err
			}
			col, err := argColor(r, args, 1)
			if err == nil {
				amcanvas.TryEmitGPUFillRings(&cmds, [][][2]float32{pts}, col, false)
			}
			return err
		}),
		"strokePolygon": fn(func(r *engine.Realm, args []engine.Value) error {
			pts, err := jsPointSlice(r, moejs.Arg(args, 0))
			if err != nil || len(pts) < 2 {
				return err
			}
			col, err := argColor(r, args, 1)
			if err != nil {
				return err
			}
			closedPts := append(append(make([][2]float32, 0, len(pts)+1), pts...), pts[0])
			amcanvas.TryEmitGPUStrokeRibbon(&cmds, [][][2]float32{closedPts}, argF32(r, args, 2, 2), 1, 1, 10, col)
			return nil
		}),
		"fillPath": fn(func(r *engine.Realm, args []engine.Value) error {
			p, err := vm.parsePathArg(r, moejs.Arg(args, 0), moejs.Arg(args, 2))
			if err != nil || p == nil {
				return err
			}
			col, err := argColor(r, args, 1)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillPath, Path: p, Color: col})
			}
			return err
		}),
		"strokePath": fn(func(r *engine.Realm, args []engine.Value) error {
			p, err := vm.parsePathArg(r, moejs.Arg(args, 0), moejs.Arg(args, 3))
			if err != nil || p == nil {
				return err
			}
			col, err := argColor(r, args, 1)
			if err == nil {
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdStrokePath, Path: p, Color: col, Width: argF32(r, args, 2, 2)})
			}
			return err
		}),
		"text": fn(func(r *engine.Realm, args []engine.Value) error {
			cmd := amcanvas.DrawCmd{
				Kind: amcanvas.CmdText, Text: argStr(r, args, 0, ""),
				X0: argF32(r, args, 1, 0), Y0: argF32(r, args, 2, 0),
				FontSize: 20, Color: hk.RGB(255, 255, 255), Align: hk.AlignStart,
			}
			if a3 := moejs.Arg(args, 3); a3.IsObject() {
				if raw, err := vm.rt.ToGo(a3); err == nil {
					if m, ok := raw.(map[string]any); ok {
						if fs, ok := asFloat(m["fontSize"]); ok && fs > 0 {
							cmd.FontSize = float32(fs)
						}
						if fw, ok := asInt(m["fontWeight"]); ok && fw > 0 {
							cmd.FontWeight = fw
						}
						if b, ok := m["bold"].(bool); ok && b && cmd.FontWeight == 0 {
							cmd.FontWeight = 700
						}
						cmd.Italic, _ = m["italic"].(bool)
						cmd.FontFamily, _ = asString(m["font"])
						if cs, ok := asString(m["color"]); ok && cs != "" {
							if col, err := parseColor(cs); err == nil {
								cmd.Color = col
							}
						}
						if al, ok := asString(m["align"]); ok {
							if a, ok := parseTextAlign(al); ok {
								cmd.Align = a
							}
						}
						if sc, ok := asString(m["strokeColor"]); ok && sc != "" {
							if col, err := parseColor(sc); err == nil {
								cmd.StrokeCol, cmd.HasStroke, cmd.StrokeW = col, true, 2
							}
						}
						if sw, ok := asFloat(m["strokeWidth"]); ok && sw > 0 {
							cmd.StrokeW = float32(sw)
						}
						if sm, ok := m["shadow"].(map[string]any); ok {
							if sx, sy, sb, scol, ok := parseShadowMap(sm, 1); ok {
								cmd.ShadowX, cmd.ShadowY, cmd.ShadowBlur, cmd.ShadowCol, cmd.HasShadow = sx, sy, sb, scol, true
							}
						}
					}
				}
			}
			cmds = append(cmds, cmd)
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
			cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdImage, Rect: argRect(r, args, 1), Bmp: bmp, Fit: fit})
			return nil
		}),
		"save": fn(func(_ *engine.Realm, _ []engine.Value) error {
			xfStack.Push(0)
			clipStack.Push(0)
			return nil
		}),
		"restore": fn(func(_ *engine.Realm, _ []engine.Value) error {
			pop := func(st *adt.Stack[int], kind amcanvas.CmdKind) {
				if cnt, ok := st.Pop(); ok {
					for range cnt {
						cmds = append(cmds, amcanvas.DrawCmd{Kind: kind})
					}
				}
			}
			pop(&xfStack, amcanvas.CmdPopTransform)
			pop(&clipStack, amcanvas.CmdPopClip)
			return nil
		}),
		"translate": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(hk.Translation(argF32(r, args, 0, 0), argF32(r, args, 1, 0)), 0, 0)
			return nil
		}),
		"rotate": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(hk.Rotation(argF32(r, args, 0, 0)), argF32(r, args, 1, 0), argF32(r, args, 2, 0))
			return nil
		}),
		"scale": fn(func(r *engine.Realm, args []engine.Value) error {
			sx := argF32(r, args, 0, 1)
			pushXf(hk.Scaling(sx, argF32(r, args, 1, sx)), argF32(r, args, 2, 0), argF32(r, args, 3, 0))
			return nil
		}),
		"skew": fn(func(r *engine.Realm, args []engine.Value) error {
			pushXf(hk.Skewing(argF32(r, args, 0, 0), argF32(r, args, 1, 0)), 0, 0)
			return nil
		}),
		"clipRect": fn(func(r *engine.Realm, args []engine.Value) error {
			cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPushClip, Rect: argRect(r, args, 0), Radius: argF32(r, args, 4, 0)})
			if top := clipStack.Top(); top != nil {
				*top++
			}
			return nil
		}),
	}

	ctxVal, err := vm.rt.FromGo(ctxMap)
	if err != nil {
		return nil, err
	}
	if _, err := vm.rt.CallFunction(drawFn, moejs.Undefined(), ctxVal); err != nil {
		return nil, err
	}
	return cmds, nil
}

func (vm *workerVM) parsePathArg(r *engine.Realm, pathArg, optsArg engine.Value) (*hk.Path, error) {
	var p *hk.Path
	if pathArg.IsString() {
		d := pathArg.AsString().GoString()
		if d == "" {
			return nil, nil
		}
		var err error
		if p, err = vm.eng.assets.CachedPath(d); err != nil {
			return nil, err
		}
	} else if pathArg.IsObject() {
		pts, err := jsPointSlice(r, pathArg)
		if err != nil || len(pts) < 2 {
			return nil, err
		}
		p = amcanvas.BuildPolygonPath(pts, false)
	} else {
		return nil, nil
	}

	if optsArg.IsObject() {
		if raw, err := vm.rt.ToGo(optsArg); err == nil {
			if m, ok := raw.(map[string]any); ok {
				p = p.Clone()
				if closed, ok := m["close"].(bool); ok && closed {
					p = p.Trim(0, 1)
					p.Close()
				}
				if tv, ok := m["trim"]; ok {
					if f, ok := asFloat(tv); ok {
						p = p.Trim(0, float32(f))
					} else if arr, ok := tv.([]any); ok && len(arr) == 2 {
						a, _ := asFloat(arr[0])
						b, _ := asFloat(arr[1])
						p = p.Trim(float32(a), float32(b))
					}
				}
				if capStr, ok := asString(m["cap"]); ok {
					switch strings.ToLower(capStr) {
					case "butt":
						p.Cap(hk.ButtCap)
					case "square":
						p.Cap(hk.SquareCap)
					default:
						p.Cap(hk.RoundCap)
					}
				}
				if joinStr, ok := asString(m["join"]); ok {
					switch strings.ToLower(joinStr) {
					case "miter":
						p.Join(hk.MiterJoin)
					case "bevel":
						p.Join(hk.BevelJoin)
					default:
						p.Join(hk.RoundJoin)
					}
				}
				if dashArr, ok := m["dash"].([]any); ok && len(dashArr) > 0 {
					lens := make([]float32, len(dashArr))
					for i, dv := range dashArr {
						f, _ := asFloat(dv)
						lens[i] = float32(f)
					}
					off, _ := asFloat(m["dashOffset"])
					p.Dash(float32(off), lens...)
				}
				if fr, ok := asString(m["fillRule"]); ok && strings.EqualFold(fr, "evenodd") {
					p.FillRule(hk.EvenOdd)
				}
			}
		}
	}
	return p, nil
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
		iv, err := o.Get(r, engine.IndexKey(uint32(i)), v)
		if err != nil || !iv.IsObject() {
			continue
		}
		po := iv.AsObject()
		xv, _ := po.Get(r, engine.IndexKey(0), iv)
		yv, _ := po.Get(r, engine.IndexKey(1), iv)
		x, _ := r.ToNumber(xv)
		y, _ := r.ToNumber(yv)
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
	return hk.RadialGradient{Center: hk.Point{X: float32(cx), Y: float32(cy)}, Radius: float32(rad), Oklab: oklab, Stops: stops}, nil
}

func parseConicGradient(vm *workerVM, v engine.Value) (hk.ConicGradient, error) {
	m, stops, oklab, err := decodeGradBase(vm, v, "conic gradient")
	if err != nil {
		return hk.ConicGradient{}, err
	}
	ang, _ := asFloat(m["angle"])
	cx, _ := asFloat(m["centerX"])
	cy, _ := asFloat(m["centerY"])
	return hk.ConicGradient{Center: hk.Point{X: float32(cx), Y: float32(cy)}, Angle: float32(ang), Oklab: oklab, Stops: stops}, nil
}
