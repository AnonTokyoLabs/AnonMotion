// Command player-demo demonstrates embedding AnonMotion's native GPU Player
// component inside a custom MyGo desktop app,
// complete with live SetInputProps reactivity, imperative PlayerRef controls,
// inFrame/outFrame trimming, and real-time event listeners.
//
// Run from the repository root:
//
//	CGO_ENABLED=0 go run ./examples/player-demo
package main

import (
	"fmt"
	"log"
	"sync"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/AnonTokyoLabs/AnonMotion/internal/player"
	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func main() {
	eng, err := engine.LoadFile("examples/promo.tsx", engine.Options{})
	if err != nil {
		log.Fatalf("load promo.tsx: %v", err)
	}

	var (
		winRef  *mygo.Window
		logMu   sync.Mutex
		evLines []string
	)
	linesSig := ui.NewSignalFunc([]string(nil), nil)
	appendLog := func(line string) {
		logMu.Lock()
		evLines = append(evLines, line)
		if len(evLines) > 10 {
			evLines = evLines[len(evLines)-10:]
		}
		cp := append([]string(nil), evLines...)
		logMu.Unlock()
		if winRef != nil {
			winRef.Update(func() { linesSig.Set(cp) })
		}
	}

	p := player.New(eng, player.Options{
		Controls:                true,
		AutoPlay:                true,
		Loop:                    true,
		DoubleClickToFullscreen: true,
		ShowPosterWhenPaused:    false,
		OnFullscreenRequest: func(enter bool) {
			if winRef != nil {
				winRef.SetFullScreen(enter)
			}
		},
	})
	defer p.Close()

	for _, evType := range []player.EventType{
		player.EventPlay,
		player.EventPause,
		player.EventEnded,
		player.EventSeeked,
		player.EventRateChange,
		player.EventVolumeChange,
		player.EventFullscreenChange,
	} {
		p.AddEventListener(evType, func(ev player.Event) {
			appendLog(fmt.Sprintf("%-16s frame=%d rate=%.2gx vol=%.0f%% muted=%v",
				ev.Type, ev.Frame, ev.PlaybackRate, ev.Volume*100, ev.Muted))
		})
	}

	title := ui.NewSignal("AnonMotion Player")
	subtitle := ui.NewSignal("Live native GPU Player")
	trimActive := ui.NewSignal(false)
	splitPos := ui.NewSignal(float32(820))

	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:  "AnonMotion — Embeddable Player Demo",
			Width:  1200,
			Height: 720,
			Content: ui.View(func() {
				c := ui.Current()
				ui.Split(splitPos, func() {
					ui.Column().Style(
						s.Width(s.Fill), s.Height(s.Fill),
						s.Dynamic(func() s.Attr {
							t := c.Theme()
							return s.Of(s.Padding(t.Space(3)), s.Gap(t.Space(2)))
						}),
					).Children(func() {
						p.View().Style(s.Grow(1), s.Width(s.Fill))
					})
				}, func() {
					ui.Column().Style(
						s.Width(s.Fill), s.Height(s.Fill),
						s.Dynamic(func() s.Attr {
							t := c.Theme()
							return s.Of(s.Padding(t.Space(3)), s.Gap(t.Space(3)))
						}),
						s.Background(s.Palette.Surface),
					).Children(func() {
						ui.Text("PlayerRef & Live Props").Style(
							s.FontSize(func() float32 { return c.Theme().Rem(1.1) }),
							s.FontWeight(s.Bold),
						)
						ui.Divider()

						// Live SetInputProps controls
						ui.Text("Title (live inputProps)").Style(s.TextColor(s.Palette.TextMuted))
						ui.TextInput(title).OnChange(func() {
							_ = p.SetInputProps(map[string]any{"title": title.Peek(), "subtitle": subtitle.Peek()})
						}).Style(s.Width(s.Fill))
						ui.Text("Subtitle").Style(s.TextColor(s.Palette.TextMuted))
						ui.TextInput(subtitle).OnChange(func() {
							_ = p.SetInputProps(map[string]any{"title": title.Peek(), "subtitle": subtitle.Peek()})
						}).Style(s.Width(s.Fill))

						ui.Divider()
						ui.Text("Imperative PlayerRef").Style(s.TextColor(s.Palette.TextMuted))
						ui.Row().Style(s.Gap(func() float32 { return c.Theme().Space(2) })).Children(func() {
							ui.PrimaryButton("Play").OnClick(func() { p.Play() })
							ui.Button("Pause").OnClick(func() { p.Pause() })
							ui.Button("Seek 0").OnClick(func() { p.SeekTo(0) })
							ui.Button("Seek 60").OnClick(func() { p.SeekTo(60) })
						})

						ui.Row().Style(
							s.Align(s.Center),
							s.Gap(func() float32 { return c.Theme().Space(2) }),
						).Children(func() {
							ui.Switch(trimActive, "Trim [30..120]").OnChange(func() {
								if trimActive.Peek() {
									p.SetInOutFrames(player.Int(30), player.Int(120))
								} else {
									p.SetInOutFrames(nil, nil)
								}
							})
						})

						ui.Divider()
						ui.Text("Event Log").Style(s.TextColor(s.Palette.TextMuted))
						ui.Column().Style(
							s.Grow(1), s.Width(s.Fill),
							s.Gap(func() float32 { return c.Theme().Space(1) }),
						).Children(func() {
							ui.Dynamic(func() {
								lines := linesSig.Get()
								if len(lines) == 0 {
									ui.Text("Interact with the player to see events.").Style(s.TextColor(s.Palette.TextMuted))
									return
								}
								for _, ln := range lines {
									ui.Text(ln).Style(s.FontSize(func() float32 { return c.Theme().Rem(0.82) }))
								}
							})
						})
					})
				}).Style(s.Width(s.Fill), s.Height(s.Fill))
			}),
		})
		winRef = win
		win.OnEnterFullScreen(func() { p.SetFullscreenState(true) })
		win.OnLeaveFullScreen(func() { p.SetFullscreenState(false) })
	})

	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
