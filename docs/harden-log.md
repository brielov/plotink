# Harden log

## Final pass (whole library)
**Baseline:** 645c919 (`milestone-6`); `bun run gate` green (301 tests, 6,156 expects; size
17,663 B gzip; every bench within target). Scope: `src/` (3,679 lines). TypeScript on Bun:
no sanitizers apply (no native code, no threads); no mutation tool runs under `bun test`
(Stryker's bun runner needs a command runner per mutant), so mutation is scripted
(`.prof/harden/mutants.ts`: operator mutants over core files, each run against the tests
that import the file, every survivor read by hand).

Oracles and generators (seeded, `test/oracles/random.ts`; short budget in the gate, long
under `PLOTINK_LONG=1`): V1 d3 differentials (linear, log, utc, band, curve), V2 Plot
differential and generator, V3 strict XML (saxes + `isWellFormed`, hostile strings), V4
layout properties (`layout.test.ts`) and responsive CSS evaluation, V5 raster (resvg), V6
formatting vs d3-format, time labels vs Plot, thinning reference, defs regex, goldens.

### Invariants
| # | Property | Checked by |
|---|---|---|
| I1 | byte-identical output | goldens; render A,B,A tests |
| I2 | engine = d3 | V1 (2,000 / 1,000,000 cases) |
| I3 | scale inference = Plot | V2 (300 / 20,000) |
| I4 | well-formed XML, escaped strings | V3 over every test output + hostile strings |
| I5 | no NaN/Infinity in output | regex over generator output incl. 1e308 |
| I6 | tick labels inside viewBox, gaps, no cross-axis overlap (our metrics) | V4 (500 / 50,000) |
| I7 | monotone-x stays in endpoint y-range | property test |
| I8 | thinning keeps extrema, order, gaps | property test + V5 |
| I9 | `""` iff nothing drawable | unit tests |
| I10 | defs carry no colour | regex over generator output |
| I11 | size and speed budgets | gate (size.ts, bench.ts --check) |

### Bug classes and their oracle
| Class | Oracle |
|---|---|
| float drift, off-by-one domains, nice/tick errors | V1, V2 |
| time interval and label errors (DST-free UTC, month/year edges) | V1 utc, time-labels vs Plot |
| label collision and clipping | V4 (by our metrics; browser glyphs can differ: R-metrics) |
| XML injection, invalid characters | V3 |
| non-finite coordinates, huge magnitudes | I5 regex; adversarial bench (1e15, 1e308) |
| thinning that changes the drawn shape | thinning property + V5 raster |
| def id collisions between charts on one page | defs tests (id + content hash) |
| option validation (bad types, ranges) | unit tests per option (`errors.ts`) |
| responsive CSS selecting 0 or 2 renders | V4 responsive CSS evaluation |
| ±1.7e308 labels rendering "" (R1, open since M2) | accepted, documented (below) |
| hostile options: wrong types, nullish, sparse arrays, huge finite sizes | `contract.test.ts` (hunt) |
| non-finite values derived from finite projections (curve tangents) | sub-normal gap test, every curve (hunt) |
| presets re-reading rows apart from the mark's channels | mixed-type row generator vs `line().drawable` (hunt) |
| channel kind vs scale type (description) | description test, epoch ms on utc (hunt) |
| locales with a non-Gregorian default calendar | locale label test: fa-IR, ar-SA, th-TH, he-IL, ja-JP-u-ca-japanese (hunt) |

### M6 acceptance R3 (corner labels "overlap")
Rejected: on the ICC chart (log y, utc x, 360×240) the library's boxes keep "100"
([−8−w, −8] × [191.25, 203.75]) clear of "2022" (top 205.5); Chrome's zoomed render shows
the glyphs apart, at the corner, as Plot places them. The tester's measure was the browser
bbox, which spans the font's whole line height.

### Mutation (step 3)
300 operator mutants sampled round-robin over 29 core files (of 1,005 candidates; seed 7),
each against the whole suite with `--bail`: 238 killed, 1 hang (`linear.ts:35`
`stop / inc` → `stop * inc`: an unbounded tick array; detected, but it stalled the run
under memory pressure until each mutant got its own 2 GB scope), 61 survived.
- Killed by new tests (commit below): thinning ties on two-edge areas (`thin.ts:156`,
  the generator's ties were only constant runs), log labels at 1e-4/1e15
  (`format.ts:172` ×2), isoformat year 9999/10000 (`time-format.ts:64`), the zero line
  where the domain ends at 0 (`axes.ts:29`), `strokeWidth: 0` kept (`line.ts:31`,
  `mark.ts:135`), `bars` zero rule with gaps (`spark.ts:67`), `barY(…, null)` error
  (`bar.ts:22`). Each re-run against its mutant: killed.
- Equivalent or without meaning (51), by class: loops one past a typed array's end (writes and reads out of
  bounds are no-ops or land on a missing point: line-y 15, metrics 16, bar 46, band 52,
  dot 62, hash 8, band 60 ×2); `??` → `||` where the value is never `0`/`""`, or differs only
  for an empty-string colour (`stroke=""` instead of the default; no meaningful CSS) (channel 145, format 22, mark 59, area 58/89, bar 24/25, dot 35/39/40, line 32,
  rule 22, line-chart 51/101/102); swaps of equal values (linear 87, log 24, thin 47, thin
  130); boundaries no input reaches or that agree (scale 23 ×2 at exactly ±1e9, write
  66 ×2/67/71, resolve 335/541, log 100, metrics 41 NUL, utc 58, utc 96 ×2 step never 0 or
  ∞); rounding corrected by the next line (linear 27, linear 56 `inc <= 0`, inc ≠ 0); the
  `bars` last key `n + 1`/`n - 0` (an unshown band key; same order and layout); utc 213
  bisect `<` (d3's neighbour ratio picks the same interval at exact equality).
- Left (1): `format.ts:211` uses one y tick instead of the domain for the label-width
  estimate when only one tick exists; it can only change the compact/plain choice for a
  single-tick axis, which the degrade rule then hides (labels under two are dropped).

### Dynamic checks (step 4)
No sanitizers apply (TypeScript; no native code or threads; nothing persists).
`PLOTINK_LONG=1 bun test` at 7498e64, capped 6 GB: 308 pass, 0 fail in 1,081 s
(V1 d3 1,000,000 cases per target, V2 Plot 20,000, V4 layout 50,000, V5 raster 500
series, thinning and preset generators at their long budgets).

### Hunt 1 (step 5): CONTRACTS, INPUTS, FAILURE-PATHS
No concurrency lens: nothing runs in parallel. Every reproduction was re-run
(`.prof/harden/verify/`); all held. Fixed, most severe first:
- monotone-x threw an internal error on a sub-normal pixel gap: a tangent overflowed to
  ±Infinity (`curve.ts` slope2). 1d64944; every curve × gap position × mark test.
- lineChart/multiLineChart threw on a last x the line coerces or reads as missing ("",
  "3", true), and a Date last in a number series turned x to utc: `lastPresent` re-read
  raw rows. 4ac13b1; the dot now reads the line's channels; mixed-type generator.
- Hostile options reached the engine (null options, non-string styles, sparse metrics/
  domain/ticks/marks skipped by `every`/`forEach`, a non-array domain, a Symbol type) as
  raw or internal errors; finite but huge width/height/ticks/font size/r hung the process
  (1e8 width: ~1 s; 1e10: out of memory) or threw internal. d7761f7; sizes (0, 1e6], tick
  counts [0, 1e4]; `contract.test.ts` fuzzes every option of every mark and of plot.
- The default description printed epoch ms for numbers on a utc x: it chose by channel
  kind, not scale. 69edea1.
- I9: a channel with no defined value bound its scale with an empty extent, so a drawable
  rule beside it rendered "". bbe2d79.
- `standalone` matched `width=`/`xmlns=` inside another attribute's value. e1f0672.
- Date labels used the locale's default calendar on Gregorian ticks (fa-IR: 1399 on the
  2021 tick). 0e58aeb; `calendar: "gregory"` (th-TH now prints 2020, not 2563).
- `responsive` drawability error named only one-shot iterables; data ~1e6 widths outside
  an explicit domain (the M5 plan's specified throw) raises it too. 9cd7929, message only.

Accepted, recorded: R1, data spanning > ~1.8e308 renders "" (span overflows; d3 draws NaN
ticks). Fixing means a d3-deviating scale for no real data; fails safe; README and I9 say so.
Passed on to later passes: formatter cache FIFO (optimize), channel accessor called twice
on the first ordinal row (cleanup), explicit band x with no channel and a drawable ruleY
returns "" (contrived; cleanup).

### Hunt 2 (step 7): the same three lenses, fresh hunters
All reproductions re-run (`.prof/harden/verify/h2*.ts`); all held. Fixed:
- A data value whose conversion throws (Temporal, null-prototype object) escaped as a raw
  TypeError from `toNumber`. 5a11b19; data-side hostile test over every mark and preset.
- `plot` ignored options of the wrong kind (`y: "log"`, `font: 14`, `margin: 20`,
  `locale: 5`, `description: true`). ab6bed8; the contract test now requires a throw.
- A number past ±8.64e15 on a utc x squashed the series and lost the axis (Plot reads it as
  missing); a utc domain past the range printed NaN labels; explicit ticks on an
  overflowing span threw internal. f93038b; pairwise extreme-option and utc range tests.
- Two regressions of f93038b (contracts hunter): an inert time mark made the scale utc and
  dropped a number line (I9), 79fd74a, metamorphic inert-mark test; multiLineChart kept
  dots and description values for series the utc scale did not draw, 6864fe9, property
  test lines = dots = described series over mixed Date/number series.
- Band axes and explicit tick arrays over thousands of keys lost every label (20-round cap
  sized for counts near 10). 5a57d0d; same k sequence, no cap for every-k-th thinning.
- Second and millisecond labels padded ASCII digits under Intl's native ones (fa-IR).
  859cec1; native-digit test over every interval. The ISO fallback and signed early years
  stay isoformat's ASCII, as Plot writes them (recorded, not fixed).
- `bars` decided the zero rule from raw values; barY coerces "-3" and -3n. 9b1e806.
- `font.metrics` copied the whole widths array before refusing it. 3c2be28.

Passed on: formatter cache keyed by requested tag, not resolved locale (optimize; bounded);
band/array thinning re-formats per round and could start at ceil(n / hint) (optimize);
`ruleY(["3"])` throws (ordinal y, specified) while other y channels read strings as numbers
(architecture); a description function returning nullish writes "undefined" (cleanup);
`lineChart` at heights 43–71 names `y.inset`, an option the caller cannot set (specified by
the M3 2-line formula); thinning from 3 labels jumps to 1, never trying 2 (M2 formula).

### Finish
Gate at 859cec1: check, oxlint, 334 tests pass; size 18,350 B gzip (ceiling ratcheted
17,664 → 18,368 per D-M4-5, perf log); every bench target met (load 1.6, another session
busy: presets ~10% above their M5 numbers, re-measured idle in the full optimize pass).
Not claimed hardened in full: the second hunt confirmed bugs (all fixed), and the rule
allows no third; mutation survivors are all explained (above); no sanitizers apply.
