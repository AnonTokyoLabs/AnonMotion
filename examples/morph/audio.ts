// Faithful port of 08-morph/audio.py: 150 BPM future-bass in D + cue-locked morph sound design.
import type { AssetsLoader } from "@anonmotion/core";
import { midiHz } from "../shared/audio";
import cues from "./cues.json";

const FR = 1 / 30;

// D major / B minor future-bass 4-bar chord progression (D, A, Bm, G)
const CHORDS_D: number[][] = [
  [50, 54, 57, 62], // D
  [45, 49, 52, 57], // A
  [47, 50, 54, 59], // Bm
  [43, 47, 50, 55], // G
];

function chordAt(t: number): number[] {
  const bar = Math.floor(t / (4 * cues.beat)) % CHORDS_D.length;
  return CHORDS_D[Math.max(0, bar)];
}

function toneHz(t: number, idx = -1, octShift = 12): number {
  const ch = chordAt(t);
  const i = ((idx % ch.length) + ch.length) % ch.length;
  return midiHz(ch[i] + octShift);
}

export function buildMorphAudio(assets: AssetsLoader) {
  return assets.track(10.0, (tr) => {
    const L = cues.land;
    const FL = cues.flight;
    const lt = cues.letters;
    const beat = cues.beat; // 0.4s at 150 BPM

    // ---- Future-bass rhythmic bed (kicks, gated snares, warm chords, sub bass) ----
    for (let b = 0; b < 24; b++) {
      const tb = b * beat;
      if (tb >= cues.outro) break;
      const inHang = tb > FL.apex - 0.02 && tb < cues.drop - 0.02;
      if (inHang) continue;

      const dropMult = tb >= cues.drop ? 1.0 : tb >= cues.build ? 0.78 : 0.62;
      if (b % 4 === 0 || (tb >= cues.drop && b % 4 === 2)) {
        tr.kick(tb, 0.34 * dropMult);
      }
      if (b % 4 === 2 && tb >= 1.6) {
        tr.snare(tb, 0.22 * dropMult, tb >= cues.drop);
      }
      // Chord pad on bar boundaries
      if (b % 4 === 0) {
        const ch = chordAt(tb).map((n) => midiHz(n + 12));
        tr.chord(tb, ch, { wave: "triangle", duration: beat * 3.6, gain: 0.09 * dropMult, attack: 0.03 });
      }
      // Off-beat open hats from build onward
      if (tb >= cues.build && tb < cues.outro) {
        const off = tb + 0.2;
        if (!(off > FL.apex - 0.05 && off < cues.drop)) {
          tr.hat(off, tb < cues.drop ? 0.11 : 0.15, true);
        }
      }
    }

    // ---- Signature 16th-note up-down plucky arpeggio ----
    const step16 = beat / 4; // 0.1s
    const pat = [0, 1, 2, 3, 2, 1];
    for (let k = 0; k < Math.floor(9.6 / step16); k++) {
      const t = k * step16;
      if (t > FL.apex - 0.02 && t < cues.drop - 0.02) continue;
      const ch = chordAt(t);
      const n = ch[pat[k % pat.length] % ch.length] + 24;
      const accent = k % 4 === 0 ? 1.0 : 0.72;
      const tailFade = t > 8.8 ? Math.max(0.25, 1 - (t - 8.8) / 1.2) : 1.0;
      tr.note(t, {
        wave: "triangle",
        freq: midiHz(n),
        duration: 0.14,
        gain: 0.095 * accent * tailFade,
        pan: 0.05,
      });
    }

    // ---- Hard silence window during the loop apex hang ----
    tr.mute(FL.apex + 0.02, cues.drop - FL.apex - 0.04);

    // ---- 0.40 Ink drop lands -> mug + 3 crown droplets ----
    tr.pop(L.cup - FR, 680, 0.3);
    tr.note(L.cup - FR, { wave: "triangle", freq: toneHz(0.4, -1, 24), duration: 0.28, gain: 0.2 });
    tr.kick(L.cup - FR, 0.22);
    [0.6, 0.62, 0.64].forEach((tj, j) => {
      tr.pop(tj - FR, 880 + j * 140, 0.12 - j * 0.02);
    });

    // ---- 1.30–2.00 Cup -> Sun ----
    tr.note(1.3 - FR, { wave: "sine", freq: toneHz(1.3, -1, 36), duration: 0.3, gain: 0.14, pan: -0.1 });
    tr.whoosh(1.38, 0.62, 0.24);
    tr.snare(1.8 - FR, 0.18, false);
    tr.sparkle(1.8, 0.14);
    tr.note(L.sun - FR, { wave: "triangle", freq: toneHz(2.0, -1, 24), duration: 0.12, gain: 0.22 });
    for (let k = 0; k < 2; k++) tr.click(2.0 + 0.4 * k - FR, 2400, 0.09);

    // ---- 2.60–3.20 Sun -> Sunset ----
    tr.whoosh(2.62, 0.45, 0.16);
    tr.snare(2.6 - FR, 0.22, false);
    tr.whoosh(2.95, 0.55, 0.14);
    tr.note(L.sunset - FR, { wave: "sine", freq: toneHz(3.2, -1, 24), duration: 0.1, gain: 0.2 });

    // ---- 3.86–4.40 Sunset -> Gull ----
    tr.whoosh(3.86, 0.35, 0.18);
    tr.whoosh(cues.wipes.flood + 0.21, 0.45, 0.15);
    tr.note(L.gull - FR, { wave: "triangle", freq: toneHz(4.4, -1, 24), duration: 0.22, gain: 0.2 });
    for (let k = 0; k < 5; k++) tr.whoosh(4.2 + 0.2 * k, 0.14, k === 0 ? 0.09 : 0.13);

    // ---- 5.02–5.60 Gull -> Plane ----
    tr.whoosh(5.02, 0.26, 0.16);
    tr.click(L.plane - FR, 1400, 0.18);
    tr.sparkle(4.85, 0.16);

    // ---- 5.60–6.40 Flight loop -> Dive -> DROP 6.40 ----
    tr.whoosh(FL.launch - FR, 0.25, 0.16);
    tr.whoosh(5.66, 0.42, 0.2);
    tr.whoosh(cues.drop - 0.18, 0.26, 0.26);
    // Drop slam + sub boom + rubber stamp thock
    tr.kick(cues.drop - 0.01, 0.48);
    tr.note(cues.drop - 0.01, { wave: "sine", freq: 92, freqEnd: 40, duration: 0.6, gain: 0.32 });
    tr.snare(cues.drop - 0.01, 0.28, false);
    tr.click(cues.drop - 0.01, 1800, 0.26);
    tr.sparkle(6.45, 0.18);

    // ---- 7.00–7.93 Pin -> Heart + lub-dub ----
    tr.whoosh(7.3, 0.45, 0.16);
    tr.snare(7.4 - FR, 0.15, false);
    tr.pop(L.heart - FR, 580, 0.28);
    tr.note(L.heart - FR, { wave: "triangle", freq: toneHz(7.6, -1, 24), duration: 0.11, gain: 0.22 });
    tr.kick(cues.heartbeat[0] - FR, 0.28);
    tr.kick(cues.heartbeat[1] - FR, 0.19);

    // ---- 8.30–10.00 Heart -> m, letters, shimmer, end dots, final lub-dub ----
    tr.mute(L.m - 0.13, 0.1);
    tr.kick(L.m - FR, 0.24);
    tr.note(L.m - FR, { wave: "triangle", freq: toneHz(8.6, -1, 24), duration: 0.12, gain: 0.22 });
    const run = chordAt(8.8);
    for (let k = 0; k < 5; k++) {
      const n = run[k % run.length] + 24 + 12 * Math.floor(k / run.length);
      tr.click(lt.t0 + lt.step * k + 0.33, 2100, 0.12);
      tr.note(lt.t0 + lt.step * k + 0.28, {
        wave: "sine",
        freq: midiHz(n),
        duration: 0.08,
        gain: 0.14,
        pan: -0.3 + 0.15 * k,
      });
    }
    tr.sparkle(lt.t0 + lt.step * 5 + 0.3, 0.28);

    // 7 chapter dots rewind + glass arrival run
    tr.whoosh(cues.enddots.t0, 0.3, 0.1);
    for (let k = 0; k < 7; k++) {
      const n = run[k % run.length] + 36 + 12 * Math.floor(k / run.length);
      tr.note(cues.enddots.arrive[k] - FR, {
        wave: "sine",
        freq: midiHz(n),
        duration: 0.06,
        gain: 0.08,
        pan: 0.4 - 0.06 * k,
      });
    }
    // Final quiet lub-dub in the tail
    tr.kick(9.4 - FR, 0.18);
    tr.kick(9.53 - FR, 0.13);
  });
}
