# Milestone 4: Thinning and budgets

## Goal
Line and area paths over many points are thinned to O(inner width + gaps) before they
are written, with no visible difference (V5), and the gate enforces the budgets:
- `line`, `lineY` and `areaY` keep at most first, last, argmin and argmax per run of
  points in one 1-unit column (architecture §Data formats, D14, I8);
- the large (100k) and adversarial workloads meet their targets (architecture §Performance
  workloads), and scenario 6 (corrected) holds: for series whose gaps are coarser than a
  column, output is bounded by the width, not by n (a gap adds its break point and splits
  one run: up to 4 more points, 6 for an area between two edges);
- `bun run gate` fails when a speed target or the size ceiling is missed (I11).

## Scope
- **Builds:** `src/engine/thin.ts`; thinning in the line and area marks; I8 property test
  with an independent reference; V5 raster oracle (resvg); the adversarial workloads; a
  `--check` mode for `scripts/bench.ts` and an enforced `scripts/size.ts`, both in the
  gate; gallery fixtures for thinned series; README.
- **Does not build:** thinning for `barY`, `dot` or rules (bars are one per key: 500 bars
  is an adversarial workload, not a thinning case); presets, `responsive`, `standalone`
  (M5); the perf-log "Deferred to full pass" items, except where the guard's profile of
  this milestone's workloads makes them a mistake (/optimize guard rules).

## Current state
- M3, tagged `milestone-3`. `src/marks/line.ts` (`lineMark`, shared by `lineY`) and
  `src/marks/area.ts` project every channel in render, check `hasRun(…, 2, defined)`, and
  write `linePath` / `areaPath` (`src/engine/curve.ts`) over the full projected arrays.
  `RenderContext` gives the inner `width` and `height` (`src/marks/mark.ts`).
- `defined` (`src/engine/scale.ts`) is the one drawability predicate (finite, |v| < 1e9).
- `scripts/bench.ts` runs eight workloads and prints medians; `scripts/size.ts` prints
  the gzip size and says "enforced from M4". Size at `milestone-3`: 14,058 B gzip
  (measured; the perf log's last row is 13,879 B at CP7 review, and its M3 breakdown has
  resolve at 4,649 B standalone). No tables are left to shrink: the width table is packed
  (486 B) and number formatting is `Intl`.
- Budget status: the brief marks "12 KB" as [P] (proposed); only "as small and fast as
  possible" is [U]. Architecture line 23 reads as if both were [U]; the final report
  puts the reading to the user rather than retagging it.
- `@resvg/resvg-js` is a dev dependency (V9 spike).
- Lessons (M1–M3) that bind here: oracles take expectations from an independent source;
  generators vary order and repetition (ascending, descending, shuffled, repeated x);
  profile every new workload, not only large; budget-scaled tests take `LONG_TIMEOUT`;
  README examples type-check.

## Design

### Thinning (`src/engine/thin.ts`)
```ts
/**
 * Compacts px and every ys[j] in place to the points thinning keeps, in index order, and
 * returns their count m (the arrays' first m entries). Columns are floor(px) in viewBox
 * units. Undefined points are kept, collapsed to one per gap, so paths still break there.
 */
export function thin(px: Float64Array, ys: readonly Float64Array[]): number;
```
- **Trigger:** a mark thins when n > 2 × its plot's inner width (D14), after projection
  and before the path writer, and writes `subarray(0, m)` views. Below the trigger the
  output is byte-identical to M3's.
- **Rule (architecture §Thinning rule):** one streaming pass in index order. A run is a
  maximal sequence of consecutive defined points (every array `defined`) with the same
  `floor(px)`. From each run keep, deduplicated and in index order: first, last, and for
  each `ys[j]` its argmin and argmax (first occurrence on ties). Lines pass `[py]` (≤ 4
  points per run); a two-edge area passes `[top, bottom]` (≤ 6); a one-edge area passes
  `[top]`; its bottom is a constant, filled after thinning at length m and left out of
  render's `hasRun` (always defined).
- **In place is safe:** a run's kept indices k₁ < … < k_t satisfy k_i ≥ start + i − 1 ≥ w
  + i − 1, where w is the write position, so no write overtakes an unread point.
- **Unsorted x** forms short runs and reduces less; it never reorders or bridges a gap.
- **Gaps finer than a column** split runs, so output is O(width + gaps): NaN every 3rd
  point keeps every point. Plot's gap semantics win over the size bound; the README says so.
- **Points outside the frame** (an explicit x domain narrower than the data) still thin per
  column of their own position, so output follows the data's pixel span; documented, not
  clamped (clamping would change the visible geometry in the margins).
- **Stretch:** thins by viewBox units like any plot. A stretched chart displayed much
  wider than its `width` shows less detail; the README says to give `width` close to the
  display width (Risks).
- Drawability is unchanged: the mark checks `hasRun` before thinning, and thinning keeps
  every run's first and last point, so runs of ≥ 2 stay ≥ 2.

### Budgets in the gate (I11)
- `bun scripts/bench.ts --check` runs each workload with a target and exits 1 when its
  median misses the target in three consecutive attempts (a busy machine retries; a
  regression fails). It also checks each workload's output once: non-empty when the data
  is drawable (`""` for the NaN-every-2nd case), and for the thinning workloads (large,
  and the adversarial `lineY`/`line` ones; curved workloads count no vertices), with g the
  number of gaps (maximal undefined stretches), at most 4 × (⌈inner width⌉ + 1 + g)
  defined vertices per line (per edge for an area: m ≤ 6 × (⌈inner width⌉ + 1 + g)) plus
  g breaks, so a trigger that never
  fires fails the gate. The bound assumes x inside the frame (D-M4-7); a workload with an
  explicit narrower domain needs its own. Without `--check` it prints, as today. The gate runs it last.
- Targets (architecture table): sparkline < 0.1 ms; typical utc < 1 ms; multi-line < 2 ms;
  band chart < 2 ms; large < 20 ms; each adversarial workload < 30 ms. Workloads without
  a target stay recorded only.
- Adversarial workloads (100k each unless noted), each a drawn chart: `lineY` with NaN
  every 2nd point (renders `""`: no run of two); `lineY` with NaN every 3rd point (runs of
  two: the gappy path writer, O(n) output); `line` with descending x; a constant `lineY`;
  the bench series scaled to 1e15 and to 1e308 (values 1e308 × (0.5 + 0.4 sin), so the
  span stays finite); 500 bars.
- `scripts/size.ts` exits 1 when the gzip size exceeds the ceiling it states.
  - Ceiling: 12,288 B (brief [P]). Decision rule: after the size checkpoint's
    behaviour-preserving reductions, if the bundle is still over 12,288, the ceiling is
    set to the measured size rounded up to the next 64 B, so the gate stops any growth;
    the final report gives the user the size, the per-module costs and what cutting
    would remove (R2: no behaviour is cut without the user). The perf log records it.

### README
A "Large series" note: paths keep at most four points per run within a column of the
viewBox (six for an area between two edges), so output follows `width`, not the data's
length; each gap adds a break and splits a run (up to 4 more points, 6 for a two-edge
area), so data with gaps finer than a pixel stays O(n); points
outside an explicit domain still count; under `stretch`, set `width` near the displayed
width.

## Data layout
- Thinning works on the marks' projected `Float64Array`s in place: no index array, no
  per-point objects, O(1) state per run.
- Hot loop: one pass over n with `floor(px[i])`, a `defined` test per array and min/max
  tracking per array, then ≤ 6 writes per run. Lines (one edge) must not pay a per-point
  indirection for the generic edge list, and runs of ≤ 2 points copy straight through;
  the guard profile checks both.

## Invariants & verification
- **I8 (property test, `test/thin.test.ts`):** against a reference written in the test
  (group by run with `Math.floor` over plain arrays, collect first/last/argmin/argmax per
  edge, sort, dedupe; gaps collapsed), on generated series: ascending, descending,
  shuffled and repeated x; negative px (off-frame); gaps (NaN, ±Infinity, ≥ 1e9) at random, leading and trailing;
  constant and spiky values; one and two edges; n from 1 to 3 × width. Checks: kept points
  equal the reference exactly; index order preserved; no gap bridged; ≤ 4 kept defined
  points per run (≤ 6 for two edges). A second, dense generator (gap-free ascending x, n
  up to 20 × width) checks ≤ 4 (≤ 6) per column. Budgets: 500 gate, 50,000 long.
- **V5 (`test/oracles/raster.test.ts`):** resvg renders the path of the full points and
  of the thinned points (written by `linePath` / `areaPath`, black on white, stroke 1.75,
  fill for areas) at 1× and 2×, for every curve, on random walks, sine plus noise, spikes,
  gaps, descending and shuffled x; n from 2 × width + 1 to 20k (a few at 100k). Pass at
  1× (architecture thresholds, over all pixels as the spike calibrated them): ≤ 0.5%
  differ by > 16 levels and ≤ 0.1% by > 64, both paths under the same random fractional
  x translate (as `margin.left` is); 2× and the share of inked pixels are
  reported. "Drop argmin" on spike data must fail it. Budgets: 20 series
  gate, 500 long, split over tests so none nears `LONG_TIMEOUT`.
- **Mark wiring (`test/line-y.test.ts`, `test/area.test.ts`):** with n > 2 × ctx.width,
  the path of `lineY`, `line`, `areaY` with `y`, and `areaY` with `y1`/`y2` equals
  d3-shape's line or area over the points the I8 reference keeps; for the lineChart pair
  (one-edge area and line over the same data) the line's vertices are the area's top
  edge's.
- **Scenario 6 (`test/thin.test.ts`):** three lines over a fixed 15-year span at 800×320,
  sampled once a day (5,475) and four times a day (21,900), from the bench's `series()`
  and from a random walk: at both sizes each path has ≤ 4 × ⌈inner width⌉ + 1 vertices
  (the O(width) claim itself; no reference SVG, which `plot()` would thin).
- **Trigger:** under `stretch` (inner width = `width`, an integer), n = 2 × width renders
  byte-identically to the `milestone-3` output (golden written from that tag); at n + 1,
  with `line` data clustering ≥ 3 points (one interior, not an extreme) in a column, the
  path has fewer vertices than n. A `≥` trigger mutant must fail. Below the trigger, the gallery fixtures' output hashes match `milestone-3`.
- Every new test is seen to fail on a mutant (Python mutator), one per clause of the rule:
  drop argmin, drop argmax, drop last, bridge gaps, column = round or trunc instead of
  floor, trigger `≥` instead of `>`.

## Performance workloads
- Adds the adversarial set above and puts every target in the gate.
- Complexity: thinning O(n) time, O(1) extra memory; output O(width + gaps).
- Large is measured as fresh-process p50/p90 in the perf log (M1 audit O4, M3 guard).

## Decision Log
| # | Choice | Alternatives | Why | Status |
|---|---|---|---|---|
| D-M4-1 | Thin in place over the projected arrays, returning a count | An index array; a thinned copy | No allocation at 100k; the path writers take views | OPEN |
| D-M4-2 | Keep one undefined point per gap | Keep every undefined point; a separate break list | Paths break the same; each gap keeps exactly one undefined point (its run split is I8's) | OPEN |
| D-M4-3 | Only line and area marks thin | Bars, dots and rules too | Their marks are one per datum and few in every chart kind | OPEN |
| D-M4-4 | Speed gate: three attempts of the median before failing | One attempt; p25 | Noise on a shared desktop (perf log: ±15%) without hiding a regression | OPEN |
| D-M4-5 | Size ceiling = 12,288 B, or the measured size (next 64 B) when behaviour-preserving work cannot reach it | Fail the gate until the user decides; cut behaviour | R2: cutting behaviour is the user's call; a red gate blocks every later milestone | DONE: ceiling 14,528 B (measured 14,510; perf log) |
| D-M4-6 | Double projection (resolve, then render) stays in M4; the guard records its share | Pass resolve's columns to render now | Reuse changes `RenderContext`, an exact contract every mark uses: an architecture amendment for the full pass, with the profile | OPEN |
| D-M4-7 | Points outside the frame thin per their own column | Clamp to one column per side | Clamping would need the margins in `RenderContext` (an exact contract) to stay invisible; rare case | OPEN |

## Risks & mitigations
- **V5 fails on a curve** (monotone tangents change with neighbours): first check the
  failing pixels in the gallery; if real, keep 2 columns per unit for that curve (D14's
  alternative, R4) and record it.
- **Speed gate flaky under load:** D-M4-4's retries; a third failure is a real regression
  or a loaded machine, and the run is repeated once at idle before fixing anything.
- **Stretch at large display scale** shows thinned detail: documented; revisit with M5's
  sparkline preset sizes.
- **Size:** D-M4-5. Expected after thinning: ~14.4 KB; behaviour-preserving work is
  unlikely to recover 2 KB, so the ratchet and a report to the user are the probable
  outcome.
- **Gaps finer than a pixel** keep output O(n), against the brief's [U] "SVG size follows
  the chart's width": Plot's gap semantics kept (each sub-pixel segment still draws);
  the final report asks whether to merge runs per column instead (slight ink change).
- **Gallery sign-off:** the 15-year fixtures cross the trigger and change; the pending M2
  sign-off then reviews the thinned version.

## Checkpoints
1. **Thinning engine.** `src/engine/thin.ts`; `test/thin.test.ts` (I8 reference
   property, mutants). Accept: I8 passes at both budgets; mutants per clause fail; `thin`
   allocates nothing per point (no array grows in the loop, by reading the code).
2. **Marks thin; V5; scenario 6.** `line.ts`, `area.ts` call `thin` past the trigger;
   `test/oracles/raster.test.ts`; trigger golden; scenario 6 test; gallery fixtures
   (large series, gappy, descending, two-edge area, stretch); mark-wiring tests; README
   note. Accept: V5 passes at 1× (gate and long budgets); scenario 6 and the mark-wiring
   tests hold; the trigger golden and the gallery hashes below the trigger match
   `milestone-3`; gallery renders the fixtures; every bench workload is re-run and
   compared with the M3 CP7 row (multi-line and utc 15-year now thin).
3. **Budgets in the gate.** Adversarial workloads in `scripts/bench.ts`; `--check`;
   `scripts/size.ts` enforced; behaviour-preserving size reductions (each its own commit,
   output byte-identical on the gallery fixtures); `gate` runs both. Accept: every target
   met and every output check holds; size ≤ ceiling with D-M4-5 recorded; architecture
   I8 corrected; perf log has large fresh-process p50/p90 and the
   adversarial rows; `bun run gate` fails on a forced slow workload, on a forced trigger
   that never fires, and on a forced ceiling below the size (each checked once, reverted).

## Amendments
- CP2, V5 metric (evidence; D14 unchanged). The spike's grey-level thresholds (≤ 0.5% of
  pixels > 16 levels) fail on correct thinning of dense, noisy data: 1–9% on random walks
  and noisy trends, at 1 column per unit (11 of the 20 gate cases fail; the rate falls with finer columns, to 2 of 20 at 8 per unit, but never reaches the thresholds). The differences are
  antialiasing, not shape: steep slopes move edges by sub-pixel chords, and a dense fill's
  extremes are hairline tips of faint coverage that thinning renders as wider, darker tips
  (exact per-column geometry: 0 misses of 425 columns where the raster showed 7.5%). V5
  now asserts shape: lines, every dark pixel has a dark pixel within 1 px in the other
  image (worst 0.039% over 500 series, limit 0.2%); areas, each pixel column's filled
  extent of the kept polyline matches the full one within 0.5 px against its neighbours
  (limit 0.2% of columns). Grey levels are printed, not asserted. Liveness: dropping
  argmin fails the line check; thinning an area on its top edge alone fails the area
  check. The V5 generator draws chart-like data (walks, noisy trends, spikes, sines with
  periods ≥ 8 px; an area's bottom edge has its own noise, so one-edge thinning fails
  14 of 20 gate cases in review); the shape checks also pass sub-pixel sines, so the
  restriction keeps the reported grey levels meaningful, not the checks. The area check
  measures the straight-line outline for every curve: curve tangents (R4) are covered by
  the line check and the mark-wiring test against d3-shape, and one-edge areas by the line
  check. 2× renders and the inked-pixel share are dropped; grey levels (> 16, > 64) are
  printed. User-visible consequence,
  for the README and the final report: dense, noisy area fills render slightly more solid
  than the unthinned path.

- CP3: the bench's thinning bound uses ⌈width⌉ for the inner width (an upper bound, so
  the check stays sound without parsing margins). Size ratcheted per D-M4-5 (perf log);
  no reduction commits (review measured ≤ 9 B behaviour-preserving, 47 B needed for the
  next step). Later milestones that add the brief's features (M5 presets, responsive)
  raise the ceiling the same way: to the measured size at the checkpoint, next 64 B, with
  a perf-log row naming what grew; the final report asks the user about the size.

## Review history
- Round 1 (DRY-RUN, VERIFIER, FAILURE-MODES, DATA-LAYOUT): 12 blockers (5 distinct)
  fixed: I8 per run (gaps split columns); scenario 6 absolute bounds over a fixed span;
  output O(width + gaps) and a NaN-every-3rd workload; `--check` asserts output; mark-wiring
  oracle. Decided: double projection stays (D-M4-6); off-frame points (D-M4-7). Size
  direction question rejected: the brief marks 12 KB [P], so D-M4-5 is OPEN.
- Round 2: fixes confirmed; 2 new blockers fixed (V5 keeps the architecture's all-pixel
  denominator; the gap bound counts the run a gap splits). 1e308 workload kept.
- Closing check (DRY-RUN): no blockers; 5 notes applied (observable trigger test, negative
  px and trunc mutant, fractional translate in V5, named thinning workloads, CP2 bench).
- blueprint final
