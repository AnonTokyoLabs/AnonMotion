package engine

import (
	"fmt"

	"github.com/AnonTokyoLabs/haruhikage/audio"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	amaudio "github.com/AnonTokyoLabs/AnonMotion/internal/engine/audio"
	ammedia "github.com/AnonTokyoLabs/AnonMotion/internal/engine/media"
)

func (vm *workerVM) jsGetAudioData(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	arg0 := moejs.Arg(args, 0)
	id, ok := extractAssetID(r, arg0, "sound")
	if !ok {
		if !arg0.IsString() {
			return moejs.Undefined(), fmt.Errorf("getAudioData expects a SoundHandle or audio path/URL")
		}
		var err error
		if id, err = vm.eng.assets.LoadSound(arg0.AsString().GoString()); err != nil {
			return moejs.Undefined(), err
		}
	}
	snd, ok := vm.eng.assets.Sound(id)
	if !ok || snd == nil || snd.SampleRate() <= 0 || snd.Channels() <= 0 {
		return moejs.Undefined(), fmt.Errorf("getAudioData: unknown sound handle %d", id)
	}
	hVal, err := vm.eng.makeSoundHandle(r, id)
	if err != nil {
		return moejs.Undefined(), err
	}
	return newJSObj(r, map[string]engine.Value{
		"id":                moejs.Int(id),
		"sampleRate":        moejs.Int(int64(snd.SampleRate())),
		"channelCount":      moejs.Int(int64(snd.Channels())),
		"sampleCount":       moejs.Int(int64(snd.FrameCount())),
		"durationInSeconds": moejs.Number(snd.DurationSeconds()),
		"sound":             hVal,
	}), nil
}

func (vm *workerVM) jsGetVideoMetadata(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	arg0 := moejs.Arg(args, 0)
	var w, h int
	var fps, dur float64
	var hasAudio bool

	if vid, ok := extractAssetID(r, arg0, "video"); ok {
		vc, found := vm.eng.assets.Video(vid)
		if !found {
			return moejs.Undefined(), fmt.Errorf("getVideoMetadata: unknown video handle %d", vid)
		}
		w, h = vc.Size()
		fps, dur, hasAudio = vc.FPS(), vc.Duration(), vc.AudioSoundID() > 0
	} else if arg0.IsString() {
		fullPath, err := vm.eng.assets.resolveFile(arg0.AsString().GoString(), ".mp4")
		if err != nil {
			return moejs.Undefined(), fmt.Errorf("getVideoMetadata: %w", err)
		}
		if w, h, fps, dur, hasAudio, err = ammedia.ProbeVideoFull(fullPath); err != nil {
			return moejs.Undefined(), fmt.Errorf("getVideoMetadata: %w", err)
		}
	} else {
		return moejs.Undefined(), fmt.Errorf("getVideoMetadata expects a VideoHandle or video path/URL")
	}

	aspect := 0.0
	if h > 0 {
		aspect = float64(w) / float64(h)
	}
	return newJSObj(r, map[string]engine.Value{
		"width": moejs.Int(int64(w)), "height": moejs.Int(int64(h)),
		"fps": moejs.Number(fps), "durationInSeconds": moejs.Number(dur),
		"aspectRatio": moejs.Number(aspect), "hasAudio": moejs.Bool(hasAudio),
	}), nil
}

func (vm *workerVM) resolveVizBase(r *engine.Realm, args []engine.Value, fnName string) (*audio.Sound, float64, float64, error) {
	id := int64(argNum(r, args, 0, 0))
	frame := argNum(r, args, 1, 0)
	fps := argNum(r, args, 2, 0)
	if fps <= 0 {
		fps = vm.eng.spec.FPS
		if fps <= 0 {
			fps = 30
		}
	}
	snd, ok := vm.eng.assets.Sound(id)
	if !ok {
		return nil, 0, 0, fmt.Errorf("%s: unknown sound id %d", fnName, id)
	}
	return snd, frame, fps, nil
}

func floatsToJSArray(r *engine.Realm, vals []float64) engine.Value {
	elems := make([]engine.Value, len(vals))
	for i, v := range vals {
		elems[i] = moejs.Number(v)
	}
	return engine.ObjectValue(r.NewArray(elems...))
}

func (vm *workerVM) jsVisualizeAudio(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pcm, frame, fps, err := vm.resolveVizBase(r, args, "visualizeAudio")
	if err != nil {
		return moejs.Undefined(), err
	}
	nSamples := int(argNum(r, args, 3, 64))
	if nSamples <= 0 {
		nSamples = 64
	}
	smoothing := true
	if a4 := moejs.Arg(args, 4); !a4.IsNullish() {
		smoothing = a4.IsTrue()
	}
	minDb, maxDb := argNum(r, args, 5, 0), argNum(r, args, 6, 0)
	if minDb == 0 && maxDb == 0 {
		minDb, maxDb = -100, -30
	}
	return floatsToJSArray(r, amaudio.ComputeSpectrum(pcm, frame, fps, nSamples, smoothing, minDb, maxDb)), nil
}

func (vm *workerVM) jsVisualizeAudioWaveform(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
	pcm, frame, fps, err := vm.resolveVizBase(r, args, "visualizeAudioWaveform")
	if err != nil {
		return moejs.Undefined(), err
	}
	winSec := argNum(r, args, 3, 0.05)
	if winSec <= 0 {
		winSec = 0.05
	}
	nSamples := int(argNum(r, args, 4, 64))
	if nSamples <= 0 {
		nSamples = 64
	}
	return floatsToJSArray(r, amaudio.ComputeWaveform(pcm, frame, fps, winSec, nSamples, moejs.Arg(args, 5).IsTrue())), nil
}
