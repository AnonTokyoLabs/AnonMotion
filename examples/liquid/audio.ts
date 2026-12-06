// 07-liquid soundtrack: glossy future-bass (150 bpm, D major) + liquid SFX locked to cues.json.
// Faithful port of 07-liquid/audio.py.
import type { AssetsLoader } from "@anonmotion/core";
import cues from "./cues.json";

const NOTE_FREQ: Record<string, number> = {
  D2: 73.42, B1: 61.74, G1: 49.00, A1: 55.00,
  D3: 146.83, "F#3": 185.00, A3: 220.00, B3: 246.94, G3: 196.00, "C#4": 277.18,
  D4: 293.66, E4: 329.63, "F#4": 369.99, G4: 392.00, A4: 440.00, B4: 493.88, "C#5": 554.37,
  D5: 587.33, E5: 659.25, "F#5": 739.99, G5: 783.99, A5: 880.00, B5: 987.77, "C#6": 1108.73,
  D6: 1174.66, E6: 1318.51, "F#6": 1479.98, A6: 1760.00,
};

function panOf(x: number) {
  return Math.max(-0.8, Math.min(0.8, (x - 960) / 1100));
}

export function buildLiquidAudio(assets: AssetsLoader) {
  const DROP = cues.logo_snap; // 6.4
  const BEAT = cues.beat; // 0.4
  const STEP = BEAT / 4; // 0.1
  const OUTRO = cues.outro; // 8.8

  return assets.track(10.0, (t) => {
    // 1. Intro filtered supersaw pad (Dmaj9 -> Bm9 -> Gmaj9 -> A6/9), ducked during underwater flood (4.0..5.1)
    const introChords: [number, number, string[]][] = [
      [0.0, 1.6, ["D3", "F#3", "A3", "C#4", "E4"]],
      [1.6, 1.6, ["B3", "D4", "F#4", "A4", "C#5"]],
      [3.2, 0.8, ["G3", "B3", "D4", "F#4", "A4"]],
      [4.0, 1.1, ["G3", "B3", "D4"]], // underwater low-passed feel
      [5.1, 1.1, ["A3", "C#4", "E4", "F#4", "B4"]],
    ];
    for (const [st, dur, ch] of introChords) {
      const gain = st >= 4.0 && st < 5.0 ? 0.045 : 0.085;
      const wave = st >= 4.0 && st < 5.0 ? "sine" : "triangle";
      t.chord(st, ch.map((n) => NOTE_FREQ[n]), { wave, duration: dur, gain, attack: 0.14 });
    }

    // 2. Pour stretch & snap pop (0.167s)
    t.note(0.06, { wave: "sine", freq: 180, freqEnd: 520, duration: 0.14, gain: 0.09, pan: panOf(640) });
    t.pop(cues.pour_snap, 660, 0.22);

    // 3. Four landings: splash + gloop + tuned wet kalimba/bell arpeggio up Dmaj9
    const wetNotes = ["D5", "F#5", "A5", "E6"];
    cues.landings.forEach((L, i) => {
      const big = L.size > 1.2;
      const p = panOf(L.x);
      t.whoosh(Math.max(0, L.t - 0.01), big ? 0.18 : 0.12, big ? 0.20 : 0.14);
      t.pop(L.t + 0.012, big ? 260 : 340 + i * 45, big ? 0.24 : 0.17);
      const fq = NOTE_FREQ[wetNotes[i]];
      t.note(L.t, { wave: "triangle", freq: fq, duration: 0.65, gain: big ? 0.16 : 0.13, attack: 0.005, pan: p });
      t.note(L.t, { wave: "sine", freq: fq * 2, duration: 0.45, gain: big ? 0.07 : 0.055, attack: 0.004, pan: p });
    });

    // 4. Fuse: three hops (take-off bloop -> merge gloop) + satellite thread snap
    const hopXs = [640, 405, 1250];
    cues.hop_takeoffs.forEach((tk, i) => {
      const p = panOf(hopXs[i]);
      t.pop(tk, 360 + i * 45, 0.16);
      t.note(cues.merges[i], {
        wave: "sine",
        freq: 220 + i * 40,
        freqEnd: 520 + i * 70,
        duration: 0.18,
        gain: 0.20,
        pan: p * 0.4,
      });
    });
    t.pop(2.59, 680, 0.14);

    // 5. Leap: anticipation squish, rubbery upward stretch, thread snap (3.433s)
    t.boing(cues.leap - 0.1, 170, 0.14);
    t.note(cues.leap + 0.02, { wave: "triangle", freq: 190, freqEnd: 587.33, duration: 0.36, gain: 0.15, attack: 0.02 });
    t.pop(cues.thread_snap, 540, 0.22);

    // 6. Impact -> Flood (4.0s): boom + splash + 3 rising sheets + wet slaps
    t.kick(cues.impact, 0.32);
    t.whoosh(cues.impact - 0.01, 0.45, 0.24);
    cues.sheets_in.forEach((ts, j) => {
      t.whoosh(ts + 0.16, 0.55, [0.22, 0.17, 0.14][j]);
    });
    cues.flood_hits_in.forEach((th, j) => {
      t.pop(th - 0.006, 280 + j * 80, j === 0 ? 0.14 : 0.20);
      t.note(th - 0.004, { wave: "noise", duration: 0.07, gain: 0.16 - j * 0.025, attack: 0.003 });
    });
    cues.flood_hits_out.forEach((th, j) => {
      t.pop(th - 0.006, 360 + j * 90, 0.15);
    });
    cues.sheets_out.forEach((ts, j) => {
      t.whoosh(ts + 0.30, 0.52, [0.15, 0.12, 0.13][j]);
    });

    // 7. Build (4.8..6.18s): snare roll accelerating + rising pitch sweep
    const rollTimes = [4.8, 5.0, 5.2, 5.4, 5.6, 5.7, 5.8, 5.9, 5.95, 6.0, 6.05, 6.1, 6.14];
    rollTimes.forEach((rt, idx) => {
      t.snare(rt, 0.07 + idx * 0.011, false);
    });
    t.note(4.9, { wave: "saw", freq: 293.66, freqEnd: 1174.66, duration: 1.25, gain: 0.06, attack: 0.3 });

    // 8. Pre-drop silence hole (6.20..6.39s) + single high A6 kalimba note hanging in the air
    t.mute(6.20, 0.19);
    t.note(6.205, { wave: "triangle", freq: NOTE_FREQ.A6, duration: 0.28, gain: 0.13, attack: 0.004 });

    // 9. THE DROP (6.40..8.80s): punch + sub drop + bridge snaps + future-bass chords + chopped hook + half-time drums
    t.kick(DROP, 0.45);
    t.note(DROP, { wave: "sine", freq: 95, freqEnd: 34, duration: 0.85, gain: 0.34, attack: 0.004 });
    t.whoosh(DROP + 0.01, 0.28, 0.22);
    for (let i = 0; i < 3; i++) {
      t.pop(cues.letter_bridge_snap + i / 30, 640 + i * 85, 0.13);
    }

    // Future-bass supersaw chords on beats 6.4, 7.2, 8.0
    t.chord(6.4, [NOTE_FREQ.D3, NOTE_FREQ["F#3"], NOTE_FREQ.A3, NOTE_FREQ["C#4"], NOTE_FREQ.E4], {
      wave: "saw",
      duration: 0.76,
      gain: 0.12,
      attack: 0.015,
    });
    t.chord(7.2, [NOTE_FREQ.B3, NOTE_FREQ.D4, NOTE_FREQ["F#4"], NOTE_FREQ.A4], {
      wave: "saw",
      duration: 0.76,
      gain: 0.11,
      attack: 0.015,
    });
    t.chord(8.0, [NOTE_FREQ.G3, NOTE_FREQ.B3, NOTE_FREQ.D4, NOTE_FREQ["F#4"]], {
      wave: "saw",
      duration: 0.76,
      gain: 0.11,
      attack: 0.015,
    });

    // Half-time drums in drop (snare at 7.2, 8.0; kicks at 6.4, 7.4, 8.0; hi-hats)
    t.snare(7.2, 0.26, true);
    t.kick(7.4, 0.34);
    t.kick(8.0, 0.32);
    t.snare(8.4, 0.18, false);
    for (let ht = 6.4; ht < OUTRO - 0.05; ht += 0.2) {
      t.hat(ht, 0.06, false);
    }

    // Exact 1-bar chopped-supersaw hook from audio.py
    const BAR: [number, string, number][] = [
      [0, "D6", 2],
      [2, "B5", 1],
      [3, "A5", 1],
      [4, "F#5", 2],
      [6, "A5", 2],
      [8, "B5", 1],
      [9, "A5", 1],
      [10, "D6", 3],
      [13, "E6", 1],
      [14, "D6", 1],
      [15, "B5", 1],
    ];
    for (const t0 of [DROP, DROP + 16 * STEP]) {
      for (const [st, nn, ln] of BAR) {
        const tt = t0 + st * STEP;
        if (tt >= OUTRO - 0.02) break;
        const fq = NOTE_FREQ[nn];
        t.note(tt, {
          wave: "pulse",
          duty: 0.3,
          freq: fq,
          duration: ln * STEP * 0.72,
          gain: st % 4 === 0 ? 0.13 : 0.10,
          attack: 0.005,
          env: "sustain",
          pan: -0.03,
        });
      }
    }

    // 10. Glint shimmer (7.2s) + Hero drip snap (8.266s) + landing plink & celesta (8.40s) + Outro Dmaj9 (8.8s)
    t.sparkle(cues.glint, 0.18);
    t.pop(8.266, 760, 0.18);
    t.pop(cues.drip_land - 0.005, 920, 0.24);
    t.note(cues.drip_land + 0.01, { wave: "sine", freq: NOTE_FREQ["F#6"], duration: 1.4, gain: 0.14, attack: 0.005, pan: panOf(1313) });
    t.chord(OUTRO, [NOTE_FREQ.D4, NOTE_FREQ["F#4"], NOTE_FREQ.A4, NOTE_FREQ["C#5"], NOTE_FREQ.E5], {
      wave: "triangle",
      duration: 1.2,
      gain: 0.09,
      attack: 0.08,
    });
  });
}
