# Review log

## docs/architecture.md
- Round 1 (5 lenses): 30 findings; 19 fixed, 3 cut, 3 rejected, 5 merged. Context-free
  mask defs, whole-SVG ids; band channels; index-order thinning; resolved drawability; full
  escaping, saxes oracle; `baseline: "frame"`, `defaultLabel`, `Formatters`; the first consumer from M1.
- Round 2: 5 critics re-checked; 6 new problems fixed. One band representation (`keyKind`,
  `xBand`); full projection before thinning; alpha masks (I10-consistent); U+FFFF id
  placeholders; host-independent locale fallback; height in the degrade rule; preset calls
  match the first consumer (series dots, bar opacity).

## Milestone 1 plan review
- Round 1 (DRY-RUN, VERIFIER, FAILURE-MODES, DATA-LAYOUT): 11 blockers fixed (data never
  throws; plot-level generator; round-trip escaping; `Mx,yZ`; option coverage; exact grid
  and tick markup with paint). Cut: per-file notes, saxes "strict mode".
- Round 2: 4 new blockers fixed (one `defined` predicate outside `project`; options-only
  inner-size check after the `""` check; generator heights leave a real plot; fallback to
  the un-niced domain).
- Closing DRY-RUN: 2 blockers fixed (margin rules as floors with the cap; drawability
  uses `defined`); notes applied (empty marks, d3-path form, validation, empty label).

## Milestone 1 implementation
- Gallery in Chrome (system-ui): y labels overrun the left edge by 0.4–1.1 px with the
  provisional sans table. Input for M2's generated tables and V8.
- A lone point (`Mx,yZ`, round cap) shows as a 1.5 px dot, as in Plot. Revisit at the M2
  gallery sign-off if it reads as noise. (open → M2 sign-off)
- Acceptance (M1): the last x label clips at the right edge (`100,000` at 400 px wide).
  Edge anchoring is M2 scope; M2 acceptance must cover it.
- Acceptance (M1): unknown options are ignored at runtime, as in Plot; TypeScript flags
  them. Kept.

## Lessons (milestone 1)
- Generators must get their expected answer from an independent source (d3-scale, a
  re-derived Plot rule), never from `resolve()`; an oracle that copies the code's
  expression shares its bugs (zero rule on degenerate domains slipped through that way).
- Skip ±Infinity explicitly in every extent/min/max scan; NaN skips itself, Infinity doesn't.
- Validate every numeric option as finite: a non-finite tick count hangs d3's tick loop.
- Port Plot rules from Plot's source, including `|| 1` style defaults (orderof), not
  from memory; check explicit-domain and degenerate cases for every scale option.
- `bun fmt` rewrites `\u` escapes as raw characters: build special code points with
  `String.fromCharCode`. Exclude docs from the formatter.
- `for…of` over typed arrays is ~16× slower in JSC: use index loops on hot channel scans.
- Microbenchmarks in JSC depend on harness order; decide only with interleaved end-to-end
  A/B runs of the real workload.
- Write user docs (README usage, return contract) with the first user-visible milestone;
  the acceptance tester rejects undocumented design choices as failures.

## Milestone 2: V8 width-table spike (checkpoint 5)
- Setup: Brave 158 (Chromium) on Linux, canvas `measureText` at 100 px, 316 real tick labels
  (en-US, es-AR, de-DE; fixed, negative, compact numbers; month, day, hour, minute labels).
  Tables generated from the same face files agree with the browser to 0.0% (FreeSans,
  DejaVu Mono), so canvas noise is ruled out. `system-ui` and `sans-serif` resolve to Noto
  Sans here.
- Helvetica AFM table alone: max underestimate 11.8% vs Noto Sans (short lowercase month
  names: "jul", "jun"); numbers within 2.8%; FreeSans 1.4%.
- Decision (D-M2-4 amended): `sans` = per-glyph max of Helvetica and Noto Sans, so no
  blanket ×1.1 scaling and the label gap stays 8. Result: 0.0% underestimate for Noto Sans,
  FreeSans; overestimates up to 19.8% (U+202F in "p. m." uses the 0.584 fallback).
- R1 is read as a bound on underestimates (they clip or collide); overestimates only cost
  space. The max table overestimates Arial-class faces by up to ~11% on lowercase months.
- `mono` vs DejaVu Sans Mono: −0.34% on every label (0.602 em glyphs), within R1.
- Still underestimated (open for Gabriel): DejaVu Sans −17.4% (its minus sign is 0.838 em),
  Adwaita Sans −11.5%. SF Pro, Segoe UI and Roboto are
  unmeasured on this machine. Sites with those faces should register their own table
  (`bun scripts/metrics.ts <font>` prints a `FontMetrics` for `font.metrics`).

## Milestone 2: checkpoint 6 (layout) deferred
- N3: V4 liveness skips every case with margins; a bound that adds the margins to its
  width and height estimates would keep them judged.
- N5: moved to docs/perf-log.md (M2 guard, deferred to full pass).

## Milestone 2 acceptance (friction left)
- R2: the metrics script prints a TS expression (to paste), not JSON; a JSON form for
  loading from a file could come with M5's docs.
- R3: compact labels keep the decimals the largest label needs (`500.0K`, `0.0`), as d3's
  fixed precision does; de-DE has no short form for thousands (`500.000,0`). By D13.
- R4: malformed or non-string locales fall back to en-US by D18 (data never throws).
- `bun scripts/gallery.ts --help` is ignored (dev script).

## Lessons (milestone 2)
- Re-derive oracle expectations from the reference's source (d3, Plot), never from our
  output; reviewers caught V6 skipping cases on our own labels and a missing magnitude rule.
- Ported engines must clip inputs where the reference does (TimeClip on every interval
  entry point, ms rounding of utc domains); two review rounds found unclipped paths.
- Every layout rule needs an invariant read from the markup: V4 lacked non-inversion, so a
  negative inner height rendered upside down until the CP4 review reproduced it.
- An axis that is off has nothing to fit: fitting loops must not thin grid ticks or apply
  label-only size checks then (CP6 review: two M1 regressions).
- Width tables: measure in a real browser against the system UI face before trusting a
  single AFM (Helvetica alone was 12% short on Noto Sans); compare like with like.
- Generators must cover the band of sizes where degrade rules fire (options-only minimum),
  and avoid overflow in their own arithmetic (lo·(1−t) + hi·t).
- Hot loops over Dates: `getTime()`, not `Number(date)` (Symbol.toPrimitive, 10× slower).
- Script output meant for users (metrics generator) must be the public type, not an
  internal packing.

## Milestone 3: V9 mask spike (checkpoint 4)
- Page: `bun scripts/v9.ts [--serve]` writes gallery/v9.html. Two identical inline faded
  sparklines per row (same ids, one shared `mask-type="alpha"` mask) under `color: red` and
  `color: green`, plus the chart as an `<img>` with an explicit fill.
- resvg 2.6.2 (@resvg/resvg-js): PASS. Alpha down the area: 107 near the top, 3 near the
  bottom (`bun scripts/v9.ts` checks it).
- Brave (Chromium) on Linux: PASS. Every area takes its row's colour through the shared mask
  and fades to clear; the `<img>` column too.
- Firefox: not installed here. V9 stays partial until the user checks gallery/v9.html in
  Firefox (and Safari if available). R7's fallback (flat fillOpacity) is not needed so far.

## M3 CP7
- V2 long run: seed 0x2d1f, 20,000 cases, pass (after the CP7 review fixes: shuffled band
  keys with a second barY repeating keys, per-key bar x against Plot's `scale.apply`,
  Plot's own tick count rule from the inset range).

## Milestone 3 acceptance
- Round 1 REJECT. Fixed: F1/R1 (tickFormat and boolean options checked, b981b68); D1–D5
  README (band example imports and types, data-error wording, key kinds, `--chart-text`,
  Ids section). F2 (identical charts share def ids; a hidden copy breaks the visible one)
  is R3 as planned: D5 keeps content-hash ids, the mitigation is the documented `id`
  option; M5's responsive pair gallery case covers it. F3 (strings on line throw) is D19,
  now documented as a call error, not a data error.
- Round 2 ACCEPT. Then fixed: nullish `tickFormat` results draw no label; the D19
  message now says "pass numbers or Dates, not strings" (8def712).
- Left: R4, the
  minimum bar on a log y has height 0 (Plot draws the same); `id` joins the hash with no
  separator (`spark-usdsz2kqs-0`), harmless but odd: decide with M5's ids.

## Lessons (milestone 3)
- Check every option's type at the boundary, booleans and callbacks included: a string
  `tickFormat` reached the engine raw and `grid: "no"` read as on (acceptance F1, R1).
- Differential oracles must vary order and repetition: V2 passed on sorted, distinct keys
  while band rounding was misaligned and keys could stack (CP7 review B1).
- Compute pixel rounding in absolute coordinates, as the reference does; rounding inner
  coordinates misplaced bars by up to a pixel (V2).
- Derive every hint (tick counts) from the final range after inset, not the raw size.
- Re-benchmark every workload after each checkpoint that touches the path writer: CP1's
  curve emitter cost the large workload ~45% unnoticed until CP7.
- Layouts that repeat work per round (label formatting per thinning round, string copies
  for hashing) show up only in the guard profile: profile the new workloads, not only large.
- Every budget-scaled test takes `LONG_TIMEOUT`; the long gate failed on a 5 s default.
- README examples must type-check as written (`.prof/readme.ts`); acceptance caught missing
  imports and an undefined variable.

## Milestone 4 acceptance
- Round 1 ACCEPT (no failures). Fixed: R2 (bench rejects unknown flags), R3 (`areaY`
  options message says `{}`), D1–D5 README (status, gate steps, area texture wording,
  string y read as numbers, trigger counts the inner width).
- Left for the final pass (harden): R1, finite data spanning ±1.7e308 renders `""`
  (span overflows to Infinity; predates M4; d3 draws a flat line and NaN ticks).
- Left for the user / full pass: R4, on smooth data consecutive kept points round to the
  same coordinates (`L1,77.17L1,77.17`), about twice the vertices needed; dropping
  repeats after rounding would change paths against the d3 parity tests. R5, documented
  O(n) cases (sub-pixel gaps, unsorted x, points outside an explicit domain, unclipped).

## Lessons (milestone 4)
- When the plan states a layout rule for a hot loop ("lines must not pay the generic
  edge list"), check it in the guard with a specialized A/B, not by reading the share:
  the guard called `thin` at 25% "planned work"; the audit found −21% end to end.
- Pixel-difference oracles must be calibrated on noisy data, not only smooth: V5's grey
  thresholds failed correct thinning at every column width; assert shape, report grey.
- A liveness case must put the feature under test where the broken rule loses it: dips
  on a column's first point survived even top-edge-only thinning.
- Couple no generated edge to another: a lower band edge that followed the top hid
  one-edge thinning from V5.
- Cap every diagnostic (`systemd-run … MemoryMax`, `timeout`): an uncapped resvg run took
  down the session and the user's browser twice; `--cpu-prof` itself can exceed 4 GB.
- Bench every new code path past its trigger: area thinning had no workload until the
  audit.
- Repeated code gzips well: folding copies into a helper grew the bundle; measure size
  before "deduplicating" for bytes.

## M5 checkpoint 2: default description
- N3 (open, harden/final pass): description numbers ≥ 1e15 in compact notation read
  "1,000,000…T" (Intl stops at T); the "huge labels" fixture's default description shows
  it. Since M3 for function descriptions; now on by default. Consider scientific from
  1e15 as `logLabels` does.

## M5 checkpoint 4: Chrome checks (gallery, 2026-12-07)
Chrome (prefers dark), `bun run gallery --serve`; DOM measurements and screenshots
(`.prof/m5-screens/`, local only):
- Scenario 1 frames 320/375/414/600/768/1200 px, light and dark: exactly 1 render shows in
  each; display scale 0.889–1.25; tick text 11.1–15.6 px. Grid cell (295 px): 0.82, 10.3 px.
- R3 main + sidebar: 1 render each; the ~225 px sidebar is below the first threshold
  (288 px), so the smallest render shows at 0.63 (tick text 7.8 px), as specified.
  CORRECTION (review round 1, B1): that first gallery repeated one figure without ids, and
  the masks of every visible 560/800 render resolved into the 320 px copy's hidden
  renders (solid glow, no fade; `frames-before-stack.jpg`). This check had looked at
  display and core fills only. Re-check with an id per copy (and per panel): 44 masks on
  visible renders, 0 resolving into a hidden render; the labelled un-id'd hazard pair: 4
  of 8 (`r3-hazard-600.png` solid disk, flat area; `frame-600-with-id.png` halo, white
  core, fade).
- Panels: light tokens text #57606a / surface #ffffff, dark #9198a1 / #121212 (the gallery
  first left the media block in, so light panels took dark tokens in a dark browser; fixed
  by replacing the block). Glow cores fill with the panel surface in both.
- Scenario 2: key USD, EUR, ARS from the drawability predicate; the one-point BRL series
  is absent from key and chart; colours from page tokens. Scenario 4: sparklines 120×32 and
  bars 240×32 stretch, coloured per row, `aria-hidden`. Scenario 5: `embed.svg` as `<img>`
  loads at 560×280 and follows the browser's scheme (dark here), not the host panel's.
  Re-check as a bare `<img>` (no width/height attributes): natural 560×280, rendered
  560×280, so `.chart:not(:root)` sizing leaves the standalone root its intrinsic size.
  Scenario 2's responsive figure, at the six frames and in a grid cell, light and dark:
  exactly 1 render each, tick text 11.1–15.6 px.
- scheme.html (stylesheet unmodified, browser dark): axis #9198a1, surface #121212.
- Firefox: the user's sign-off (V9).

## M5 close: acceptance tester (ACCEPT; open items for the user)
- Fixed: R1 a preset without `color` drew Plot's hollow dot (now `currentColor`, as the
  plan's default says; test); R5 "(D21)" removed from the error; D1–D3 README notes.
- R2 (user's call): `multiLineChart`'s `suffix` is not in its description ("USD 5.900",
  ticks "4.0%"); adding it changes the planned wording.
- R3 (user's call): `bars` gets no default description; a sparkline's reads its range
  twice ("4.000 – 9.000. 4.000 – 9.000.") at tick precision + 2.
- R4 (user's call): description precision follows each render's ticks, so a responsive
  figure's renders can read 10.00 vs 10.000. A fixed precision would need a figure-level
  rule.
- Not taken: D4 (import path is the README's install line), D5 (rsvg ignores `var()`).

## Lessons (milestone 5)
- Verify a rendered look with pixels, not computed styles: a mask resolving into a hidden
  render paints solid while every `fill` reads right. Check where each `url(#id)` resolves.
- Give every copy of a responsive figure on one page its own `id` (R3), gallery included.
- An option the plan documents with a default must be passed with that default: `fill`
  left undefined fell back to Plot's mark default (hollow dot), not the preset's.
- Check every element of a user-supplied array by index: `forEach`/`map`/`every` skip holes.
- Convert data values with the channels' `toNumber`, never `Number()` (symbols throw).
- Field tables are per object: a series entry is not a preset, so its fields are its own.
- Python edit scripts: raw strings (`r'''…'''`) when the TypeScript holds `"\n"`; anchors
  break after `bun fmt` reflows a line, so read the file before editing.
- Lower the size ceiling after a cleanup win so the saving stays.

## First consumer migration (milestone 6)
Done in the consumer's repository; its reviews live there. Library items it left:
- R3 (library): the lowest y label and the first x label can overlap at the bottom-left
  corner ("100" over "2022" on a log chart at every width); y labels can sit 1 px left of
  the svg box.
- R1 (user's call): tick text scales with the drawing: ~8 px on a 320-px phone page, ~5.6 px
  in a 200-px embed. A smaller first `responsive` size (e.g. 280) would raise it.
