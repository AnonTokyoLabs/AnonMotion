import type { AssetsLoader, SoundHandle } from "@anonmotion/core";
import cues from "./cues.json";

// Bouncy 120 BPM F-major variety-show soundtrack + cartoon SFX locked 1:1 to cues.json
export function buildHanaziAudio(assets: AssetsLoader): SoundHandle {
  return assets.track(10.0, (t) => {
    const beat = 60 / cues.bpm; // 0.5s (120 BPM)

    // F-major bouncy variety-show bed: tuba bass + pizzicato + off-beat claps + glockenspiel
    const tubaLine = [87.31, 130.81, 98.0, 130.81, 116.54, 130.81, 110.0, 130.81]; // F2-C3-G2-C3-Bb2-C3-A2-C3
    const pizzLine = [349.23, 440.0, 523.25, 440.0, 466.16, 523.25, 587.33, 523.25];
    const glockLine = [698.46, 880.0, 1046.5, 1174.66, 1046.5, 880.0, 783.99, 698.46];

    for (let i = 0; i < 20; i++) {
      const bt = i * beat;
      if (bt >= 9.8) break;
      const inBuild = bt >= cues.wipe && bt < cues.drop;
      const inDrop = bt >= cues.drop && bt < cues.freeze;
      const duck = inBuild ? (bt >= cues.push[0] ? 0.42 : 0.65) : inDrop ? 1.32 : 1.0;

      // Tuba bass on beat + pizzicato on off-beat
      t.note(bt, { wave: "triangle", freq: tubaLine[i % tubaLine.length], duration: 0.28, gain: 0.22 * duck, attack: 0.008 });
      t.note(bt + 0.25, { wave: "sine", freq: pizzLine[i % pizzLine.length], duration: 0.14, gain: 0.13 * duck, attack: 0.003, pan: -0.2 });
      if (i % 2 === 0) {
        t.kick(bt, 0.24 * duck);
      } else {
        t.snare(bt, 0.16 * duck, false); // variety clap
      }
      t.hat(bt + 0.25, 0.07 * duck, false);

      // Playful glockenspiel melody in shot 1 & end card
      if (!inBuild && i % 2 === 0) {
        t.note(bt, { wave: "sine", freq: glockLine[(i / 2) % glockLine.length], duration: 0.22, gain: 0.11 * duck, attack: 0.002, pan: 0.25 });
      }
    }

    // Drop tutti (6.0 - 7.5s): four-on-the-floor house kick, big claps, F-major brass stabs, crash
    for (let k = 0; k < 3; k++) {
      const dt = cues.drop + k * beat;
      t.kick(dt, 0.36);
      if (k % 2 === 1) t.snare(dt, 0.28, true);
    }
    const brassChord = [349.23, 440.0, 523.25, 698.46];
    t.chord(cues.drop, brassChord, { wave: "saw", duration: 0.42, gain: 0.28, attack: 0.01 });
    t.chord(cues.drop + 0.5, [392.0, 493.88, 587.33, 783.99], { wave: "saw", duration: 0.38, gain: 0.24, attack: 0.01 });
    t.chord(cues.drop + 1.0, brassChord, { wave: "saw", duration: 0.42, gain: 0.28, attack: 0.01 });
    t.whoosh(cues.drop, 0.45, 0.18); // crash shimmer

    // Hard mute during Shot 2 dead air (2.53 - 3.98s) after record scratch
    t.mute(cues.scratch + 0.03, cues.wipe - cues.scratch - 0.05);

    // --- Shot 1 SFX: badge slam, 今日份快乐 rising pops, sparkle, aside, ear flick, solar battery, title beat boings
    t.pop(0.02, 420, 0.22);
    t.whoosh(0.1, 0.26, 0.14);
    cues.title.forEach((tt, i) => {
      t.pop(Math.max(0, tt - 1 / 30), 520 * (1 + 0.09 * i), 0.28);
    });
    t.sparkle(cues.sparkle1, 0.16);
    t.pop(cues.aside, 780, 0.14);
    t.note(cues.aside + 0.2, { wave: "sine", freq: 980, freqEnd: 1480, duration: 0.09, gain: 0.12, pan: -0.3 });
    // Ear flick
    t.whoosh(cues.ear - 0.02, 0.12, 0.1);
    t.note(cues.ear + 0.035, { wave: "sine", freq: 1760, freqEnd: 2600, duration: 0.05, gain: 0.09, pan: 0.25 });

    // Solar battery gag: pop + 3 rising F-triad charge blips (A5, C6, F6) + full bell ding
    t.pop(cues.battery - 1 / 30, 650, 0.18);
    const chargeFreqs = [880.0, 1046.5, 1396.91];
    cues.charge.forEach((ct, j) => {
      t.note(ct, { wave: "sine", freq: chargeFreqs[j], duration: 0.08, gain: 0.16, pan: -0.4 });
    });
    t.note(cues.charge[2] + 0.03, { wave: "sine", freq: 1396.91, duration: 0.55, gain: 0.18, attack: 0.002, pan: -0.3 });
    cues.title_beats.forEach((tb) => t.boing(tb, 390, 0.1));

    // --- Shot 2 SFX: record scratch, 3 rising ??? boings, punch2 zip, synthetic crickets, 2 sweat drips
    t.note(cues.scratch, { wave: "saw", freq: 1100, freqEnd: 150, duration: 0.22, gain: 0.34 });
    cues.qmarks.forEach((qt, i) => {
      t.boing(qt - 1 / 30, 240 * (0.92 + 0.16 * i), 0.26);
    });
    t.note(cues.punch2, { wave: "triangle", freq: 320, freqEnd: 1400, duration: 0.13, gain: 0.18 });
    // Synthetic crickets chirps during silent staring gap (3.04 - 3.92s)
    for (const base of [3.08, 3.44, 3.76]) {
      for (let k = 0; k < 3; k++) {
        t.note(base + k * 0.03, { wave: "sine", freq: 4650, duration: 0.016, gain: 0.07, pan: k % 2 ? 0.3 : -0.3 });
      }
    }
    cues.sweat.forEach((st, i) => {
      t.note(st, { wave: "sine", freq: 520 * (1 + 0.2 * i), freqEnd: 1200 * (1 + 0.2 * i), duration: 0.09, gain: 0.12, pan: 0.45 });
    });

    // --- Shot 3 SFX: candy wipe whoosh + full-cover pop, guest tag pops, warning alarm, 三连推 toms + slide whistle, DROP mega punch + duang
    t.whoosh(cues.wipe_whoosh - 0.15, 0.42, 0.22);
    t.pop(3.952, 620, 0.32);
    t.sparkle(cues.sting + 0.03, 0.14);

    // Guest tag pops
    t.pop(cues.tag[0] - 1 / 30, 500, 0.18);
    t.pop(cues.tag[1] - 1 / 30, 580, 0.2);
    t.pop(cues.tag[2] - 1 / 30, 660, 0.2);
    t.click(cues.tag[3], 1200, 0.2);
    t.whoosh(cues.warn + 0.03, 0.2, 0.14);
    t.pop(cues.tagOut, 820, 0.14);

    // Warning beeps & impact
    t.kick(cues.warn, 0.24);
    cues.warn_beeps.forEach((wt, i) => {
      t.note(wt, { wave: "square", freq: i % 2 === 0 ? 1046.5 : 880.0, duration: 0.09, gain: 0.12, pan: 0.1 });
    });

    // 三连推: three rising low-tom + thud + alarm blip hits + slide whistle up into drop
    const tomFreqs = [87.31, 110.0, 130.81];
    cues.push.forEach((pt, i) => {
      t.note(pt, { wave: "sine", freq: tomFreqs[i] * 1.4, freqEnd: tomFreqs[i], duration: 0.16, gain: 0.22 + 0.04 * i });
      t.note(pt, { wave: "square", freq: i % 2 === 0 ? 1046.5 : 880.0, duration: 0.07, gain: 0.1, pan: 0.1 });
    });
    t.note(cues.slide[0], { wave: "sine", freq: 440, freqEnd: 1760, duration: cues.slide[1] - cues.slide[0], gain: 0.14 });

    // DROP climax: mega punch + cartoon duang + shock cork pops + subline cork pop
    t.kick(cues.drop, 0.5);
    t.boing(cues.drop + 0.02, 210, 0.34);
    cues.shock.slice(1).forEach((st, i) => {
      t.pop(st - 1 / 30, 520 * (0.9 + 0.15 * i), 0.24);
    });
    t.pop(cues.subline, 580, 0.28);

    // 发量检测 meter slam + needle whip + C7 爆表 ding + 3 mouth pops
    t.pop(cues.meter - 1 / 30, 400, 0.26);
    t.note(cues.needle[0], { wave: "triangle", freq: 350, freqEnd: 1650, duration: 0.13, gain: 0.18, pan: 0.35 });
    t.note(cues.needle[1] - 0.01, { wave: "sine", freq: 2093.0, duration: 0.65, gain: 0.22, attack: 0.002, pan: 0.35 });
    for (let i = 0; i < 3; i++) {
      t.pop(cues.bao + i / 30 - 1 / 30, 560 * (1.1 + 0.12 * i), 0.14);
    }

    // --- End Card SFX: phone shutter, card swish, 绝绝子 bubble pops + sparkle, stamp slam, 下期见 pop
    t.click(cues.freeze, 1800, 0.3);
    t.click(cues.freeze + 0.035, 1300, 0.22);
    t.whoosh(cues.freeze + 0.12, 0.28, 0.18);
    cues.jue.forEach((jt, i) => {
      t.pop(jt - 1 / 30, 560 * (1.1 + 0.12 * i), 0.24);
    });
    t.sparkle(cues.jue[0], 0.22);
    t.kick(cues.stamp, 0.38);
    t.click(cues.stamp, 920, 0.26);
    t.pop(cues.bye - 1 / 30, 700, 0.2);
  });
}
