/** Charts shown in the gallery, light and dark. Each entry is a title and a render. */
import { areaY, barY, dot, line, lineY, plot, ruleY } from "../src/index.ts";

const day = (i: number) => 1000 + 200 * Math.sin(i / 30) + 40 * Math.sin(i / 4) + i;

export const fixtures: [title: string, svg: () => string][] = [
  [
    "lineY, 365 points, 720×260",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Daily",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i)))],
      }),
  ],
  [
    "lineY with gaps and a lone point",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Gaps",
        marks: [lineY([3, 4, 6, null, 5, null, 7, 8, 6, 9, null, null, 10, 9, 11])],
      }),
  ],
  [
    "negative values: zero rule",
    () =>
      plot({
        width: 720,
        height: 260,
        label: "Signed",
        marks: [lineY(Array.from({ length: 120 }, (_, i) => 40 * Math.sin(i / 12) + 5))],
      }),
  ],
  [
    "nice: true, x grid, es-AR",
    () =>
      plot({
        width: 720,
        height: 260,
        locale: "es-AR",
        x: { grid: true },
        y: { nice: true },
        label: "Niced",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i) * 1000))],
      }),
  ],
  [
    "narrow 320×200",
    () =>
      plot({
        width: 320,
        height: 200,
        label: "Narrow",
        marks: [lineY(Array.from({ length: 365 }, (_, i) => day(i)))],
      }),
  ],
  [
    "huge labels dropped (degrade)",
    () => plot({ width: 320, height: 160, label: "Huge", marks: [lineY([0, 3e59, 1e60])] }),
  ],
  ...signOff(),
  ...marks(),
];

/**
 * The M2 axis sign-off (D10 two-line time labels, D13 compact numbers): a 1-year and a
 * 15-year daily series at the three Goal sizes, in en-US and es-AR.
 */
function signOff(): [string, () => string][] {
  const DAY = 864e5;
  const daily = (years: number, scale: number) =>
    Array.from({ length: Math.round(365.25 * years) }, (_, i) => ({
      date: new Date(Date.UTC(2011, 0, 1) + i * DAY),
      sell: scale * (1000 + 200 * Math.sin(i / 60) + 40 * Math.sin(i / 7) + i * 0.4),
    }));
  const out: [string, () => string][] = [];
  for (const [years, scale] of [
    [1, 1],
    [15, 1000],
  ] as const)
    for (const [width, height] of [
      [360, 240],
      [560, 280],
      [800, 320],
    ] as const)
      for (const locale of ["en-US", "es-AR"]) {
        const rows = daily(years, scale);
        out.push([
          `sign-off: ${years}-year daily, ${width}×${height}, ${locale}`,
          () =>
            plot({
              width,
              height,
              locale,
              label: `${years}-year daily`,
              marks: [line(rows, { x: "date", y: "sell" })],
            }),
        ]);
      }
  return out;
}

/** M3: the scenario 3 band chart, a coloured sparkline table, bars, log y, dots and rules. */
function marks(): [string, () => string][] {
  const DAY = 864e5;
  const d = Array.from({ length: 90 }, (_, i) => {
    const mid = 40 + 6 * Math.sin(i / 14) + i * 0.08;
    const half = 3 + 1.5 * Math.sin(i / 9);
    return {
      date: new Date(Date.UTC(2024, 0, 1) + i * DAY),
      lower: mid - half,
      upper: mid + half,
      rate: mid + half * 0.8 * Math.sin(i / 3),
    };
  });
  const last = d.at(-1)!;
  const bandChart = () =>
    plot({
      width: 720,
      height: 260,
      label: "Rate within its band",
      y: { inset: 6 },
      marks: [
        areaY(d, {
          x: "date",
          y1: "lower",
          y2: "upper",
          fill: "var(--band, currentColor)",
          fillOpacity: 0.1,
        }),
        line(d, {
          x: "date",
          y: (r) => (r.lower + r.upper) / 2,
          strokeDasharray: "2 4",
          className: "mid",
        }),
        line(d, { x: "date", y: "upper", stroke: "var(--upper, #cf222e)", strokeDasharray: "6 3" }),
        line(d, { x: "date", y: "lower", stroke: "var(--lower, #1a7f37)", strokeDasharray: "6 3" }),
        line(d, { x: "date", y: "rate", curve: "monotone-x", stroke: "var(--accent, #0969da)" }),
        dot([last], { x: "date", y: "rate", glow: true, fill: "var(--accent, #0969da)" }),
      ],
      description: (f) =>
        `Rate ${f.y(last.rate)} on ${f.x(last.date)}, within ${f.y(last.lower)} – ${f.y(last.upper)}.`,
    });
  const series = (seed: number, n = 30) =>
    Array.from(
      { length: n },
      (_, i) => 10 + 4 * Math.sin(i / (3 + seed)) + seed * Math.cos(i / 5) + i * (seed - 2) * 0.1,
    );
  const spark = (values: number[]) =>
    plot({
      width: 120,
      height: 32,
      stretch: true,
      label: "Trend",
      y: { inset: 2 },
      marks: [
        areaY(values, { baseline: "frame", fade: true, fillOpacity: 0.3, curve: "monotone-x" }),
        lineY(values, { curve: "monotone-x", strokeWidth: 1.5 }),
      ],
    });
  const bars = (values: number[]) => {
    const n = values.length;
    return plot({
      width: 120,
      height: 32,
      stretch: true,
      label: "Bars",
      x: { paddingInner: 0.2 },
      marks: [
        barY(
          values.slice(0, -1).map((v, i) => ({ i, v })),
          { x: "i", y: "v", opacity: 0.35 },
        ),
        barY([{ i: n - 1, v: values.at(-1)! }], { x: "i", y: "v" }),
        ...(Math.min(...values) < 0 ? [ruleY([0], { className: "chart-zero" })] : []),
      ],
    });
  };
  // A table: each row's colour comes from CSS `color`, through currentColor.
  const table = () => {
    const colours = ["#0969da", "#cf222e", "#1a7f37", "#8250df"];
    const rows = colours.map((c, k) => {
      const v = series(k);
      const signed = v.slice(0, 12).map((x, i) => x - 11 + (i % 3) * 0.5);
      return `<tr style="color:${c}"><th>${c}</th><td style="width:120px">${spark(v)}</td><td style="width:120px">${bars(signed)}</td></tr>`;
    });
    return `<table class="sparks"><tr><th>colour</th><th>sparkline</th><th>bars</th></tr>${rows.join("")}</table>`;
  };
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return [
    ["Scenario 3: the band chart from marks, 720×260", bandChart],
    ["Sparklines and bars in a table, coloured by CSS color (stretch)", table],
    [
      "barY: string keys, negative values, 720×260",
      () =>
        plot({
          width: 720,
          height: 260,
          label: "Monthly change",
          marks: [
            barY(
              months.map((k, i) => ({ k, v: 8 * Math.sin(i / 2) + 2 })),
              { x: "k", y: "v" },
            ),
          ],
        }),
    ],
    [
      "barY: 100 date keys, thinned labels",
      () =>
        plot({
          width: 720,
          height: 260,
          label: "Daily volume",
          marks: [
            barY(
              Array.from({ length: 100 }, (_, i) => ({
                t: new Date(Date.UTC(2024, 0, 1) + i * DAY),
                v: 50 + 30 * Math.sin(i / 7),
              })),
              { x: "t", y: "v" },
            ),
          ],
        }),
    ],
    [
      "log y: 1 to 1e7, area to the frame, glow dot",
      () => {
        const g = Array.from({ length: 120 }, (_, i) => ({
          i,
          v: 10 ** (i / 17) * (1 + 0.3 * Math.sin(i)),
        }));
        return plot({
          width: 720,
          height: 260,
          label: "Growth",
          y: { type: "log", inset: 8 },
          marks: [
            areaY(g, {
              x: "i",
              y: "v",
              baseline: "frame",
              fade: true,
              fillOpacity: 0.2,
              curve: "monotone-x",
            }),
            line(g, { x: "i", y: "v", curve: "monotone-x", strokeWidth: 1.75 }),
            dot([g.at(-1)!], { x: "i", y: "v", glow: true, fill: "currentColor" }),
          ],
        });
      },
    ],
    [
      "dots, rules and step curves, 480×200",
      () => {
        const p = Array.from({ length: 24 }, (_, i) => ({
          x: i,
          y: Math.round(10 * Math.sin(i / 3)),
        }));
        return plot({
          width: 480,
          height: 200,
          label: "Steps",
          marks: [
            ruleY([0, 5], { strokeDasharray: "3 3", strokeOpacity: 0.5 }),
            line(p, { x: "x", y: "y", curve: "step-after" }),
            dot(p, { x: "x", y: "y", r: 2.5 }),
          ],
        });
      },
    ],
    [
      "large series: 50,000-point walk, thinned, 720×260",
      () => plot({ width: 720, height: 260, label: "Walk", marks: [lineY(walk(50_000, 0))] }),
    ],
    [
      "large series: 20,000 points with gaps",
      () => plot({ width: 720, height: 260, label: "Gappy", marks: [lineY(walk(20_000, 0.002))] }),
    ],
    [
      "large series: descending x, 30,000 points",
      () => {
        const v = walk(30_000, 0);
        const rows = v.map((y, i) => ({ x: v.length - i, y }));
        return plot({
          width: 720,
          height: 260,
          label: "Descending",
          marks: [line(rows, { x: "x", y: "y" })],
        });
      },
    ],
    [
      "large series: band (y1, y2), 30,000 points",
      () => {
        const v = walk(30_000, 0);
        const rows = v.map((y, i) => ({ i, lo: y! - 4 - 3 * Math.sin(i / 700), hi: y! + 4 }));
        return plot({
          width: 720,
          height: 260,
          label: "Band",
          marks: [
            areaY(rows, { x: "i", y1: "lo", y2: "hi", fillOpacity: 0.4, curve: "monotone-x" }),
          ],
        });
      },
    ],
    [
      "large series: stretch, 100,000 points, 600×120",
      () =>
        plot({
          width: 600,
          height: 120,
          stretch: true,
          label: "Stretch",
          marks: [lineY(walk(100_000, 0))],
        }),
    ],
  ];
}

/** A deterministic random walk (mulberry32); `gaps` is the share of nulls. */
function walk(n: number, gaps: number): (number | null)[] {
  let seed = 0x2f6b;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  let v = 0;
  return Array.from({ length: n }, () => (next() < gaps ? null : (v += next() - 0.5)));
}
