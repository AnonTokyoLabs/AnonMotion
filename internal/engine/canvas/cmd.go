package canvas

import (
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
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

// TextCmd holds cold parameters for CmdText.
type TextCmd struct {
	Text       string
	FontFamily string
	X0, Y0     float32
	FontSize   float32
	FontWeight int
	Italic     bool
	Align      hk.TextAlign
	StrokeW    float32
	StrokeCol  hk.Color
	ShadowX    float32
	ShadowY    float32
	ShadowBlur float32
	ShadowCol  hk.Color
	HasShadow  bool
	HasStroke  bool
}

func (t *TextCmd) baseSpan(col hk.Color) hk.Span {
	return hk.Span{
		Text: t.Text,
		Style: hk.TextStyle{
			Family: t.FontFamily,
			Size:   t.FontSize,
			Weight: t.FontWeight,
			Italic: t.Italic,
			Color:  col,
		},
	}
}

// ShadowCmd holds cold parameters for CmdShadow (spread is rare).
type ShadowCmd struct {
	Rect   geom.Rect
	Radius float32
	X0, Y0 float32
	Blur   float32
	Spread float32
}

// DrawCmd is a compact pure-Go GPU draw command recorded during JS build
// and replayed lock-free on the Painter thread. Hot primitives (lines, rects,
// 2D affine transforms, clips, image regions) store parameters inline in F
// with zero extra heap allocations; cold payloads live in Payload.
type DrawCmd struct {
	F       [8]float32
	Color   hk.Color
	Payload any
	Kind    CmdKind
	Flags   uint8
}

func MakeFillRect(r geom.Rect, col hk.Color, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdFillRect, F: [8]float32{r.X, r.Y, r.W, r.H, radius}, Color: col}
}

func MakeStrokeRect(r geom.Rect, col hk.Color, width, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdStrokeRect, F: [8]float32{r.X, r.Y, r.W, r.H, radius, width}, Color: col}
}

func MakeFillGradRect(r geom.Rect, g hk.LinearGradient, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdFillGradRect, F: [8]float32{r.X, r.Y, r.W, r.H, radius}, Payload: &g}
}

func MakeFillRadialRect(r geom.Rect, g hk.RadialGradient, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdFillRadialRect, F: [8]float32{r.X, r.Y, r.W, r.H, radius}, Payload: &g}
}

func MakeFillConicRect(r geom.Rect, g hk.ConicGradient, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdFillConicRect, F: [8]float32{r.X, r.Y, r.W, r.H, radius}, Payload: &g}
}

func MakeShadow(r geom.Rect, radius, x0, y0, blur, spread float32, col hk.Color) DrawCmd {
	if spread == 0 {
		return DrawCmd{Kind: CmdShadow, F: [8]float32{r.X, r.Y, r.W, r.H, radius, x0, y0, blur}, Color: col}
	}
	return DrawCmd{
		Kind:    CmdShadow,
		Color:   col,
		Payload: &ShadowCmd{Rect: r, Radius: radius, X0: x0, Y0: y0, Blur: blur, Spread: spread},
	}
}

func MakeLine(x0, y0, x1, y1, width float32, col hk.Color) DrawCmd {
	return DrawCmd{Kind: CmdLine, F: [8]float32{x0, y0, x1, y1, width}, Color: col}
}

func MakePolyline(pts [][2]float32, width float32, col hk.Color) DrawCmd {
	return DrawCmd{Kind: CmdPolyline, F: [8]float32{width}, Color: col, Payload: pts}
}

func MakeFillPath(p *hk.Path, col hk.Color) DrawCmd {
	return DrawCmd{Kind: CmdFillPath, Color: col, Payload: p}
}

func MakeStrokePath(p *hk.Path, width float32, col hk.Color) DrawCmd {
	return DrawCmd{Kind: CmdStrokePath, F: [8]float32{width}, Color: col, Payload: p}
}

func MakeText(t *TextCmd, col hk.Color) DrawCmd {
	return DrawCmd{Kind: CmdText, Color: col, Payload: t}
}

func MakeImage(bmp *hk.Bitmap, r geom.Rect, fit hk.Fit) DrawCmd {
	return DrawCmd{Kind: CmdImage, F: [8]float32{r.X, r.Y, r.W, r.H}, Flags: uint8(fit), Payload: bmp}
}

func MakeImageRegion(bmp *hk.Bitmap, src, dst geom.Rect, tint hk.Color) DrawCmd {
	return DrawCmd{
		Kind:    CmdImageRegion,
		F:       [8]float32{dst.X, dst.Y, dst.W, dst.H, src.X, src.Y, src.W, src.H},
		Color:   tint,
		Payload: bmp,
	}
}

func MakePushTransform(m geom.Matrix, ox, oy float32) DrawCmd {
	if ox != 0 || oy != 0 {
		m = m.Around(ox, oy)
	}
	if !m.Behind && m.G == 0 && m.H == 0 {
		return DrawCmd{Kind: CmdPushTransform, F: [8]float32{m.A, m.B, m.C, m.D, m.X, m.Y}}
	}
	return DrawCmd{Kind: CmdPushTransform, Payload: &m}
}

func MakePushClip(r geom.Rect, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdPushClip, F: [8]float32{r.X, r.Y, r.W, r.H, radius}}
}

func MakePushClipMat(m geom.Matrix, r geom.Rect, radius float32) DrawCmd {
	return DrawCmd{Kind: CmdPushClipMat, F: [8]float32{r.X, r.Y, r.W, r.H, radius}, Payload: &m}
}

func MakePushClipPath(p *hk.Path) DrawCmd {
	return DrawCmd{Kind: CmdPushClipPath, Payload: p}
}

func MakeTriBatch(b *TriBatch) DrawCmd {
	return DrawCmd{Kind: CmdTriBatch, Payload: b}
}

func MakeTriGradBatch(b *TriGradBatch) DrawCmd {
	return DrawCmd{Kind: CmdTriGradBatch, Payload: b}
}

func MakeRadialCircleBatch(b *RadialCircleBatch) DrawCmd {
	return DrawCmd{Kind: CmdRadialCircleBatch, Payload: b}
}

func (c DrawCmd) TransformMatrix() geom.Matrix {
	if pm, ok := c.Payload.(*geom.Matrix); ok && pm != nil {
		return *pm
	}
	return geom.Matrix{A: c.F[0], B: c.F[1], C: c.F[2], D: c.F[3], X: c.F[4], Y: c.F[5]}
}

func (c DrawCmd) TextCmd() *TextCmd {
	t, _ := c.Payload.(*TextCmd)
	return t
}

func (c DrawCmd) TriBatch() *TriBatch {
	b, _ := c.Payload.(*TriBatch)
	return b
}

func (c DrawCmd) RadialCircleBatch() *RadialCircleBatch {
	b, _ := c.Payload.(*RadialCircleBatch)
	return b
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
func Replay(p *hk.Painter, box geom.Rect, cmds []DrawCmd, strokeCache *TextStrokeCache) {
	if box.X == 0 && box.Y == 0 {
		replaySlice(p, box, cmds, 0, strokeCache)
		return
	}
	p.Transform(geom.Translation(box.X, box.Y), func() {
		replaySlice(p, box, cmds, 0, strokeCache)
	})
}

func replaySlice(p *hk.Painter, box geom.Rect, cmds []DrawCmd, idx int, strokeCache *TextStrokeCache) int {
	for idx < len(cmds) {
		c := cmds[idx]
		idx++
		switch c.Kind {
		case CmdPopTransform, CmdPopClip:
			return idx
		case CmdPushTransform:
			p.Transform(c.TransformMatrix(), func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClip:
			p.Clip(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, c.F[4], func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClipMat:
			p.ClipTransformed(*c.Payload.(*geom.Matrix), geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, c.F[4], func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdPushClipPath:
			p.ClipPath(c.Payload.(*hk.Path), func() { idx = replaySlice(p, box, cmds, idx, strokeCache) })
		case CmdFillRect:
			r := geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}
			if r.W < 0 && r.H < 0 {
				r = geom.Rect{W: box.W, H: box.H}
			}
			p.Fill(r, c.Color, c.F[4])
		case CmdStrokeRect:
			p.Border(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, c.Color, c.F[5], c.F[4])
		case CmdFillGradRect:
			p.FillGradient(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, *c.Payload.(*hk.LinearGradient), c.F[4])
		case CmdFillRadialRect:
			p.FillGradient(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, *c.Payload.(*hk.RadialGradient), c.F[4])
		case CmdFillConicRect:
			p.FillGradient(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, *c.Payload.(*hk.ConicGradient), c.F[4])
		case CmdShadow:
			if sh, ok := c.Payload.(*ShadowCmd); ok {
				p.Shadow(sh.Rect, sh.Radius, sh.X0, sh.Y0, sh.Blur, sh.Spread, c.Color)
			} else {
				p.Shadow(geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, c.F[4], c.F[5], c.F[6], c.F[7], 0, c.Color)
			}
		case CmdLine:
			if c.F[0] == c.F[2] || c.F[1] == c.F[3] {
				p.Line(c.F[0], c.F[1], c.F[2], c.F[3], c.F[4], c.Color)
			} else {
				pts := [2][2]float32{{c.F[0], c.F[1]}, {c.F[2], c.F[3]}}
				p.StrokePolyline(pts[:], c.F[4], c.Color)
			}
		case CmdImage:
			p.Image(c.Payload.(*hk.Bitmap), geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]}, hk.Fit(c.Flags))
		case CmdImageRegion:
			p.ImageRegion(
				c.Payload.(*hk.Bitmap),
				geom.Rect{X: c.F[4], Y: c.F[5], W: c.F[6], H: c.F[7]},
				geom.Rect{X: c.F[0], Y: c.F[1], W: c.F[2], H: c.F[3]},
				hk.ImageOptions{Tint: c.Color},
			)
		case CmdPolyline:
			p.StrokePolyline(c.Payload.([][2]float32), c.F[0], c.Color)
		case CmdFillPath:
			p.FillPath(c.Payload.(*hk.Path), c.Color)
		case CmdStrokePath:
			p.StrokePath(c.Payload.(*hk.Path), c.F[0], c.Color)
		case CmdTriBatch:
			if b, ok := c.Payload.(*TriBatch); ok && b != nil {
				b.Draw(p)
			}
		case CmdTriGradBatch:
			if b, ok := c.Payload.(*TriGradBatch); ok && b != nil {
				b.Draw(p)
			}
		case CmdRadialCircleBatch:
			if b, ok := c.Payload.(*RadialCircleBatch); ok && b != nil {
				b.Draw(p)
			}
		case CmdText:
			t := c.Payload.(*TextCmd)
			if t.HasStroke && t.StrokeW > 0 && DrawGPUTextStroke(p, strokeCache, t, c.Color) {
				continue
			}
			span := t.baseSpan(c.Color)
			layout := p.ShapeRichText([]hk.Span{span}, hk.TextStyle{}, hk.TextShape{Width: 10000})
			tx := alignOffsetX(t.X0, layout.Width(), t.Align)
			if t.HasShadow {
				p.TextShadow(layout, tx, t.Y0, t.ShadowX, t.ShadowY, t.ShadowBlur, c.Color, t.ShadowCol)
			}
			if t.HasStroke {
				p.TextStroke(layout, tx, t.Y0, t.StrokeW, c.Color, t.StrokeCol)
			}
			p.Text(layout, tx, t.Y0, c.Color)
		}
	}
	return idx
}
