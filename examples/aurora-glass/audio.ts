// 12-aurora-glass soundtrack: Ambient-glass cue at 80 bpm in E major + UI SFX locked to cues.json.
// Faithful port of 12-aurora-glass/audio.py.
import type { AssetsLoader } from "@anonmotion/core";
import cues from "./cues.json";

const NOTE: Record<string, number> = {
  E2: 82.41, "C#2": 69.30, A1: 55.00, B1: 61.74,
  E4: 329.63, "F#4": 369.99, "G#4": 415.30, A4: 440.00, B4: 493.88, "C#5": 554.37, "D#5": 622.25,
  E5: 659.25, "F#5": 739.99, "G#5": 830.61, A5: 880.00, B5: 987.77, "C#6": 1108.73, "D#6": 1244.51,
  E6: 1318.51, "F#6": 1479.98, "G#6": 1661.22, B6: 1975.53, "C#7": 2217.46, "D#7": 2489.02, E7: 2637.02, B7: 3951.07,
};

export function buildAuroraAudio(assets: AssetsLoader) {
  const DROP = cues.drop; // 6.0
  const SETTLE = cues.orb_settle; // 8.25

  return assets.track(10.0, (t) => {
    // 1. Revoiced ambient glass pads (Imaj9 -> vi9 -> IVmaj9 -> V6/9 -> Imaj9 -> vi9 -> Imaj9)
    const prog: [number, number, string[], number][] = [
      [0.0, 1.5, ["E4", "G#4", "B4", "D#5", "F#5"], 0.08],
      [1.5, 1.5, ["C#5", "E5", "G#5", "B5", "D#6"], 0.08],
      [3.0, 1.5, ["A4", "C#5", "E5", "G#5", "B5"], 0.085],
      [4.5, 1.5, ["B4", "D#5", "F#5", "G#5", "C#6"], 0.09],
      [6.0, 1.5, ["E4", "G#4", "B4", "D#5", "F#5"], 0.125], // drop bloom
      [7.5, 0.75, ["C#5", "E5", "G#5", "B5"], 0.105],
      [8.25, 1.75, ["E4", "G#4", "B4", "D#5", "F#5", "B5"], 0.115], // final Imaj9
    ];
    for (const [st, dur, ch, gain] of prog) {
      t.chord(st, ch.map((n) => NOTE[n]), { wave: "sine", duration: dur + 0.5, gain, attack: Math.min(0.45, dur * 0.3) });
    }

    // Sub swell on drop & settle
    t.note(DROP, { wave: "sine", freq: NOTE.E2, duration: 1.8, gain: 0.14, attack: 0.25 });
    t.note(SETTLE, { wave: "sine", freq: NOTE.E2, duration: 1.7, gain: 0.12, attack: 0.25 });

    // 2. Celesta / glock arpeggio (1/8 note grid = 0.375s)
    const arpNotes = ["E6", "G#6", "B6", "F#6", "E6", "B5", "G#6", "B6"];
    for (let i = 0; i < 22; i++) {
      const tt = i * 0.375;
      if (tt >= SETTLE) break;
      const nn = arpNotes[i % arpNotes.length];
      const gain = tt >= DROP ? 0.068 : 0.042 + 0.015 * (tt / DROP);
      t.note(tt, { wave: "sine", freq: NOTE[nn], duration: 0.9, gain, attack: 0.005, pan: Math.sin(tt * 2.1) * 0.5 });
    }

    // 3. Written celesta motif
    const motif: [number, string, number, number][] = [
      [1.50, "B5", 0.9, 0.08],
      [2.25, "G#5", 0.7, 0.068],
      [3.00, "F#5", 1.2, 0.075],
      [4.50, "D#6", 0.6, 0.068],
      [5.25, "C#6", 0.7, 0.075],
      [DROP, "B5", 1.8, 0.095],
      [7.50, "G#5", 0.8, 0.068],
    ];
    for (const [tt, nn, dur, gain] of motif) {
      t.note(tt, { wave: "triangle", freq: NOTE[nn], duration: dur + 0.6, gain, attack: 0.006, pan: -0.15 });
    }

    // 4. "when the light turns gold" shimmer pad (6.0s)
    t.chord(cues.gold[0], [NOTE["C#7"], NOTE["G#6"]], { wave: "sine", duration: 2.2, gain: 0.045, attack: 0.4 });

    // 5. Sonic logo on settle (8.25s): E6 -> G#6 -> B6 -> E7
    (["E6", "G#6", "B6", "E7"] as const).forEach((nn, i) => {
      t.note(SETTLE + 0.085 * i, { wave: "sine", freq: NOTE[nn], duration: 2.2 - 0.25 * i, gain: 0.095 - 0.01 * i, attack: 0.004 });
    });
    // Final ring glint E7 (9.1s)
    t.note(cues.final_note, { wave: "sine", freq: NOTE.E7, duration: 1.4, gain: 0.075, attack: 0.004 });

    // 6. Sound design locked to cues.json
    // Card arrivals
    t.whoosh(0.2, 0.9, 0.08);
    // User bubble pop
    t.pop(cues.user_bubble + 0.03, 760, 0.11);
    // Typing ticks
    for (let i = 0; i < 3; i++) {
      t.click(cues.typing + 0.12 + i * 0.12, 1800, 0.045);
    }
    // Streamed reply blips in E major
    cues.reply.forEach((rt, i) => {
      const nn = (["E6", "G#6", "B6", "C#7"] as const)[i % 4];
      t.note(rt + 0.02, { wave: "sine", freq: NOTE[nn], duration: 0.09, gain: 0.06, attack: 0.004, pan: -0.05 + 0.04 * i });
    });
    // Chips
    t.click(cues.chips + 0.05, 1400, 0.06);
    t.click(cues.chips + 0.17, 1520, 0.05);
    // Focus toggle
    t.pop(cues.toggle_on + 0.02, 520, 0.14);
    // Glow slider swipe
    t.whoosh(cues.slider[0] + 0.25, 0.55, 0.07);
    // Knob press -> turns to glass (bell ding B7)
    t.click(cues.knob_press, 1600, 0.08);
    t.note(cues.knob_glass, { wave: "sine", freq: NOTE.B7, duration: 0.75, gain: 0.065, attack: 0.004, pan: -0.4 });
    // Droplet neck snaps (liquid glass bloop at 5.45s)
    t.click(cues.bead - 0.2, 2200, 0.035);
    t.note(cues.snap, { wave: "sine", freq: 380, freqEnd: 840, duration: 0.18, gain: 0.14, attack: 0.005, pan: -0.12 });
    // Lens glide & parting panes
    t.whoosh(DROP + 0.35, 1.4, 0.08);
    t.whoosh(cues.part[0] + 0.66, 0.9, 0.065);
    t.whoosh(cues.part[1] + 0.66, 0.9, 0.06);
    t.whoosh(cues.a_hold[1] + 0.2, 0.95, 0.075);
    // Glass tink D#7 as pane A clears
    t.note(cues.a_clear, { wave: "sine", freq: NOTE["D#7"], duration: 0.55, gain: 0.05, attack: 0.004, pan: 0.5 });
    // Letters sparkle + settle shimmer + 9.0 refraction wave
    t.sparkle(cues.word, 0.09);
    t.sparkle(SETTLE, 0.15);
    t.whoosh(cues.wave + 0.25, 0.85, 0.045);
    t.click(cues.tagline + 0.05, 2000, 0.035);
  });
}
