import { Composition, AbsoluteFill, Box, random, randomFloat, randomInt, randomPick } from "anonmotion";
import { randomFloat as randomFloatCore, randomInt as randomIntCore, randomPick as randomPickCore } from "@anonmotion/core";

function assertThrows(fn: () => void, label: string) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(`${label}: expected throw`);
}

function RandomScene() {
  // 1. Determinism & alias parity
  if (randomFloat("p-1", -10, 10) !== randomFloatCore("p-1", -10, 10)) {
    throw new Error("randomFloat not deterministic or alias mismatch");
  }
  if (randomInt("p-1", 1, 6) !== randomIntCore("p-1", 1, 6)) {
    throw new Error("randomInt not deterministic or alias mismatch");
  }
  const palette = ["#ef4444", "#22c55e", "#3b82f6", "#f59e0b"] as const;
  if (randomPick("p-1", palette) !== randomPickCore("p-1", palette)) {
    throw new Error("randomPick not deterministic or alias mismatch");
  }

  // 2. randomFloat bounds, swapped bounds, equal bounds
  for (let i = 0; i < 64; i++) {
    const v = randomFloat(`f-${i}`, -5, 12.5);
    if (!(v >= -5 && v < 12.5)) throw new Error(`randomFloat out of range: ${v}`);
    const swapped = randomFloat(`f-${i}`, 12.5, -5);
    if (swapped !== v) throw new Error(`randomFloat swapped mismatch: ${swapped} vs ${v}`);
  }
  if (randomFloat("eq", 7, 7) !== 7) throw new Error("randomFloat equal bounds failed");

  // 3. randomInt inclusive integer bounds, negative ranges, swapped bounds, equal bounds
  const seen = new Set<number>();
  for (let i = 0; i < 120; i++) {
    const v = randomInt(`i-${i}`, -2, 2);
    if (!Number.isInteger(v) || v < -2 || v > 2) throw new Error(`randomInt out of range: ${v}`);
    seen.add(v);
    if (randomInt(`i-${i}`, 2, -2) !== v) throw new Error("randomInt swapped bounds mismatch");
  }
  for (const k of [-2, -1, 0, 1, 2]) {
    if (!seen.has(k)) throw new Error(`randomInt did not cover inclusive value ${k}`);
  }
  if (randomInt("eq", 5, 5) !== 5) throw new Error("randomInt equal bounds failed");

  // 4. randomPick coverage, single item, empty error
  const picked = new Set<string>();
  for (let i = 0; i < 64; i++) {
    const c = randomPick(`c-${i}`, palette);
    if (!palette.includes(c)) throw new Error(`randomPick returned invalid item: ${c}`);
    picked.add(c);
  }
  if (picked.size < 4) throw new Error(`randomPick poor coverage: ${picked.size}`);
  if (randomPick("one", ["only"]) !== "only") throw new Error("randomPick single element failed");
  assertThrows(() => randomPick("empty", []), "randomPick empty array");

  // 5. Numeric seed support & consistency with random()
  const base = random(42);
  if (Math.abs(randomFloat(42, 10, 20) - (10 + base * 10)) > 1e-12) {
    throw new Error("randomFloat numeric seed mismatch with random()");
  }

  return (
    <AbsoluteFill bg="#0f172a">
      {Array.from({ length: 6 }, (_, i) => (
        <Box
          key={i}
          absolute
          left={randomFloat(`x-${i}`, 10, 140)}
          top={randomInt(`y-${i}`, 10, 100)}
          width={24}
          height={24}
          bg={randomPick(`bg-${i}`, palette)}
        />
      ))}
    </AbsoluteFill>
  );
}

export default () => (
  <Composition
    id="random-helpers"
    component={RandomScene}
    width={200}
    height={160}
    fps={30}
    durationInFrames={5}
  />
);
