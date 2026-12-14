package ui

import (
	"math"

	hk "github.com/AnonTokyoLabs/haruhikage"
)

const layoutInf = float32(1e30)

type layouter struct {
	p     *hk.Painter
	theme *Theme
}

// Layout computes positions and sizes for every Element in root within (w, h).
func Layout(root *Element, p *hk.Painter, theme *Theme, w, h float32) {
	if root == nil {
		return
	}
	l := layouter{p: p, theme: theme}
	root.X, root.Y = 0, 0
	l.arrange(root, w, h)
}

func (l *layouter) resolveTextStyle(el *Element) *resolvedTextStyle {
	if el.tsResolved {
		return &el.resolvedTS
	}
	var out resolvedTextStyle
	var fam string
	var size, lh, ls float32
	var weight int
	var italic, famSet, colorSet, alignSet, linesSet, wrapSet, lhSet bool
	var italicSet, underSet, strikeSet, lsSet bool

	for cur := el; cur != nil; cur = cur.Parent {
		s := &cur.Style
		if !famSet && s.FontFamily != "" {
			fam, famSet = s.FontFamily, true
		}
		if size == 0 && s.FontSize > 0 {
			size = s.FontSize
		}
		if weight == 0 && s.FontWeight > 0 {
			weight = s.FontWeight
		}
		if !italicSet && s.ItalicSet {
			italic, italicSet = s.Italic, true
		}
		if !colorSet && s.TextColor.IsSet() {
			out.color, colorSet = s.TextColor, true
		}
		if !lhSet && s.LineHeight != 0 {
			lh, lhSet = s.LineHeight, true
		}
		if !lsSet && s.LetterSpacingSet {
			ls, lsSet = s.LetterSpacing, true
		}
		if !alignSet && s.TextAlignSet {
			out.ts.Align, alignSet = s.TextAlign, true
		}
		if cur == el {
			if !linesSet && s.SingleLine {
				out.ts.MaxLines, out.ts.SingleLine, linesSet = 1, true, true
				if !s.NoWrapSet {
					wrapSet = true
				}
			}
			if !linesSet && s.MaxLines != 0 {
				out.ts.MaxLines, linesSet = s.MaxLines, true
			}
		}
		if !underSet && s.UnderlineSet {
			out.underline, underSet = s.Underline, true
		}
		if !strikeSet && s.StrikethroughSet {
			out.strikethrough, strikeSet = s.Strikethrough, true
		}
		if !wrapSet && s.NoWrapSet {
			out.ts.NoWrap, wrapSet = s.NoWrap, true
		}
		if out.stroke == nil && s.TextStroke != nil {
			out.stroke = s.TextStroke
		}
		if out.shadow == nil && s.TextShadow != nil {
			out.shadow = s.TextShadow
		}
	}
	if fam == "" {
		fam = l.theme.FontFamily
	}
	if size == 0 {
		size = l.theme.FontSize
	}
	if !colorSet {
		out.color = l.theme.Text
	}
	out.ts.Family = fam
	out.ts.Size = size
	out.ts.Weight = weight
	out.ts.Italic = italic
	out.ts.LineHeight = lh
	out.ts.LetterSpacing = ls
	el.resolvedTS = out
	el.tsResolved = true
	return &el.resolvedTS
}

func (l *layouter) shapeElement(el *Element, width float32) *hk.TextLayout {
	if width >= layoutInf {
		width = 0
	}
	if el.shapedValid && math.Abs(float64(el.shapedW-width)) < 1e-3 {
		return el.shaped
	}
	ts := l.resolveTextStyle(el)
	el.shaped = l.p.ShapeText(el.Text, ts.ts, width)
	el.shapedW = width
	el.shapedValid = true
	return el.shaped
}

func clampLen(v float32, minL, maxL Length, base float32) float32 {
	if m, ok := maxL.Resolve(base); ok && v > m {
		v = m
	}
	if m, ok := minL.Resolve(base); ok && v < m {
		v = m
	}
	return max(v, 0)
}

func clampW(s *Style, w, cb float32) float32 {
	l, _, r, _ := s.Edges()
	return max(clampLen(w, s.MinWidth, s.MaxWidth, cb), l+r)
}

func clampH(s *Style, h, cb float32) float32 {
	_, t, _, b := s.Edges()
	return max(clampLen(h, s.MinHeight, s.MaxHeight, cb), t+b)
}

func (l *layouter) contentWidths(el *Element) (most, least float32) {
	if el.measuredW {
		return el.imax, el.imin
	}
	elPadL, _, elPadR, _ := el.Style.Edges()
	pad := elPadL + elPadR
	switch el.Kind {
	case KindText:
		ts := l.resolveTextStyle(el)
		full := l.p.ShapeText(el.Text, ts.ts, 0)
		most = full.Width()
		switch {
		case ts.ts.SingleLine:
			least = 0
		case ts.ts.NoWrap:
			least = most
		default:
			if el.Text != "" {
				narrow := l.p.ShapeText(el.Text, ts.ts, 1)
				least = min(narrow.Width(), most)
			}
		}
		el.imax, el.imin, el.measuredW = most+pad, least+pad, true
		return el.imax, el.imin
	case KindImage:
		iw, _ := hk.ImageSize(el.ImageSrc)
		el.imax, el.imin, el.measuredW = iw+pad, 0+pad, true
		return el.imax, el.imin
	}

	if len(el.Children) == 0 {
		el.imax, el.imin, el.measuredW = pad, pad, true
		return pad, pad
	}

	row := el.Style.FlexDirection.IsRow()
	wrap := el.Style.FlexWrap != WrapNone
	gap := el.Style.Gap
	count := 0
	for _, c := range el.Children {
		if c.Style.Absolute {
			continue
		}
		cm := c.Style.Margin[3] + c.Style.Margin[1]
		cmax, cmin := l.intrinsicPair(c)
		cmax += cm
		cmin += cm
		if row {
			most += cmax
			if wrap {
				least = max(least, cmin)
			} else {
				least += cmin
			}
			count++
		} else {
			most = max(most, cmax)
			least = max(least, cmin)
		}
	}
	if row && count > 1 {
		most += gap * float32(count-1)
		if !wrap {
			least += gap * float32(count-1)
		}
	}
	if el.Style.Clip {
		least = 0
	}
	el.imax, el.imin, el.measuredW = most+pad, least+pad, true
	return el.imax, el.imin
}

func (l *layouter) intrinsicPair(el *Element) (most, least float32) {
	s := &el.Style
	if v, ok := s.Width.Resolve(layoutInf); ok {
		w := clampW(s, v, layoutInf)
		return w, w
	}
	mx, mn := l.contentWidths(el)
	return clampW(s, mx, layoutInf), clampW(s, mn, layoutInf)
}

func (l *layouter) fitWidth(el *Element, avail, cb float32) float32 {
	s := &el.Style
	if v, ok := s.Width.Resolve(cb); ok {
		return clampW(s, v, cb)
	}
	mx, mn := l.contentWidths(el)
	w := mx
	if avail < layoutInf {
		w = min(mx, max(mn, avail))
	}
	return clampW(s, w, cb)
}

func (l *layouter) heightAt(el *Element, w, cb float32) float32 {
	s := &el.Style
	if v, ok := s.Height.Resolve(cb); ok {
		return clampH(s, v, cb)
	}
	padL, padT, padR, padB := s.Edges()
	ch := l.contentHeight(el, max(w-padL-padR, 0))
	return clampH(s, ch+padT+padB, cb)
}

func (l *layouter) contentHeight(el *Element, cw float32) float32 {
	switch el.Kind {
	case KindText:
		return l.shapeElement(el, max(cw, 1)).Height()
	case KindImage:
		_, ih := hk.ImageSize(el.ImageSrc)
		return ih
	}
	if len(el.Children) == 0 {
		return 0
	}
	_, h := l.flex(el, cw, layoutInf, false, 0, 0)
	return h
}

func (l *layouter) arrange(el *Element, w, h float32) {
	el.W, el.H = w, h
	if el.Kind == KindText {
		padL, _, padR, _ := el.Style.Edges()
		l.shapeElement(el, max(w-padL-padR, 0))
		return
	}
	if len(el.Children) == 0 {
		return
	}
	padL, padT, padR, padB := el.Style.Edges()
	cw, ch := max(w-padL-padR, 0), max(h-padT-padB, 0)
	l.flex(el, cw, ch, true, padL, padT)
	l.arrangeOutOfFlow(el, w, h)
}

type flexItem struct {
	el       *Element
	align    Align
	stretch  bool
	grow     float32
	shrink   float32
	base     float32
	hyp      float32
	main     float32
	cross    float32
	crossSet bool
	minMain  float32
	maxMain  float32
	ms, me   float32 // main-axis start/end margin
	xs, xe   float32 // cross-axis start/end margin
	frozen   bool
}

type flexLine struct {
	a, b  int
	main  float32
	cross float32
}

func (l *layouter) flex(el *Element, cw, ch float32, commit bool, padL, padT float32) (float32, float32) {
	s := &el.Style
	row := s.FlexDirection.IsRow()
	reverse := s.FlexDirection.IsReverse()
	mainSize, crossSize := ch, cw
	if row {
		mainSize, crossSize = cw, ch
	}
	gap := s.Gap
	align := s.Align
	if align == AlignNone {
		align = AlignStretch
	}
	sWrap := s.FlexWrap != WrapNone
	wrap := sWrap && mainSize < layoutInf

	var items []flexItem
	for _, c := range el.Children {
		if c.Style.Absolute {
			continue
		}
		cs := &c.Style
		var k flexItem
		k.el = c
		k.align = cs.AlignSelf
		if k.align == AlignNone {
			k.align = align
		}
		if row {
			k.ms, k.me = cs.Margin[3], cs.Margin[1]
			k.xs, k.xe = cs.Margin[0], cs.Margin[2]
		} else {
			k.ms, k.me = cs.Margin[0], cs.Margin[2]
			k.xs, k.xe = cs.Margin[3], cs.Margin[1]
		}
		k.stretch = k.align == AlignStretch
		k.grow = max(cs.FlexGrow, 0)
		marginCr := k.xs + k.xe

		var own float32
		var owns bool
		if row {
			own, owns = cs.Width.Resolve(cw)
			v, ok := cs.Height.Resolve(ch)
			if ok {
				k.cross = clampH(cs, v, ch)
				k.crossSet = true
				k.stretch = false
			} else if k.stretch && ch < layoutInf && !sWrap {
				k.cross = clampH(cs, ch-marginCr, ch)
				k.crossSet = true
			}
		} else {
			own, owns = cs.Height.Resolve(ch)
			v, ok := cs.Width.Resolve(cw)
			if ok {
				k.cross = clampW(cs, v, cw)
				k.stretch = false
			} else if k.stretch && cw < layoutInf && !sWrap {
				k.cross = clampW(cs, cw-marginCr, cw)
			} else {
				k.cross = l.fitWidth(c, cw-marginCr, cw)
			}
			k.crossSet = true
		}

		// Flex base size
		bLen := cs.FlexBasis
		if !bLen.IsSet() && k.grow > 0 {
			bLen = Pct(0)
		}
		hasBasis := false
		if v, ok := bLen.Resolve(mainSize); ok {
			k.base = v
			hasBasis = true
		} else if owns {
			k.base = own
		} else if row {
			k.base, _ = l.contentWidths(c)
		} else {
			k.base = l.heightAt(c, k.cross, ch)
		}

		k.minMain, k.maxMain = 0, layoutInf
		if row {
			if v, ok := cs.MaxWidth.Resolve(cw); ok {
				k.maxMain = v
			}
			if v, ok := cs.MinWidth.Resolve(cw); ok {
				k.minMain = v
			} else if !cs.Clip {
				_, least := l.intrinsicPair(c)
				k.minMain = min(least, k.maxMain)
				if owns {
					k.minMain = min(k.minMain, own)
				}
			}
		} else {
			if v, ok := cs.MaxHeight.Resolve(ch); ok {
				k.maxMain = v
			}
			if v, ok := cs.MinHeight.Resolve(ch); ok {
				k.minMain = v
			} else if !cs.Clip && k.grow == 0 {
				var mh float32
				if !hasBasis && (!owns || ch >= layoutInf) {
					mh = clampH(cs, k.base, layoutInf)
				} else {
					mh = l.heightAt(c, k.cross, layoutInf)
				}
				k.minMain = min(mh, k.maxMain)
				if owns {
					k.minMain = min(k.minMain, own)
				}
			}
		}

		eL, eT, eR, eB := cs.Edges()
		pad := eT + eB
		if row {
			pad = eL + eR
		}
		k.base = max(k.base, pad)
		k.minMain = max(k.minMain, pad)
		k.maxMain = max(k.maxMain, pad)
		k.hyp = max(k.minMain, min(k.base, k.maxMain))
		k.shrink = cs.ShrinkFactor() * max(k.base-pad, 0)
		items = append(items, k)
	}

	if len(items) == 0 {
		return 0, 0
	}

	// Collect into flex lines
	var lines []flexLine
	if !wrap {
		lines = []flexLine{{a: 0, b: len(items)}}
	} else {
		start := 0
		used := float32(0)
		for i := range items {
			outer := items[i].hyp + items[i].ms + items[i].me
			add := outer
			if i > start {
				add += gap
			}
			if i > start && used+add > mainSize+1e-3 {
				lines = append(lines, flexLine{a: start, b: i})
				start = i
				used = outer
			} else {
				used += add
			}
		}
		lines = append(lines, flexLine{a: start, b: len(items)})
	}

	// Resolve flexible lengths on each line (CSS Flexbox §9.7)
	maxLineMain := float32(0)
	totalCross := float32(0)
	for li := range lines {
		ln := &lines[li]
		lineItems := items[ln.a:ln.b]
		count := len(lineItems)
		gaps := gap * float32(max(count-1, 0))
		hypSum := gaps
		for i := range lineItems {
			hypSum += lineItems[i].hyp + lineItems[i].ms + lineItems[i].me
		}
		growMode := mainSize < layoutInf && hypSum < mainSize
		shrinkMode := mainSize < layoutInf && hypSum > mainSize

		if !growMode && !shrinkMode {
			for i := range lineItems {
				lineItems[i].main = lineItems[i].hyp
			}
		} else {
			for i := range lineItems {
				k := &lineItems[i]
				k.frozen = false
				if (growMode && k.grow == 0) || (shrinkMode && k.shrink == 0) {
					k.main = k.hyp
					k.frozen = true
				} else if growMode && k.base > k.hyp {
					k.main = k.hyp
					k.frozen = true
				} else if shrinkMode && k.base < k.hyp {
					k.main = k.hyp
					k.frozen = true
				} else {
					k.main = k.base
				}
			}
			initFree := mainSize - gaps
			for i := range lineItems {
				k := &lineItems[i]
				if k.frozen {
					initFree -= k.main + k.ms + k.me
				} else {
					initFree -= k.base + k.ms + k.me
				}
			}
			for range count + 1 {
				var sumFactor float32
				remFree := mainSize - gaps
				unfrozen := 0
				for i := range lineItems {
					k := &lineItems[i]
					if k.frozen {
						remFree -= k.main + k.ms + k.me
					} else {
						remFree -= k.base + k.ms + k.me
						unfrozen++
						if growMode {
							sumFactor += k.grow
						} else {
							sumFactor += k.shrink
						}
					}
				}
				if unfrozen == 0 {
					break
				}
				if growMode && sumFactor < 1 {
					if scaled := initFree * sumFactor; scaled < remFree {
						remFree = scaled
					}
				}
				if shrinkMode && sumFactor < 1 {
					if scaled := initFree * sumFactor; scaled > remFree {
						remFree = scaled
					}
				}
				if sumFactor > 0 {
					for i := range lineItems {
						k := &lineItems[i]
						if k.frozen {
							continue
						}
						if growMode {
							k.main = k.base + remFree*(k.grow/sumFactor)
						} else {
							k.main = k.base + remFree*(k.shrink/sumFactor)
						}
					}
				}
				totalViolation := float32(0)
				for i := range lineItems {
					k := &lineItems[i]
					if k.frozen {
						continue
					}
					clamped := max(k.minMain, min(k.main, k.maxMain))
					totalViolation += clamped - k.main
					k.main = clamped
				}
				if totalViolation == 0 {
					break
				}
				for i := range lineItems {
					k := &lineItems[i]
					if k.frozen {
						continue
					}
					if (totalViolation > 0 && k.main <= k.minMain) || (totalViolation < 0 && k.main >= k.maxMain) {
						k.frozen = true
					}
				}
			}
		}

		// Compute line main & cross sizes
		lnMain := gaps
		lnCross := float32(0)
		for i := range lineItems {
			k := &lineItems[i]
			lnMain += k.main + k.ms + k.me
			if !k.crossSet {
				if row {
					k.cross = l.heightAt(k.el, k.main, ch)
				} else {
					k.cross = l.fitWidth(k.el, cw-k.xs-k.xe, cw)
				}
				k.crossSet = true
			}
			lnCross = max(lnCross, k.cross+k.xs+k.xe)
		}
		ln.main = lnMain
		ln.cross = lnCross
		maxLineMain = max(maxLineMain, lnMain)
		totalCross += lnCross
	}
	if len(lines) > 1 {
		totalCross += gap * float32(len(lines)-1)
	}

	if len(lines) == 1 && crossSize < layoutInf {
		lines[0].cross = crossSize
		totalCross = crossSize
	} else if len(lines) > 1 && crossSize < layoutInf && totalCross < crossSize {
		free := crossSize - totalCross
		for li := range lines {
			lines[li].cross += free / float32(len(lines))
		}
		totalCross = crossSize
	}

	if !commit {
		if row {
			return maxLineMain, totalCross
		}
		return totalCross, maxLineMain
	}

	// Stretch cross-axis items to final line cross size
	for li := range lines {
		ln := &lines[li]
		for i := ln.a; i < ln.b; i++ {
			k := &items[i]
			if !k.stretch {
				continue
			}
			if row {
				k.cross = clampH(&k.el.Style, ln.cross-k.xs-k.xe, ch)
			} else {
				k.cross = clampW(&k.el.Style, ln.cross-k.xs-k.xe, cw)
			}
		}
	}

	// Place children
	crossPos := float32(0)
	for liIdx := range lines {
		li := liIdx
		if s.FlexWrap == WrapReverse {
			li = len(lines) - 1 - liIdx
		}
		ln := &lines[li]
		count := ln.b - ln.a
		freeMain := float32(0)
		if mainSize < layoutInf {
			freeMain = mainSize - ln.main
		}
		startMain, between := flexSpread(s.Justify, freeMain, count)
		posMain := startMain
		for j := range count {
			idx := ln.a + j
			if reverse {
				idx = ln.b - 1 - j
			}
			k := &items[idx]
			posMain += k.ms
			cOff := float32(0)
			freeCross := ln.cross - (k.cross + k.xs + k.xe)
			switch k.align {
			case AlignCenter:
				cOff = freeCross / 2
			case AlignEnd:
				cOff = freeCross
			}
			var cx, cy, kw, kh float32
			if row {
				cx = padL + posMain
				cy = padT + crossPos + k.xs + cOff
				kw, kh = k.main, k.cross
			} else {
				cx = padL + crossPos + k.xs + cOff
				cy = padT + posMain
				kw, kh = k.cross, k.main
			}
			k.el.X, k.el.Y = cx, cy
			l.arrange(k.el, kw, kh)
			posMain += k.main + k.me + gap + between
		}
		crossPos += ln.cross + gap
	}

	if row {
		return maxLineMain, totalCross
	}
	return totalCross, maxLineMain
}

func flexSpread(a Align, free float32, n int) (start, between float32) {
	f := float32(n)
	switch a {
	case AlignCenter:
		return free / 2, 0
	case AlignEnd:
		return free, 0
	case AlignBetween:
		if n > 1 && free > 0 {
			return 0, free / (f - 1)
		}
	case AlignAround:
		if n > 0 && free > 0 {
			return free / f / 2, free / f
		}
	case AlignEvenly:
		if n > 0 && free > 0 {
			return free / (f + 1), free / (f + 1)
		}
	}
	return 0, 0
}

func (l *layouter) arrangeOutOfFlow(el *Element, w, h float32) {
	bw := el.Style.BorderWidth
	pw, ph := max(w-2*bw, 0), max(h-2*bw, 0)
	for _, c := range el.Children {
		if !c.Style.Absolute {
			continue
		}
		cs := &c.Style
		left, hasL := cs.Left.Resolve(pw)
		right, hasR := cs.Right.Resolve(pw)
		top, hasT := cs.Top.Resolve(ph)
		bottom, hasB := cs.Bottom.Resolve(ph)
		mt, mr, mb, ml := cs.Margin[0], cs.Margin[1], cs.Margin[2], cs.Margin[3]

		var cw, ch float32
		if v, ok := cs.Width.Resolve(pw); ok {
			cw = clampW(cs, v, pw)
		} else if hasL && hasR {
			cw = clampW(cs, pw-left-right-ml-mr, pw)
		} else {
			cw = l.fitWidth(c, pw-ml-mr, pw)
		}
		if v, ok := cs.Height.Resolve(ph); ok {
			ch = clampH(cs, v, ph)
		} else if hasT && hasB {
			ch = clampH(cs, ph-top-bottom-mt-mb, ph)
		} else {
			ch = l.heightAt(c, cw, ph)
		}

		x, y := left+ml, top+mt
		if !hasL && hasR {
			x = pw - right - cw - mr
		}
		if !hasT && hasB {
			y = ph - bottom - ch - mb
		}
		c.X, c.Y = bw+x, bw+y
		l.arrange(c, cw, ch)
	}
}
