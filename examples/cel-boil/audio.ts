// 05-cel-boil soundtrack — faithful port of audio.py synced 1:1 to cues.json.
// 120 bpm swing (beat = 12 frames at 24 fps), bar lines 0.5 / 2.5 / 4.5 / 6.5 / 8.5.
import type { AssetsLoader, TrackBuilder } from "@anonmotion/core";
import { hz, midi } from "../shared/audio";
import C from "./cues.json";

export function buildCelBoilAudio(assets: AssetsLoader) {
  return assets.track(C.duration, (t: TrackBuilder) => {
    const BPM = C.bpm;
    const BEAT = 60 / BPM;
    const SW = (BEAT * 2) / 3; // triplet swing off-beat
    const FR = 1 / C.fps;

    const xylo = (at: number, note: string | number, vel = 0.8, dur = 0.28, pan = 0.12) => {
      const f = hz(note);
      t.note(at, { wave: "triangle", freq: f, duration: dur, gain: 0.14 * vel, attack: 0.002, pan });
      t.note(at, { wave: "sine", freq: f * 3, duration: dur * 0.35, gain: 0.045 * vel, attack: 0.001, pan });
    };
    const glock = (at: number, note: string | number, vel = 0.6, pan = 0.25) => {
      const f = hz(note);
      t.note(at, { wave: "sine", freq: f, duration: 0.55, gain: 0.08 * vel, attack: 0.001, pan });
    };
    const pizz = (at: number, note: string | number, dur = 0.22, vel = 0.75, pan = 0) => {
      t.note(at, { wave: "triangle", freq: hz(note), duration: dur, gain: 0.13 * vel, attack: 0.003, pan });
    };
    const upright = (at: number, note: string | number, dur = 0.42, vel = 0.85) => {
      const f = hz(note);
      t.note(at, { wave: "triangle", freq: f, duration: dur, gain: 0.19 * vel, attack: 0.004 });
      t.note(at, { wave: "sine", freq: f * 0.5, duration: dur * 0.8, gain: 0.09 * vel, attack: 0.005 });
    };
    const piano = (at: number, notes: string[], vel = 0.6, dur = 0.3, pan = -0.15) => {
      notes.forEach((n, i) => {
        t.note(at + i * 0.004, { wave: "triangle", freq: hz(n), duration: dur, gain: (0.11 * vel) / Math.sqrt(notes.length), attack: 0.003, pan });
      });
    };
    const vibes = (at: number, notes: string[], vel = 0.5, dur = 1.0, pan = 0.2) => {
      notes.forEach((n, i) => {
        t.note(at + i * 0.006, { wave: "sine", freq: hz(n), duration: dur, gain: (0.09 * vel) / Math.sqrt(notes.length), attack: 0.01, pan });
      });
    };

    // --- pickup: tiptoe (0.0 - 0.33)
    ([
      [0.0, "C3"], [0.083, "E3"], [0.167, "G3"], [0.25, "A#3"],
    ] as [number, string][]).forEach(([at, n]) => pizz(at, n, 0.14, 0.55, -0.3));

    // --- strike scrape + ignition 'ta!' (0.5)
    const IG = C.ignite;
    t.note(C.strike_start - FR, { wave: "noise", freq: 4200, freqEnd: 6200, duration: 0.13, gain: 0.18, attack: 0.01 });
    t.whoosh(IG, 0.45, 0.28);
    t.kick(IG - FR, 0.24);
    piano(IG, ["F2", "C3", "F3", "A3", "D4"], 0.78, 0.9);
    upright(IG, "F2", 0.6, 1.0);
    glock(IG, "F6", 0.8);
    glock(IG + 0.042, "A6", 0.6);

    // toss: xylophone up & down
    ["C5", "D5", "E5", "F5", "G5", "A5"].forEach((n, i) => xylo(0.542 + i * 0.036, n, 0.45 + 0.04 * i, 0.2));
    ["A5", "F5", "D5", "C5"].forEach((n, i) => xylo(0.792 + i * 0.05, n, 0.45, 0.2));
    t.whoosh(0.62, 0.22, 0.14);
    t.click(C.match_land - 0.005, 920, 0.28);
    upright(C.match_land, "C3", 0.3, 0.8);
    vibes(C.match_land + 0.02, ["A3", "C4", "D4", "F4"], 0.42, 1.4);

    // --- wake-up: eyes, blink, glances, crouch
    glock(C.eyes_open, "C6", 0.6);
    glock(C.eyes_open + 0.083, "F6", 0.7);
    t.pop(C.eyes_open, 780, 0.16);
    t.click(C.blink, 1400, 0.1);
    pizz(C.look_left, "A3", 0.2, 0.7, -0.6);
    pizz(C.look_right, "C4", 0.2, 0.7, 0.6);
    ["C4", "C#4", "D4", "D#4"].forEach((n, i) => pizz(C.crouch + i * 0.0625, n, 0.1, 0.45 + 0.08 * i));
    for (let i = 0; i < 8; i++) t.hat(C.crouch + 0.03125 * i, 0.06 + 0.015 * i);

    // --- jump (2.0 - 2.5): slide whistle up + down + landing boing
    t.note(C.jump, { wave: "sine", freq: 650, freqEnd: 1900, duration: 0.25, gain: 0.16, attack: 0.01 });
    pizz(C.jump, "F3", 0.2, 0.9);
    t.note(C.jump + 0.25, { wave: "sine", freq: 1900, freqEnd: 700, duration: 0.24, gain: 0.14, attack: 0.01 });
    const LAND = C.land;
    t.boing(LAND - FR, 240, 0.28);
    t.kick(LAND, 0.34);

    // --- groove (2.5 - 6.5)
    const comp: [number, string[]][] = [
      [2.5, ["A3", "C4", "D4", "F4"]],
      [3.5, ["F#3", "A3", "C4", "D4"]],
      [4.5, ["A#3", "D4", "F4", "G4"]],
    ];
    ([
      [2.5, "F2"], [3.0, "A2"], [3.5, "D3"], [4.0, "F#2"], [4.5, "A#2"], [5.0, "A#2"], [5.25, "B2"],
    ] as [number, string][]).forEach(([at, n]) => upright(at, n, 0.42, at === 2.5 || at === 4.5 ? 0.95 : 0.82));
    ["C3", "C#3", "D3", "D#3", "E3", "F3", "F#3", "G3"].forEach((n, i) =>
      upright(5.5 + i * 0.125, n, 0.12, 0.55 + 0.03 * i)
    );
    t.kick(3.5, 0.2);

    // brushes + ride swing
    [2.5, 3.5].forEach((b) => t.snare(b + BEAT, 0.16));
    [2.5, 3.5, 5.0].forEach((b) => {
      ([
        [0, 0.11], [BEAT, 0.09], [BEAT + SW, 0.07],
      ] as [number, number][]).forEach(([off, g]) => {
        if (b + off < 5.5) t.hat(b + off, g);
      });
    });

    // Charleston piano comp + ta-da stab
    comp.forEach(([b, ch]) => {
      if (b === 4.5) {
        piano(b, [...ch, "D5"], 0.85, 0.9);
      } else {
        piano(b, ch, 0.6, 0.22);
        piano(b + SW, ch, 0.5, 0.18);
      }
    });

    // xylophone hop tune + twirl gliss + shimmy trill + ta-da
    ([
      [2.833, "G5", 0.6], [3.0, "F5", 0.85], [3.333, "A5", 0.6], [3.5, "C6", 0.85], [3.667, "A5", 0.55],
    ] as [number, string, number][]).forEach(([at, n, v]) => xylo(at, n, v, 0.28));
    C.hops.forEach((ht, i) => t.pop(ht - FR, 520 + i * 70, 0.18));
    ["D5", "F#5", "A5", "C6", "D6"].forEach((n, i) => xylo(C.twirl[0] + i * 0.05, n, 0.45 + 0.04 * i, 0.16));
    xylo(C.hops[2], "F#5", 0.85, 0.3);
    for (let i = 0; i < 8; i++) xylo(4.083 + i * 0.052, i % 2 ? "A5" : "F#5", 0.45, 0.12);
    xylo(C.tada, "D6", 0.95, 0.55);
    glock(C.tada, "D6", 0.7);
    glock(C.tada + 0.03, "F6", 0.6);
    vibes(C.tada + 0.01, ["A#3", "D4", "F4", "G4"], 0.5, 1.2);
    t.sparkle(C.sparkles[0], 0.22);

    xylo(C.bounce[0], "F5", 0.7, 0.25);
    xylo(C.bounce[1], "G5", 0.7, 0.25);
    pizz(C.bounce[0], "A#2", 0.2, 0.8);
    pizz(C.bounce[1], "B2", 0.2, 0.8);

    // spin build: accelerating xylophone + snare roll + air whooshes
    const seqn = ["C5", "E5", "G5", "A#5"];
    let st = 5.5, sk = 0;
    while (st < 6.36) {
      const step = st < 6.0 ? 0.125 : 0.0625;
      const mn = Math.min(midi("C7"), midi(seqn[sk % 4]) + 12 * (st < 6.0 ? Math.floor(sk / 8) : 1) + (Math.floor(sk / 4) % 2));
      xylo(st, mn, 0.35 + 0.25 * ((st - 5.5) / 0.86), 0.1);
      st += step;
      sk++;
    }
    for (let i = 0; i < 24; i++) {
      const tt = 5.75 + i * (0.6 / 24);
      t.snare(tt, 0.06 + 0.15 * (i / 24));
    }
    [5.55, 5.8, 5.98, 6.12, 6.22].forEach((wt, i) => t.whoosh(wt, 0.26 - 0.03 * i, 0.12 + 0.02 * i));

    // --- HELD BREATH DEAD AIR BEFORE BURST (6.385 - 6.495)
    t.mute(6.385, 0.11);

    // --- HERO BOOM (6.5)
    const B = C.burst;
    t.kick(B, 0.55);
    t.snare(B, 0.42, true);
    t.note(B, { wave: "sine", freq: 56, freqEnd: 38, duration: 0.4, gain: 0.45, attack: 0.002 });
    t.note(B, { wave: "saw", freq: 400, freqEnd: 135, duration: 0.38, gain: 0.24, attack: 0.003 });
    t.note(B + 0.083, { wave: "saw", freq: 520, freqEnd: 185, duration: 0.28, gain: 0.18, attack: 0.003 });
    piano(B, ["F1", "C2", "F2", "A2", "C3", "F3", "F4", "A4", "C5", "F5"], 1.0, 1.2);
    upright(B, "F1", 0.8, 1.0);
    glock(B + 0.02, "C7", 0.65);
    t.pop(B, 340, 0.32);
    t.whoosh(C.box_blown + 0.05, 0.45, 0.22);
    t.sparkle(6.7, 0.24);
    // debris tinkle
    ["F6", "D6", "C6", "A5", "F5", "D5"].forEach((n, i) => glock(6.66 + i * 0.07, n, 0.35 - 0.03 * i));
    t.pop(C.burst_debris[0], 500, 0.22);
    t.pop(C.burst_debris[1], 720, 0.18);
    t.kick(C.burst_debris[2], 0.26);

    // --- TITLE WRITTEN BY SPARKS (7.25 - 8.5)
    const run = ["F4", "A#4", "D5", "F5", "A5", "A#5", "C6", "E6", "G6", "A#6", "A6"];
    C.strokes.forEach((ts, i) => {
      const last = i === C.strokes.length - 1;
      const n = run[i % run.length];
      xylo(ts, n, last ? 0.92 : 0.72 + 0.015 * i, last ? 0.85 : 0.28, -0.35 + 0.07 * i);
      glock(ts + 0.004, n, 0.28 + 0.015 * i);
      t.click(ts, 1800 + i * 90, 0.08);
    });
    vibes(7.25, ["A#2", "F3", "A3", "D4"], 0.36, 0.8);
    vibes(8.0, ["C3", "G3", "A#3", "E4"], 0.36, 0.55);
    ([
      [7.25, "A#2"], [7.5, "D3"], [7.75, "F3"], [8.0, "C3"], [8.25, "E3"],
    ] as [number, string][]).forEach(([at, n]) => upright(at, n, 0.3, 0.7));
    [7.5, 8.0].forEach((at) => t.snare(at, 0.14));
    [7.25, 7.75, 7.75 + SW, 8.25, 8.25 + SW].forEach((at) => t.hat(at, 0.09));

    // --- BUTTON F6/9 (8.5 - 10.0)
    const E = C.title_settle;
    piano(E, ["F2", "C3", "A3", "D4", "G4", "C5"], 0.8, 1.4);
    upright(E, "F2", 0.9, 0.95);
    vibes(E + 0.01, ["A3", "D4", "G4", "C5"], 0.55, 1.35);
    glock(E, "A6", 0.7);
    glock(E + 0.04, "C7", 0.5);
    t.sparkle(E, 0.22);
    C.letters.forEach((lt, i) => t.pop(lt, 620 + i * 75, 0.15));
    t.pop(C.spirit_pop - FR, 740, 0.22);

    // pullback + riffle flips + wink plink
    t.whoosh(C.pullback, 0.28, 0.14);
    pizz(C.pullback, "C4", 0.2, 0.75, 0.2);
    for (let i = 0; i < 6; i++) {
      t.click(C.riffle[0] + i / C.fps, 1500 + i * 110, 0.15 + i * 0.012);
    }
    t.click(C.riffle[1] - 0.004, 1100, 0.24);
    pizz(C.riffle[1], "G4", 0.16, 0.8, 0.35);

    const W = C.wink;
    pizz(W, "F4", 0.3, 0.85);
    pizz(W + 0.004, "F5", 0.3, 0.7);
    glock(W + 0.01, "F6", 0.65);
    t.note(W, { wave: "sine", freq: hz("C7"), duration: 0.06, gain: 0.12, pan: 0.35 });
  });
}
