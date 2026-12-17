# Plotink

Render SVG charts on the server with Bun and TypeScript. Compose marks on shared
scales, or use a preset for a line chart, a sparkline or bars. Plotink fits labels,
formats ticks and thins dense paths before it returns a string. It has **zero runtime
dependencies** and needs no browser or client-side JavaScript.

## Install

This README covers the development branch. Plotink ships TypeScript source and requires
Bun 1.4.0 or newer. Install from GitHub and commit your lockfile.

```sh
bun add github:brielov/plotink#master
```

If you use the `v0.1.0` tag, see [Migrating from v0.1.0](#migrating-from-v010).

## Quick start

```ts
import { line, plot, responsive } from "plotink";
import type { Size } from "plotink";

const sales = [
  { date: new Date("2026-01-01"), units: 42 },
  { date: new Date("2026-02-01"), units: 57 },
  { date: new Date("2026-03-01"), units: 51 },
  { date: new Date("2026-04-01"), units: 63 },
];

const draw = (size: Size) => plot({
  ...size,
  label: "Monthly sales",
  description: "Sales rose from 42 units in January to 63 in April.",
  marks: [line(sales, { x: "date", y: "units" })],
});

const svg = draw({ width: 720, height: 260 });
const html = responsive(draw);
```

| What you need | Call | Output |
|---|---|---|
| One chart in an HTML page | `plot(options)` or a [preset](#presets) | Inline SVG with a viewBox |
| Labels that adapt to the available space | [`responsive(draw)`](#responsive-charts) | HTML containing SVGs and a scoped layout style |
| An image file or an HTTP image response | [`standalone(svg)`](#standalone) | SVG document with namespace and intrinsic size |

The marks API follows Observable Plot and the scale and curve algorithms follow d3.
The page controls typography and colour through [SVG classes](#styling).

## Responsive charts

`responsive(render, sizes?)` calls your renderer once per size on the server. Each SVG
gets its own tick layout. The browser uses the **container width** to select one, so
a sidebar and a full-width article can show different versions on the same page.
The returned HTML includes a small `<style>` for layout only. No CSS file is required.

| Available width | Default SVG |
|---|---|
| Below 448 px | 360 × 240 |
| 448 px to below 640 px | 560 × 280 |
| 640 px and up | 800 × 320 |

For custom sizes, supply a nonempty array of positive, finite dimensions in ascending
width order. Adjacent widths can differ by a factor of at most 1.5625.

```ts
import { lineY, plot, responsive } from "plotink";

const values = [42, 57, 51, 63];
const html = responsive(
  (size) => plot({ ...size, label: "Monthly sales", marks: [lineY(values)] }),
  [{ width: 320, height: 200 }, { width: 480, height: 240 }],
);
```

Each larger SVG takes over at 80% of its design width. The widest stops growing at
125%. The smallest stays visible when container queries are unavailable or the style
is blocked. Give shrink-to-fit parents a width. Each size adds SVG bytes to the page,
so a single SVG often suffices for a small chart without axes.

The renderer must return trusted SVG markup. It runs repeatedly, so pass reusable
data such as an array. When every render returns `""`, the wrapper returns `""` too.
A mix of empty and nonempty renders throws. Give repeated charts with fades or glows
a distinct `id` per placement to keep their SVG masks independent.

### Content Security Policy

If the page restricts inline styles, `responsiveCSS(sizes?)` returns the exact CSS text
inside the style element. Hash it once per size list and include the hash in your
policy. For example, a Bun server using the default sizes can calculate the directive
at startup.

```ts
import { responsiveCSS } from "plotink";

const hash = new Bun.CryptoHasher("sha256").update(responsiveCSS()).digest("base64");
const styleSrc = `style-src 'self' 'sha256-${hash}'`;
```

Pass the same custom sizes to both functions. The CSS is independent of chart data.
Recalculate hashes when changing versions or sizes and preserve the inline text
exactly when serving the page. See [MDN’s style-src reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src).

## Plot API

`plot(options)` returns `""` when no mark is drawable, including a line without two
consecutive valid points. A single dot can draw on its own. Invalid options throw
a `TypeError` or `RangeError` starting with `plotink: `. Missing values create gaps.
For dates use `Date` objects, and convert empty numeric fields to `null` before plotting.

| Option | Meaning |
|---|---|
| `width`, `height` | Size in viewBox units (CSS px at design size). Required. |
| `marks` | Array of marks, drawn in order. |
| `label` | Accessible name (`role="img"`); without it the chart is `aria-hidden`. |
| `description` | Text for `<desc>`, `false`, or a function `(f) => string` given formatters (below). Labelled lines and areas can generate a default description. |
| `x`, `y` | Scale options, below. |
| `locale` | BCP 47 tag for tick labels, default `"en-US"`; unsupported tags fall back. Dates are always Gregorian, in the locale's words and digits. |
| `font` | `{ size, metrics }`: tick text size (default 12.5) and the width table used to size the y gutter and thin labels on both axes: `import { sans, mono }`, or your own (see Font metrics). |
| `margin` | `{ top, right, bottom, left }` floors. |
| `stretch` | For sparklines: margins 0, no axes or grid, `preserveAspectRatio="none"` and strokes that keep their width as the chart stretches to its box. `dot` is not allowed. |
| `className`, `id` | Extra root class and prefix for SVG definition ids. |

Scale options (`x`, `y`): `type` (`"linear"` or `"log"`; x also `"utc"` and `"band"`),
`domain` (`[min, max]`, numbers or Dates; a band x takes the list of keys), `nice` (`true`
or a tick count), `zero`, `inset` (pixels kept clear at both ends of the range), `ticks` (a
count hint, or an explicit array), `tickFormat(value, index, defaultLabel)`, `axis`, `grid`;
on a band x also `padding`, `paddingInner` (0–1) and `paddingOuter` (≥ 0), default 0.1.
Defaults follow Observable Plot: the domain is the data's extent, there is no `nice`, and
the grid is on for y and off for x. An inset at least half the smallest plot the options
can give throws a `RangeError`, whatever the data. Sizes (`width`, `height`, `font.size`,
a dot's `r`) go up to 1e6 px and a `ticks` count up to 1e4; past that, a `RangeError`.

- **Scale type** is inferred as in Plot: an explicit `type`, then `"band"` when a `barY`
  is on x, then a Date `domain`, then `"utc"` if any x channel holds Dates, else
  `"linear"`. Numbers on a utc scale are epoch milliseconds. Strings (and booleans) on x are
  categorical: they draw as `barY` keys; on other marks they throw "not supported yet". On
  y numeric strings such as `"3"` become numbers. Non-numeric strings create gaps.
  Pass Dates, not date strings (`new Date("2024-01-01")` when reading a CSV). Also errors:
  a string channel on an explicit utc scale, a `line`, `areaY`, `dot` or rule on a band
  x (with a `barY` beside it, say), and an explicit band `domain` that mixes strings,
  numbers and Dates. In data, band keys take the kind of the first key; keys of another
  kind are gaps.
- **Band axes** label each key at its band's centre: strings as written, numbers in your
  locale, Dates as one-line time labels (`1 Jan`, `2`, …). Keys are sorted (numbers and
  Dates ascending, strings by code point) unless you pass a `domain` list. As in Plot every
  key is labelled; when the labels collide they are thinned to every k-th key, and a
  numeric `ticks` picks every ceil(n / ticks)-th. Bars are pixel-aligned when that wastes
  at most 30 px (Plot's rule).
- **Log scales** take positive domains only (a bound ≤ 0 throws); non-positive values are
  missing. Ticks and their labels follow d3's (`1`, `2`, `5`, `10`…, thinned to the
  labelled ones), printed exactly, compact from 10,000 (`10K`) and scientific below 1e-4
  or from 1e15. `tickFormat` is called only for labelled ticks. A `barY` or `areaY` on log
  rises from the frame bottom.
- **Time ticks and labels** are d3's UTC ticks with Plot's labels, rendered by `Intl` in
  your `locale`: `Jan`, `Feb`… with the year on a second line at the first tick and where
  it changes; days with the month; hours with the date. Unlike Plot, minute ticks put the
  date (not AM/PM) on the second line, and years before 1 print as `-000400`, `0000`.
- **Number labels** use d3's precision with a real minus sign (−) and no −0; when they
  would be wider than 7 characters and reach 10,000, they switch to compact notation
  (`1.5M`) with the fewest decimals (0–3) at which every label is exact and distinct. When
  no such form exists (ticks like `12,345,679.5`), the labels stay fixed.
- **Explicit `ticks` arrays** on continuous scales take finite numbers or valid Dates.
  Band axes accept keys, including strings. Out-of-domain ticks are dropped and the
  remainder appear in scale order.
- **`tickFormat`** on a utc scale receives a `Date`, and `defaultLabel` is what would render
  (`"Jan\n2024"` for a two-line label). Include a `"\n"` in the result to make two lines.

**Precision for explicit ticks.** A linear axis uses the domain and a count of 10 to
choose the default precision for an array of ticks, as in Plot. On a domain of 0–1,
the tick at 0.25 can read `0.3`. To keep quarter points, format the numeric tick value
directly. Here the data are already percentages and 0.25 should read `0,25 %`.

```ts
import { lineY, plot } from "plotink";

const ticks = [0, 0.25, 0.5, 0.75, 1];
const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const svg = plot({
  width: 720,
  height: 260,
  locale: "es-AR",
  y: { ticks, tickFormat: (value) => number.format(Number(value)) + " %" },
  marks: [lineY(ticks)],
});
```

**Layout.** Margins come from your options and the axes, never from the labels, except the
left gutter, which is sized to the widest y label (at most 40% of the width). Labels are
measured with `font.metrics`, then thinned until they fit: every label stays inside the
viewBox, labels on one axis keep half a font size apart, and x labels never touch y labels.
The first and last x labels slide inward rather than overflow. When a chart is too short
for its labels (the plot would be under two font sizes tall), the year line goes first,
then the x axis; with too few labels to say anything (under two), an axis shows none and
keeps its grid. Explicit `ticks` arrays are thinned by keeping every k-th value. A size
that leaves no plot even before labels (at the default font and margins, a height of 42.5 or
less) throws a `RangeError`.

**Font metrics.** Labels are measured, not rendered, so the library needs each character's
width. The default `sans` table covers Arial, Helvetica, Liberation Sans and Noto Sans.
Use `mono` for monospace faces. For another tick font, run the following command in
a checkout of this repository with development dependencies installed. Pass the result
as `font.metrics` in place of `mono` below.

```sh
bun scripts/metrics.ts path/to/YourFont.ttf   # prints { widths: new Float32Array([...]), fallback }
```

```ts
import { lineY, mono, plot } from "plotink";

const svg = plot({
  width: 360, height: 240,
  font: { size: 12, metrics: mono },
  marks: [lineY([5, 8, 6, 9])],
});
```

Several font files give the per-glyph maximum, safe for whichever the browser picks.

### Marks

Every mark takes `data` (any iterable, read once) and options. Channels (`x`, `y`, `y1`,
`y2`) are field names or functions `(d, i) => value`. Missing values (null, undefined, NaN,
±Infinity, invalid Dates) are gaps. Marks accept `stroke`, `strokeWidth`, `strokeOpacity`,
`strokeDasharray`, `opacity` and `className`. Areas, bars and dots also accept `fill` and
`fillOpacity`.

- **`line(data, { x, y, curve })`**: a line through each `(x, y)`, in data order. x may be
  numbers or Dates. `curve` is `"linear"` (default), `"monotone-x"` or `"step-after"`, as
  d3-shape draws them.
- **`lineY(values, options?)`**: a line through `(index, value)`. Values are coerced like
  Plot's (`Number(x)`): an empty string becomes 0, not a gap, so map `""` to `null` first
  if your CSV uses it for missing values.
- **`areaY(data, { x, y })`** fills from y = 0 to y (0 joins the y domain, as Plot's
  stack does), or **`{ x, y1, y2 }`** between two edges. `baseline: "frame"` fills to the
  plot's bottom instead; `fade: true` fades the fill from opaque at the top to clear at
  the bottom. Takes `curve`.
- **`barY(data, { x, y })`**: one bar per datum on a band x, from 0 to y (negative bars go
  down). With numbers alone, `barY([3, 5, 2])` uses the index as x. Rows sharing a key
  overlap; bars are never stacked.
- **`dot(data, { x, y, r })`**: a circle per point, radius `r` (default 3), stroked like
  Plot's unless you give a `fill`. `glow: true` adds a soft halo and a centre circle
  with `class="chart-dot-core"` and `fill="none"`. Set its fill to your page background
  to show the centre.
- **`ruleX(values)`, `ruleY(values)`**: lines across the plot at each value; the values
  join their scale's domain (`ruleY([0])` keeps 0 in view).

```ts
import { areaY, dot, line, plot } from "plotink";

const d = [
  { date: new Date("2026-01-01"), lower: 3, upper: 6, rate: 4 },
  { date: new Date("2026-02-01"), lower: 4, upper: 7, rate: 6 },
  { date: new Date("2026-03-01"), lower: 4, upper: 8, rate: 5 },
];
const last = d.at(-1)!;
const svg = plot({
  width: 720, height: 260, label: "Rate", y: { inset: 6 },
  marks: [
    areaY(d, { x: "date", y1: "lower", y2: "upper", fillOpacity: 0.1 }),
    line(d, { x: "date", y: (r) => (r.lower + r.upper) / 2, strokeDasharray: "2 4" }),
    line(d, { x: "date", y: "rate", curve: "monotone-x" }),
    dot([last], { x: "date", y: "rate", glow: true, fill: "currentColor" }),
  ],
  description: (f) => `Rate ${f.y(last.rate)} on ${f.x(last.date)}.`,
});
```

**Sparklines.** With `stretch`, a line at the top or bottom of the data sits on the
edge of the box and half its stroke is cut; `y: { inset: 2 }` (about the stroke width)
keeps it whole. Bars on a log y start at the bottom of the frame, so the bar at the
domain's minimum has no height: give `y.domain` a lower bound below your data.

**Ids.** Fades and glows use `<defs>` with ids derived from the chart content.
Identical charts share the same ids. A copy inside a
`display: none` parent breaks that sharing: browsers paint no mask from a hidden def, so
when the same chart renders twice and one copy may be hidden (tabs, a desktop and a mobile
variant), give each render its own `id` (`/^[A-Za-z][\w-]*$/`), which is prefixed to the
hash.

**Description formatters.** A function `description` receives `f.x(value)` and
`f.y(value)`: Dates as `Jan 5, 2024` (UTC, in your locale), numbers at two more decimals
than the y ticks, or compact (`12.3M`) on a log y or in the number labels' compact range (fixed labels over
7 characters that reach 10,000); with fewer than two y ticks, at the precision ten ticks
over the y domain would have. A missing value prints `""`.

**Default description.** A labelled chart without `description` gets one from its first
`line`, `lineY` or `areaY` with a `y`, over the points it draws:
`Sell price. Jan 1, 2024 (1,000.00) – Dec 30, 2024 (1,280.07). 939.12 – 1,437.87.` (first
and last point, then the y range). When x is the row index (`lineY`, or no `x`), the x
values are left out: `Sell price. 1,000.00 – 1,280.07. 939.12 – 1,437.87.`
Pass `description: false` for none.

**Large series.** `line`, `lineY` and `areaY` with more than two points per unit of the
plot's inner width (`width` less the margins) are thinned before they are written: within each column one unit wide, the path keeps the
first and last point and every edge's lowest and highest, so peaks, dips and gaps survive
and the SVG grows with the chart's width, not the data (a 50,000-point walk at 720 wide writes
about 2,500 vertices). The line looks the same. A dense, noisy area fill renders more solid:
its hairline tips, nearly invisible unthinned, become whole vertices, so one-sample spikes
show as full-height slivers. Thinning follows x order:
unsorted x is drawn as given, so sort your data if x is not already ordered. Points closer
than a unit apart but separated by gaps are all kept. A column is one unit of `width`: under
`stretch`, set `width` near the displayed width, or a chart shown much wider shows less
detail. Points outside an explicit x domain are thinned in their own columns, not clamped,
so they still add to the path.

## Presets

Each preset calls `plot()` and returns one SVG, or `""` when nothing can be drawn.

```ts
import { bars, lineChart, multiLineChart, sparkline } from "plotink";

const north = [{ x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 4 }];
const south = [{ x: 1, y: 4 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
const size = { width: 720, height: 260 };

const trend = lineChart(north, { ...size, label: "North", x: "x", y: "y" });
const comparison = multiLineChart(
  [
    { data: north, color: "#195b87", label: "North" },
    { data: south, color: "#a33c19", label: "South" },
  ],
  { ...size, label: "Growth rates", suffix: "%" },
);
const spark = sparkline([4, 6, 5, 8, null, 9], { label: "Last week" });
const changes = bars([3, -1, 4, 2], { color: "currentColor" });
```

- Shared options: `width`, `height` (required, except `sparkline`/`bars`: 120 × 32),
  `label`, `description`, `locale`, `className`, `id`, and `font` (not on `sparkline`/`bars`).
  `color` sets fill and stroke and defaults to `currentColor`. For `multiLineChart`, set
  `color` on each series. `lineChart` also accepts `log: true`.
- `lineChart` draws an area to the bottom, a smooth line and a glowing dot on the **last
  present point**: the last point the line itself draws, i.e. the last row whose y is a
  finite number (> 0 on `log`) and whose x the line reads as present (a Date series reads
  a string x as missing; a number series coerces `"3"` to 3). With only one
  such point there is no line or area, but the dot still draws: `lineChart` returns `""`
  only when no point is present.
- `multiLineChart` takes `{ data: { x, y }[], color?, label? }` series and draws one line
  and dot per series, in order. A series is drawn exactly when
  `line(s.data, { x: "x", y: "y" }).drawable` is true (two consecutive present points);
  build your legend with the same test so it matches. (One exception: when some series has
  Date x, a number x past the Date range, ±8.64e15 ms, is missing, and a series left with
  no two consecutive points in range is not drawn.) Its default description lists the
  drawn series' labels (or `Series n`, by input position) with their last values. A
  `suffix` such as `"%"` follows each y tick label and each of those values. A custom
  `description` controls its own units.
- `bars` emphasizes the last bar and adds a zero line when a value is negative.
- `sparkline` and `bars` stretch to their box's width and height: give the box (a table
  cell or a `div`) a height and set the SVG width and height to 100% in CSS.
- Default descriptions (labelled, no `description`) come from a line or area: `lineChart`,
  `sparkline` and `multiLineChart` (its own wording) get one; `bars`, and a `lineChart`
  with a single point, do not. Pass `description` to say more.

## Styling

The SVG uses `currentColor` by default. These example rules suit a white page.

```css
.article .chart { display: block; width: 100%; height: auto; color: #195b87; }
.article .chart-stretch { height: 100%; }
.article .chart-axis { fill: #444; fill-opacity: 1; }
.article .chart-grid { stroke: #ddd; stroke-opacity: 1; }
.article .chart-dot-core { fill: white; }
```

SVG presentation attributes provide overridable defaults. Marks accept `className` and
paint options. The root carries `chart` and optionally `chart-stretch`. Other hooks include
`chart-line`, `chart-area`, `chart-bar`, `chart-dot`, `chart-dot-core`, `chart-rule`,
`chart-grid`, `chart-zero`, `chart-axis`, `chart-axis-x`, `chart-axis-y` and `chart-tick`.
Choose the font family in your CSS and pass matching metrics and size through `font`
so the renderer can fit the labels. For a stretching sparkline, give its box a height
and set the SVG's width and height to 100%.

## Standalone

```ts
import { lineY, plot, standalone } from "plotink";

const svg = plot({ width: 720, height: 260, marks: [lineY([5, 8, 6, 9])] });
const file = standalone(svg); // Serve as image/svg+xml.
const branded = standalone(svg, ".chart { color: #195b87 }");
```

`standalone(svg)` adds the SVG namespace and intrinsic dimensions from the viewBox.
It no longer embeds a default theme. To style an image used through `<img>`, pass your
own trusted CSS as the second argument. Only a nonempty CSS string adds a `<style>`
element. `standalone("")` returns `""`.

## Migrating from v0.1.0

- Remove the `stylesheet` import. `responsive()` embeds its own layout rules for both
  default and custom sizes. Add a CSP hash where required.
- Set colours and fonts on your page. Replace `--chart-surface` with a fill rule on
  `.chart-dot-core`. For standalone files, pass any desired theme explicitly.
- `multiLineChart` includes `suffix` in its default accessible description. Custom
  descriptions still control their own units.

## Development

```sh
bun run gate            # typecheck, lint, tests, size ceiling, bench --check (speed targets, vertex bounds)
bun run gallery         # writes gallery/index.html, scheme.html, embed.svg (--serve to serve them; PORT=…)
bun run bench           # render-time workloads
PLOTINK_LONG=1 bun test #  oracle tests at their long budgets
```

Licensed under the [MIT License](LICENSE).
