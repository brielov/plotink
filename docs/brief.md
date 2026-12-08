# Brief: plotink

Tags: **[U]** stated by the user, **[P]** proposed by Claude. Each line is a locked decision for /write-plan.

## Problem
- [U] Gabriel renders charts on Bun servers straight to SVG, and each project grows its own chart code.
- [U] The first consumer's chart module shows the kinds of chart needed. It is not a visual or implementation reference: it has several visual bugs, especially on mobile.
- [P] The existing libraries need a fake DOM (Observable Plot, D3), are heavy (ECharts ~368 KB gzipped, Vega 27 deps), only output PNG (Chart.js), or are alpha (TanStack Charts).

## Goals
- [U] A high-quality server-side SVG chart library, for Gabriel first, public on GitHub, installed by tag like ratchet.
- [U] API: marks (area, line, band, bars, dot, rule …) composed on a plot with shared axes, plus one-call presets built from the same marks.
- [U] Theming is CSS only: elements carry classes and colours resolve through CSS custom properties, so inline charts follow the page's light/dark.
- [U] One call yields a responsive figure: several renders, swapped by CSS on the container's width, so text stays readable at every width. A single fixed-size render stays available.
- [U] Label widths come from built-in width tables for typical sans and mono faces, with an optional font hint or custom table.
- [U] Up to ~100k points per chart, thinned to pixel resolution: SVG size follows the chart's width, not the data's length, and the line looks the same.
- [U] Zero runtime dependencies.
- [U] The engine is as small and fast as possible, as well as correct. [P] Budgets: the whole library at most 12 KB minified and gzipped, and tree-shakeable, so a page that uses only `sparkline` pulls in a fraction of that.
- [U] Our own engine, as correct and canonical as possible: scales, nice ticks, UTC time intervals, tick formatting and curves are written by us and behave as the established libraries do (d3-scale, d3-array, d3-time, d3-format and d3-shape are the reference). Marks, channels and scale inference follow Observable Plot's semantics. Where we differ from the reference, it is a deliberate, documented choice.
- [P] Deterministic output, so the same input gives byte-identical SVG and snapshot tests work.

## Non-goals
- [U] PNG or raster output, email-client support, theming by written-in colours.
- [U] Interactivity: no JavaScript, tooltips or hover states.
- [U] Chart types beyond the first consumer's kinds in v1 (no scatter, stacked bars, pie/donut, maps).
- [P] Animation, legends drawn inside the SVG (keys stay in the page's HTML, as in the first consumer), a free-form grammar beyond the marks v1 needs.
- [P] Publishing to npm, and a stable API before 1.0.

## Scenarios (milestone acceptance)
1. [P] **Detail page.** `responsive(size => lineChart(history, { x: "date", y: "sell", label, ...size }))` returns a responsive figure [U: presets return one SVG, `responsive()` wraps]. Inlined in a page, it shows a smooth area+line with a marker on the latest point. It switches between light and dark with the page's CSS, and tick text displays at 10–16 px from a 288px phone to desktop. A screen reader announces the label and a summary (range, first and last values).
2. [P] **Comparison.** Three exchange-rate gaps are drawn as a multi-line plot, with colours taken from the page's tokens. A series with fewer than two points is left out, and the caller can ask which series were drawn so the HTML key matches the chart.
3. [P] **Custom chart from marks.** A band chart (a shaded corridor between two edges, a midline, a value line and a latest-point marker) is written as one `plot({ marks: [...] })` call, with no fork and no new library code.
4. [P] **List rows.** A sparkline or micro-bars stretch to whatever width CSS gives them. The stroke stays a hairline. With no label they are hidden from assistive tech.
5. [P] **Embed.** A chart is served as a standalone `.svg` and used as an `<img>` on another site. Its embedded `<style>` holds default colours, light and dark included, and it renders correctly without the host page's CSS.
6. [P] **Long history.** A 15-year daily series (~5,500 points) × 3 lines produces an SVG no larger than one of ~1,000 points, with no visible difference.

## Quality bar
- [P] Speed: 100k points render in under 20 ms on Bun on a laptop. A typical chart (≤5k points) renders in under 2 ms. Size and speed budgets are checked by CI and a benchmark, so a regression fails the build.
- [P] Correctness: differential tests run each ported piece against the real d3 or Plot (dev dependencies only) on generated inputs, and require the same ticks, domains and path data. Curves never overshoot the data (monotone cubic). Bars start at zero. Ticks fall on round values, and on calendar boundaries for time. Labels never overlap or clip.
- [P] Accessibility: `role="img"`, an accessible name, and a generated `<desc>` summary. Element ids are unique when many charts share a page.
- [P] Locale: numbers and dates are formatted through `Intl` with a locale option (the first consumer uses es-AR), and any formatter can be overridden. Dates are handled in UTC.
- [U] Runtimes: no runtime-specific APIs, so it runs anywhere JavaScript runs. Only Bun is tested and promised.

## Constraints and outside commitments
- [U] No runtime dependencies. d3 and Plot may be dev dependencies, used as test oracles.
- [U] TypeScript. Bun tooling: `bun test`, `bun check`, oxlint and `bun fmt`, as in ratchet.
- [U] A private application of Gabriel's is the first consumer. v1 is done when its charts render through the library: the same kinds of chart, not pixel copies, judged on their own quality and accepted by Gabriel there, mobile included.
- [P] MIT license. Shipped as TypeScript source from GitHub tags, as ratchet is.
- [P] The output is an SVG string, which fits the first consumer's `raw()` and any templating.

## Prior art
- **TanStack Charts** (MIT, alpha): DOM-free `renderChartSvg`, a `measureText` hook and `idPrefix`. Take: an injectable measurer and id prefixes. Avoid: the d3 dependency tree and the churn. github.com/TanStack/charts
- **Observable Plot** (ISC): the marks-on-a-plot model this API follows. Avoid: needing a DOM shim. observablehq.com/plot
- **Vega** (BSD-3): headless `toSVG()`. Avoid: its 0.8em-per-character text estimate and its weight. vega.github.io
- **ECharts** (Apache-2.0): `ssr: true` with `renderToSVGString`. Avoid: inline styles and size; issue #21873 shows labels measured in the wrong font.
- **d3-array / d3-time** (ISC): the tick algorithm (1/2/5×10ⁿ, with √50, √10 and √2 thresholds) and UTC calendar intervals. The reference behaviour for our own engine; never a dependency [U].
- **The first consumer's charts**: show the needed kinds of chart and useful ideas (monotone curves, gutters sized from labels, a takeaway `<desc>`). They are not a baseline: their mobile rendering has visual bugs [U].
- **M4** (Jugel et al., VLDB 2014): keeps min, max, first and last per pixel column, which is error-free at the drawn width.

## Riskiest assumptions
- [P] **Settled:** a flat per-character width estimate is not enough. Against Noto Sans, 0.6em per character overestimated number labels by 13–38% and was off by −35% to +133% on edge cases (`WWWW`, `iiii`). This is why per-character tables are used.
- [P] **Spike:** width tables are close enough to what browsers actually draw. Compare the tables against canvas `measureText` in Chrome, Firefox and Safari for typical tick labels in common sans, mono and system-ui faces. Pass: no clipping or overlap.
- [P] **Spike:** thinning to pixel columns followed by monotone smoothing looks identical. Render a 5k-point series both ways, then compare rasterized diffs at 1× and 2× zoom.
- [P] **Spike:** the engine v1 needs fits in a reasonable size. List what it must match in the reference (ticks, tickIncrement, nice, utc intervals and ticks, the precision formatter, monotoneX, linear and log) and estimate the lines. Pass: under ~2k lines.
- [P] **Spike:** the marks API expresses all five chart kinds, plus presets, without escape hatches. Write each one as a `plot()` call before building.
- [P] **Spike:** a standalone `<img>` SVG follows dark mode through `prefers-color-scheme` in its `<style>`. This works in Chrome and Firefox; Safari support is new (WebKit 316640). Confirm, and accept light-only where it fails.

## First version
- [P] Linear, log and UTC-time scales with nice ticks. Axes, grid and the gutter sized from labels. Marks: line, area, band, bars, dot and rule. Presets: `lineChart`, `multiLineChart`, `sparkline` and `bars`. A responsive figure with several renders, chosen by container width. CSS classes with default custom properties. Pixel thinning. Accessible name and summary.
- [U] Shipped when the first consumer's line, multi-line, band, bars and sparkline charts all run on it, judged on their own quality.
