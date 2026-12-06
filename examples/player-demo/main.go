// Command player-demo demonstrates embedding AnonMotion's native GPU Player
// component (modeled after @remotion/player) inside a custom MyGo desktop app,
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
	appendLog := func(line string) {
		logMu.Lock()
		evLines = append(evLines, line)
		if len(evLines) > 10 {
			evLines = evLines[len(evLines)-10:]
		}
		logMu.Unlock()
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

	title := "AnonMotion Player"
	subtitle := "Live native GPU @remotion/player"
	trimActive := false
	splitPos := float32(820)

	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:  "AnonMotion 鈥?Embeddable Player Demo",
			Width:  1200,
			Height: 720,
			Content: ui.View(func(c *ui.Context) {
				t := c.Theme()
				ui.Split(c, &splitPos, func() {
					ui.Column(c).Fill().Padding(t.Space(3)).Gap(t.Space(2)).Children(func() {
						p.View(c).Grow(1).FillWidth()
					})
				}, func() {
					ui.Column(c).Fill().Padding(t.Space(3)).Gap(t.Space(3)).Background(t.Surface).Children(func() {
						ui.Text(c, "PlayerRef & Live Props").FontSize(t.Rem(1.1)).Bold()
						ui.Divider(c)

						// Live SetInputProps controls
						ui.Text(c, "Title (live inputProps)").TextColor(t.TextMuted)
						if ui.TextInput(c, &title).FillWidth().Changed() {
							_ = p.SetInputProps(map[string]any{"title": title, "subtitle": subtitle})
						}
						ui.Text(c, "Subtitle").TextColor(t.TextMuted)
						if ui.TextInput(c, &subtitle).FillWidth().Changed() {
							_ = p.SetInputProps(map[string]any{"title": title, "subtitle": subtitle})
						}

						ui.Divider(c)
						ui.Text(c, "Imperative PlayerRef").TextColor(t.TextMuted)
						ui.Row(c).Gap(t.Space(2)).Children(func() {
							if ui.PrimaryButton(c, "Play").Clicked() {
								p.Play()
							}
							if ui.Button(c, "Pause").Clicked() {
								p.Pause()
							}
							if ui.Button(c, "Seek 0").Clicked() {
								p.SeekTo(0)
							}
							if ui.Button(c, "Seek 60").Clicked() {
								p.SeekTo(60)
							}
						})

						ui.Row(c).AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
							ui.Text(c, "Trim [30..120]").TextColor(t.TextMuted)
							if ui.Switch(c, &trimActive).Changed() {
								if trimActive {
									p.SetInOutFrames(player.Int(30), player.Int(120))
								} else {
									p.SetInOutFrames(nil, nil)
								}
							}
						})

						ui.Divider(c)
						ui.Text(c, "Event Log").TextColor(t.TextMuted)
						logMu.Lock()
						lines := append([]string(nil), evLines...)
						logMu.Unlock()
						ui.Column(c).Grow(1).FillWidth().Gap(t.Space(1)).Children(func() {
							if len(lines) == 0 {
								ui.Text(c, "Interact with the player to see events.").TextColor(t.TextMuted)
							}
							for _, ln := range lines {
								ui.Text(c, ln).FontSize(t.Rem(0.82))
							}
						})
					})
				}).Fill()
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
