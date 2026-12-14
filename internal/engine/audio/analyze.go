package audio

import (
	"math"

	"github.com/AnonTokyoLabs/haruhikage/math/dsp"
)

func monoSampleAt(pcm *PCM, frameIdx int) float64 {
	ch := pcm.Channels
	if ch < 1 || frameIdx < 0 || frameIdx >= len(pcm.Samples)/ch {
		return 0
	}
	if ch == 1 {
		return float64(pcm.Samples[frameIdx])
	}
	return 0.5 * (float64(pcm.Samples[frameIdx*2]) + float64(pcm.Samples[frameIdx*2+1]))
}

func computeSpectrumFrame(pcm *PCM, frame, fps float64, numSamples int, minDb, maxDb float64) []float64 {
	out := make([]float64, numSamples)
	if pcm == nil || len(pcm.Samples) == 0 || pcm.Rate <= 0 || fps <= 0 {
		return out
	}
	fftN := numSamples * 2
	re, im := make([]float64, fftN), make([]float64, fftN)
	start := int(math.Round((frame/fps)*float64(pcm.Rate))) - fftN/2
	for i := range fftN {
		re[i] = monoSampleAt(pcm, start+i) * dsp.Hann(i, fftN)
	}
	dsp.FFT(re, im)

	scale, dbSpan := 2.0/float64(fftN), maxDb-minDb
	if dbSpan <= 1e-6 {
		dbSpan = 70.0
	}
	for k := range numSamples {
		db := 20.0 * math.Log10(math.Hypot(re[k], im[k])*scale+1e-9)
		out[k] = min(max((db-minDb)/dbSpan, 0), 1)
	}
	return out
}

// ComputeSpectrum computes a Hann-windowed FFT frequency spectrum normalized into [0, 1].
func ComputeSpectrum(pcm *PCM, frame, fps float64, numSamples int, smoothing bool, minDb, maxDb float64) []float64 {
	numSamples = dsp.NextPow2Clamped(numSamples, 16, 2048)
	curr := computeSpectrumFrame(pcm, frame, fps, numSamples, minDb, maxDb)
	if smoothing && frame >= 1 {
		prev := computeSpectrumFrame(pcm, frame-1, fps, numSamples, minDb, maxDb)
		for i := range curr {
			curr[i] = 0.8*curr[i] + 0.2*prev[i]
		}
	}
	return curr
}

// ComputeWaveform extracts numSamples amplitude bars over windowSec seconds centered on frame/fps.
func ComputeWaveform(pcm *PCM, frame, fps, windowSec float64, numSamples int, signed bool) []float64 {
	if numSamples < 1 {
		numSamples = 64
	}
	numSamples = min(numSamples, 4096)
	out := make([]float64, numSamples)
	if pcm == nil || len(pcm.Samples) == 0 || pcm.Rate <= 0 || fps <= 0 || windowSec <= 0 {
		return out
	}
	totalWin := max(numSamples, int(math.Round(windowSec*float64(pcm.Rate))))
	start := int(math.Round((frame/fps)*float64(pcm.Rate))) - totalWin/2
	step := float64(totalWin) / float64(numSamples)

	for i := range numSamples {
		s0 := start + int(math.Floor(float64(i)*step))
		s1 := max(s0+1, start+int(math.Floor(float64(i+1)*step)))
		if signed {
			best, bestAbs := 0.0, 0.0
			for s := s0; s < s1; s++ {
				if v := monoSampleAt(pcm, s); math.Abs(v) > bestAbs {
					best, bestAbs = v, math.Abs(v)
				}
			}
			out[i] = best
		} else {
			sumSq := 0.0
			for s := s0; s < s1; s++ {
				v := monoSampleAt(pcm, s)
				sumSq += v * v
			}
			out[i] = min(math.Sqrt(sumSq/float64(s1-s0)), 1)
		}
	}
	return out
}
