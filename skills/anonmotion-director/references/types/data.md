# Numbers, Charts & Data Stories

## 1. Earn One Number at a Time

- Let the previous beat earn the number, then make the number the unmistakable
  hero of the frame (largest element on screen).
- Always use tabular / monospaced figures (`<AnimatedCounter>` or tabular UI
  fonts) so count-ups never jitter horizontally; run count-ups over `1.0–1.6 s`
  (`30–48f`), then hold dead still for reading.
- Real sourced data only — drive every chart, table, and callout from one shared
  data module so rounding and units agree everywhere, and display a quiet source
  citation line.

## 2. Build Charts in Reading Order

Draw charts cleanly on `<Canvas>` or `<Path trim>` in four deliberate steps:
1. Frame, baseline, and axis ticks.
2. Reference / threshold line (if meaningful).
3. Data series drawing in smoothly (`f.exact` + eased `trim` or height ramp).
4. One sharp annotation directly on the single data point that proves the claim.

- **Highlight one series, mute the rest**: use neutral gray/muted ink for
  baseline bars/lines and reserve the single accent color for the focal series
  or threshold outlier.
- Annotate directly on marks — avoid separate color-coded legends.
- Let a chart element carry into the next beat (e.g., zoom into one bar or
  carry a highlighted metric via Magic Move).

## Tells to Avoid

Multi-card KPI grids; generic admin dashboards; pie charts; four numbers
counting up simultaneously; unattributed or fabricated percentages.
