import type { AssetsLoader } from "@anonmotion/core";
import { F, FR, T } from "./theme";

const NOTE: Record<string, number> = {
  F1: 43.65,
  A1: 55.0,
  Bb1: 58.27,
  C2: 65.41,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  F5: 698.46,
  A5: 880.0,
  C6: 1046.5,
  D6: 1174.66,
  F6: 1396.91,
};

export function buildFlatVectorAudio(assets: AssetsLoader) {
  return assets.track(10.0, (t) => {
    const marimba = (sec: number, freq: number, dur = 0.45, gain = 0.22, pan = 0) => {
      t.note(sec, { wave: "triangle", freq, duration: dur, gain, attack: 0.004, pan });
      t.note(sec, { wave: "sine", freq: freq * 2, duration: dur * 0.45, gain: gain * 0.25, attack: 0.003, pan });
    };

    // ---- 120 BPM F-major pop groove (0..10s)
    // Intro/city (0..4.0), Build (4.0..6.0), Drop (6.0..8.0), Outro/Lockup (8.0..10.0)
    const prog: [number, number, number[]][] = [
      [0.0, 2.0, [NOTE.F3, NOTE.A3, NOTE.C4, NOTE.E4]],     // Fmaj7
      [2.0, 4.0, [NOTE.D4 / 2, NOTE.F3, NOTE.A3, NOTE.C4]], // Dm7
      [4.0, 6.0, [NOTE.Bb3, NOTE.D4, NOTE.F4, NOTE.A4]],    // Bbmaj7 (build)
      [6.0, 6.5, [NOTE.F3, NOTE.A3, NOTE.C4, NOTE.F4]],     // Drop: F
      [6.5, 7.0, [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.A4]],     // Am
      [7.0, 7.5, [NOTE.Bb3, NOTE.D4, NOTE.F4, NOTE.Bb4]],   // Bb
      [7.5, 8.0, [NOTE.C4, NOTE.E4, NOTE.G3 * 2, NOTE.C5]], // C
      [8.0, 10.0, [NOTE.F3, NOTE.A3, NOTE.C4, NOTE.F4]],    // Fmaj resolve
    ];
    for (const [start, end, chord] of prog) {
      const dur = end - start;
      t.chord(start, chord, {
        wave: "triangle",
        duration: dur * 0.95,
        gain: start >= 6.0 && start < 8.0 ? 0.16 : 0.11,
        attack: 0.04,
      });
    }

    // Drums: 4-on-the-floor kick & backbeat snare + hats (muted during pre-drop breath)
    for (let beat = 0; beat < 18; beat++) {
      const sec = beat * 0.5;
      if (sec >= 4.8 && sec < 6.0) continue; // riser section
      const isDrop = sec >= 6.0 && sec < 8.0;
      if (sec >= 1.0 && sec < 8.6) {
        t.kick(sec, isDrop ? 0.42 : 0.26);
        if (beat % 2 === 1) t.snare(sec, isDrop ? 0.24 : 0.14);
        t.hat(sec + 0.25, isDrop ? 0.11 : 0.06);
      }
    }

    // Build riser + accelerating snare roll (4.6..5.93)
    t.whoosh(4.65, 1.32, 0.22);
    const rollSteps = 18;
    for (let i = 0; i < rollSteps; i++) {
      const p = i / rollSteps;
      const sec = 4.6 + (T("burst1") - F(2) - 4.6) * (p ** 0.72);
      t.snare(sec, 0.08 + 0.18 * p);
    }

    // Pre-hit micro-sucks (~45ms dips right before major hits, matching audio.py)
    const HITS = [
      T("glass") - F(2),
      T("wipe2") + F(2),
      T("slam"),
      T("burst1"),
      T("merge"),
      T("dotLand2"),
    ];
    for (const h of HITS) {
      t.mute(h - 0.052, 0.045);
    }

    // ---- SONIC LOGO: 4-note marimba motif F5-A5-C6-A5
    const MOTIF = [NOTE.F5, NOTE.A5, NOTE.C6, NOTE.A5];
    MOTIF.forEach((f, k) => marimba(T("ping") + k * F(2.5), f, 0.42, 0.16, 0.18));

    // Drop: motif answered one note per quadrant landing + 3rd harmony + 808 roots
    const DROP: [number, number, "burst1" | "burst2" | "burst3" | "burst4", number][] = [
      [NOTE.A5, NOTE.F1, "burst1", -0.35],
      [NOTE.C6, NOTE.A1, "burst2", 0.35],
      [NOTE.D6, NOTE.Bb1, "burst3", 0.35],
      [NOTE.C6, NOTE.C2, "burst4", -0.35],
    ];
    DROP.forEach(([h3, root, key, pan], k) => {
      const at = T(key);
      marimba(at, MOTIF[k], 0.55, 0.26, pan);
      marimba(at, h3, 0.5, 0.16, -pan * 0.5);
      t.note(at, { wave: "sine", freq: root, duration: 0.46, gain: 0.34, attack: 0.004 });
      t.pop(at, 480 + k * 55, 0.26);
    });
    t.kick(T("burst1"), 0.46);
    t.sparkle(T("burst4") + F(5), 0.18); // coin ding

    // Lockup motif resolution: F5-A5-C6 apex lead-in -> F6 + F1 808 on dotLand2
    [NOTE.F5, NOTE.A5, NOTE.C6].forEach((f, k) =>
      marimba(T("dotApex") + k * F(2), f, 0.35, 0.18 + 0.02 * k)
    );
    marimba(T("dotLand2"), NOTE.F6, 1.35, 0.3, 0.08);
    t.note(T("dotLand2"), { wave: "sine", freq: NOTE.F1, duration: 1.2, gain: 0.36, attack: 0.005 });

    // ---- Act 1 SFX: the dot
    t.whoosh(F(7), 0.4, 0.14); // ground sweep
    t.pop(T("impact1") - F(1), 420, 0.32);
    t.kick(T("impact1"), 0.3);
    t.pop(T("impact2") - F(1), 600, 0.22);
    t.whoosh(T("launch") + F(3), 0.34, 0.24);
    t.sparkle(T("sunLand"), 0.22);

    // ---- City skyline glissando & bus pass-by
    [NOTE.F4, NOTE.A4, NOTE.C5, NOTE.F5, NOTE.A5].forEach((f, k) => {
      marimba(T("bldStart") + F(k * 2 * FR.bldStagger + 1), f, 0.28, 0.14 + 0.02 * k);
    });
    t.whoosh(2.23, 0.65, 0.12); // bus
    t.sparkle(T("winStart"), 0.15);
    t.click(T("heroWin"), 1500, 0.24);

    // ---- Push through hero window
    t.pop(F(101), 480, 0.18);
    t.whoosh(T("glass") - F(4), 0.55, 0.24);
    t.pop(T("glass"), 580, 0.3);
    t.pop(T("glass") - F(2), 700, 0.16);
    for (let i = 0; i < 6; i++) {
      t.click(T("arrive") + F(1) + i / 11, 1800 + (i % 3) * 180, 0.1);
    }

    // ---- Interior reaction & shape wipes
    t.whoosh(T("headSnap"), 0.18, 0.16);
    t.pop(T("exclaim") - F(1), 720, 0.24);
    t.whoosh(T("wipe") + F(4), 0.45, 0.18);
    t.pop(T("wipe2") + F(2), 440, 0.26);
    t.pop(F(156), 560, 0.22);
    t.kick(T("slam"), 0.34);
    t.pop(T("coreDot"), 580, 0.16);
    t.pop(T("coreHit"), 650, 0.22);

    // ---- Collapse -> Merge -> Lockup
    t.pop(F(236), 500, 0.22);
    t.whoosh(T("merge") - F(3), 0.3, 0.22);
    t.pop(F(238), 680, 0.24);
    t.pop(F(239), 580, 0.16);
    t.pop(T("merge"), 390, 0.3);
    t.kick(T("merge"), 0.36);
    t.pop(T("merge") + F(4), 620, 0.2);
    t.whoosh(T("dotLand2") - F(1), 0.18, 0.15);
    t.pop(T("dotLand2") - F(1), 540, 0.32);
    t.sparkle(T("dotLand2"), 0.24);
    t.pop(T("cnFlip"), 780, 0.14);
    t.sparkle(T("cnFlip"), 0.16);
  });
}
