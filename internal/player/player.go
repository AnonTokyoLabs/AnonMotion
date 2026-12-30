// Package player provides a reusable, embeddable native MyGo Player component.
package player

import (
	"fmt"
	"image"
	"math"
	"sync"
	"time"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine"
	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/audio"
	"github.com/egoist/mygo/ui"
)

func Bool(v bool) *bool          { return &v }
func Int(v int) *int             { return &v }
func Float64(v float64) *float64 { return &v }

func boolOr(p *bool, def bool) bool {
	if p != nil {
		return *p
	}
	return def
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

// EventType names the player lifecycle and playback events.
type EventType string

const (
	EventPlay             EventType = "play"
	EventPause            EventType = "pause"
	EventEnded            EventType = "ended"
	EventFrameUpdate      EventType = "frameupdate"
	EventTimeUpdate       EventType = "timeupdate"
	EventSeeked           EventType = "seeked"
	EventVolumeChange     EventType = "volumechange"
	EventRateChange       EventType = "ratechange"
	EventFullscreenChange EventType = "fullscreenchange"
	EventError            EventType = "error"
)

// Event carries payload details for Player event listeners.
type Event struct {
	Type         EventType
	Frame        int
	Seconds      float64
	Volume       float64
	Muted        bool
	PlaybackRate float64
	Fullscreen   bool
	Err          error
}

// Options configures a Player instance.
type Options struct {
	InitialFrame             int
	InFrame                  *int
	OutFrame                 *int
	AutoPlay                 bool
	Loop                     bool
	PlaybackRate             float64
	MoveToBeginningWhenEnded *bool

	Controls                bool
	InitiallyShowControls   bool
	AutoHideControls        bool
	ClickToPlay             *bool
	DoubleClickToFullscreen bool
	SpaceKeyToPlayOrPause   *bool
	AllowFullscreen         *bool
	ShowVolumeControls      *bool

	InitialVolume  *float64
	InitiallyMuted bool
	DisableAudio   bool

	ShowPosterWhenUnplayed bool
	ShowPosterWhenPaused   bool
	ShowPosterWhenEnded    bool
	RenderPoster           func(frame int)
	RenderLoading          func()
	ErrorFallback          func(err error)
	RenderCustomControls   func(p *Player)
	OnFullscreenRequest    func(enter bool)
	InputProps             map[string]any
}

type listenerEntry struct {
	id int64
	fn func(Event)
}

type viewSnapshot struct {
	eng           *engine.Engine
	curFrame      int
	playing       bool
	ended         bool
	unplayed      bool
	loop          bool
	volume        float64
	muted         bool
	fullscreen    bool
	rateLabel     string
	lo, hi        int
	hasInOut      bool
	fps           float64
	stageW        float32
	stageH        float32
	stageMeasured bool
	opts          Options
}

// Player is the imperative controller (PlayerRef) and embeddable native MyGo UI
// component (via View(c)) for live interactive playback of an AnonMotion Engine.
type Player struct {
	mu   sync.Mutex
	eng  *engine.Engine
	opts Options

	exactFrame   float64
	currentFrame int
	playing      bool
	ended        bool
	unplayed     bool
	loop         bool
	playbackRate float64
	volume       float64
	muted        bool
	fullscreen   bool

	inFrame  *int
	outFrame *int

	hasTick  bool
	lastTick time.Time

	sound       *audio.Sound
	audioPlayer *audio.Player
	audioGen    uint64

	hkMu      sync.Mutex
	hkEng     *engine.Engine
	hkPlayer  *hk.Player
	frameImg  *image.RGBA
	frameBmp  *ui.Bitmap
	frameW    int
	frameH    int

	stageW         float32
	stageH         float32
	stageMeasured  bool
	rateLabel      string
	lastRenderErr  error
	lastEmittedErr error

	nextSubID int64
	listeners map[EventType][]listenerEntry

	rev         *ui.Signal[uint64]
	uiCtx       *ui.Context
	cancelTimer func()
}

func New(eng *engine.Engine, opts Options) *Player {
	p := &Player{
		eng:          eng,
		opts:         opts,
		unplayed:     true,
		loop:         opts.Loop,
		playbackRate: normalizeRate(opts.PlaybackRate),
		volume:       1.0,
		muted:        opts.InitiallyMuted,
		listeners:    make(map[EventType][]listenerEntry),
		rev:          ui.NewSignal[uint64](0).OwnedWrite(),
	}
	if opts.InitialVolume != nil {
		p.volume = min(max(*opts.InitialVolume, 0), 1)
	}
	p.rateLabel = formatRateLabel(p.playbackRate)

	if eng != nil {
		eng.SetCaptureTexts(true)
		if len(opts.InputProps) > 0 {
			_ = eng.SetProps(opts.InputProps)
		}
		p.applyInOutLocked(opts.InFrame, opts.OutFrame)
		startFrame := opts.InitialFrame
		if startFrame == 0 && p.inFrame != nil {
			startFrame = *p.inFrame
		}
		startFrame = p.clampFrameLocked(startFrame)
		p.exactFrame, p.currentFrame = float64(startFrame), startFrame
		p.startSoundtrackLoadLocked(eng)
		if opts.AutoPlay {
			p.playing, p.unplayed = true, false
		}
	}
	return p
}

func LoadFile(entryPath string, engOpts engine.Options, opts Options) (*Player, error) {
	eng, err := engine.LoadFile(entryPath, engOpts)
	if err != nil {
		return nil, err
	}
	return New(eng, opts), nil
}

func (p *Player) snapshot() viewSnapshot {
	p.mu.Lock()
	defer p.mu.Unlock()
	lo, hi := p.effectiveRangeLocked()
	return viewSnapshot{
		eng: p.eng, curFrame: p.currentFrame, playing: p.playing, ended: p.ended,
		unplayed: p.unplayed, loop: p.loop, volume: p.volume, muted: p.muted,
		fullscreen: p.fullscreen, rateLabel: p.rateLabel, lo: lo, hi: hi,
		hasInOut: p.inFrame != nil || p.outFrame != nil, fps: p.fpsLocked(),
		stageW: p.stageW, stageH: p.stageH, stageMeasured: p.stageMeasured, opts: p.opts,
	}
}

func (p *Player) Engine() *engine.Engine {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.eng
}

func (p *Player) SetEngine(eng *engine.Engine, preservePosition bool) {
	p.mu.Lock()
	prevAudio := p.audioPlayer
	p.audioPlayer, p.sound, p.eng = nil, nil, eng
	p.lastRenderErr, p.lastEmittedErr, p.hasTick = nil, nil, false

	if eng != nil {
		eng.SetCaptureTexts(true)
		p.applyInOutLocked(p.inFrame, p.outFrame)
		f := p.clampFrameLocked(p.currentFrame)
		if !preservePosition {
			f, p.ended = p.effectiveInLocked(), false
		}
		p.exactFrame, p.currentFrame = float64(f), f
		p.startSoundtrackLoadLocked(eng)
	}
	p.mu.Unlock()
	p.closeHKPlayer()
	if prevAudio != nil {
		prevAudio.Close()
	}
	p.notifyChange()
}

func (p *Player) SetInputProps(props map[string]any) error {
	eng := p.Engine()
	if eng == nil {
		return fmt.Errorf("player: no composition engine attached")
	}
	if err := eng.SetProps(props); err != nil {
		return err
	}
	p.notifyChange()
	return nil
}

func (p *Player) attachContext(c *ui.Context) {
	p.mu.Lock()
	if p.cancelTimer != nil {
		p.cancelTimer()
		p.cancelTimer = nil
	}
	p.uiCtx = c
	p.mu.Unlock()
}

func (p *Player) detachContext(c *ui.Context) {
	p.mu.Lock()
	if p.uiCtx == c {
		if p.cancelTimer != nil {
			p.cancelTimer()
			p.cancelTimer = nil
		}
		p.uiCtx = nil
	}
	p.mu.Unlock()
}

func (p *Player) notifyChange() {
	p.mu.Lock()
	c := p.uiCtx
	playing := p.playing
	hasTimer := p.cancelTimer != nil
	p.mu.Unlock()
	if p.rev != nil {
		p.rev.Set(p.rev.Peek() + 1)
	}
	if playing && c != nil && !hasTimer {
		p.stepClock(c)
	}
}

func (p *Player) Play() {
	var evs []Event
	p.mu.Lock()
	if p.eng == nil {
		p.mu.Unlock()
		return
	}
	lo, hi := p.effectiveRangeLocked()
	if p.ended || (p.playbackRate > 0 && p.currentFrame >= hi) || (p.playbackRate < 0 && p.currentFrame <= lo) {
		restart := lo
		if p.playbackRate < 0 {
			restart = hi
		}
		p.exactFrame, p.currentFrame, p.ended = float64(restart), restart, false
	}
	wasPlaying := p.playing
	p.playing, p.unplayed, p.hasTick = true, false, false
	p.syncAudioLocked(true)
	if !wasPlaying {
		evs = append(evs, p.makeEventLocked(EventPlay))
	}
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(evs...)
}

func (p *Player) Pause() {
	var evs []Event
	p.mu.Lock()
	wasPlaying := p.playing
	p.playing, p.hasTick = false, false
	if p.cancelTimer != nil {
		p.cancelTimer()
		p.cancelTimer = nil
	}
	p.syncAudioLocked(false)
	if wasPlaying {
		evs = append(evs, p.makeEventLocked(EventPause))
	}
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(evs...)
}

func (p *Player) Toggle() {
	if p.IsPlaying() {
		p.Pause()
	} else {
		p.Play()
	}
}

func (p *Player) SeekTo(frame int) {
	var evs []Event
	p.mu.Lock()
	if p.eng == nil {
		p.mu.Unlock()
		return
	}
	target := p.clampFrameLocked(frame)
	changed := target != p.currentFrame
	p.exactFrame, p.currentFrame = float64(target), target
	p.unplayed, p.ended, p.hasTick = false, false, false
	p.syncAudioLocked(true)
	evs = append(evs, p.makeEventLocked(EventSeeked))
	if changed {
		evs = append(evs, p.makeEventLocked(EventFrameUpdate), p.makeEventLocked(EventTimeUpdate))
	}
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(evs...)
}

func (p *Player) GetCurrentFrame() int     { p.mu.Lock(); defer p.mu.Unlock(); return p.currentFrame }
func (p *Player) GetExactFrame() float64   { p.mu.Lock(); defer p.mu.Unlock(); return p.exactFrame }
func (p *Player) GetFPS() float64          { p.mu.Lock(); defer p.mu.Unlock(); return p.fpsLocked() }
func (p *Player) IsPlaying() bool          { p.mu.Lock(); defer p.mu.Unlock(); return p.playing }
func (p *Player) IsEnded() bool            { p.mu.Lock(); defer p.mu.Unlock(); return p.ended }
func (p *Player) GetVolume() float64       { p.mu.Lock(); defer p.mu.Unlock(); return p.volume }
func (p *Player) IsMuted() bool            { p.mu.Lock(); defer p.mu.Unlock(); return p.muted }
func (p *Player) GetPlaybackRate() float64 { p.mu.Lock(); defer p.mu.Unlock(); return p.playbackRate }
func (p *Player) GetLoop() bool            { p.mu.Lock(); defer p.mu.Unlock(); return p.loop }
func (p *Player) IsFullscreen() bool       { p.mu.Lock(); defer p.mu.Unlock(); return p.fullscreen }
func (p *Player) GetInFrame() *int         { p.mu.Lock(); defer p.mu.Unlock(); return cloneIntPtr(p.inFrame) }
func (p *Player) GetOutFrame() *int        { p.mu.Lock(); defer p.mu.Unlock(); return cloneIntPtr(p.outFrame) }

func (p *Player) GetDurationInFrames() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.eng == nil {
		return 0
	}
	return p.eng.Spec().Frames
}

func (p *Player) SetVolume(v float64) {
	v = min(max(v, 0), 1)
	p.mu.Lock()
	if math.Abs(p.volume-v) < 1e-6 {
		p.mu.Unlock()
		return
	}
	p.volume = v
	if v > 0 {
		p.muted = false
	}
	p.syncAudioLocked(false)
	ev := p.makeEventLocked(EventVolumeChange)
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(ev)
}

func (p *Player) setMuted(muted bool) {
	p.mu.Lock()
	if p.muted == muted {
		p.mu.Unlock()
		return
	}
	p.muted = muted
	p.syncAudioLocked(!muted)
	ev := p.makeEventLocked(EventVolumeChange)
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(ev)
}

func (p *Player) Mute()       { p.setMuted(true) }
func (p *Player) Unmute()     { p.setMuted(false) }
func (p *Player) ToggleMute() { p.setMuted(!p.IsMuted()) }

func (p *Player) SetPlaybackRate(rate float64) {
	rate = normalizeRate(rate)
	p.mu.Lock()
	if math.Abs(p.playbackRate-rate) < 1e-6 {
		p.mu.Unlock()
		return
	}
	p.playbackRate = rate
	p.rateLabel = formatRateLabel(rate)
	p.syncAudioLocked(true)
	ev := p.makeEventLocked(EventRateChange)
	p.mu.Unlock()
	p.notifyChange()
	p.dispatch(ev)
}

func (p *Player) SetLoop(loop bool) {
	p.mu.Lock()
	p.loop = loop
	p.syncAudioLocked(false)
	p.mu.Unlock()
	p.notifyChange()
}

func (p *Player) SetInOutFrames(inFrame, outFrame *int) {
	p.mu.Lock()
	p.applyInOutLocked(inFrame, outFrame)
	lo, hi := p.effectiveRangeLocked()
	clamped := max(lo, min(p.currentFrame, hi))
	if clamped != p.currentFrame {
		p.currentFrame, p.exactFrame = clamped, float64(clamped)
	}
	p.syncAudioLocked(true)
	p.mu.Unlock()
	p.notifyChange()
}

func (p *Player) RequestFullscreen()         { p.setFullscreen(true, true) }
func (p *Player) ExitFullscreen()            { p.setFullscreen(false, true) }
func (p *Player) SetFullscreenState(fs bool) { p.setFullscreen(fs, false) }

func (p *Player) setFullscreen(fs, notifyHost bool) {
	if !p.allowFullscreen() {
		return
	}
	p.mu.Lock()
	if p.fullscreen == fs {
		p.mu.Unlock()
		return
	}
	p.fullscreen = fs
	cb, ev := p.opts.OnFullscreenRequest, p.makeEventLocked(EventFullscreenChange)
	p.mu.Unlock()
	if notifyHost && cb != nil {
		cb(fs)
	}
	p.notifyChange()
	p.dispatch(ev)
}

func (p *Player) AddEventListener(event EventType, fn func(Event)) (off func()) {
	if fn == nil {
		return func() {}
	}
	p.mu.Lock()
	p.nextSubID++
	id := p.nextSubID
	p.listeners[event] = append(p.listeners[event], listenerEntry{id: id, fn: fn})
	p.mu.Unlock()

	return func() {
		p.mu.Lock()
		list := p.listeners[event]
		for i, entry := range list {
			if entry.id == id {
				p.listeners[event] = append(list[:i], list[i+1:]...)
				break
			}
		}
		p.mu.Unlock()
	}
}

func (p *Player) closeHKPlayer() {
	p.hkMu.Lock()
	hp := p.hkPlayer
	p.hkPlayer, p.hkEng = nil, nil
	p.hkMu.Unlock()
	if hp != nil {
		_ = hp.Close()
	}
}

func (p *Player) renderStageFrame(eng *engine.Engine, frame int) (*ui.Bitmap, []string, error) {
	if eng == nil {
		return nil, nil, nil
	}
	p.hkMu.Lock()
	defer p.hkMu.Unlock()
	if p.hkPlayer == nil || p.hkEng != eng {
		if p.hkPlayer != nil {
			_ = p.hkPlayer.Close()
			p.hkPlayer = nil
		}
		hp, err := hk.NewPlayer(eng.Composition())
		if err != nil {
			return nil, nil, err
		}
		p.hkPlayer, p.hkEng = hp, eng
	}
	spec := eng.Spec()
	frame = max(0, frame)
	if spec.Frames > 0 && frame >= spec.Frames {
		frame = spec.Frames - 1
	}
	img, err := p.hkPlayer.RenderFrameRGBA(frame, p.frameImg)
	if err != nil {
		return nil, nil, err
	}
	p.frameImg = img
	if jsErr := eng.Err(); jsErr != nil {
		return nil, nil, jsErr
	}
	w, h := img.Bounds().Dx(), img.Bounds().Dy()
	if p.frameBmp == nil || p.frameW != w || p.frameH != h {
		p.frameBmp = ui.NewBitmap(img)
		p.frameW, p.frameH = w, h
	} else {
		p.frameBmp.Update(img)
	}
	return p.frameBmp, eng.LastFrameTexts(), nil
}

func (p *Player) Close() {
	p.mu.Lock()
	p.playing = false
	p.audioGen++
	ap := p.audioPlayer
	p.audioPlayer, p.sound = nil, nil
	p.mu.Unlock()
	p.closeHKPlayer()
	if ap != nil {
		ap.Close()
	}
}

func (p *Player) clickToPlay() bool        { return boolOr(p.opts.ClickToPlay, p.opts.Controls) }
func (p *Player) spaceKeyEnabled() bool    { return boolOr(p.opts.SpaceKeyToPlayOrPause, p.opts.Controls) }
func (p *Player) allowFullscreen() bool    { return boolOr(p.opts.AllowFullscreen, true) }
func (p *Player) showVolumeControls() bool { return boolOr(p.opts.ShowVolumeControls, true) }
func (p *Player) moveToBeginningWhenEnded() bool {
	return boolOr(p.opts.MoveToBeginningWhenEnded, true)
}

func (p *Player) fpsLocked() float64 {
	if p.eng != nil && p.eng.Spec().FPS > 0 {
		return p.eng.Spec().FPS
	}
	return 30
}

func (p *Player) clampFrameLocked(frame int) int {
	if p.eng == nil || p.eng.Spec().Frames <= 0 {
		return 0
	}
	return max(0, min(frame, p.eng.Spec().Frames-1))
}

func (p *Player) applyInOutLocked(inFrame, outFrame *int) {
	if p.eng == nil || p.eng.Spec().Frames <= 0 {
		p.inFrame, p.outFrame = nil, nil
		return
	}
	last := p.eng.Spec().Frames - 1
	var inCopy, outCopy *int
	if inFrame != nil {
		v := max(0, min(*inFrame, last))
		inCopy = &v
	}
	if outFrame != nil {
		v := max(0, min(*outFrame, last))
		outCopy = &v
	}
	if inCopy != nil && outCopy != nil && *outCopy < *inCopy {
		v := *inCopy
		outCopy = &v
	}
	p.inFrame, p.outFrame = inCopy, outCopy
}

func (p *Player) effectiveInLocked() int {
	if p.inFrame != nil {
		return *p.inFrame
	}
	return 0
}

func (p *Player) effectiveRangeLocked() (int, int) {
	if p.eng == nil || p.eng.Spec().Frames <= 0 {
		return 0, 0
	}
	lo, hi := 0, p.eng.Spec().Frames-1
	if p.inFrame != nil {
		lo = max(0, min(*p.inFrame, hi))
	}
	if p.outFrame != nil {
		hi = max(lo, min(*p.outFrame, hi))
	}
	return lo, hi
}

func (p *Player) makeEventLocked(typ EventType) Event {
	return Event{
		Type: typ, Frame: p.currentFrame, Seconds: float64(p.currentFrame) / p.fpsLocked(),
		Volume: p.volume, Muted: p.muted, PlaybackRate: p.playbackRate,
		Fullscreen: p.fullscreen, Err: p.lastRenderErr,
	}
}

func (p *Player) dispatch(events ...Event) {
	for _, ev := range events {
		p.mu.Lock()
		src := p.listeners[ev.Type]
		snap := make([]func(Event), len(src))
		for i, entry := range src {
			snap[i] = entry.fn
		}
		p.mu.Unlock()
		for _, fn := range snap {
			fn(ev)
		}
	}
}

func (p *Player) startSoundtrackLoadLocked(eng *engine.Engine) {
	if p.opts.DisableAudio || eng == nil {
		return
	}
	p.audioGen++
	gen := p.audioGen
	go func() {
		snd, err := eng.MixSoundtrack()
		if err != nil || snd == nil {
			return
		}
		ap := snd.NewPlayer()
		p.mu.Lock()
		if p.audioGen != gen {
			p.mu.Unlock()
			ap.Close()
			return
		}
		old := p.audioPlayer
		p.sound, p.audioPlayer = snd, ap
		p.syncAudioLocked(true)
		p.mu.Unlock()
		if old != nil {
			old.Close()
		}
	}()
}

func (p *Player) syncAudioLocked(seek bool) {
	ap := p.audioPlayer
	if ap == nil || p.eng == nil {
		return
	}
	fps := p.fpsLocked()
	lo, hi := p.effectiveRangeLocked()
	startDur := time.Duration(float64(lo) * float64(time.Second) / fps)
	endDur := time.Duration(float64(hi+1) * float64(time.Second) / fps)
	if d := ap.Duration(); d > 0 && endDur > d {
		endDur = d
	}

	ap.SetLoop(p.loop)
	if endDur > startDur {
		ap.SetLoopRange(startDur, endDur)
	}
	effVol := p.volume
	if p.muted {
		effVol = 0
	}
	ap.SetVolume(effVol)
	if p.playbackRate > 0 {
		ap.SetSpeed(p.playbackRate)
		ap.SetPreservesPitch(true)
	}
	if seek {
		pos := max(0, time.Duration(p.exactFrame*float64(time.Second)/fps))
		if d := ap.Duration(); d > 0 && pos >= d {
			pos = max(0, d-time.Millisecond)
		}
		ap.Seek(pos)
	}
	if p.playing && p.playbackRate > 0 && !p.muted && p.volume > 0 {
		if !ap.Playing() {
			ap.Play()
		}
	} else if ap.Playing() {
		ap.Pause()
	}
}

func (p *Player) stepClock(c *ui.Context) {
	var evs []Event
	var nextDelay time.Duration
	changed := false

	p.mu.Lock()
	p.cancelTimer = nil
	if p.playing && p.eng != nil {
		now := c.Now()
		fps := p.fpsLocked()
		lo, hi := p.effectiveRangeLocked()
		span := float64(max(hi-lo+1, 1))

		if !p.hasTick {
			p.hasTick, p.lastTick = true, now
		} else {
			dt := min(max(now.Sub(p.lastTick), 0), 10*time.Second)
			p.lastTick = now
			p.exactFrame += dt.Seconds() * fps * p.playbackRate

			fwdHit := p.playbackRate > 0 && p.exactFrame+1e-5 >= float64(hi+1)
			revHit := p.playbackRate < 0 && p.exactFrame-1e-5 < float64(lo)
			if fwdHit || revHit {
				if p.loop {
					bias := 0.0
					if fwdHit {
						bias = 1e-5
					}
					offset := math.Mod(p.exactFrame+bias-float64(lo), span)
					if offset < 0 {
						offset += span
					}
					p.exactFrame = float64(lo) + offset
				} else {
					p.playing, p.ended, p.hasTick = false, true, false
					if fwdHit == p.moveToBeginningWhenEnded() {
						p.exactFrame = float64(lo)
					} else {
						p.exactFrame = float64(hi)
					}
					p.currentFrame = p.clampFrameLocked(int(math.Floor(p.exactFrame + 1e-5)))
					p.syncAudioLocked(true)
					changed = true
					evs = append(evs,
						p.makeEventLocked(EventFrameUpdate), p.makeEventLocked(EventTimeUpdate),
						p.makeEventLocked(EventEnded), p.makeEventLocked(EventPause),
					)
				}
			}
			if p.playing {
				if nextIdx := max(lo, min(int(math.Floor(p.exactFrame+1e-5)), hi)); nextIdx != p.currentFrame {
					p.currentFrame = nextIdx
					changed = true
					evs = append(evs, p.makeEventLocked(EventFrameUpdate), p.makeEventLocked(EventTimeUpdate))
				}
			}
		}

		if p.playing {
			effFPS := max(fps*math.Abs(p.playbackRate), 1.0)
			var remFrames float64
			if p.playbackRate > 0 {
				remFrames = math.Floor(p.exactFrame+1e-5) + 1.0 - p.exactFrame
			} else {
				remFrames = p.exactFrame - (math.Ceil(p.exactFrame-1e-5) - 1.0)
			}
			if remFrames <= 1e-4 {
				remFrames = 1.0
			}
			nextDelay = min(max(time.Duration(remFrames*float64(time.Second)/effFPS), 4*time.Millisecond), 50*time.Millisecond)
		}
	}
	if nextDelay > 0 && p.uiCtx == c {
		p.cancelTimer = c.After(nextDelay, func() { p.stepClock(c) })
	}
	p.mu.Unlock()

	if changed && p.rev != nil {
		p.rev.Set(p.rev.Peek() + 1)
	}
	p.dispatch(evs...)
}

func normalizeRate(r float64) float64 {
	if r == 0 || math.IsNaN(r) || math.IsInf(r, 0) {
		return 1.0
	}
	return min(max(r, -10), 10)
}

var ratePresets = []struct {
	label string
	rate  float64
}{
	{"-1x", -1.0}, {"0.5x", 0.5}, {"1x", 1.0}, {"1.5x", 1.5}, {"2x", 2.0},
}

var playbackRateOptions = func() []string {
	out := make([]string, len(ratePresets))
	for i, p := range ratePresets {
		out[i] = p.label
	}
	return out
}()

func formatRateLabel(r float64) string {
	for _, p := range ratePresets {
		if math.Abs(r-p.rate) < 0.01 {
			return p.label
		}
	}
	return fmt.Sprintf("%.2gx", r)
}

func parseRateLabel(s string) float64 {
	for _, p := range ratePresets {
		if s == p.label {
			return p.rate
		}
	}
	return 1.0
}

func formatTimecode(frame int, fps float64) string {
	if fps <= 0 {
		fps = 30
	}
	sec := max(0.0, float64(frame)/fps)
	mins := int(sec) / 60
	return fmt.Sprintf("%02d:%05.2f", mins, sec-float64(mins*60))
}
