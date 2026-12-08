# Milestone 1: Walking skeleton

## Goal
`plot({ width: 720, height: 260, label, marks: [lineY(values)] })` returns a valid SVG:
- linear x (index) and y scales, with d3-exact ticks and `nice`;
- a y axis whose gutter is fitted to its labels, and an x axis;
- a grid;
- a linear line.

No data makes `plot()` throw. The gate, size, bench and gallery scripts run. V1 (linear),
V3, I1, I5 and I9 pass.

## Scope
- Builds: engine (linear scale, ticks and `nice`, provisional metrics and number
  formatter); svg (writer, escaping); plot (`resolve()`, inference, layout, axes, defs);
  marks (the `Mark` contract, `lineY`); scripts and tests.
- Does not build: utc, log and band scales; other marks and curves; x-label collision
  fitting and edge anchoring; D13, D16 and generated metrics (M2); thinning (M4); presets,
  figure and default descriptions (M5).

## Current state
- Before this milestone, the `bun init` scaffold only: `tsconfig.json` (strict,
  `noUncheckedIndexedAccess`, bundler resolution). Bun is 1.4.5.
- Conventions come from ratchet: `.oxlintrc.json` (correctness;
  typescript, unicorn and oxc plugins; type-aware), `.oxfmtrc.json`, `bun fmt`, MIT
  license, source in `src/`.

## Design
### Files
`src/index.ts`, `src/engine/{linear,format,metrics,scale}.ts`, `src/svg/write.ts`,
`src/marks/{mark,line-y}.ts`, `src/plot.ts`, `src/plot/{resolve,axes}.ts`, `test/**`,
`test/oracles/`, `test/fixtures/`, `scripts/{size,bench,gallery}.ts`,
`gallery/fixtures.ts`.

- The `Scale` type lives in `src/engine/scale.ts`, because the engine owns it; marks
  re-export it.
- The root `index.ts` is deleted.
- `package.json` gets its final shape:
  - name `plotink`, version 0.0.0, MIT, `type: module`, `sideEffects: false`;
  - `exports` pointing at `./src/index.ts`, and `files`;
  - scripts `test`, `typecheck`, `lint`, `format`, `gate`, `gallery`, `bench`, `size`.

### Option coverage in M1 (exact)
- **Implemented:** `width`, `height`, `marks`, `label`, `className`, `id`, `locale`,
  `margin`, `description` (string or `false`), `font.size`, `font.metrics`; scale `domain`
  (a pair of finite numbers), `nice`, `zero`, `ticks` (count), `tickFormat`, `axis`,
  `grid`.
- **Throws `plotink: <option> is not supported yet` (`TypeError`):** a function
  `description` (M5), `type` other than `"linear"`, `ticks` as an array, `stretch`,
  `inset`, `padding*`, `curve` other than `"linear"`. Later milestones remove these.
- **Programmer errors:** non-finite or ≤ 0 `width`/`height`/`font.size`;
  non-finite or negative `margin.*`; non-finite numeric mark style options; options alone (`width`,
  `height`, `margin`, `font.size`) leaving no inner plot; a `domain` that is not two finite numbers; an invalid `id`.

### Engine
- **Linear scale:** d3's `scaleLinear` with a domain pair and a range pair. A degenerate
  domain maps to the middle of the range.
  - `project(src, dst)` is d3-exact for finite input and writes NaN for non-finite input.
    A shared engine helper `defined(px)` (finite and |px| < 1e9, D-M1-6) is applied to
    projections by both drawability and every mark's render; V1 stays exact. This is a deviation: d3 passes
    ±Infinity through, but both are already missing data.
  - `ticks(count)`, `tickIncrement` and `tickStep` port d3-array ≥ 3.2 `ticks.js`,
    including `tickSpec`, its inverse-power branch and reversed domains.
  - `nice(count)` ports d3-scale `linear.js` `nice`, with its iteration limit.
- **Provisional formatter:**
  - Precision is d3's `precisionFixed(tickStep(d0, d1, count))`, using the same count as
    the ticks, as `tickFormat` does. It is clamped to [0, 100], and NaN counts as 0.
  - Output comes from a cached `Intl.NumberFormat(locale, {min = max fraction digits})`.
  - The cache holds at most 64 entries and is cleared when full. The locale follows D18:
    malformed or unsupported locales fall back to `"en-US"`.
  - `tickFormat(value, i, defaultLabel)` receives the default label and replaces it.
  - The hyphen-minus is a known change for M2 (D16).
- **Metrics:** `FontMetrics` has the architecture's shape: `widths` is a 224-entry
  `Float32Array` for code points 32–255, plus a `fallback`.
  - The provisional `sans` fills Arial-like values: digits 0.556; `.`, `,` and space
    0.278; `-` 0.333; everything else 0.6. Its `fallback` is 0.6.
  - `mono` is 0.6 throughout.
  - `measure(text, size, metrics)` sums advances.

### Plot
`resolve(options)` is internal and imported by tests. It returns the resolved scales,
domains, ticks, labels, margins, inner size and font. It runs in this order:

1. Validate the options (programmer errors above).
2. Materialize the channels, collected by scale.
3. If there are no marks, or any bound scale has no finite channel value, `plot()`
   returns `""`. Nothing else runs, so this
   check takes precedence over every layout error. The options-only inner-size check
   (`width`, `height`, `margin`, `font.size`) runs right after it.
4. **Domain:** the explicit domain, or else the extent of all finite values (Plot).
   - It extends to 0 when `zero: true`, or when a `baseline: "zero"` channel is bound and
     `zero` isn't `false`.
   - `nice: true` uses d3's count of 10; a number is the count (Plot).
   - If the niced result is non-finite, the scale falls back to the un-niced domain
     (explicit or extent). If the
     extent is non-finite too, the mark is treated as not drawable.
5. **Ticks:** the count hint is x `innerWidth / 80` and y `innerHeight / 35` (Plot);
   `ticks: number` overrides it. Non-finite ticks are dropped. `axis: false` emits no
   labels, and `grid` defaults to true on y and false on x.
6. **Layout:**
   - Margin floors are top 16 and right 16, overridable by `margin`.
   - y labels show iff `labelW + 8 ≤ max(0.4W, margin.left ?? 0)` and the resulting
     inner width is > 0; then `left = max(labelW + 8, margin.left ?? 0)`. Otherwise the
     y axis group is omitted and `left = margin.left ?? 0` (the y half of the degrade
     rule, from M2).
   - `bottom = max(margin.bottom ?? 0, x.axis !== false ? F + 14 : 0)`.
   - y is resolved first, then the left margin, then x.
7. **Drawability:** a mark is drawable if it has a run of `minRun` points whose
   projections satisfy `defined`. A mark with no such run renders nothing. If no mark is drawable, the result is `""`.
   - Marks project again in `render`. That second projection is accepted for M1; M4
     decides whether to reuse arrays (the contract stays unchanged until it does).

### Output (exact)
```
<svg viewBox="0 0 W H" class="chart[ className]" role="img" aria-label="…">   (no or empty label → aria-hidden="true", no role)
  [<desc>…</desc>] [<defs>…</defs>]
  <g transform="translate(L,T)">
    <line class="chart-grid" x1="0" x2="IW" y1="Y" y2="Y" stroke="currentColor" stroke-opacity="0.1"/>   per y tick; then the x grid (vertical, same paint) when on
    [<line class="chart-zero" x1="0" x2="IW" y1="Y0" y2="Y0" stroke="currentColor" stroke-opacity="0.4"/>]  iff y grid on and domain strictly contains 0
    <g class="chart-axis chart-axis-y" font-size="F" fill="currentColor" fill-opacity="0.7" text-anchor="end"><text class="chart-tick" x="-8" y="Y" dy="0.32em">label</text>…</g>
    <g class="chart-axis chart-axis-x" font-size="F" fill="currentColor" fill-opacity="0.7" text-anchor="middle"><text class="chart-tick" x="X" y="IH+8" dy="0.71em">label</text>…</g>
    marks in order
  </g>
</svg>
```

- Paint follows Plot: `currentColor` with opacity, as presentation attributes. A bare
  `plot()` is readable without the stylesheet, and the M5 stylesheet overrides these
  through the classes (CSS beats presentation attributes).
- There are no tick lines (D-M1-2).

### Defs
- Defs follow the architecture's "Def ids", with the exact id
  `(id ?? "c") + base36(fnv1a32(svg + "|" + W + "x" + H)) + "-" + index`.
- Hashing runs only when at least one def is registered.
- No M1 mark calls `def`; a test mark does.

### Writer
- **Coordinates:** projections with |v| ≥ 1e9 are never written (D-M1-6), so rounding
  can't overflow.
  - Rounding is `Math.round(v * 100) / 100`, then `String()`, with `-0` written as `0`.
  - A non-finite value that reaches the writer is a bug and throws.
- **Escaping:**
  - `escapeText`: `&` `<` `>` and CR as `&#13;`.
  - `escapeAttr`: `&` `<` `>` `"`, plus tab, LF and CR as `&#9;`, `&#10;`, `&#13;`.
  - Both turn XML-forbidden characters into U+FFFD: C0 controls other than tab, LF and
    CR; lone surrogates; U+FFFE and U+FFFF. Text therefore round-trips exactly through
    an XML parser.
- **Placeholders** (U+FFFF + index + U+FFFF) are inserted through a separate, unescaped
  path.

### lineY
- `Iterable<number | null | undefined>`, materialized in one pass: x is the index and y is
  the value, with NaN for missing. `minRun` is 2.
- `render`:
  - Project x and y into scratch `Float64Array`s, allocated per render.
  - Emit `<path class="chart-line[ cls]" d="…" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">`, plus any given
    style attributes, in a fixed order.
  - Missing points break the line into segments, written in d3-path's form
    `Mx,yLx,y…` (commas, no spaces). A one-point segment is `Mx,yZ`, as d3-shape's
    `curveLinear` writes it.

## Data layout
Channels are `Float64Array`s, materialized once (D4). M1 produces only `kind: "number"`.
Scratch arrays are allocated per render and never pooled.

## Invariants & verification
- **V1** (`test/oracles/d3-linear.test.ts`):
  - Dev dependencies `d3-array@^3.2` and `d3-scale`.
  - A seeded mulberry32 generator produces domains of magnitude 1e-300–1e308: negative,
    reversed and degenerate, with counts 0–50.
  - It checks `ticks`, `tickIncrement`, `nice` and `project` on finite samples, with
    exact equality and NaN equal to NaN.
  - On failure it prints the seed, the case index and the inputs.
  - Budget: 2,000 cases; 1,000,000 with `PLOTINK_LONG=1`.
- **Plot generator** (`test/oracles/plot-gen.test.ts`): random `lineY` data built from V1's
  domains, plus all-missing data, single points, alternating gaps, explicit domains that
  exclude the data, `nice` on and off, widths 120–1600, heights from 16 + 3F + 16 (a real inner plot) to 800, and en-US and
  es-AR. Each case must:
  - not throw;
  - return `""` or pass V3;
  - match neither `NaN`, `Infinity` nor `∞` (I5).

  Budget: 500 cases; 50,000 long.

- **V3** (`test/oracles/xml.ts`):
  - `assertWellFormed` runs saxes plus `isWellFormed()`. Every render in the tests goes
    through it.
  - Negative tests: a bare `<`, a bare `&`, U+0001, a broken quote, an unclosed tag, and a
    lone high surrogate.
  - Hostile strings go into `label`, `description`, `className`, `stroke` and
    `strokeDasharray`.
  - Escaping property: for random strings, the text saxes parses equals the input with
    forbidden characters replaced by U+FFFD.
- **I1:** render A, then B (a different locale and `font.size`), then A, and compare byte
  for byte. Goldens live in `test/fixtures/` and are rewritten with `UPDATE_GOLDEN=1`.
- **I9:** `""` exactly when no run of `minRun` points satisfies `defined`; the plot
  generator checks this for every case. `""` wins over the inner-size error on empty
  data.
- **Layout:** the left margin is ≥ the widest measured y label + 8 (when labels show) and
  ≤ `max(0.4W, margin.left ?? 0)`, and every y label's left edge is ≥ 0.
- **Gate** (`bun run gate`): `bun check`, `oxlint`, `bun test`, `bun scripts/size.ts`.

## Performance workloads
- `scripts/bench.ts`, a median-of-runs harness:
  - Typical: 365 points at 720×260.
  - Large: 100k points, unthinned, recorded only.
  - Results go to `docs/perf-log.md`.
- `scripts/size.ts`: `Bun.build({ minify: true })` of `src/index.ts`, then
  `Bun.gzipSync`, printing bytes. It records only; the 12 KB budget is enforced from M4.
- Complexity: O(n + ticks).

## Decision Log
| #      | Decision                                                                 | Alternatives     | Why                                                         | Status |
| ------ | ------------------------------------------------------------------------ | ---------------- | ----------------------------------------------------------- | ------ |
| D-M1-1 | Def placeholder mechanism now, with a test mark                          | Defer to M3      | Completes the contract and I1                               | OPEN   |
| D-M1-2 | No tick lines; the grid carries y                                        | Plot's 6px ticks | Cleaner; revisit at the M2 gallery sign-off                 | OPEN   |
| D-M1-3 | Unsupported options throw "not supported yet"                            | Ignore           | Never draw a wrong chart quietly                            | OPEN   |
| D-M1-4 | Default paint is `currentColor` with opacity, as presentation attributes | Classes only     | Plot's choice; readable without CSS; classes still override; M5's stylesheet must also reset `fill-opacity`/`stroke-opacity` | OPEN   |
| D-M1-6 | A point is defined iff its input and projection are finite and |projection| < 1e9; ±Infinity input is missing | d3 passes ±Infinity through the interpolator | Deviation: no overflow in rounding; one predicate for drawability and render | OPEN |
| D-M1-5 | The y half of the degrade rule comes forward from M2                     | Throw on data    | Data never throws                                           | OPEN   |

## Risks & mitigations
- d3's float subtleties in `ticks`: port the source line for line, and V1 at 1M cases
  decides.

## Checkpoints
1. **Tooling.** `package.json`, ratchet's lint and format configs, LICENSE, README stub,
   dev dependencies, stub `src/index.ts`, smoke test, stub `scripts/size.ts`, gate.
   Accept: `bun run gate` is green.
2. **Engine linear + V1.** Accept: V1 passes at 2,000 cases and once at 1M.
3. **Writer, metrics, formatter.** Escaping, V3 negative and property tests, formatter
   tests (locales, fallback, precision clamp, cache bound). Accept: they pass.
4. **Mark contract and lineY.** Tests for one-pass generators, `drawable`, gaps, `Mx,yZ`.
   Accept: they pass.
5. **Plot.** `resolve`, axes, defs, option-coverage tests, plot generator, I1, I9, layout,
   goldens. Accept: the Goal's call renders; all tests pass.
6. **Scripts.** size, bench, gallery (light and dark), `docs/perf-log.md`,
   `docs/conventions.md`. Accept: each runs; numbers are recorded.

## Status
done (milestone-1)

## Amendments
- Files said marks re-export `Scale`; nothing imports it from there, so the re-export was
  dropped in cleanup (conventions: export only what another module imports).
- Plot step 4 said a non-finite niced domain falls back to the un-niced one. d3's `nice`
  never returns one (an overflowing span yields a non-repeating step and the original domain),
  so no fallback code exists; the overflow case is tested.
## Review history
- Rounds 1–2 and closing check: see `docs/review-log.md` (Milestone 1 plan).
blueprint final
