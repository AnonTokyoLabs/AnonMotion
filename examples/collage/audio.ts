import type { AssetsLoader, SoundHandle } from "@anonmotion/core";
import { loadSounds } from "../shared/assets";
import cues from "./cues.json";

export interface CollageFoley {
  scissors: SoundHandle;
  pages: SoundHandle;
  tape: SoundHandle;
  crumple: SoundHandle;
  clear: SoundHandle;
  cough: SoundHandle;
}

const SNIP = [1.02, 1.74, 3.11, 4.76, 6.4, 17.51, 2.53];
const PAGE = [13.84, 25.97, 23.28, 4.39, 5.78, 17.76, 26.13];
const TAPE = [0.37, 2.99, 9.09, 6.13, 9.42];

const db = (v: number) => Math.pow(10, v / 20);

export function buildCollageAudio(assets: AssetsLoader): SoundHandle {
  const fol: CollageFoley = loadSounds(assets, "./collage/assets/sfx", {
    scissors: "scissors.wav",
    pages: "pages.wav",
    tape: "tape.wav",
    crumple: "crumple.wav",
    clear: "clear.wav",
    cough: "cough.wav",
  });

  return assets.track(10.0, (t) => {
    const beat = 60 / cues.bpm; // 0.6667s (90 BPM)
    const foley = (
      name: keyof CollageFoley,
      at: number,
      t0: number,
      dur: number,
      gainDb = 0,
      pan = 0,
      pre = 0.012
    ) => {
      const startSec = Math.max(0, t0 - pre);
      t.sample(Math.max(0, at - pre), fol[name], {
        startSec,
        durationSec: dur + pre,
        gain: 0.42 * db(gainDb),
        pan,
      });
    };

    const paperSlap = (at: number, gainDb = 0, pan = 0, i = 0, bodyDb = -8) => {
      foley("pages", at, PAGE[i % PAGE.length], 0.22, gainDb, pan);
      t.note(at, {
        wave: "sine",
        freq: 115,
        freqEnd: 46,
        duration: 0.14,
        gain: 0.3 * db(gainDb + bodyDb),
        attack: 0.002,
        pan,
      });
    };

    // --- 90 BPM F-major dusty boom-bap lofi groove (piano chords, bass, boom-bap drums)
    const chords: number[][] = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [196.0, 233.08, 293.66, 349.23], // Gm7
      [130.81, 196.0, 233.08, 293.66], // C9
    ];
    const bassNotes = [87.31, 73.42, 98.0, 65.41];

    for (let bar = 0; bar < 4; bar++) {
      const barT = bar * 4 * beat;
      if (barT >= 9.6) break;
      const ch = chords[bar % chords.length];
      const duck = barT >= 1.2 && barT < 2.33 ? 0.72 : barT >= 8.2 ? 0.78 : 1.0;
      t.chord(barT, ch, { wave: "triangle", duration: 3.6 * beat, gain: 0.14 * duck, attack: 0.03 });
      // Jazzy walking bass on beats 1, 2.5, 3
      const b0 = bassNotes[bar % bassNotes.length];
      t.note(barT, { wave: "sine", freq: b0, duration: 1.3 * beat, gain: 0.22 * duck, attack: 0.01 });
      t.note(barT + 1.5 * beat, { wave: "sine", freq: b0 * 1.122, duration: 0.5 * beat, gain: 0.16 * duck });
      t.note(barT + 2.0 * beat, { wave: "sine", freq: b0 * 1.25, duration: 1.4 * beat, gain: 0.2 * duck });
    }

    // Boom-bap drums across 15 beats
    for (let b = 0; b < 15; b++) {
      const bt = b * beat;
      if (bt >= 9.7) break;
      const duck = bt >= 1.2 && bt < 2.33 ? 0.7 : bt >= 8.2 ? 0.75 : 1.0;
      const inBar = b % 4;
      if (inBar === 0 || inBar === 2) {
        t.kick(bt, 0.32 * duck);
      }
      if (inBar === 1 || inBar === 3) {
        t.snare(bt, 0.22 * duck, false);
      }
      if (inBar === 2) {
        t.kick(bt + 0.5 * beat, 0.22 * duck);
      }
      t.hat(bt, 0.075 * duck, false);
      t.hat(bt + 0.5 * beat, 0.06 * duck, inBar === 3);
    }

    // Structure mutes: dead air 3.667-4.0 before POP, silence 7.53-8.28 during tear
    t.mute(cues.gap[0], cues.pop - cues.gap[0]);
    t.mute(cues.tear[0] + 0.03, cues.end_masthead - cues.tear[0] - 0.05);

    // --- Act 1: giant hand slides portrait in & slaps it down
    foley("pages", 0.02, PAGE[3], 0.34, -3, 0.45);
    paperSlap(cues.slap_portrait, 3, 0, 0, -5);
    t.kick(cues.slap_portrait, 0.26);
    paperSlap(cues.slap_circle, 0, -0.1, 1);
    foley("pages", cues.slap_news, PAGE[4], 0.25, -3, 0.55);
    paperSlap(cues.slap_news + 1 / 12, -4, 0.7, 2);

    // Portrait speaks: muted-horn lick (A4, C5, G4) + real throat-clear & double cough + speech scrap slaps
    const jawFreqs = [440.0, 523.25, 392.0];
    const jawDurs = [0.2, 0.2, 0.34];
    cues.jaw.forEach((jt, i) => {
      t.note(jt, { wave: "saw", freq: jawFreqs[i], duration: jawDurs[i], gain: 0.13, attack: 0.015, pan: 0.2 });
      paperSlap(jt, -4 + i, 0.5, 4 + i, -10);
    });
    foley("clear", cues.jaw[0], 3.08, 0.3, -2, 0.35);
    foley("cough", cues.jaw[1], 0.34, 0.17, -3, 0.35);
    foley("cough", cues.jaw[1] + 1 / 6, 0.78, 0.2, -6, 0.35);

    // Rubber stamp + Nº06 chip + tape rip tearing speech scraps away
    t.kick(cues.stamp_cut, 0.34);
    t.click(cues.stamp_cut, 950, 0.22);
    paperSlap(cues.chip06, -3, 0.7, 5, -9);
    foley("tape", cues.stamp_cut + 0.01, TAPE[0], 0.32, -2, 0.6);

    // Build: 5 real scissor snips + snare roll + reverse swell + 3 woodblock rattles
    cues.snips.forEach((st, i) => {
      foley("scissors", st, SNIP[i], 0.24, 1 + i * 0.6, -0.25 + 0.12 * i);
    });
    const rollTimes = [
      ...Array.from({ length: 4 }, (_, i) => 2.6666667 + i / 6),
      ...Array.from({ length: 4 }, (_, i) => 3.3333333 + i / 12),
    ];
    rollTimes.forEach((rt, i) => {
      const vel = 0.34 + 0.66 * Math.pow(i / (rollTimes.length - 1), 1.2);
      t.snare(rt, 0.22 * vel * (i >= 4 ? 1.35 : 1), false);
    });
    t.whoosh(cues.gap[0] - 0.55, 0.55, 0.2);
    cues.rattle.forEach((rt, i) => {
      t.click(rt, 980 * Math.pow(1.12, i), 0.22 * db(-2 + 2.5 * i));
      t.click(rt + 1 / 24, 1250 * Math.pow(1.1, i), 0.15 * db(-4 + 2 * i));
    });

    // --- Act 2: POP climax! Cork pop + sub-drop 55->35 Hz + crumple confetti + lid hinge slap
    t.pop(cues.pop, 620, 0.44);
    t.kick(cues.pop, 0.46);
    t.note(cues.pop, { wave: "sine", freq: 55, freqEnd: 35, duration: 0.45, gain: 0.36, attack: 0.004 });
    foley("crumple", cues.pop + 0.01, 2.89, 0.4, -1, 0.1);
    foley("pages", cues.burst[1], PAGE[1], 0.2, -6, -0.3);

    // Lid slaps onto brass brad at 4.333
    t.snare(cues.lid_land, 0.26, false);
    t.click(cues.lid_land, 1100, 0.24);

    // Rocket slide whistle + smoke crumple, Earth lob pop + land, Hawk flutter, Roses pops, Butterflies
    t.note(cues.rocket, { wave: "sine", freq: 440, freqEnd: 1580, duration: 0.48, gain: 0.2, pan: 0.45 });
    foley("crumple", cues.rocket + 1 / 12, 9.82, 0.3, -9, 0.4);
    t.pop(cues.earth, 420, 0.26);
    foley("pages", cues.earth + 0.5, PAGE[5], 0.2, -9, -0.2);
    cues.birds.forEach((bt) => foley("pages", bt, PAGE[6], 0.18, -5, 0.6));
    t.pop(cues.roses, 590, 0.24);
    t.pop(cues.roses + 1 / 12, 680, 0.22);
    foley("pages", cues.butterflies, PAGE[2], 0.3, -9, 0.3);

    // Returning manicule slide + 2 brad taps
    foley("pages", cues.manicules - 2 / 12, PAGE[3], 0.3, -6, -0.6);
    cues.manicule_taps.forEach((mt, i) => {
      t.click(mt, 1320, 0.22);
      foley("pages", mt, PAGE[i + 4], 0.08, -8, -0.35);
    });

    // Band slap + 脑洞大开 hero chips + glockenspiel arpeggio
    paperSlap(cues.band, 3, 0, 0, -4);
    const glockFreqs = [698.46, 880.0, 1046.5, 1318.5];
    cues.hero.forEach((ht, i) => {
      paperSlap(ht, i * 0.7, [0.35, 0.6, 0.35, 0.6][i], i, -9);
      t.note(ht, { wave: "sine", freq: glockFreqs[i], duration: 0.45, gain: 0.16, attack: 0.002, pan: [0.35, 0.6, 0.35, 0.6][i] });
    });

    // --- Act 3: record scratch, real tape rip & peel, NOGGIN end card, ta-da brass, lid snap, final snip
    t.note(cues.tear[0], { wave: "saw", freq: 920, freqEnd: 140, duration: 0.18, gain: 0.26 });
    foley("tape", cues.tear[0] + 0.02, TAPE[2], 0.13, 1, 0);
    foley("tape", cues.tear[1] + 0.01, TAPE[1], 0.42, -1, 0.1);
    foley("tape", cues.shake, TAPE[3], 0.06, 4, 0, 0.004);
    t.kick(cues.shake, 0.32);
    t.whoosh(cues.tear[1] + 0.02, 0.56, 0.18);
    t.whoosh(cues.tear[1] + 0.06, 0.6, 0.14);
    foley("pages", cues.tear[1] + 2 / 12, PAGE[1], 0.25, -6, -0.4);
    foley("pages", cues.tear[1] + 3 / 12, PAGE[6], 0.25, -7, 0.4);

    // End card slaps, ta-da brass (C5 -> F4/A4/C5), roundel slap, lid snap shut, final scissor snip
    paperSlap(cues.end_masthead, 3, 0, 0, -5);
    t.click(cues.end_masthead + 2 / 12, 900, 0.2);
    t.note(cues.end_jaw - 1 / 6, { wave: "saw", freq: 523.25, duration: 0.12, gain: 0.15 });
    t.chord(cues.end_jaw, [349.23, 440.0, 523.25], { wave: "saw", duration: 0.7, gain: 0.2, attack: 0.015 });
    paperSlap(cues.end_button, 0, -0.4, 2);
    t.click(cues.end_lid, 1280, 0.26);
    t.kick(cues.end_lid, 0.24);
    foley("scissors", cues.end_snip, SNIP[5], 0.26, 0, -0.4);
  });
}
