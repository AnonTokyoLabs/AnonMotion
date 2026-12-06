package player

import (
	"testing"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	"github.com/egoist/mygo/ui"
)

const testCompTSX = `
import { defineComposition, Column, Text, Box, Sequence, audio, useCurrentFrame, useFrame, interpolate } from "anonmotion";

export default defineComposition({
  id: "player-test",
  width: 640,
  height: 360,
  fps: 30,
  durationInFrames: 60,
  background: "#0f172a",
  defaultProps: { title: "Initial Title" },
  setup(assets) {
    return {
      ding: assets.pluck({ freq: 520, duration: 0.2, gain: 0.3 }),
    };
  },
  render(props, res) {
    const frame = useCurrentFrame();
    const f = useFrame();
    const op = interpolate(f.exact, [0, 10], [0.2, 1]);
    return (
      <Column fill align="center" justify="center" gap={8} opacity={op}>
        <Sequence from={0} duration={15}>
          {audio(res.ding, { volume: 0.8 })}
        </Sequence>
        <Text fontSize={28} bold color="#f8fafc">{props.title}</Text>
        <Text fontSize={18} color="#38bdf8">{"Frame:" + frame}</Text>
      </Column>
    );
  },
});
`

func loadTestEngine(t *testing.T) *engine.Engine {
	t.Helper()
	eng, err := engine.LoadSource("player_test.tsx", testCompTSX, engine.Options{})
	if err != nil {
		t.Fatalf("LoadSource: %v", err)
	}
	return eng
}

func TestPlayerPlaybackAdvanceLoopAndEvents(t *testing.T) {
	eng := loadTestEngine(t)

	var events []EventType
	p := New(eng, Options{
		Controls:     true,
		AutoPlay:     true,
		Loop:         false,
		DisableAudio: true,
		InitialFrame: 5,
	})
	defer p.Close()

	p.AddEventListener(EventFrameUpdate, func(ev Event) { events = append(events, ev.Type) })
	p.AddEventListener(EventEnded, func(ev Event) { events = append(events, ev.Type) })
	p.AddEventListener(EventPause, func(ev Event) { events = append(events, ev.Type) })

	tt := ui.NewTester(func(c *ui.Context) {
		p.View(c)
	}, 800, 520)

	if !tt.HasText("Initial Title") {
		t.Fatalf("expected Initial Title rendered on stage, texts=%v", tt.Texts())
	}
	if got := p.GetCurrentFrame(); got != 5 {
		t.Fatalf("initial frame = %d, want 5", got)
	}
	if !p.IsPlaying() {
		t.Fatalf("expected AutoPlay to start playing")
	}

	// Advance 0.5s at 30fps -> +15 frames (5 -> 20).
	tt.Advance(500 * time.Millisecond)
	if got := p.GetCurrentFrame(); got != 20 {
		t.Fatalf("frame after 500ms = %d, want 20", got)
	}

	// Advance past end (60 frames = 2.0s total) -> should end, pause, and moveToBeginningWhenEnded (0).
	tt.Advance(2 * time.Second)
	if p.IsPlaying() {
		t.Fatalf("expected player to pause after ending when Loop=false")
	}
	if !p.IsEnded() {
		t.Fatalf("expected IsEnded() = true")
	}
	if got := p.GetCurrentFrame(); got != 0 {
		t.Fatalf("frame after moveToBeginningWhenEnded = %d, want 0", got)
	}

	hasEnded := false
	hasPause := false
	for _, ev := range events {
		if ev == EventEnded {
			hasEnded = true
		}
		if ev == EventPause {
			hasPause = true
		}
	}
	if !hasEnded || !hasPause {
		t.Fatalf("expected ended and pause events, got %v", events)
	}
}

func TestPlayerInOutFramesAndReversePlaybackRate(t *testing.T) {
	eng := loadTestEngine(t)

	p := New(eng, Options{
		Controls:     true,
		AutoPlay:     true,
		Loop:         true,
		InFrame:      Int(10),
		OutFrame:     Int(29), // 20-frame loop range [10..29]
		PlaybackRate: 2.0,     // 60 frames/sec effective
		DisableAudio: true,
	})
	defer p.Close()

	tt := ui.NewTester(func(c *ui.Context) {
		p.View(c)
	}, 800, 520)

	if got := p.GetCurrentFrame(); got != 10 {
		t.Fatalf("start frame with InFrame=10: got %d, want 10", got)
	}

	// Advance 0.5s at 2x speed -> +30 frames in a 20-frame loop => 10 + (30 % 20) = 20.
	tt.Advance(500 * time.Millisecond)
	if got := p.GetCurrentFrame(); got != 20 {
		t.Fatalf("frame after 500ms at 2x in [10..29] loop = %d, want 20", got)
	}

	// Reverse playback (-1x): advance 0.5s -> -15 frames from 20 in [10..29] => 20 - 15 = 5 -> wraps to 25.
	rateChanged := false
	p.AddEventListener(EventRateChange, func(ev Event) {
		if ev.PlaybackRate == -1.0 {
			rateChanged = true
		}
	})
	p.SetPlaybackRate(-1.0)
	if !rateChanged {
		t.Fatalf("expected ratechange event")
	}
	tt.Advance(500 * time.Millisecond)
	if got := p.GetCurrentFrame(); got != 25 {
		t.Fatalf("frame after 500ms at -1x reverse wrap = %d, want 25", got)
	}
}

func TestPlayerKeyboardShortcutsSeekAndLiveInputProps(t *testing.T) {
	eng := loadTestEngine(t)

	p := New(eng, Options{
		Controls:     true,
		AutoPlay:     false,
		DisableAudio: true,
	})
	defer p.Close()

	var playCount, pauseCount, seekCount int
	p.AddEventListener(EventPlay, func(Event) { playCount++ })
	p.AddEventListener(EventPause, func(Event) { pauseCount++ })
	p.AddEventListener(EventSeeked, func(Event) { seekCount++ })

	tt := ui.NewTester(func(c *ui.Context) {
		p.View(c)
	}, 800, 520)

	// Space key toggles play -> pause.
	tt.Key(0, ui.KeySpace)
	if !p.IsPlaying() || playCount != 1 {
		t.Fatalf("expected Space to start playback (playing=%v, playCount=%d)", p.IsPlaying(), playCount)
	}
	tt.Key(0, ui.KeySpace)
	if p.IsPlaying() || pauseCount != 1 {
		t.Fatalf("expected Space to pause playback (playing=%v, pauseCount=%d)", p.IsPlaying(), pauseCount)
	}

	// ArrowRight steps +1 frame, Shift+ArrowRight steps +10 frames.
	tt.Key(0, ui.KeyRight)
	if got := p.GetCurrentFrame(); got != 1 {
		t.Fatalf("after Right key: frame=%d, want 1", got)
	}
	tt.Key(ui.Shift, ui.KeyRight)
	if got := p.GetCurrentFrame(); got != 11 {
		t.Fatalf("after Shift+Right: frame=%d, want 11", got)
	}
	if seekCount < 2 {
		t.Fatalf("expected seeked events >= 2, got %d", seekCount)
	}

	// Mute shortcut 'M' and Fullscreen shortcut 'F'.
	fsRequested := false
	p.opts.OnFullscreenRequest = func(enter bool) { fsRequested = enter }
	tt.Key(0, ui.KeyM)
	if !p.IsMuted() {
		t.Fatalf("expected M key to mute")
	}
	tt.Key(0, ui.KeyF)
	if !p.IsFullscreen() || !fsRequested {
		t.Fatalf("expected F key to request fullscreen")
	}

	// Live SetInputProps updates the rendered composition immediately.
	if err := p.SetInputProps(map[string]any{"title": "Updated Live!"}); err != nil {
		t.Fatalf("SetInputProps: %v", err)
	}
	tt.Frame()
	if !tt.HasText("Updated Live!") {
		t.Fatalf("expected live updated title on stage, texts=%v", tt.Texts())
	}
	if err := eng.Err(); err != nil {
		t.Fatalf("unexpected engine error after SetInputProps: %v", err)
	}

	// ClickToPlay: clicking on the stage toggles play/pause.
	tt.ClickAt(400, 200)
	if !p.IsPlaying() {
		t.Fatalf("expected ClickToPlay stage click to start playback")
	}
	tt.ClickAt(400, 200)
	if p.IsPlaying() {
		t.Fatalf("expected second ClickToPlay stage click to pause playback")
	}
}

func TestEngineMixSoundtrackAndNestedJSPlayer(t *testing.T) {
	eng := loadTestEngine(t)
	snd, err := eng.MixSoundtrack()
	if err != nil {
		t.Fatalf("MixSoundtrack: %v", err)
	}
	if snd == nil {
		t.Fatalf("expected non-nil soundtrack from composition with audio()")
	}
	if snd.Duration() < 1900*time.Millisecond {
		t.Fatalf("unexpected soundtrack duration: %v", snd.Duration())
	}

	// Also verify pure-JS <Player> component inside a TSX composition renders cleanly.
	nestedTSX := `
import { defineComposition, Player, Column, Text, useCurrentFrame } from "anonmotion";

function MiniScene({ label }: { label: string }) {
  const f = useCurrentFrame();
  return (
    <Column fill align="center" justify="center" bg="#1e293b">
      <Text fontSize={24} bold color="#38bdf8">{label + " #" + f}</Text>
    </Column>
  );
}

export default defineComposition({
  id: "nested-player",
  width: 640,
  height: 360,
  fps: 30,
  durationInFrames: 30,
  render() {
    return (
      <Column fill align="center" justify="center" bg="#020617">
        <Player
          component={MiniScene}
          durationInFrames={30}
          fps={30}
          compositionWidth={320}
          compositionHeight={180}
          width={400}
          height={265}
          inFrame={5}
          outFrame={20}
          loop
          controls
          inputProps={{ label: "PiP" }}
        />
      </Column>
    );
  },
});
`
	nestedEng, err := engine.LoadSource("nested_player.tsx", nestedTSX, engine.Options{})
	if err != nil {
		t.Fatalf("LoadSource nested player: %v", err)
	}
	p := New(nestedEng, Options{DisableAudio: true, InitialFrame: 10})
	defer p.Close()

	tt := ui.NewTester(func(c *ui.Context) {
		p.View(c)
	}, 640, 360)

	if !tt.HasText("PiP #15") {
		t.Fatalf("expected nested <Player> to render PiP #15 (inFrame=5 + frame 10), texts=%v", tt.Texts())
	}
	if err := nestedEng.Err(); err != nil {
		t.Fatalf("nested player render error: %v", err)
	}
}
