// Shared MIDI & note-name frequency helpers for procedural soundtracks.

export const NOTE_MAP: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6,
  G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

export function midi(n: string | number): number {
  if (typeof n === "number") return n;
  const m = /^([A-G][#b]?)(-?\d+)$/.exec(n.trim());
  if (!m) return 60;
  return (parseInt(m[2], 10) + 1) * 12 + NOTE_MAP[m[1]];
}

export function midiHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function hz(n: string | number): number {
  return midiHz(midi(n));
}
