package audio

import (
	"math"
	"testing"

	hkaudio "github.com/AnonTokyoLabs/haruhikage/audio"
)

func makeStereoSine(rate int, durSec, freqHz, amp float64) []float32 {
	n := int(math.Round(durSec * float64(rate)))
	out := make([]float32, n*2)
	for i := range n {
		v := float32(amp * math.Sin(2*math.Pi*freqHz*float64(i)/float64(rate)))
		out[2*i], out[2*i+1] = v, v
	}
	return out
}

func rmsStereoRange(buf []float32, rate int, startSec, endSec float64) float64 {
	s0 := max(0, int(math.Round(startSec*float64(rate))))
	s1 := min(len(buf)/2, int(math.Round(endSec*float64(rate))))
	if s1 <= s0 {
		return 0
	}
	var sum float64
	for i := s0; i < s1; i++ {
		l := float64(buf[2*i])
		r := float64(buf[2*i+1])
		sum += 0.5 * (l*l + r*r)
	}
	return math.Sqrt(sum / float64(s1-s0))
}

func TestApplyDuckingEnvelope(t *testing.T) {
	const rate = 48000
	target := makeStereoSine(rate, 2.5, 440, 0.8)
	sidechain := make([]float32, len(target))
	// Voice burst in [0.5s, 1.5s) at amplitude 0.5 (~ -9 dBFS RMS).
	burstStart := int(0.5 * rate)
	burstEnd := int(1.5 * rate)
	for i := burstStart; i < burstEnd; i++ {
		v := float32(0.5 * math.Sin(2*math.Pi*300*float64(i)/float64(rate)))
		sidechain[2*i], sidechain[2*i+1] = v, v
	}

	cfg := DuckConfig{
		Gain: 0.2, HasGain: true,
		ThresholdDb: -30, HasThresholdDb: true,
		AttackMs: 40, HasAttackMs: true,
		HoldMs: 150, HasHoldMs: true,
		ReleaseMs: 150, HasReleaseMs: true,
		LookaheadMs: 25, HasLookaheadMs: true,
	}
	ApplyDuckingInPlace(target, sidechain, rate, cfg)

	rmsBefore := rmsStereoRange(target, rate, 0.1, 0.35)
	rmsDuring := rmsStereoRange(target, rate, 0.7, 1.4)
	rmsHold := rmsStereoRange(target, rate, 1.52, 1.62)
	rmsAfter := rmsStereoRange(target, rate, 2.1, 2.4)

	wantFull := 0.8 / math.Sqrt2
	wantDucked := wantFull * 0.2

	if math.Abs(rmsBefore-wantFull) > 0.02 {
		t.Fatalf("rmsBefore=%.4f, want ~%.4f", rmsBefore, wantFull)
	}
	if math.Abs(rmsDuring-wantDucked) > 0.02 {
		t.Fatalf("rmsDuring=%.4f, want ~%.4f", rmsDuring, wantDucked)
	}
	if rmsHold > wantDucked*1.35 {
		t.Fatalf("expected hold window to stay ducked, got rmsHold=%.4f (want <= %.4f)", rmsHold, wantDucked*1.35)
	}
	if math.Abs(rmsAfter-wantFull) > 0.03 {
		t.Fatalf("expected full release recovery, rmsAfter=%.4f want ~%.4f", rmsAfter, wantFull)
	}
}

func TestApplyDuckingSpectralCarving(t *testing.T) {
	const rate = 48000
	// Pure spectral carving: wideband Gain=1.0, Carve=-12 dB at 2200 Hz.
	cfg := DuckConfig{
		Gain: 1.0, HasGain: true,
		ThresholdDb: -30, HasThresholdDb: true,
		AttackMs: 10, HasAttackMs: true,
		HoldMs: 20, HasHoldMs: true,
		ReleaseMs: 20, HasReleaseMs: true,
		LookaheadMs: 5, HasLookaheadMs: true,
		Carve:       true,
		CarveFreqHz: 2200,
		CarveQ:      1.0,
		CarveGainDb: -12, HasCarveGain: true,
	}
	sidechain := makeStereoSine(rate, 0.6, 500, 0.5)

	// Signal at vocal presence frequency (2200 Hz) should be carved by ~12 dB (~0.25x).
	midTarget := makeStereoSine(rate, 0.6, 2200, 0.8)
	ApplyDuckingInPlace(midTarget, sidechain, rate, cfg)
	midRMS := rmsStereoRange(midTarget, rate, 0.2, 0.5)

	// Bass signal (120 Hz) should remain nearly untouched (~1.0x).
	bassTarget := makeStereoSine(rate, 0.6, 120, 0.8)
	ApplyDuckingInPlace(bassTarget, sidechain, rate, cfg)
	bassRMS := rmsStereoRange(bassTarget, rate, 0.2, 0.5)

	fullRMS := 0.8 / math.Sqrt2
	if midRMS > fullRMS*0.35 {
		t.Fatalf("expected 2200 Hz band carved (~0.25x of %.4f), got %.4f", fullRMS, midRMS)
	}
	if bassRMS < fullRMS*0.85 {
		t.Fatalf("expected 120 Hz bass preserved (>0.85x of %.4f), got %.4f", fullRMS, bassRMS)
	}
}

func TestDuckPCMResampling(t *testing.T) {
	target := hkaudio.NewSound(48000, 2, makeStereoSine(48000, 1.0, 440, 0.8))
	// Mono 24 kHz sidechain active across the entire second half [0.5s, 1.0s).
	scSamples := make([]float32, 24000)
	for i := 12000; i < 24000; i++ {
		scSamples[i] = float32(0.5 * math.Sin(2*math.Pi*300*float64(i)/24000.0))
	}
	sidechain := hkaudio.NewSound(24000, 1, scSamples)

	out := DuckPCM(target, sidechain, DuckConfig{
		GainDb: -12, HasGainDb: true,
		AttackMs: 20, HasAttackMs: true,
		LookaheadMs: 10, HasLookaheadMs: true,
	})
	if out.SampleRate() != 48000 || out.Channels() != 2 || out.FrameCount() != 48000 {
		t.Fatalf("unexpected DuckPCM output format: rate=%d ch=%d samples=%d", out.SampleRate(), out.Channels(), out.FrameCount())
	}
	rmsFirst := rmsStereoRange(out.Samples(), 48000, 0.05, 0.4)
	rmsSecond := rmsStereoRange(out.Samples(), 48000, 0.65, 0.95)
	if rmsFirst < 0.5 || rmsSecond > rmsFirst*0.35 {
		t.Fatalf("expected second half ducked by -12 dB: first=%.4f second=%.4f", rmsFirst, rmsSecond)
	}
}
