package canvas

import (
	hk "github.com/AnonTokyoLabs/haruhikage"
)

type CmdKind uint8

const (
	CmdFillRect CmdKind = iota
	CmdStrokeRect
	CmdFillGradRect
	CmdFillRadialRect
	CmdFillConicRect
	CmdShadow
	CmdLine
	CmdPolyline
	CmdFillPath
	CmdStrokePath
	CmdFillPathGrad
	CmdFillPathRadial
	CmdFillPathConic
	CmdStrokePathGrad
	CmdStrokePathConic
	CmdText
	CmdImage
	CmdImageRegion
	CmdPushTransform
	CmdPopTransform
	CmdPushClip
	CmdPushClipMat
	CmdPushClipPath
	CmdPopClip
	CmdTriBatch
	CmdTriGradBatch
	CmdRadialCircleBatch
)

// DrawCmd is an immutable pure-Go GPU draw command recorded during JS build
// and replayed lock-free on the MyGo GPU Painter thread.
type DrawCmd struct {
	Kind       CmdKind
	Rect       hk.Rect
	Radius     float32
	Color      hk.Color
	Width      float32
	X0, Y0     float32
	X1, Y1     float32
	Blur       float32
	Spread     float32
	LinGrad    hk.LinearGradient
	RadGrad    hk.RadialGradient
	ConicGrad  hk.ConicGradient
	Points     [][2]float32
	Path       *hk.Path
	Text       string
	FontSize   float32
	FontWeight int
	Italic     bool
	FontFamily string
	Align      hk.TextAlign
	StrokeW    float32
	StrokeCol  hk.Color
	ShadowX    float32
	ShadowY    float32
	ShadowBlur float32
	ShadowCol  hk.Color
	HasShadow  bool
	HasStroke  bool
	Transform  hk.Matrix
	OX, OY     float32
	Bmp        *hk.Bitmap
	Fit        hk.Fit
	Tris          *TriBatch
	TriGrads      *TriGradBatch
	RadialCircles *RadialCircleBatch
}

func (c DrawCmd) baseSpan() hk.Span {
	return hk.Span{
		Text: c.Text,
		Style: hk.TextStyle{
			Family: c.FontFamily,
			Size:   c.FontSize,
			Weight: c.FontWeight,
			Italic: c.Italic,
			Color:  c.Color,
		},
	}
}

func alignOffsetX(x, tw float32, align hk.TextAlign) float32 {
	if align == hk.AlignCenter {
		return x - tw/2
	}
	if align == hk.AlignEnd {
		return x - tw
	}
	return x
}

// Replay replays a recorded slice of DrawCmds onto p inside box.
func Replay(p *hk.Painter, box hk.Rect, cmds []DrawCmd, strokeCache *TextStrokeCache) {
	p.Transform(hk.Translation(box.X, box.Y).Around(0, 0), func() {
		replaySlice(p, box, cmds, 0, strokeCache)
	})
}

func replaySlice(p *hk.Painter, box hk.Rect, cmds []DrawCmd, idx int, strokeCache *TextStrokeCache) int {
	for idx < len(cmds) {
		c := cmds[idx]
		idx++
		switch c.Kind {
		case CmdPopTransform, CmdPopClip:
			return idx
		case CmdPushTransform:
			p.Transform(c.Transform.Around(c.OX, c.OY), func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClip:
			p.Clip(c.Rect, c.Radius, func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClipMat:
			p.ClipTransformed(c.Transform, c.Rect, c.Radius, func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClipPath:
			p.ClipPath(c.Path, func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdFillRect:
			r := c.Rect
			if r.W < 0 && r.H < 0 {
				r = hk.Rect{W: box.W, H: box.H}
			}
			p.Fill(r, c.Color, c.Radius)
		case CmdStrokeRect:
			p.Border(c.Rect, c.Color, c.Width, c.Radius)
		case CmdFillGradRect:
			p.FillGradient(c.Rect, c.LinGrad, c.Radius)
		case CmdFillRadialRect:
			p.FillRadialGradient(c.Rect, c.RadGrad, c.Radius)
		case CmdFillConicRect:
			p.FillConicGradient(c.Rect, c.ConicGrad, c.Radius)
		case CmdShadow:
			p.Shadow(c.Rect, c.Radius, c.X0, c.Y0, c.Blur, c.Spread, c.Color)
		case CmdLine:
			if c.X0 == c.X1 || c.Y0 == c.Y1 {
				p.Line(c.X0, c.Y0, c.X1, c.Y1, c.Width, c.Color)
			} else {
				p.StrokePolyline([][2]float32{{c.X0, c.Y0}, {c.X1, c.Y1}}, c.Width, c.Color)
			}
		case CmdImage:
			p.Image(c.Bmp, c.Rect, c.Fit)
		case CmdImageRegion:
			p.ImageRegion(c.Bmp, hk.Rect{X: c.X0, Y: c.Y0, W: c.X1, H: c.Y1}, c.Rect, hk.ImageOptions{Tint: c.Color})
		case CmdPolyline:
			p.StrokePolyline(c.Points, c.Width, c.Color)
		case CmdFillPath:
			p.FillPath(c.Path, c.Color)
		case CmdFillPathGrad:
			p.FillPathGradient(c.Path, c.LinGrad)
		case CmdFillPathRadial:
			b := c.Path.Bounds()
			p.ClipPath(c.Path, func() { p.FillRadialGradient(b, c.RadGrad, 0) })
		case CmdFillPathConic:
			p.FillPathConicGradient(c.Path, c.ConicGrad)
		case CmdStrokePath:
			p.StrokePath(c.Path, c.Width, c.Color)
		case CmdStrokePathGrad:
			p.StrokePathGradient(c.Path, c.Width, c.LinGrad)
		case CmdStrokePathConic:
			p.StrokePathConicGradient(c.Path, c.Width, c.ConicGrad)
		case CmdTriBatch:
			if c.Tris != nil {
				c.Tris.Draw(p)
			}
		case CmdTriGradBatch:
			if c.TriGrads != nil {
				c.TriGrads.Draw(p)
			}
		case CmdRadialCircleBatch:
			if c.RadialCircles != nil {
				c.RadialCircles.Draw(p)
			}
		case CmdText:
			if c.HasStroke && c.StrokeW > 0 && DrawGPUTextStroke(p, strokeCache, c) {
				continue
			}
			span := c.baseSpan()
			layout := p.ShapeRichText([]hk.Span{span}, hk.TextStyle{}, hk.TextShape{Width: 10000})
			tx := alignOffsetX(c.X0, layout.Width(), c.Align)
			if c.HasShadow {
				p.TextShadow(layout, tx, c.Y0, c.ShadowX, c.ShadowY, c.ShadowBlur, c.Color, c.ShadowCol)
			}
			if c.HasStroke {
				p.TextStroke(layout, tx, c.Y0, c.StrokeW, c.Color, c.StrokeCol)
			}
			p.Text(layout, tx, c.Y0, c.Color)
		}
	}
	return idx
}
