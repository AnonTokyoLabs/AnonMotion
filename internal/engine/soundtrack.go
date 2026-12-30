package engine

import (
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	"github.com/AnonTokyoLabs/haruhikage/audio"
	hk "github.com/AnonTokyoLabs/haruhikage"
)

const playerSampleRate = 48000

type audioDuckSpec struct {
	By     []string
	Config amaudio.DuckConfig
	Key    string // canonical dedup/grouping key
}

func (d *audioDuckSpec) canonicalKey() string {
	if d == nil {
		return ""
	}
	if d.Key != "" {
		return d.Key
	}
	by := slices.Clone(d.By)
	slices.Sort(by)
	rc := d.Config.Resolve(playerSampleRate)
	d.Key = fmt.Sprintf("%s|%.6f|%.3f|%.3f|%.3f|%.3f|%.3f|%.3f|%v|%.2f|%.3f|%.3f",
		strings.Join(by, ","),
		rc.TargetGain, rc.ThresholdDb, rc.KneeDb,
		rc.AttackMs, rc.HoldMs, rc.ReleaseMs, rc.LookaheadMs,
		rc.Carve, rc.CarveFreqHz, rc.CarveQ, rc.CarveGainDb,
	)
	return d.Key
}

type audioCue struct {
	soundID      int64
	origin       int
	startSec     float64
	endSec       float64 // <= 0 means full clip length
	playbackRate float64 // <= 0 treated as 1.0
	volume       float64
	loop         bool
	bus          string
	duck         *audioDuckSpec
}

type soundtrackCollector struct{ cues []audioCue }

func (sc *soundtrackCollector) reset()            { sc.cues = sc.cues[:0] }
func (sc *soundtrackCollector) record(c audioCue) { sc.cues = append(sc.cues, c) }

type voiceKey struct {
	soundID      int64
	origin       int
	startSec     float64
	endSec       float64
	playbackRate float64
	bus          string
	duckKey      string
}

// MixSoundtrack mixes every audio() cue into a single 48 kHz stereo *audio.Sound.
func (e *Engine) MixSoundtrack() (*audio.Sound, error) {
	out, err := e.mixSoundtrackFloat32(0, e.spec.Frames)
	if err != nil || len(out) == 0 {
		return nil, err
	}
	return audio.NewSound(playerSampleRate, 2, out), nil
}

// MixSoundtrackPCM mixes the soundtrack for frames [from, to) into 48 kHz stereo s16le PCM.
func (e *Engine) MixSoundtrackPCM(from, to int) ([]int16, error) {
	out, err := e.mixSoundtrackFloat32(from, to)
	if err != nil || len(out) == 0 {
		return nil, err
	}
	pcm := make([]int16, len(out))
	for i, x := range out {
		pcm[i] = int16(min(max(math.Round(float64(x)*32767), -32768), 32767))
	}
	return pcm, nil
}

func (e *Engine) mixSoundtrackFloat32(from, to int) ([]float32, error) {
	if !e.HasAudio() || e.spec.Frames <= 0 {
		return nil, nil
	}
	from, to = e.clampFrameRange(from, to)
	frameCount := to - from
	if frameCount <= 0 {
		return nil, nil
	}
	fps := e.spec.FPS
	if fps <= 0 {
		fps = 30
	}

	vm, err := e.newBoundVM(defaultWorkerMemoryLimit)
	if err != nil {
		return nil, err
	}
	collector := &soundtrackCollector{}
	vm.audioOnly, vm.audioCollector = true, collector
	defer func() { vm.audioOnly, vm.audioCollector = false, nil }()

	perFrame := make([][]audioCue, frameCount)
	anyCue, anyDuck := false, false
	for idx := range frameCount {
		i := from + idx
		collector.reset()
		if err := vm.render(hk.FrameAt(i, e.spec.Frames, fps)); err != nil {
			return nil, fmt.Errorf("anonmotion: mix soundtrack frame %d: %w", i, err)
		}
		if len(collector.cues) > 0 {
			perFrame[idx] = append([]audioCue(nil), collector.cues...)
			anyCue = true
			if !anyDuck {
				for _, c := range collector.cues {
					if c.duck != nil && len(c.duck.By) > 0 {
						anyDuck = true
						break
					}
				}
			}
		}
	}
	if !anyCue {
		return nil, nil
	}

	sampleAt := func(frameIdx int) int {
		return int(math.Round(float64(frameIdx) * playerSampleRate / fps))
	}
	baseSample := sampleAt(from)
	totalSamples := sampleAt(to) - baseSample
	if totalSamples <= 0 {
		return nil, nil
	}

	var out []float32
	if !anyDuck {
		out = make([]float32, totalSamples*2)
		e.renderCuesIntoBuffer(out, perFrame, from, fps, baseSample, sampleAt, nil)
	} else {
		out = e.mixWithSidechainDucking(perFrame, from, fps, baseSample, totalSamples, sampleAt)
	}

	for i, x := range out {
		out[i] = min(max(x, -1), 1)
	}
	return out, nil
}

func (e *Engine) renderCuesIntoBuffer(
	dst []float32,
	perFrame [][]audioCue,
	from int,
	fps float64,
	baseSample int,
	sampleAt func(int) int,
	pred func(audioCue) bool,
) {
	prevVols, nextVols := make(map[voiceKey]float64), make(map[voiceKey]float64)
	for idx := range perFrame {
		i := from + idx
		s0, s1 := sampleAt(i), sampleAt(i+1)
		n := s1 - s0
		if n <= 0 {
			continue
		}
		clear(nextVols)
		for _, cue := range perFrame[idx] {
			if pred != nil && !pred(cue) {
				continue
			}
			rate := cue.playbackRate
			if rate <= 0 {
				rate = 1
			}
			vk := voiceKey{cue.soundID, cue.origin, cue.startSec, cue.endSec, rate, cue.bus, cue.duck.canonicalKey()}
			if _, dup := nextVols[vk]; dup {
				continue
			}
			fromVol, ok := prevVols[vk]
			if !ok {
				fromVol = cue.volume
			}
			nextVols[vk] = cue.volume

			snd, ok := e.assets.Sound(cue.soundID)
			if !ok || snd == nil || len(snd.Samples()) == 0 || snd.SampleRate() <= 0 {
				continue
			}
			elapsedSec := float64(s0)/playerSampleRate - float64(cue.origin)/fps
			rel0, rel1 := s0-baseSample, s1-baseSample
			mixSoundPCM(dst[rel0*2:rel1*2], snd, elapsedSec, n, fromVol, cue.volume, cue.loop, cue.startSec, cue.endSec, rate)
		}
		prevVols, nextVols = nextVols, prevVols
	}
}

type duckGroup struct {
	id   string
	bus  string
	duck *audioDuckSpec
}

func (e *Engine) mixWithSidechainDucking(
	perFrame [][]audioCue,
	from int,
	fps float64,
	baseSample, totalSamples int,
	sampleAt func(int) int,
) []float32 {
	// 1. Discover referenced sidechain buses and distinct ducking groups.
	referencedBuses := adt.NewSet[string]()
	groupIndex := make(map[string]int)
	var groups []duckGroup
	nonDuckedBuses := adt.NewSet[string]()

	for _, frameCues := range perFrame {
		for _, cue := range frameCues {
			if cue.duck != nil && len(cue.duck.By) > 0 {
				referencedBuses.AddAll(cue.duck.By...)
				gid := cue.bus + "\x00" + cue.duck.canonicalKey()
				if _, exists := groupIndex[gid]; !exists {
					groupIndex[gid] = len(groups)
					groups = append(groups, duckGroup{id: gid, bus: cue.bus, duck: cue.duck})
				}
			} else if cue.bus != "" {
				nonDuckedBuses.Add(cue.bus)
			}
		}
	}

	out := make([]float32, totalSamples*2)
	busBufs := make(map[string][]float32, referencedBuses.Len())

	// 2. Render non-ducked cues:
	//    - Cues feeding a referenced bus go into their bus buffer AND are added to out.
	//    - All other non-ducked cues go straight into out.
	e.renderCuesIntoBuffer(out, perFrame, from, fps, baseSample, sampleAt, func(c audioCue) bool {
		return (c.duck == nil || len(c.duck.By) == 0) && !referencedBuses.Has(c.bus)
	})
	for busName := range nonDuckedBuses {
		if !referencedBuses.Has(busName) {
			continue
		}
		buf := make([]float32, totalSamples*2)
		bn := busName
		e.renderCuesIntoBuffer(buf, perFrame, from, fps, baseSample, sampleAt, func(c audioCue) bool {
			return (c.duck == nil || len(c.duck.By) == 0) && c.bus == bn
		})
		busBufs[bn] = buf
		addBufferInPlace(out, buf)
	}

	// 3. Topologically order ducked groups so chained ducking (e.g. voice -> sfx -> bgm)
	//    processes upstream buses before downstream targets. Cycles break gracefully.
	ordered := orderDuckGroups(groups)

	groupBuf := make([]float32, totalSamples*2)
	var scratchSidechain []float32
	for _, g := range ordered {
		clear(groupBuf)
		gid := g.id
		e.renderCuesIntoBuffer(groupBuf, perFrame, from, fps, baseSample, sampleAt, func(c audioCue) bool {
			return c.duck != nil && len(c.duck.By) > 0 && (c.bus+"\x00"+c.duck.canonicalKey()) == gid
		})

		sidechain := combineSidechainBuses(g.duck.By, busBufs, &scratchSidechain, totalSamples*2)
		if len(sidechain) > 0 {
			amaudio.ApplyDuckingInPlace(groupBuf, sidechain, playerSampleRate, g.duck.Config)
		}

		addBufferInPlace(out, groupBuf)
		if g.bus != "" && referencedBuses.Has(g.bus) {
			dstBus := busBufs[g.bus]
			if dstBus == nil {
				dstBus = make([]float32, totalSamples*2)
				busBufs[g.bus] = dstBus
			}
			addBufferInPlace(dstBus, groupBuf)
		}
	}
	return out
}

func orderDuckGroups(groups []duckGroup) []duckGroup {
	if len(groups) <= 1 {
		return groups
	}
	remaining := make([]bool, len(groups))
	for i := range remaining {
		remaining[i] = true
	}
	ordered := make([]duckGroup, 0, len(groups))
	for len(ordered) < len(groups) {
		// Buses still produced by remaining unscheduled ducked groups.
		pendingBus := adt.NewSet[string]()
		for i, g := range groups {
			if remaining[i] && g.bus != "" {
				pendingBus.Add(g.bus)
			}
		}
		progressed := false
		for i, g := range groups {
			if !remaining[i] {
				continue
			}
			blocked := false
			for _, dep := range g.duck.By {
				if dep != g.bus && pendingBus.Has(dep) {
					blocked = true
					break
				}
			}
			if !blocked {
				ordered = append(ordered, g)
				remaining[i] = false
				progressed = true
			}
		}
		if !progressed {
			// Cycle detected — emit remaining groups in deterministic order.
			for i, g := range groups {
				if remaining[i] {
					ordered = append(ordered, g)
					remaining[i] = false
				}
			}
		}
	}
	return ordered
}

func combineSidechainBuses(names []string, busBufs map[string][]float32, scratch *[]float32, wantLen int) []float32 {
	var present [][]float32
	for _, name := range names {
		if b := busBufs[name]; len(b) >= wantLen {
			present = append(present, b[:wantLen])
		}
	}
	if len(present) == 0 {
		return nil
	}
	if len(present) == 1 {
		return present[0]
	}
	if len(*scratch) < wantLen {
		*scratch = make([]float32, wantLen)
	}
	buf := (*scratch)[:wantLen]
	copy(buf, present[0])
	for _, b := range present[1:] {
		addBufferInPlace(buf, b)
	}
	return buf
}

func addBufferInPlace(dst, src []float32) {
	n := min(len(dst), len(src))
	for i := range n {
		dst[i] += src[i]
	}
}

func mixSoundPCM(dst []float32, snd *audio.Sound, elapsedSec float64, n int, v0, v1 float64, loop bool, startSec, endSec, playbackRate float64) {
	ch := snd.Channels()
	if ch < 1 {
		return
	}
	samples := snd.Samples()
	srcFrames := len(samples) / ch
	if srcFrames == 0 {
		return
	}
	rate := snd.SampleRate()
	lengthSec := float64(srcFrames) / float64(rate)
	if endSec > 0 && endSec < lengthSec {
		lengthSec = endSec
	}
	startSec = max(0, startSec)
	if lengthSec <= startSec {
		return
	}
	if playbackRate <= 0 {
		playbackRate = 1
	}
	spanSec, rateF := lengthSec-startSec, float64(rate)

	for k := range n {
		el := elapsedSec + float64(k)/playerSampleRate
		if el < 0 {
			continue
		}
		t := startSec + el*playbackRate
		if t >= lengthSec {
			if !loop || spanSec <= 1e-6 {
				break
			}
			t = startSec + math.Mod(t-startSec, spanSec)
		}
		vol := float32(v0 + (v1-v0)*float64(k+1)/float64(n))
		if vol == 0 {
			continue
		}
		pos := t * rateF
		idx := int(pos)
		frac := float32(pos - float64(idx))
		l0, r0 := sampleFrame(samples, ch, srcFrames, idx)
		l1, r1 := sampleFrame(samples, ch, srcFrames, idx+1)
		dst[2*k] += (l0 + (l1-l0)*frac) * vol
		dst[2*k+1] += (r0 + (r1-r0)*frac) * vol
	}
}

func sampleFrame(samples []float32, ch, srcFrames, idx int) (float32, float32) {
	if idx < 0 || idx >= srcFrames {
		return 0, 0
	}
	if ch == 1 {
		v := samples[idx]
		return v, v
	}
	return samples[2*idx], samples[2*idx+1]
}
