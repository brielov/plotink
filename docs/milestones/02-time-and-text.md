# Milestone 2: Time and text

## Goal
`plot({ width, height, marks: [line(history, { x: "date", y: "sell" })] })` draws a
calendar date axis:
- d3-exact UTC ticks and `nice`, with Plot's time labels rendered by `Intl` in UTC;
- number labels with U+2212 and −0 handling (D16), and compact labels for large
  magnitudes (D13);
- width tables generated from real metrics;
- every tick label inside the viewBox with ≥ 0.5em gaps (I6), by fitting and the degrade
  rule.

A 1-year and a 15-year daily series render without overlap at 360×240, 560×280 and
800×320, in en-US and es-AR. The gallery holds a sign-off page for Gabriel (D10, D13).

## Scope
- **Builds:**
  - engine: UTC intervals, ticks and `nice`; time-label format; number labels (D13, D16);
    the generated `sans` table;
  - marks: `line(data, { x, y, ...style })` with field or function accessors;
  - plot: channel kinds and scale-type inference (Plot's), Date domains, explicit tick arrays, x and y label fitting, edge anchoring, the full degrade
    rule, two-line labels;
  - scripts: `scripts/metrics.ts`;
  - checks: V1 utc, V4, V6, the V8 spike; README for everything above.
- **Does not build:** band, ordinal and log scales (a string x still throws "not supported
  yet"); curves other than linear; other marks; thinning; presets; descriptions; `Formatters`.

## Current state
- M1, tagged `milestone-1`.
- `src/engine/{linear,format,metrics,scale}.ts`, `src/plot/{resolve,axes}.ts`,
  `src/marks/{mark,line-y}.ts`, `src/svg/write.ts`, `src/errors.ts`.
- `resolve()` handles linear x and y, y gutter fitting with the 40% cap, and labels on one
  line.
- Drafted before the plan was final, to be committed per checkpoint: `src/engine/utc.ts`
  with `test/oracles/d3-utc.test.ts` (CP1); `numberLabels`/`dateFormat` in
  `src/engine/format.ts` (CP2); `src/engine/time-format.ts` with
  `test/oracles/time-labels.test.ts` (CP3).
- Conventions: `docs/conventions.md`. Lessons: `docs/review-log.md` (Lessons, M1).

## Design

### Public surface added in M2 (exact)
- `line<T>(data: Iterable<T>, options: LineOptions<T>): Mark`, with
  `LineOptions<T> = LineStyle & { x: Channel<T, number | Date>; y: Channel<T, number> }` and
  `Channel<T, V> = (keyof T & string) | ((d: T, i: number) => V | null | undefined)`.
  `data` is read once. `Channel` and `LineOptions` are exported as types.
- `ScaleOptions` now implements `type: "linear" | "utc"`, `domain` as a pair of numbers or
  Dates, and `ticks` as a count or an array of numbers or Dates.
- **Explicit tick arrays:** a non-finite number or an invalid Date → `RangeError`. Values
  outside the domain are dropped, the rest sorted by position and deduplicated (deviation from Plot, which
  uses the array as given: labels outside the domain cannot lie in the frame, I6). Number labels use count 10
  for precision, as Plot's `tickFormat(null)` does. Fitting may thin the array (below).
- **`tickFormat` on utc** receives a `Date`. `defaultLabel` is exactly what would render:
  line 1, plus `\n` + line 2 only when line 2 is shown and L = 2. The result is rendered as
  returned (split on `\n`: line 1, then the rest joined with a space as line 2; with L = 1
  all joined with a space); the line-2 rule is not applied to it.
- **Errors:** an invalid Date in `domain` → `RangeError`; a domain pair mixing a number
  and a Date → `TypeError`. A utc y scale (`y.type: "utc"` or a Date y domain) →
  `unsupported` (M2 lays out time labels on x only). A string x channel →
  `plotink: a band scale is not supported yet` (M3). A string x channel on an explicit utc
  or linear scale → `TypeError` (D19; deviation: Plot parses ISO strings on utc).

### Channels and inference (Plot semantics; architecture §Interfaces)
- **y** is quantitative: `Number(x)`; nullish values and symbols are missing (M1's
  accepted coercion; this narrows the architecture's "any ordinal y" error to strings never
  being ordinal on y, and is amended there at close).
- **x** materializes in one pass. A `Date` gives its epoch ms (NaN if invalid), a number
  itself, nullish/symbol NaN, and other non-strings `Number(x)`. The channel is `time` if its
  first non-nullish value is a Date, else `number`. A string or boolean first value makes it
  `ordinal` (Plot's `isOrdinal`), which M2 rejects as above; `line`
  materializes it as ordinal codes and keys so `resolve()` chooses the error. A later string
  is `Number(x)` in a number channel and missing in a time channel (deviation: Plot parses
  ISO there; D-M2-3).
- **Scale type:** explicit `type` first, then an explicit Date `domain` (Plot checks the
  domain first). Otherwise `utc` if any bound channel is `time`,
  else `linear` (Plot picks utc when any channel is temporal). Both kinds hold ms or
  numbers in the same `Float64Array`, so coercion across them is Plot's: numbers on utc are
  epoch ms, Dates on linear are their ms. An all-missing channel therefore never throws.

### Engine: UTC (port of d3-time 3.1 and d3-scale 4 `time.js`)
- Intervals `utcSecond`, `utcMinute`, `utcHour`, `unixDay` (days since the epoch, the day
  interval d3's `utcTicks` and Plot use), `utcSunday`, `utcMonth`, `utcYear` and the
  millisecond interval, each with `floor`, `ceil`, `offset`, `range` and `every`, on epoch ms.
  `every` filters on each interval's field exactly as d3-time does.
- `utcTicks`/`utcTickInterval` port d3-time's `ticker`; `utcNice(count = 10)` ports d3's
  calendar `nice`. Time values pass through TimeClip (|t| ≤ 8.64e15, truncated), as `Date`
  does.
- **Deviation:** d3's filtered intervals loop forever once an offset leaves the Date range
  (`utcTicks(8.64e15 − 3 days, 8.64e15, 10)` never returns). Our loops stop on NaN.
- **V1 utc** (`test/oracles/d3-utc.test.ts`): domains 1 ms–500 years across month, year and
  leap boundaries, reversed and degenerate, counts 0–50 including fractional. Compares ticks,
  interval `floor`/`ceil`/`offset` and `nice` with d3-time and `scaleUtc`. 2,000 cases;
  1,000,000 long. Plus fixed cases at the Date range ends and a termination test.

### Labels
- **Number labels** (y, and numeric x):
  1. Fixed: M1's precision through `Intl` with `signDisplay: "negative"` (−0 prints 0),
     then U+002D → U+2212 (D16).
  2. Compact (D13): when the widest fixed label is over 7 characters and max |tick| ≥ 1e4,
     use `notation: "compact"` with min = max fraction digits d, for the smallest d in 0..3
     at which every tick is **exact**: its compact label with max d digits equals its compact
     label with max 6 digits, and the labels are distinct (a step below 1e-6 of the unit
     rounds every tick alike: `[1e9, 1e9+200]` stays fixed). No such d → fixed labels. U+2212
     applies here too.
  3. `tickFormat` receives the chosen label.
- **Time labels** port Plot's `inferTimeFormat` and `formatConditional`:
  - The format interval is the largest of year, month, day (unixDay), hour, minute, second
    whose `floor` fixes every tick, within Plot's step limits; ms when the largest gap is
    < 1 s. None fits → one line in Plot's `formatDefault` form (isoformat's ISO string).
  - The pairs, rendered by `Intl.DateTimeFormat` with `timeZone: "UTC"`:

    | Interval | Line 1 | Line 2 |
    |---|---|---|
    | year | `year: numeric` | none |
    | month | `month: short` | `year: numeric` |
    | day | `day: numeric` | `month: short` |
    | hour | `hour: numeric` | `month: short, day: numeric` |
    | minute | `hour: numeric, minute: 2-digit` | `month: short, day: numeric` |
    | second | `:ss` | `hour: numeric, minute: 2-digit` |
    | ms | `.mmm` | `:mm:ss` |

    `:ss`, `.mmm` and `:mm:ss` are assembled and zero-padded by us (Intl does not pad a lone
    second). Deviation: Plot's minute line 2 is `%p`; ours is the date (24-hour locales).
  - Line 2 shows unless it equals line 2 of the chronologically previous tick (Plot's
    `j = i − orderof(X)`, so reversed domains compare in time order). These form the year
    line (D10). Labels are computed on the final, fitted ticks.
- **Formatter cache:** the existing one (`dateFormat` is added beside the number formats).

### Two-line tick markup (exact)
`<text class="chart-tick" x="X′" y="IH+8" dy="0.71em">Jan<tspan x="X′" dy="1em">2024</tspan></text>`,
where X′ is the anchored position (below), computed from the wider line.

### Layout (I6): order, box model, fitting, degrade
- **Order**, deterministic and bounded:
  1. L (x label lines) = 0 if the x axis is off, 2 on a utc scale, else 1.
  2. top = `max(margin.top ?? 16, F/2)` if the y axis is enabled, else `margin.top ?? 16`.
     bottom = `max(margin.bottom ?? 0, L > 0 ? 14 + L·F : yAxis ? F/2 : 0)`. Both come from
     options and kinds, never from labels. The inner-size `RangeError` is checked with L ≤ 1
     (options only).
  3. Fit y at IH → gutter (M1 rule and cap) → fit x at IW.
  4. If L = 2 and no fitted x label has a line 2, resolve once more with L = 1 and keep that
     result if it shows at least as many x labels after fitting.
  5. If IH < 2F: L = 2 → 1, then x axis off, each with a re-resolve.
  With L = 1, line 2 is neither rendered nor measured, and a `tickFormat` result is joined
  into one line with a space.
  Bottom stays as computed when fitting drops labels.
- **Box model** (layout and V4), w = label width by our metrics:
  - y label: x ∈ [−8 − w, −8], y ∈ [Y − F/2, Y + F/2].
  - x label line k (0 or 1): x ∈ [X′ − w/2, X′ + w/2], y ∈ [IH + 8 + kF, IH + 8 + (k+1)F].
  - X′ = X clamped so the box stays in [−left, IW + right]; when F > 16 and y labels show,
    also x ≥ 0 (the bottom y box reaches the x band). "Disjoint" means no overlap of
    positive area.
- **Fitting:** an axis's labels are acceptable when every box is inside the viewBox and
  gaps are ≥ F/2: for x, per line row, consecutive boxes in x order apart horizontally (lines
  of one tick are not compared); for y, consecutive boxes apart vertically. Otherwise
  count ← min(count, n − 1) × 0.75 and ticks are recomputed (at most 20 rounds); an explicit
  array of n₀ values keeps indices 0, k, 2k… with k = ceil(n₀ / max(1, ⌊(n − 1)·0.75⌋)).
  Reduction stops before fewer than 2 labels would remain. If the set is still not
  acceptable, the axis shows no labels (architecture degrade rule); the grid keeps the last
  ticks. A domain that yields one tick shows it if acceptable.

### Metrics
- `scripts/metrics.ts`: `--helvetica` reads Core-14 Helvetica AFM widths from
  `@pdf-lib/standard-fonts` (dev dependency, MIT; the metrics of Arial and Liberation Sans,
  which are not installed here); `<font-file>` reads any font through fontkit. It prints a
  `FontMetrics` table for 32–255, digits set to the widest digit.
- `sans` is the generated Helvetica table (superseded: per-glyph max with Noto Sans, see Amendments CP5), checked in. `fallback` = max(AFM `minus`, mean
  a–z) = 0.584, so U+2212 is never underestimated. `mono` stays 0.6.
- **V8 spike**, recorded in the review log: in Brave (Chromium; no Chrome here), canvas
  `measureText` (Shields fingerprinting protection off; the generated table of the same face
  file must agree, which rules out canvas noise) over a corpus of number (including negative and compact) and date labels in
  the installed faces Noto Sans (this machine's `system-ui`/`sans-serif`), FreeSans
  (Helvetica clone), DejaVu Sans and Adwaita Sans, against `sans`, against tables generated
  from those files, and for `mono` against DejaVu Sans Mono. The statistic is the max
  relative error per face over the corpus. R1's rule applies to the worse of the FreeSans
  and Noto results (8–15%: scale by 1.1 and widen the label gap 8 → 10 for the gutter and the text offsets alike; worse: record for
  Gabriel). SF Pro,
  Segoe UI and Roboto are unmeasured; recorded as open for Gabriel.

## Data layout
Time channels are `Float64Array`s of epoch ms, NaN for missing; no new hot structures.

## Invariants & verification
- **V1 utc**, as above.
- **V4** (`test/oracles/layout.test.ts`): number and time domains (including near the
  Date range ends), sizes from the smallest that does not throw up to 1600×800, fonts 8–24,
  `axis: false` on either axis, margins, and heights that trigger degrade step 5; locales
  en-US, es-AR, de-DE. It parses every `chart-tick` (x, anchor, tspans, font-size),
  re-measures with the chart's metrics, and asserts: containment in the viewBox; same-axis
  gaps ≥ F/2 as §Fitting defines them; boxes of different axes disjoint; no throw, V3, I5. **Liveness:** with default
  ticks, a non-degenerate domain, |domain| ≤ 1e15, IW ≥ 400 and F ≤ 16, at least 2 x labels
  show (other cases stay in V4 for containment and I5); at the Goal's sizes with the default font,
  both series show ≥ 3 labels on each axis. Budgets 500; 50,000 long.
- **V6** (`test/format.test.ts`): en-US non-compact labels equal d3's
  `scale.tickFormat(count)` exactly, including U+2212 and −0. Compact goldens include
  `[5e5, 1e6, 1.5e6]` (must not print 2M).
- **Time label goldens:** day, month, year, hour and minute spans in en-US and es-AR,
  including year changes and reversed domains.
- **I9 and the plot generator** read the inner size from the emitted SVG (translate and
  viewBox) and are extended to `line` with time x. The generator's expected
  answers come from d3-scale (`scaleUtc`), never from `resolve()` (Lessons).
- **Mutants:** every new rule is broken once and must be seen to fail (conventions).

## Performance workloads
- Add **typical utc** to `scripts/bench.ts`: 365 daily points as `{ date, sell }` rows at
  720×260 through `line`. Target < 1 ms (architecture).
- 15-year daily: 5,475 points at 800×320, recorded only (thinning comes in M4).

## Decision Log
| # | Decision | Alternatives | Why | Status |
|---|---|---|---|---|
| D-M2-1 | Time labels: Plot's `inferTimeFormat`/`formatConditional` rendered by `Intl` | d3's multi-format (architecture D10 wording); strftime | Canonical Plot look, locale-correct. Amends D10's "d3's granularity rule" | OPEN |
| D-M2-2 | Minute ticks' line 2 is the date, not AM/PM | Plot's `%p` | Deviation: line 2 is the date, which every locale has (es-AR renders "6 p. m.", de-DE "06 Uhr") | OPEN |
| D-M2-3 | A string channel on an explicit utc scale is a `TypeError` | Plot's ISO parsing (local time) | Deviation: host-independent (I1), small contract; Dates are the documented input | OPEN |
| D-M2-4 | `sans` = per-glyph max of the Core-14 Helvetica AFM and Noto Sans; fallback ≥ U+2212's width | Liberation Sans file; Helvetica alone; ×1.1 | V8: exact for both faces, no blanket scaling | OPEN |
| D-M2-5 | Compact digits: smallest d in 0..3 at which every tick is exact, min = max | D13's "fewest ≥ 1 that keep labels unique" | Distinct is not correct (1.5M → 2M); d = 0 reads 1M, 2M. Amends D13 | OPEN |
| D-M2-6 | Edge anchoring shifts boundary labels inward | Anchor start/end; clip (Plot) | Deviation: labels never clip, each stays nearest its tick | OPEN |
| D-M2-7 | Utc reserves two label lines, dropping to one by one re-resolve | Always one re-resolve loop; fixed margin (Plot) | Bounded and deterministic; no blank line under year axes | OPEN |
| D-M2-8 | Filtered UTC intervals stop at the Date range end | d3's infinite loop | Deviation: data must never hang a server | OPEN |

## Risks & mitigations
- **The UTC port drifts from d3:** V1 utc at 1M cases decides.
- **V8 errors exceed R1:** apply R1's rule; record numbers and unmeasured faces for Gabriel.

## Checkpoints
1. **UTC engine + V1 utc.** Intervals, ticks, `nice`, scale. Accept: V1 utc passes at
   2,000 cases and once at 1M.
2. **Number labels (D16, D13) + V6.** Accept: V6 passes; compact goldens in en-US and
   es-AR.
3. **Time labels.** Format inference, the `Intl` pairs, second-line rules. Accept:
   time-label goldens and unit tests pass.
4. **`line` and inference.** Accessors, kinds, utc inference and coercion, Date domains,
   explicit tick arrays, the plot generator extended with time x, README. Accept: tests
   pass; a Date-x chart renders; an all-null x channel beside a Date line does not throw.
5. **Metrics + V8.** `scripts/metrics.ts`, the generated `sans`, the Brave spike recorded.
   Accept: table checked in; R1 decision recorded.
6. **Layout.** Order, box model, fitting, edge anchoring, two-line markup, degrade, V4,
   README. Accept: V4 (with liveness) passes at 500 cases and once at 50,000.
7. **Gallery and bench.** The sign-off page (1-year and 15-year series at the three sizes,
   en-US and es-AR, light and dark); the typical utc workload. Accept: the gallery is
   written; bench recorded.

## Amendments
- CP6: the y fit does not test containment: ticks lie in [0, IH] and top and bottom are
  ≥ F/2 while the y axis is on, so it cannot fail (mutant equivalent). V4 adds a
  non-inversion check (IH > 0 from the x label position, y labels within the plot), which
  the CP4 review showed was missing. V4 liveness judges only plain index x domains;
  generated extremes (1e-148) have labels that cannot fit.
- CP5 (V8 evidence, review log): `sans` is the per-glyph max of the Helvetica AFM and Noto
  Sans (`scripts/metrics.ts` takes several sources). Helvetica alone underestimated Noto
  Sans, this machine's system-ui, by 11.8%; the max is exact for both, so R1's ×1.1 and
  wider gap are not needed. Fallback stays 0.584.
- CP1: interval inputs go through TimeClip on entry (d3's `new Date(+date)`), and a numeric
  utc domain is rounded to whole ms as d3-scale's `scaleUtc` does (review evidence).
- CP3: years before 1 render with isoformat's signed year (`-000400`, `0000`) on the whole
  axis. Intl's `year: "numeric"` drops the era (a −400..400 year axis printed 401, 201, 1,
  200, 400). Deviation from Plot's `%Y` (`-0400`), consistent with the `formatDefault`
  fallback.
- D-M2-2's reason corrected: es-AR renders 12-hour ("6 p. m.") and de-DE "06 Uhr"; the
  deviation's value is that line 2 is the date, which every locale has.

## Review history
- Round 1 (3 critics): 15 blockers fixed, none rejected: Plot inference, unixDay, compact
  exactness, layout order, V4 liveness, tick-array/tickFormat contracts, minus width, V8 faces.
- Round 2: 5 new blockers fixed (L = 1, two-line gaps, liveness bounds, exact-but-equal).
- Closing DRY-RUN: 4 fixed (utc y unsupported, thinning k, `defaultLabel`, string-x errors).
- blueprint final
