# Performance log

## Environment
Linux 7.3 (Arch), 24 cores, 62 GB (55 GB available), idle load ≈ 0.4; Bun 1.4.5 (JSC).
Source runs as shipped (TS through Bun). `/tmp` is tmpfs: profiles go to `.prof/` (ignored).
Memory caps: `systemd-run --user --scope -p MemoryMax=8G -p MemorySwapMax=0` for scaling runs.

## Workloads (scripts/bench.ts: median after warm-up; scripts/size.ts)
- typical: 365 points at 720×260 (the first consumer's daily year), the common server render.
- large: 100k points at 720×260, the brief's upper bound (thinned since M4).
- typical utc (M2): 365 Date rows via `line` at 720×260, the first consumer's daily year with real dates;
  target < 1 ms. utc 15-year daily (M2): 5,475 Date rows at 800×320, recorded only (M4's
  thinning compares against it; year-only axis, so it pays the step-4 re-resolve).
Noise: large varies ±15% run to run (14–19 ms medians across invocations); A/B comparisons
use interleaved runs of 150 iterations and compare p25/p50.

| Date | Milestone | Size (gzip) | Typical 365 pts | Large 100k pts | Notes |
|---|---|---|---|---|---|
| 2026-12-07 | M1 baseline | 4,662 B | 0.089 ms | 13.1–19.2 ms | budgets: 12 KB, <2 ms, <20 ms |
| 2026-12-07 | M1 after guard | 4,622 B | 0.070–0.086 ms | p50 10.9–12.1 ms (A/B) | extent index loop |
| 2026-12-07 | M2 CP7 | 8,486 B | 0.089–0.101 ms | 13.4–13.5 ms | utc 365: 0.113–0.115 ms; utc 15y 800×320: 1.00–1.09 ms (720×260, 5,479 rows: 0.97–0.98) (load 0.4) |
| 2026-12-07 | M3 CP1–4 | 10,951 B | (not re-run) | (not re-run) | size only (R2); curves +~1.1 KB, log +~0.7 KB, areaY/defs +~0.6 KB; benches at CP7 |
| 2026-12-07 | M3 CP5 | 12,592 B | (not re-run) | (not re-run) | size only (R2): +1,641 B; band scale, barY, band axes and D19 in resolve |
| 2026-12-07 | M3 CP6 | 13,557 B | (not re-run) | (not re-run) | size only (R2): +965 B; dot, ruleX/Y, stretch, inset |
| 2026-12-07 | M3 CP7 | 13,869 B | 0.095–0.103 ms | 14.1–15.7 ms (after b5446d1; M2 worktree 13.0–15.4 interleaved) | utc 365 0.118; utc 15y 0.945; sparkline stretch 0.055 ms (target < 0.1); 500 bars 1.163 ms (load 0.8) |
| 2026-12-07 | M3 CP7 review | 13,879 B | 0.095–0.106 ms | 13.3–19.9 ms | band chart 0.622 ms (< 2); multi-line 3 × 1825 2.017 ms (target < 2: missed, see M3 work) (load 0.1–0.5) |
| 2026-12-07 | M4 CP2 | 14,510 B | 0.079 ms (utc 365 0.083) | 3.44 ms (32.6 KB out; M3 13.3–19.9 ms) | thinning in line/area: utc 15y 0.395 ms (was 0.945); multi-line 3 × 1825 1.536 ms (target < 2: met); band 0.471; bars 0.668; sparkline 0.040 (load ~0.5) |
| 2026-12-07 | M4 CP3 | 14,510 B (ceiling 14,528, D-M4-5) | 0.075 ms (utc 365 0.096) | 3.02 ms warm; fresh process p50 17.9, p90 18.8 ms (21 runs) | adversarial 100k: NaN 2nd 3.1 (""), NaN 3rd 17.7 (876 KB out: O(n) by design), descending 3.7, constant 2.9, 1e15 3.0, 1e308 2.9; bars 0.68; multi-line 1.01; band 0.52; sparkline 0.043 (load 1.0–1.4) |

## M1 guard
- Scaling (100k → 800k): 11.5, 26.5, 48.3, 85.2, 82.3 ms at 50k–800k: linear (≤ 265 ns/pt).
- CPU profile, large: `num` 49% (coordinate → string, the path itself), iterator helpers
  ≈ 29% (`for…of` over Float64Array in `extent`), `linearPath` 12%, `project` 5%.
- Kept: `src/plot/resolve.ts` `extent()` index loop. Microbench: for…of over a typed array
  1.04 ms vs index 0.06 ms per 100k; end to end, interleaved A/B ×3: p50 14.7/14.8/15.6 →
  12.1/11.4/10.9 ms.
- Rejected: none.
- Inconclusive (corrected after the audit): `Float64Array.from(values, fn)` vs a hand index
  loop for lineY materialization. `.prof/mat.ts` here (load 0.7–1.0, three runs): from
  0.43–0.44 ms, loop 1.00–1.03 ms; the auditor (load 1.7, both orders, null-holed and
  bench-shaped data): from 0.42–0.67 ms, loop 0.10–0.11 ms. The microbench depends on the
  harness (JIT warm-up of the shared `toNumber`), so it decides nothing. `from` is 7–10% of
  samples, below the noise end to end. Deferred: settle with an interleaved end-to-end A/B.
- Cache check: the `Intl.NumberFormat` cache fronts formatter construction (ICU setup, slow);
  kept per architecture §Concurrency, bounded at 64.

## Deferred to full pass
- lineY materialization: Array.isArray fast path vs `Float64Array.from` (see above;
  audit O1, ≤ 5% large, ≤ 6% typical).
- `num` dominates typical too (67.7%), which is never thinned: measure on typical, not
  only large (audit O2).
- Double projection (resolve, then render): kept in M4 (D-M4-6: reuse changes
  `RenderContext`); the full pass decides with a profile (audit O3: 4.6% of large samples).
- Done: fresh-process large p50/p90 (M4 CP3 row); `num` integer hundredths (kept, M3 guard).

## Kept
- `src/plot/resolve.ts` `extent()`: index loop over channel values (M1 guard, ~20% large).

## M2 guard
- Environment: Bun 1.4.5, Linux, load 0.4–0.5; scripts as in the bench (`.prof/m2.ts` for
  4 s steady-state loops, `.prof/top.ts` for self time, `.prof/scale.ts`, `.prof/alloc.ts`).
- Regression gate: typical steady state 0.062 ms (M1 0.070–0.086); the bench's 0.086–0.101
  medians are its 200-run sample. Large 13.4–14.1 ms, inside M1's 13.1–19.2 range.
- CPU self time: typical `num` 62%, `Float64Array.from` 8%, Intl `format` 4%, fitting
  (`xOk`, `anchors`) < 3%. typical utc `num` 41%, Intl `format` 9%, `toNumber` 6% +
  `toPrimitive` 5% (Date → number), `clip` 3%. 15-year `num` 56%, Date coercion 16%,
  `project` 4.6%. No frame outside the path writer over 20%.
- Scaling (utc rows, 800×320): 5,475 → 43,800 rows: 1.05, 2.23, 4.70, 9.56 ms (191–218
  ns/pt), linear.
- Allocation substitute (no Bun allocation profiler): 25 KiB retained after 20k typical utc
  renders; the formatter cache is bounded (64).
- Regression vs M1 (auditor, interleaved A/B): typical +5% steady state (≈2.5 µs), the
  planned label work (Intl format 4%, fitting 3%); large within noise.
- Kept: `toNumber` returns `getTime()` for Dates (`src/marks/channel.ts`). Evidence:
  `Symbol.toPrimitive` + `toNumber` + `valueOf` ≈ 18% of 15-year; microbench 250 → 28 µs
  per 5,475 rows. Bench: 15-year 1.00–1.09 → 0.78 ms, typical utc 0.113 → 0.099 ms;
  output bytes identical. Rejected: none.
- Deferred to full pass: step 4 re-runs `attempt` (drawability projection, ~6% of
  15-year); formatter cache key `JSON.stringify` per format call (~4.6% of typical utc:
  look up once per labels call); `rows()` copies arrays (`Array.from`, < 1%).

## M3 size breakdown (R2: past 11.5 KB before M4)
Each module minified alone (imports external) and gzipped, after CP6. Standalone sizes do
not add up to the bundle (one gzip window shares strings), but they rank the weight:
resolve 4,649 · utc 1,232 · curve 1,005 · format 978 · time-format 911 · plot 895 ·
dot 878 · area 858 · channel 847 · mark 775 · linear 758 · bar 728 · axes 673 · line 654 ·
log 645 · rule 622 · metrics 486 · write 390 · band 389 · defs 284 · line-y 240 ·
errors 227 · index 208 · scale 77. M4 decides (architecture R2: formatter tables first,
then ask the user before cutting behaviour).

## M3 work (before the guard)
- Regression found at CP7: large 100k lineY 20.3–22.1 ms vs the M2 worktree 12.4–14.9 ms
  (interleaved). Profile: CP1's emitter `lineTo` 25.7% of samples vs M2's `linearPath`
  16.6%; `num` 49–59% in both. Kept b5446d1: a curveLinear fast path in `linePath` (local
  string). After: 13.7–19.1 ms (median 15.7) vs M2 13.0–15.4 (median 13.9) in 30-run
  medians. Corrected by the M3 guard audit (200-run samples): p25 matches M2 (10.6–10.8)
  but p50 14.4–17.3 vs 11.3–11.7 and p90 40–46 vs 23–29 ms: not inside the noise. The tail
  is open (see M3 guard, deferred).
- multi-line (3 × 1825, monotone-x) 2.017–2.33 ms against its < 2 ms target: `num` 81.7%
  of samples (six coordinates per bezier point). Candidate for the guard: integer
  hundredths formatting, 15% faster on `num` in a 1M-value microbench with identical
  output (falls back to `String` past 2^53).

## M3 guard
- Environment: Bun 1.4.5, Linux, 1-min load 0.4–0.6 at idle; one job at a time; A/B
  interleaved against a HEAD worktree (`.prof/ab3.ts`), medians of 400 / 2000 / 30 runs.
- Regression gate (bench after cleanup, load 0.6): typical 0.090, utc 0.104, utc 15y
  0.828, large 14.9 ms (M2 13.4–14.1: inside noise after b5446d1), all within thresholds.
- New workloads: sparkline 0.055 (< 0.1), band chart 0.655 (< 2), bars 1.174 (no target),
  multi-line 1.99–2.33 ms (< 2: missed). multi-line profile: `num` 81.7% of samples.
- Kept: `num` formats integer hundredths (`src/svg/write.ts`). Evidence: `num` 81.7% of
  multi-line, 49–59% of large. A/B ×4: multi-line 1.97–2.01 → 1.27–1.42 ms (−35%),
  typical 0.061–0.063 → 0.040–0.047 ms (−32%), large noisy (16–19 → 8–19). Output
  identical: `test/num.test.ts` checks it against String(Math.round(v·100)/100) on 200k
  values across 18 magnitudes; at 2^53 instead of 1e15 it differed (caught by the test).
- Audit (GUARD, perf-auditor): both kept changes confirmed (num −35–40% multi-line, −33%
  typical); scaling linear on every workload (bars O(k log k), as planned); layouts match
  the plan. Two opportunities taken:
- Kept: band labels of string and number keys are formatted once per `fit`
  (`src/plot/resolve.ts`). Evidence: label formatting ~73% of bars samples, 1,225 Intl
  `format` calls per 500-key render (2.45× the keys: every thinning round reformatted).
  A/B ×3: 500 bars p50 1.034–1.043 → 0.593–0.603 ms (−42%). Output byte-identical at
  1–4,000 keys, three key kinds, four widths, with and without a tick count.
- Kept: the def-id hash runs over the SVG and its size tail in turn (`src/plot.ts`), not a
  concatenated copy. Evidence: `fnv1a` 24–25% plus the copy's flattening in band chart and
  sparkline. A/B ×3: sparkline p25 0.0393–0.0401 → 0.0319–0.0326 ms (−19%), band chart
  0.336–0.341 → 0.270–0.283 ms (−19%); output hashes identical.
- Rejected: none. Deferred to full pass / M4:
  - Large 100k tail: p90 35–47 ms at every M3 revision vs M2 23–29 (200-run samples);
    p50 overlaps M2 only because `num` got faster. 5af023e roughly doubles objects per
    path render (592k vs 310k per 100k points: the template's intermediate strings); a
    100-entry fraction-string table would cut that. Measure M4's large workload with
    fresh-process p50/p90 (audit O4, M1).
  - `Float64Array.from` in lineY (12.9% large, 9% typical); formatter cache keyed by
    `JSON.stringify` per label (8% of bars); `num` remains the main cost everywhere
    (42–62%), the path text itself; monotone's 6-coordinate template (16.7% of multi).

## M4 size decision (D-M4-5)
The bundle is 14,510 B gzip after thinning, against the brief's 12,288 B. String literals
are ~2.7 KB of it, mostly the SVG markup the output needs. Module costs (each minified and
gzipped alone, so they overlap on shared helpers): resolve 4.8 KB, utc 1.2, format 1.2,
curve 1.1, plot 1.0, area 0.9, time-format 0.9, dot 0.9, channel 0.9, mark 0.8, linear
0.8, bar 0.7, line 0.7, axes 0.7, log 0.6, rule 0.6, thin 0.5. No behaviour-preserving
reduction commits were made. Measured on the minified bundle in review: `Number.NaN` →
`NaN` saves 9 B; `Number.isFinite` → `isFinite` 7 B (and coerces, so not
behaviour-preserving); dropping all error-message text 25 B (changes behaviour). The
next ceiling step down (14,464) needs 47 B, so the ceiling is 14,528 B (next 64 B), and
what to cut is the user's call (R2): candidates are the curves (~1.1 KB), log scales (~0.7 KB) and the
UTC time formats (~2 KB together).
- M4 guard: the one-edge thinning loop the plan's §Data layout requires adds 160 B
  (14,515 → 14,675 B). Folding its copies into a helper grew gzip to 14,688 (repetition
  compresses), so it stays; ceiling 14,528 → 14,720 B (next 64 B).
- M5 CP1 (D-M5-6): the figure layer (`responsive`, `stylesheet`, `standalone`) adds
  1,494 B (14,695 → 16,189 B); ceiling 16,192 B.
- M5 CP1 review: sparse-array size checks and a quote-aware root-tag scan in
  `standalone` add 51 B (16,240 B); ceiling 16,256 B.
- M5 CP2: the default description (first drawn series, projected-defined points, index
  x flag, tick-less precision) adds 289 B (16,529 B); ceiling 16,576 B.
- M5 CP2 review: compact range on domain ends without ticks, +5 B (16,534 B).
- M5 CP3: presets (`lineChart`, `multiLineChart`, `sparkline`, `bars`, option checks that
  name the preset) add 1,177 B (17,711 B; +3,467 B minified); ceiling 17,728 B. The
  option-check table is a cleanup candidate.
- M5 CP3 review: toNumber in lastPresent, per-preset field tables, +27 B (17,738 B);
  ceiling 17,792 B.
- M5 CP4 bench (load 0.8): preset lineChart 0.555 ms (< 2), responsive(lineChart) 1.406
  ms (< 3), sparkline 0.064 ms (< 0.1), bars 0.051 ms (< 0.1), multiLineChart 1.040 ms
  (< 2). Earlier workloads unchanged within noise (large 100k 4.27 ms).
- M5 cleanup: −75 B (17,663 B); ceiling lowered to 17,664 B to keep the saving.
- Harden (final pass): the fixes for two bug hunts add 687 B (17,663 → 18,350 B): option
  type and range checks (object options, bounded sizes and tick counts, hole-safe
  validators, string styles), the utc Date-range rule in extent/projection/presets, the
  hostile-data catch in `toNumber`, Gregorian and localized time digits, `standalone`
  attribute parsing, uncapped band thinning. Ceiling 17,664 → 18,368 B (next 64 B); the
  full cleanup pass may lower it.

## M4 guard
- Environment: Bun 1.4.5, Linux, 24 cores; 1-min load 0.9–2.4 (another session's jobs);
  every run capped (`systemd-run … MemoryMax=3–4G MemorySwapMax=0`, `timeout`).
- Regression gate: the gate's `bench --check` after cleanup (typical 0.075, utc 0.096,
  large 3.37, multi-line 1.28, band 0.52, bars 0.68, sparkline 0.043 ms): every earlier
  workload at or below its M3 row.
- Profiles (`.prof/guard4/wl.ts`, `bun --cpu-prof`, self time):
  - large 100k: `thin` 25%, `project` 24%, `Array.from` in lineY 25% (the deferred
    materialization item), extent 7%, `num` 3%. Planned work; nothing unexplained > 20%.
  - descending `line` 100k: `thin` 24%, `project` 23%, `rows`/channels 34% (copying rows).
  - NaN every 3rd: `num` 47%, `linearPath` 16%: output O(n) by design (876 KB).
  - utc 15-year: `num` 19%, `clip` 10%, `thin` 9%: flat.
- Memory: NaN every 3rd over 200 renders: RSS 140–153 MB, heap 19–54 MB, 52 MB after GC
  (no growth). `--cpu-prof` with 300 renders of it exceeded 4 GB (the profiler's samples,
  not the library; profile it with ≤ 40 renders).
- Scaling (p50 ms at 100k/200k/400k/800k): large 4.2/6.3/12.5/23.4; descending
  4.1/7.1/12.1/25.4; NaN every 3rd 21/46/91/183 (load 2.4). Linear everywhere.
- Changes (after the GUARD audit's B1: the plan's §Data layout asks lines not to pay the
  generic edge list per point, and the guard above had not checked it):
- Kept: `thin` takes a one-edge loop with its state in locals and no closures; the
  generic loop (two-edge areas) flushes on a sentinel at i = n with no closures
  (`src/engine/thin.ts`). Evidence: `thin` 23–25% of large and descending; closures ~0.35
  ms and the edge list ~0.25 ms per 100k (audit). A/B `thin` alone ×3 (load 3.1, output
  identical): ascending 0.97 → 0.43 ms, NaN every 3rd 1.47 → 0.45, two edges 1.27 → 0.86.
  End to end ×3 interleaved, 300 renders (load 3.2, output identical): large 3.21–3.42 →
  2.54–2.72 ms (−21%), descending 3.56–3.85 → 2.94–3.08 (−18%), band 4.89–5.31 →
  4.72–4.94 (−2 to −11%). Mutants per clause on both loops killed (13); `end - start < 1`
  survives as equivalent (a two-point run keeps the same points through the sort).
- Added workloads (audit O1): `areaY` 100k one edge (3.8 ms, bound 8 per run) and y1/y2
  (6.8 ms, bound 12 per run), target < 30 ms, so area thinning is timed and checked.
- Deferred to full pass (audit): double projection ~23% of large (O2, D-M4-6); channel
  materialization 25–34% (O3). Fresh-process large measured 19.7–20.2 ms p50 at load
  2.6–2.9 before the change (18.7–19.2 with it, audit).

## M5 guard
- Scope milestone-4..HEAD: presets, figure, default description. Machine: load 1.0–1.2.
- Regression gate: gate `bench --check` green; every target met. Interleaved A/B against
  `milestone-4` (5 × medians): unlabelled large 100k 3.05–3.63 → 2.92–3.35 ms (no
  regression; the gate's 4.27 ms was load); typical utc 0.06–0.08 → 0.07–0.09.
- New workloads: preset lineChart 0.50, responsive(lineChart) 1.39, sparkline 0.058, bars
  0.047, multiLineChart 1.01 ms. Presets add O(n) row building (`Array.from` once).
- Profile (400 × responsive(lineChart) + multiLineChart): `num` 44%, `fnv1a` 18.6% (D5 hash
  over the whole SVG, only for charts with defs: lineChart's fade and glow, × 3 sizes in a
  figure), projection 3%, curve writing ~7%. Explained by the plan; nothing over 20%
  unexplained.
- Deferred to full pass:
  - The default description re-projects the first series (labelled large 100k 3.3 → 4.1
    ms, +0.9 ms, A/B above): the same double projection as D-M4-6; share the render's
    projection or compute definedness once.
  - `fnv1a` 18.6% of a responsive lineChart: hashing every UTF-16 unit of ~43 KB × 3.
- No code changed in guard; no audit (guard changed nothing).

## Guard: milestone 6
No library code changed (src identical to `milestone-5`) and no workload added: regression
gate only. `bun run gate` at load 0.57: every workload within target and within noise of
M5 (lineChart 0.529 ms, responsive 1.495 ms, 100k line 3.46 ms, NaN-every-3rd 12.19 ms);
size 17,663 B gzip (ceiling 17,664).

## Full pass (final)
Environment as above; load 1.3–1.8 during the pass (another session busy; 24 cores, the
benches use one). Workloads: `scripts/bench.ts` plus `.prof/opt/wl.ts` for profiles
(resp = responsive(lineChart) 365 Date rows; lc = lineChart; multi = 3 × 1825;
utc = typical utc; large = 100k). A/B: `.prof/opt/ab.ts`, a HEAD worktree against the
working tree, 6 interleaved processes × 300 runs each, compared on the median of p50s.
Noise threshold 5% (p50 spread between processes reaches ±10% on resp and multi).

Baseline profiles (`bun --cpu-prof`, self time; p50 ms):
- resp 1.48: `num` 31.5%, `fnv1a` 27.6%, placeholder regex 3.3%, monotone segment 6%.
- lc 0.54: `num` 27.1%, `fnv1a` 23.9%, placeholder regex 4.6%, DateTimeFormat 3.2%.
- multi 1.19: `num` 52.9%, `bezierCurveTo` 10.5%, segment 5.8%, project 3%.
- utc 0.091: `num` 19.6%, DateTimeFormat 16.1%, positionChannel 7.1%.
- large 3.29: `Float64Array.from` (lineY) 30.6%, project 26.7%, thin 13.5%, extent 11.3%.

Changes:
- Kept: `num` writes the fraction from a 100-entry string table (the M3 deferred idea),
  one branch per sign, no template of a ternary. Micro: 50 → 25 ns per coordinate; 0
  differences over 3 million random coordinates (num oracle in the suite too). A/B B/A:
  resp 0.679, multi 0.731, lc 0.825, utc 0.857, large 0.872.
- Rejected: `fnv1a` with the xor folded into one `Math.imul` and indexed parts: −4% of the
  hash (~1.1 ns per UTF-16 unit, the scalar limit), under the threshold. The profile's
  share includes flattening the concatenated SVG, which the id `replace` needs anyway.
  Only hashing less (an id contract change, D5) would cut it: recorded, not taken.
- Kept: `lineY` materializes an array with an index loop (`Float64Array.from`'s iterator
  and callback were 30.6% of large; the M2/M4 deferred item). Other iterables keep `from`.
  A/B against 9e39eb3: large 0.851 (utc, which does not use lineY, read 0.895: the utc
  noise is ~10%, so utc changes need wider margins).
- Re-profile after both (p50 ms): resp 1.20, lc 0.44, multi 0.84, utc 0.11, large 2.80.
  `fnv1a` reads 29–33% of resp/lc, but stubbing it to a constant gains only 0.901 (resp)
  and 0.942 (lc) in A/B: the sampler over-attributes it (likely the flatten and GC around
  it). Inherent to the D5 id contract; no change.
- Rejected: the per-tick `dateFormat` cache key computed once per time format (the M5
  deferred item; `JSON.stringify` 4.4% of utc): A/B 10 rounds utc 0.960, lc 0.993, under
  the threshold.
- Kept: resolve's drawability check projects a chunk of 256 at a time into reused buffers
  and stops at the first run (was: every point of every channel into fresh arrays, then
  `hasRun`). The deferred double projection (D-M4-6) without touching `RenderContext`: a
  drawable series now pays for its first points; an undrawable one pays as before. A/B
  against f493d47: large 0.783, multi 0.928 (utc 1.021, noise). A chunk-boundary test
  goes red when the run is reset per chunk.
- New workload (hunt 2 made band and explicit-array axes thin from every value):
  `.prof/opt/band.ts`, barY over n daily Date keys and a line with n explicit Date ticks
  at 720×260. Before: band time 365 1.26 ms, 2,000 7.3, 10,000 35.7; explicit ticks
  10,000 70.2 ms (past the 30 ms adversarial target). Profile (band 2,000): Intl `format`
  33%, `JSON.stringify` 12.5%, `cached` 9.5%, `dateFormat` 4%.
- Kept: the time formatter cache key once per format (the change rejected above on
  typical utc pays here): band 10,000 35.7 → 31.1 ms, explicit 70 → 50 ms.
- Kept: `fit` skips formatting a thinning round that cannot pass: `xOk` needs F/2 between
  neighbouring non-empty labels anchored in [lo, hi], so n labels that cannot be ""
  (no tickFormat, no string keys, not log) need (n − 1) F/2 ≤ hi − lo. The k sequence
  depends only on counts, so later rounds are unchanged. 0 differences against HEAD over
  2,500 random band/explicit-tick charts (`.prof/opt/eq.ts`: kinds, sizes, fonts,
  locales, padding). Band time 365 1.21 → 0.67 ms, 2,000 5.9 → 1.2, 10,000 31 → 4.4;
  explicit 10,000 50 → 4.7 ms.
- Rejected: the default description projecting in reused 256-point chunks (the M5
  deferred re-projection; a label costs +0.5–0.7 ms on large 100k): A/B 8 rounds 0.922,
  under the 2× threshold a chunk loop must earn. The scan itself is inherent (first, last,
  min and max over defined points need every projection).

### Audit 1 (perf-auditor, FULL): FINDINGS
- B1 (method): p50 alone hid allocation and GC (JSC GC ~0.8–0.9 ms per render on large and
  multi; multi's mean 0.97 vs p50 0.66). `.prof/opt/wl.ts` and `ab.ts` now report the mean
  and process CPU per render (all threads, GC helpers included) beside p50; workloads
  `desc` (line, 100k rows, descending x) and `areaL` (areaY, 100k rows) added.
- Kept (O2): `rows()` reads a plain array in place instead of `Array.from` (24% of desc
  and areaY 100k; the M2 "< 1%" was measured on 365 rows). Subclasses and other iterables
  are still copied. Marks read rows only while being created, so only an accessor that
  mutates the array it reads could tell. A/B: desc p50 0.734 / mean 0.770 / CPU 0.812;
  areaL 0.697 / 0.762 / 0.798; multi 1.025 / 1.005 / 0.969 (unchanged).
- Kept (O1): path data written as ASCII bytes into one scratch buffer, decoded once per path
  (`curve.ts`: `put`, `point`, `room`, `end`): no string per coordinate, no rope node per
  `+=`. The auditor's prototype rewritten compactly (one digit loop, a reserve per write).
  Byte-identical: 0 differences over 120,045 line and area paths of every curve (449 MB of
  path text, magnitudes 1e-4–1e10, gaps, the 2^31-hundredths and −0 edges;
  `.prof/opt/eqpath.ts`); a suite test builds paths from the `num` reference. A/B against
  209c6cf, p50 / mean / CPU: multi 0.861 / 0.668 / 0.364, resp 0.750 / 0.734 / 0.737,
  lc 0.791 / 0.745 / 0.730, large 0.938 / 0.891 / 0.671, desc 0.997 / 0.962 / 0.749. Typical
  utc read 1.04–1.10 at 330 renders per process but equal at 3,000 (p50 0.049–0.051 ms
  both, CPU 0.12–0.13): the second formatter tiers up later; steady state is unchanged.
  Architecture §Concurrency model amended (the buffer is module state, never shared).
- Size: the full pass's kept changes add 591 B gzip (18,350 → 18,941 B): 255 B for the
  num table, chunked drawability, fit skip, cache key and in-place rows (the size check
  was not run after each; caught here), 336 B for the byte writer (compacted from 387).
  Ceiling 18,368 → 18,944 B (next 64 B), per D-M4-5; the trade (≈3% bytes for 25–64%
  less CPU on the presets) is listed for the user.
- Kept (O3): `exactDigits` counts a safe integer's digits without trailing zeros instead of
  searching `toPrecision` from 1 digit (Intl format 21%, toPrecision 17%, exactDigits 8%
  of 500 bars). 0 differences over 2 million integers; a suite oracle compares labels
  with the search written out. A/B (`wl.ts bars`, 500 number keys) p50 0.750 / mean 0.770
  / CPU 0.870. +51 B gzip: ceiling 18,944 → 19,008 B.
- Not taken: O4 (description projection, re-measured by the auditor at 7.8%) stays
  rejected: a chunk loop for under 10% on one labelled workload; O5 (placeholder replace,
  ≤ 5%) is under the threshold.

### Audit 2 (perf-auditor, FULL): FINDINGS
- B1 (workloads): no large Date-row or labelled large workload, so `clip` (21% of a 100k Date
  lineChart) and the description re-projection (26% of labelled 100k) were never profiled.
  Added to `scripts/bench.ts` and `wl.ts` (`lcL`, `largeL`): 8.29 and 2.26 ms at load 0.7.
- Kept (O3): a plain Date in a time channel is its time value, without `clip` (already
  TimeClipped; `Math.trunc` above int32 is slow in JSC). Subclasses are still clipped (a
  test with an overriding getTime went red without the guard). A/B p50 / mean / CPU:
  lcL 0.815 / 0.823 / 0.856; utc 0.980 / 0.954 / 0.902. +17 B: ceiling 19,008 → 19,072.
- Kept (O1): band string and number key labels are formatted on first use, by band index,
  not all up front into a Map (Intl format, stringify, cache and Map were ~37% of 500 bars;
  the hopeless skip leaves most of a long number axis unformatted). `eq.ts`: 0 differences
  over 2,500 charts. A/B against 4c64e01: bars 500 p50 0.658 / mean 0.701 / CPU 0.851;
  string band keys not slower (n=2000 1.39–1.43 → 1.18–1.21 ms, n=10k 8.42–8.54 → 7.96–8.07).
  Size unchanged (19,009 B).
- Rejected: `exactLabel`'s formatter key from the digit count instead of `JSON.stringify`:
  A/B (after the lazy labels) bars p50 0.920 / mean 0.903 / CPU 0.949, under the 10% bar for
  a new parameter.
- Rejected (O6): an index channel's extent as [0, n − 1] without a pass: large p50 0.910 and
  0.897 (two 8-round A/Bs), mean 0.894–0.910; under 10% for a special case in `extent`.
- Rejected (O5): reused scratch projection buffers in line and area: the auditor's own A/B
  p50 0.943–0.953, mean 0.912–0.917; under 10%, and it adds retained module state.
- Rejected (O4): materializing lineChart's shared x and y once: an accessor or getter would
  run once per row instead of twice, which callers can observe (behavior frozen).
- Rejected (O7): placeholder `split` (lc 0.961, resp 0.949), a digit-pair table in `put`, and
  `projectedRun`'s subarray: each ≤ 5%.
- For the user (O2): the default description from the render's own projection, measured by
  the auditor at largeL p50 0.766 / mean 0.826 (labelled 100k: −23%; ≤ 1% at 365 points).
  It needs a field on `RenderContext`, which is public through the exported `Mark.render`
  and specified exactly (architecture §Interfaces, D-M4-6): an interface change, not mine
  to make. Labelled 100k renders in 2.3 ms against the 20 ms large target.

### Audit 3 (perf-auditor, FULL, last): FINDINGS
- No blockers. Scaling linear or better everywhere; IPC 1.9–2.8, L1 misses 4–5.5%.
- Kept (O1): `lineChart` reads its data through `rows()` (a plain array in place) instead of
  its own `Array.from` copy (7.7% of lcL): shorter, −8 B. A/B against e956bd5 p50 / mean /
  CPU: lcL 0.921 / 0.891 / 0.878; lc 1.014 / 1.000 / 0.986 (noise).
- Kept (O2 + O3 as one idea): thinning tests "still in the run's column" as
  column ≤ x < column + 1 and stays in the run (floor once per run, not per point), and two
  edges take their own loop (`thinTwo`, state in locals) in place of the generic n-edge
  `thinEdges` and `move` (40% of a 100k y1/y2 area). Equal to floor(x) === column for
  defined x (|x| < 1e9; −0 included). Tests: thin reference and I8 (1 and 2 edges), raster
  V5, `eq.ts` 0 differences over 2,500 charts; mutations of both bounds go red. A/B against
  0ea1bd8: band2 (areaY y1/y2 100k) p50 0.891 / mean 0.887 / CPU 0.880; large 0.947 / 0.949
  / 0.960; areaL 0.958 / 0.950 / 0.964; lcL 0.976 / 0.975 / 0.964. thinTwo alone, without
  the run test: 0.914 (with a `copy` closure: 0.989). Size 19,001 → 19,040 B (ceiling holds).
- Rejected (O4): a digit-width term in the hopeless bound: bars 500 renders in 0.28 ms
  against 30, and the bound would have to hold for every locale's digits and custom
  metrics (medium risk for an adversarial workload far under target).
- End of the full pass: audit 3 was the last (of 3) and listed findings; all were taken or
  rejected above. Left: the description projection (for the user, audit 2 O2).
