// Faithful port of 09-bauhaus/audio.py: 120 BPM minimal click-techno in A minor locked to cues.json.
import type { AssetsLoader, TrackBuilder } from "@anonmotion/core";
import cues from "./cues.json";

const NOTE_HZ: Record<string, number> = {
  A2: 110.0,
  E3: 164.81,
  A3: 220.0,
  C4: 261.63,
  E4: 329.63,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
  A5: 880.0,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
  A6: 1760.0,
};

const EV = Object.fromEntries(cues.events.map((e) => [e.id, e as { id: string; t: number; t0?: number; gx?: number }]));
const RP = Object.fromEntries(cues.ripples.map((r) => [r.id, r]));
const DROP = cues.drop;
const FREEZE = cues.freeze;

const panX = (x: number) => Math.max(-0.8, Math.min(0.8, ((x - 960) / 960) * 0.9));
const io2Inv = (y: number) => (y < 0.5 ? Math.sqrt(y / 2) : 1 - Math.sqrt((1 - y) / 2));

function ratchet(tr: TrackBuilder, t0: number, t1: number, teeth: number, gain: number) {
  for (let k = 1; k < teeth; k++) {
    const tt = t0 + (t1 - t0) * io2Inv(k / teeth);
    tr.click(tt, 2200 + k * 70, gain * (0.75 + (0.25 * k) / teeth));
  }
}

export function buildBauhausAudio(assets: AssetsLoader) {
  return assets.track(10.0, (tr) => {
    const beat = cues.beat; // 0.5s at 120 BPM

    // ---- 120 BPM minimal click-techno bed (intro kick halved < 4.0s -> full contrast at 4.0 & drop) ----
    for (let b = 0; b < 20; b++) {
      const tb = b * beat;
      if (tb >= FREEZE) break;
      const kickGain = tb < 4.0 ? 0.16 : 0.34;
      tr.kick(tb, kickGain);
      if (tb >= 2.0) {
        tr.hat(tb + 0.25, tb >= DROP ? 0.14 : 0.08, tb >= DROP);
      }
      // Minimal rational A-minor sub bass pulse
      if (b % 2 === 0 && tb >= 2.0) {
        tr.note(tb, {
          wave: "square",
          freq: b % 4 === 0 ? NOTE_HZ.A2 : NOTE_HZ.E3 * 0.5,
          duration: 0.22,
          gain: tb >= DROP ? 0.11 : 0.06,
        });
      }
    }
    // Group turn locks on a punchy kick at 4.0
    tr.kick(EV.group_turn.t, 0.38);

    // ---- Intro / assembly (one action per beat) ----
    tr.click(EV.marks.t, 1500, 0.14);
    const G = cues.grid;
    for (let d = 0; d < 8; d++) {
      const tt = G.land0 + d * G.step;
      tr.click(tt, d % 2 === 0 ? 1350 : 2500, 0.11 + 0.008 * d);
    }
    for (let i = 1; i <= 4; i++) {
      const e = EV["target" + i];
      tr.click(e.t, 1900, 0.13);
    }
    // circle_land
    tr.kick(EV.circle_land.t, 0.3);
    tr.note(EV.circle_land.t, { wave: "sine", freq: NOTE_HZ.A3, duration: 0.18, gain: 0.2, pan: panX(720) });
    // bar_land
    tr.click(EV.bar_land.t, 1100, 0.28);
    // tri_in / tri_flip
    tr.note(EV.tri_in.t, { wave: "square", freq: NOTE_HZ.E5, duration: 0.06, gain: 0.14, pan: 0.6 });
    tr.whoosh(EV.tri_flip.t - 0.1, 0.2, 0.13);
    tr.click(EV.tri_flip.t, 1650, 0.26);
    // sq_scale
    tr.note(EV.sq_scale.t, { wave: "triangle", freq: NOTE_HZ.C5, duration: 0.1, gain: 0.18, pan: panX(600) });
    // circle_slide & pivot
    tr.whoosh(EV.circle_slide.t - 0.08, 0.18, 0.11);
    tr.click(EV.circle_slide.t, 1450, 0.22);
    tr.click(EV.pivot.t, 1250, 0.2);
    tr.note(EV.pivot.t, { wave: "sine", freq: NOTE_HZ.A5, duration: 0.05, gain: 0.12 });
    // group_turn 12-tooth ratchet + punch
    ratchet(tr, EV.group_turn.t0!, EV.group_turn.t, 12, 0.15);
    tr.kick(EV.group_turn.t, 0.36);
    tr.click(EV.group_turn.t, 1200, 0.24);
    // semi_slide
    tr.whoosh(EV.semi_slide.t - 0.08, 0.22, 0.15);
    tr.click(EV.semi_slide.t, 1450, 0.2);
    tr.note(EV.semi_slide.t, { wave: "triangle", freq: NOTE_HZ.E4, duration: 0.12, gain: 0.15, pan: 0.5 });
    // qd_sweep 4-tooth ratchet + click
    ratchet(tr, EV.qd_sweep.t0!, EV.qd_sweep.t, 4, 0.14);
    tr.click(EV.qd_sweep.t, 1200, 0.24);
    // rule zip + ticker_in + red_in + red_split
    tr.whoosh(EV.rule.t - 0.15, 0.22, 0.11);
    tr.click(EV.ticker_in.t, 1950, 0.17);
    tr.note(EV.red_in.t, { wave: "square", freq: NOTE_HZ.G5, duration: 0.05, gain: 0.14, pan: 0.7 });
    tr.note(EV.red_split.t, { wave: "triangle", freq: NOTE_HZ.A5, duration: 0.06, gain: 0.14, pan: 0.75 });
    tr.click(EV.red_split.t, 1550, 0.17);

    // ---- 1/8-beat silence before DROP 6.0 ----
    tr.mute(DROP - 0.125, 0.12);
    tr.kick(DROP, 0.45);
    tr.note(DROP, { wave: "sine", freq: 95, freqEnd: 38, duration: 0.55, gain: 0.26 });

    const [TX0, TY0, TX1, TY1] = cues.trim;
    const notes = ["A5", "C6", "D6", "E6", "G6", "A6", "G6", "E6", "D6", "C6"];

    const runWave = (
      lands: [number, number][],
      freqBase: number,
      g0: number,
      blipEvery: number,
      ri: number
    ) => {
      const t0 = Math.min(...lands.map(([l]) => l));
      const t1 = Math.max(...lands.map(([l]) => l));
      const bins = new Map<number, [number, number][]>();
      for (const [l, x] of lands) {
        const k = Math.round(((l - t0) / Math.max(1e-6, t1 - t0)) * 9);
        const arr = bins.get(k) || [];
        arr.push([l, x]);
        bins.set(k, arr);
      }
      for (const k of Array.from(bins.keys()).sort((a, b) => a - b)) {
        const b = bins.get(k)!;
        let l = Math.min(...b.map(([tt]) => tt));
        const x = b.reduce((s, [, xx]) => s + xx, 0) / b.length;
        if (l >= FREEZE - 1e-6) l = FREEZE - 0.004;
        tr.click(l, freqBase + k * 60, g0 * (0.8 + 0.04 * k));
        if (blipEvery > 0 && k % blipEvery === 0) {
          tr.note(l, {
            wave: "triangle",
            freq: NOTE_HZ[notes[(k + ri * 2) % notes.length]],
            duration: 0.045,
            gain: g0 * 0.72,
            pan: panX(x),
          });
        }
      }
    };

    // R1 rotate
    {
      const r = RP.R1;
      const [ox, oy] = r.origin;
      const tiles: [number, number][] = [];
      for (let y = TY0 + 60; y < TY1; y += 120) for (let x = TX0 + 60; x < TX1; x += 120) tiles.push([x, y]);
      const mx = Math.max(...tiles.map(([x, y]) => Math.hypot(x - ox, y - oy)));
      runWave(
        tiles.map(([x, y]) => [r.start + (Math.hypot(x - ox, y - oy) / mx) * r.span + r.dur, x]),
        2400,
        0.15,
        3,
        0
      );
    }
    // R2 flip
    const blocks: [number, number][] = [];
    for (let y = TY0 + 120; y < TY1; y += 240) for (let x = TX0 + 120; x < TX1; x += 240) blocks.push([x, y]);
    {
      const r = RP.R2;
      const mm = TX1 - 120 - TX0 + (TY1 - 120 - TY0);
      runWave(
        blocks.map(([x, y]) => [r.start + ((x - TX0 + (y - TY0)) / mm) * r.span + r.dur, x]),
        1650,
        0.17,
        4,
        1
      );
      tr.whoosh(r.start + 0.3, 0.35, 0.14);
    }

    // 7.0 Reveal: giant Kandinsky triad lands -> punch + A minor 9 dub stab + crash + 3 label ticks
    const rv = EV.reveal.t;
    tr.kick(rv, 0.42);
    tr.chord(rv, [NOTE_HZ.A3, NOTE_HZ.C4, NOTE_HZ.E4, NOTE_HZ.G4, NOTE_HZ.B4], {
      wave: "saw",
      duration: 0.42,
      gain: 0.14,
      attack: 0.006,
    });
    tr.hat(rv, 0.2, true);
    const labNotes = [NOTE_HZ.A5, NOTE_HZ.C6, NOTE_HZ.E6];
    const labXs = [360, 960, 1560];
    cues.labels.forEach((tt, i) => {
      tr.click(tt, 1400, 0.14);
      tr.note(tt, { wave: "triangle", freq: labNotes[i], duration: 0.055, gain: 0.12, pan: panX(labXs[i]) });
    });

    // R3 slide
    {
      const r = RP.R3;
      const cols: number[] = [];
      for (let x = TX0 + 120; x < TX1; x += 240) cols.push(x);
      runWave(
        cols.map((x) => [r.start + ((TX1 - 120 - x) / (TX1 - 120 - (TX0 + 120))) * r.span + r.dur, x]),
        1300,
        0.18,
        0,
        2
      );
      tr.whoosh(r.start + r.dur + r.span, 0.25, 0.12);
    }

    // R4 converge
    {
      const r = RP.R4;
      const rs = blocks.map(([x, y]) => Math.hypot(x - 960, y - 540));
      const mxR = Math.max(...rs);
      const mnR = Math.min(...rs);
      runWave(
        blocks.map(([x, y]) => [r.start + ((mxR - Math.hypot(x - 960, y - 540)) / (mxR - mnR)) * r.span + r.dur, x]),
        1700,
        0.17,
        3,
        3
      );
    }

    // ---- 8.0 Freeze + BAUHAUS letters + ticker + 16th hat build + 9.5 PRESS LOCK ----
    tr.kick(FREEZE, 0.36);
    tr.click(FREEZE, 1100, 0.24);
    const L = cues.letters;
    ["A4", "C5", "D5", "E5", "G5", "A5", "C6"].forEach((n, i) => {
      const tt = L.t0 + i * L.step;
      tr.note(tt, { wave: "triangle", freq: NOTE_HZ[n], duration: 0.14, gain: i ? 0.18 : 0.14, pan: -0.75 });
      if (i) tr.click(tt, 1450, 0.13);
    });
    cues.ticker.forEach((tt, i) => {
      tr.click(tt, i % 2 === 0 ? 1950 : 1550, 0.2);
    });
    tr.note(EV.type_small.t, { wave: "sine", freq: NOTE_HZ.E6, duration: 0.3, gain: 0.12, pan: -0.6 });

    // Warm A-minor ringing pad under the 8.0-10.0 hold
    tr.chord(FREEZE, [NOTE_HZ.A3, NOTE_HZ.C4, NOTE_HZ.E4, NOTE_HZ.B4], {
      wave: "triangle",
      duration: 10.0 - FREEZE,
      gain: 0.08,
      attack: 0.08,
    });

    // 16th-note closed-hat build 8.5 -> 9.5 into press lock
    const lk = EV.lock.t;
    for (let k = 0; k < 16; k++) {
      const tt = FREEZE + 0.5 + k * 0.0625;
      tr.hat(tt, 0.06 + (0.09 * k) / 15 + (k % 4 === 0 ? 0.03 : 0), false);
    }
    tr.whoosh(lk - 0.45, 0.45, 0.1);
    tr.kick(lk, 0.34);
    tr.click(lk, 1150, 0.28);
    tr.chord(lk, [NOTE_HZ.A2, NOTE_HZ.E3, NOTE_HZ.A3, NOTE_HZ.C4, NOTE_HZ.E4], {
      wave: "saw",
      duration: 0.48,
      gain: 0.12,
      attack: 0.006,
    });
    if (cues.tickerVisualOnly?.[0]) {
      tr.click(cues.tickerVisualOnly[0], 1550, 0.09);
    }
  });
}
