// 03-isometric (ISOPOLIS) soundtrack — faithful port of audio.py in D major, 120 bpm, drop = 6.00 s.
import type { AssetsLoader, TrackBuilder } from "@anonmotion/core";
import { hz, midi } from "../shared/audio";
import cues from "./cues.json";
import { rng } from "./anim";

export function buildIsometricAudio(assets: AssetsLoader) {
  return assets.track(cues.duration, (t: TrackBuilder) => {
    const BPM = cues.bpm;
    const DROP = cues.drop;
    const B = 60 / BPM; // 0.5 s
    const BAR = 4 * B;  // 2.0 s
    const S16 = BAR / 16; // 0.125 s

    const mar = (at: number, n: string | number, vel = 0.7, dur = 0.28, pan = 0) => {
      const f = hz(n);
      t.note(at, { wave: "triangle", freq: f, duration: dur, gain: 0.13 * vel, attack: 0.002, pan });
      t.note(at, { wave: "sine", freq: f * 4, duration: dur * 0.25, gain: 0.03 * vel, attack: 0.001, pan });
    };
    const glk = (at: number, n: string | number, vel = 0.6, pan = 0) => {
      t.note(at, { wave: "sine", freq: hz(n), duration: 0.65, gain: 0.075 * vel, attack: 0.001, pan });
    };

    // --- harmony glass pads
    const CH: Record<string, string[]> = {
      Gmaj7: ["G3", "B3", "D4", "F#4"],
      Bm7: ["B2", "D4", "F#4", "A4"],
      A: ["A2", "C#4", "E4", "A4"],
      Asus: ["A2", "D4", "E4", "A4"],
      Dmaj7: ["D3", "F#4", "A4", "C#5"],
      Gmaj9: ["G2", "B3", "F#4", "A4"],
      Dmaj9: ["D3", "F#4", "A4", "C#5", "E5"],
    };
    const SEG: [number, number, string][] = [
      [0.0, 2.0, "Gmaj7"], [2.0, 4.0, "Bm7"], [4.0, 5.0, "Asus"],
      [5.0, 6.0, "A"], [6.0, 7.75, "Dmaj7"], [7.75, 9.0, "Gmaj9"], [9.0, 10.0, "Dmaj9"],
    ];
    const ROOT: Record<string, string> = {
      Gmaj7: "G1", Bm7: "B1", Asus: "A1", A: "A1", Dmaj7: "D2", Gmaj9: "G1", Dmaj9: "D2",
    };

    for (const [a, b, c] of SEG) {
      const freqs = CH[c].map((n) => hz(midi(n) + (c === "Bm7" && midi(n) < 50 ? 12 : 0)));
      t.chord(a, freqs, { wave: "sine", duration: b - a + 0.3, gain: a >= 6 ? 0.1 : 0.07, attack: 0.08 });
    }

    // --- intro: blueprint scan + ring marimba + tile wood clacks + clock ticks + soil unlatch
    t.sparkle(0.05, 0.14);
    const ringNotes = ["D5", "F#5", "A5", "B5", "D6", "E6"];
    const R = rng(11);
    cues.rings.forEach((rt, k) => {
      mar(rt, ringNotes[k], 0.62 + 0.05 * k, 0.32, -0.25 + 0.1 * k);
      mar(rt, midi(ringNotes[k]) - 12, 0.35, 0.28, 0);
      const n = 3 + k * 2;
      for (let i = 0; i < n; i++) {
        const dt = (i / n) * 0.07 + (R() * 0.008 - 0.004);
        t.click(rt + dt, 1000 + k * 140 + i * 35, 0.09);
      }
      t.pop(rt, 420 + k * 40, 0.14);
    });
    for (let i = 0; i < 8; i++) {
      if (i % 2 === 0) t.click(i * 0.25, i % 4 === 0 ? 1800 : 1400, 0.05);
    }
    t.click(cues.soil + 0.03, 950, 0.15);
    t.kick(cues.soil + 0.12, 0.24);
    t.note(cues.soil + 0.12, { wave: "sine", freq: 90, freqEnd: 45, duration: 0.4, gain: 0.2, attack: 0.005 });
    t.sparkle(cues.roads + 0.05, 0.12);

    // --- build 1 & groove: kick, shaker, pluck bass, sub bass
    const kickLoop = (pat: string, a: number, b: number, gain: number) => {
      let cur = a, step = 0;
      while (cur < b - 1e-4) {
        if (pat[step % pat.length] === "x") t.kick(cur, gain);
        cur += S16;
        step++;
      }
    };
    kickLoop("x.......x.......", 2.0, 4.0, 0.24);
    kickLoop("x...x...x...x...", 4.0, 5.0, 0.27);
    kickLoop("x...x...x.x.x...", 5.0, 6.0, 0.29);
    kickLoop("x...x...x...x...", 6.0, 7.75, 0.34);

    for (let tt = 2.0; tt < 7.75; tt += S16) {
      const idx = Math.round((tt - 2.0) / S16) % 16;
      if ("x.xxx.xxx.xxx.xx"[idx] === "x") t.hat(tt, tt >= 6.0 ? 0.07 : 0.045);
    }

    for (const [a, b, c] of SEG.slice(1, 5)) {
      const pat = a < 6 ? "x..x..x." : "x.xx.x.x";
      const end = Math.min(b, 7.75);
      for (let tt = a, s = 0; tt < end - 1e-4; tt += 0.25, s++) {
        if (pat[s % pat.length] === "x") {
          t.note(tt, { wave: "triangle", freq: hz(midi(ROOT[c]) + 12), duration: 0.18, gain: 0.16, attack: 0.003 });
        }
      }
      if (a >= 4.0) {
        t.note(a, { wave: "sine", freq: hz(ROOT[c]), duration: end - a, gain: 0.18, attack: 0.01 });
      }
    }

    // houses pops + glockenspiel
    const houseTimes = Array.from(new Set(Object.values(cues.houses))).sort((a, b) => a - b);
    const pent = [1.0, 1.122, 1.26, 1.335, 1.498, 1.682, 2.0, 2.245];
    const hGlk = ["A6", "B6", "D7", "E7", "F#7", "A7", "B7", "D8"];
    houseTimes.forEach((ht, k) => {
      t.pop(ht - 1 / 30, 440 * pent[k % pent.length], 0.14);
      glk(ht, hGlk[k % hGlk.length], 0.35, -0.5 + k * 0.12);
    });

    // downtown landings: marimba chord + wood click + roof-cap tick
    const BIG = new Set(["A", "D", "I", "L"]);
    const line: Record<string, string[]> = {
      I: ["B3", "F#4"], F: ["D4"], E: ["F#4"], A: ["A4", "B2"], B: ["B4"], C: ["C#5"], D: ["E5", "A2"],
    };
    const dtEntries = Object.entries(cues.downtown) as [string, number][];
    const dtSlots = Array.from(new Set(dtEntries.map(([, v]) => v))).sort((a, b) => a - b);
    dtSlots.forEach((ts, i) => {
      const ids = dtEntries.filter(([, v]) => v === ts).map(([k]) => k);
      const lead = ids.find((x) => x in line) ?? ids[0];
      const notes = line[lead] ?? ["D4"];
      notes.forEach((n, j) => mar(ts, n, j === 0 ? 0.8 : 0.55));
      if (ids.length > 1) {
        const m0 = midi(notes[0]);
        mar(ts + 0.004, m0 + 7 < 84 ? m0 + 7 : m0 - 5, 0.45);
      }
      const big = ids.some((x) => BIG.has(x));
      t.click(ts - 1 / 30, big ? 760 : 1020, big ? 0.2 : 0.13);
      if (big) t.kick(ts, 0.16);
      t.click(ts + cues.roof_lag - 1 / 30, 1500, 0.07);
    });

    // rail zipper + tree sparkle + turbine whooshes
    for (let k = 0; k < 12; k++) t.click(cues.rail + k * 0.04, 1400 + k * 90, 0.06 + k * 0.004);
    t.sparkle(2.1, 0.13);
    [3.125, 3.625, 4.25, 4.625].forEach((wt) => t.whoosh(wt + 0.18, 0.45, 0.09));

    // monorail departure chime (E6 -> A6)
    t.note(cues.train, { wave: "sine", freq: hz("E6"), duration: 0.06, gain: 0.12, pan: 0.25 });
    t.note(cues.train + 0.0625, { wave: "sine", freq: hz("A6"), duration: 0.08, gain: 0.1, pan: 0.3 });

    // --- build 2 (4 - 6): CORE tower telescopes up + riser + snare roll + arp
    const tw = cues.tower;
    t.kick(tw.base, 0.32);
    t.note(tw.base, { wave: "sine", freq: 110, freqEnd: 55, duration: 0.22, gain: 0.22 });
    ([
      [tw.seg1, "A3"], [tw.seg2, "C#4"], [tw.seg3, "E4"], [tw.antenna, "A4"],
    ] as [number, string][]).forEach(([ts, n]) => {
      mar(ts, n, 0.85, 0.3);
      mar(ts, midi(n) - 12, 0.6, 0.3);
      t.click(ts - 1 / 30, 1250, 0.15);
      t.whoosh(ts + 0.1, 0.28, 0.1);
    });
    t.note(tw.ring, { wave: "sine", freq: hz("A6"), duration: 0.28, gain: 0.12 });
    [5.625, 5.875].forEach((bt) => t.note(bt, { wave: "sine", freq: hz("A6"), duration: 0.05, gain: 0.12 }));

    // riser + snare roll + 16th arp
    t.whoosh(DROP - 1.2, 1.14, 0.22);
    for (let i = 0; i < 16; i++) {
      const rt = 5.0 + i * (1.0 / 16);
      t.snare(rt, 0.05 + 0.16 * (i / 16));
    }
    const arpNotes = CH.A.map((x) => midi(x) + 12);
    for (let j = 0; j < 16; j++) {
      const at = 4.0 + j * S16;
      const n = arpNotes[j % arpNotes.length] + (j >= 8 ? 12 : 0);
      t.note(at, { wave: "triangle", freq: hz(n), duration: 0.09, gain: 0.06 + 0.06 * (j / 16) });
    }

    // pre-drop suck-in dead air
    t.mute(5.935, 0.06);

    // --- DROP 6.00: Ignition!
    t.kick(DROP, 0.55);
    t.snare(DROP, 0.32, true);
    t.note(DROP, { wave: "sine", freq: 73.42, freqEnd: 36.71, duration: 0.8, gain: 0.42, attack: 0.002 });
    t.sparkle(DROP, 0.32);
    t.whoosh(DROP + 0.22, 0.8, 0.22);

    // drones lift off
    ["D6", "F#6", "A6", "B6", "D7"].forEach((n, k) => {
      const dt = 6.12 + k * 0.16;
      t.note(dt, { wave: "triangle", freq: hz(n), freqEnd: hz(n) * 1.18, duration: 0.09, gain: 0.08, pan: -0.4 + 0.2 * k });
    });

    // callout tags open + count-up ticks
    cues.callouts.forEach((ct, k) => {
      const pan = [0.5, -0.45, 0.05][k];
      t.pop(ct + 0.16, 980 + k * 140, 0.16);
      for (let j = 0; j < 7; j++) t.click(ct + 0.3 + j * 0.09, 2000 + j * 80, 0.05);
      t.note(ct + 0.16, { wave: "sine", freq: hz("A6"), duration: 0.08, gain: 0.09, pan });
    });

    // drop groove: clap, ostinato marimba, glock
    for (let tt = DROP + 0.5; tt < 7.75; tt += 1.0) t.snare(tt, 0.2);
    const cell = [0, 2, 1, 2, 0, 2, 1, 3];
    const tones = CH.Dmaj7.map((n) => midi(n) + 12).sort((a, b) => a - b);
    for (let j = 0; j < 14; j++) {
      const ot = DROP + j * S16;
      mar(ot, tones[cell[j % 8] % tones.length], j % 4 === 0 ? 0.62 : 0.44, 0.2, -0.1);
    }
    glk(DROP, "F#7", 0.7);
    glk(DROP + BAR / 2, "A7", 0.5);

    // --- outro: pull-back whoosh, 8 ISOPOLIS letters, final Dmaj9 chord
    t.whoosh(cues.whoosh, 1.1, 0.24);
    const letterNotes = ["D5", "E5", "F#5", "A5", "B5", "D6", "E6", "F#6"];
    for (let k = 0; k < 8; k++) {
      const lt = cues.letters_start + k * cues.letters_step;
      mar(lt, letterNotes[k], 0.6 + 0.04 * k, 0.32, -0.45 + 0.12 * k);
      if (k < 7) t.click(lt - 1 / 30, 1100 + k * 80, 0.13);
    }
    const F = cues.final;
    ["D4", "A4", "C#5", "E5", "F#5"].forEach((n, j) => mar(F + 0.018 * j, n, 0.62, 0.85));
    glk(F, "A7", 0.6);
    glk(F + 0.25, "E7", 0.4);
    t.sparkle(F, 0.22);
    t.kick(F, 0.34);
    t.note(F, { wave: "sine", freq: hz("D2"), duration: 0.95, gain: 0.25, attack: 0.005 });
    for (let j = 0; j < 6; j++) t.click(F + 0.18 + j * 0.05, 1900 + j * 60, 0.045);
  });
}
