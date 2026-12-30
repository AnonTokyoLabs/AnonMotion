package ui

import (
	"math"
	"slices"
	"time"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/glass"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
)

type opaqueRect struct {
	r      geom.Rect
	opaque bool
}

type paintCtx struct {
	theme *Theme
	anim  *AnimStore
	now   time.Duration
	under []opaqueRect
}

func (c *paintCtx) covered(r geom.Rect) bool {
	if r.W <= 0 || r.H <= 0 {
		return true
	}
	for i := len(c.under) - 1; i >= 0; i-- {
		u := &c.under[i]
		if !u.opaque {
			continue
		}
		b := u.r
		if r.X >= b.X && r.Y >= b.Y && r.X+r.W <= b.X+b.W && r.Y+r.H <= b.Y+b.H {
			return true
		}
	}
	return false
}

// Paint renders a laid-out UI tree root onto p using theme and animation state.
func Paint(p *hk.Painter, root *Element, theme *Theme, anim *AnimStore, now time.Duration, rootOpaque bool) {
	if root == nil {
		return
	}
	ctx := paintCtx{theme: theme, anim: anim, now: now}
	w, h := p.Size()
	if rootOpaque {
		ctx.under = append(ctx.under, opaqueRect{r: geom.Rect{W: w, H: h}, opaque: true})
	}
	ctx.paintElement(p, root, 0, 0, 0, 0, 1, false)
}

// StepAnimations advances stateful transition, pose, and content-transition
// tracks for root without emitting GPU draw commands (used during stateful preroll).
func StepAnimations(p *hk.Painter, root *Element, theme *Theme, anim *AnimStore, now time.Duration) {
	if root == nil || anim == nil {
		return
	}
	var walk func(el *Element, ox, oy float32)
	walk = func(el *Element, ox, oy float32) {
		if el.Style.Hidden {
			return
		}
		x, y := ox+el.X, oy+el.Y
		box := geom.Rect{X: x, Y: y, W: el.W, H: el.H}
		evalElementAnimState(el, box, anim, now)
		if el.Kind == KindText && el.ContentTransition != nil && el.Key != "" {
			padL, padT, padR, _ := el.Style.Edges()
			cw := max(el.W-padL-padR, 0)
			l := layouter{p: p, theme: theme}
			ts := l.resolveTextStyle(el)
			if layout := l.shapeElement(el, cw); layout != nil {
				stepContentTransitionTrack(el, layout, ts.color, x, y, padL, padT, anim, now)
			}
		}
		for _, kid := range el.Children {
			walk(kid, x, y)
		}
	}
	walk(root, 0, 0)
}

type elementAnimEval struct {
	extraDX, extraDY float32
	enterOpacity     float32
	extraBlur        float32
	bgOverride       hk.Color
	poseStyle        Style
}

func applyPoseTarget(dst *Transform, target Transform) {
	ox, oy, oxs, oys := dst.OriginX, dst.OriginY, dst.OriginXSet, dst.OriginYSet
	*dst = target
	if !dst.OriginXSet {
		dst.OriginX, dst.OriginXSet = ox, oxs
	}
	if !dst.OriginYSet {
		dst.OriginY, dst.OriginYSet = oy, oys
	}
}

func evalElementAnimState(el *Element, box geom.Rect, anim *AnimStore, now time.Duration) elementAnimEval {
	st := &el.Style
	res := elementAnimEval{
		enterOpacity: 1,
		bgOverride:   st.Background,
		poseStyle:    *st,
	}
	if anim != nil && el.Key != "" && (el.Transition != nil || el.Pose != nil) {
		tr := anim.elementFor(el.Key)
		if !tr.seen {
			tr.seen = true
			tr.enterStart = now
			tr.lastBox = box
			tr.lastBG = st.Background
			if el.Pose != nil {
				tr.lastPose = el.Pose.Target
			}
		} else {
			if el.Transition != nil {
				spec := el.Transition
				if spec.Position && (math.Abs(float64(box.X-tr.lastBox.X)) > 0.5 || math.Abs(float64(box.Y-tr.lastBox.Y)) > 0.5) {
					tr.fromX = tr.lastBox.X - box.X
					tr.fromY = tr.lastBox.Y - box.Y
					tr.posStart = now
					tr.posActive = true
				}
				if spec.Colors && st.Background != tr.lastBG {
					tr.fromBG = tr.lastBG
					tr.bgStart = now
					tr.bgActive = true
				}
			}
			if el.Pose != nil && el.Pose.Target != tr.lastPose {
				tr.fromPose = tr.lastPose
				tr.poseStart = now
				tr.poseActive = true
			}
			tr.lastBox = box
			tr.lastBG = st.Background
			if el.Pose != nil {
				tr.lastPose = el.Pose.Target
			}
		}

		if el.Transition != nil {
			spec := el.Transition
			if spec.EnterOpacity != nil || spec.Enter != nil || spec.EnterBlur > 0 {
				if k, done := spec.Animation.Eval(now - tr.enterStart); !done {
					if spec.EnterOpacity != nil {
						res.enterOpacity *= max(0, min(lerp32(*spec.EnterOpacity, 1, k), 1))
					}
					if spec.EnterBlur > 0 {
						res.extraBlur += max(0, lerp32(spec.EnterBlur, 0, k))
					}
					if spec.Enter != nil {
						applyPoseTarget(&res.poseStyle.Pose, lerpTransform(*spec.Enter, res.poseStyle.Pose, k))
					}
				}
			}
			if tr.posActive {
				if k, done := spec.Animation.Eval(now - tr.posStart); done {
					tr.posActive = false
				} else {
					res.extraDX += tr.fromX * (1 - k)
					res.extraDY += tr.fromY * (1 - k)
				}
			}
			if tr.bgActive {
				if k, done := spec.Animation.Eval(now - tr.bgStart); done {
					tr.bgActive = false
				} else {
					if spec.Animation.Oklab {
						res.bgOverride = tr.fromBG.MixOklab(st.Background, k)
					} else {
						res.bgOverride = tr.fromBG.Mix(st.Background, k)
					}
				}
			}
		}
		if el.Pose != nil {
			if tr.poseActive {
				if k, done := el.Pose.Animation.Eval(now - tr.poseStart); done {
					tr.poseActive = false
					applyPoseTarget(&res.poseStyle.Pose, el.Pose.Target)
				} else {
					applyPoseTarget(&res.poseStyle.Pose, lerpTransform(tr.fromPose, el.Pose.Target, k))
				}
			} else {
				applyPoseTarget(&res.poseStyle.Pose, el.Pose.Target)
			}
		}
	} else if el.Pose != nil {
		applyPoseTarget(&res.poseStyle.Pose, el.Pose.Target)
	}
	return res
}

func stepContentTransitionTrack(el *Element, layout *hk.TextLayout, col hk.Color, frameX, frameY, padL, padT float32, anim *AnimStore, now time.Duration) (*contentTrack, float32, bool) {
	ct := anim.contentFor(el.Key)
	spec := el.ContentTransition
	if !ct.seen {
		ct.seen = true
		ct.lastText = el.Text
		ct.lastLayout = layout
		ct.lastColor = col
		ct.lastFrameX, ct.lastFrameY = frameX, frameY
		ct.lastNow = now
	} else if now != ct.lastNow || el.Text != ct.lastText {
		if el.Text != ct.lastText {
			shiftX, shiftY := ct.lastFrameX-frameX, ct.lastFrameY-frameY
			if spec.Morph {
				if ct.active && ct.morphing {
					k := ct.anim.Progress(now - ct.start)
					ct.morph.CaptureInProgress(padL, padT, k, ct.lastColor)
					ct.morph.Shift(shiftX, shiftY)
				} else {
					ct.morph.Capture(ct.lastLayout, padL+shiftX, padT+shiftY, ct.lastColor)
				}
				ct.morph.Oklab = spec.Animation.Oklab
				ct.morph.Pair(layout)
				ct.morphing = true
				ct.numeric = false
			} else {
				ct.morph.Reset()
				ct.oldText = ct.lastText
				ct.oldLayout = ct.lastLayout
				ct.morphing = false
				ct.numeric = spec.Numeric
			}
			ct.lastText = el.Text
			ct.anim = spec.Animation
			ct.start = now
			ct.active = true
		}
		ct.lastLayout = layout
		ct.lastColor = col
		ct.lastFrameX, ct.lastFrameY = frameX, frameY
		ct.lastNow = now
	}
	if ct.active {
		if k, done := ct.anim.Eval(now - ct.start); done {
			ct.active = false
			ct.morph.Reset()
			ct.oldLayout = nil
		} else {
			if ct.morphing {
				ct.morph.Pair(layout)
			}
			return ct, k, true
		}
	}
	return ct, 0, false
}

func (c *paintCtx) paintElement(p *hk.Painter, el *Element, ox, oy, frameOX, frameOY, curOpacity float32, inOwnLayer bool) {
	st := &el.Style
	if st.Hidden {
		return
	}
	x, y := ox+el.X, oy+el.Y
	fx, fy := frameOX+el.X, frameOY+el.Y
	box := geom.Rect{X: x, Y: y, W: el.W, H: el.H}
	frameBox := geom.Rect{X: fx, Y: fy, W: el.W, H: el.H}

	ev := evalElementAnimState(el, frameBox, c.anim, c.now)
	extraDX, extraDY := ev.extraDX, ev.extraDY
	enterOpacity := ev.enterOpacity
	bgOverride := ev.bgOverride
	poseStyle := ev.poseStyle
	totalBlur := st.Blur + ev.extraBlur

	if !inOwnLayer {
		ownOp := float32(1)
		if st.OpacitySet {
			ownOp = st.Opacity
		}
		ownOp *= enterOpacity
		if ownOp <= 0 {
			return
		}
		totalOp := curOpacity * ownOp
		if totalOp <= 0 {
			return
		}

		// Compute 2D/3D transform
		mat, hasXF, hidden := computeElementMatrix(&poseStyle, box, extraDX, extraDY)
		if hidden {
			return
		}

		paintBody := func(target *hk.Painter) {
			if totalBlur > 0 || len(st.Effects) > 0 {
				paintBase := func(tp *hk.Painter, curBox geom.Rect) {
					sub := paintCtx{theme: c.theme, anim: c.anim, now: c.now}
					sub.paintElement(tp, el, curBox.X-el.X, curBox.Y-el.Y, frameOX, frameOY, 1, true)
				}
				paintContent := paintBase
				if len(st.Effects) > 0 {
					var applyChain func(tp *hk.Painter, curBox geom.Rect, idx int)
					applyChain = func(tp *hk.Painter, curBox geom.Rect, idx int) {
						tp.LayerAt(curBox, st.Effects[idx], func(lp *hk.Painter, lx, ly float32) {
							nextBox := geom.Rect{X: lx, Y: ly, W: curBox.W, H: curBox.H}
							if idx == 0 {
								paintBase(lp, nextBox)
								return
							}
							applyChain(lp, nextBox, idx-1)
						})
					}
					paintContent = func(tp *hk.Painter, curBox geom.Rect) {
						applyChain(tp, curBox, len(st.Effects)-1)
					}
				}
				paintIn := func(tp *hk.Painter) {
					if totalBlur > 0 {
						margin := elementInkMargin(el)
						tp.BlurAt(box, totalBlur, margin, func(lp *hk.Painter, lx, ly float32) {
							paintContent(lp, geom.Rect{X: lx, Y: ly, W: box.W, H: box.H})
						})
						return
					}
					paintContent(tp, box)
				}
				if ownOp < 1 {
					target.Opacity(ownOp, func() { paintIn(target) })
				} else {
					paintIn(target)
				}
				return
			}
			if ownOp < 1 && len(el.Children) > 0 {
				margin := elementInkMargin(el)
				target.OpacityGroup(box, ownOp, margin, func(lp *hk.Painter, lx, ly float32) {
					if lp == target {
						// Fell back to flat opacity (already inside target.Opacity)
						c.paintSelf(lp, el, x, y, fx, fy, box, totalOp, bgOverride)
					} else {
						sub := paintCtx{theme: c.theme, anim: c.anim, now: c.now}
						sub.paintSelf(lp, el, lx, ly, fx, fy, geom.Rect{X: lx, Y: ly, W: el.W, H: el.H}, 1, bgOverride)
					}
				})
				return
			}
			if ownOp < 1 {
				target.Opacity(ownOp, func() {
					c.paintSelf(target, el, x, y, fx, fy, box, totalOp, bgOverride)
				})
				return
			}
			c.paintSelf(target, el, x, y, fx, fy, box, totalOp, bgOverride)
		}

		if hasXF {
			p.Transform(mat, func() { paintBody(p) })
		} else {
			paintBody(p)
		}
		return
	}

	c.paintSelf(p, el, x, y, fx, fy, box, curOpacity, bgOverride)
}

func (c *paintCtx) paintSelf(p *hk.Painter, el *Element, x, y, fx, fy float32, box geom.Rect, curOpacity float32, bg hk.Color) {
	st := &el.Style
	underMark := len(c.under)
	prevSub := p.SetSubpixel(false)
	defer func() {
		c.under = c.under[:underMark]
		p.SetSubpixel(prevSub)
	}()

	if len(el.Children) > 0 || el.Kind == KindText || el.Draw != nil || el.DrawOver != nil {
		if bg.A > 0 && st.Gradient == nil && st.Glass == nil && st.BackdropBlur == nil {
			c.under = append(c.under, opaqueRect{r: box, opaque: bg.A == 255 && curOpacity >= 1})
		}
		p.SetSubpixel(c.covered(box.Intersect(p.Visible())))
	}

	radii := st.BorderRadius
	borders := st.Borders()
	hasBorder := st.BorderWidth > 0 && st.BorderColor.A > 0

	// 1. Outer drop shadow
	if st.Shadow != nil && !st.Shadow.Inset && st.Shadow.Color.A > 0 {
		p.ShadowRadii(box, radii, st.Shadow.X, st.Shadow.Y, st.Shadow.Blur, st.Shadow.Spread, st.Shadow.Color)
	}

	// 2. Background / Material / Gradient (defer borderOver when clipping rounded children)
	clips := st.Clip
	borderOver := clips && len(el.Children) > 0 && hasBorder && st.Gradient == nil
	drawBorderNow := hasBorder && !borderOver

	switch {
	case st.Glass != nil:
		glass.PaintRadii(p, box, radii, *st.Glass)
		if drawBorderNow {
			p.FillStyled(box, radii, hk.Transparent, borders, st.BorderColor, false)
		}
	case st.BackdropBlur != nil:
		glass.PaintBlurRadii(p, box, radii, *st.BackdropBlur)
		if drawBorderNow {
			p.FillStyled(box, radii, hk.Transparent, borders, st.BorderColor, false)
		}
	case st.Gradient != nil:
		var bw [4]float32
		var bc hk.Color
		if drawBorderNow {
			bw, bc = borders, st.BorderColor
		}
		p.FillGradientRadii(box, radii, bg, *st.Gradient, bw, bc, false)
	default:
		if bg.A > 0 || drawBorderNow {
			var bw [4]float32
			var bc hk.Color
			if drawBorderNow {
				bw, bc = borders, st.BorderColor
			}
			p.FillStyled(box, radii, bg, bw, bc, false)
		}
	}

	// 3. Inset shadow
	if st.Shadow != nil && st.Shadow.Inset && st.Shadow.Color.A > 0 {
		p.InsetShadowRadii(box, radii, borders, st.Shadow.X, st.Shadow.Y, st.Shadow.Blur, st.Shadow.Spread, st.Shadow.Color)
	}

	// 4. Image leaf
	if el.Kind == KindImage && el.ImageSrc != nil {
		p.WithImageStyle(el.ImageGrayscale, st.TextColor, func() {
			p.ImageRounded(el.ImageSrc, box, el.ObjectFit, radii)
		})
	}

	// 5. Custom draw callback
	if el.Draw != nil {
		el.Draw(p, box)
	}

	// 6. Text leaf
	if el.Kind == KindText {
		c.paintTextElement(p, el, x, y, fx, fy)
	}

	// 7. Children (optionally clipped inside border, zIndex sorted)
	if len(el.Children) > 0 {
		paintKids := func() {
			hasZ := false
			for _, kid := range el.Children {
				if kid.Style.ZIndexSet && kid.Style.ZIndex != 0 {
					hasZ = true
					break
				}
			}
			if !hasZ {
				for _, kid := range el.Children {
					c.paintElement(p, kid, x, y, fx, fy, curOpacity, false)
				}
				return
			}
			sorted := slices.Clone(el.Children)
			slices.SortStableFunc(sorted, func(a, b *Element) int {
				za, zb := 0, 0
				if a.Style.ZIndexSet {
					za = a.Style.ZIndex
				}
				if b.Style.ZIndexSet {
					zb = b.Style.ZIndex
				}
				return za - zb
			})
			for _, kid := range sorted {
				c.paintElement(p, kid, x, y, fx, fy, curOpacity, false)
			}
		}
		if clips {
			inner := box
			innerRadii := radii
			if st.BorderWidth > 0 {
				bw := st.BorderWidth
				inner = geom.Rect{X: box.X + bw, Y: box.Y + bw, W: max(box.W-2*bw, 0), H: max(box.H-2*bw, 0)}
				for i := range innerRadii {
					innerRadii[i] = max(innerRadii[i]-bw, 0)
				}
			}
			p.ClipRadii(inner, innerRadii, paintKids)
		} else {
			paintKids()
		}
	}

	// 8. Border over clipped children
	if borderOver {
		p.FillStyled(box, radii, hk.Transparent, borders, st.BorderColor, false)
	}

	// 9. DrawOver callback
	if el.DrawOver != nil {
		el.DrawOver(p, box)
	}
}

func (c *paintCtx) paintTextElement(p *hk.Painter, el *Element, bx, by, fx, fy float32) {
	padL, padT, padR, _ := el.Style.Edges()
	cw := max(el.W-padL-padR, 0)
	tx, ty := bx+padL, by+padT

	// Ensure resolved text style & layout
	l := layouter{p: p, theme: c.theme}
	ts := l.resolveTextStyle(el)
	layout := l.shapeElement(el, cw)
	if layout == nil {
		return
	}

	// Handle stateful ContentTransition (morph / numeric / fade)
	if c.anim != nil && el.ContentTransition != nil && el.Key != "" {
		if ct, v, animating := stepContentTransitionTrack(el, layout, ts.color, fx, fy, padL, padT, c.anim, c.now); animating {
			switch {
			case ct.morphing:
				p.MorphText(&ct.morph, layout, bx, by, padL, padT, v, ts.color, ts.shadow, ts.stroke)
				return
			case ct.numeric && ct.oldLayout != nil:
				p.RollText(ct.oldLayout, layout, ct.oldText, el.Text, tx, ty, v, geom.Rect{X: tx, Y: ty, W: cw, H: el.H}, ts.color)
				return
			case ct.oldLayout != nil:
				p.Opacity(1-v, func() { p.Text(ct.oldLayout, tx, ty, ts.color) })
				p.Opacity(v, func() { p.Text(layout, tx, ty, ts.color) })
				return
			}
		}
	}

	paintPlain := func() {
		if ts.shadow != nil && ts.shadow.Color.A > 0 {
			p.TextShadow(layout, tx, ty, ts.shadow.X, ts.shadow.Y, ts.shadow.Blur, ts.color, ts.shadow.Color)
		}
		if ts.stroke != nil && ts.stroke.Width > 0 && ts.stroke.Color.A > 0 {
			p.TextStroke(layout, tx, ty, ts.stroke.Width, ts.color, ts.stroke.Color)
		}
		p.Text(layout, tx, ty, ts.color)
		if ts.underline || ts.strikethrough {
			p.Decorate(layout, tx, ty, 0, layout.RuneCount(), ts.color, ts.underline, ts.strikethrough)
		}
	}

	if ts.ts.MaxLines > 0 && !ts.ts.NoWrap && layout.Width() > cw+1e-3 {
		if cw <= 0 {
			return
		}
		const far = 1e6
		p.Clip(geom.Rect{X: tx, Y: -far, W: cw, H: 2 * far}, 0, paintPlain)
		return
	}
	paintPlain()
}

func elementInkMargin(el *Element) float32 {
	var m float32
	if sh := el.Style.Shadow; sh != nil && !sh.Inset && sh.Color.A > 0 {
		reach := max(abs32(sh.X), abs32(sh.Y)) + 1.5*max(sh.Blur, 0) + max(sh.Spread, 0) + 2
		m = max(m, reach)
	}
	if !el.Style.Clip {
		for _, c := range el.Children {
			cm := elementInkMargin(c)
			if c.Style.Blur > 0 {
				cm += 3 * c.Style.Blur
			}
			m = max(m, cm)
		}
	}
	return m
}

func abs32(v float32) float32 {
	if v < 0 {
		return -v
	}
	return v
}
