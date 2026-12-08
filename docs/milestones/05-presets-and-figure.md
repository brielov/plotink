# Milestone 5: Presets and figure

## Goal
The brief's scenarios 1, 2, 4 and 5 work end to end:
- `lineChart`, `multiLineChart`, `sparkline` and `bars` each return the one SVG that their
  §Chart kinds plot call returns (architecture §Chart kinds as plot calls, D23);
- `responsive(render, sizes?)` wraps any render function in a figure that shows exactly one
  render at each container width, at a display scale of 0.8–1.25 (D21, V4);
- `stylesheet` gives the classes and custom properties of architecture §Figure markup their
  light and dark defaults; `standalone(svg, css?)` makes a self-contained `.svg` that renders
  as an `<img>`;
- a labelled chart gets a generated `<desc>` (architecture §Accessibility).

## Scope
- **Builds:** `src/presets/` (one module per preset), `src/figure.ts`, the default
  description in `src/plot.ts`, exports and types in `src/index.ts`, the V4 responsive
  check, a contrast test, gallery scenarios (light and dark, every frame width), preset
  workloads in the bench, README sections.
- **Does not build:** the band chart preset (scenario 3 stays a `plot()` call, done in M3);
  the first consumer's migration (M6); a colour scale (D7); changes to marks or the engine beyond the glow
  core's property (`--chart-surface`, D-M5-3) and the `index` flag on `ChannelData`
  (`src/marks/mark.ts`, `channel.ts`, `line-y.ts`, `area.ts`; architecture §Internal
  contract) that the default description reads.

## Current state
- M4 tagged `milestone-4`. `src/index.ts` exports `plot`, the seven marks, `sans`, `mono`
  and option types; nothing under `src/presets/` or `src/figure.ts` exists.
- `src/plot.ts` writes `<desc>` only for a string or function `description`
  (`valueFormatters`, `src/engine/format.ts`); there is no default. Def ids hash the SVG
  after `<desc>` (`fnv1a`, private to `src/plot.ts`).
- Axes paint with `currentColor` at opacities 0.1 (grid), 0.4 (zero), 0.7 (ticks)
  (`src/plot/axes.ts`); the glow core is `fill="var(--chart-text)"` (`src/marks/dot.ts`).
- README tells users to set `--chart-text` to their background for the glow core; the
  architecture says it colours tick labels too. The two conflict (fixed by D-M5-3).
- `test/chart-kinds.test.ts` renders each §Chart kinds call through `plot()`;
  `test/oracles/xml.ts` (V3, saxes) and `test/oracles/defs.ts` check output.
- `scripts/gallery.ts` writes `gallery/index.html` with a stub stylesheet ("until M5").
- Size: 14,695 B gzip, ceiling 14,720 (`scripts/size.ts`, D-M4-5).

## Design
### Presets (`src/presets/`), exact public shapes
```ts
interface PresetOptions {           // shared; passed to plot() as is
  width: number; height: number;
  label?: string; description?: PlotOptions["description"];
  locale?: string; font?: PlotOptions["font"]; className?: string; id?: string;
}
interface LineChartOptions<T> extends PresetOptions {
  x: Channel<T, number | Date>; y: Channel<T, number>;
  color?: string;                   // fill and stroke; default currentColor
  log?: boolean;                    // y scale type
}
interface SeriesInput {
  data: readonly { x: number | Date; y: number | null | undefined }[];
  color?: string; label?: string;   // label feeds the default description
}
interface MultiLineChartOptions extends PresetOptions { suffix?: string } // appended to y tick labels
interface SparklineOptions { width?: number; height?: number; label?: string;
  description?: PlotOptions["description"]; locale?: string;
  color?: string; className?: string; id?: string }  // default 120 × 32
type BarsOptions = SparklineOptions;
```
- Each preset builds exactly its §Chart kinds call. Optional options that are `undefined`
  are left out of the call, so `lineChart(d, o)` equals the hand-written `plot()` byte for
  byte (tested). Presets use only public API.
- The latest-point dot (`lineChart`, and each `multiLineChart` series) is built from the
  last present row k: its x and y are read through the caller's channel with the real
  index (`y(d, k)` or `d[y]`); present means y is not nullish and `Number(y)` is finite
  (> 0 on log), and x is not nullish and is a valid Date or `Number(x)` is finite (the
  channels' coercion). Generators include trailing nulls. The dot is `dot([{ x: xk, y: yk }], { x: "x",
  y: "y", … })`; no present row → no dot. Data is read once (`Array.from`). The
  architecture's §Chart kinds `dot([last], …)` is corrected to this.
- `multiLineChart` draws series in order, skipping exactly those for which
  `line(s.data, { x: "x", y: "y" }).drawable` is false (architecture §Drawability); its
  y scale stays linear. Its default description (when `label` is set and `description`
  is not) lists only the drawn series, in input order: `"<label>. <label or "Series n">
  <last y>; …."` through `Formatters`, n the 1-based input position, last y from the last
  present row. Callers build their HTML key with the same predicate (README, tested).
- `sparkline` and `bars` follow their calls; `bars`' zero rule: min of finite values < 0.
- Errors: each preset checks its own options (type of every field, callbacks included) and
  throws `TypeError` naming the preset (`plotink: lineChart x must be …`).

### Default description (`src/plot.ts`)
- When `label` is set and `description` is `undefined`: architecture §Accessibility's
  wording, from the first `line`, `lineY` or `areaY` with a `y` channel that is drawable
  under the resolved scales, over its points whose projected x and y are both defined:
  `"<label>. <first x> (<first y>) – <last x> (<last y>). <min y> – <max y>."` (x through
  `f.x`, a time x as a Date; y through `f.y`). When the x channel has `index: true` (set by
  `lineY` and by the default `index` accessor when `x` is omitted), the x parts are dropped: `"<label>. <first y> – <last y>. <min y> – <max y>."`. No such
  mark → no `<desc>`. Without `label`, none (the root is `aria-hidden`); `false` → none.
- When the y axis has fewer than 2 ticks (a stretch sparkline), `Formatters` take their
  precision from `tickStep` over the resolved y domain at 10 ticks (architecture
  §Accessibility amended), so 0.0012 is not "0.00".
- This changes every labelled chart without a description, and its def ids (the hash
  covers `<desc>`; the hash rule is unchanged). Before the change (at the end of checkpoint
  1, after the glow core moved), the output of every gallery fixture is stored; a test strips `<desc>` and normalizes def ids
  (`id="…-n"`, `url(#…-n)`) and compares. `test/thin-marks.test.ts`'s hash goldens move to
  that normalized form; `test/plot.test.ts`'s "labelled goal has no `<desc>`" expects one.

### Figure (`src/figure.ts`)
- `responsive(render, sizes = defaults)`: architecture §Figure markup, with these exact
  rules.
  - `TypeError` for a non-function `render`, a non-string result, a non-array `sizes`, or a
    size that is not an object of numbers. Sizes passed equal to the defaults still get the
    default class. Sizes are checked (D21): non-empty, each width and height finite and > 0, widths strictly ascending,
    adjacent ratio ≤ 1.5625; else `RangeError`.
  - All renders `""` → `""`. Some `""`, some not → `TypeError` (architecture §Errors).
  - Size k shows for container width c with `w_k / 1.25 ≤ c < w_{k+1} / 1.25` (the first
    has no lower bound, the last none above). Conditions use only `>=` and `>` (`(width >=
    448px) and (640px > width)`), so the text is valid both as HTML raw text and as XML.
  - Hiding happens only inside a container query (`@container (width >= 0px)`), before the
    show rules, so without container-query support every render shows.
  - Render k is selected as `.chart-size:nth-of-type(k)` (renders are the only `div`s); the
    hide rule uses `.chart-size:nth-of-type(n)`, so hide and show have equal specificity and
    source order decides.
  - Default sizes: class `chart-responsive-default`, rules in `stylesheet`. Custom sizes:
    class `chart-r<base36 FNV-1a of the sizes>` and a `<style>` first in the wrapper with
    `container-type`, the hide rule, one show rule per size, and `max-width` = 1.25 × the
    last width on the last; it works without `stylesheet`, and blocked by CSP all show.
  - `fnv1a` moves to `src/svg/` for plot and figure (architecture §Components).
- `stylesheet` (D-M5-3):
  - Token defaults are declared at zero specificity, `:where(:root){--chart-text:…;
    --chart-grid:…;--chart-zero:…;--chart-surface:…}`, with dark values in
    `@media (prefers-color-scheme: dark)`; page tokens on `:root` or any ancestor win.
  - `--chart-color` has no page default: `.chart{color:var(--chart-color)}` is invalid
    while it is unset, so `color` inherits (`currentColor` theming and per-row table
    colours keep working). Only a standalone root gets one:
    `.chart:root{color:var(--chart-color,<light>)}` and its dark value.
  - Sizing rules (`.chart`, `.chart-stretch`) are `:not(:root)`, so a standalone root keeps the intrinsic size of
    its `width`/`height` (checked as a bare `<img>` in Chrome, checkpoint 4).
  - Tokens are final colours: tick text `fill:var(--chart-text)` with `fill-opacity:1` on
    the axis groups, `.chart-grid`/`.chart-zero` strokes with `stroke-opacity:1`.
  - The glow core uses `--chart-surface` (the page background), not `--chart-text`:
    `src/marks/dot.ts` writes `fill="var(--chart-surface)"`; README and architecture
    updated.
  - Contrast floors, against `#ffffff` and `#121212` (D-M5-5): `--chart-text` ≥ 4.5:1;
    `--chart-zero` and the standalone `color` ≥ 3:1; `--chart-grid` exempt (decorative).
- `standalone(svg, css = stylesheet)`: `""` → `""`; a non-string `svg` or `css`, or `svg`
  not starting with `<svg `, → `TypeError`. Adds `xmlns="http://www.w3.org/2000/svg"`, and `width` and `height` from
  the viewBox (an `<img>`'s intrinsic size), each unless present; no `viewBox` →
  `TypeError`. It adds and `<style>` with the CSS in
  CDATA (`]]>` split as `]]]]><![CDATA[>`) as the root's first child.

## Data layout
No new core structure. Presets build arrays of rows once per call (`Array.from`); the
description reads the mark's existing typed-array channels.

## Invariants & verification
- **Preset ≡ call:** for generated data (Dates and numbers, nulls, all-null, one point,
  logs), each preset's output equals its §Chart kinds `plot()` call, byte for byte.
- **V4 responsive (architecture §Verification):** the test parses the emitted figure
  markup and the CSS actually emitted (`stylesheet`, and each scoped `<style>`, with no
  entity decoding), matches each selector against the parsed children of the wrapper, and
  computes `display` per render from the cascade (specificity, then source order) under
  each `@container` condition. Over generated ascending size lists (1–6 sizes, ratio ≤
  1.5625) and container widths from half the smallest ÷ 1.25 to 2000 px, including exact and
  fractional boundaries, at root font sizes 10 and 20 px: exactly one render shows, at
  scale 0.8–1.25 (below the first threshold, the smallest; above the last, capped by
  `max-width`). With the scoped style removed, without `stylesheet`, or with container
  queries unsupported (all `@container` blocks dropped), every render shows. Budgets: 500
  lists gate, 20,000 long.
- **V3** (well-formedness) and the def checks run on every preset, `responsive` and
  `standalone` output, with hostile strings in every string option.
- **Contrast:** a test reads the token defaults out of `stylesheet`, checks that the rules
  applying them reset the markup's opacities to 1, and checks the floors in light and dark
  (WCAG relative luminance); liveness: a colour 0.1 below a floor fails.
- **Description:** wording, label gating, formatter precision and the first-drawable-mark
  rule, as unit tests; goldens updated with the `<desc>`-only diff check above.
- **Errors:** every preset and figure input of the wrong type throws a `plotink: `
  `TypeError` (one test per field); D21 violations throw `RangeError`.
- **Drawn series:** over generated series (some with < 2 consecutive points), the series
  `multiLineChart` draws (strokes in order) are exactly those the README predicate keeps.
- **Gallery (V7):** the shipped `stylesheet` with no gallery tokens; dark panels use it
  with its dark media block rewritten to a `.dark` scope (no browser assumption).
  Scenarios 1, 2, 4 and 5 in light and dark, each responsive figure at frames 320, 375,
  414, 600, 768 and 1200 px and in a grid cell; the M3 table of rows coloured by `color`;
  the glow core in both schemes; the R3 responsive-pair case; a standalone `.svg` as
  `<img>`. Chrome is checked in this milestone (screenshots in the review log), including
  one page with the stylesheet unmodified under emulated dark mode; Firefox is the user's
  sign-off.

## Performance workloads
Added to `scripts/bench.ts`, in the gate:
- `lineChart`, 365 Date rows, 720×260: < 2 ms (typical chart, architecture Goals);
- `responsive(lineChart)` at the default sizes: < 3 ms;
- `sparkline` and `bars`, 30 values: < 0.1 ms each;
- `multiLineChart`, 3 × 1,825: < 2 ms.
Presets add O(n) row building; nothing superlinear.

## Decision Log
| # | Choice | Alternatives | Why | Status |
|---|---|---|---|---|
| D-M5-1 | Preset options: shared plot fields + channels + `color`/`log`/`suffix` | Pass-through of all `PlotOptions` | Presets are thin (D23); everything else is a `plot()` call | OPEN |
| D-M5-2 | Default `<desc>` only for labelled charts | Always | An `aria-hidden` root has no reader; saves bytes in list rows | OPEN |
| D-M5-3 | Token defaults at zero specificity on `:root`; no page default for `--chart-color`; glow core on a new `--chart-surface` | Fallbacks in `var()`; variables on `.chart` | Keeps `currentColor` inheritance and per-row colours; defines the core; one meaning per token (architecture amended) | OPEN |
| D-M5-4 | Scoped class hashes the size list | A counter; hash of the renders | Deterministic; equal lists share identical CSS | OPEN |
| D-M5-5 | Contrast measured against `#ffffff` and `#121212` (Chrome's dark canvas) | The gallery's page colours | Default page backgrounds are what an unstyled host shows | OPEN |
| D-M5-6 | Size ceiling raised at each checkpoint to the measured size (next 64 B), per D-M4-5 | Hold M4's ceiling | Presets and figure are brief features; cutting is the user's call | OPEN |

## Risks & mitigations
- **`prefers-color-scheme` inside `<img>`:** browsers evaluate it in the image's own
  context; if Chrome shows light inside a dark page, that is the platform (documented, as
  in scenario 5's "without the host page's CSS").
- **Container queries in old browsers:** without support, every render shows (tested).
  Documented with the CSP note (R5).
- **Renders that disagree because of data:** drawability depends on size only when
  projections pass 1e9 px (`defined`), i.e. data ~10^6 widths outside an explicit domain;
  `responsive` then throws as §Errors says. If a real case appears, return `""` instead.
- **Size:** about +1.5 KB expected; D-M5-6.

## Checkpoints
1. **Figure.** `src/figure.ts` (`responsive`, `stylesheet`, `standalone`), `fnv1a` to
   `src/svg/`, the glow core on `--chart-surface`, exports. Updates
   `test/dot-rule-stretch.test.ts` (core fill), the hash goldens in
   `test/thin-marks.test.ts` for glow fixtures and the gallery stub's token; ends by storing
   the fixture snapshot checkpoint 2 compares against. Tests: V4 responsive at both
   budgets, contrast, V3 on figure output, D21 and type errors, standalone attributes and
   CDATA split. Accept: all pass; mutants (`>` for `>=` in a range, a dropped `max-width`,
   an off-by-one size index, the hide rule after the show rules) each fail a test.
2. **Default description.** `src/plot.ts`, the `index` flag in the marks; goldens rewritten. Tests as above. Accept: the
   strip-and-compare check passes on every gallery fixture; wording tests pass.
3. **Presets.** `src/presets/*.ts`, exports and types. Tests: preset ≡ call, option errors,
   drawn series, descriptions, the last-point rule; `test/chart-kinds.test.ts` moves to
   the amended dot call. Accept: all
   pass; README examples for each preset type-check (`.prof/readme.ts`).
4. **Gallery, bench, docs.** Gallery scenarios and frames; Chrome screenshots of the
   gallery and a standalone `<img>`; bench workloads with targets; README "Presets",
   "Responsive", "Theming", "Standalone" sections; size ceiling per D-M5-6. Accept: gate
   green with the new workloads; screenshots recorded; README examples type-check.

## Amendments
- CP1: V4's "without `stylesheet`, every render shows" applies to default sizes; custom
  sizes keep working without it (their scoped style carries `container-type`, as §Figure
  says), and V4 checks exactly one shows. `standalone` scrubs XML-forbidden characters
  from `css` (`scrub` in `src/svg/write.ts`): `css` is a string option, so V3's hostile
  strings reach it. The two glow fixtures' M3 hashes changed (core fill and ids only,
  compared with `milestone-4` output).
- CP2: the M3 hash goldens' normalized values were computed from checkpoint 1's commit
  (b567a40) in a worktree, not from the code under test; 18 of them first matched their
  raw milestone-3 hashes (the other 6 are the skipped 15-year sign-off fixtures). A 40 px
  stretch chart still has 2 y ticks, so the tick-less precision test sets `y.ticks: []`.
- CP3: following the call exactly, `lineChart` with one present point (no drawable line)
  returns a chart holding only its glow dot, not `""` (the dot mark needs one point).
  `lastPresent`'s `y == null` test is redundant with the finiteness test for `undefined`
  (an equivalent mutant), kept because `Number(null)` is 0.
- CP4: scenario sections live in `gallery/scenarios.ts`, not `gallery/fixtures.ts`, so the
  fixture list (and CP1's snapshot of it) is unchanged; the gallery also writes
  `scheme.html` (the stylesheet unmodified) and `embed.svg`. README examples are checked
  with `.prof/readme-extract.py` + `bun check` (fragments with `{ ..., }` skipped). The
  size did not change in CP4; the ceiling stays 17,792 B.
- Cleanup: presets pass undefined options through instead of leaving them out of the
  call (`plot()` and the marks read undefined as absent; an auditor's 2,400-call
  differential was byte-identical). Preset ≡ call still holds byte for byte (tested
  against calls that omit them).

## Review history
- Round 1 (DRY-RUN, VERIFIER, FAILURE-MODES): 20 findings (5 shared blockers ×3). Fixed:
  inherited `color` kept (no page default for `--chart-color`); glow core on a new
  `--chart-surface` with zero-specificity token defaults; opacities reset so tokens are
  final colours; responsive CSS in `>=`/`>`, hide inside a container query, `nth-of-type`,
  V4 over the emitted markup and cascade; dot read at the last present row's real index;
  `<desc>` golden check with def-id normalization from a `milestone-4` snapshot; index-x
  description drops x; standalone `xmlns`/size. No spike (dark panels rewrite the media
  block). Rejected: `""` for renders disagreeing on data (architecture §Errors; risk rule).
- Round 2: all round-1 fixes confirmed; 3 new blockers fixed (index x needs an `index`
  flag on `ChannelData`, architecture amended; snapshot after checkpoint 1's core change,
  tests named; null is not present). Spike avoided: `.chart:not(:root)` sizing, checked as
  `<img>` in checkpoint 4. Equal-specificity hide/show; standalone size unless present.
- Closing DRY-RUN: 5 blockers fixed (description precision under stretch; drawn-series
  predicate documented and tested; multi description lists drawn series; `bars` min over
  finite values; figure type errors); `locale`/`description` added to sparkline and bars
  (D-M5-1). Architecture §Figure markup amended to the plan's CSS forms.
- blueprint final
