package player

import (
	"fmt"
	"math"
	"time"

	"github.com/egoist/mygo/ui"
)

func pickLabel(cond bool, on, off string) string {
	if cond {
		return on
	}
	return off
}

func (p *Player) toggleFullscreen(cur bool) {
	if cur {
		p.ExitFullscreen()
	} else {
		p.RequestFullscreen()
	}
}

// View renders the interactive Player component directly inside any MyGo ui.Context.
func (p *Player) View(c *ui.Context) ui.Element {
	p.stepClock(c)

	t := c.Theme()
	s := p.snapshot()

	root := ui.Column(c).Fill().Radius(t.Radius).Clip().
		Background(ui.Hex("#020617")).Border(1, t.Border).Focusable()

	shortcut := func(mod ui.Modifiers, key ui.Key) bool {
		return root.Shortcut(mod, key) || c.Shortcut(mod, key)
	}
	if p.spaceKeyEnabled() && (root.Shortcut(0, ui.KeySpace) || (s.opts.Controls && c.Shortcut(0, ui.KeySpace))) {
		p.Toggle()
	}
	if s.opts.Controls {
		switch {
		case shortcut(ui.Shift, ui.KeyLeft):
			p.Pause()
			p.SeekTo(max(s.curFrame-10, s.lo))
		case shortcut(ui.Shift, ui.KeyRight):
			p.Pause()
			p.SeekTo(min(s.curFrame+10, s.hi))
		case shortcut(0, ui.KeyLeft):
			p.Pause()
			p.SeekTo(max(s.curFrame-1, s.lo))
		case shortcut(0, ui.KeyRight):
			p.Pause()
			p.SeekTo(min(s.curFrame+1, s.hi))
		case shortcut(0, ui.KeyHome):
			p.SeekTo(s.lo)
		case shortcut(0, ui.KeyEnd):
			p.SeekTo(s.hi)
		case shortcut(0, ui.KeyM):
			p.ToggleMute()
		case shortcut(0, ui.KeyL):
			p.SetLoop(!s.loop)
		case p.allowFullscreen() && shortcut(0, ui.KeyF):
			p.toggleFullscreen(s.fullscreen)
		}
	}

	root.Children(func() {
		stage := ui.Box(c).Grow(1).FillWidth().Clip().Background(ui.Hex("#020617"))
		if p.clickToPlay() {
			stage.Cursor(ui.CursorPointer)
		}

		stageW, stageH := s.stageW, s.stageH
		if b := stage.Bounds(); b.W > 1 && b.H > 1 {
			stageW, stageH = b.W, b.H
			p.mu.Lock()
			p.stageW, p.stageH, p.stageMeasured = stageW, stageH, true
			p.mu.Unlock()
		} else {
			if stageW <= 1 || stageH <= 1 {
				stageW, stageH = 640, 360
			}
			if !s.stageMeasured {
				c.After(time.Millisecond)
			}
		}

		if p.clickToPlay() && stage.Clicked() {
			p.Toggle()
		}
		if s.opts.DoubleClickToFullscreen && p.allowFullscreen() && stage.DoubleClicked() {
			p.toggleFullscreen(s.fullscreen)
		}

		stage.Children(func() {
			if s.eng == nil {
				if s.opts.RenderLoading != nil {
					s.opts.RenderLoading(c)
				} else {
					ui.Column(c).Fill().AlignItems(ui.Center).Justify(ui.Center).Gap(t.Space(2)).Children(func() {
						ui.Text(c, "Loading composition...").TextColor(t.TextMuted)
					})
				}
				return
			}

			spec := s.eng.Spec()
			compScale := spec.Scale
			if compScale <= 0 {
				compScale = 1
			}
			dipW, dipH := max(float32(spec.Width)/compScale, 1), max(float32(spec.Height)/compScale, 1)
			fit := min(stageW/dipW, stageH/dipH)
			if fit <= 0 {
				fit = 1
			}

			canvasBox := ui.Box(c).
				Absolute().Left((stageW-dipW)*0.5).Top((stageH-dipH)*0.5).Size(dipW, dipH).
				Clip().TransformOrigin(0.5, 0.5).Scale(fit, fit)
			if !spec.Transparent {
				bg := spec.Background
				if bg == (ui.Color{}) {
					if spec.Dark {
						bg = ui.Hex("#09090b")
					} else {
						bg = ui.RGB(255, 255, 255)
					}
				}
				canvasBox.Background(bg)
			}

			var renderErr error
			canvasBox.Children(func() { renderErr = s.eng.RenderFrame(c, s.curFrame) })
			if renderErr != nil {
				p.recordRenderErr(renderErr)
				if s.opts.ErrorFallback != nil {
					ui.Box(c).Absolute().Top(0).Right(0).Bottom(0).Left(0).Children(func() { s.opts.ErrorFallback(c, renderErr) })
				} else {
					ui.Column(c).Absolute().Top(0).Right(0).Bottom(0).Left(0).
						AlignItems(ui.Center).Justify(ui.Center).Padding(t.Space(4)).
						Background(ui.RGBA(15, 23, 42, 0.88)).
						Children(func() {
							ui.Box(c).Padding(t.Space(3), t.Space(4)).Radius(t.Radius).
								Background(ui.RGBA(239, 68, 68, 0.16)).Border(1, ui.RGBA(239, 68, 68, 0.5)).
								Children(func() { ui.Text(c, renderErr.Error()).TextColor(ui.Hex("#fca5a5")) })
						})
				}
			}

			showPoster := (s.unplayed && s.opts.ShowPosterWhenUnplayed) ||
				(!s.playing && !s.unplayed && !s.ended && s.opts.ShowPosterWhenPaused) ||
				(s.ended && s.opts.ShowPosterWhenEnded)
			if showPoster && renderErr == nil {
				ui.Box(c).Absolute().Top(0).Right(0).Bottom(0).Left(0).Children(func() {
					if s.opts.RenderPoster != nil {
						s.opts.RenderPoster(c, s.curFrame)
					} else {
						ui.Column(c).Fill().AlignItems(ui.Center).Justify(ui.Center).
							Background(ui.RGBA(2, 6, 23, 0.32)).
							Children(func() {
								if ui.PrimaryButton(c, "Play").Clicked() {
									p.Play()
								}
							})
					}
				})
			}
		})

		showControls := s.opts.Controls
		if showControls && s.opts.AutoHideControls && s.playing {
			showControls = root.Hovered() || root.FocusWithin()
		}
		if showControls && s.eng != nil {
			p.renderControlBar(c, s)
		}
	})

	return root
}

func (p *Player) renderControlBar(c *ui.Context, s viewSnapshot) {
	t := c.Theme()
	totalFrames := s.eng.Spec().Frames
	maxIdx := max(totalFrames-1, 1)

	ui.Column(c).FillWidth().Padding(t.Space(2), t.Space(3)).Gap(t.Space(1.5)).
		Background(t.Surface).
		Children(func() {
			if s.hasInOut && totalFrames > 1 {
				inFrac, outFrac, playFrac := float32(s.lo)/float32(maxIdx), float32(s.hi)/float32(maxIdx), float32(s.curFrame)/float32(maxIdx)
				ui.Box(c).FillWidth().Height(6).Radius(3).Background(t.Border).Draw(func(pt *ui.Painter, rect ui.Rect) {
					x0 := rect.X + rect.W*inFrac
					pt.Fill(ui.Rect{X: x0, Y: rect.Y, W: max(rect.X+rect.W*outFrac-x0, 2), H: rect.H}, ui.RGBA(56, 189, 248, 0.35), 3)
					pt.Fill(ui.Rect{X: max(rect.X+rect.W*playFrac-2, rect.X), Y: rect.Y, W: 4, H: rect.H}, t.Accent, 2)
				})
			}

			sliderVal := float64(s.curFrame)
			if ui.Slider(c, &sliderVal, 0, float64(maxIdx)).FillWidth().Changed() {
				p.SeekTo(int(math.Round(sliderVal)))
			}

			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
				if ui.PrimaryButton(c, pickLabel(s.playing, "Pause", "Play")).Clicked() {
					p.Toggle()
				}
				if ui.Button(c, "-1f").Clicked() {
					p.Pause()
					p.SeekTo(max(s.curFrame-1, s.lo))
				}
				if ui.Button(c, "+1f").Clicked() {
					p.Pause()
					p.SeekTo(min(s.curFrame+1, s.hi))
				}

				ui.Text(c, fmt.Sprintf("%d / %d", s.curFrame, totalFrames)).TextColor(t.Text)
				ui.Text(c, fmt.Sprintf("(%s / %s)", formatTimecode(s.curFrame, s.fps), formatTimecode(totalFrames, s.fps))).TextColor(t.TextMuted)
				if s.hasInOut {
					ui.Badge(c, fmt.Sprintf("In %d · Out %d", s.lo, s.hi))
				}
				ui.Spacer(c)

				if p.opts.RenderCustomControls != nil {
					p.opts.RenderCustomControls(c, p)
				}

				rateSel := s.rateLabel
				if ui.Select(c, &rateSel, playbackRateOptions).Width(t.Rem(4.8)).Changed() {
					p.SetPlaybackRate(parseRateLabel(rateSel))
				}

				if p.showVolumeControls() {
					if ui.Button(c, pickLabel(s.muted || s.volume == 0, "Unmute", "Mute")).Clicked() {
						p.ToggleMute()
					}
					volVal := s.volume
					if s.muted {
						volVal = 0
					}
					if ui.Slider(c, &volVal, 0, 1).Width(t.Rem(5.5)).Changed() {
						p.SetVolume(volVal)
					}
				}

				ui.Text(c, "Loop").TextColor(t.TextMuted)
				loopVal := s.loop
				if ui.Switch(c, &loopVal).Changed() {
					p.SetLoop(loopVal)
				}

				if p.allowFullscreen() && ui.Button(c, pickLabel(s.fullscreen, "Exit", "Full")).Clicked() {
					p.toggleFullscreen(s.fullscreen)
				}
			})
		})
}

func (p *Player) recordRenderErr(err error) {
	if err == nil {
		return
	}
	p.mu.Lock()
	p.lastRenderErr = err
	shouldEmit := p.lastEmittedErr == nil || p.lastEmittedErr.Error() != err.Error()
	if shouldEmit {
		p.lastEmittedErr = err
	}
	ev := p.makeEventLocked(EventError)
	p.mu.Unlock()
	if shouldEmit {
		p.dispatch(ev)
	}
}
