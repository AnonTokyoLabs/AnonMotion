# Characters, Mascots & Story Shorts

A character gives every transition a **physical cause** and gives the film
personality — carrying an output into the frame, reacting to an error, pulling
a lever, or tossing away a broken first attempt. Vector/After Effects
characters can also be driven via `<Lottie>` (`@anonmotion/lottie`) or drawn
procedurally on `<Canvas mode="2d">`.

## 1. Acting Principles (Different From UI Motion)

- **Mood changes go through a take**: anticipation → squash → expression swap
  → settle. Never snap a face abruptly from neutral to surprised on one frame.
- **Squash, stretch, overshoot, and idle life belong here**: subtle breathing,
  blinking, and follow-through give characters weight and life (whereas idle
  breathing/bouncing on titles and UI cards is a classic generated tell).
- **Never move parts in robotic unison**: offset secondary limbs and features
  (`2–4f` lag — head leads, arms/hair/accessories follow), vary angles left vs.
  right, and never animate a crowd on identical phase.
- **Contact sells physical weight**: keep feet planted on the ground line,
  hands gripping props cleanly, and eyes aimed directly at the object the
  character is reacting to.

## 2. Reads & Staging

- **One clear read per beat**: guide the viewer's eye to where the action will
  happen, play the action briskly, then **hold the reaction** so the emotional
  payoff lands.
- **Never duplicate acting with text**: if the character already celebrates,
  shrugs, or rejects a bad result on screen, do not slap a caption on top
  explaining the exact same joke.

## 3. Rigging & Hand-Drawn Boil in AnonMotion

- **Parameter-driven deterministic rig**: represent the character as a pure
  function of keyed states over `f.exact` (`position`, `squashX/Y`, `headRot`,
  `armL/armR`, `eyeState`, `mouthState`) interpolated cleanly between cue
  frames — zero mutable physics state across worker VMs.
- **Hand-drawn cel boil**: step outline jitter at `10–12 fps` using
  `stepFrame(f.index, 3)` (at `30 fps`) paired with seeded `random()` or
  `noise2D()` so lines feel tactile and alive even when the character holds a
  pose, while remaining 100% deterministic across renders.
- **Multi-scene consistency**: keep the character rig and color sheet in a
  shared `rig.ts` module imported across pure-visual `scenes/*.tsx` files.
