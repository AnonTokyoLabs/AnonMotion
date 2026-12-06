import type { AssetsLoader } from "@anonmotion/core";
import { midiHz } from "../shared/audio";
import { CAM, CUES, FILL, PULSE, WM, computeTiming } from "./paths";

export function buildLineArtAudio(assets: AssetsLoader) {
  return assets.track(10.0, (t) => {
    const tim = computeTiming();
    const P = (name: string) => (tim.pieces[name] ? tim.pieces[name][0] : 0);
    const HOLDS = (CUES.holds as [number, number, string][]).map((h) => h[0]);
    const fillT = FILL.start;
    const posterT = CAM.poster_from;
    const tagT = WM.tagline;
    const rulesT = CUES.rules[0];

    const feltPiano = (sec: number, midi: number, vel = 0.36, dur = 2.2, pan = 0) => {
      const f = midiHz(midi);
      t.note(sec, { wave: "sine", freq: f, duration: dur, gain: vel * 0.32, attack: 0.018, pan });
      t.note(sec, { wave: "triangle", freq: f * 2, duration: dur * 0.4, gain: vel * 0.07, attack: 0.012, pan });
    };

    const celesta = (sec: number, midi: number, vel = 0.38, dur = 1.2, pan = 0) => {
      const f = midiHz(midi);
      t.note(sec, { wave: "sine", freq: f, duration: dur, gain: vel * 0.3, attack: 0.004, pan });
      t.note(sec, { wave: "sine", freq: f * 3, duration: dur * 0.3, gain: vel * 0.06, attack: 0.002, pan });
    };

    // ---- Strings + air bed (E major: Emaj9 -> C#m9 -> Amaj9 -> B6/9 -> Emaj9)
    const CH: [number, number, number[]][] = [
      [0.2, P("pavilion"), [52, 59, 63, 66, 68]],
      [P("pavilion"), P("sky"), [49, 56, 59, 63, 64]],
      [P("sky"), P("horizon"), [45, 57, 61, 64, 68]],
      [P("horizon"), fillT - 0.25, [47, 54, 59, 61, 66]],
      [fillT, 9.5, [40, 52, 59, 63, 66, 71]],
    ];
    for (const [a, b, voicing] of CH) {
      const dur = Math.max(0.4, b - a + 0.35);
      t.chord(
        a,
        voicing.map(midiHz),
        {
          wave: "triangle",
          duration: dur,
          gain: a >= fillT ? 0.14 : 0.09,
          attack: 0.45,
        }
      );
    }

    // Sub bass on fill resolution (E1)
    t.note(fillT, { wave: "sine", freq: midiHz(28), duration: 2.0, gain: 0.24, attack: 0.02 });

    // Pre-fill breath dip (~250ms silence/breath right before 7.50s hit)
    t.mute(7.24, 0.23);

    // ---- Felt piano melodic & harmonic punctuation
    feltPiano(0.0, 28, 0.48, 1.6);
    feltPiano(0.0, 40, 0.36, 1.6);
    feltPiano(P("seed"), 68, 0.36, 2.2);

    const leafCorners = tim.corners.filter((c) => c.piece === "leaf1" || c.piece === "leaf2" || c.piece === "leaf3");
    const leafTimes = leafCorners.filter((_, idx) => idx % 3 === 1).map((c) => c.t);
    const leafT = leafTimes.length >= 3 ? leafTimes.slice(0, 3) : [1.0, 1.35, 1.7];
    [71, 73, 76].forEach((m, i) => feltPiano(leafT[i], m, 0.38, 2.0, -0.15 + i * 0.15));

    feltPiano(HOLDS[0], 80, 0.36, 2.0);
    feltPiano(P("pavilion"), 37, 0.34, 2.8);
    feltPiano(P("pavilion"), 64, 0.28, 2.4);
    feltPiano(P("sky"), 33, 0.34, 2.8);
    feltPiano(P("sky"), 73, 0.3, 2.0);
    feltPiano(P("horizon"), 35, 0.38, 2.8);
    feltPiano(P("horizon"), 47, 0.28, 2.8);

    // Ring rising arpeggio
    (
      [
        [0.0, 59],
        [0.105, 66],
        [0.21, 73],
        [0.315, 78],
      ] as [number, number][]
    ).forEach(([dt, m], i) => feltPiano(P("ring") + dt, m, 0.3 + 0.05 * i, 1.8));

    // Fill Emaj9 resolve
    (
      [
        [28, 0.52],
        [40, 0.48],
        [59, 0.36],
        [63, 0.34],
        [68, 0.36],
        [83, 0.34],
      ] as [number, number][]
    ).forEach(([m, v]) => feltPiano(fillT - 0.01, m, v, 2.5));

    // Wordmark peak, tagline, pen sign-off
    feltPiano(posterT + 0.585, 87, 0.4, 1.8, 0.15);
    feltPiano(tagT, 80, 0.22, 1.6);
    feltPiano(rulesT, 83, 0.28, 1.2);

    // ---- Celesta on structural punctuation (the 3 holds + skyline start)
    (
      [
        [HOLDS[0], 80, 0.42],
        [HOLDS[1], 83, 0.44],
        [P("sky"), 73, 0.3],
        [HOLDS[2], 88, 0.46],
      ] as [number, number, number][]
    ).forEach(([sec, m, v]) => celesta(sec - 0.008, m, v, 1.1));

    // ---- Harp glissando through the breaking wave curl
    const c0 = P("curl");
    const c1 = P("lift");
    const gl = [71, 73, 76, 78, 80, 83, 85, 88];
    gl.forEach((m, i) => {
      const sec = c0 + (c1 - c0) * (i / gl.length) ** 0.85;
      t.note(sec, {
        wave: "triangle",
        freq: midiHz(m),
        duration: 1.25,
        gain: 0.12 + 0.012 * i,
        attack: 0.004,
        pan: 0.35,
      });
    });

    // ---- Sound design cues (nib scratch, brake thump, architectural clicks, horizon sprint, fill chime)
    t.click(0.0, 2600, 0.16);
    t.whoosh(0.0, 0.22, 0.09);
    t.kick(CUES.hook.brake - 0.01, 0.18);

    const archC = tim.corners.filter((c) =>
      ["pavilion", "tower", "tower2", "sky", "sky2"].includes(c.piece)
    );
    const pitched = [0.0, P("seed"), HOLDS[0], P("pavilion"), HOLDS[1], P("sky"), HOLDS[2], P("horizon")];
    archC.forEach((c, idx) => {
      if (idx % 2 !== 0) return;
      if (Math.min(...pitched.map((q) => Math.abs(c.t - q))) <= 0.2) return;
      t.click(c.t - 0.005, 1900, 0.06);
    });

    t.whoosh(P("horizon") + 0.05, 0.55, 0.14);

    // Foot corner tick + B5 before breath
    const footC = tim.corners.find((c) => c.piece === "foot");
    if (footC) {
      feltPiano(footC.t - 0.01, 83, 0.27, 1.3);
      t.click(footC.t - 0.012, 1200, 0.12);
    }

    // Ring accent & swell into fill
    celesta(P("ring") - 0.012, 83, 0.42, 1.4, 0.1);
    t.whoosh(P("ring") + 0.25, 0.55, 0.11);
    t.whoosh(fillT - 0.65, 0.65, 0.12); // reverse swell into fill
    t.kick(fillT - 0.008, 0.28);

    // Fill chime (E6, G#6, B6, D#7) + shimmer
    [88, 92, 95, 99].forEach((m, i) => celesta(fillT + i * 0.05, m, 0.36, 1.3, -0.2 + i * 0.14));
    t.sparkle(fillT + 0.03, 0.2);

    // Reverse light pulse sparkle + home chime (E5) + wordmark celesta double (D#6) + end breath
    t.sparkle(PULSE.start, 0.15);
    t.whoosh(posterT, 0.9, 0.09);
    celesta(tim.pulse_home - 0.01, 76, 0.38, 1.6, -0.35);
    celesta(posterT + 0.58, 87, 0.34, 1.4, 0.2);
    t.sparkle(CUES.breath.start, 0.1);
  });
}
