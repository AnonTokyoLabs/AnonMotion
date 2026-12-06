// Beat grid for MyGO!!!!!「影色舞」(analysed offline: 162 BPM, first downbeat ≈ 0.095 s).
// Every scene boundary is expressed in bars/beats so cuts land exactly on the music.
export const FPS = 30;
export const W = 1920;
export const H = 1080;
export const BPM = 162;
export const PHASE = 0.095;
export const BEAT = 60 / BPM; // 0.370 s
export const BAR = BEAT * 4; // 1.481 s

/** Song time (seconds) of beat n. */
export const beatT = (n: number) => PHASE + n * BEAT;
/** Song time (seconds) of bar n (4/4). */
export const barT = (n: number) => beatT(n * 4);
/** Frame index of a song time. */
export const fr = (sec: number) => Math.round(sec * FPS);

/** Continuous beat position at song time t. */
export const beatPos = (t: number) => (t - PHASE) / BEAT;
/** 1 on the beat, decaying to 0 before the next one (for pumps / shakes). */
export const beatPulse = (t: number, decay = 6) => {
  const b = beatPos(t);
  if (b < 0) return 0;
  return Math.exp(-(b - Math.floor(b)) * decay);
};

// Song structure (seconds).
export const STOP1 = beatT(47); // 17.50 s: band stop before verse
export const STOP2 = beatT(240); // 88.98 s: band stop after chorus — the film's final hit
export const END_SEC = STOP2 + 1.6;
export const DURATION = fr(END_SEC);

export interface SceneDef { id: string; from: number; to: number }
// [start, end) in seconds; each value is a bar/beat on the grid.
export const SCENES: SceneDef[] = [
  { id: "open", from: 0, to: barT(4) }, // 0.00 – 6.02  intro riff
  { id: "title", from: barT(4), to: barT(8) }, // 6.02 – 11.95 first big hit
  { id: "pipeline", from: barT(8), to: barT(12) }, // 11.95 – 17.87 (stop beat inside)
  { id: "compare", from: barT(12), to: barT(18) }, // 17.87 – 26.76 verse
  { id: "gpu", from: barT(18), to: barT(20) }, // 26.76 – 29.72 accent fill
  { id: "tiers", from: barT(20), to: barT(27) }, // 29.72 – 40.09 visual capabilities (UI / drawing / shader)
  { id: "effects", from: barT(27), to: barT(32) }, // 40.09 – 47.50 77 effects rapid fire
  { id: "motion", from: barT(32), to: barT(36) }, // 47.50 – 53.43 three motion layers
  { id: "speed", from: barT(36), to: barT(44) }, // 53.43 – 65.28 CHORUS: performance
  { id: "audio", from: barT(44), to: barT(51) }, // 65.28 – 75.65 audio / captions
  { id: "studio", from: barT(51), to: barT(56) }, // 75.65 – 83.06 studio / player / CLI
  { id: "finale", from: barT(56), to: END_SEC }, // 83.06 – end  logo + stop
];
