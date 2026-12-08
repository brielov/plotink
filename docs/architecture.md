# Architecture: plotink

Source of product decisions: `docs/brief.md`. What it marks **[U]** is LOCKED here.

## Problem & goals
Server-side SVG charts for TypeScript servers, with no DOM, no browser and no runtime
dependencies. It is Gabriel's library first, public on GitHub, and installed by tag
(`bun add github:brielov/plotink#vX.Y.Z`).

Success means:
- The library draws the first consumer's kinds of chart (line, multi-line, band, bars, sparkline). Quality
  is judged against the canonical libraries and against readability at every width, not
  against the first consumer's current output, which has visual bugs, especially on mobile. [U]
- Tick text in a responsive figure, at the default `font.size`, displays between 10 and 16
  CSS px at every container width from the smallest size's width ÷ 1.25 up (288px with
  default sizes), whatever the root font size.
- The API is Observable Plot's model: marks composed on a plot with shared scales, plus
  one-call presets built only from public marks and `plot`. [U]
- The engine is ours and canonical. Linear, log, UTC and band scales, nice ticks, UTC
  intervals, tick formatting and curves behave exactly as d3 does. Scale inference follows
  Plot. Every deliberate difference from the reference is in the Decision Log, marked
  "deviation". [U]
- Small and fast. [U] As small and fast as possible. [P] The whole library ≤ 12 KB
  minified and gzipped (enforced as a ceiling, D-M4-5). A typical chart
  renders in < 2 ms, and 100k points in < 20 ms (Bun, laptop).
- Output is deterministic: the same input gives byte-identical SVG.

## Non-goals
- PNG or raster output, email clients, written-in colours. [U]
- Interactivity of any kind, including JavaScript, tooltips and hover states. [U]
- Chart types beyond the first consumer's set: scatter, stacked bars, pie, maps. [U]
- In v1, also out: colour scales and z-grouping, text marks, legends inside the SVG (keys
  stay in page HTML), animation, a public engine API, npm publishing, API stability before
  1.0, and per-preset tree-shaking (D17).

## Constraints
- TypeScript shipped as source, ESM, `sideEffects: false`, MIT license, as in ratchet.
  Tooling: `bun test`, `bun check`, oxlint (correctness, type-aware, as in ratchet's
  `.oxlintrc.json`), `bun fmt`.
- **Zero runtime dependencies.** [U] Dev dependencies, used as test oracles and dev scripts
  only: d3 packages, `@observablehq/plot`, `linkedom` (a document for Plot), `saxes`
  (strict XML), `@resvg/resvg-js` (rasterizing) and `fontkit`.
- No runtime-specific APIs in `src/`: no `Bun.*`, `node:*`, `process`, DOM, or `Intl`
  beyond `NumberFormat` and `DateTimeFormat`. Only Bun ≥ 1.4 is tested. [U]
- Theming is CSS only: classes and custom properties. [U]
- Verified on Bun 1.4.5: es-AR compact with 1 fraction digit gives `238,6 M` (U+00A0;
  default options give `239 M`); es-AR UTC dates give `ene`, `1 dic`; en-US writes `-3`
  and `-0` with a hyphen-minus; an invalid locale tag throws `RangeError`. Goldens depend on
  Bun's ICU and are regenerated deliberately on a Bun upgrade.
- The first consumer is a separate, private application that consumes the library by
  GitHub tag. It migrates in M6, and keeps its own charts until then.

## Current state
- This repository holds the `bun init` scaffold, `docs/brief.md` and this plan. There is no
  library code yet.
- The first consumer's own chart module (about 800 lines) shows the kinds of chart and the
  call sites to serve. It is not a visual or implementation reference [U]. It has detail
  pages, a multi-series comparison, a band chart, tile bars, table sparklines coloured by
  trend classes through `currentColor`, and an embed page. Output is inserted with `raw()`;
  formatting is es-AR.

## Components
All components live in one package, as modules under `src/`. Dependency direction:
engine ← svg ← marks ← plot ← presets/figure. Nothing imports upward.

1. **engine** (`src/engine/`): pure numbers.
   - Does: scales, ticks and `nice`, UTC intervals, tick formatters (`Intl`-backed), curve
     emitters, thinning, and text measurement.
   - Must not: produce markup or know about marks.
2. **svg** (`src/svg/`): the markup writer.
   - Does: coordinate rounding, escaping, fixed attribute order, def ids.
   - Must not: make decisions about layout or data.
3. **marks** (`src/marks/`): one module per mark.
   - Does: materializes channels at creation, and renders against the resolved scales.
   - Must not: choose domains, draw axes or read other marks.
4. **plot** (`src/plot.ts`, `src/plot/`):
   - Does: scale inference (Plot semantics), drawability, layout (margins fitted to measured
     labels, tick fitting), axes and grid, defs, the accessible name and description, and
     the root.
5. **presets** (`src/presets/`): `lineChart`, `multiLineChart`, `sparkline`, `bars`.
   - Must not: use anything a user could not.
6. **figure** (`src/figure.ts`): `responsive()`, `stylesheet`, `standalone()`.
   - Must not: touch plot internals.

## Interfaces

### Public API (`src/index.ts`): user-visible, exact names
```ts
export function plot(options: PlotOptions): string;

// marks (Plot names and semantics)
export function line<T>(data: Iterable<T>, options: LineOptions<T>): Mark;
export function lineY(values: Iterable<number | null | undefined>, options?: LineStyle): Mark;
export function areaY<T>(data: Iterable<T>, options: AreaOptions<T>): Mark; // y, or y1+y2 (band)
export function barY<T>(data: Iterable<T>, options?: BarOptions<T>): Mark;  // x defaults to index
export function dot<T>(data: Iterable<T>, options: DotOptions<T>): Mark;
export function ruleX(data: Iterable<unknown>, options?: RuleOptions): Mark;
export function ruleY(data: Iterable<unknown>, options?: RuleOptions): Mark;

// presets
export function lineChart<T>(data: Iterable<T>, options: LineChartOptions<T>): string;
export function multiLineChart(series: readonly SeriesInput[], options: MultiLineChartOptions): string;
export function sparkline(values: Iterable<number | null | undefined>, options?: SparklineOptions): string;
export function bars(values: Iterable<number | null | undefined>, options?: BarsOptions): string;

// figure
export function responsive(render: (size: Size) => string, sizes?: readonly Size[]): string; // ascending widths
export const stylesheet: string;
export function standalone(svg: string, css?: string): string;

// text metrics
export const sans: FontMetrics;
export const mono: FontMetrics;
export type { PlotOptions, ScaleOptions, Mark, Channel, FontMetrics, Size /* … option types */ };
```

```ts
type Channel<T, V> = (keyof T & string) | ((d: T, i: number) => V | null | undefined);
type Size = { width: number; height: number };

interface PlotOptions {
  width: number; height: number;  // viewBox units, which are CSS px at design size
  marks: readonly Mark[];
  label?: string;                 // accessible name; absent → aria-hidden="true"
  description?: string | false | ((f: Formatters) => string); // <desc>; default generated
  x?: ScaleOptions; y?: ScaleOptions;
  locale?: string;                // BCP 47, default "en-US"; invalid → "en-US" (D18)
  font?: { size?: number; metrics?: FontMetrics }; // tick text; default 12.5 (D22), sans
  margin?: Partial<{ top: number; right: number; bottom: number; left: number }>; // floors
  stretch?: boolean;              // preserveAspectRatio="none", non-scaling strokes, no axes, no grid
  className?: string;
  id?: string;                    // def-id prefix; must match /^[A-Za-z][\w-]*$/
}

interface ScaleOptions {
  type?: "linear" | "log" | "utc" | "band"; // default: a channel's band hint, else Date→utc, number→linear, string→band
  domain?: readonly [number | Date, number | Date] | readonly (string | number | Date)[]; // pair for continuous, list for band
  nice?: boolean | number;        // Plot default: false
  zero?: boolean;                 // a zero baseline is a real 0 in the data (Plot's stack); throws on log (D20)
  inset?: number;                 // px, Plot semantics
  padding?: number; paddingInner?: number; paddingOuter?: number; // band, Plot names and defaults
  ticks?: number | readonly (number | Date | string)[]; // count hint, or explicit values
  tickFormat?: (value: number | Date | string, index: number, defaultLabel: string) => string;
  axis?: boolean;                 // default true; false under stretch
  grid?: boolean;                 // default: y true, x false; false under stretch
}
interface Formatters { x(v: number | Date): string; y(v: number): string } // for descriptions (see Accessibility)
```

**Mark style options** (exact names, from Plot):
- Paint: `stroke`, `fill`, `strokeWidth`, `strokeOpacity`, `fillOpacity`,
  `strokeDasharray` and `opacity`.
- Line and area only: `curve`, one of `"linear" | "monotone-x" | "step-after"`, default
  `"linear"`.
- `className`.
- Colours are any CSS colour string, `var()` included, written as presentation
  attributes. The default is `currentColor`.

**Extensions to Plot** (D11, each a deviation):
- `areaY({ fade: true })`: opacity fades from `fillOpacity` to 0 down the area.
- `areaY({ baseline: "frame" })`: with only `y`, the area fills down to the bottom of the
  plot instead of to y = 0. It adds no zero baseline to inference, so it works on log and
  on padded domains.
- `dot({ glow: true })`: a radial halo, plus an inner dot drawn in `var(--chart-surface)`.
- `dot` takes `r` (radius, Plot's name and default, 3).

**Drawability:**
- `mark.drawable` is true when the mark has enough consecutive defined points for its
  kind, ignoring the scale type. "Enough" is 2 for `line`, `lineY` and `areaY`, and 1 for
  the others.
- `plot()` re-checks after inference, counting points whose projected coordinates are all
  *defined*: finite with |v| < 1e9 (`defined` in the engine, D-M1-6). It returns `""` when no mark is drawable under the resolved
  scales (D12, deviation: Plot draws an empty frame).
- Presets, and `responsive()` when its renders are empty, return `""` too.
- `multiLineChart` drops exactly the series for which
  `line(s.data, { x: "x", y: "y" }).drawable` is false. Callers build their key with that
  same expression (brief scenario 2).

**Errors:**
- Programmer errors throw synchronously, as `TypeError` or `RangeError` with a message
  starting `plotink: `:
  - a width, height, font size or dot radius outside (0, 1e6] (r: [0, 1e6]), or one that
    leaves no inner plot; a tick count outside [0, 1e4]; any option of the wrong type,
    including nullish options objects and sparse arrays; an unknown
    scale type; a `dot` in a `stretch` plot; a wrong-kind domain (including a log bound
    ≤ 0, or `zero: true` on log); an invalid `id`;
  - a channel whose kind does not match its resolved scale: numeric or time on band,
    ordinal on continuous, any ordinal y, time on log (D19);
  - `responsive` sizes that are empty, unsorted, duplicated or with an adjacent ratio
    > 1.5625 (D21); renders that disagree on drawability (a one-shot iterable, or data ~1e6 widths
    outside an explicit domain: M5 plan, risks).
- Data never throws (the one exception is the `responsive` case just above). `null`, `undefined`, `NaN`, ±Infinity, values ≤ 0 on log, non-finite
  projections and nullish data are missing, breaking lines and areas as Plot's `defined`.
- A mark reads its `Iterable` once. Presets call `Array.from` once; `SeriesInput.data` is
  `readonly T[]`.

**Presets are thin.** Each returns one SVG from one `plot()` call (§Chart kinds as plot
calls) and takes `width`/`height`. A responsive figure is
`responsive(size => lineChart(data, { ...opts, ...size }))`, the same wrapper used for any
`plot()` (D23). Other option shapes are delegated to M5.

### Internal contract: plot ↔ marks (exact; every mark depends on it)
```ts
interface Mark {
  readonly kind: string;
  readonly drawable: boolean;
  readonly minRun: 1 | 2;                       // defined points needed, for plot's resolved check
  readonly channels: Readonly<Partial<Record<"x" | "y" | "y1" | "y2", ChannelData>>>;
  render(ctx: RenderContext): string;           // this mark's markup only
}
type ChannelData = {
  readonly scale: "x" | "y";
  readonly band?: true;                          // forces a band scale (barY x)
  readonly baseline?: "zero";                    // implied y1 = 0 → scale zero default
} & (
  | { readonly kind: "number" | "time"; readonly values: Float64Array;   // time = epoch ms; NaN = missing
      readonly index?: true }                                              // x is the row index (lineY, x omitted; M5)
  | { readonly kind: "ordinal"; readonly keyKind: "string" | "number" | "time";
      readonly codes: Uint32Array; readonly keys: readonly (string | number)[] } // time keys = epoch ms
);
interface RenderContext {
  readonly x: Scale; readonly y: Scale;
  readonly width: number; readonly height: number; // inner plot
  readonly stretch: boolean;
  readonly xBand?: Float64Array;                 // band x: position per local code of the mark's x channel
  def(tag: string, attrs: Readonly<Record<string, string | number>>, children: string): string; // → id
}
interface Scale {                               // owned by the engine
  readonly type: "linear" | "log" | "utc" | "band";
  project(src: Float64Array, dst: Float64Array): void; // NaN or invalid → NaN
  readonly bandwidth: number;                     // 0 for continuous scales
}
```
- Every string channel, and every channel with `band: true`, materializes as `ordinal`:
  keys interned in first-seen order. Projection is `px[i] = xBand[codes[i]]`.
- The band domain is the union of all marks' keys, distinct, in natural ascending order
  (Plot): numbers and times numerically, strings by JavaScript `<`, as Plot's `ascendingDefined`. Mixing key kinds on one
  scale is a programmer error.

## Data formats & layout

### Channels: the core structure on the hot path
- **Layout.** A mark materializes each channel in one pass over its data, at creation:
  - continuous channels become `Float64Array`s of length n;
  - ordinal channels become a `Uint32Array` of codes plus a key table.
- **Why:** the hot loops (extent, projection, thinning, path writing) are linear scans over
  parallel typed arrays. That keeps them monomorphic, with no per-point objects at 100k.
- **Scale calls.** `project` is a batch call, so the per-point loop lives once per scale
  type, inside the engine.
- **Order of work at render:**
  1. Project every channel in full. A point is defined iff all its projected coordinates
     are finite with |v| < 1e9 (D-M1-6), which covers log ≤ 0 and overflow.
  2. Thin.
  3. Write the path through the curve emitter, appending to one string.
- **Thinning trigger:** n > 2 × inner width.
- **Thinning rule:**
  - One streaming pass in index order.
  - A run is a maximal sequence of consecutive defined points that fall in the same column
    of one viewBox unit.
  - From each run it keeps first, last, argmin and argmax, in index order. For a two-edge
    area it keeps the union of argmin and argmax of each edge.
  - For sorted x this is M4; for unsorted x it simply reduces less.
  - The algorithm details are M4's.

### Output SVG (exact; this crosses into users' pages and CSS)
- **Root:**
  `<svg viewBox="0 0 W H" class="chart[ chart-stretch][ className]" role="img" aria-label="…">`
  - With no label, it is `aria-hidden="true"` with no role.
  - `stretch` adds `preserveAspectRatio="none"`.
- **Frame:**
  - Marks render in inner coordinates, with origin at the top left of the plot area. Plot
    wraps them, the grid and the axes in `<g transform="translate(left,top)">`.
  - Default margin floors are top 16 and right 16. Bottom and left are fitted to labels.
    Under `stretch` all are 0, and marks keep within the frame using `inset`.
- **Child order:** `<desc>`, `<defs>` (only if any), y grid, `chart-zero`, axes, then marks
  in array order.
- **Grid and zero:**
  - The y grid is drawn at the y ticks.
  - `chart-zero` is drawn iff the y grid is on and the y domain strictly contains 0.
  - `stretch` draws neither.
- **Coordinates:** rounded to 2 decimals, with trailing zeros dropped, and `-0` written as
  `0`. Never `NaN` or `Infinity`.
- **Escaping:** applies to every caller-supplied string in an attribute or text node:
  `stroke`, `fill`, `className`, `strokeDasharray`, `aria-label`, labels and tick text. The
  writer emits def placeholders through a separate path, unescaped.
  - `& < > "` are escaped.
  - Characters XML 1.0 forbids become U+FFFD: C0 controls other than tab, LF and CR, lone
    surrogates, U+FFFE and U+FFFF.
  - `]]>` is split inside CDATA.
- **Attributes:** fixed order per element.
- **Classes (exact):**
  - Axis groups `chart-axis chart-axis-x` and `chart-axis chart-axis-y`. They carry
    `font-size` as a presentation attribute equal to `font.size`, so measurement and
    rendering agree. CSS must not set `font-size` on these (D6).
  - Tick text `chart-tick`, grid `chart-grid`, zero rule `chart-zero`.
  - Marks `chart-line`, `chart-area`, `chart-bar`, `chart-dot`, `chart-rule`, plus the
    mark's `className`.
- **Stretch:** every stroke gets `vector-effect="non-scaling-stroke"`.
- **Defs never depend on context.** A def contains no colour, `currentColor` or `var()`.
  - `fade` is a `<mask mask-type="alpha">` holding a gradient driven by `stop-opacity` only,
    with no `stop-color` (objectBoundingBox units), applied to the area path. The path carries its own `fill` and `fillOpacity`.
  - `glow` is the same with a radial mask.
  - So a table of sparklines coloured by `currentColor` takes each row's own colour, even
    when the defs are shared.
- **Def ids:**
  - An id is `(id ?? "c") + base36(FNV-1a-32(whole SVG without ids + "|" + W + "x" + H))`,
    then `-` and the def's index (`c1x2ab3-0`).
  - `def()` returns a placeholder containing U+FFFF. Escaping turns any U+FFFF in user
    strings into U+FFFD, so only real placeholders remain, and plot swaps each one for the
    real id after hashing.
  - Ids match only between byte-identical charts, whose defs are equal and context-free.
  - No module-level counters. See D5 and R3.

### Figure markup and stylesheet (exact names; user CSS depends on them)
- `responsive(render, sizes)` renders once per size and emits
  `<div class="chart-responsive[ chart-responsive-default | <hash class>]">` +
  `<div class="chart-size">{render(size)}</div>` per size in ascending width + `</div>`.
  - Exactly one size is shown: the widest whose width is ≤ the container width × 1.25 (the
    smallest below that). With the ratio rule each render displays at a scale of 0.8–1.25,
    so 12.5-unit text appears at 10–16 CSS px. The largest stops growing at 1.25× its width.
  - Conditions are written in px, with half-open ranges using only `>=` and `>`
    (`(width >= 448px) and (640px > width)`, valid as HTML text and XML), so root font size
    cannot shift them and adjacent rules cannot overlap (M5).
  - Default sizes 360×240, 560×280, 800×320 (class `chart-responsive-default`), swapped
    by `stylesheet` at 448px and 640px.
  - Custom sizes get a content-hashed class and a scoped `<style>` that both hides and shows
    their renders. If a strict CSP blocks it, every render stays visible, stacked.
  - Switching renders changes the aspect ratio; this is expected.
  - `container-type` gives the figure no intrinsic width: in shrink-to-fit contexts (auto
    table cells, inline-block, floats) give it a width. Documented.
- `stylesheet` rules:
  - `.chart:not(:root){width:100%;height:auto;display:block}` (a standalone root keeps its
    intrinsic size, M5).
  - `.chart-responsive{width:100%;container-type:inline-size}`.
  - Under `.chart-responsive-default` only: a hide rule inside `@container (width >= 0px)`
    (so without container queries all show), then one range rule per size showing its
    `.chart-size:nth-of-type(k)`, equal specificity, and `max-width:1000px` on the last (M5).
  - `.chart-stretch:not(:root){height:100%}`.
  - Tick text: `font-family: var(--chart-font, system-ui, sans-serif)` and
    `font-variant-numeric: tabular-nums`. No `font-size` (D6).
- Custom properties (exact):
  - `--chart-text`: tick labels.
  - `--chart-surface`: the page background, for the glow core (M5, D-M5-3).
  - `--chart-grid`
  - `--chart-zero`
  - `--chart-font`
  - `--chart-color`: the root's `color`, which is the `currentColor` of marks.
- Light and dark defaults use `@media (prefers-color-scheme: dark)`, declared at zero
  specificity on `:root`; `--chart-color` has no page default, so charts keep inheriting
  `color`, and only a standalone root gets a default colour (M5, D-M5-3).
- `standalone(svg, css = stylesheet)` adds `xmlns="http://www.w3.org/2000/svg"` (unless
  present) and `width`/`height` from the viewBox, and puts
  `<style>` (CDATA, with `]]>` split) as the root's first child.

### Font metrics
- `FontMetrics = { widths: Float32Array; fallback: number }`:
  - `widths[cp - 32]` is the advance of code point `cp` at 1em, for 32–255. This covers
    Spanish and U+00A0.
  - Other code points (for example U+2212 or U+202F) use `fallback`.
  - Kerning is ignored.
- `sans` is the per-glyph max of the Helvetica AFM (Arial's metrics) and Noto Sans (M2 V8). `mono` is uniform.
- Digits are set to the widest digit, matching `tabular-nums`.
- `scripts/metrics.ts <font-file>` is a dev script using fontkit. It prints a table for any
  font. A site with its own tick font registers its table.

## Concurrency model
None. Every exported function is synchronous and pure. Modules hold frozen constants,
plus two mutable pieces of module state: the `Intl` formatter cache, and the path
writer's scratch byte buffer (final pass: path text as bytes, decoded once per path).
- The buffer holds one path at a time: a path is written and decoded within one
  synchronous call that runs no caller code, so nothing can interleave. After a path over
  1 MB it shrinks back to 64 KB.
- It is keyed by the locale `Intl` actually resolved plus the options.
- It fronts formatter construction and never needs invalidation.
- It is bounded, so locales arriving from requests cannot grow it without limit.

## Invariants
| # | Property | Runtime check | Test |
|---|---|---|---|
| I1 | Same input gives byte-identical output, in and across processes (same Bun/ICU) | none | render A, B, A and compare; goldens |
| I2 | Engine equals d3 for scales, ticks, nice, UTC intervals and ticks, band positions, and curve path data (after our rounding) | none | V1 |
| I3 | Scale inference (domain, zero, nice, inset, band domain order) equals Plot | none | V2 |
| I4 | Output is well-formed XML; all user strings are escaped | none | V3 |
| I5 | No `NaN` or `Infinity` in output | non-finite projections become missing | regex over all generator output, including 1e308 domains |
| I6 | Tick labels lie inside the viewBox with ≥ 0.5em gaps, by our metrics, unless the degrade rule removed them | none | V4 |
| I7 | Monotone-x segments never leave the y-range of their endpoints | none | property test on control points |
| I8 | Thinning keeps, per run (maximal consecutive defined points in one column, floor(px)), first, last and each edge's argmin and argmax (first occurrence on ties), preserves index order and keeps one undefined point per gap, so it never bridges one; for sorted x, ≤ 4 points per run (6 for a two-edge area), and a gap splits a run | none | property test (ascending, descending, shuffled, gaps) + V5 |
| I9 | `plot` returns `""` iff no mark is drawable under resolved scales (exception: an extent whose span overflows, > ~1.8e308) | none | unit tests, including zeros on log |
| I10 | No def contains `currentColor`, `var(` or a colour value | none | regex over every def in generator output |
| I11 | Size and speed budgets hold | none | `scripts/size.ts`, `scripts/bench.ts` in the gate |

**Degrade rule (for I6):**
- The gutter is capped at 40% of the width.
- The x ticks reduce until they fit. If even 2 do not fit, the axis is dropped.
- If y labels are wider than the cap, the whole y axis is dropped (the grid stays).
- If the inner height would fall below 2 × font size, the year line goes first, then the x
  axis.

## Verification strategy
- **Gate:** `bun run gate` runs typecheck, lint, tests at short budgets, and size, after
  every change. Long budgets run with `PLOTINK_LONG=1 bun test` at milestone close and
  in /harden.
- **V1, d3 differential (M1; extended in M2 and M3).**
  - Generators: linear domains (1e-12–1e15 and 1e308, negative, reversed, degenerate,
    counts 0–50); log domains; UTC domains (1 ms–500 years, across month, year and leap
    boundaries); band domains with padding; curve inputs (random, flat, monotone runs,
    duplicate x, two points).
  - Compares ticks, `nice`, `tickIncrement`, intervals, band positions and rounded path
    data; detects float drift, off-by-one ranges, boundary and tangent errors. Budgets:
    2,000 cases per target in the gate; 1,000,000 long.
- **V2, Plot differential (M3).**
  - Plot runs with a linkedom `document` over generated mark sets: line; area with and
    without y1; bars with numeric, date and string x; explicit nice, zero, inset and
    padding.
  - Plot's scale resolution needs our layout. An internal (not exported) `resolve(options)`,
    used by both `plot()` and V2, returns the resolved scales, ticks, inner size and margins.
    V2 gives Plot our margins and our final tick count, then compares domains and ticks.
  - If Plot will not run under linkedom, use a stub `document`. Budgets: 300 gate, 20,000.
- **V3, strict XML oracle (M1).**
  - saxes parses, and `String.prototype.isWellFormed()` checks (saxes accepts lone high
    surrogates), every output any test produces, including each part of `responsive()`
    output and `standalone()` output.
  - Hostile strings go into every string-typed option: `<&">`, `]]>`, U+0001, lone
    surrogates, emoji, RTL text.
  - Negative tests: one known-bad sample per class is rejected (verified for saxes: bare
    `<`, bare `&`, U+0001, broken quote, unclosed tag).
- **V4, layout properties (M2).**
  - The test re-measures every `chart-tick` (x, anchor, text, font-size) with the same
    metrics, then checks containment and gaps.
  - It runs over sizes 120–1600, generated domains, and locales `en-US`, `es-AR` and
    `de-DE`.
  - Budgets: 500 gate, 50,000 long.
  - For `responsive`: the test parses the CSS actually emitted (`stylesheet` and scoped
    styles) and evaluates its `@container` conditions over generated size lists and widths
    from the smallest ÷ 1.25 to 2000 px, including exact and fractional boundaries, at root
    font sizes 10 and 20 px. Exactly one render matches, and its scale is 0.8–1.25 (up to
    the cap). With the scoped style removed (blocked by CSP), all renders show.
- **V5, raster oracle (M4).**
  - resvg renders thinned and unthinned paths (black on white, stroke 1.75, 1×,
    including descending and shuffled x). Pass at 1× on shape (amended in M4): for lines,
    ≤ 0.2% of dark pixels lack a dark pixel within 1 px in the other image; for areas,
    ≤ 0.2% of pixel columns differ in filled extent of the straight-line outline by > 0.5 px.
    The worst grey-level shares (> 16, > 64 levels) are reported (the spike's 0.33% held
    only on smooth data); 2× renders are dropped. Budgets: 20 series gate, 500 long.
- **V6, formatting oracle (M2).** In the non-compact range, en-US number labels equal
  d3-format's `scale.tickFormat()`, including U+2212 minus and −0 normalization (D16).
  Compact labels and other locales are covered by goldens.
- **V7, goldens and gallery (M1 onward).**
  - `bun run gallery` serves every fixture in light and dark. Responsive figures appear in
    frames 320, 375, 414, 600, 768 and 1200 px wide and in a grid cell, for review on screen
    and on a phone.
  - Goldens live in `test/fixtures/` and are updated with `UPDATE_GOLDEN=1`.
- **V8, width-table spike (M2).** In Chrome, compare canvas `measureText` for a corpus of
  tick labels against `sans`, `mono` and a table generated for a custom face, in their fonts. See
  R1.
- **V9, mask spike (M3).** A gallery page shows identical sparklines under `color: red`
  and `color: green` containers, faded through a shared `mask-type="alpha"` mask. Check it
  in Chrome, Firefox and resvg, inline and as `<img>`. See R7.

## Performance workloads & targets
| Workload | Size | Target |
|---|---|---|
| sparkline | 30 pts, 120×32 | < 0.1 ms |
| typical line | 365 pts, 720×260, utc | < 1 ms |
| multi-line | 3 × 1,825 pts | < 2 ms |
| band chart | 4 channels × 365 | < 2 ms |
| large | 100k pts line, sorted x | < 20 ms; path ≤ 4 pts per column |
| adversarial | 100k with NaN every 2nd point; descending x; constant series; 1e15 and 1e308 magnitudes; 500 bars | no crash; < 30 ms |

- Size: the whole library is ≤ 12 KB minified and gzipped (`bun build --minify` + gzip,
  `scripts/size.ts`). A `sparkline`-only import is measured and recorded, with no target
  (D17).
- `scripts/bench.ts` is our own harness, with no dev dependency.
- Scenario 6 corrected: the spike measured M4 keeping ~3.2 points per column, so the
  target is output O(width), not "~1,000 points".

## Chart kinds as plot calls (each preset is exactly this)
```ts
// lineChart: area to the frame bottom, monotone line, glow dot on the last point
plot({ width, height, label, y: { type: log ? "log" : "linear", inset: 8 }, marks: [
  areaY(data, { x, y, baseline: "frame", fade: true, fillOpacity: 0.2, curve: "monotone-x", fill: color }),
  line(data, { x, y, curve: "monotone-x", stroke: color, strokeWidth: 1.75 }),
  dot([{ x: xk, y: yk }], { x: "x", y: "y", glow: true, fill: color }), // last present row k, read at index k
]});
// band chart: marks directly
plot({ width, height, label, y: { inset: 6 }, marks: [
  areaY(d, { x: "date", y1: "lower", y2: "upper", fill: "var(--band)", fillOpacity: 0.1 }),
  line(d, { x: "date", y: r => (r.lower + r.upper) / 2, strokeDasharray: "2 4", className: "mid" }),
  line(d, { x: "date", y: "upper", stroke: "var(--upper)", strokeDasharray: "6 3" }),
  line(d, { x: "date", y: "lower", stroke: "var(--lower)", strokeDasharray: "6 3" }),
  line(d, { x: "date", y: "rate", curve: "monotone-x", stroke: "var(--accent)" }),
  dot([d.at(-1)], { x: "date", y: "rate", glow: true, fill: "var(--accent)" }),
], description: f => `…${f.y(last.lower)} – ${f.y(last.upper)}, ${f.y(last.rate)}…` });
// multiLineChart: one line per drawable series; "%" suffix via tickFormat's defaultLabel
plot({ width, height, label, y: { tickFormat: (v, i, s) => s + suffix }, marks:
  drawn.flatMap(s => [line(s.data, { x: "x", y: "y", curve: "monotone-x", stroke: s.color }),
                      dot([s.last], { x: "x", y: "y", r: 3, fill: s.color })]),
  description: f => /* each series' label and last value through f */ "…" });
// sparkline: stretch, area to the frame bottom
plot({ width: 120, height: 32, stretch: true, label, y: { inset: 2 }, marks: [
  areaY(values, { baseline: "frame", fade: true, curve: "monotone-x" }),
  lineY(values, { curve: "monotone-x", strokeWidth: 1.5 }) ]});
// bars: stretch, band x by index, last bar emphasized, zero rule when negative
plot({ width: 120, height: 32, stretch: true, label, x: { paddingInner: 0.2 }, marks: [
  barY(values.slice(0, -1).map((v, i) => ({ i, v })), { x: "i", y: "v", opacity: 0.35 }),
  barY([{ i: n - 1, v: values.at(-1) }], { x: "i", y: "v" }),
  ...(min < 0 ? [ruleY([0], { className: "chart-zero" })] : []) ]});
```

## Decision Log
LOCKED rows trace to a [U] line of the brief. Everything else is OPEN and can change on
evidence.

| # | Decision | Alternatives | Why | Status |
|---|---|---|---|---|
| D1 | One package, components as modules | Several packages | A package boundary would enforce nothing that module direction doesn't | OPEN |
| D2 | Return SVG/HTML strings | A node tree or JSX | Fits the first consumer's `raw()` and any template | OPEN |
| D3 | Engine not public in v1 | Export scales | Small surface; can be exported later without breaking | OPEN |
| D4 | Channels as typed arrays, materialized at creation in one pass | Object arrays; lazy accessors | Monomorphic scans at 100k; one-shot iterables work | OPEN |
| D5 | Content-hash def ids over the whole SVG + size; defs context-free (masks) | Global counter (the first consumer); def-only hash (fails on `currentColor` tables); random | Deterministic; shared only by byte-identical charts; correct colours. Deviation from brief [P] "ids unique": byte-identical charts share | OPEN |
| D6 | `font-size` attribute on axis groups; family through CSS; CSS must not size `.chart-tick` | All type in CSS | Measurement must use the size that renders | OPEN |
| D7 | No colour scale or z channel | Plot's ordinal colour scale | The first consumer passes explicit colours; addable later | OPEN |
| D8 | Tick count hint is Plot's `inferTickCount` (range extent after inset: x /80, y /35), reduced until labels fit; band axes start from every key (Plot labels the whole domain) and thin only on collision | Fixed counts per size; Plot without a fit check | Deviation: a guarantee Plot doesn't give | OPEN |
| D9 | Margins grow to fit measured labels (capped, degrade rule) | Plot's fixed margins | Deviation: labels never clip; Plot clips | OPEN |
| D10 | Time labels: Plot's `inferTimeFormat` rule, rendered by `Intl` in UTC; line 2 (year, month or date) at the first tick and where it changes, as Plot does. Deviations (M2): minute ticks show the date on line 2; years before 1 print isoformat's signed year; line 2 is dropped when the chart has no room for it | The first consumer's `ene '25`; d3 strftime | Canonical and locale-correct. Signed off by Gabriel in M2 | OPEN |
| D11 | Extensions `fade`, `glow`, `baseline: "frame"`; no multi-stop gradients | A full gradient API | Deviation: the needed looks with three options | OPEN |
| D12 | `""` when nothing is drawable | Plot's empty frame | Deviation: server callers omit the figure; the first consumer relies on it | OPEN |
| D13 | Number ticks: d3's `precisionFixed(step)` through `Intl`. Switch to compact when the widest label is > 7 chars and max \|tick\| ≥ 1e4, with the fewest fraction digits (0–3) at which every label is exact and distinct; if none, keep fixed | Always fixed (d3); the first consumer at ≥ 1e6 | Deviation: narrow gutters for large magnitudes | OPEN |
| D14 | Thinning: runs per 1-unit column, when n > 2 × inner width | None; 2 columns per unit | Spike: 60% smaller; 0.04% px > 64 at 1× | OPEN |
| D15 | Reference libraries as dev-only oracles | Hand-written expectations | Brief: canonical engine, zero deps | LOCKED |
| D16 | Number labels use U+2212 for negatives and print −0 as 0, as d3 does | `Intl`'s hyphen-minus | Canonical; table fallback covers U+2212 | OPEN |
| D17 | Record the sparkline-only bundle with no target | Injectable scales and formatters (non-Plot API) | Plot's runtime scale choice defeats tree-shaking; whole-library budget stays | OPEN |
| D19 | Mixing band and continuous channels on one scale is a programmer error in v1 | Plot interning numbers against the band domain | The first consumer never needs it; small contract; allowing it later breaks nothing | OPEN |
| D20 | On a log scale the zero hint is ignored, and zero-based bars and areas extend to the frame bottom, as `baseline: "frame"` | Throw; draw nothing (Plot gives an invalid domain) | Deviation: the one rule that draws something sensible | OPEN |
| D21 | `responsive` takes N sizes, shows the widest ≤ container × 1.25, and requires adjacent ratio ≤ 1.5625 | Two renders, wide and narrow (shows 7px text at 520–720px) | Bounded display scale is the only way a viewBox SVG keeps text readable at every width | OPEN |
| D22 | Default tick `font.size` 12.5 | Plot's 10 | Deviation: lands at 10–16 px under D21 | OPEN |
| D23 | Presets always return one SVG; `responsive()` wraps any render function | Presets return a figure when unsized | Gabriel's choice: one composable layer for presets and plots alike | LOCKED |
| D18 | Formatters use `"en-US"` when `locale` is malformed (the `RangeError` is caught) or unsupported (`supportedLocalesOf` is empty), never the host default | Throw; `Intl`'s host fallback | Locale is often request data; data never throws; output must not depend on the host (I1) | OPEN |

## Delegated decisions
- **M2:** the year-line details, the compact threshold (within D10, D13; V4 passes; Gabriel
  signs off), and the `sans` safety factor (V8, R1).
- **M3:** the band chart's description wording, through `Formatters`.
- **M5:** preset option shapes (`multiLineChart` stays linear, so key and drawing agree), stylesheet colour values, and the default description
  wording. Constraint: §Chart kinds as plot calls; contrast ≥ 3:1 for lines and 4.5:1 for tick
  text, light and dark.

## Accessibility (user-visible)
- The default description reads from the first drawable `line`, `lineY` or `areaY` with a
  `y` channel: `"<label>. <first x> (<first y>) – <last x> (<last y>). <min y> – <max y>."`.
- `Formatters` (also passed to a function `description`) are separate from the tick
  formatters. Dates use `Intl` `dateStyle: "medium"` in UTC. Numbers, x and y alike, use
  the y tick precision + 2 in fixed notation (with fewer than 2 y ticks, the precision of
  `tickStep` over the y domain at 10 ticks; M5); on log or in D13's compact range, compact
  notation with 3 significant digits.
- The root's `role`, `aria-label` and `aria-hidden` are as in §Output SVG. No ids are
  used, so hidden responsive renders cannot capture `aria-*` references.

## Risks & mitigations
- **R1: width tables differ from what browsers draw.** V8 in M2. Within ±8%: use as is.
  ±8–15%: scale `sans` by 1.1 and widen the label gap. Worse: sites must register their
  font, e.g. a mono tick face.
- **R2: canonical behaviour does not fit in 12 KB.** Size is tracked per module from M1.
  Over at M4: shrink formatter tables first, then ask Gabriel before cutting behaviour.
- **R3: the same responsive chart twice on a page** (main column and sidebar) can resolve
  equal ids into a hidden render's `display:none` defs, where Chrome paints no mask. This
  is likely with N renders. Mitigation: the `id` option, documented, and a responsive-pair
  gallery case.
- **R4: thinning changes the look.** V5 guards it; else 2 columns per unit (D14).
- **R5: custom sizes need an inline `<style>`**, which a strict CSP blocks. Mitigation: default sizes need none; document `style-src`.
- **R7: shared masks render wrong in some browser.** If V9 fails, `fade` and `glow` fall
  back to a flat `fillOpacity`, and the change is reviewed in M6.

## Milestones
1. **Walking skeleton.** `plot({ width: 720, height: 260, label, marks: [lineY(values)] })`
   returns a valid SVG: linear scales with d3-exact ticks and `nice`, a y gutter fitted to
   labels (provisional `sans`), an x axis, a linear curve. Builds the engine (linear), the
   svg writer with full escaping, plot core, `lineY`, and the gate, size, bench and gallery
   scripts.
   - Acceptance: the gallery shows the chart; V1 linear passes
     long; V3 (with negative tests) and I1 pass; size and bench report.
   - Status: done (milestone-1).
2. **Time and text.** `line(history, { x: "date", y: "sell" })` draws a calendar date axis.
   Adds the UTC scale and ticks, es-AR formatting with D13 and D16, metrics tables and their
   generator, label fitting with the degrade rule and edge anchoring, and V8.
   - Acceptance: V1 utc passes long; V4 and V6 pass; a 1-year and a 15-year daily series
     render without overlap at 360×240, 560×280 and 800×320; Gabriel signs off on the date
     and number axes in the gallery (D10, D13).
   - Status: done (milestone-2). The gallery sign-off (D10, D13) awaits Gabriel's review.
3. **Marks and composition.** `line`, `areaY` (`y`, `y1`/`y2`, `fade`,
   `baseline`), `barY` on band scales, `dot` (`glow`), `ruleX`, `ruleY`; curves linear,
   monotone-x and step-after; log scale; defs, masks and ids; stretch; gaps; resolved
   drawability; V2 and V9.
   - Acceptance: brief scenario 3 (band chart in one call); a gallery table of sparklines
     coloured by per-row `currentColor` shows each row's own colour; V1 (curves, log, band) and V2 pass.
   - Status: done (milestone-3).
4. **Thinning and budgets.** Thinning, and the large and adversarial workloads to target.
   - Acceptance: V5 passes; scenario 6 (corrected) holds, output O(width); a size ceiling
     and the speed targets are enforced in the gate (12 KB not reached: D-M4-5, the user
     decides what to cut).
   - Status: done (milestone-4).
5. **Presets and figure.** `lineChart`, `multiLineChart`, `sparkline`, `bars`,
   `responsive`, `stylesheet`, `standalone`, descriptions.
   - Acceptance: brief scenarios 1, 2, 4 and 5 in the gallery, light and dark, at every
     frame width; the V4 responsive check passes; a standalone `.svg` renders as `<img>` in Chrome and Firefox.
   - Status: done (milestone-5); Firefox checks are the user's sign-off.
6. **First consumer migration (v1).** The first consumer's charts, the embed included,
   render through the library pinned to a tag: the same kinds of chart, not pixel copies.
   - Done when: the consumer's old chart code and chart CSS are removed; its tests pass;
     Gabriel accepts the charts on desktop and phone.
   - Status: done (milestone-6), in the consumer's repository.

## Review history
- Rounds 1 and 2: `docs/review-log.md`. Closing check (DRY-RUN): 4 blockers fixed.
- Amendment (the first consumer is not a reference; N-size responsive figure): DRY-RUN and
  FAILURE-MODES re-run; 8 blockers fixed (px boundaries, CSS-evaluating V4, scoped default
  rules, drawability agreement); preset return contract asked and LOCKED (D23).
- Milestone 1 close: "defined" includes the 1e9 coordinate limit (D-M1-6); def ids join
  hash and index with `-`. Both from M1 implementation; no interface changed.
- M2 close: D10 and D13 restated as built (Plot's time rule with its three deviations; compact only when exact and distinct); `sans` is the Helvetica/Noto per-glyph max (V8).
- M3 checkpoint 2: `zero` follows Plot's stack (a baseline's 0 is data) and throws on log;
  time channels on log throw (D19 extended). Evidence: Plot's stackY source; plan review.
- M3 close: D8 corrected on evidence (CP7, V2 and Plot source): the hint uses the range
  after inset, and band axes label every key unless labels collide.
- M4 CP2: V5 asserts shape, not grey levels: correct thinning of dense noisy data differs
  by 1–9% of pixels in antialiasing at any column width, with exact per-column geometry
  (evidence in the M4 plan Amendments).
- M4 close: the size acceptance is a gate-enforced ceiling (14,720 B, D-M4-5), not 12 KB:
  thinning and the plan's one-edge loop put the bundle at 14,675 B, and cutting behaviour
  to reach 12 KB is the user's call (R2). The 12 KB figure is [P] in the brief
  (brief.md:18); §Goals now marks it so.
- M5 plan: the glow core moves to a new `--chart-surface` (README and §Figure gave
  `--chart-text` two conflicting meanings); token defaults are zero-specificity on `:root`
  with no page default for `--chart-color` (keeps `currentColor` inheritance); presets'
  latest-point dot reads the last present row at its real index; `standalone` adds size;
  `ChannelData` gains `index?: true` so the default description can tell an index x.
- M5 plan closing: §Figure markup uses `>=`/`>` conditions, `nth-of-type`, a hide rule
  inside `@container`, `:not(:root)` sizing; §Accessibility sets description precision
  when y has fewer than 2 ticks.
- M5 close: presets default the latest-point dot's fill to `currentColor` (the documented
  `color` default; an undefined fill drew Plot's hollow dot).
- M6 plan: until the library is pushed, the consumer pins it by a local git tag
  (`git+file`), not a GitHub tag; switching is one line in its package.json.
- Final pass (optimize full, audit 1): §Concurrency model gains the path writer's scratch
  byte buffer as a second piece of module state (path text written as bytes: multi CPU
  −64%, resp −26%; perf log). Byte-identical output; the buffer is never shared.
- blueprint final
