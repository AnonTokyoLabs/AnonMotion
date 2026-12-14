# Launch, Promo & Feature Films

Default arc: `hook → tension → reveal → proof → payoff → claim → end card`
(`../story.md` §4), typically `15–45 s`. Viewers trust and share **real
product output and real workflows** far more than abstract particle/glow reels.

## 1. Real Product & Evidence, Never Fake Mockups

- Use real screenshots/recordings (`assets.image` / `assets.video`), real CLI
  output, real code, or exact verified UI states from the repository/docs.
- If a screenshot is missing, use a clearly labeled placeholder and tell the
  user — never invent fake buttons, fabricated analytics, or bogus metrics.
- Never redraw a brand's official logo from memory; load the real asset file or
  set clean typography.

## 2. Three-Step Product Staging

Do not chain full-screen static screenshots with captions on top. Stage each
product beat as a clear spatial arc:
1. **Establish context**: show enough of the workspace/interface so the viewer
   knows where they are.
2. **Isolate the action**: zoom (`<Camera>`) or isolate the single control,
   chart, terminal block, or result at `1.5–2×` scale so labels remain `≥ 28 px`
   at 1080p. Let the actual action happen on screen (typing via `<TypeWriter>`,
   toggles or progress bars advancing via `<Box>` + `interpolate`/`spring`, chart drawing via
   `<Path trim>`). Never tilt real product UI into 3D perspective.
3. **Return the result**: pull back or carry the output into its destination
   (e.g., via Magic Move `transition={{ match, fly: true }}`).

## 3. End Card

Land the brand lockup once in the final `8–12%` of the film — performed onto
screen (mechanical wipe, clip reveal, stroke draw, or click confirmation),
followed by a concrete CTA (command, URL, or button) held cleanly for `1.5–3 s`.

## Tells to Avoid

Prompt-box typing as Frame 0; three identical feature cards in a row; a title
over a dimmed screenshot; invented KPI dashboards; tiny corner watermark logos.
