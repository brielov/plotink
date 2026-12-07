# charts-svg

Server-side SVG charts for TypeScript. Observable Plot's model (marks on a plot), a
d3-canonical engine, CSS-only theming, zero runtime dependencies.

> Status: early development (milestone 2 of 6). `plot` with `line` and `lineY`, linear
> and UTC time scales. The API below is what works today.

Not published to npm. Once tagged, install from GitHub pinned to a tag:

```sh
bun add github:brielov/charts-svg#<tag>
```

## Usage

```ts
import { line, lineY, plot } from "charts-svg";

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
  `standalone()`, which arrives in a later milestone.
- When nothing can be drawn (no data, a single point, all values missing), `plot()`
  returns `""`, so you can skip the figure. Bad options throw errors starting
  `charts-svg: `; data never throws.
- Colours come from CSS: everything is painted with `currentColor`, so the chart takes the
  text colour of its container. Classes (`chart`, `chart-line`, `chart-grid`, `chart-zero`,
  `chart-axis`, `chart-tick`) let you restyle it.

### `plot(options)`

| Option | Meaning |
|---|---|
| `width`, `height` | Size in viewBox units (CSS px at design size). Required. |
| `marks` | Array of marks, drawn in order. |
| `label` | Accessible name (`role="img"`); without it the chart is `aria-hidden`. |
| `description` | Text for `<desc>`, or `false`. |
| `x`, `y` | Scale options, below. |
| `locale` | BCP 47 tag for tick labels, default `"en-US"`; unsupported tags fall back. |
| `font` | `{ size, metrics }`: tick text size (default 12.5) and the width table used to size the y gutter and thin labels on both axes: `import { sans, mono }`, or your own (see Font metrics). |
| `margin` | `{ top, right, bottom, left }` floors. |
| `className`, `id` | Extra root class; prefix for def ids. |

Scale options (`x`, `y`): `type` (`"linear"` or `"utc"`; time scales are x only so far),
`domain` (`[min, max]`, numbers or Dates), `nice` (`true` or a tick count), `zero`,
`ticks` (a count hint, or an explicit array of numbers or Dates), `tickFormat(value, index,
defaultLabel)`, `axis`, `grid`. Defaults follow Observable Plot: the domain is the data's
extent, there is no `nice`, and the grid is on for y and off for x.

- **Scale type** is inferred as in Plot: an explicit `type`, then a Date `domain`, then
  `"utc"` if any x channel holds Dates, else `"linear"`. Numbers on a utc scale are epoch
  milliseconds. Strings (and booleans) are categorical, which arrives with band scales
  (milestone 3); until then they throw "a band scale is not supported yet". Pass Dates, not
  date strings: unlike Plot, a string channel on an explicit utc scale is an error.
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
import { plot } from "charts-svg";
plot({ ..., font: { size: 12, metrics: yourTable } });
```

Several font files give the per-glyph maximum, safe for whichever the browser picks.

### `line(data, { x, y, ...style })`

A line through each datum's `(x, y)`, in data order. `x` and `y` are field names or
functions `(d, i) => value`; `data` is read once. x may be numbers or Dates; y is
coerced like `lineY`. Missing values (null, undefined, NaN, invalid Dates) break the line.

### `lineY(values, style?)`

A line through `(index, value)`. Values are coerced like Plot's (`Number(x)`), and
`null`, `undefined` and `NaN` break the line. As in Plot, an empty string
becomes 0, not a gap: map `""` to `null` first if your CSV uses it for missing values. Style: `stroke`, `strokeWidth`,
`strokeOpacity`, `strokeDasharray`, `opacity`, `className`.

## Development

```sh
bun run gate            # typecheck, lint, tests, size
bun run gallery         # writes gallery/index.html (add --serve to serve it; PORT=…)
bun run bench           # render-time workloads
CHARTS_SVG_LONG=1 bun test   # oracle tests at their long budgets
```

Design: `docs/architecture.md`. License: MIT.
