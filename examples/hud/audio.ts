import type { AssetsLoader } from "@anonmotion/core";
import { midiHz } from "../shared/audio";
import K from "./cues.json";

// Faithful 1:1 port of 22-hud/audio.py:
// 120 BPM D Phrygian darksynth anchored at LOCK = 6.40s + KESTREL D-F-A glockenspiel motif
// + CRT power-on/off + HUD boot layer beeps + radar blips + candidate hops + accelerating
// lock ratchet + 250ms pre-lock tension duck + LOCK impact/alarm/dive synth + resolve + uplink SENT.
export function buildHudAudio(assets: AssetsLoader) {
  return assets.track(K.duration, (t) => {
    const LOCK = K.lock; // 6.40s
    const beat = 60 / K.bpm; // 0.50s
    const step = beat / 4; // 0.125s (16th notes)
    const sd = K.signal_detected; // 4.40s

    // 1) D Phrygian darksynth driving 16th bass + industrial percussion
    // D2=38, Eb2=39, F2=41, G2=43, A2=45, Bb2=46, C3=48
    const bassPre = [38, 38, 38, 38, 38, 38, 39, 38, 38, 38, 41, 38, 38, 38, 45, 43];
    const bassDrop = [38, 38, 50, 38, 39, 38, 50, 39, 41, 38, 46, 45, 38, 38, 39, 38];

    for (let sec = 0.4; sec < 9.62; sec += step) {
      const idx = Math.round(sec / step);
      const inHole = sec >= 6.15 && sec < 6.39;
      const inBuild = sec >= sd && sec < LOCK;
      const postLock = sec >= LOCK;
      const noteM = postLock ? bassDrop[idx % bassDrop.length] : bassPre[idx % bassPre.length];

      const bGain = inHole ? 0.04 : postLock ? 0.2 : inBuild ? 0.11 : 0.13;
      t.note(sec, {
        wave: inHole ? "triangle" : "saw",
        freq: midiHz(noteM),
        duration: step * 0.82,
        gain: bGain,
      });

      if (postLock && idx % 2 === 0) {
        // Driving darksynth octave arp
        const arpM = [62, 65, 69, 63, 62, 69, 70, 69][Math.floor(idx / 2) % 8];
        t.note(sec, {
          wave: "pulse",
          duty: 0.25,
          freq: midiHz(arpM),
          duration: step * 1.4,
          gain: 0.07,
          pan: (idx % 4 === 0 ? -0.35 : 0.35),
        });
      }
    }

    // Beat-locked kicks, snares, hats
    for (let sec = 0.4; sec < 9.6; sec += beat) {
      if (sec >= 6.15 && sec < 6.38) continue; // 250ms pre-lock tension hole
      const bIdx = Math.round((sec - LOCK) / beat);
      if (sec >= LOCK) {
        t.kick(sec, Math.abs(sec - LOCK) < 0.02 ? 0.52 : 0.4);
        if (Math.abs(bIdx) % 2 === 1) t.snare(sec, 0.34, false);
        t.hat(sec + beat * 0.5, 0.09);
      } else if (sec >= K.data_live) {
        t.kick(sec, sec >= sd ? 0.24 : 0.3);
        t.hat(sec + beat * 0.5, 0.06);
      }
    }

    // Helper: KESTREL-9 D-F-A glockenspiel call-sign motif
    const motif = (t0: number, notes: number[], gain: number, dt = 0.065) => {
      notes.forEach((n, i) => {
        t.note(t0 + i * dt, {
          wave: "sine",
          freq: midiHz(n),
          duration: i === notes.length - 1 ? 0.85 : 0.32,
          gain: gain * (i === notes.length - 1 ? 1.0 : 0.8),
        });
        t.note(t0 + i * dt, {
          wave: "triangle",
          freq: midiHz(n + 12),
          duration: 0.14,
          gain: gain * 0.3,
        });
      });
    };

    // 2) HOOK: CRT power-on + sub thump + frame open + D-F-A motif
    t.note(0.0, { wave: "sine", freq: 140, freqEnd: 3200, duration: 0.22, gain: 0.15 });
    t.kick(0.02, 0.36);
    t.whoosh(K.boot.frame, 0.25, 0.14);
    t.note(K.boot.frame, { wave: "sine", freq: midiHz(74), duration: 0.18, gain: 0.12 });
    motif(K.boot.frame, [74, 77, 81], 0.16);

    // 3) BOOT: one beep per hierarchy layer walking up the D minor chord
    const bootLayers: [number, number, number][] = [
      [K.boot.ring_outer, 74, 0],
      [K.boot.ring_ticks, 77, 0],
      [K.boot.ring_inner, 81, 0],
      [K.boot.panel_left, 84, -0.55],
      [K.boot.panel_right, 86, 0.55],
    ];
    for (const [bt, noteM, pan] of bootLayers) {
      t.note(bt, { wave: "sine", freq: midiHz(noteM), duration: 0.08, gain: 0.14, pan });
    }
    t.whoosh(K.boot.hex + 0.4, 0.85, 0.12);

    // Boot log typing ticks
    const logT = [0.4, 0.66, 0.92, 1.18, 1.44, 1.7];
    for (const lt of logT) {
      t.click(lt, 1800, 0.07);
      t.click(lt + 0.08, 2000, 0.06);
      t.click(lt + 0.23, 3200, 0.1); // [OK] tick
    }

    // 4) DATA LIVE: radar sweep pings + blips + data rolls + KESTREL-9 ground track
    t.note(K.radar_start, { wave: "sine", freq: midiHz(86), duration: 0.14, gain: 0.16, pan: -0.6 });
    const th0 = K.radar_theta0_deg;
    for (const b of K.radar_blips) {
      let bt = K.radar_start + (((b.brg - th0) % 360) + 360) % 360 / 180;
      while (bt < LOCK - 0.2) {
        t.note(bt, { wave: "sine", freq: midiHz(93), duration: 0.05, gain: 0.07, pan: -0.6 });
        bt += 2.0;
      }
    }
    for (const dr of K.data_rolls) {
      t.click(dr, 2200, 0.09);
    }
    // KESTREL-9 ground track accent at 3.40s
    t.note(K.ground_track, { wave: "sine", freq: midiHz(81), duration: 0.2, gain: 0.16, pan: 0.2 });
    t.whoosh(K.ground_track - 0.05, 0.24, 0.12);

    // 5) ACQUIRE: signal detected (4.40s), candidate hops, accelerating lock ratchet
    t.click(sd, 1400, 0.24);
    t.note(sd, { wave: "square", freq: 1174, duration: 0.1, gain: 0.14 });
    t.note(sd + 0.12, { wave: "square", freq: 1568, duration: 0.12, gain: 0.14 });
    motif(sd + 0.02, [62, 65, 69], 0.14, 0.08);

    // Candidate hops (CND-01, CND-02 error, CND-03 lock)
    K.candidates.slice(0, 2).forEach((ct, i) => {
      t.whoosh(ct - 0.07, 0.18, 0.12);
      t.note(ct, { wave: "sine", freq: midiHz(74 + 5 * i), duration: 0.09, gain: 0.15 });
      t.note(ct + 0.28, { wave: "saw", freq: 240, freqEnd: 180, duration: 0.1, gain: 0.11 });
    });
    t.whoosh(K.candidates[2] - 0.07, 0.18, 0.12);
    t.note(K.brackets_in, { wave: "sine", freq: midiHz(90), duration: 0.14, gain: 0.18 });

    // Lock-progress accelerating ratchet ticks (5.90 -> 6.27s)
    const bi = K.brackets_in;
    const sn = K.snap;
    for (let k = 1; k < 10; k++) {
      const tk = bi + (sn - bi) * Math.sqrt(k / 12);
      t.click(tk, 2400 + k * 140, 0.08 + k * 0.01);
    }
    // Ascending lock-on tone resolving onto D6 at LOCK
    t.note(bi, { wave: "sine", freq: 587, freqEnd: 1174.66, duration: LOCK - bi, gain: 0.14 });
    t.whoosh(bi + 0.1, 0.32, 0.15);

    // 6) HERO: bracket snap + LOCK impact (6.40s) + alarm + octave dive synth + resolve (7.10s)
    t.whoosh(sn - 0.02, 0.14, 0.18);
    t.note(K.settle, { wave: "sine", freq: midiHz(86), duration: 0.06, gain: 0.16 });
    t.kick(LOCK, 0.56);
    t.snare(LOCK, 0.42, true);
    t.note(LOCK, { wave: "sine", freq: 95, freqEnd: 36, duration: 0.9, gain: 0.26 });
    // Dive saw+sub glide D3 -> D2 (6.43 -> 7.10s)
    t.note(LOCK + 1 / 30, {
      wave: "saw",
      freq: midiHz(50),
      freqEnd: midiHz(38),
      duration: 0.67,
      gain: 0.18,
    });
    // Alarm pulses
    for (const at of K.alarm) {
      t.note(at, { wave: "square", freq: 1174, duration: 0.12, gain: at === LOCK ? 0.16 : 0.11 });
      t.note(at + 0.14, { wave: "square", freq: 1568, duration: 0.16, gain: at === LOCK ? 0.16 : 0.11 });
    }
    for (const pt of K.alert_pulses) {
      t.note(pt, { wave: "sine", freq: midiHz(86), duration: 0.12, gain: 0.1 });
    }
    // Resolve hit at 7.10s
    t.click(K.resolve, 2800, 0.22);
    t.whoosh(K.resolve, 0.22, 0.14);
    // Coord typing clicks at 7.25s
    for (let i = 0; i < 8; i++) {
      t.click(K.coords + i * 0.055, 2100, 0.06);
    }

    // 7) END: downward motif A-F-D at 8.90s + UPLINK SENT stamp at 9.40s + CRT power-off
    motif(K.end_hold, [81, 77, 74], 0.16, 0.09);
    for (let i = 0; i < 6; i++) {
      t.click(9.0 + i * 0.065, 2500 + i * 120, 0.08);
    }
    // SENT ✓ confirm at 9.40s
    t.note(9.4, { wave: "sine", freq: midiHz(86), duration: 0.18, gain: 0.18, pan: 0.5 });
    t.note(9.45, { wave: "sine", freq: midiHz(93), duration: 0.22, gain: 0.15, pan: 0.5 });
    t.click(9.4, 3400, 0.16);

    // CRT power-off at 9.767s
    t.mute(9.82, K.duration - 9.82);
    t.note(K.power_off, { wave: "sine", freq: 3600, freqEnd: 160, duration: 0.14, gain: 0.16 });
  });
}
