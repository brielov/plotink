# Cleanup log

## milestone 1 (baseline 54df584)
- src lines: index 8, plot 67, engine/format 73, engine/linear 149, engine/metrics 45,
  engine/scale 24, marks/line-y 85, marks/mark 112, plot/axes 57, plot/resolve 282,
  svg/write 58 (total 960). Runtime deps 0; dev deps 13. tsc 0 errors, oxlint 0 warnings.
- Benchmarks: docs/perf-log.md M1 row.
- delete: test/smoke.test.ts (plot tests import the entry, so a load failure already fails).
- delete: unread `span ? NaN` branch in linearScale (constant is read only when span is 0).
- delete: `Scale` re-export from marks (grep: no importer); plan line amended.
- simplify: locale resolved once in resolve(); fallback test moved to plot level.
- simplify: lineY materializes with `Float64Array.from(values, toNumber)` (9 lines → 1).
  Bench large: 14.4–15.9 ms before, 14.6–14.9 ms after (noise ≈ 10%).
- polish: axes reuse their projection helper for the zero rule; `MARK` → `DELIMITER`.
- fix (not cleanup, behaviour aligned with conventions): RangeError for every bad number;
  error construction in src/errors.ts (3 users: resolve, mark, line-y).
- Deferred to full pass: merging x/y resolution in resolve() (M2 makes x diverge).
- Full gate after cleanup: green (82 tests, long budgets included).

## milestone 2 (baseline 0b0fb15)
- src lines (changed since milestone-1): engine/format 150, engine/linear 150, engine/metrics
  44, engine/time-format 123, engine/utc 244, index 10, marks/channel 98, marks/line-y 28,
  marks/line 86, plot/axes 53, plot/resolve 465; scripts/metrics 96. Runtime deps 0.
- tsc 0 errors, oxlint 0 warnings. Benchmarks: docs/perf-log.md M2 CP7 row.
- deduplicate: one TimeClip (`clip` exported from utc.ts) for intervals and time channels.
- deduplicate: time labels use utc's `at()` scratch Date; comma-expression arrows gone;
  stale "name," in the FORMATS comment; `TimeLabel` no longer exported (no importer).
- deduplicate: `bottomFor` serves layout and the options-only inner-size check; top and
  bottom both key on the y axis option (the `ey` difference was unreachable: every mark
  has a y channel); the x type cast happens once.
- simplify: `checkIterable` shared by `rows()` and `lineY` (messages unchanged);
  `numberChannel` returns `NumberChannel`, deleting a cast in `line`.
- simplify: labels are `readonly` end to end; `labelsFor` no longer copies them.
- rejected: merging the three `every(k)` step checks in utc.ts (d3 keeps them separate;
  the port stays line-for-line comparable with d3-time).
- delete / flatten: nothing found (every new export has an importer; ordinal codes/keys and
  band fields are planned M3 structure).
- For M3 (review D1): `yRoom` in resolve keys on the y axis option alone. A mark without a
  y channel (planned `ruleX`) would get F/2 top and bottom with no y labels; decide there
  whether `yRoom` should also require a bound y scale.
- Full gate after cleanup: green (short budgets).

## milestone 3 (baseline 529d086)
- src lines (changed since milestone-2): engine/band 67, engine/curve 259, engine/format 220,
  engine/log 103, index 19, marks/area 86, marks/bar 60, marks/channel 152, marks/defs 32,
  marks/dot 72, marks/line 60, marks/mark 160, marks/rule 54, plot 89, plot/axes 56,
  plot/resolve 742. Runtime deps 0.
- tsc 0 errors, oxlint 0 warnings; gate green (194 tests). Benchmarks: perf-log M3 CP7 rows.
- delete: `Band.starts` (no reader: `project` closes over the array; V1 reads `step`, kept);
  `ResolvedScale` export (no importer).
- flatten: curve.ts calls `num` directly (the `r` alias read like a radius); the kept
  linear fast path is unchanged (same function object).
- deduplicate: `index`/`identity` (Plot's shorthand, 3 copies each); `numericValues`
  replaces four ordinal-x stand-ins (lineMark's `undefined` branches go, NaN columns fail
  `hasRun` already); `ordinalFrom` takes a value's kind once (`keyOf` deleted; a mutant
  dropping the kind check fails bar and plot-gen tests).
- deduplicate: `Formatters` defined once in engine/format.ts, re-exported by resolve;
  `tickPositions` holds the band-centre rule for labels and grid.
- simplify: barY's group tag is written once, no `slice(0, -1)`.
- polish: `ordinalFrom`'s key map is `codeOf` (it shadowed `index`, review O1).
- polish: `checkStroke(style, kind)`: "fill on ruleY" instead of "fill on a line"
  (message change; tested).
- Bench after (load 0.6): typical 0.090, large 14.9, bars 1.174, multi-line 1.994 ms:
  within noise of the CP7 rows.
- Full gate after cleanup: green (short budgets).

## Milestone 4 (milestone mode) — baseline 93b0b1a
- Scope: src/engine/thin.ts 102, src/marks/area.ts 96, src/marks/line.ts 62,
  scripts/bench.ts 240, scripts/size.ts 24, gallery/fixtures.ts 350; tests: thin 130,
  thin-marks 210, oracles/raster 310, oracles/thin-reference 32.
- Runtime deps 0; bun check 0 errors; oxlint 0 warnings. Benchmarks: perf log M4 CP3 row.
- Hunt: tsc noUnused* and oxlint clean in scope; every new export has an importer.
- delete: V5 `pixels` zoom parameter (only 1× since the CP2 amendment), the no-op
  `raw.slice(0, 1e5)` (n ≤ 100,000), filler `expect(true)`; comment says red channel.
- dedupe: nothing (line/area plumbing is two copies with different edge sets).
- flatten: area render builds its edge list once: one `hasRun`, one `thinned`, no mutable
  pair. Broken once (band edge dropped): 3 tests red.
- simplify: nothing.
- polish: perf-log deferred items settled in M4; size.ts comment points to the perf log
  (it would rot at the next ratchet); multi-line bench workload uses `at()`.
- Not taken: `thinned` wrapper (the one home of D14's trigger); gallery mulberry32 vs test
  rng (fixture hashes depend on the stream; gallery must not import tests).
- Review (simplicity-auditor): CLEAN. Full gate after cleanup: green; size 14,515 B gzip
  (+5 B from the area flatten's spread; ceiling 14,528); large 3.37 ms, multi-line 1.28 ms.

## Milestone 5 (milestone mode) — baseline b8172b8
- Scope (milestone-4..HEAD): src/figure.ts 161, src/presets/options.ts 119,
  src/presets/line-chart.ts 120, src/presets/spark.ts 81, src/svg/hash.ts 14, src/plot.ts 122,
  src/engine/format.ts 231, src/marks/{channel 156, mark 162, dot 72, line-y 22},
  src/svg/write.ts 72; scripts/gallery.ts 129, scripts/bench.ts 316, gallery/scenarios.ts 134.
- Runtime deps 0; bun check 0 errors; oxlint 0 warnings; full suite 300 pass. Size
  17,738 B gzip (ceiling 17,792). Benchmarks: perf log M5 CP4 row.
- Hunt (simplicity-auditor): O1 presets' undefined-option ceremony, O2 standalone's two
  root checks, O3 gallery duplication; option-check table left as the compact shape.
- test: `<svgx …>` rejected (the space in the root regex had no test; passes on old code).
- deduplicate: standalone root check is one regex, one error (−21 B).
- flatten: presets pass undefined options through, `given()` deleted (−54 B); kept the
  explicit width/height over the prototype's `as unknown as` cast.
- deduplicate: gallery `pair(light, dark, stack?)`, series tokens as two constants,
  `sections()` once, `detail` private (output identical but token whitespace).
- simplify / polish: nothing further. Size 17,663 B gzip (from 17,738).

## Milestone 6 (milestone mode)
Scope: `git diff --name-only milestone-5..HEAD` touches docs only; the library's src,
tests and scripts are unchanged. Nothing to clean in the library; the consumer's side was cleaned in its own
repository.

## Full (final pass)
Baseline 06563ba: gate green (339 tests, bun check clean, oxlint 0 warnings, size 19,040 B
gzip, bench targets met). src 3,996 lines: resolve.ts 888, curve.ts 334, format.ts 251,
utc.ts 245, thin.ts 190, mark.ts 176, channel.ts 168, figure.ts 167, line-chart.ts 136,
linear.ts 152, the rest under 125. Runtime dependencies: 0.
- Dedupe: the TimeClip bound 8.64e15, written at five sites, is one `MAX_TIME` in engine/scale.ts (a leaf; utc.ts would make linear ↔ utc circular). Hot reads are per call (project's limit) or per non-Date value (clip). +3 B.
- Dedupe: D13's compact-range predicate, a loop in both numberLabels and valueFormatters, is one `compactRange(ticks, labels)` (the description follows the axis, so they change together). The 1e4 boundary had no test; added first (seen red on `> 1e4`).
- Dedupe: resolve's `ScaleType` is `Scale["type"]` instead of a second literal union (type-only).
- Flatten: `lastPresent` (one user, line-chart.ts) moved from presets/options.ts, "the pieces presets share", beside `inDateRange`, which reads the same channels with the same Date-range rule.
- Simplify: multiLineChart's description values are typed `number` (always `last.y`), so `f.y(Number(v))` is `f.y(v)`.
- Simplify: the utc inference for an untyped x (a Date domain or a time channel with a defined value) was written in `extent` and again in `resolve` (via `ex.time`). `resolve` now decides xType once with `timeBound` and passes `utc` to `extent`, which loses its inference block, `dateDomain` parameter and `time` result. The y call keeps today's rule (untyped y with a time channel drops values past the Date range); it had no test, so one was added first and seen red. -13 B.
- Polish: `unsupported()`'s comment said "an option a later milestone implements"; now what
  it is. valueFormatters names its stand-in labels before `compactRange` (review 1: the
  6-line call inside a ternary's condition hid `a || b ? c : d`). scripts/v9.ts writes
  files through `standalone(svg, "")` instead of adding xmlns by hand (stale "M5 will add
  it" comment); gallery/v9.html regenerated: it predated M5's description; resvg PASS.
- Review 1 (fd36abe..7ae223f): no blockers; its one opportunity is the polish above.
- Not done, for the user: D1 (a time channel on y: an error, or today's rule, now pinned
  by a test) and D2 ("is not supported yet" in public error text after the last milestone).
- Review 2 (7ae223f..73e7651): CLEAN; its wording nit on resolve's inference comment applied.
- Closing audit 1: CLEAN (tsc unused-code flags, oxlint, exports, dev deps, fixtures,
  leftovers all clear). Left by choice: two 7-line PRNG copies in gallery (dev-only),
  ruleX/ruleY and sparkline keep their own iterable message, per-file test helpers.
- Finish (08f0b41): gate green (340 tests, size 19,030 B ≤ 19,072, every bench target met:
  lineChart 0.41 ms, responsive 0.94, multiLineChart 0.76, large 1.89); PLOTINK_LONG=1
  suite 340 pass in 1,135 s. src 3,996 → 4,004 lines (+8: comments on timeBound and compactRange outweigh the removed copies); runtime dependencies 0; lint 0.
  Size ceiling kept at 19,072 B (the next 64 B above 19,030).
