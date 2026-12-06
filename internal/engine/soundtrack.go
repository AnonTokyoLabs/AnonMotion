package engine

import (
	"fmt"
	"math"

	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	"github.com/egoist/mygo/audio"
	"github.com/egoist/mygo/plugins/render"
)

const playerSampleRate = 48000

type audioCue struct {
	soundID      int64
	origin       int
	startSec     float64
	endSec       float64 // <= 0 means full clip length
	playbackRate float64 // <= 0 treated as 1.0
	volume       float64
	loop         bool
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
	anyCue := false
	for idx := range frameCount {
		i := from + idx
		collector.reset()
		if err := vm.render(nil, render.Frame{Index: i, Count: e.spec.Frames, FPS: fps}); err != nil {
			return nil, fmt.Errorf("anonmotion: mix soundtrack frame %d: %w", i, err)
		}
		if len(collector.cues) > 0 {
			perFrame[idx] = append([]audioCue(nil), collector.cues...)
			anyCue = true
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
	out := make([]float32, totalSamples*2)
	prevVols, nextVols := make(map[voiceKey]float64), make(map[voiceKey]float64)

	for idx := range frameCount {
		i := from + idx
		s0, s1 := sampleAt(i), sampleAt(i+1)
		n := s1 - s0
		if n <= 0 {
			continue
		}
		clear(nextVols)
		for _, cue := range perFrame[idx] {
			rate := cue.playbackRate
			if rate <= 0 {
				rate = 1
			}
			vk := voiceKey{cue.soundID, cue.origin, cue.startSec, cue.endSec, rate}
			if _, dup := nextVols[vk]; dup {
				continue
			}
			fromVol, ok := prevVols[vk]
			if !ok {
				fromVol = cue.volume
			}
			nextVols[vk] = cue.volume

			pcm, ok := e.assets.SoundPCM(cue.soundID)
			if !ok || pcm == nil || len(pcm.Samples) == 0 || pcm.Rate <= 0 {
				continue
			}
			elapsedSec := float64(s0)/playerSampleRate - float64(cue.origin)/fps
			rel0, rel1 := s0-baseSample, s1-baseSample
			mixSoundPCM(out[rel0*2:rel1*2], pcm, elapsedSec, n, fromVol, cue.volume, cue.loop, cue.startSec, cue.endSec, rate)
		}
		prevVols, nextVols = nextVols, prevVols
	}

	for i, x := range out {
		out[i] = min(max(x, -1), 1)
	}
	return out, nil
}

func mixSoundPCM(dst []float32, pcm *amaudio.PCM, elapsedSec float64, n int, v0, v1 float64, loop bool, startSec, endSec, playbackRate float64) {
	ch := pcm.Channels
	if ch < 1 {
		return
	}
	srcFrames := len(pcm.Samples) / ch
	if srcFrames == 0 {
		return
	}
	lengthSec := float64(srcFrames) / float64(pcm.Rate)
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
	spanSec, rateF := lengthSec-startSec, float64(pcm.Rate)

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
		l0, r0 := sampleFrame(pcm, srcFrames, idx)
		l1, r1 := sampleFrame(pcm, srcFrames, idx+1)
		dst[2*k] += (l0 + (l1-l0)*frac) * vol
		dst[2*k+1] += (r0 + (r1-r0)*frac) * vol
	}
}

func sampleFrame(pcm *amaudio.PCM, srcFrames, idx int) (float32, float32) {
	if idx < 0 || idx >= srcFrames {
		return 0, 0
	}
	if pcm.Channels == 1 {
		v := pcm.Samples[idx]
		return v, v
	}
	return pcm.Samples[2*idx], pcm.Samples[2*idx+1]
}
