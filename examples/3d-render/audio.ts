import type { AssetsLoader } from "@anonmotion/core";
import { midiHz as midiToHz } from "../shared/audio";
import { mulberry32 as makeRng } from "../shared/math";
import cues from "./cues.json";
import events from "./out/events.json";

// F major 120 BPM progression: Imaj9 - vi9 - IVmaj9 - V6/9 | Imaj9 (hero) | Imaj9 (tagline)
const CHORDS_F: number[][] = [
  [65, 69, 72, 76, 79], // Fmaj9 (0..2s)
  [62, 65, 69, 72, 76], // Dm9 (2..4s)
  [58, 62, 65, 69, 72], // Bbmaj9 (4..6s)
  [65, 69, 72, 76, 79], // Fmaj9 hero (6..8s)
  [65, 69, 72, 76, 79], // Fmaj9 outro (8..10s)
];
const BASS_ROOTS = [41, 38, 34, 41, 41];

function chordAt(t: number): number[] {
  const bar = Math.min(CHORDS_F.length - 1, Math.max(0, Math.floor(t / 2.0)));
  return CHORDS_F[bar];
}

export function buildSoft3DAudio(assets: AssetsLoader) {
  return assets.track(10.0, (t) => {
    const B = cues.build; // 3.0
    const Dp = cues.hero; // 6.0
    const O = cues.outro; // 8.0
    const fr1 = 1 / cues.fps;
    const rng = makeRng(11);

    // 1. Airy & glass pads across all 5 bars (120 BPM = 2.0s / bar)
    for (let bar = 0; bar < 5; bar++) {
      const t0 = bar * 2.0;
      const ch = CHORDS_F[bar];
      const padGain = bar >= 3 ? 0.11 : bar >= 1 ? 0.09 : 0.075;
      t.chord(t0, ch.map(midiToHz), { wave: "sine", duration: 2.35, gain: padGain, attack: 0.35 });
      const top3 = ch.slice(-3).map((m) => midiToHz(m + 12));
      t.chord(t0, top3, { wave: "triangle", duration: 2.4, gain: padGain * 0.45, attack: 0.4 });
    }

    // 2. Bubbly kalimba arpeggio (8ths 0..6s, 16ths 6..8s)
    for (let k = 0; k < 24; k++) {
      const ts = k * 0.25; // 8th notes
      if (ts >= Dp) break;
      const ch = chordAt(ts);
      const pattern = [0, 1, 2, 3, 4, 3, 2, 1];
      const m = ch[pattern[k % pattern.length]] + 12;
      const g = (k % 4 === 0 ? 0.11 : 0.075) * (ts < B ? 0.8 : 1.0);
      t.note(ts, {
        wave: "triangle",
        freq: midiToHz(m),
        duration: 0.35,
        gain: g,
        attack: 0.002,
        pan: Math.sin(ts * 2.3) * 0.45,
      });
    }
    for (let k = 0; k < 16; k++) {
      const ts = Dp + k * 0.125; // 16th notes in hero drop
      if (ts >= O) break;
      // Pause during crown hang stop-time
      if (ts >= cues.crown_hang[0] + 0.08 && ts <= cues.crown_hang[1] - 0.02) continue;
      const ch = chordAt(ts);
      const m = ch[k % ch.length] + (k % 8 >= 4 ? 24 : 12);
      const accent = k % 3 === 0 ? 1.15 : 0.8;
      t.note(ts, {
        wave: "triangle",
        freq: midiToHz(m),
        duration: 0.28,
        gain: 0.085 * accent,
        attack: 0.002,
        pan: Math.sin(ts * 3.1) * 0.6,
      });
    }

    // 3. Soft marimba comps from bar 2 (2.0..8.0)
    const compPat = "x..x..x...x.....";
    for (let step = 16; step < 64; step++) {
      const ts = step * 0.125;
      if (compPat[step % 16] !== "x") continue;
      if (ts >= cues.crown_hang[0] + 0.08 && ts <= cues.crown_hang[1] - 0.02) continue;
      const ch = chordAt(ts).slice(-3);
      for (let k = 0; k < ch.length; k++) {
        t.note(ts + k * 0.004, {
          wave: "sine",
          freq: midiToHz(ch[k]),
          duration: 0.32,
          gain: ts >= Dp ? 0.065 : 0.045,
          attack: 0.003,
        });
      }
    }

    // 4. Sub & pluck bass (build & drop) + soft groove drums
    for (let bar = 1; bar < 5; bar++) {
      const t0 = Math.max(B, bar * 2.0);
      if (t0 >= 10.0) break;
      t.note(t0, {
        wave: "sine",
        freq: midiToHz(BASS_ROOTS[bar]),
        duration: 1.95,
        gain: bar >= 3 ? 0.16 : 0.09,
        attack: 0.04,
      });
    }
    // Soft kick: half-time in build (3..6), 4-on-the-floor in drop (6..8), final beat at 8.0
    for (let beat = 6; beat < 12; beat += 2) {
      t.kick(beat * 0.5, 0.22);
    }
    for (let beat = 12; beat <= 16; beat++) {
      const ts = beat * 0.5;
      if (ts >= cues.crown_hang[0] + 0.08 && ts <= cues.crown_hang[1] - 0.02) continue;
      t.kick(ts, 0.28);
    }
    // Snaps/claps & shaker
    for (let step = 16; step < 64; step++) {
      const ts = step * 0.125;
      if (ts >= cues.crown_hang[0] + 0.08 && ts <= cues.crown_hang[1] - 0.02) continue;
      if (ts >= B && (step % 16 === 4 || step % 16 === 12)) {
        t.snare(ts, ts >= Dp ? 0.15 : 0.09, false);
      }
      if (step % 2 === 1) {
        t.hat(ts, 0.045, ts >= Dp && step % 4 === 2);
      }
    }

    // 5. Noise riser & swell into hero (3.0 -> 6.0)
    t.note(B, { wave: "noise", freq: 350, freqEnd: 4200, duration: 2.86, gain: 0.11, attack: 2.2 });

    // 6. Sound design locked to cues.json + out/events.json
    // Macro 's' ping & camera A pull-back whoosh
    t.whoosh(cues.camA[0], 0.9, 0.18);
    const pingChord = chordAt(0.5);
    for (let k = 0; k < 3; k++) {
      t.note(cues.ping + 0.03 + k * 0.06, {
        wave: "sine",
        freq: midiToHz(pingChord[[0, 2, 3][k]] + 24),
        duration: 0.55,
        gain: 0.13,
        attack: 0.002,
      });
    }
    t.pop(cues.ping + 0.02, 540, 0.18);

    // Letter drops: whoosh -> soft thud + gloop + squelch, rebound bubble pop, lift pops, hero hop landing
    const pans: Record<string, number> = { s: -0.35, o: -0.12, f: 0.1, t: 0.3 };
    const evCts = events.letter_contacts as Record<string, [number, number][]>;
    const evLifts = events.lift as Record<string, number[]>;
    (["s", "o", "f", "t"] as const).forEach((ch, i) => {
      const cts = evCts[ch];
      const t1 = cts[0][0];
      const t2 = cts[1][0];
      const t3 = cts[cts.length - 1][0];
      const pan = pans[ch];

      t.whoosh(Math.max(0, t1 - 0.32), 0.3, 0.12);
      // Soft jelly thud + gloop pitch walk-up
      t.kick(t1 - fr1 * 0.5, 0.34);
      t.boing(t1, 165 + i * 24, 0.18);
      t.note(t1 + 0.01, {
        wave: "sine",
        freq: 220 + i * 35,
        freqEnd: 410 + i * 50,
        duration: 0.14,
        gain: 0.14,
        pan,
      });
      // Rebound bubble pop
      t.pop(t2 - fr1 * 0.5, 420 + i * 48, 0.16);
      // Counter-sweep lift on the 16ths (3.375..3.75)
      const [l0, l1] = evLifts[ch];
      t.pop(l0, 520 + i * 65, 0.15);
      t.pop(l1 - fr1 * 0.5, 360 + i * 38, 0.1);
      // Hero shockwave hop landing
      t.pop(t3, 330 + i * 32, 0.14);
    });

    // Anticipation tremble: accelerating wood-tick roll (5.0 -> 5.84)
    {
      let tt = cues.tremble[0];
      let stepIdx = 0;
      while (tt < cues.hang[0] + 0.04) {
        const frac = (tt - cues.tremble[0]) / (cues.hang[0] + 0.04 - cues.tremble[0]);
        const rate = 8 + 24 * frac;
        t.click(tt, 1100 + frac * 500, 0.06 + 0.11 * frac);
        tt += 1 / rate;
        stepIdx++;
        if (stepIdx > 40) break;
      }
    }

    // Heavy chrome ball entry whoosh -> HARD 3-FRAME DEAD SILENCE -> Hero slam
    const b1 = events.ball_contacts[0][0]; // 5.975
    const b2 = events.ball_contacts[1][0]; // 6.3208
    t.whoosh(cues.ball_enter - 0.08, 0.56, 0.26);

    // Dead silence window 5.875 -> 5.978 (the world holds its breath before the slam!)
    t.mute(5.875, b1 - 5.875 + 0.003);

    // HERO IMPACT: massive thud + 44Hz sub boom + wet gloop + shockwave rush
    t.kick(b1 + 0.005, 0.65);
    t.note(b1 + 0.005, { wave: "sine", freq: 92, freqEnd: 40, duration: 1.5, gain: 0.36, attack: 0.002 });
    t.boing(b1 + 0.01, 130, 0.24);
    t.sparkle(Dp, 0.16);
    // Rebound touchdown
    t.kick(b2 - fr1 * 0.5, 0.2);
    t.click(b2 - fr1 * 0.5, 1350, 0.14);
    t.whoosh(Dp + 0.18, 1.1, 0.16);

    // Crown hang apex swell (6.42..6.76)
    const [ch0, ch1] = cues.crown_hang;
    t.sparkle(ch0 + 0.04, 0.15);
    t.pop(ch0 + 0.06, 680, 0.14);
    t.whoosh(ch1 - 0.22, 0.35, 0.12);

    // Capsule rain: deterministic sample of real sim landings from events.json!
    const allLands = events.pill_land as number[];
    const validLands = allLands.filter((x) => x >= 6.3 && x < 8.9);
    const sampleCount = Math.min(110, validLands.length);
    for (let k = 0; k < sampleCount; k++) {
      const idx = Math.floor((k / sampleCount) * validLands.length);
      const lt = validLands[idx];
      const decay = Math.exp(-(lt - Dp) / 1.6);
      const g = 0.03 + 0.065 * decay * (0.7 + 0.3 * rng());
      if (k % 3 === 0) {
        t.pop(lt, 620 + rng() * 480, g);
      } else {
        t.click(lt, 1400 + rng() * 1200, g * 0.85);
      }
    }

    // Tagline arrival (8.0): Fmaj9 kalimba roll + shimmer sparkle
    const finChord = chordAt(O);
    for (let k = 0; k < finChord.length; k++) {
      t.note(O + k * 0.035, {
        wave: "triangle",
        freq: midiToHz(finChord[k] + 12),
        duration: 1.4,
        gain: 0.11 - k * 0.01,
        attack: 0.002,
      });
    }
    t.sparkle(cues.tagline, 0.2);
    t.sparkle(cues.tagline + 0.35, 0.14);
  });
}
