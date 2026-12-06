import type { AssetsLoader } from "@anonmotion/core";
import { midiHz } from "../shared/audio";
import cues from "./cues.json";

// Faithful procedural soundtrack synced 1:1 to 10-synthwave/cues.json & audio.py
// 100 BPM A minor synthwave + VHS tracking + oncoming doppler horn + slam launch + gated neon strike + CRT power-off
export function buildSynthwaveAudio(assets: AssetsLoader) {
  return assets.track(cues.duration, (t) => {
    const beat = 60 / cues.bpm; // 0.6s
    const step = beat / 4; // 0.15s (16th notes)
    const slam = cues.slam; // 4.2s
    const ignite = cues.ignite; // 6.6s
    const stopT = cues.stop; // 9.667s

    // A minor synthwave progression (Am -> F -> C -> G)
    const bassSeq = [
      45, 45, 45, 45, 45, 45, 45, 45, // A2
      41, 41, 41, 41, 41, 41, 41, 41, // F2
      48, 48, 48, 48, 48, 48, 48, 48, // C3
      43, 43, 43, 43, 43, 43, 43, 43, // G2
    ];
    const arpSeq = [57, 60, 64, 69, 64, 60, 64, 67];

    // 1) Driving 16th-note analog saw bass + 80s drums (100 BPM anchored at drop=4.2s)
    for (let sec = 0.0; sec < stopT; sec += step) {
      const idx = Math.round(sec / step);
      const muffled = sec < cues.track_lock;
      const inBuild = sec >= cues.build && sec < slam;
      const postSlam = sec >= slam;

      // Bassline
      const bGain = muffled ? 0.06 : postSlam ? 0.18 : 0.13;
      t.note(sec, {
        wave: muffled ? "triangle" : "saw",
        freq: midiHz(bassSeq[idx % bassSeq.length]),
        duration: step * 0.88,
        gain: bGain,
      });

      // Retro 16th arpeggio after build
      if (inBuild || postSlam) {
        t.note(sec, {
          wave: "pulse",
          duty: 0.25,
          freq: midiHz(arpSeq[idx % arpSeq.length]),
          duration: step * 0.72,
          gain: postSlam ? 0.075 : 0.045,
          pan: (idx % 2 === 0 ? -0.3 : 0.3),
        });
      }

      // 80s lead enters on neon strike (6.6s)
      if (sec >= ignite && idx % 2 === 0) {
        const leadNotes = [69, 72, 76, 79, 76, 72, 74, 71];
        t.note(sec, {
          wave: "saw",
          freq: midiHz(leadNotes[Math.floor(idx / 2) % leadNotes.length]),
          duration: step * 1.8,
          gain: 0.11,
          attack: 0.01,
        });
      }
    }

    // Kicks & huge 80s gated snares locked to 100 BPM from drop
    for (let sec = cues.build; sec < stopT; sec += beat) {
      const kIdx = Math.round((sec - slam) / beat);
      if (sec >= slam) {
        t.kick(sec, sec === slam || Math.abs(sec - cues.outro) < 0.05 ? 0.48 : 0.38);
        if (Math.abs(kIdx) % 2 === 1) {
          t.snare(sec, 0.34, true); // gated 80s snare
        }
        t.hat(sec + beat * 0.5, 0.07);
      } else {
        t.kick(sec, 0.22);
      }
    }

    // Build pulses before slam
    for (const [bp, amp] of cues.build_pulses) {
      t.kick(bp, 0.25 + amp * 0.2);
      t.hat(bp, 0.09);
    }

    // Lush analog 80s pads
    t.chord(cues.track_lock, [220, 261.63, 329.63, 440], {
      wave: "saw",
      duration: 2.8,
      gain: 0.08,
      attack: 0.35,
    });
    t.chord(slam, [220, 261.63, 329.63, 440], {
      wave: "saw",
      duration: 2.3,
      gain: 0.12,
      attack: 0.15,
    });
    // Hero i-chord pad swell at neon strike (6.6s)
    t.chord(ignite, [220, 261.63, 329.63, 440, 659.25], {
      wave: "saw",
      duration: 2.8,
      gain: 0.15,
      attack: 0.12,
    });

    // 2) Opening VHS static, CRT power-on whine, head-switch lock at 1.0s
    t.note(0.0, { wave: "noise", duration: 1.0, gain: 0.07, env: "decay" });
    t.note(0.02, { wave: "sine", freq: 180, freqEnd: 2400, duration: 0.18, gain: 0.1 });
    t.click(cues.track_lock, 1200, 0.25);
    t.whoosh(cues.tilt_up[0] + 0.6, 0.8, 0.14);

    // 3) Palm tree pass-by whooshes
    cues.palm_pass.forEach((tp, i) => {
      t.whoosh(tp, 0.38, tp < slam ? 0.15 : 0.08);
      void i;
    });

    // 4) Tape glitches
    for (const gt of cues.glitches) {
      t.click(gt, 2400, gt > slam ? 0.1 : 0.16);
    }

    // 5) Lane change swerve + oncoming doppler horn (pass at 2.25s)
    t.whoosh(cues.lane_change[0], 0.45, 0.16);
    t.note(1.78, {
      wave: "saw",
      freq: 468,
      freqEnd: 412,
      duration: 0.58,
      gain: 0.12,
      attack: 0.04,
      pan: 0.45,
    });
    t.note(1.78, {
      wave: "saw",
      freq: 556,
      freqEnd: 490,
      duration: 0.58,
      gain: 0.11,
      attack: 0.04,
      pan: 0.45,
    });
    t.whoosh(cues.oncoming.pass - 0.22, 0.48, 0.24);

    // 6) Tape rewind stutter & hard silence breath before slam (4.02..4.20s)
    t.click(cues.tape_rewind[0], 900, 0.2);
    t.mute(cues.music_gap[0], cues.music_gap[1] - cues.music_gap[0]);

    // 7) SLAM & Car Launch (4.20s)
    t.kick(slam, 0.55);
    t.snare(slam, 0.42, true);
    t.note(slam, { wave: "saw", freq: 60, freqEnd: 165, duration: 0.45, gain: 0.22 });
    t.note(slam + 0.42, { wave: "saw", freq: 165, freqEnd: 78, duration: 0.9, gain: 0.14 });
    t.whoosh(slam + 0.25, 0.85, 0.16);

    // Chrome star glints
    t.sparkle(cues.glint_star, 0.22);
    t.sparkle(cues.glint2_star - 0.08, 0.14);

    // 8) Neon script trace charge + HERO Neon Strike (6.60s) with frame-accurate OFF mutes
    t.note(cues.neon_trace[0], {
      wave: "sine",
      freq: 220,
      freqEnd: 880,
      duration: cues.neon_trace[1] - cues.neon_trace[0],
      gain: 0.09,
    });
    t.snare(ignite, 0.52, true);
    t.kick(ignite, 0.46);
    // 120 Hz neon transformer buzz
    t.note(ignite, {
      wave: "saw",
      freq: 120,
      duration: stopT - ignite,
      gain: 0.08,
      pan: 0.25,
      env: "sustain",
    });
    // Re-strike glass tinks & switch clicks
    for (const tc of cues.neon_tinks) {
      t.click(tc, 4100, 0.22);
      t.note(tc, { wave: "sine", freq: 4200, duration: 0.05, gain: 0.14, pan: 0.25 });
    }
    // Mute the mix on the neon OFF flicker frames for stark ON/OFF contrast
    for (const [tc, l] of cues.neon_strike) {
      if (l < 0.2) {
        t.mute(tc, 1 / 30);
      }
    }

    // Tagline swipe + 9.0 outro shimmer
    t.whoosh(cues.tagline[0] + 0.08, 0.35, 0.12);
    t.sparkle(cues.outro, 0.18);

    // 9) Tape STOP clunk + motor wind-down + CRT power-off
    t.mute(stopT + 0.08, cues.duration - (stopT + 0.08));
    t.click(stopT, 800, 0.3);
    t.note(stopT, { wave: "sine", freq: 72, freqEnd: 32, duration: 0.14, gain: 0.24 });
    t.note(cues.crt_off[0], {
      wave: "sine",
      freq: 3800,
      freqEnd: 180,
      duration: 0.14,
      gain: 0.16,
    });
  });
}
