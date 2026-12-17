# Conventions

- Bun only: `bun test`, `bun check`, `oxlint`, `bun fmt`; `bun run gate` before every commit.
- Errors a caller can cause are built only in `src/errors.ts` (`fail`, `unsupported`,
  `badNumber`, `checkFinite`): `TypeError` for a wrong kind or an unsupported option,
  `RangeError` for a bad number. Data never throws.
- Locales go through `resolveLocale` once, in `resolve()`; formatters take the result.
- Never write U+FFFD, U+FFFE, U+FFFF or other special code points literally, and never
  rely on `\u` escapes in literals for them: `bun fmt` rewrites printable escapes as raw
  characters. Build them with `String.fromCharCode`, or with `\\u` inside a `RegExp` string.
- Coordinates go through `num` (2 decimals); style numbers are written with `String`.
- Projections are checked with `defined` from `src/engine/scale.ts`, never `isFinite`.
- Oracles take expected values from d3 / d3-time / d3-format / Plot rules / saxes, never
  from our code.
  Generators are seeded (`test/oracles/random.ts`), print seed and case on failure, and
  scale with `PLOTINK_LONG=1`.
- Every new test must be seen to fail: break the code it covers (a Python mutator that
  asserts its anchor matches once; sed failed silently on `!`) and watch it.
- Goldens live in `test/fixtures/`; rewrite with `UPDATE_GOLDEN=1 bun test`.
- Files under `src/` export only what another module imports.
- `docs/` and Markdown are excluded from `bun fmt` (it inserts blank lines after headings).
- Never `pkill -f` a pattern that appears in your own command line.
- Never `git stash` (the stack is shared with other sessions): red checks copy the file
  aside (`.prof/`), mutate, test, and copy it back.
- Perf claims are interleaved A/B runs (`.prof/opt/ab.ts`) reporting p50, mean and process
  CPU; a change that adds code must win ≥ 10%, and kept ones are listed in the perf log.
- Engine ports keep their source's shape (d3-time, Plot): name the source in the module
  comment and mark every deviation `D-M<n>-<k>` (`src/engine/time-format.ts`).
- Marks read data with `rows()` / `checkIterable()` and build channels in one index pass,
  typed arrays only (`src/marks/channel.ts`); time values go through `clip` (TimeClip),
  except a plain Date's own `getTime()`, which is already clipped.
- Shared numeric limits live in the leaf `src/engine/scale.ts` (`MAX_TIME`, `defined`'s
  limit); never write 8.64e15 or 1e9 again (oracles under `test/` keep their own).
- Module state: only the Intl formatter cache (`src/engine/format.ts`) and the path writer's
  scratch buffer (`src/engine/curve.ts`); anything else is per call (architecture
  §Concurrency model).
- UTC date parts come from `at(t)` in `src/engine/utc.ts` (one scratch Date, sync only).
- Marks default x/y with `index`/`identity` (Plot's shorthand) and read continuous
  positions through `numericValues`; plot, not the mark, reports D19 (`src/marks/dot.ts`).
- Mark errors name the mark: `checkStroke(style, kind)` gives "fill on ruleY".
- Defs go through `ctx.def` (deduped by tag + body) and return `url(#…)`; no colour in a
  def (I10) (`src/marks/defs.ts`).
- Under `stretch`, strokes add `nonScaling(ctx)` (`src/marks/rule.ts`).
- Path marks thin through `thinned(px, edges, ctx.width)` after `hasRun`, then pass
  `subarray(0, m)` views to the path writer (`src/marks/area.ts`).
- Every script or test run on this machine goes under `systemd-run … MemoryMax` and
  `timeout` (resvg on large paths can exhaust memory); raster tests render at 1×.
- Gate budgets live in `scripts/bench.ts` (`target`, `thins`, `empty`) and
  `scripts/size.ts` (`CEILING`, raised only per D-M4-5 with a perf-log row).
- Presets are one `plot()` call built from public marks; options are checked with
  `checkOptions(name, o, fields)` so errors name the preset; undefined options pass
  through (`src/presets/options.ts`).
- Keep HTML, responsive layout and themes in the gallery. `standalone` takes and returns
  strings and imports nothing from marks or plot (`src/figure.ts`).
- Gallery copies of one responsive figure each get an `id` (R3) (`gallery/scenarios.ts`).
