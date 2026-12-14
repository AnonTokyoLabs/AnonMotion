package engine

import (
	"errors"
	"math"

	amcanvas "github.com/AnonTokyoLabs/AnonMotion/internal/engine/canvas"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

// Flat Float32Array command buffer opcodes shared with stdlib/canvas.ts.
const (
	c2dPushMat     = 1
	c2dPopMat      = 2
	c2dFillRRect   = 3
	c2dStrokeRRect = 4
	c2dFillPath    = 5
	c2dStrokePath  = 6
	c2dClipPath    = 7
	c2dPopClip     = 8
	c2dDrawText     = 9
	c2dDrawImage    = 10
	c2dClipRRect    = 11
	c2dClipRRectMat = 12
)

func parseGPUGradSpec(raw any, alpha float64) (amcanvas.GradSpec, bool) {
	m, ok := raw.(map[string]any)
	if !ok {
		return amcanvas.GradSpec{}, false
	}
	stops, _ := parseGradientStopsAlpha(m["stops"], alpha, false)
	if len(stops) == 0 {
		return amcanvas.GradSpec{}, false
	}
	gKind, _ := asString(m["__amGrad"])
	f32 := func(k string) float32 { v, _ := asFloat(m[k]); return float32(v) }
	switch gKind {
	case "linear":
		return amcanvas.GradSpec{Mode: amcanvas.GradLinear, X0: f32("x0"), Y0: f32("y0"), X1: f32("x1"), Y1: f32("y1"), Stops: stops}, true
	case "radial":
		return amcanvas.GradSpec{Mode: amcanvas.GradRadial, X0: f32("x0"), Y0: f32("y0"), X1: f32("x1"), Y1: f32("y1"), R0: f32("r0"), R1: f32("r1"), Stops: stops}, true
	case "conic":
		return amcanvas.GradSpec{Mode: amcanvas.GradConic, X0: f32("x"), Y0: f32("y"), X1: f32("angle"), Stops: stops}, true
	}
	return amcanvas.GradSpec{}, false
}

func appendGradRectCmd(cmds *[]amcanvas.DrawCmd, g amcanvas.GradSpec, rect hk.Rect, rad float32) {
	normCenter := func(cx, cy float32) hk.Point {
		if (rect.W > 2 || rect.H > 2) && (cx < 0 || cx > 1 || cy < 0 || cy > 1) {
			return hk.Point{X: (cx - rect.X) / max(rect.W, 1), Y: (cy - rect.Y) / max(rect.H, 1)}
		}
		return hk.Point{X: cx, Y: cy}
	}
	switch g.Mode {
	case amcanvas.GradLinear:
		ang := float32(math.Atan2(float64(g.X1-g.X0), float64(-(g.Y1-g.Y0))) * 180.0 / math.Pi)
		*cmds = append(*cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillGradRect, Rect: rect, Radius: rad, LinGrad: hk.LinearGradient{Angle: ang, Stops: g.Stops}})
	case amcanvas.GradRadial:
		if amcanvas.TryEmitGPURadialCircle(cmds, rect, rad, g) {
			return
		}
		stops := g.Stops
		if g.R0 > 0 && g.R1 > g.R0 {
			remapped := make([]hk.GradientStop, 0, len(stops)+1)
			remapped = append(remapped, hk.GradientStop{At: 0, Color: stops[0].Color})
			for _, st := range stops {
				remapped = append(remapped, hk.GradientStop{At: (g.R0 + st.At*(g.R1-g.R0)) / g.R1, Color: st.Color})
			}
			stops = remapped
		}
		*cmds = append(*cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRadialRect, Rect: rect, Radius: rad, RadGrad: hk.RadialGradient{Center: normCenter(g.X1, g.Y1), Radius: g.R1, Stops: stops}})
	case amcanvas.GradConic:
		*cmds = append(*cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillConicRect, Rect: rect, Radius: rad, ConicGrad: hk.ConicGradient{Center: normCenter(g.X0, g.Y0), Angle: float32(float64(g.X1)*180.0/math.Pi) + 90, Stops: g.Stops}})
	}
}

func normalizeRect(x, y, w, h float32) hk.Rect {
	if w < 0 {
		x, w = x+w, -w
	}
	if h < 0 {
		y, h = y+h, -h
	}
	return hk.Rect{X: x, Y: y, W: w, H: h}
}

// recordCanvas2DCommands invokes the user's Canvas 2D draw(ctx) callback and
// decodes its zero-copy Float32Array flat command buffer into GPU Painter commands.
func (vm *workerVM) recordCanvas2DCommands(drawFn engine.Value) ([]amcanvas.DrawCmd, error) {
	var cmds []amcanvas.DrawCmd
	alive := true
	defer func() { alive = false }()

	commitFn := guardedVoid(&alive, "Canvas 2D context used after draw() callback returned", func(r *engine.Realm, args []engine.Value) error {
		decoded, err := vm.decodeCanvas2DBuffer(r, moejs.Arg(args, 0), int(argNum(r, args, 1, 0)), moejs.Arg(args, 2))
		if err != nil {
			return err
		}
		cmds = append(cmds, decoded...)
		return nil
	})

	commitVal, err := vm.rt.FromGo(commitFn)
	if err != nil {
		return nil, err
	}
	r := vm.rt.Realm()
	wrapperKey := engine.InternKey("__amWrapCanvas2D")
	wrapperFn, err := r.Global.Get(r, wrapperKey, engine.ObjectValue(r.Global))
	if err != nil || !engine.IsCallable(wrapperFn) {
		if loadErr := ensureCanvas2DRuntime(vm.rt); loadErr != nil {
			return nil, loadErr
		}
		wrapperFn, err = r.Global.Get(r, wrapperKey, engine.ObjectValue(r.Global))
		if err != nil || !engine.IsCallable(wrapperFn) {
			return nil, errors.New("anonmotion: __amWrapCanvas2D runtime helper not initialized")
		}
	}
	ctx2d, err := vm.rt.CallFunction(wrapperFn, moejs.Undefined(), commitVal)
	if err != nil {
		return nil, err
	}
	if _, err := vm.rt.CallFunction(drawFn, moejs.Undefined(), ctx2d); err != nil {
		return nil, err
	}
	if flushFn, err := vm.rt.Get(ctx2d, "__flush"); err == nil && engine.IsCallable(flushFn) {
		if _, err := vm.rt.CallFunction(flushFn, ctx2d); err != nil {
			return nil, err
		}
	}
	return cmds, nil
}

// decodeCanvas2DBuffer decodes a Canvas2D Float32Array command buffer and object
// table into pure-Go DrawCmds (shared by <Canvas mode="2d"> and 3D VirtualCanvas textures).
func (vm *workerVM) decodeCanvas2DBuffer(r *engine.Realm, bufVal engine.Value, n int, objsVal engine.Value) ([]amcanvas.DrawCmd, error) {
	var cmds []amcanvas.DrawCmd
	if n <= 0 || !bufVal.IsObject() {
		return nil, nil
	}
	rawElems, ok := bufVal.AsObject().TypedArrayElements()
	data, ok2 := rawElems.([]float32)
	if !ok || !ok2 {
		return nil, errors.New("Canvas 2D commit expects a Float32Array")
	}
	n = min(n, len(data))

	var objsObj *engine.Object
	if objsVal.IsObject() {
		objsObj = objsVal.AsObject()
	}
	getObj := func(idx int) engine.Value {
		if objsObj == nil || idx < 0 {
			return moejs.Undefined()
		}
		v, err := objsObj.Get(r, engine.IndexKey(uint32(idx)), objsVal)
		if err != nil {
				return moejs.Undefined()
			}
			return v
		}
		appendShadow := func(shIdx int, rect hk.Rect, radius float32, alpha float64) {
			shVal := getObj(shIdx)
			if !shVal.IsObject() {
				return
			}
			if rawSh, err := vm.rt.ToGo(shVal); err == nil {
				if sm, ok := rawSh.(map[string]any); ok {
					if ox, oy, blur, sc, ok := parseShadowMap(sm, alpha); ok && (blur > 0 || ox != 0 || oy != 0) {
						cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdShadow, Rect: rect, Radius: radius, X0: ox, Y0: oy, Blur: blur, Color: sc})
					}
				}
			}
		}
		resolvePathStream := func(svgIdx, start, end int) ([]float32, int, int) {
			if svgIdx >= 0 {
				s, _ := r.ToString(getObj(svgIdx))
				st := amcanvas.ParseSVGPathToStream(s.GoString())
				return st, 0, len(st)
			}
			return data, start, end
		}
		decodeClipPath := func(svgIdx, pc, end int, evenOdd bool) (*hk.Path, error) {
			if svgIdx >= 0 {
				s, _ := r.ToString(getObj(svgIdx))
				base, err := vm.eng.assets.CachedPath(s.GoString())
				if err != nil {
					return nil, err
				}
				if evenOdd {
					p := base.Trim(0, 1)
					p.FillRule(hk.EvenOdd)
					return p, nil
				}
				return base, nil
			}
			if end <= pc {
				return nil, nil
			}
			p := &hk.Path{}
			for i := pc; i < end; {
				op := int(data[i])
				i++
				switch op {
				case amcanvas.PathM:
					if i+1 >= end {
						i = end
					} else {
						p.MoveTo(data[i], data[i+1])
						i += 2
					}
				case amcanvas.PathL:
					if i+1 >= end {
						i = end
					} else {
						p.LineTo(data[i], data[i+1])
						i += 2
					}
				case amcanvas.PathQ:
					if i+3 >= end {
						i = end
					} else {
						p.QuadTo(data[i], data[i+1], data[i+2], data[i+3])
						i += 4
					}
				case amcanvas.PathC:
					if i+5 >= end {
						i = end
					} else {
						p.CubeTo(data[i], data[i+1], data[i+2], data[i+3], data[i+4], data[i+5])
						i += 6
					}
				case amcanvas.PathZ:
					p.Close()
				default:
					i = end
				}
			}
			if evenOdd {
				p.FillRule(hk.EvenOdd)
			}
			return p, nil
		}

		if cap(cmds) < n/8 {
			cmds = make([]amcanvas.DrawCmd, 0, n/8)
		}
		pc := 0
		need := func(k int) bool {
			if pc+k > n {
				pc = n
				return false
			}
			return true
		}

		for pc < n {
			op := int(data[pc])
			pc++
			switch op {
			case c2dPushMat:
				if !need(6) {
					break
				}
				cmds = append(cmds, amcanvas.DrawCmd{
					Kind: amcanvas.CmdPushTransform,
					Transform: amcanvas.AffineMatrixToTransform(
						float64(data[pc]), float64(data[pc+1]), float64(data[pc+2]),
						float64(data[pc+3]), float64(data[pc+4]), float64(data[pc+5]),
					),
				})
				pc += 6

			case c2dPopMat:
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPopTransform})

			case c2dFillRRect:
				if !need(12) {
					break
				}
				rect := normalizeRect(data[pc], data[pc+1], data[pc+2], data[pc+3])
				rad, styleIdx := data[pc+4], int(data[pc+5])
				cr, cg, cb, ca, alpha, shIdx := data[pc+6], data[pc+7], data[pc+8], data[pc+9], float64(data[pc+10]), int(data[pc+11])
				pc += 12
				if rect.W <= 0 || rect.H <= 0 || alpha <= 0 {
					continue
				}
				appendShadow(shIdx, rect, rad, alpha)
				if styleIdx < 0 {
					cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRect, Rect: rect, Radius: rad, Color: hk.RGBA(uint8(cr), uint8(cg), uint8(cb), ca*float32(alpha))})
				} else {
					rawStyle, _ := vm.rt.ToGo(getObj(styleIdx))
					if cs, ok := rawStyle.(string); ok {
						if col, err := parseColor(cs); err == nil {
							cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdFillRect, Rect: rect, Radius: rad, Color: scaleColorAlpha(col, alpha)})
						}
					} else if g, ok := parseGPUGradSpec(rawStyle, alpha); ok {
						appendGradRectCmd(&cmds, g, rect, rad)
					}
				}

			case c2dStrokeRRect:
				if !need(11) {
					break
				}
				rect := normalizeRect(data[pc], data[pc+1], data[pc+2], data[pc+3])
				rad, lw := data[pc+4], data[pc+5]
				cr, cg, cb, ca, alpha := data[pc+6], data[pc+7], data[pc+8], data[pc+9], float64(data[pc+10])
				pc += 11
				if rect.W <= 0 || rect.H <= 0 || lw <= 0 || alpha <= 0 {
					continue
				}
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdStrokeRect, Rect: rect, Radius: rad, Width: lw, Color: hk.RGBA(uint8(cr), uint8(cg), uint8(cb), ca*float32(alpha))})

			case c2dFillPath:
				if !need(10) {
					break
				}
				evenOdd, styleIdx := data[pc] != 0, int(data[pc+1])
				cr, cg, cb, ca, alpha, shIdx, svgIdx, pCount := data[pc+2], data[pc+3], data[pc+4], data[pc+5], float64(data[pc+6]), int(data[pc+7]), int(data[pc+8]), int(data[pc+9])
				pc += 10
				pathEnd := min(pc+pCount, n)
				stream, s0, s1 := resolvePathStream(svgIdx, pc, pathEnd)
				pc = pathEnd
				if alpha <= 0 || s1 <= s0 {
					continue
				}
				rings := amcanvas.FlattenFillRings(stream, s0, s1)
				if len(rings) == 0 {
					continue
				}
				if shIdx >= 0 {
					appendShadow(shIdx, amcanvas.RingsBounds(rings), 0, alpha)
				}
				if styleIdx < 0 {
					amcanvas.TryEmitGPUFillRings(&cmds, rings, hk.RGBA(uint8(cr), uint8(cg), uint8(cb), ca*float32(alpha)), evenOdd)
				} else {
					rawStyle, _ := vm.rt.ToGo(getObj(styleIdx))
					if cs, ok := rawStyle.(string); ok {
						if solid, err := parseColor(cs); err == nil {
							amcanvas.TryEmitGPUFillRings(&cmds, rings, scaleColorAlpha(solid, alpha), evenOdd)
						}
					} else if grad, ok := parseGPUGradSpec(rawStyle, alpha); ok {
						amcanvas.TryEmitGPUFillRingsGrad(&cmds, rings, grad, evenOdd)
					}
				}

			case c2dStrokePath:
				if !need(14) {
					break
				}
				lw, capCode, joinCode, miter := data[pc], int(data[pc+1]), int(data[pc+2]), data[pc+3]
				dashIdx, dashOff, styleIdx := int(data[pc+4]), data[pc+5], int(data[pc+6])
				cr, cg, cb, ca, alpha, svgIdx, pCount := data[pc+7], data[pc+8], data[pc+9], data[pc+10], float64(data[pc+11]), int(data[pc+12]), int(data[pc+13])
				pc += 14
				pathEnd := min(pc+pCount, n)
				stream, s0, s1 := resolvePathStream(svgIdx, pc, pathEnd)
				pc = pathEnd
				if lw <= 0 || alpha <= 0 || s1 <= s0 {
					continue
				}
				var dashLens []float32
				if dashIdx >= 0 {
					if rawDash, err := vm.rt.ToGo(getObj(dashIdx)); err == nil {
						if ds, ok := rawDash.([]any); ok {
							for _, d := range ds {
								if fv, ok := asFloat(d); ok && fv >= 0 {
									dashLens = append(dashLens, float32(fv))
								}
							}
						}
					}
				}
				polys := amcanvas.FlattenStrokePolys(stream, s0, s1)
				if len(dashLens) > 0 {
					polys = amcanvas.DashPolys(polys, dashLens, dashOff)
				}
				if len(polys) == 0 {
					continue
				}
				emitSolidStroke := func(col hk.Color) {
					if col.SRGB().A == 255 && lw <= 3.5 && capCode == 1 && joinCode == 1 {
						amcanvas.EmitGPUStrokePolys(&cmds, polys, lw, col)
					} else {
						amcanvas.TryEmitGPUStrokeRibbon(&cmds, polys, lw, capCode, joinCode, miter, col)
					}
				}
				if styleIdx < 0 {
					emitSolidStroke(hk.RGBA(uint8(cr), uint8(cg), uint8(cb), ca*float32(alpha)))
				} else {
					rawStyle, _ := vm.rt.ToGo(getObj(styleIdx))
					if cs, ok := rawStyle.(string); ok {
						if solid, err := parseColor(cs); err == nil {
							emitSolidStroke(scaleColorAlpha(solid, alpha))
						}
					} else if grad, ok := parseGPUGradSpec(rawStyle, alpha); ok {
						amcanvas.TryEmitGPUStrokeRibbonGrad(&cmds, polys, lw, capCode, joinCode, miter, grad)
					}
				}

			case c2dClipPath:
				if !need(3) {
					break
				}
				evenOdd, svgIdx, pCount := data[pc] != 0, int(data[pc+1]), int(data[pc+2])
				pc += 3
				pathEnd := min(pc+pCount, n)
				if svgIdx < 0 && pCount > 0 {
					if rClip, ok := amcanvas.DetectAxisAlignedRect(amcanvas.FlattenFillRings(data, pc, pathEnd)); ok {
						cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPushClip, Rect: rClip})
						pc = pathEnd
						continue
					}
				}
				p, err := decodeClipPath(svgIdx, pc, pathEnd, evenOdd)
				pc = pathEnd
				if err != nil {
					return nil, err
				}
				if p != nil {
					cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPushClipPath, Path: p})
				}

			case c2dClipRRect:
				if !need(5) {
					break
				}
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPushClip, Rect: hk.Rect{X: data[pc], Y: data[pc+1], W: data[pc+2], H: data[pc+3]}, Radius: data[pc+4]})
				pc += 5

			case c2dClipRRectMat:
				if !need(11) {
					break
				}
				cmds = append(cmds, amcanvas.DrawCmd{
					Kind:   amcanvas.CmdPushClipMat,
					Rect:   normalizeRect(data[pc], data[pc+1], data[pc+2], data[pc+3]),
					Radius: data[pc+4],
					Transform: amcanvas.AffineMatrixToTransform(
						float64(data[pc+5]), float64(data[pc+6]), float64(data[pc+7]),
						float64(data[pc+8]), float64(data[pc+9]), float64(data[pc+10]),
					),
				})
				pc += 11

			case c2dPopClip:
				cmds = append(cmds, amcanvas.DrawCmd{Kind: amcanvas.CmdPopClip})

			case c2dDrawText:
				if !need(18) {
					break
				}
				x, y, strIdx := data[pc], data[pc+1], int(data[pc+2])
				isStroke, strokeW := data[pc+3] != 0, data[pc+4]
				fontSize, fontWeight, italic := data[pc+5], int(data[pc+6]), data[pc+7] != 0
				famIdx, alignCode, baseCode := int(data[pc+8]), int(data[pc+9]), int(data[pc+10])
				styleIdx := int(data[pc+11])
				cr, cg, cb, ca := data[pc+12], data[pc+13], data[pc+14], data[pc+15]
				alpha, shIdx := float64(data[pc+16]), int(data[pc+17])
				pc += 18
				if alpha <= 0 {
					continue
				}
				if fontSize <= 0 {
					fontSize = 16
				}
				if fontWeight <= 0 {
					fontWeight = 400
				}
				strV, _ := r.ToString(getObj(strIdx))
				family := ""
				if famIdx >= 0 {
					famV, _ := r.ToString(getObj(famIdx))
					family = famV.GoString()
				}
				align := hk.AlignStart
				if alignCode == 1 {
					align = hk.AlignCenter
				} else if alignCode == 2 {
					align = hk.AlignEnd
				}
				textStr := strV.GoString()
				fm := amcanvas.FontLineMetricsCached(textStr, family, fontSize, fontWeight, italic)
				yAdj := y
				switch baseCode {
				case 1:
					if lead := fm.Baseline - fontSize*0.88; lead > 0 {
						yAdj -= lead
					}
				case 2:
					yAdj -= fm.Baseline - fontSize*0.37
				case 3:
					yAdj -= fm.Baseline + fm.Descent
				default:
					yAdj -= fm.Baseline
				}
				cmd := amcanvas.DrawCmd{
					Kind: amcanvas.CmdText, Text: textStr, X0: x, Y0: yAdj,
					FontSize: fontSize, FontWeight: fontWeight, Italic: italic, FontFamily: family, Align: align,
				}
				var textCol hk.Color
				hasCol := false
				if styleIdx < 0 {
					textCol = hk.RGBA(uint8(cr), uint8(cg), uint8(cb), ca*float32(alpha))
					hasCol = true
				} else {
					rawStyle, _ := vm.rt.ToGo(getObj(styleIdx))
					if cs, ok := rawStyle.(string); ok && cs != "" {
						if fc, err := parseColor(cs); err == nil {
							textCol, hasCol = scaleColorAlpha(fc, alpha), true
						}
					} else if !isStroke {
						if gm, ok := rawStyle.(map[string]any); ok {
							if stops, _ := parseGradientStopsAlpha(gm["stops"], alpha, false); len(stops) > 0 {
								textCol, hasCol = stops[0].Color, true
							}
						}
					}
				}
				if hasCol {
					if isStroke {
						if strokeW <= 0 {
							strokeW = 1
						}
						cmd.StrokeCol, cmd.StrokeW, cmd.HasStroke = textCol, strokeW, true
					} else {
						cmd.Color = textCol
					}
				}
				if shIdx >= 0 {
					if rawSh, err := vm.rt.ToGo(getObj(shIdx)); err == nil {
						if sh, ok := rawSh.(map[string]any); ok {
							if ox, oy, bl, sc, ok := parseShadowMap(sh, alpha); ok {
								cmd.ShadowX, cmd.ShadowY, cmd.ShadowBlur, cmd.ShadowCol, cmd.HasShadow = ox, oy, bl, sc, true
							}
						}
					}
				}
				if nCmds := len(cmds); nCmds > 0 {
					prev := &cmds[nCmds-1]
					if prev.Kind == amcanvas.CmdText && prev.HasStroke && !prev.HasShadow && prev.Color.SRGB().A == 0 &&
						!cmd.HasStroke && !cmd.HasShadow && cmd.Color.SRGB().A > 0 &&
						prev.Text == cmd.Text && prev.X0 == cmd.X0 && prev.Y0 == cmd.Y0 &&
						prev.FontSize == cmd.FontSize && prev.FontWeight == cmd.FontWeight &&
						prev.Italic == cmd.Italic && prev.FontFamily == cmd.FontFamily && prev.Align == cmd.Align {
						prev.Color = cmd.Color
						continue
					}
				}
				cmds = append(cmds, cmd)

			case c2dDrawImage:
				if !need(10) {
					break
				}
				imgIdx := int(data[pc])
				sx, sy, sw, sh := data[pc+1], data[pc+2], data[pc+3], data[pc+4]
				dx, dy, dw, dh, alpha := data[pc+5], data[pc+6], data[pc+7], data[pc+8], data[pc+9]
				pc += 10
				if alpha <= 0 || sw <= 0 || sh <= 0 || dw == 0 || dh == 0 {
					continue
				}
				kind, id, ok := extractAssetHandle(r, getObj(imgIdx))
				if !ok {
					continue
				}
				var bmp *hk.Bitmap
				if kind == "image" {
					bmp, _ = vm.eng.assets.Image(id)
				} else if kind == "gif" {
					if gc, found := vm.eng.assets.Gif(id); found {
						sec := 0.0
						if f, ok := vm.currentFrame(); ok {
							fps := f.FPS
							if fps <= 0 {
								fps = 30
							}
							sec = float64(f.Index()) / fps
						}
						bmp = gc.FrameAtSeconds(sec, true)
					}
				}
				if bmp != nil {
					cmds = append(cmds, amcanvas.DrawCmd{
						Kind: amcanvas.CmdImageRegion, Bmp: bmp, Rect: hk.Rect{X: dx, Y: dy, W: dw, H: dh},
						X0: sx, Y0: sy, X1: sw, Y1: sh, Color: hk.RGBA(255, 255, 255, alpha),
					})
				}

			default:
				pc = n
			}
		}
		return cmds, nil
}
