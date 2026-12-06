package engine

import (
	"math"

	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

const synthSampleRate = 48000
const trackExpiredErr = "assets.track builder used after callback returned"

// SynthesizeTrack runs a JS track builder callback once during setup() to mix
// frame-accurate stereo music + SFX into a single normalized *render.Sound.
func (a *AssetRegistry) SynthesizeTrack(vm *workerVM, durationSec float64, buildFn engine.Value) (int64, error) {
	if durationSec <= 0 {
		durationSec = 10.0
	}
	frames := max(1, int(math.Round(durationSec*synthSampleRate)))
	buf := make([]float64, frames*2)
	alive := true
	defer func() { alive = false }()

	addSample := func(i int, l, r float64) {
		if i >= 0 && i < frames {
			buf[i*2] += l
			buf[i*2+1] += r
		}
	}

	var rngState uint64 = 0x9e3779b97f4a7c15
	nextNoise := func() float64 {
		rngState ^= rngState << 13
		rngState ^= rngState >> 7
		rngState ^= rngState << 17
		return (float64(rngState>>11)/(1<<53))*2.0 - 1.0
	}

	synthNote := func(startSec, durSec, freq, freqEnd, gain, attack, pan, duty float64, wave, envMode string) {
		if durSec <= 0 || gain == 0 {
			return
		}
		if duty <= 0 || duty >= 1 {
			duty = 0.5
		}
		startIdx := int(math.Round(startSec * synthSampleRate))
		n := int(math.Round(durSec * synthSampleRate))
		if attack <= 0 {
			attack = min(0.005, durSec*0.18)
		}
		panL, panR := math.Cos((pan+1)*math.Pi/4), math.Sin((pan+1)*math.Pi/4)
		phase, lp := 0.0, 0.0

		for k := range n {
			idx := startIdx + k
			if idx < 0 || idx >= frames {
				continue
			}
			t := float64(k) / synthSampleRate
			p := float64(k) / float64(max(n, 1))
			f := freq
			if freqEnd > 0 {
				f = freq * math.Pow(freqEnd/max(freq, 1), p)
			}
			phase += 2 * math.Pi * f / synthSampleRate

			var sample float64
			switch wave {
			case "triangle":
				sample = (2 / math.Pi) * math.Asin(math.Sin(phase))
			case "square", "pulse":
				frac := math.Mod(phase/(2*math.Pi), 1.0)
				if frac < 0 {
					frac += 1
				}
				if frac < duty {
					sample = 0.72
				} else {
					sample = -0.72
				}
			case "saw":
				sample = (math.Mod(phase/(2*math.Pi), 1.0)*2.0 - 1.0) * 0.7
			case "noise":
				alpha := min(max(f/(synthSampleRate*0.25), 0.02), 0.95)
				lp += alpha * (nextNoise() - lp)
				sample = lp
			default:
				sample = math.Sin(phase) + 0.2*math.Sin(phase*2)
			}

			env := 1.0
			if t < attack {
				env = t / attack
			} else if envMode == "sustain" {
				env = 1.0 - smoothstepF(0.86, 1.0, p)
			} else {
				rem := (t - attack) / max(durSec-attack, 0.001)
				env = math.Exp(-4.5*rem) * (1.0 - smoothstepF(0.88, 1.0, p))
			}
			val := sample * env * gain
			addSample(idx, val*panL, val*panR)
		}
	}

	gv := func(fn func(*engine.Realm, []engine.Value) error) any {
		return guardedVoid(&alive, trackExpiredErr, fn)
	}

	trackAPI := map[string]any{
		"note": gv(func(r *engine.Realm, args []engine.Value) error {
			oVal := moejs.Arg(args, 1)
			if !oVal.IsObject() {
				return nil
			}
			o := oVal.AsObject()
			freq := propFloatOr(r, o, "freq", 440)
			if freq <= 0 {
				freq = 440
			}
			dur := propFloatOr(r, o, "duration", 0.25)
			if dur <= 0 {
				dur = 0.25
			}
			synthNote(
				argNum(r, args, 0, 0), dur, freq,
				propFloatOr(r, o, "freqEnd", 0),
				propFloatOr(r, o, "gain", 0.22),
				propFloatOr(r, o, "attack", 0),
				propFloatOr(r, o, "pan", 0),
				propFloatOr(r, o, "duty", 0),
				propStrOr(r, o, "wave", ""),
				propStrOr(r, o, "env", ""),
			)
			return nil
		}),

		"mute": gv(func(r *engine.Realm, args []engine.Value) error {
			t0, dur := argNum(r, args, 0, 0), argNum(r, args, 1, 0)
			s := max(0, int(math.Round(t0*synthSampleRate)))
			e := min(frames, int(math.Round((t0+dur)*synthSampleRate)))
			clear(buf[s*2 : e*2])
			return nil
		}),

		"chord": gv(func(r *engine.Realm, args []engine.Value) error {
			freqs, err := jsFloatSlice(r, moejs.Arg(args, 1))
			if err != nil {
				return err
			}
			wave, dur, gain, attack := "sine", 1.0, 0.14, 0.04
			if a2 := moejs.Arg(args, 2); a2.IsObject() {
				o := a2.AsObject()
				if w := propStrOr(r, o, "wave", ""); w != "" {
					wave = w
				}
				if d := propFloatOr(r, o, "duration", 0); d > 0 {
					dur = d
				}
				gain = propFloatOr(r, o, "gain", gain)
				if at := propFloatOr(r, o, "attack", 0); at > 0 {
					attack = at
				}
			}
			startSec := argNum(r, args, 0, 0)
			perGain := gain / math.Sqrt(float64(max(len(freqs), 1)))
			for i, f := range freqs {
				pan := 0.0
				if len(freqs) > 1 {
					pan = -0.35 + 0.7*float64(i)/float64(len(freqs)-1)
				}
				synthNote(startSec, dur, f, 0, perGain, attack, pan, 0.5, wave, "")
			}
			return nil
		}),

		"kick": gv(func(r *engine.Realm, args []engine.Value) error {
			synthNote(argNum(r, args, 0, 0), 0.22, 150, 42, argNum(r, args, 1, 0.45), 0.002, 0, 0.5, "sine", "")
			return nil
		}),

		"snare": gv(func(r *engine.Realm, args []engine.Value) error {
			t0, gain, dur := argNum(r, args, 0, 0), argNum(r, args, 1, 0.30), 0.16
			if moejs.Arg(args, 2).IsTrue() {
				dur = 0.34 // 80s gated-reverb snare
			}
			synthNote(t0, dur, 3400, 1200, gain, 0.002, 0, 0.5, "noise", "")
			synthNote(t0, 0.09, 210, 130, gain*0.55, 0.002, 0, 0.5, "triangle", "")
			return nil
		}),

		"hat": gv(func(r *engine.Realm, args []engine.Value) error {
			dur := 0.05
			if moejs.Arg(args, 2).IsTrue() {
				dur = 0.18
			}
			synthNote(argNum(r, args, 0, 0), dur, 9000, 7500, argNum(r, args, 1, 0.12), 0.001, 0.15, 0.5, "noise", "")
			return nil
		}),

		"whoosh": gv(func(r *engine.Realm, args []engine.Value) error {
			dur := argNum(r, args, 1, 0.35)
			synthNote(argNum(r, args, 0, 0), dur, 400, 2600, argNum(r, args, 2, 0.22), dur*0.35, 0, 0.5, "noise", "")
			return nil
		}),

		"pop": gv(func(r *engine.Realm, args []engine.Value) error {
			freq := argNum(r, args, 1, 520)
			synthNote(argNum(r, args, 0, 0), 0.085, freq*0.65, freq*1.45, argNum(r, args, 2, 0.28), 0.002, 0, 0.5, "sine", "")
			return nil
		}),

		"boing": gv(func(r *engine.Realm, args []engine.Value) error {
			freq := argNum(r, args, 1, 260)
			synthNote(argNum(r, args, 0, 0), 0.28, freq, freq*2.1, argNum(r, args, 2, 0.28), 0.004, 0, 0.5, "triangle", "")
			return nil
		}),

		"click": gv(func(r *engine.Realm, args []engine.Value) error {
			freq := argNum(r, args, 1, 1400)
			synthNote(argNum(r, args, 0, 0), 0.025, freq, freq*0.7, argNum(r, args, 2, 0.22), 0.001, 0, 0.5, "triangle", "")
			return nil
		}),

		"sparkle": gv(func(r *engine.Realm, args []engine.Value) error {
			t0, gain := argNum(r, args, 0, 0), argNum(r, args, 1, 0.18)
			for i, f := range [...]float64{1046.5, 1318.5, 1568.0, 2093.0} {
				synthNote(t0+float64(i)*0.045, 0.22, f, 0, gain, 0.003, -0.3+0.2*float64(i), 0.5, "sine", "")
			}
			return nil
		}),

		"sample": gv(func(r *engine.Realm, args []engine.Value) error {
			id, ok := extractAssetID(r, moejs.Arg(args, 1), "sound")
			if !ok {
				return nil
			}
			pcm, found := a.SoundPCM(id)
			if !found || len(pcm.Samples) == 0 {
				return nil
			}
			gain, rate, srcStart, durSec, pan := 1.0, 1.0, 0.0, 0.0, 0.0
			if a2 := moejs.Arg(args, 2); a2.IsObject() {
				o := a2.AsObject()
				gain = propFloatOr(r, o, "gain", 1.0)
				if v := propFloatOr(r, o, "rate", 1.0); v > 0 {
					rate = v
				}
				if v := propFloatOr(r, o, "startSec", 0); v >= 0 {
					srcStart = v
				}
				if v := propFloatOr(r, o, "durationSec", 0); v > 0 {
					durSec = v
				}
				pan = min(max(propFloatOr(r, o, "pan", 0), -1), 1)
			}
			srcFrames := len(pcm.Samples) / pcm.Channels
			srcStartF := srcStart * float64(pcm.Rate)
			step := (float64(pcm.Rate) / synthSampleRate) * rate
			maxOut := int(math.Floor((float64(srcFrames) - srcStartF) / max(step, 1e-6)))
			if durSec > 0 {
				maxOut = min(maxOut, int(math.Round(durSec*synthSampleRate)))
			}
			if maxOut <= 0 {
				return nil
			}
			panL, panR := math.Cos((pan+1)*math.Pi/4), math.Sin((pan+1)*math.Pi/4)
			dstStart := int(math.Round(argNum(r, args, 0, 0) * synthSampleRate))
			for k := range maxOut {
				di := dstStart + k
				if di < 0 || di >= frames {
					continue
				}
				sp := srcStartF + float64(k)*step
				si := int(sp)
				if si < 0 || si+1 >= srcFrames {
					break
				}
				frac := sp - float64(si)
				var sl, sr float64
				if pcm.Channels == 1 {
					v := float64(pcm.Samples[si])*(1-frac) + float64(pcm.Samples[si+1])*frac
					sl, sr = v, v
				} else {
					sl = float64(pcm.Samples[si*2])*(1-frac) + float64(pcm.Samples[(si+1)*2])*frac
					sr = float64(pcm.Samples[si*2+1])*(1-frac) + float64(pcm.Samples[(si+1)*2+1])*frac
				}
				addSample(di, sl*gain*panL, sr*gain*panR)
			}
			return nil
		}),
	}

	apiVal, err := vm.rt.FromGo(trackAPI)
	if err != nil {
		return 0, err
	}
	if _, err := vm.rt.CallFunction(buildFn, moejs.Undefined(), apiVal); err != nil {
		return 0, err
	}

	// Soft-clip limiter & -1 dBTP peak normalization.
	peak := 0.0
	for i, v := range buf {
		s := math.Tanh(v)
		buf[i] = s
		peak = max(peak, math.Abs(s))
	}
	scale := 1.0
	if peak > 0.89 {
		scale = 0.89 / peak
	}
	pcm := make([]float32, len(buf))
	for i, v := range buf {
		pcm[i] = float32(v * scale)
	}

	return a.registerSound(synthSampleRate, 2, pcm), nil
}

func smoothstepF(edge0, edge1, x float64) float64 {
	t := min(max((x-edge0)/max(edge1-edge0, 1e-6), 0), 1)
	return t * t * (3 - 2*t)
}
