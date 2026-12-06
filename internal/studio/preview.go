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
	errMsg     string
	reloads    int
	compIDs    []string
	selectedID string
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
	state := &studioState{
		entryPath: entryPath, engOpts: opts.Engine, eng: eng, player: p,
		compIDs: listCompIDs(entryPath), selectedID: eng.Spec().ID, switchCh: make(chan string, 4),
	}
	stopWatch := make(chan struct{})

	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:   windowTitle(state.eng.Spec()),
			Width:   1180,
			Height:  760,
			Content: ui.View(func(c *ui.Context) { studioView(c, state) }),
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

func studioView(c *ui.Context, st *studioState) {
	t := c.Theme()
	spec := st.eng.Spec()
	fps := spec.FPS
	if fps <= 0 {
		fps = 30
	}
	banner := st.errMsg
	if banner == "" {
		if runtimeErr := st.eng.Err(); runtimeErr != nil {
			banner = runtimeErr.Error()
		}
	}

	ui.Column(c).Fill().Padding(t.Space(3)).Gap(t.Space(2.5)).Children(func() {
		ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(t.Space(2)).Children(func() {
			if len(st.compIDs) > 1 {
				if ui.Select(c, &st.selectedID, st.compIDs).Width(t.Rem(14)).Changed() {
					select {
					case st.switchCh <- st.selectedID:
					default:
					}
				}
			} else {
				ui.Text(c, spec.ID).FontSize(t.Rem(1.15)).Bold()
			}
			ui.Badge(c, fmt.Sprintf("%dx%d", spec.Width, spec.Height))
			ui.Badge(c, fmt.Sprintf("%.0f fps", fps))
			ui.Badge(c, fmt.Sprintf("%d frames", spec.Frames))
			if st.reloads > 0 {
				ui.Badge(c, fmt.Sprintf("reloaded #%d", st.reloads))
			}
			ui.Spacer(c)
			ui.Text(c, filepath.Base(st.entryPath)).TextColor(t.TextMuted)
		})

		if banner != "" {
			ui.Box(c).FillWidth().Padding(t.Space(2.5), t.Space(3.5)).Radius(t.Radius).
				Background(ui.RGBA(239, 68, 68, 0.16)).Border(1, ui.RGBA(239, 68, 68, 0.5)).
				Children(func() { ui.Text(c, banner).TextColor(ui.Hex("#fca5a5")) })
		}

		if st.player != nil {
			st.player.View(c).Grow(1).FillWidth()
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
			win.Update(func() { st.errMsg = errText })
			return
		}
		newCompIDs := listCompIDs(st.entryPath)
		mtimes = snapshotMtimes(newEng.Files())
		spec := newEng.Spec()
		win.Update(func() {
			st.engOpts, st.eng = loadOpts, newEng
			st.player.SetEngine(newEng, preservePos)
			st.selectedID, st.compIDs, st.errMsg = spec.ID, newCompIDs, ""
			if preservePos {
				st.reloads++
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
