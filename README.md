# plotink

Server-side SVG charts for TypeScript. Observable Plot's model (marks on a plot), a
d3-canonical engine, CSS-only theming, zero runtime dependencies.

Not published to npm. Install it directly from GitHub and pin to a tag:

```sh
bun add github:brielov/plotink#v0.1.0
```

> Requires Bun 1.4.0 or newer. The package ships TypeScript source.

## Usage

```ts
import { line, lineY, plot } from "plotink";

const history = [{ date: new Date("2024-01-01T00:00Z"), sell: 1012 } /* … */];
const prices = plot({
  width: 720,
  height: 260,
  label: "Daily sell price",
  marks: [line(history, { x: "date", y: "sell" })],
});

const svg = plot({
  width: 720,
  height: 260,
  label: "Daily sell price",
  marks: [lineY([1012, 1030, null, 1041, 1038])],
});
// Inline `svg` in your HTML. The chart scales to its container's width.
```

- `plot()` returns markup meant to be **inlined in HTML**: it has a `viewBox` but no
  `xmlns`, `width` or `height`. A standalone `.svg` file or `image/svg+xml` response needs
  `standalone()` (below).
- When nothing can be drawn (no data, a single point, all values missing), `plot()`
  returns `""`, so you can skip the figure. So does data whose extent spans more than
  ~1.8e308 (the span overflows; d3 would draw NaN ticks). Bad options throw errors starting
  `plotink: `. Bad values in your data (null, NaN, wrong types) are gaps and never
  throw; what throws is a channel whose kind a mark cannot draw (a string or boolean x on
  `line`, `areaY`, `dot` or rules, see Scale type; y values are read as numbers), since that is a bug in the call, not
  in the data.
- Colours come from CSS: everything is painted with `currentColor`, so the chart takes the
  text colour of its container. Classes (`chart`, `chart-line`, `chart-area`, `chart-bar`,
  `chart-dot`, `chart-rule`, `chart-grid`, `chart-zero`, `chart-axis`, `chart-tick`,
  `chart-stretch`) let you restyle it. With `stylesheet` on the page, tick labels, grid
  and the zero line take the tokens in Theming instead.

### `plot(options)`

| Option | Meaning |
|---|---|
| `width`, `height` | Size in viewBox units (CSS px at design size). Required. |
| `marks` | Array of marks, drawn in order. |
| `label` | Accessible name (`role="img"`); without it the chart is `aria-hidden`. |
| `description` | Text for `<desc>`, `false`, or a function `(f) => string` given formatters (below). With a `label` and no `description`, a default is written (below). |
| `x`, `y` | Scale options, below. |
| `locale` | BCP 47 tag for tick labels, default `"en-US"`; unsupported tags fall back. Dates are always Gregorian, in the locale's words and digits. |
| `font` | `{ size, metrics }`: tick text size (default 12.5) and the width table used to size the y gutter and thin labels on both axes: `import { sans, mono }`, or your own (see Font metrics). |
| `margin` | `{ top, right, bottom, left }` floors. |
| `stretch` | For sparklines: margins 0, no axes or grid, `preserveAspectRatio="none"` and strokes that keep their width as the chart stretches to its box. `dot` is not allowed. |
| `className`, `id` | Extra root class; prefix for def ids (see Ids). |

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
  y they are read as numbers: `"3"` draws, any other string is a gap.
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
- **Explicit `ticks` arrays** must be finite numbers or valid Dates (else `RangeError`);
  values outside the domain are dropped and the rest shown in order (Plot keeps them all).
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
width. `sans` (the default) is safe for Arial, Helvetica, Liberation Sans and Noto Sans;
`mono` for monospace faces. For another tick font, generate its table and pass it:

```sh
bun scripts/metrics.ts path/to/YourFont.ttf   # prints { widths: new Float32Array([...]), fallback }
```

```ts
import { plot } from "plotink";
plot({ ..., font: { size: 12, metrics: yourTable } });
```

Several font files give the per-glyph maximum, safe for whichever the browser picks.

### Marks

Every mark takes `data` (any iterable, read once) and options. Channels (`x`, `y`, `y1`,
`y2`) are field names or functions `(d, i) => value`. Missing values (null, undefined, NaN,
±Infinity, invalid Dates) are gaps. Style options, from Plot: `stroke`, `fill`,
`strokeWidth`, `strokeOpacity`, `fillOpacity`, `strokeDasharray`, `opacity`, `className`.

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
  Plot's unless you give a `fill`. `glow: true` adds a soft halo and a centre in
  `var(--chart-surface)`, for a latest-point marker. `stylesheet` defines `--chart-surface`
  (white, or near-black in dark mode); set it to your page background if that differs.
- **`ruleX(values)`, `ruleY(values)`**: lines across the plot at each value; the values
  join their scale's domain (`ruleY([0])` keeps 0 in view).

```ts
import { areaY, dot, line, plot } from "plotink";

// d: { date: Date; lower: number; upper: number; rate: number }[]
// A band chart, in one call: a corridor, its midline, a value line and the latest point.
const last = d.at(-1)!;
plot({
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

**Ids.** Fades and glows use `<defs>` whose ids are a hash of the chart, so two different
charts never clash and identical ones share (it is the same def). A copy inside a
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

Each preset is one `plot()` call (shown in `docs/architecture.md`, §Chart kinds) and
returns one SVG, or `""` when nothing can be drawn.

```ts
import { bars, lineChart, multiLineChart, sparkline } from "plotink";

lineChart(history, { width: 720, height: 260, label: "Sell price", x: "date", y: "sell" });
multiLineChart(
  [
    { data: usd, color: "var(--usd)", label: "USD" },
    { data: eur, color: "var(--eur)", label: "EUR" },
  ],
  { width: 720, height: 260, label: "Rates", suffix: "%" },
);
sparkline([4, 6, 5, 8, null, 9], { label: "Last week" }); // 120 × 32, stretches to its box
bars([3, -1, 4, 2], { color: "var(--accent)" });
```

- Shared options: `width`, `height` (required, except `sparkline`/`bars`: 120 × 32),
  `label`, `description`, `locale`, `className`, `id`, and `font` (not on `sparkline`/`bars`).
  `color` is the fill and stroke (default `currentColor`; leaving it out and passing
  `"currentColor"` draw the same); `lineChart` takes `log: true`.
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
  cell, a `div`) a height, e.g. `height: 32px`; with only a width, the chart keeps its
  120:32 ratio.
- Default descriptions (labelled, no `description`) come from a line or area: `lineChart`,
  `sparkline` and `multiLineChart` (its own wording) get one; `bars`, and a `lineChart`
  with a single point, do not. Pass `description` to say more.

## Responsive

```ts
import { lineChart, responsive } from "plotink";

const opts = { label: "Sell price", x: "date", y: "sell" } as const;
const html = responsive((size) => lineChart(history, { ...opts, ...size }));
```

`responsive(render, sizes?)` calls `render` at each size (default 360×240, 560×280,
800×320) and wraps the results in one `<div>`; container queries show exactly one: the
widest whose width is at most 1.25 × the container's width, so text is drawn at 0.8–1.25 of
its size from 288 px up (narrower containers shrink the smallest). Custom `sizes` ascend,
with adjacent widths at most 1.5625× apart, and carry their own small `<style>`; the
defaults need `stylesheet`. Without container-query support every size shows. `render`
must agree with itself: all `""` gives `""`, some `""` throws (pass arrays, not one-shot
iterables, to presets inside it).

- **The same figure twice on a page** (main column and sidebar, tabs): give each copy its
  own `id` (`lineChart(data, { ...opts, id: "main", ...size })`; see Ids). Otherwise a
  copy's hidden renders can own the fade and glow masks another copy shows, and those
  paint solid.
- **Shrink-to-fit containers.** The figure is a size container, so it has no width of its
  own: in an auto-width table cell, `inline-block`, a float or a flex item, give it (or its
  box) a width, or it collapses.
- **Content-Security-Policy.** Custom `sizes` add an inline `<style>`, which a strict
  `style-src` blocks; every render then shows, stacked. Use the default sizes (their rules
  are in `stylesheet`), or allow the scoped style by its hash (it is the same for the same
  size list). Under a strict CSP, serve `stylesheet` itself from a CSS file, or allow it by
  hash too.

## Theming

Add `stylesheet` once per page (`<style>${stylesheet}</style>`). It sizes charts to their
container (`width: 100%`; stretch charts fill their box's height) and sets colour tokens
for light and dark (`prefers-color-scheme`):

| Token | Paints | Default light / dark |
|---|---|---|
| `--chart-text` | tick labels | `#57606a` / `#9198a1` |
| `--chart-grid` | grid lines | `#d0d7de` / `#30363d` |
| `--chart-zero` | the zero line | `#848d97` / `#6e7681` |
| `--chart-surface` | glow-dot centres (your page background) | `#ffffff` / `#121212` |
| `--chart-font` | tick font family | `system-ui, sans-serif` |
| `--chart-color` | marks drawn in `currentColor` | unset: the container's text colour |

Set any token on an ancestor (`.card { --chart-grid: #eee }`); the defaults have zero
specificity, so yours win. Leave `--chart-color` unset to colour charts per row through CSS
`color`.

## Standalone

```ts
import { lineChart, standalone } from "plotink";

const file = standalone(lineChart(history, { ...opts, width: 720, height: 260 }));
// Serve as image/svg+xml, or save as .svg and use in <img src>.
```

`standalone(svg, css = stylesheet)` adds `xmlns`, an intrinsic `width`/`height` from the
`viewBox`, and the CSS in a `<style>`, so the file renders on its own, light and dark,
without the host page's CSS. Inside an `<img>`, `prefers-color-scheme` is the browser's,
not the host page's. `standalone("")` is `""`. A standalone file has no container colour,
so marks default to `#0969da` (`#4493f8` in dark) unless `--chart-color` is set; for other
colours, pass your own `css`.

## Development

```sh
bun run gate            # typecheck, lint, tests, size ceiling, bench --check (speed targets, vertex bounds)
bun run gallery         # writes gallery/index.html, scheme.html, embed.svg (--serve to serve them; PORT=…)
bun run bench           # render-time workloads
PLOTINK_LONG=1 bun test #  oracle tests at their long budgets
```

Design: `docs/architecture.md`. License: MIT.
