import type { AssetsLoader } from "@anonmotion/core";
import { midiHz as midiToHz } from "../shared/audio";
import cues from "./cues.json";

const EV = cues.ev;

// D major explainer chord progression: Dmaj7 -> Bm7 -> Gmaj7 -> A6
const CHORDS_D: number[][] = [
  [62, 66, 69, 73], // Dmaj7
  [59, 62, 66, 69], // Bm7
  [55, 59, 62, 66], // Gmaj7
  [57, 61, 64, 66], // A6
];

const BPM = 117.9;
const BEAT = 60 / BPM;

function chordAt(t: number): number[] {
  const bar = Math.floor(Math.max(0, t) / (4 * BEAT)) % CHORDS_D.length;
  return CHORDS_D[bar];
}

function keyNoteHz(t: number, idx = 0, octOffset = 12): number {
  const ch = chordAt(t);
  return midiToHz(ch[idx % ch.length] + octOffset);
}

export function buildPaperClipAudio(assets: AssetsLoader) {
  return assets.track(10.0, (t) => {
    // 1. Marimba tech-explainer bed (D major, 117.9 BPM, drop at 4.07, outro at EV.slam)
    const sl = EV.slam;
    const fl = EV.first_lit;

    // Warm translucent pad per bar
    for (let bar = 0; bar < 5; bar++) {
      const bt0 = bar * 4 * BEAT;
      if (bt0 >= 9.6) break;
      const dur = Math.min(4 * BEAT, 10.0 - bt0);
      const freqs = CHORDS_D[bar % CHORDS_D.length].map((m) => midiToHz(m));
      t.chord(bt0, freqs, { wave: "sine", duration: dur, gain: 0.065, attack: 0.12 });
    }

    // Walking pluck bass (D2 A1 B1 C#2 D2 E2 F#2 A2 -> drop)
    const walk: [number, number][] = [
      [38, 2],
      [33, 2],
      [35, 1],
      [37, 1],
      [38, 0.5],
      [40, 0.5],
      [42, 0.5],
      [45, 0.5],
    ];
    let acc = 0;
    for (let i = 0; i < walk.length; i++) {
      const [m, d] = walk[i];
      let st = 4.07 - 8 * BEAT + acc * BEAT;
      let dd = d * BEAT * 0.92;
      if (i === 0) {
        st = EV.phone_land;
        dd = Math.max(0.2, dd - EV.phone_land);
      }
      t.note(Math.max(0, st), {
        wave: "triangle",
        freq: midiToHz(m),
        duration: dd,
        gain: 0.14,
        attack: 0.004,
      });
      acc += d;
    }

    // Marimba 8th-note groove + drop bass & percussion
    const eighth = BEAT / 2;
    const totalEighths = Math.floor(9.4 / eighth);
    for (let k = 0; k < totalEighths; k++) {
      const ts = k * eighth;
      // Skip notes during pre-first_lit breath & pre-slam dead silence
      if (ts > fl - 0.06 && ts < fl - 0.004) continue;
      if (ts > sl - 0.12 && ts < sl) continue;

      const ch = chordAt(ts);
      const inDrop = ts >= 4.07 && ts < 7.65;
      const inOutro = ts >= sl;
      const noteMidi = ch[(k * 2 + (k % 3)) % ch.length] + (inDrop ? 12 : 0);
      const marGain = inOutro ? 0.055 : inDrop ? 0.105 : 0.085;
      const pan = Math.sin(k * 0.7) * 0.35;

      if (k % 2 === 0 || (inDrop && k % 4 === 3)) {
        t.note(ts, {
          wave: "triangle",
          freq: midiToHz(noteMidi),
          duration: 0.16,
          gain: marGain,
          attack: 0.002,
          pan,
        });
      }
      // Crisp glock/arp sparkle on offbeats in drop
      if (inDrop && k % 4 === 2) {
        t.note(ts, {
          wave: "sine",
          freq: midiToHz(ch[(k + 1) % ch.length] + 24),
          duration: 0.18,
          gain: 0.055,
          attack: 0.002,
          pan: -pan,
        });
      }
      // Subtle groove drums (kick + shaker + soft snare)
      if (ts >= 0.45 && ts < 7.65) {
        if (k % 4 === 0) t.kick(ts, inDrop ? 0.24 : 0.15);
        if (inDrop && k % 4 === 2) t.snare(ts, 0.12, false);
        if (k % 2 === 1) t.hat(ts, inDrop ? 0.065 : 0.04, false);
      }
    }

    // 2. Section A — hook SFX
    t.whoosh(0.05, 0.2, 0.14);
    // Phone land slap (hero hit)
    t.kick(EV.phone_land, 0.34);
    t.click(EV.phone_land, 1450, 0.26);
    t.whoosh(EV.title1 + 0.02, 0.24, 0.14);
    t.whoosh(EV.title2 + 0.02, 0.24, 0.14);
    t.note(EV.marker[0] + 0.02, {
      wave: "noise",
      freq: 2200,
      freqEnd: 3400,
      duration: 0.28,
      gain: 0.09,
      pan: -0.2,
    });
    t.click(EV.kicker, 1200, 0.11);

    // Camera fly whooshes (locked to measured camera speed peaks)
    const flies: [number, number, number][] = [
      [1.525, 0.55, 0.24],
      [3.025, 0.48, 0.22],
      [4.88, 0.65, 0.12],
      [5.825, 0.46, 0.22],
    ];
    for (const [pk, dur, g] of flies) {
      t.whoosh(Math.max(0, pk - dur * 0.45), dur, g);
    }

    // 3. Section B — parts slap down & leader blips
    const pans = [-0.45, 0.45, -0.45, 0.45];
    for (let i = 0; i < 4; i++) {
      const pt = EV.parts[i];
      t.click(pt, 1280 + i * 90, 0.22);
      t.pop(pt, 320 + i * 45, 0.18);
      t.note(pt, { wave: "noise", freq: 1800, duration: 0.045, gain: 0.12, pan: pans[i] });
    }
    const lpans = [-0.4, 0.4, -0.4, 0.4, 0.3];
    for (let i = 0; i < EV.leaders.length; i++) {
      const lt = EV.leaders[i];
      t.note(lt + 0.1, {
        wave: "sine",
        freq: keyNoteHz(lt, i, 12),
        duration: 0.14,
        gain: 0.11,
        attack: 0.002,
        pan: lpans[i],
      });
    }

    // 4. Section C — periodic table, badge peel + 10 landings + 60-element cascade
    t.note(EV.badge_peel + 0.02, {
      wave: "noise",
      freq: 2800,
      freqEnd: 4600,
      duration: 0.15,
      gain: 0.1,
    });
    for (let k = 0; k < EV.badge_land.length - 1; k++) {
      const bt = Math.round(EV.badge_land[k] * 30) / 30;
      if (bt < EV.first_lit - 0.05) {
        t.click(bt, 980 + k * 65, 0.09 + 0.04 * (k / 9));
      }
    }
    // First 10 lock-in slam + ding
    t.kick(EV.first_lit, 0.36);
    t.click(EV.first_lit, 1700, 0.24);
    t.note(EV.first_lit, {
      wave: "sine",
      freq: keyNoteHz(EV.first_lit, 0, 12),
      duration: 0.45,
      gain: 0.16,
    });

    // Cascade ticks (every 5th up to 50, then every single one 51..60)
    const [ca, cb] = EV.cascade;
    const ltArr: number[] = [];
    for (let i = 0; i < 60; i++) {
      ltArr.push(ca + (cb - ca) * (1 - Math.cbrt(1 - (i + 1) / 60)));
    }
    const ks: number[] = [];
    for (let i = 4; i < 50; i += 5) ks.push(i);
    for (let i = 50; i < 60; i++) ks.push(i);
    for (let n = 0; n < ks.length; n++) {
      const frac = n / Math.max(1, ks.length - 1);
      t.click(ltArr[ks[n]], 1500 + frac * 1100, 0.1 + 0.08 * frac);
    }
    t.note(cb, {
      wave: "sine",
      freq: keyNoteHz(cb, 2, 12),
      duration: 0.55,
      gain: 0.2,
    });
    t.click(cb, 2200, 0.18);

    // 5. Section D — chip lift & rain of wood clicks
    t.note(EV.chip_lift + 0.02, {
      wave: "noise",
      freq: 2600,
      freqEnd: 4200,
      duration: 0.18,
      gain: 0.11,
    });
    const sizes = [23, 16, 12, 11, 8];
    const [sj, sc] = EV.chip_stagger;
    const RO = EV.chip_rows;
    const binSet = new Set<number>();
    for (let ci = 0; ci < sizes.length; ci++) {
      const rowOrd = RO.indexOf(ci);
      for (let j = 0; j < sizes[ci]; j++) {
        const landT = EV.chips[0] + EV.chip_flight + rowOrd * sc + j * sj;
        binSet.add(Math.round(landT / 0.032));
      }
    }
    const bins = Array.from(binSet).sort((a, b) => a - b);
    for (let i = 0; i < bins.length; i++) {
      const frac = i / Math.max(1, bins.length - 1);
      t.click(bins[i] * 0.032, 920 + frac * 420, 0.09 + 0.05 * frac);
    }
    for (let ci = 0; ci < sizes.length; ci++) {
      const endT = EV.chips[0] + EV.chip_flight + RO.indexOf(ci) * sc + (sizes[ci] - 1) * sj;
      t.note(endT, {
        wave: "sine",
        freq: keyNoteHz(endT, ci, 12),
        duration: 0.18,
        gain: 0.1,
      });
    }

    // 6. Section E — map stickers, rare-earth pill fly, routes, Shenzhen pin
    for (let i = 0; i < EV.stickers.length; i++) {
      t.click(EV.stickers[i], 1300 + i * 70, 0.2);
      t.pop(EV.stickers[i], 380 + i * 40, 0.16);
    }
    const [re0, re1, re2] = EV.re_pill;
    t.whoosh(re1 - 0.06, 0.24, 0.15);
    t.pop(re2, 560, 0.22);
    t.note(EV.routes[0] + 0.05, {
      wave: "noise",
      freq: 2400,
      freqEnd: 3800,
      duration: 0.45,
      gain: 0.08,
    });
    t.pop(EV.pin, 520, 0.26);
    t.note(EV.pin, {
      wave: "sine",
      freq: keyNoteHz(EV.pin, 1, 12),
      duration: 0.4,
      gain: 0.15,
    });

    // 7. Hero pull-out, glass ping at aha (7.32), phone lift+slap (7.90), 70 slam (8.14)
    t.whoosh(6.95, 0.45, 0.22);
    // Glass ping at EV.aha
    t.note(EV.aha, {
      wave: "sine",
      freq: keyNoteHz(EV.aha, 2, 24),
      duration: 0.75,
      gain: 0.14,
      pan: 0.2,
    });
    t.sparkle(EV.aha, 0.12);

    // Phone lift peel & slap
    t.note(EV.lift[0] + 0.02, {
      wave: "noise",
      freq: 2400,
      freqEnd: 4800,
      duration: 0.26,
      gain: 0.14,
    });
    t.kick(EV.lift[1], 0.34);
    t.click(EV.lift[1], 1400, 0.24);
    t.note(EV.lift[1], {
      wave: "sine",
      freq: 92.5,
      freqEnd: 62,
      duration: 0.2,
      gain: 0.22,
    });

    // Riser into 3-frame hard silence before EV.slam
    t.note(sl - 0.9, {
      wave: "noise",
      freq: 400,
      freqEnd: 5200,
      duration: 0.78,
      gain: 0.16,
      attack: 0.65,
    });
    // Hard 3-frame silence gap (EV.slam - 0.10 to EV.slam) for maximum punch
    t.mute(sl - 0.10, 0.098);

    // Giant '70' slam + boom + click + end card hits
    t.kick(sl, 0.55);
    t.note(sl, { wave: "sine", freq: 110, freqEnd: 38, duration: 0.9, gain: 0.34, attack: 0.002 });
    t.click(sl, 1800, 0.32);
    t.click(EV.slash, 1650, 0.16);
    t.whoosh(EV.headline, 0.28, 0.14);
    t.note(EV.marker_end[0] + 0.04, {
      wave: "noise",
      freq: 2200,
      freqEnd: 3500,
      duration: 0.24,
      gain: 0.09,
    });
    t.sparkle(EV.headline + 0.12, 0.12);
  });
}
