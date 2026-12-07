# Studio and Player

AnonMotion provides three ways to preview and embed interactive playback:

1. **AnonMotion Studio (`anonmotion preview`)**: a standalone native GPU
   desktop window with live audio, multi-composition switching, and 250 ms
   automatic hot reload.
2. **Go `player.Player` (`internal/player`)**: a reusable native MyGo UI
   component and imperative `PlayerRef` controller for embedding live
   compositions inside Go desktop applications.
3. **TSX `<Player>` (`@anonmotion/player`)**: a TSX component for nesting a
   composition preview inside another composition.

## AnonMotion Studio (`anonmotion preview`)

Launch Studio on any single- or multi-composition entry file:

```sh
anonmotion preview examples/promo.tsx
anonmotion preview -id synthwave examples/project.tsx
anonmotion preview -in 30 -out 120 -rate 0.5 examples/promo.tsx
```

### Live hot reload

Studio tracks modification timestamps on every local file imported by the
entry composition (`.tsx`, `.ts`, `.js`, `.json`) every 250 ms. When any file
changes on disk:

1. The composition is recompiled and its `setup(assets)` re-runs in a
   background goroutine.
2. The new `*engine.Engine` swaps seamlessly into the live player via
   `SetEngine(newEng, true)`, preserving your current frame position and
   re-mixing the soundtrack in the background.
3. If compilation or `setup` fails, Studio keeps the last working preview
   alive and displays an inline error banner until the next valid save.

### Multi-composition switching

When opening a multi-composition entry file (`<Composition />` / `<Folder>`)
with more than one composition, Studio replaces the static title in the header
with a dropdown selector listing every composition ID. Selecting another
composition loads it immediately and updates the window title and metadata
badges (`WxH`, `fps`, `frames`).

### Keyboard shortcuts and transport controls

When built-in controls are enabled (the default unless `-no-controls` is set):

| Input | Action |
|---|---|
| `Space` or click stage | Play / pause |
| `Left` / `Right` | Pause and step `-1` / `+1` frame within `[in, out]` |
| `Shift+Left` / `Shift+Right` | Pause and jump `-10` / `+10` frames |
| `Home` / `End` | Seek to start (`in`) / end (`out`) |
| `M` | Toggle mute |
| `L` | Toggle loop |
| `F` or double-click stage | Toggle fullscreen |

The control bar also provides a frame scrubber slider (with an `[in, out]`
range highlight bar when trimmed), `-1f` / `+1f` step buttons, frame counter
and `MM:SS.ff` timecode, playback rate picker (`-1x`, `0.5x`, `1x`, `1.5x`,
`2x`), volume slider and mute button, loop switch, and fullscreen toggle.

## Embedding `player.Player` in Go

Inside this repository (see [`examples/player-demo/main.go`](../examples/player-demo/main.go)),
`github.com/AnonTokyoLabs/AnonMotion/internal/player` provides an embeddable
native GPU player component modeled after `@remotion/player`.

```go
package main

import (
	"log"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/AnonTokyoLabs/AnonMotion/internal/player"
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

func main() {
	eng, err := engine.LoadFile("examples/promo.tsx", engine.Options{})
	if err != nil {
		log.Fatal(err)
	}
	p := player.New(eng, player.Options{
		Controls: true,
		AutoPlay: true,
		Loop:     true,
	})
	defer p.Close()

	mygo.App.WhenReady(func() {
		mygo.NewWindow(mygo.WindowOptions{
			Title:  "Embedded Player",
			Width:  1024,
			Height: 640,
			Content: ui.View(func(c *ui.Context) {
				p.View(c).Fill()
			}),
		})
	})
	log.Fatal(mygo.App.Run())
}
```

Or load and construct in one call with `player.LoadFile(entryPath, engOpts, playerOpts)`.
Always call `defer p.Close()` to stop playback and release the audio player.

### `player.Options`

Pointer fields use the helpers `player.Bool(v)`, `player.Int(v)`, and
`player.Float64(v)`.

| Field | Type | Default | Description |
|---|---|---|---|
| `InitialFrame` | `int` | `0` (or `InFrame`) | Starting frame index on mount. |
| `InFrame`, `OutFrame` | `*int` | full range | Inclusive playback trim bounds. |
| `AutoPlay` | `bool` | `false` | Start playing immediately on mount. |
| `Loop` | `bool` | `false` | Loop playback when reaching `OutFrame` (or `InFrame` in reverse). |
| `PlaybackRate` | `float64` | `1.0` | Speed multiplier in `[-10, 10]` (non-zero; negative plays in reverse; audio plays when rate > 0 with pitch preservation). |
| `MoveToBeginningWhenEnded` | `*bool` | `true` | Jump back to `InFrame` (or `OutFrame` in reverse) when non-looping playback ends. |
| `Controls` | `bool` | `false` | Show built-in scrubber and transport controls. |
| `AutoHideControls` | `bool` | `false` | Hide controls while playing unless the player is hovered or focused. |
| `ClickToPlay` | `*bool` | `Controls` | Toggle play/pause on stage click. |
| `DoubleClickToFullscreen` | `bool` | `false` | Toggle fullscreen on stage double-click. |
| `SpaceKeyToPlayOrPause` | `*bool` | `Controls` | Bind `Space` to play/pause. |
| `AllowFullscreen` | `*bool` | `true` | Enable fullscreen button, `F` shortcut, and `RequestFullscreen`. |
| `ShowVolumeControls` | `*bool` | `true` | Show mute button and volume slider in the control bar. |
| `InitialVolume` | `*float64` | `1.0` | Initial audio gain in `[0, 1]`. |
| `InitiallyMuted` | `bool` | `false` | Start muted. |
| `DisableAudio` | `bool` | `false` | Skip soundtrack mixing and audio playback entirely. |
| `ShowPosterWhenUnplayed` / `ShowPosterWhenPaused` / `ShowPosterWhenEnded` | `bool` | `false` | Overlay a poster view in the corresponding playback state. |
| `RenderPoster` | `func(*ui.Context, int)` | default Play button | Custom poster overlay renderer. |
| `RenderLoading` | `func(*ui.Context)` | default message | Custom view rendered when `Engine` is `nil`. |
| `ErrorFallback` | `func(*ui.Context, error)` | red banner | Custom view rendered when a frame fails. |
| `RenderCustomControls` | `func(*ui.Context, *Player)` | `nil` | Extra controls injected into the transport bar. |
| `OnFullscreenRequest` | `func(enter bool)` | `nil` | Host callback (typically calls `win.SetFullScreen(enter)`). |
| `InputProps` | `map[string]any` | `nil` | Initial prop overrides applied to `eng` on creation. |

### Imperative `PlayerRef` API

All methods on `*player.Player` are thread-safe and safe to call from UI
callbacks or other goroutines:

- **Playback**: `Play()`, `Pause()`, `Toggle()`, `SeekTo(frame int)`
- **State queries**: `GetCurrentFrame()`, `GetExactFrame()`, `GetFPS()`,
  `GetDurationInFrames()`, `IsPlaying()`, `IsEnded()`, `GetVolume()`,
  `IsMuted()`, `GetPlaybackRate()`, `GetLoop()`, `IsFullscreen()`,
  `GetInFrame()`, `GetOutFrame()`, `Engine()`
- **Mutators**: `SetVolume(v)`, `Mute()`, `Unmute()`, `ToggleMute()`,
  `SetPlaybackRate(rate)`, `SetLoop(loop)`, `SetInOutFrames(in, out)`,
  `RequestFullscreen()`, `ExitFullscreen()`, `SetFullscreenState(fs)`,
  `SetInputProps(props)`, `SetEngine(eng, preservePosition)`, `Close()`

### Events (`AddEventListener`)

Subscribe to lifecycle and state events; `AddEventListener` returns an
unsubscribe function:

```go
off := p.AddEventListener(player.EventFrameUpdate, func(ev player.Event) {
	fmt.Printf("frame=%d t=%.2fs\n", ev.Frame, ev.Seconds)
})
defer off()
```

Supported `EventType` constants: `EventPlay`, `EventPause`, `EventEnded`,
`EventFrameUpdate`, `EventTimeUpdate`, `EventSeeked`, `EventVolumeChange`,
`EventRateChange`, `EventFullscreenChange`, `EventError`.

## Nested TSX `<Player>` (`@anonmotion/player`)

Embed a sub-composition frame preview inside a TSX composition (for example,
showing a picture-in-picture preview screen with optional chrome inside a
product demo):

```tsx
import { Player } from "@anonmotion/player";

<Player
  component={MiniScene}
  durationInFrames={90}
  fps={30}
  compositionWidth={1280}
  compositionHeight={720}
  inputProps={{ label: "Nested" }}
  width={480}
  height={270}
  loop
  controls
/>
```

Run `CGO_ENABLED=0 go run ./examples/player-demo` to explore a complete
desktop app embedding `player.Player` with live `SetInputProps` text fields,
trim toggles, and a real-time event log.
