package engine

import (
	"testing"

	"github.com/egoist/mygo/plugins/render"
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
