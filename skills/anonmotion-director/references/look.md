# Art Direction & Visual Look

Left undecided, different prompts converge onto the exact same generated look —
and merely banning one default pushes the model onto the next default. Break
the default by grounding the visual world in outside input, in strict priority
order:

1. **Project design spec** (`DESIGN.md`, `frame.md`, or existing `theme.ts`)
2. **A real brand** (the product's website, brand kit, real screenshots, logo)
3. **A reference film or image** supplied by the user (take grammar, never content)
4. **The visual styles skill** (`../../video-styles/SKILL.md`: Endfield industrial, tactile cutout collage, publication editorial, or 13 frame presets) or the subject's own physical medium

Lock the resulting look as concrete numbers in `SPEC.md` (`LOOK` line) and in
one single `theme.ts` before building Scene 1.

## 1. Brand Truth vs. Video Scaling

- **Normative brand tokens are strict**: exact hex colors, font families,
  weight hierarchy, and brand Do's/Don'ts must be preserved verbatim — never
  eyeball or approximate hex values.
- **Scale layout & contrast for video**: web typography, `1px` faint borders,
  and `6%` subtle shadows often disappear in 1080p compressed video. Scale type
  sizes up (`≥ 28 px` at 1080p for readable copy), tighten margins for 16:9 or
  9:16 framing, and strengthen strokes/contrast so elements hold on phone
  screens.
- **Brand token pitfalls**:
  - Default browser link blue (`#0000EE`) and semantic status red/green are
    rarely the brand accent; the true accent is the color recurring across
    primary actions and highlights.
  - Icon fonts (`FontAwesome`, `icomoon`) are never display or body faces.
  - Only request font weights the family actually ships (`assets.googleFont` /
    `assets.font`), or fake-bold synthesis degrades kerning and letterforms.

## 2. Learning From a Reference (Grammar, Not Content)

When the user gives a reference film or image for a new topic:
- Extract **structural grammar** only: shot lengths, entrance/exit mechanics,
  transition types, palette roles (ground / ink / accent ratio), type scale
  contrast, and surface texture.
- Never copy the reference's logos, footage, faces, copy, or branded assets.
- Document measured values separately from interpreted choices in `SPEC.md`.

## 3. Video Compression & Signal Physics

- **H.264 gradient banding**: full-screen linear gradients on dark backgrounds
  band noticeably under 8-bit H.264. Prefer solid grounds, Oklab gradients
  (`oklab: true`), radial gradients, or a subtle monochrome `noise({ amount: 0.03–0.05 })`
  dither pass.
- **Low-opacity accents vanish**: an accent at `5%` opacity turns to muddy gray
  after video compression. Use `15–25%` for atmospheric washes and full
  saturation/contrast for focal marks.
- **Avoid default AI typography fallback**: do not default blindly to `Inter`,
  `Space Grotesk`, or `JetBrains Mono` unless the brand or medium genuinely
  calls for them — pick faces that match the medium (e.g., `Saira` for
  industrial tech, `Newsreader`/`Source Serif 4` for editorial, `Impact`+serif
  for zine collage).

## 4. Keep Every Look Re-Brandable

Centralize colors, typography, spacing, and cut/radius tokens in `theme.ts`
(shared via `createContext` / `useContext`) and expose swappable copy/brand
overrides through `<Composition defaultProps={...} />`. Changing a brand color
or theme mode should edit one place and update every scene cleanly.
