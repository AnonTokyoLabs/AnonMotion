package canvas

import (
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
	// CmdKind identifies a recorded Canvas / Canvas 2D GPU draw command.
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
	Rect       ui.Rect
	Radius     float32
	Color      s.Color
	Width      float32
	X0, Y0     float32
	X1, Y1     float32
	Blur       float32
	Spread     float32
	LinGrad    ui.LinearGradient
	RadGrad    ui.RadialGradient
	ConicGrad  ui.ConicGradient
	Points     [][2]float32
	Path       *ui.Path
	Text       string
	FontSize   float32
	FontWeight int
	Italic     bool
	FontFamily string
	Align      s.Alignment
	StrokeW    float32
	StrokeCol  s.Color
	ShadowX    float32
	ShadowY    float32
	ShadowBlur float32
	ShadowCol  s.Color
	HasShadow  bool
	HasStroke  bool
	Transform  ui.Matrix
	OX, OY     float32
	Bmp        *ui.Bitmap
	Fit        ui.Fit
	Tris          *TriBatch
	TriGrads      *TriGradBatch
	RadialCircles *RadialCircleBatch
}

func (c DrawCmd) baseSpan() ui.Span {
	return ui.Span{Text: c.Text, Style: s.Of(s.Font(c.FontFamily), s.FontSize(c.FontSize), s.FontWeight(s.Weight(c.FontWeight)), s.Italic(c.Italic), s.TextColor(c.Color))}
}

func alignOffsetX(x, tw float32, align s.Alignment) float32 {
	if align == s.Center {
		return x - tw/2
	}
	if align == s.End {
		return x - tw
	}
	return x
}

// Replay replays a recorded slice of DrawCmds onto p inside box.
func Replay(p *ui.Painter, box ui.Rect, cmds []DrawCmd, strokeCache *TextStrokeCache) {
	p.Transform(ui.Translation(box.X, box.Y).Around(0, 0), func() {
		replaySlice(p, box, cmds, 0, strokeCache)
	})
}

func replaySlice(p *ui.Painter, box ui.Rect, cmds []DrawCmd, idx int, strokeCache *TextStrokeCache) int {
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
		case CmdPushClipPath:
			p.ClipPath(c.Path, func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdFillRect:
			r := c.Rect
			if r.W < 0 && r.H < 0 {
				r = ui.Rect{W: box.W, H: box.H}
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
			p.ImageRegion(c.Bmp, ui.Rect{X: c.X0, Y: c.Y0, W: c.X1, H: c.Y1}, c.Rect, ui.ImageOptions{Tint: c.Color})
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
			attrs := []s.Attr{s.Font(c.FontFamily), s.FontSize(c.FontSize), s.FontWeight(s.Weight(c.FontWeight)), s.Italic(c.Italic), s.TextColor(c.Color)}
			if c.HasStroke {
				attrs = append(attrs, ui.TextStroke(c.StrokeW, c.StrokeCol))
			}
			if c.HasShadow {
				attrs = append(attrs, ui.TextShadow(c.ShadowX, c.ShadowY, c.ShadowBlur, c.ShadowCol))
			}
			span := ui.Span{Text: c.Text, Style: s.Of(attrs...)}
			tx := c.X0
			if c.Align == s.Center || c.Align == s.End {
				tw := ui.ShapeRichText([]ui.Span{span}, s.Attr{}, 10000).Width
				tx = alignOffsetX(tx, tw, c.Align)
			}
			p.RichText(tx, c.Y0, 10000, span)
		}
	}
	return idx
}
