package studio

import (
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/AnonTokyoLabs/AnonMotion/internal/player"
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// Options configures the AnonMotion Studio preview window and its embedded Player.
type Options struct {
	Engine engine.Options
	Player player.Options
}

type studioState struct {
	entryPath  string
	engOpts    engine.Options
	eng        *engine.Engine
	player     *player.Player
	errMsg     *ui.Signal[string]
	reloads    *ui.Signal[int]
	compIDs    *ui.Signal[[]string]
	selectedID *ui.Signal[string]
	specSig    *ui.Signal[engine.Spec]
	switchCh   chan string
}

func Run(entryPath string, engOpts engine.Options) error {
	return RunWithOptions(entryPath, Options{Engine: engOpts, Player: DefaultPlayerOptions()})
}

func DefaultPlayerOptions() player.Options {
	return player.Options{
		AutoPlay: true, Loop: true, Controls: true, DoubleClickToFullscreen: true,
		ClickToPlay: player.Bool(true), SpaceKeyToPlayOrPause: player.Bool(true),
		AllowFullscreen: player.Bool(true), ShowVolumeControls: player.Bool(true),
	}
}

func listCompIDs(entryPath string) []string {
	specs, err := engine.ListCompositions(entryPath)
	if err != nil || len(specs) <= 1 {
		return nil
	}
	ids := make([]string, len(specs))
	for i, s := range specs {
		ids[i] = s.ID
	}
	return ids
}

func windowTitle(spec engine.Spec) string {
	return fmt.Sprintf("AnonMotion Studio — %s (%dx%d @ %.0ffps)", spec.ID, spec.Width, spec.Height, spec.FPS)
}

func RunWithOptions(entryPath string, opts Options) error {
	eng, err := engine.LoadFile(entryPath, opts.Engine)
	if err != nil {
		return err
	}
	var winRef *mygo.Window
	playerOpts := opts.Player
	if playerOpts.OnFullscreenRequest == nil {
		playerOpts.OnFullscreenRequest = func(enter bool) {
			if winRef != nil {
				winRef.SetFullScreen(enter)
			}
		}
	}
	p := player.New(eng, playerOpts)
	spec := eng.Spec()
	state := &studioState{
		entryPath:  entryPath,
		engOpts:    opts.Engine,
		eng:        eng,
		player:     p,
		errMsg:     ui.NewSignal(""),
		reloads:    ui.NewSignal(0),
		compIDs:    ui.NewSignalFunc(listCompIDs(entryPath), slices.Equal),
		selectedID: ui.NewSignal(spec.ID),
		specSig:    ui.NewSignalFunc(spec, nil),
		switchCh:   make(chan string, 4),
	}
	stopWatch := make(chan struct{})

	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:   windowTitle(spec),
			Width:   1180,
			Height:  760,
			Content: ui.View(func() { studioView(state) }),
		})
		winRef = win
		win.OnEnterFullScreen(func() { p.SetFullscreenState(true) })
		win.OnLeaveFullScreen(func() { p.SetFullscreenState(false) })
		go watchAndReload(win, state, stopWatch)
	})

	runErr := mygo.App.Run()
	close(stopWatch)
	p.Close()
	return runErr
}

func studioView(st *studioState) {
	c := ui.Current()
	bannerText := ui.NewMemo(func() string {
		if msg := st.errMsg.Get(); msg != "" {
			return msg
		}
		_ = st.specSig.Get()
		if st.eng != nil {
			if runtimeErr := st.eng.Err(); runtimeErr != nil {
				return runtimeErr.Error()
			}
		}
		return ""
	})

	ui.Column().Style(
		style.Width(style.Fill), style.Height(style.Fill),
		style.Dynamic(func() style.Attr {
			t := c.Theme()
			return style.Of(style.Padding(t.Space(3)), style.Gap(t.Space(2.5)))
		}),
	).Children(func() {
		ui.Row().Style(
			style.Width(style.Fill), style.Align(style.Center),
			style.Gap(func() float32 { return c.Theme().Space(2) }),
		).Children(func() {
			ui.Show(func() bool { return len(st.compIDs.Get()) > 1 }, func() {
				ui.Select(st.selectedID, st.compIDs).OnChange(func() {
					select {
					case st.switchCh <- st.selectedID.Peek():
					default:
					}
				}).Style(style.Width(func() style.Length { return style.Px(c.Theme().Rem(14)) }))
			}, func() {
				ui.Text(func() string { return st.specSig.Get().ID }).Style(
					style.FontSize(func() float32 { return c.Theme().Rem(1.15) }),
					style.FontWeight(style.Bold),
				)
			})
			ui.Badge(func() string {
				spec := st.specSig.Get()
				return fmt.Sprintf("%dx%d", spec.Width, spec.Height)
			})
			ui.Badge(func() string {
				fps := st.specSig.Get().FPS
				if fps <= 0 {
					fps = 30
				}
				return fmt.Sprintf("%.0f fps", fps)
			})
			ui.Badge(func() string {
				return fmt.Sprintf("%d frames", st.specSig.Get().Frames)
			})
			ui.Show(func() bool { return st.reloads.Get() > 0 }, func() {
				ui.Badge(func() string { return fmt.Sprintf("reloaded #%d", st.reloads.Get()) })
			})
			ui.Spacer()
			ui.Text(filepath.Base(st.entryPath)).Style(style.TextColor(style.Palette.TextMuted))
		})

		ui.Show(func() bool { return bannerText.Get() != "" }, func() {
			ui.Box().Style(
				style.Width(style.Fill),
				style.Dynamic(func() style.Attr {
					t := c.Theme()
					return style.Of(style.Padding(t.Space(2.5), t.Space(3.5)), style.Radius(t.Radius))
				}),
				style.Background(style.RGBA(239, 68, 68, 0.16)),
				style.BorderWidth(1), style.BorderColor(style.RGBA(239, 68, 68, 0.5)),
			).Children(func() {
				ui.Text(bannerText).Style(style.TextColor(style.Hex("#fca5a5")))
			})
		})

		if st.player != nil {
			st.player.View().Style(style.Grow(1), style.Width(style.Fill))
		}
	})
}

func watchAndReload(win *mygo.Window, st *studioState, stop <-chan struct{}) {
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()

	mtimes := snapshotMtimes(st.eng.Files())
	reload := func(compID string, preservePos bool) {
		loadOpts := st.engOpts
		if compID != "" {
			loadOpts.CompositionID = compID
		}
		newEng, err := engine.LoadFile(st.entryPath, loadOpts)
		if err != nil {
			mtimes = snapshotMtimes(slices.Collect(maps.Keys(mtimes)))
			errText := err.Error()
			win.Update(func() { st.errMsg.Set(errText) })
			return
		}
		newCompIDs := listCompIDs(st.entryPath)
		mtimes = snapshotMtimes(newEng.Files())
		spec := newEng.Spec()
		win.Update(func() {
			st.engOpts, st.eng = loadOpts, newEng
			st.player.SetEngine(newEng, preservePos)
			st.selectedID.Set(spec.ID)
			st.compIDs.Set(newCompIDs)
			st.specSig.Set(spec)
			st.errMsg.Set("")
			if preservePos {
				st.reloads.Set(st.reloads.Peek() + 1)
			}
			win.SetTitle(windowTitle(spec))
		})
	}

	for {
		select {
		case <-stop:
			return
		case nextID := <-st.switchCh:
			reload(nextID, false)
		case <-ticker.C:
			if filesChanged(mtimes) {
				reload(st.engOpts.CompositionID, true)
			}
		}
	}
}

func snapshotMtimes(files []string) map[string]time.Time {
	out := make(map[string]time.Time, len(files))
	for _, f := range files {
		if info, err := os.Stat(f); err == nil {
			out[f] = info.ModTime()
		}
	}
	return out
}

func filesChanged(mtimes map[string]time.Time) bool {
	for f, prev := range mtimes {
		if info, err := os.Stat(f); err != nil || !info.ModTime().Equal(prev) {
			return true
		}
	}
	return false
}
