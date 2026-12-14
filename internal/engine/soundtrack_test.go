package engine

import (
	"testing"

	render "github.com/AnonTokyoLabs/haruhikage"
)

func TestAudioPassPruningAndCapture(t *testing.T) {
	entryPath := testdataPath("soundtrack", "pruning", "index.tsx")
	eng, err := LoadFile(entryPath, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entryPath, err)
	}
	if !eng.HasAudio() {
		t.Fatal("expected eng.HasAudio() == true")
	}
	pcm, err := eng.MixSoundtrackPCM(0, 20)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM failed (likely failed to prune HeavyVisual): %v", err)
	}
	if len(pcm) == 0 {
		t.Fatal("expected non-empty mixed PCM from wrapped SfxCue inside Sequence")
	}
	nonZero := false
	for _, s := range pcm {
		if s != 0 {
			nonZero = true
			break
		}
	}
	if !nonZero {
		t.Fatal("expected non-zero audio samples from SfxCue")
	}
}

func TestSilentCompositionSkipsAudio(t *testing.T) {
	entry := testdataPath("soundtrack", "silent.tsx")
	eng, err := LoadFile(entry, Options{})
	if err != nil {
		t.Fatalf("LoadFile(%s): %v", entry, err)
	}
	if eng.HasAudio() {
		t.Fatal("expected eng.HasAudio() == false for silent composition")
	}
	pcm, err := eng.MixSoundtrackPCM(0, 10)
	if err != nil {
		t.Fatalf("MixSoundtrackPCM: %v", err)
	}
	if len(pcm) != 0 {
		t.Fatalf("expected empty PCM for silent composition, got %d samples", len(pcm))
	}
}

func TestAudioEnvelopeTrimRateAndVideoAudioSync(t *testing.T) {
	t.Run("DynamicVolumeEnvelopeAndExactZero", func(t *testing.T) {
		entry := testdataPath("audio_video", "envelope.tsx")
		eng, err := LoadFile(entry, Options{})
		if err != nil {
			t.Fatalf("LoadFile(%s): %v", entry, err)
		}
		if !eng.HasAudio() {
			t.Fatalf("expected HasAudio() == true for <Audio>")
		}
		pcm, err := eng.MixSoundtrackPCM(0, 30)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		if len(pcm) == 0 {
			t.Fatalf("expected non-empty PCM")
		}
		rmsFirst, _ := rmsInt16Range(pcm, 4800, 19200)
		rmsSecond, peakSecond := rmsInt16Range(pcm, 28800, 45600)
		if rmsFirst < 0.25 {
			t.Fatalf("expected strong signal in first half, got rms=%.4f", rmsFirst)
		}
		if peakSecond != 0 || rmsSecond != 0 {
			t.Fatalf("expected exact silence when volume(f) returns 0, got rms=%.6f peak=%d", rmsSecond, peakSecond)
		}
	})

	t.Run("TrimAndPlaybackRate", func(t *testing.T) {
		entry := testdataPath("audio_video", "trim_rate.tsx")
		eng, err := LoadFile(entry, Options{})
		if err != nil {
			t.Fatalf("LoadFile(%s): %v", entry, err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 30)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		rmsActive, _ := rmsInt16Range(pcm, 1000, 8000)
		_, peakAfter := rmsInt16Range(pcm, 12000, 40000)
		if rmsActive < 0.2 {
			t.Fatalf("expected loud trimmed+2x audio in [0..0.2s], got rms=%.4f", rmsActive)
		}
		if peakAfter != 0 {
			t.Fatalf("expected silence after trimmed end at 2x speed, got peak=%d", peakAfter)
		}
	})

	t.Run("VideoEmbeddedAudioSyncAndMute", func(t *testing.T) {
		mp4Path := makeTestMP4WithAudio(t, t.TempDir())
		entry := testdataPath("audio_video", "video_sync.tsx")

		eng, err := LoadFile(entry, Options{
			Props: map[string]any{"videoPath": mp4Path, "muteVideo": false},
		})
		if err != nil {
			t.Fatalf("LoadFile unmuted video: %v", err)
		}
		if !eng.HasAudio() {
			t.Fatalf("expected HasAudio() == true for <Video>")
		}
		pcm, err := eng.MixSoundtrackPCM(0, 12)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		rms, _ := rmsInt16Range(pcm, 2400, 18000)
		if rms < 0.03 {
			t.Fatalf("expected non-zero embedded video audio, got rms=%.4f", rms)
		}
		if _, err := render.Still(eng.Composition(), 2, render.Options{}); err != nil {
			t.Fatalf("render.Still on <Video>: %v", err)
		}

		engMuted, err := LoadFile(entry, Options{
			Props: map[string]any{"videoPath": mp4Path, "muteVideo": true},
		})
		if err != nil {
			t.Fatalf("LoadFile muted video: %v", err)
		}
		pcmMuted, err := engMuted.MixSoundtrackPCM(0, 12)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM muted: %v", err)
		}
		if len(pcmMuted) != 0 {
			t.Fatalf("expected empty PCM when <Video muted />, got %d samples", len(pcmMuted))
		}
	})
}

func TestAudioSidechainDuckingAndCarving(t *testing.T) {
	entry := testdataPath("audio_video", "ducking.tsx")

	sampleAt := func(sec float64) int {
		return int(sec * float64(playerSampleRate))
	}

	t.Run("ShorthandBusDucking", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{Props: map[string]any{"mode": "shorthand"}})
		if err != nil {
			t.Fatalf("LoadFile: %v", err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 70)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		// Voice runs frames [20..40) = [0.67s..1.33s).
		rmsBefore, _ := rmsInt16Range(pcm, sampleAt(0.1), sampleAt(0.5))
		rmsDuring, _ := rmsInt16Range(pcm, sampleAt(0.85), sampleAt(1.25))
		rmsAfter, _ := rmsInt16Range(pcm, sampleAt(2.0), sampleAt(2.3))

		if rmsBefore < 0.30 {
			t.Fatalf("expected strong BGM before voice, got rms=%.4f", rmsBefore)
		}
		if rmsDuring > rmsBefore*0.45 {
			t.Fatalf("expected BGM ducked during voice: before=%.4f during=%.4f", rmsBefore, rmsDuring)
		}
		if rmsAfter < rmsBefore*0.85 {
			t.Fatalf("expected BGM recovered after voice: before=%.4f after=%.4f", rmsBefore, rmsAfter)
		}
	})

	t.Run("FullOptionsWithGainDbAndCarve", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{Props: map[string]any{"mode": "options"}})
		if err != nil {
			t.Fatalf("LoadFile: %v", err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 70)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		rmsBefore, _ := rmsInt16Range(pcm, sampleAt(0.1), sampleAt(0.5))
		rmsDuring, _ := rmsInt16Range(pcm, sampleAt(0.85), sampleAt(1.25))
		rmsAfter, _ := rmsInt16Range(pcm, sampleAt(1.8), sampleAt(2.2))

		if rmsDuring > rmsBefore*0.35 {
			t.Fatalf("expected -14 dB ducking during voice: before=%.4f during=%.4f", rmsBefore, rmsDuring)
		}
		if rmsAfter < rmsBefore*0.9 {
			t.Fatalf("expected fast release recovery: before=%.4f after=%.4f", rmsBefore, rmsAfter)
		}
	})

	t.Run("PureSpectralCarving", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{Props: map[string]any{"mode": "carve"}})
		if err != nil {
			t.Fatalf("LoadFile: %v", err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 70)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		rmsBefore, _ := rmsInt16Range(pcm, sampleAt(0.1), sampleAt(0.5))
		rmsDuring, _ := rmsInt16Range(pcm, sampleAt(0.85), sampleAt(1.25))
		rmsAfter, _ := rmsInt16Range(pcm, sampleAt(1.7), sampleAt(2.1))

		// 2200 Hz BGM tone carved by -12 dB even with wideband gain=1.0.
		if rmsDuring > rmsBefore*0.45 {
			t.Fatalf("expected vocal presence band carved: before=%.4f during=%.4f", rmsBefore, rmsDuring)
		}
		if rmsAfter < rmsBefore*0.9 {
			t.Fatalf("expected uncarved recovery after voice: before=%.4f after=%.4f", rmsBefore, rmsAfter)
		}
	})

	t.Run("ChainedMultiBusDucking", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{Props: map[string]any{"mode": "chained"}})
		if err != nil {
			t.Fatalf("LoadFile: %v", err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 70)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		// Voice [0.5s..1.0s), SFX [1.33s..1.83s) — BGM should duck during BOTH windows and recover in between.
		rmsStart, _ := rmsInt16Range(pcm, sampleAt(0.1), sampleAt(0.35))
		rmsVoice, _ := rmsInt16Range(pcm, sampleAt(0.65), sampleAt(0.95))
		rmsGap, _ := rmsInt16Range(pcm, sampleAt(1.15), sampleAt(1.25))
		rmsSfx, _ := rmsInt16Range(pcm, sampleAt(1.48), sampleAt(1.78))

		if rmsVoice > rmsStart*0.35 {
			t.Fatalf("expected BGM ducked by voice bus: start=%.4f voice=%.4f", rmsStart, rmsVoice)
		}
		if rmsGap < rmsStart*0.8 {
			t.Fatalf("expected BGM recovered between voice and sfx: start=%.4f gap=%.4f", rmsStart, rmsGap)
		}
		if rmsSfx > rmsStart*0.35 {
			t.Fatalf("expected BGM ducked by sfx bus: start=%.4f sfx=%.4f", rmsStart, rmsSfx)
		}
	})

	t.Run("FunctionalAssetsDuck", func(t *testing.T) {
		eng, err := LoadFile(entry, Options{Props: map[string]any{"mode": "assets_duck"}})
		if err != nil {
			t.Fatalf("LoadFile: %v", err)
		}
		pcm, err := eng.MixSoundtrackPCM(0, 70)
		if err != nil {
			t.Fatalf("MixSoundtrackPCM: %v", err)
		}
		rmsBefore, _ := rmsInt16Range(pcm, sampleAt(0.1), sampleAt(0.5))
		rmsDuring, _ := rmsInt16Range(pcm, sampleAt(0.85), sampleAt(1.3))
		rmsAfter, _ := rmsInt16Range(pcm, sampleAt(1.7), sampleAt(2.2))

		if rmsBefore < 0.30 {
			t.Fatalf("expected full BGM before voice: rms=%.4f", rmsBefore)
		}
		if rmsDuring > rmsBefore*0.30 {
			t.Fatalf("expected assets.duck attenuation (~0.2x): before=%.4f during=%.4f", rmsBefore, rmsDuring)
		}
		if rmsAfter < rmsBefore*0.9 {
			t.Fatalf("expected recovery after voice: before=%.4f after=%.4f", rmsBefore, rmsAfter)
		}
	})
}
