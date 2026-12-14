package player

import (
	"fmt"
	"math"

	"github.com/egoist/mygo/style"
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

// View renders the interactive Player component inside the current MyGo view.
func (p *Player) View() ui.Element {
	c := ui.Current()
	p.attachContext(c)
	ui.OnCleanup(func() { p.detachContext(c) })
	c.Post(func() { p.stepClock(c) })

	hovered := ui.NewSignal(false)
	initSnap := p.snapshot()

	root := ui.Column().Style(
		style.Width(style.Fill), style.Height(style.Fill),
		style.Radius(func() float32 { return c.Theme().Radius }),
		style.Overflow(style.Clip),
		style.Background(style.Hex("#020617")),
		style.BorderWidth(1), style.BorderColor(style.Palette.Border),
	).Focusable().OnHover(func(in bool) { hovered.Set(in) })

	if p.spaceKeyEnabled() {
		if initSnap.opts.Controls {
			ui.Shortcut(0, ui.KeySpace, func() { p.Toggle() })
		} else {
			root.OnShortcut(0, ui.KeySpace, func() { p.Toggle() })
		}
	}
	if initSnap.opts.Controls {
		ui.Shortcut(ui.Shift, ui.KeyLeft, func() {
			s := p.snapshot()
			p.Pause()
			p.SeekTo(max(s.curFrame-10, s.lo))
		})
		ui.Shortcut(ui.Shift, ui.KeyRight, func() {
			s := p.snapshot()
			p.Pause()
			p.SeekTo(min(s.curFrame+10, s.hi))
		})
		ui.Shortcut(0, ui.KeyLeft, func() {
			s := p.snapshot()
			p.Pause()
			p.SeekTo(max(s.curFrame-1, s.lo))
		})
		ui.Shortcut(0, ui.KeyRight, func() {
			s := p.snapshot()
			p.Pause()
			p.SeekTo(min(s.curFrame+1, s.hi))
		})
		ui.Shortcut(0, ui.KeyHome, func() {
			s := p.snapshot()
			p.SeekTo(s.lo)
		})
		ui.Shortcut(0, ui.KeyEnd, func() {
			s := p.snapshot()
			p.SeekTo(s.hi)
		})
		ui.Shortcut(0, ui.KeyM, func() { p.ToggleMute() })
		ui.Shortcut(0, ui.KeyL, func() { p.SetLoop(!p.GetLoop()) })
		if p.allowFullscreen() {
			ui.Shortcut(0, ui.KeyF, func() { p.toggleFullscreen(p.IsFullscreen()) })
		}
	}

	root.Children(func() {
		stageAttrs := []style.Attr{
			style.Grow(1), style.Width(style.Fill), style.Overflow(style.Clip),
			style.Background(style.Hex("#020617")),
		}
		if p.clickToPlay() {
			stageAttrs = append(stageAttrs, style.Cursor(style.CursorPointer))
		}
		stage := ui.Box().Style(stageAttrs...)
		if p.clickToPlay() {
			stage.OnClick(func() { p.Toggle() })
		}
		if initSnap.opts.DoubleClickToFullscreen && p.allowFullscreen() {
			stage.OnPointer(func(ev ui.PointerEvent) {
				if ev.Kind == ui.PointerPress && ev.Clicks == 2 {
					p.toggleFullscreen(p.IsFullscreen())
				}
			})
		}

		stage.Children(func() {
			ui.Dynamic(func() {
				_ = p.rev.Get()
				sz := stage.Size().Get()
				s := p.snapshot()
				stageW, stageH := s.stageW, s.stageH
				if sz.Width > 1 && sz.Height > 1 {
					stageW, stageH = sz.Width, sz.Height
					p.mu.Lock()
					p.stageW, p.stageH, p.stageMeasured = stageW, stageH, true
					p.mu.Unlock()
				} else if stageW <= 1 || stageH <= 1 {
					stageW, stageH = 640, 360
				}

				if s.eng == nil {
					if s.opts.RenderLoading != nil {
						s.opts.RenderLoading()
					} else {
						t := ui.Untrack(func() *ui.Theme { return c.Theme() })
						ui.Column().Style(style.Width(style.Fill), style.Height(style.Fill), style.Align(style.Center), style.Justify(style.Center), style.Gap(t.Space(2))).Children(func() {
							ui.Text("Loading composition...").Style(style.TextColor(style.Palette.TextMuted))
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

				boxAttrs := []style.Attr{
					style.Position(style.Absolute),
					style.Left(style.Offset((stageW - dipW) * 0.5)),
					style.Top(style.Offset((stageH - dipH) * 0.5)),
					style.Width(dipW), style.Height(dipH),
					style.Overflow(style.Clip),
					style.Origin(0.5, 0.5),
					style.Scale(fit),
				}
				if !spec.Transparent {
					var bg style.Color
					if spec.Background.IsSet() {
						bg = style.RGBA(spec.Background.R, spec.Background.G, spec.Background.B, float32(spec.Background.A)/255)
					} else if spec.Dark {
						bg = style.Hex("#09090b")
					} else {
						bg = style.RGB(255, 255, 255)
					}
					boxAttrs = append(boxAttrs, style.Background(bg))
				}
				canvasBox := ui.Box().Style(boxAttrs...)

				bmp, frameTexts, renderErr := p.renderStageFrame(s.eng, s.curFrame)
				canvasBox.Children(func() {
					if bmp != nil && renderErr == nil {
						ui.Image(bmp).Fit(ui.FillBox).Style(style.Width(style.Fill), style.Height(style.Fill))
					}
					if len(frameTexts) > 0 && renderErr == nil {
						ui.Box().Style(
							style.Position(style.Absolute), style.Width(0), style.Height(0),
							style.Overflow(style.Clip), style.Opacity(0),
						).Children(func() {
							for _, txt := range frameTexts {
								ui.Text(txt)
							}
						})
					}
				})
				if renderErr != nil {
					p.recordRenderErr(renderErr)
					if s.opts.ErrorFallback != nil {
						ui.Box().Style(style.Position(style.Absolute), style.Top(0), style.Right(0), style.Bottom(0), style.Left(0)).Children(func() { s.opts.ErrorFallback(renderErr) })
					} else {
						t := ui.Untrack(func() *ui.Theme { return c.Theme() })
						ui.Column().Style(style.Position(style.Absolute), style.Top(0), style.Right(0), style.Bottom(0), style.Left(0), style.Align(style.Center), style.Justify(style.Center), style.Padding(t.Space(4)), style.Background(style.RGBA(15, 23, 42, 0.88))).
							Children(func() {
								ui.Box().Style(style.Padding(t.Space(3), t.Space(4)), style.Radius(t.Radius), style.Background(style.RGBA(239, 68, 68, 0.16)), style.BorderWidth(1), style.BorderColor(style.RGBA(239, 68, 68, 0.5))).
									Children(func() { ui.Text(renderErr.Error()).Style(style.TextColor(style.Hex("#fca5a5"))) })
							})
					}
				}

				showPoster := (s.unplayed && s.opts.ShowPosterWhenUnplayed) ||
					(!s.playing && !s.unplayed && !s.ended && s.opts.ShowPosterWhenPaused) ||
					(s.ended && s.opts.ShowPosterWhenEnded)
				if showPoster && renderErr == nil {
					ui.Box().Style(style.Position(style.Absolute), style.Top(0), style.Right(0), style.Bottom(0), style.Left(0)).Children(func() {
						if s.opts.RenderPoster != nil {
							s.opts.RenderPoster(s.curFrame)
						} else {
							ui.Column().Style(style.Width(style.Fill), style.Height(style.Fill), style.Align(style.Center), style.Justify(style.Center), style.Background(style.RGBA(2, 6, 23, 0.32))).
								Children(func() {
									ui.PrimaryButton("Play").OnClick(func() { p.Play() })
								})
						}
					})
				}
			})
		})

		ui.Show(func() bool {
			_ = p.rev.Get()
			s := p.snapshot()
			if !s.opts.Controls || s.eng == nil {
				return false
			}
			if s.opts.AutoHideControls && s.playing {
				return hovered.Get() || root.FocusWithin()
			}
			return true
		}, func() {
			p.renderControlBar()
		})
	})

	return root
}

func (p *Player) renderControlBar() {
	c := ui.Current()
	initSnap := p.snapshot()

	sliderVal := ui.NewSignal(float64(initSnap.curFrame)).OwnedWrite()
	rateSel := ui.NewSignal(initSnap.rateLabel).OwnedWrite()
	initVol := initSnap.volume
	if initSnap.muted {
		initVol = 0
	}
	volVal := ui.NewSignal(initVol).OwnedWrite()
	loopVal := ui.NewSignal(initSnap.loop).OwnedWrite()

	var barBox ui.Element
	ui.Effect(func() {
		_ = p.rev.Get()
		s := p.snapshot()
		sliderVal.Set(float64(s.curFrame))
		rateSel.Set(s.rateLabel)
		v := s.volume
		if s.muted {
			v = 0
		}
		volVal.Set(v)
		loopVal.Set(s.loop)
		if barBox.Valid() {
			barBox.Repaint()
		}
	})

	ui.Column().Style(
		style.Width(style.Fill),
		style.Dynamic(func() style.Attr {
			t := c.Theme()
			return style.Of(style.Padding(t.Space(2), t.Space(3)), style.Gap(t.Space(1.5)))
		}),
		style.Background(style.Palette.Surface),
	).Children(func() {
		ui.Show(func() bool {
			_ = p.rev.Get()
			s := p.snapshot()
			return s.hasInOut && s.eng != nil && s.eng.Spec().Frames > 1
		}, func() {
			ui.Box().Ref(&barBox).Style(style.Width(style.Fill), style.Height(6), style.Radius(3), style.Background(style.Palette.Border)).Draw(func(pt *ui.Painter, rect ui.Rect) {
				s := p.snapshot()
				if s.eng == nil {
					return
				}
				maxIdx := max(s.eng.Spec().Frames-1, 1)
				inFrac, outFrac, playFrac := float32(s.lo)/float32(maxIdx), float32(s.hi)/float32(maxIdx), float32(s.curFrame)/float32(maxIdx)
				x0 := rect.X + rect.W*inFrac
				pt.Fill(ui.Rect{X: x0, Y: rect.Y, W: max(rect.X+rect.W*outFrac-x0, 2), H: rect.H}, style.RGBA(56, 189, 248, 0.35), 3)
				pt.Fill(ui.Rect{X: max(rect.X+rect.W*playFrac-2, rect.X), Y: rect.Y, W: 4, H: rect.H}, style.Palette.Accent, 2)
			})
		})

		maxFrame := ui.NewMemo(func() int {
			_ = p.rev.Get()
			if eng := p.Engine(); eng != nil {
				return max(eng.Spec().Frames-1, 1)
			}
			return 1
		})
		ui.DynamicOn(maxFrame.Get, func(maxIdx int) {
			ui.Slider(sliderVal, 0, float64(maxIdx)).OnChange(func() {
				p.SeekTo(int(math.Round(sliderVal.Peek())))
			}).Style(style.Width(style.Fill))
		})

		ui.Row().Style(
			style.Width(style.Fill), style.Align(style.Center),
			style.Gap(func() float32 { return c.Theme().Space(2) }),
		).Children(func() {
			ui.PrimaryButton(func() string {
				_ = p.rev.Get()
				return pickLabel(p.IsPlaying(), "Pause", "Play")
			}).OnClick(func() { p.Toggle() })
			ui.Button("-1f").OnClick(func() {
				s := p.snapshot()
				p.Pause()
				p.SeekTo(max(s.curFrame-1, s.lo))
			})
			ui.Button("+1f").OnClick(func() {
				s := p.snapshot()
				p.Pause()
				p.SeekTo(min(s.curFrame+1, s.hi))
			})

			ui.Text(func() string {
				_ = p.rev.Get()
				s := p.snapshot()
				if s.eng == nil {
					return "0 / 0"
				}
				return fmt.Sprintf("%d / %d", s.curFrame, s.eng.Spec().Frames)
			}).Style(style.TextColor(style.Palette.Text))
			ui.Text(func() string {
				_ = p.rev.Get()
				s := p.snapshot()
				if s.eng == nil {
					return ""
				}
				return fmt.Sprintf("(%s / %s)", formatTimecode(s.curFrame, s.fps), formatTimecode(s.eng.Spec().Frames, s.fps))
			}).Style(style.TextColor(style.Palette.TextMuted))
			ui.Show(func() bool {
				_ = p.rev.Get()
				return p.snapshot().hasInOut
			}, func() {
				ui.Badge(func() string {
					_ = p.rev.Get()
					s := p.snapshot()
					return fmt.Sprintf("In %d · Out %d", s.lo, s.hi)
				})
			})
			ui.Spacer()

			if p.opts.RenderCustomControls != nil {
				p.opts.RenderCustomControls(p)
			}

			ui.Select(rateSel, playbackRateOptions).OnChange(func() {
				p.SetPlaybackRate(parseRateLabel(rateSel.Peek()))
			}).Style(style.Width(func() style.Length { return style.Px(c.Theme().Rem(4.8)) }))

			if p.showVolumeControls() {
				ui.Button(func() string {
					_ = p.rev.Get()
					s := p.snapshot()
					return pickLabel(s.muted || s.volume == 0, "Unmute", "Mute")
				}).OnClick(func() { p.ToggleMute() })
				ui.Slider(volVal, 0, 1).OnChange(func() {
					p.SetVolume(volVal.Peek())
				}).Style(style.Width(func() style.Length { return style.Px(c.Theme().Rem(5.5)) }))
			}

			ui.Switch(loopVal, "Loop").OnChange(func() {
				p.SetLoop(loopVal.Peek())
			})

			if p.allowFullscreen() {
				ui.Button(func() string {
					_ = p.rev.Get()
					return pickLabel(p.IsFullscreen(), "Exit", "Full")
				}).OnClick(func() { p.toggleFullscreen(p.IsFullscreen()) })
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
