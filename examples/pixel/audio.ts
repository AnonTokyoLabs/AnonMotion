import type { AssetsLoader } from "@anonmotion/core";
import { hz as noteHz } from "../shared/audio";
import cues from "./cues.json";

// Exact 150 BPM C-major NES-style chiptune & cue-locked 8-bit SFX ported from demos/20-pixel/audio.py
export function buildPixelAudio(assets: AssetsLoader) {
  return assets.track(10.0, (t) => {
    const CH: [number, string][] = [
      [0.0, "C"], [0.8, "G"], [1.6, "Am"], [2.4, "F"], [3.2, "C"], [4.0, "G"], [4.8, "F"], [5.6, "G"],
      [6.4, "C"], [6.8, "Ab"], [7.0, "Bb"], [7.2, "C"], [8.0, "F"], [8.8, "G"], [9.6, "C"],
    ];
    const ROOT: Record<string, string> = { C: "C", G: "G", Am: "A", F: "F", Ab: "Ab", Bb: "Bb" };
    const TRI: Record<string, string[]> = {
      C: ["C4", "E4", "G4"], G: ["B3", "D4", "G4"], Am: ["C4", "E4", "A4"],
      F: ["C4", "F4", "A4"], Ab: ["C4", "Eb4", "Ab4"], Bb: ["D4", "F4", "Bb4"],
    };
    const chordAt = (sec: number) => {
      let c = CH[0][1];
      for (const [t0, n] of CH) if (sec >= t0 - 1e-6) c = n;
      return c;
    };

    // 1) Lead (25% NES pulse) + ping-pong fake echo + 12.5% harmony
    const LEAD: [number, string, number][] = [
      [0.0, "G5", 0.2], [0.4, "E5", 0.2], [0.6, "G5", 0.2], [0.8, "D6", 0.4], [1.2, "B5", 0.2], [1.4, "G5", 0.2],
      [1.6, "A5", 0.2], [2.0, "E5", 0.2], [2.2, "A5", 0.2], [2.4, "C6", 0.4], [2.8, "A5", 0.2], [3.0, "F5", 0.2],
      [3.2, "G5", 0.2], [3.4, "C6", 0.2], [3.6, "E6", 0.4], [4.0, "D6", 0.3], [4.4, "D6", 0.08],
      // item-get fanfare
      [6.4, "G5", 0.1], [6.5, "C6", 0.1], [6.6, "E6", 0.1], [6.7, "G6", 0.1], [6.8, "Eb6", 0.2], [7.0, "F6", 0.2],
      // title theme
      [7.2, "G6", 0.2], [7.4, "C6", 0.2], [7.6, "E6", 0.2], [7.8, "D6", 0.2], [8.0, "C6", 0.2], [8.2, "F6", 0.4], [8.6, "E6", 0.2],
      [8.8, "D6", 0.2], [9.0, "B5", 0.2], [9.2, "G5", 0.2], [9.4, "B5", 0.2], [9.6, "C6", 0.38],
    ];
    for (const [sec, n, d] of LEAD) {
      const hz = noteHz(n);
      t.note(sec, { wave: "pulse", duty: 0.25, env: "sustain", freq: hz, duration: d * 0.9, gain: 0.15, pan: -0.25 });
      if (sec + 0.3 < 9.7 && !(sec + 0.3 > 6.0 && sec + 0.3 < 6.45)) {
        t.note(sec + 0.3, { wave: "pulse", duty: 0.25, env: "sustain", freq: hz, duration: Math.min(d, 0.2) * 0.85, gain: 0.055, pan: 0.75 });
      }
      if (sec >= 6.8) {
        t.note(sec, { wave: "pulse", duty: 0.125, env: "sustain", freq: hz * 0.75, duration: d * 0.85, gain: 0.07, pan: 0.55 });
      }
    }

    // 2) Fast 30Hz NES arpeggio chords
    for (const [t0, t1] of [[0.0, 4.4], [7.2, 9.6]]) {
      for (let sec = t0; sec < t1 - 1e-6; sec += 0.2) {
        const tri = TRI[chordAt(sec)];
        const pan = Math.round(sec / 0.2) % 2 === 0 ? 0.65 : -0.65;
        for (let k = 0; k < 6; k++) {
          t.note(sec + k * 0.032, { wave: "pulse", duty: 0.125, env: "sustain", freq: noteHz(tri[k % 3]), duration: 0.03, gain: 0.055, pan });
        }
      }
    }

    // 3) Triangle octave bassline
    const bassline = (t0: number, t1: number, pat = "oc") => {
      let i = 0;
      for (let sec = t0; sec < t1 - 1e-6; sec += 0.2, i++) {
        const r = ROOT[chordAt(sec)];
        let hz = noteHz(r + "2");
        if (pat[i % pat.length] === "c") hz *= 2;
        if (hz < noteHz("E2")) hz *= 2;
        t.note(sec, { wave: "triangle", env: "sustain", freq: hz, duration: 0.16, gain: 0.2 });
      }
    };
    bassline(0.0, 4.4);
    t.note(4.4, { wave: "triangle", freq: noteHz("G2"), duration: 0.08, gain: 0.2 });
    bassline(4.8, 6.4, "o");
    t.note(6.4, { wave: "triangle", freq: noteHz("C2"), duration: 0.36, gain: 0.22 });
    for (const [sec, n] of [[6.8, "Ab2"], [6.9, "Ab2"], [7.0, "Bb2"], [7.1, "Bb2"]] as [number, string][]) {
      t.note(sec, { wave: "triangle", freq: noteHz(n), duration: 0.08, gain: 0.2 });
    }
    bassline(7.2, 9.6);
    t.note(9.6, { wave: "triangle", freq: noteHz("C2"), duration: 0.36, gain: 0.22 });

    // 4) Noise drum groove + fills + 32nd chest rattle
    const S = 0.1;
    const groove = (t0: number, t1: number, kp = "x.......x.x.....", sp = "....x.......x...", hp = "x.x.x.x.x.x.x.x.") => {
      let i = 0;
      for (let sec = t0; sec < t1 - 1e-6; sec += S, i++) {
        const st = i % 16;
        if (kp[st] === "x") t.kick(sec, 0.24);
        if (sp[st] === "x") t.snare(sec, 0.18);
        if (hp[st] === "x") t.hat(sec, st % 4 === 0 ? 0.07 : 0.045);
      }
    };
    groove(0.0, 4.0);
    for (let i = 0; i < 4; i++) t.snare(4.0 + i * S, 0.14 + 0.03 * i);
    t.kick(4.4, 0.28); t.snare(4.4, 0.22);
    groove(4.8, 6.0, "................", "................");
    for (let i = 0; i < 6; i++) t.snare(6.0 + i * 0.05, 0.08 + 0.03 * i);
    t.kick(6.4, 0.32);
    for (let i = 0; i < 4; i++) t.snare(6.8 + i * 0.1, 0.14 + 0.025 * i);
    groove(7.2, 9.6);
    t.kick(9.6, 0.3);

    // 5) Dramatic silence breaths right before chest burst & logo slam!
    t.mute(cues.chest_open - 0.06, 0.06);
    t.mute(cues.logo - 0.07, 0.07);

    // 6) Cue-locked 8-bit SFX
    t.note(0.0, { wave: "sine", freq: 15000, freqEnd: 2200, duration: 0.16, gain: 0.12 }); // CRT power-on whine
    for (const sec of cues.jumps) t.note(sec, { wave: "pulse", duty: 0.25, freq: 240, freqEnd: 680, duration: 0.14, gain: 0.18 });
    for (const sec of cues.coins) {
      t.note(sec, { wave: "pulse", duty: 0.25, freq: noteHz("B5"), duration: 0.06, gain: 0.16 });
      t.note(sec + 0.06, { wave: "pulse", duty: 0.25, freq: noteHz("E6"), duration: 0.14, gain: 0.16 });
    }
    t.kick(cues.stomp, 0.36);
    t.note(cues.stomp, { wave: "pulse", duty: 0.5, freq: noteHz("C6"), freqEnd: noteHz("C5"), duration: 0.09, gain: 0.16 });
    t.whoosh(cues.skid, 0.35, 0.14);
    t.note(cues.alert, { wave: "pulse", duty: 0.25, freq: noteHz("E6"), duration: 0.05, gain: 0.18 });
    t.note(cues.alert + 0.07, { wave: "pulse", duty: 0.25, freq: noteHz("A6"), duration: 0.06, gain: 0.18 });
    const TYPE_N = ["A5", "C6", "F6", "C6", "A5", "C6", "F6", "A6", "F6"];
    cues.type.forEach((sec, i) => t.note(sec, { wave: "pulse", duty: 0.25, freq: noteHz(TYPE_N[i % TYPE_N.length]), duration: 0.04, gain: 0.1 }));
    cues.zoom.forEach((sec) => t.note(sec, { wave: "triangle", freq: noteHz("G3"), freqEnd: noteHz("C3"), duration: 0.07, gain: 0.22 }));
    // Chest open explosion + 12.5% pulse arp sweep
    t.note(cues.chest_open, { wave: "noise", freq: 1800, freqEnd: 240, duration: 0.55, gain: 0.28 });
    t.sparkle(cues.chest_open + 0.05, 0.18);
    // Logo slam 2A03 triangle drop C4 -> C1 + noise burst
    t.note(cues.logo, { wave: "triangle", freq: noteHz("C4"), freqEnd: noteHz("C1"), duration: 0.14, gain: 0.38 });
    t.note(cues.logo, { wave: "noise", freq: 2400, freqEnd: 350, duration: 0.24, gain: 0.24 });
    // Shine sweep sparkle
    t.sparkle(cues.shine, 0.16);
    cues.subtitle.forEach((sec, i) => t.note(sec, { wave: "pulse", duty: 0.25, freq: noteHz(["C6", "E6", "G6", "C7"][i]), duration: 0.05, gain: 0.12 }));
    t.note(cues.press_start, { wave: "pulse", duty: 0.25, freq: noteHz("E6"), duration: 0.08, gain: 0.12 });
  });
}
