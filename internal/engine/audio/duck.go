package audio

import (
	"math"
)

// DuckConfig configures sidechain auto-ducking and optional spectral vocal-presence
// carving applied to a 48 kHz stereo target buffer driven by a sidechain signal.
type DuckConfig struct {
	// Gain is the target linear gain multiplier in [0, 1] when fully ducked.
	// Ignored if HasGainDb is true. Defaults to 0.25 (~ -12 dB) when unset.
	Gain      float64
	HasGain   bool
	GainDb    float64
	HasGainDb bool

	// ThresholdDb is the sidechain RMS detector threshold in dBFS (default -32).
	ThresholdDb    float64
	HasThresholdDb bool

	// KneeDb is the soft-knee width in dB around ThresholdDb (default 6).
	KneeDb    float64
	HasKneeDb bool

	// AttackMs is the exponential fade-down time constant in ms (default 60).
	AttackMs    float64
	HasAttackMs bool

	// HoldMs holds the ducked level across short speech pauses in ms (default 180).
	HoldMs    float64
	HasHoldMs bool

	// ReleaseMs is the exponential recovery time constant in ms (default 320).
	ReleaseMs    float64
	HasReleaseMs bool

	// LookaheadMs looks ahead in the sidechain signal so ducking starts slightly
	// before a vocal transient hits (default 25).
	LookaheadMs    float64
	HasLookaheadMs bool

	// Carve enables dynamic mid-band vocal-presence EQ carving proportional to
	// ducking depth, dipping the target music around CarveFreqHz when voice is active.
	Carve         bool
	CarveFreqHz   float64 // default 2200 Hz
	CarveQ        float64 // default 0.85
	CarveGainDb   float64 // default -6 dB (attenuation)
	HasCarveGain  bool
}

// ResolvedDuckConfig holds normalized, clamped parameters ready for DSP execution.
type ResolvedDuckConfig struct {
	TargetGain  float64
	ThresholdDb float64
	KneeDb      float64
	AttackMs    float64
	HoldMs      float64
	ReleaseMs   float64
	LookaheadMs float64
	Carve       bool
	CarveFreqHz float64
	CarveQ      float64
	CarveGainDb float64
}

// Resolve applies studio-grade defaults and clamps all parameters to safe ranges.
func (c DuckConfig) Resolve(sampleRate int) ResolvedDuckConfig {
	if sampleRate <= 0 {
		sampleRate = 48000
	}
	targetGain := 0.25 // ~ -12 dB
	if c.HasGainDb {
		targetGain = math.Pow(10, c.GainDb/20.0)
	} else if c.HasGain {
		targetGain = c.Gain
	}
	targetGain = min(max(targetGain, 0), 1)

	thresholdDb := -32.0
	if c.HasThresholdDb {
		thresholdDb = c.ThresholdDb
	}
	kneeDb := 6.0
	if c.HasKneeDb {
		kneeDb = max(0, c.KneeDb)
	}
	attackMs := 60.0
	if c.HasAttackMs {
		attackMs = max(0, c.AttackMs)
	}
	holdMs := 180.0
	if c.HasHoldMs {
		holdMs = max(0, c.HoldMs)
	}
	releaseMs := 320.0
	if c.HasReleaseMs {
		releaseMs = max(0, c.ReleaseMs)
	}
	lookaheadMs := 25.0
	if c.HasLookaheadMs {
		lookaheadMs = max(0, c.LookaheadMs)
	}

	carveFreq := c.CarveFreqHz
	if carveFreq <= 0 {
		carveFreq = 2200.0
	}
	maxFreq := float64(sampleRate) * 0.45
	carveFreq = min(max(carveFreq, 100.0), maxFreq)

	carveQ := c.CarveQ
	if carveQ <= 0 {
		carveQ = 0.85
	}
	carveQ = min(max(carveQ, 0.1), 10.0)

	carveGainDb := -6.0
	if c.HasCarveGain {
		carveGainDb = min(max(c.CarveGainDb, -24.0), 0.0)
	}

	return ResolvedDuckConfig{
		TargetGain:  targetGain,
		ThresholdDb: thresholdDb,
		KneeDb:      kneeDb,
		AttackMs:    attackMs,
		HoldMs:      holdMs,
		ReleaseMs:   releaseMs,
		LookaheadMs: lookaheadMs,
		Carve:       c.Carve,
		CarveFreqHz: carveFreq,
		CarveQ:      carveQ,
		CarveGainDb: carveGainDb,
	}
}

// ComputeDuckDepth computes the per-sample sidechain ducking depth in [0, 1]
// (0 = unducked, 1 = fully ducked) from an interleaved stereo sidechain buffer.
func ComputeDuckDepth(sidechain []float32, sampleRate int, cfg DuckConfig) []float32 {
	n := len(sidechain) / 2
	if n <= 0 {
		return nil
	}
	rc := cfg.Resolve(sampleRate)
	if sampleRate <= 0 {
		sampleRate = 48000
	}

	// 10 ms sliding-window RMS detector so vocal zero-crossings do not flutter.
	winLen := max(1, int(math.Round(0.010*float64(sampleRate))))
	rms := make([]float64, n)
	var winSum float64
	energy := make([]float64, n)
	for i := range n {
		l := float64(sidechain[2*i])
		r := float64(sidechain[2*i+1])
		e := 0.5 * (l*l + r*r)
		energy[i] = e
		winSum += e
		if i >= winLen {
			winSum -= energy[i-winLen]
		}
		if winSum < 0 {
			winSum = 0
		}
		denom := float64(min(i+1, winLen))
		rms[i] = math.Sqrt(winSum / denom)
	}

	lookaheadSamples := int(math.Round(rc.LookaheadMs * 0.001 * float64(sampleRate)))
	holdSamples := int(math.Round(rc.HoldMs * 0.001 * float64(sampleRate)))
	attackSamples := rc.AttackMs * 0.001 * float64(sampleRate)
	releaseSamples := rc.ReleaseMs * 0.001 * float64(sampleRate)

	attackCoeff := 1.0
	if attackSamples > 0 {
		attackCoeff = 1.0 - math.Exp(-2.2/attackSamples)
	}
	releaseCoeff := 1.0
	if releaseSamples > 0 {
		releaseCoeff = 1.0 - math.Exp(-2.2/releaseSamples)
	}

	kneeLo := rc.ThresholdDb - rc.KneeDb*0.5
	kneeHi := rc.ThresholdDb + rc.KneeDb*0.5

	depthOut := make([]float32, n)
	var depth, heldDepth float64
	holdRemaining := 0

	for i := range n {
		probe := min(n-1, i+lookaheadSamples)
		v := rms[probe]
		var active float64
		if v > 1e-9 {
			db := 20.0 * math.Log10(v)
			if rc.KneeDb <= 0 {
				if db >= rc.ThresholdDb {
					active = 1.0
				}
			} else if db >= kneeHi {
				active = 1.0
			} else if db > kneeLo {
				u := (db - kneeLo) / rc.KneeDb
				active = u * u * (3.0 - 2.0*u)
			}
		}

		var desired float64
		if active > 0.01 {
			if active >= heldDepth || holdRemaining <= 0 {
				heldDepth = active
			}
			holdRemaining = holdSamples
			desired = max(active, heldDepth)
		} else if holdRemaining > 0 {
			holdRemaining--
			desired = heldDepth
		} else {
			heldDepth = 0
			desired = 0
		}

		if desired > depth {
			depth += (desired - depth) * attackCoeff
		} else {
			depth += (desired - depth) * releaseCoeff
		}
		if depth < 1e-6 {
			depth = 0
		} else if depth > 1.0 {
			depth = 1.0
		}
		depthOut[i] = float32(depth)
	}
	return depthOut
}

// ApplyDuckingInPlace attenuates an interleaved stereo target buffer using the
// sidechain trigger signal, optionally applying dynamic vocal-presence EQ carving.
func ApplyDuckingInPlace(target, sidechain []float32, sampleRate int, cfg DuckConfig) {
	n := min(len(target), len(sidechain)) / 2
	if n <= 0 {
		return
	}
	rc := cfg.Resolve(sampleRate)
	if sampleRate <= 0 {
		sampleRate = 48000
	}
	depths := ComputeDuckDepth(sidechain[:n*2], sampleRate, cfg)
	if len(depths) == 0 {
		return
	}

	gainDrop := 1.0 - rc.TargetGain
	if !rc.Carve || rc.CarveGainDb >= -1e-4 {
		for i := range n {
			d := float64(depths[i])
			if d == 0 {
				continue
			}
			g := float32(1.0 - d*gainDrop)
			target[2*i] *= g
			target[2*i+1] *= g
		}
		return
	}

	// Peaking EQ biquad (Audio EQ Cookbook) for vocal-presence carving.
	b0, b1, b2, a1, a2 := peakingBiquad(float64(sampleRate), rc.CarveFreqHz, rc.CarveQ, rc.CarveGainDb)
	var z1L, z2L, z1R, z2R float64
	for i := range n {
		dryL := float64(target[2*i])
		dryR := float64(target[2*i+1])

		// Direct Form II Transposed keeps filter state continuous even during
		// quiet sections so crossfading by depth never clicks.
		wetL := b0*dryL + z1L
		z1L = b1*dryL - a1*wetL + z2L
		z2L = b2*dryL - a2*wetL

		wetR := b0*dryR + z1R
		z1R = b1*dryR - a1*wetR + z2R
		z2R = b2*dryR - a2*wetR

		d := float64(depths[i])
		if d == 0 {
			continue
		}
		g := 1.0 - d*gainDrop
		target[2*i] = float32((dryL*(1.0-d) + wetL*d) * g)
		target[2*i+1] = float32((dryR*(1.0-d) + wetR*d) * g)
	}
}

func peakingBiquad(sampleRate, freqHz, q, gainDb float64) (b0, b1, b2, a1, a2 float64) {
	a := math.Pow(10.0, gainDb/40.0)
	w0 := 2.0 * math.Pi * freqHz / sampleRate
	cosW := math.Cos(w0)
	alpha := math.Sin(w0) / (2.0 * q)

	nb0 := 1.0 + alpha*a
	nb1 := -2.0 * cosW
	nb2 := 1.0 - alpha*a
	na0 := 1.0 + alpha/a
	na1 := -2.0 * cosW
	na2 := 1.0 - alpha/a

	invA0 := 1.0 / na0
	return nb0 * invA0, nb1 * invA0, nb2 * invA0, na1 * invA0, na2 * invA0
}

// DuckPCM returns a new stereo PCM with sidechain ducking/carving applied to target
// driven by sidechain (automatically resampling/converting channels to target's rate).
func DuckPCM(target, sidechain *PCM, cfg DuckConfig) *PCM {
	if target == nil || len(target.Samples) == 0 || target.Rate <= 0 || target.Channels <= 0 {
		return target
	}
	rate := target.Rate
	nFrames := target.SampleCount()
	out := toStereoFloat32(target, nFrames, rate)
	if sidechain == nil || len(sidechain.Samples) == 0 || sidechain.Rate <= 0 || sidechain.Channels <= 0 {
		return &PCM{Rate: rate, Channels: 2, Samples: out}
	}
	sc := toStereoFloat32(sidechain, nFrames, rate)
	ApplyDuckingInPlace(out, sc, rate, cfg)
	for i, x := range out {
		out[i] = min(max(x, -1), 1)
	}
	return &PCM{Rate: rate, Channels: 2, Samples: out}
}

func toStereoFloat32(src *PCM, nFrames, dstRate int) []float32 {
	out := make([]float32, nFrames*2)
	srcFrames := src.SampleCount()
	if srcFrames == 0 {
		return out
	}
	if src.Rate == dstRate {
		limit := min(nFrames, srcFrames)
		if src.Channels == 1 {
			for i := range limit {
				v := src.Samples[i]
				out[2*i], out[2*i+1] = v, v
			}
		} else {
			copy(out[:limit*2], src.Samples[:limit*2])
		}
		return out
	}
	ratio := float64(src.Rate) / float64(dstRate)
	for i := range nFrames {
		pos := float64(i) * ratio
		idx := int(pos)
		if idx >= srcFrames {
			break
		}
		frac := float32(pos - float64(idx))
		idx1 := min(idx+1, srcFrames-1)
		var l0, r0, l1, r1 float32
		if src.Channels == 1 {
			l0, r0 = src.Samples[idx], src.Samples[idx]
			l1, r1 = src.Samples[idx1], src.Samples[idx1]
		} else {
			l0, r0 = src.Samples[2*idx], src.Samples[2*idx+1]
			l1, r1 = src.Samples[2*idx1], src.Samples[2*idx1+1]
		}
		out[2*i] = l0 + (l1-l0)*frac
		out[2*i+1] = r0 + (r1-r0)*frac
	}
	return out
}
