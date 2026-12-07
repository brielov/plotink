# charts-svg

Server-side SVG charts for TypeScript. Observable Plot's model (marks on a plot), a
d3-canonical engine, CSS-only theming, zero runtime dependencies.

> Status: early development (milestone 1 of 6). Only `plot` with `lineY` and linear
> scales exists so far. The API below is what works today.

Not published to npm. Once tagged, install from GitHub pinned to a tag:

```sh
bun add github:brielov/charts-svg#<tag>
```

## Usage

```ts
import { lineY, plot } from "charts-svg";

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
| `font` | `{ size, metrics }`: tick text size (default 12.5) and width table (`sans`, `mono`, or your own `{ widths, fallback }`) used to fit the y gutter. |
| `margin` | `{ top, right, bottom, left }` floors. |
| `className`, `id` | Extra root class; prefix for def ids. |

Scale options (`x`, `y`): `domain` (`[min, max]`), `nice` (`true` or a tick count),
`zero`, `ticks` (count hint), `tickFormat(value, index, defaultLabel)`, `axis`, `grid`.
Defaults follow Observable Plot: the domain is the data's extent, there is no `nice`, and
the grid is on for y and off for x.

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
