# Milestone 3: Marks and composition

## Goal
Every chart kind in architecture §Chart kinds can be written as one `plot()` call:
- marks `areaY` (`y`, or `y1` + `y2`; `fade`; `baseline: "frame"`), `barY` on a band x,
  `dot` (`r`, `glow`), `ruleX`, `ruleY`; `curve` on `line`, `lineY` and `areaY`
  (`"linear" | "monotone-x" | "step-after"`);
- log and band scales, `inset`, band `padding`, `stretch`;
- context-free defs (masks) with content-hashed ids, so a table of sparklines coloured by
  each row's `currentColor` shows each row's colour (D5, I10);
- `description` as a function of `Formatters`.

Brief scenario 3 (the band chart in one call) renders in the gallery, light and dark.

## Scope
- **Builds:** engine curves (monotone-x, step-after), log scale, band scale; marks `areaY`,
  `barY`, `dot`, `ruleX`, `ruleY`; plot: band and log inference, implied zero baselines,
  `inset`, `padding*`, `stretch`, def dedupe, `Formatters`; checks V1 (curves, log, band),
  V2 (Plot differential), V9 (mask spike), I7, I10, def integrity; README; gallery; bench.
- **Does not build:** thinning (M4); presets, `responsive`, `stylesheet`, `standalone`, the
  default description (M5); stacking; a point scale.

## Current state
- M2, tagged `milestone-2`. `src/plot/resolve.ts` infers linear/utc for x and linear for
  y, fits labels (`fit`, `attempt`, degrade) and rejects strings (":185 a band scale is not
  supported yet"); the option types already name `log`, `band`, `inset`, `padding*`,
  `stretch` and function `description`, rejected at runtime (`validate`, :120–126, :160–161).
  `src/plot.ts` has `def()` placeholders and the FNV-1a id swap.
- `src/marks/channel.ts` builds number, time and ordinal channels; its `ordinal()` gives
  leading nullish rows code 0 and interns later nullish values as "null" (fixed in CP5).
  Resolved drawability skips ordinal channels (resolve.ts `attempt`; fixed in CP5).
- Conventions: `docs/conventions.md`. Lessons: `docs/review-log.md` (M1, M2).

## Design

### Public API (additions to `src/index.ts`; Plot names)
```ts
type Curve = "linear" | "monotone-x" | "step-after";
interface FillStyle extends StrokeStyle { fill?: string; fillOpacity?: number }
interface LineStyle extends StrokeStyle { curve?: Curve }            // line, lineY
interface AreaOptions<T> extends FillStyle {
  x?: Channel<T, number | Date>; y?: Channel<T, number>;             // y, or y1 + y2
  y1?: Channel<T, number>; y2?: Channel<T, number>;
  curve?: Curve; fade?: boolean; baseline?: "zero" | "frame";         // default "zero"
}
interface BarOptions<T> extends FillStyle { x?: Channel<T, string | number | Date>; y?: Channel<T, number> }
interface DotOptions<T> extends FillStyle { x?: Channel<T, number | Date>; y?: Channel<T, number>; r?: number; glow?: boolean }
type RuleOptions = StrokeStyle;
export function areaY<T>(data: Iterable<T>, options: AreaOptions<T>): Mark;
export function barY<T>(data: Iterable<T>, options?: BarOptions<T>): Mark;
export function dot<T>(data: Iterable<T>, options: DotOptions<T>): Mark;
export function ruleX(data: Iterable<unknown>, options?: RuleOptions): Mark;
export function ruleY(data: Iterable<unknown>, options?: RuleOptions): Mark;
```
- Defaults follow Plot: `areaY` and `barY` fill `currentColor`, and a given `stroke` turns
  the default fill off; with data of numbers and no `y`, `y` is the identity; without `x`,
  `x` is the index (as `lineY`). `dot`: fill `none`, stroke `currentColor`, strokeWidth 1.5, `r`
  3, and a given `fill` turns the default stroke off. Rules stroke `currentColor`; their
  data are the values (`positionChannel`).
- `fade`, `glow`, `baseline: "frame"` are the D11 extensions, as architecture
  §Extensions and §Output SVG (Defs) specify.
- Errors (`plotink: `): `dot` in a `stretch` plot; a log domain bound ≤ 0; `y1`
  without `y2` (or the reverse) or with `y`; `r` not a finite number ≥ 0; `fillOpacity` not
  finite; `paddingInner` outside [0, 1] or `paddingOuter` < 0; `inset` not finite ≥ 0, or
  2 × inset ≥ the smallest inner extent layout can give (`RangeError`, in the options-only
  size check: width − max(0.4 × width, margin.left) − right, height − top − the bottom for
  2 lines unless `x.axis` is false; skipped when inset is 0 or unset; under `stretch` the full size), so data never decides it; D19 on the
  *resolved* scale: a number or time channel on any band scale (explicit or hinted), an
  ordinal channel on a continuous scale, any ordinal y; an ordinal x on any mark but
  `barY` (`line`, `lineY`, `areaY`, `dot`, `ruleX`: "not supported yet"). A channel with
  no defined value takes no part in kind checks.
- A function `description` gets `Formatters`; its result goes through `String()` into
  `<desc>` (escaped); "" writes none.

### Engine
- **Curves** (`src/engine/curve.ts`): d3-shape `curveLinear`, `curveMonotoneX` and
  `curveStepAfter` state machines writing d3-path data at two decimals; `linePath` and
  `areaPath` drive them as d3-shape's `line()` and `area()` (top edge forward, bottom edge
  backward, closed). V1 compares path data with d3-shape.
- **Log** (`src/engine/log.ts`): d3-scale's `scaleLog` base 10 for positive domains only:
  projection (≤ 0 → NaN), `ticks(count)`, `nice()` (an overflow to Infinity keeps the
  un-niced bound, deviation D-M3-8; V1 encodes it), and the label selection of `tickFormat(count)` (which
  ticks get a label; the rest get ""). Labels render by `Intl` at each tick's fewest exact significant digits
  (d3 trims to exact), compact from 1e4, scientific below 1e-4 or from 1e15; V1 parses
  every labelled tick back to its value.
- **Band** (`src/engine/band.ts`): d3-scale's `scaleBand` (`step`, `bandwidth`, `align`
  0.5, `paddingInner`, `paddingOuter`, `round`), with Plot's `autoScaleRound` (round when
  the waste is ≤ 30 px and `round` is unset) except under `stretch`. `project` maps global
  domain indices (as Float64) to band starts. V1 compares with `scaleBand()(domain[i])`.

### Marks
- `areaY`: channels `{ x, y }` with `y` (y carries `baseline: "zero"` unless `baseline:
  "frame"`), or `{ x, y1, y2 }`. The bottom edge with `y` is y(0), or `ctx.height` on log
  or with `baseline: "frame"` (inset not subtracted). A point is defined iff x and both
  edges are; runs break at gaps; `minRun` 2. The y(0) edge is clamped to [0, `ctx.height`]
  like the bar baseline (D-M3-7). `fade` registers the alpha mask; the path
  carries its own fill and fillOpacity. Class `chart-area`.
- `barY`: x ordinal with `band: true`; y carries `baseline: "zero"`; one `<rect>` per bar
  whose key and y are defined, in `<g class="chart-bar">`, from the baseline to y(v)
  (negative bars downward). The baseline is y(0) clamped to [0, `ctx.height`], or
  `ctx.height` on log (D20). `minRun` 1.
- `dot`: one `<circle>` per defined point in `<g class="chart-dot">`; `glow` adds a halo
  (radius 3r) masked by the radial alpha def and an inner dot in `var(--chart-text)`.
- `ruleX`/`ruleY`: one `<line>` per defined value across the inner height or width, in
  `<g class="chart-rule">`; values join their scale's domain.
- `line`/`lineY` take `curve`. Under `stretch` every stroke gets
  `vector-effect="non-scaling-stroke"`.

### Plot
- **Inference (Plot):** type: explicit `type`, then a `band` hint, then Date→utc,
  number→linear (strings reach band only through barY's hint; elsewhere D19/unsupported).
  Band domain: union of keys, distinct, natural ascending (`ascendingDefined`); mixing key
  kinds throws. Keys outside an explicit band domain list get `xBand` NaN (missing).
- **Zero (Plot's stack):** a `baseline: "zero"` channel puts a real 0 in its scale's
  extent, as Plot's implicit `stackY` y1 does, so `zero: false` does not remove it, and a mark with rows adds it even when no y is
  defined (Plot's stack sets y1 = y2 = 0 there); on log
  it adds nothing (D20). We never stack (D-M3-6).
- **inset** shrinks the range by the inset on both ends (Plot), after layout; the
  options-only check guarantees it cannot invert.
- **Band axes:** ticks at band centres (start + bandwidth/2); labels: string keys as
  written, number keys through `Intl` in the locale, time keys through time labels;
  a time key's label is one line;
  thinning starts at k = ceil(n / hint) and then follows the explicit-array rule.
- **Log axes** use the M2 layout; a "" label is no label (its grid line stays), ignored by
  fitting and V4; `tickFormat` is called only for labelled ticks, as Plot
  passes it to d3's log `tickFormat` (index over all ticks); the rest stay "".
- **Stretch:** margins 0, no axes, no grid, `preserveAspectRatio="none"`, root class
  `chart-stretch`; marks stay inside through `inset`.
- **yRoom** (cleanup D1): top and bottom keep F/2 only when a y scale is bound and its
  axis is on; the options-only size check stays conservative.
- **Drawability:** resolved drawability gathers ordinal channels through each mark's
  `xBand`, so missing keys are undefined.
- **Defs:** `def()` returns one placeholder for byte-identical defs within an SVG
  (D-M3-4); placeholders in def attributes bypass escaping; a def that references another
  is registered after it.
- **Formatters** (architecture §Accessibility): dates `Intl` `dateStyle: "medium"` in UTC;
  numbers at the y tick precision + 2 (clamped to 100), fixed, or compact with 3
  significant digits on log or in D13's compact range; a missing value prints "".

## Data layout
- Ordinal channels: `Uint32Array` codes filled with the sentinel `0xffffffff` + key
  table. `keyKind` comes from the first defined value: `string` (strings and booleans, as
  `String(v)`), `number`, or `time` (epoch ms after TimeClip; keys interned on the number).
  Nullish, NaN, ±Infinity, invalid Dates and values of another kind keep the sentinel and
  are never interned. A channel with no keys still carries a `keyKind` (any); plot ignores
  it when `keys.length === 0`.
- `RenderContext.xBand`: `Float64Array` per mark, `xBand[code]` = band start of that key,
  NaN for keys outside an explicit domain. The gather yields NaN for the sentinel without
  reading `xBand`. Plot builds it once per mark; codes are never rewritten.
- Area edges: `Float64Array` columns like y; no per-point objects.

## Invariants & verification
- **V1 extended:** curves (lines and areas: random, flat, monotone, duplicate and reversed
  x, gaps, two points), log (domains 5e-324–1.79e308 with and without nice, counts 0–50:
  projection, ticks, nice, label selection), band (n 1–100, padding, align, range, round).
  Expected values from d3-scale / d3-shape. Budgets 2,000 / 1,000,000.
- **V2 (`test/oracles/plot-diff.test.ts`):** Plot under linkedom (dev dependency, CP7) or a
  stub document over generated mark sets: line; area with and without y1; bars with
  numeric, date and string x (distinct x for bars and areas, since Plot stacks); explicit nice, zero, inset,
  padding; log y. Plot gets our margins and final tick count; compare domains, ticks and
  band positions. Budgets 300 / 20,000.
- **Bars property:** the number of `<rect>`s equals the rows with a defined key and y, each
  at its own key's band (leading and trailing nulls, an empty mark beside a one-bar mark).
- **I7:** monotone-x control points stay within their segment's y-range.
- **I10:** no def contains `currentColor`, `var(` or a colour value.
- **Def integrity:** every `url(#…)` names an id defined in the same SVG; every def is
  referenced; no U+FFFF in output.
- **Generators (V3, V4, I5, I9)** cover the new marks, log, band, stretch and inset; they
  check non-inversion of both ranges (stretch included) and that style numbers are finite.
- **V9 spike:** identical faded sparklines under `color: red` and `color: green` sharing
  one mask, inline and as `<img>`, checked in Brave and resvg (`@resvg/resvg-js`, dev
  dependency, CP4). Firefox is not installed: V9 stays partial until Gabriel checks it.

## Performance workloads
- band chart: 4 channels × 365 at 720×260 (< 2 ms); multi-line: 3 × 1,825 (< 2 ms);
  sparkline: 30 points at 120×32, stretch (< 0.1 ms); 500 bars (no target until M4).
- Curves and band projection O(n); band domain O(k log k) in distinct keys.
- Size: record per module after each checkpoint (R2). Past 11.5 KB gzip before M4, list
  the largest modules in the perf log. Channels are projected twice (drawability, render):
  recorded for M4.

## Decision Log
| # | Decision | Alternatives | Why | Status |
|---|---|---|---|---|
| D-M3-1 | Log labels: d3's label selection, rendered by `Intl` (compact ≥ 1e4) | d3 `"s"` (SI milli, "μ") | Locale-correct, same labelled ticks | OPEN |
| D-M3-2 | `barY` takes `y` only; `areaY` `y1` alone throws | Plot's `y1`/`y2` forms ([y1, 0]) | The first consumer needs neither; addable later | OPEN |
| D-M3-3 | Band number keys via `Intl`; time keys via time labels | Plot's `en-US`; isoformat | Consistent with number and time axes | OPEN |
| D-M3-4 | Identical defs share one placeholder within an SVG | One def per mark | Smaller output; ids still content-hashed | OPEN |
| D-M3-5 | glow: halo radius 3r, mask opacity 0.5 → 0 | Plot has none | D11 look; reviewed in the gallery | OPEN |
| D-M3-6 | No implicit stacking: rows sharing an x overlap | Plot's default `stackY` | The first consumer never stacks; deviation | OPEN |
| D-M3-7 | `2 × inset ≥ extent` throws; bar baseline clamped to the frame; no auto-round under stretch | Plot inverts; unclamped | Never draw inverted or off-frame quietly | OPEN |
| D-M3-8 | Log domains positive only; a `nice` that overflows (or underflows to 0) keeps the un-niced bound | d3's negative domains; d3's Infinity or 0 | No public path reaches negatives; Infinity would collapse every point (deviation) | OPEN |

## Risks & mitigations
- Plot does not run under linkedom: a stub document exposing what scale resolution
  touches; failing that within a day, compare with d3-scale and Plot's documented defaults
  and record it.
- Size passes budget: see Performance workloads; M4 decides (R2).
- A renderer fails V9: R7's fallback (flat `fillOpacity`), reviewed in M6.

## Checkpoints
1. **Curves.** `src/engine/curve.ts`; `curve` on `line`/`lineY`; V1 curves; I7. Accept: V1
   curves and I7 pass; line goldens unchanged for `"linear"`.
2. **Log scale.** `src/engine/log.ts`; log for x and y; "" labels in fitting; errors; V1
   log. Accept: V1 log passes long; V4 passes with log cases; data ≤ 0 is missing; a ≤ 0
   bound throws.
3. **areaY.** Channel forms, baselines, zero, D20, curves on both edges, gaps; V1 areas.
   Accept: area paths equal d3-shape's; I5/I9 generators include areas.
4. **Defs and masks.** Def dedupe, `fade`, the glow def, I10, def integrity, the V9 page
   and its record (`@resvg/resvg-js`). Accept: I10 and def integrity pass; V9 recorded.
5. **Band and barY.** `src/engine/band.ts`, ordinal sentinel and key kinds, band inference,
   padding, band axes, ordinal drawability, D19, `barY`; V1 band; bars property. Accept:
   V1 band passes long; §Chart kinds bars (without `stretch`) render; D19 tested.
6. **dot, rules, stretch, inset.** `dot`, `ruleX`, `ruleY`, `stretch`, `inset`, yRoom.
   Accept: the §Chart kinds sparkline and bars calls render with no axes and non-scaling
   strokes; `dot` under stretch throws; inversion throws.
7. **V2, Formatters, gallery, bench.** V2 (`linkedom`); `Formatters`; gallery (scenario 3
   band chart, coloured sparkline table, bars, log); bench; README. Accept: V2 passes at
   300 and once at 20,000; gallery written; bench recorded.

## Amendments
- CP1: coincident points added to the V1 curve generator (a mutant removing monotone's
  coincident-point skip survived without them).
- CP2: errors added: `zero: true` on a log scale, a time channel on a log scale, and a log
  domain of Dates throw (a 0 bound is invalid on log; D19's rule extended to log).
- CP2: V1 log domains reach 5e-324. There d3-array's ticks throws a RangeError; ours
  returns no ticks, as the linear engine does (data never throws); the oracle encodes it.
- CP2: the implied zero baseline moved into the extent (Plot's stack), so a mark with rows
  and no defined y still adds 0; `zero: true` keeps the endpoint rule.
- CP2: a label whose lines are all "" is no label on every scale type (not only log), so a
  user `tickFormat` returning "" writes no text and counts toward the degrade rule.
- CP3+CP4 committed together: `fade` on areaY needs the defs work, so one commit and one
  review cover both. V9 recorded in review-log (resvg and Brave pass; Firefox pending).
- CP4: inline SVG carries no `xmlns`; the V9 script adds it for resvg and `<img>` (M5's
  `standalone()` owns this).
- CP5: a band time key's label joins its two time-label lines ("Jan 2024", "Feb", …),
  still one line; the first line alone loses the month or year (checked: "1", "2", "3").
- CP5: D19 reported only by plot: ordinal x on line/areaY is "an ordinal x on <kind> is not
  supported yet" from resolve; an explicit continuous type reports the kind mismatch first.
  String ticks or a key-list domain on a non-band x stay TypeErrors.
- CP5: bars beside the 12 KB budget: gzip 12,592 B after CP5 (budget enforced from M4; R2).
- CP6: the inset check's least width drops the 0.4 × width gutter when the y axis is off
  (always under stretch): no y labels can take it, so the plan's formula wrongly rejected
  stretch insets (the generator caught x.inset 291 at 753 wide).
- CP6: the zero rule already needs the grid, so stretch skips axes through `grid: false`
  alone; `plot` adds no special case.
- CP6: `dot` keeps Plot's required options argument (`dot(data, {})`), as the signature says.
- CP7: band labels start from every key, not every ceil(n / hint)-th (plan defect, also
  in CP5's review): Plot's `axisInitializer` labels the whole ordinal domain and never
  thins by tick spacing. We thin by the explicit-array rule only when labels collide; a
  numeric `ticks` keeps picking every ceil(n / ticks)-th key (Plot ignores it there).
- CP7: band rounding works on the absolute range (inner range + left margin), with
  `bandScale`'s `origin` subtracting the margin: rounding inner coordinates and then
  translating by a fractional margin (40.08) left bars off the pixel grid; V2 found it.
- CP7: V2 compares against Plot's own projection of the y domain ends (a near-equal log
  domain maps to the middle in both); x ticks are compared on linear x only (utc and log
  ticks are V1's).
- CP7 review: the tick count hint is Plot's `inferTickCount`, the range extent after inset
  over the spacing ((IH − 2·inset)/35, (IW − 2·inset)/80); we used the inner size, which
  gave different y ticks for inset charts (24 of 205 sampled lineCharts with inset 8).
- CP7: `Formatters` take the y tick precision from the resolved ticks' spacing; the compact
  test reuses D13's (fixed label > 7 characters and |tick| ≥ 1e4).
- CP7: 100k-point lines were 45% slower than M2 after CP1's emitter; `linePath` has a
  linear fast path again (perf log, b5446d1).

## Review history
- Round 1 (4 critics): 17 blockers (heavily overlapping) fixed, none rejected: ordinal
  sentinel and drawability, areaY channel form, Plot's stack zero, D19 on resolved scales
  (no band rules), def integrity, inset inversion, numeric options, positive-only log.
- Round 2: all fixes confirmed; 2 new blockers fixed (the inset check moved to the
  options-only size check so data never throws; the area's y(0) edge clamped like bars).
  Wording: keyless keyKind, xBand NaN for keys outside a domain, booleans as string keys,
  log nice overflow as deviation, tickFormat on every log tick (Plot).
- Closing check (DRY-RUN): 2 blockers fixed (log labels at exact significant digits, not 3;
  `tickFormat` only for labelled log ticks, as Plot); 4 notes folded in.
blueprint final
