package ui_test

import (
	"context"
	"image"
	"math"
	"testing"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/ui"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

func assertNear(t *testing.T, label string, got, want float32) {
	t.Helper()
	if math.Abs(float64(got-want)) > 0.5 {
		t.Errorf("%s: got %.2f, want %.2f", label, got, want)
	}
}

func runLayout(t *testing.T, root *ui.Element, w, h int) *image.RGBA {
	t.Helper()
	theme := ui.ThemeFor(true)
	var out *image.RGBA
	comp := hk.Composition{
		Width: w, Height: h, FPS: 30, Frames: 1,
		Background: theme.Background,
		Draw: func(p *hk.Painter, f hk.Frame) {
			ui.Layout(root, p, theme, float32(w), float32(h))
			ui.Paint(p, root, theme, nil, f.Time(), true)
		},
	}
	if err := hk.Frames(context.Background(), comp, hk.Options{Renderer: hk.CPU}, func(_ int, img *image.RGBA) error {
		out = img
		return nil
	}); err != nil {
		t.Fatalf("hk.Frames failed: %v", err)
	}
	return out
}

func TestFlexRowGrowJustifyAndAlign(t *testing.T) {
	root := ui.Row()
	root.Style.Gap = 10
	root.Style.SetPadding([]float32{20})
	root.Style.Align = ui.AlignCenter

	left := ui.Box()
	left.Style.Width = ui.Px(100)
	left.Style.Height = ui.Px(40)

	spacer := ui.Spacer()

	right := ui.Box()
	right.Style.Width = ui.Px(80)
	right.Style.Height = ui.Px(60)

	root.Add(left)
	root.Add(spacer)
	root.Add(right)

	runLayout(t, root, 400, 200)

	// Inner width = 400 - 40 = 360; gaps = 20; spacer = 360 - 100 - 80 - 20 = 160
	assertNear(t, "left.X", left.X, 20)
	assertNear(t, "left.W", left.W, 100)
	assertNear(t, "left.Y", left.Y, 80) // 20 + (160-40)/2
	assertNear(t, "spacer.X", spacer.X, 130)
	assertNear(t, "spacer.W", spacer.W, 160)
	assertNear(t, "right.X", right.X, 300)
	assertNear(t, "right.W", right.W, 80)
	assertNear(t, "right.Y", right.Y, 70) // 20 + (160-60)/2
}

func TestFlexWrapAndReverse(t *testing.T) {
	root := ui.Box()
	root.Style.FlexDirection = ui.FlexRow
	root.Style.FlexWrap = ui.WrapNormal
	root.Style.Gap = 10

	var boxes []*ui.Element
	for range 3 {
		b := ui.Box()
		b.Style.Width = ui.Px(120)
		b.Style.Height = ui.Px(40)
		root.Add(b)
		boxes = append(boxes, b)
	}

	runLayout(t, root, 260, 200)

	// First two fit on line 1 (120 + 10 + 120 = 250 <= 260), third wraps to line 2
	assertNear(t, "box0.X", boxes[0].X, 0)
	assertNear(t, "box0.Y", boxes[0].Y, 0)
	assertNear(t, "box1.X", boxes[1].X, 130)
	assertNear(t, "box1.Y", boxes[1].Y, 0)
	assertNear(t, "box2.X", boxes[2].X, 0)
	if boxes[2].Y <= boxes[0].Y+40 {
		t.Fatalf("expected box2 to wrap below line 1, got Y=%.2f", boxes[2].Y)
	}
}

func TestLayerAndAbsolutePositioning(t *testing.T) {
	root := ui.Box()
	layer := ui.Layer()
	root.Add(layer)

	pinned := ui.Box()
	pinned.Style.Absolute = true
	pinned.Style.Right = ui.Px(15)
	pinned.Style.Bottom = ui.Px(25)
	pinned.Style.Width = ui.Px(50)
	pinned.Style.Height = ui.Px(30)
	layer.Add(pinned)

	runLayout(t, root, 300, 200)

	assertNear(t, "layer.W", layer.W, 300)
	assertNear(t, "layer.H", layer.H, 200)
	assertNear(t, "pinned.X", pinned.X, 235) // 300 - 15 - 50
	assertNear(t, "pinned.Y", pinned.Y, 145) // 200 - 25 - 30
}

func TestPrimitivesAndAnimStoreRender(t *testing.T) {
	theme := ui.ThemeFor(true)
	anim := ui.NewAnimStore()

	comp := hk.Composition{
		Width: 480, Height: 240, FPS: 30, Frames: 6,
		Background: theme.Background,
		Draw: func(p *hk.Painter, f hk.Frame) {
			root := ui.Column()
			root.Style.Width = ui.Fill()
			root.Style.Height = ui.Fill()
			root.Style.Gap = 12
			root.Style.SetPadding([]float32{20})

			title := ui.Text("Hello")
			if f.Index() >= 2 {
				title.Text = "World!"
			}
			title.Key = "title"
			title.Style.FontSize = 24
			title.ContentTransition = &ui.ContentTransitionOptions{
				Morph:     true,
				Animation: ui.AnimationOptions{Duration: 200 * time.Millisecond},
			}
			root.Add(title)

			card := ui.Row()
			card.Style.Gap = 10
			card.Style.SetPadding([]float32{12, 16})
			card.Style.Background = theme.Surface
			card.Style.SetBorderRadius([]float32{12})
			card.Style.BorderWidth = 1
			card.Style.BorderColor = theme.Border

			pill := ui.Box()
			pill.Style.SetPadding([]float32{4, 10})
			pill.Style.SetBorderRadius([]float32{999})
			pill.Style.Background = theme.Accent
			pillTxt := ui.Text("GPU")
			pillTxt.Style.TextColor = theme.AccentText
			pill.Add(pillTxt)
			card.Add(pill)
			card.Add(ui.Text("Pure layout primitives"))
			root.Add(card)

			bar := ui.Box()
			bar.Style.Height = ui.Px(8)
			bar.Style.Width = ui.Px(260)
			bar.Style.SetBorderRadius([]float32{4})
			bar.Style.Background = theme.Accent
			root.Add(bar)

			ui.Layout(root, p, theme, 480, 240)
			if f.Index() < 3 {
				ui.StepAnimations(p, root, theme, anim, f.Time())
			} else {
				ui.Paint(p, root, theme, anim, f.Time(), true)
			}
			anim.LastFrame = f.Index()
		},
	}

	var frame3 *image.RGBA
	if err := hk.Frames(context.Background(), comp, hk.Options{Renderer: hk.CPU, Workers: 1}, func(idx int, img *image.RGBA) error {
		if idx == 3 {
			frame3 = img
		}
		return nil
	}); err != nil {
		t.Fatalf("primitive render failed: %v", err)
	}
	if frame3 == nil {
		t.Fatal("missing rendered frame 3")
	}
	// Verify non-uniform output (primitives & morphed text painted onto background)
	nonBG := 0
	bg := theme.Background.SRGB()
	for y := range 240 {
		for x := range 480 {
			c := frame3.RGBAAt(x, y)
			if c.R != bg.R || c.G != bg.G || c.B != bg.B {
				nonBG++
			}
		}
	}
	if nonBG < 1000 {
		t.Fatalf("expected primitives to paint pixels, only %d non-background pixels", nonBG)
	}
	if !anim.IsTransitioning("title", 3*time.Second/30) {
		t.Fatal("expected title ContentTransition to still be transitioning at frame 3")
	}
	anim.Reset()
	if anim.LastFrame != -1 {
		t.Fatalf("expected LastFrame=-1 after Reset, got %d", anim.LastFrame)
	}
}
