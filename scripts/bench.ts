/** Render-time workloads. Median of repeated runs after warm-up; results go to docs/perf-log.md. */
import { areaY, barY, dot, line, lineY, plot } from "../src/index.ts";
import type { Mark, PlotOptions } from "../src/index.ts";

function series(n: number): number[] {
  return Array.from(
    { length: n },
    (_, i) => 1000 + 200 * Math.sin(i / 30) + 50 * Math.sin(i / 3) + i / 10,
  );
}

function median(run: () => void, runs: number, warmup: number): number {
  for (let i = 0; i < warmup; i++) run();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = Bun.nanoseconds();
    run();
    times.push((Bun.nanoseconds() - t) / 1e6);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)]!;
}

function daily(n: number): { date: Date; sell: number }[] {
  const values = series(n);
  return values.map((sell, i) => ({ date: new Date(Date.UTC(2011, 0, 1) + i * 864e5), sell }));
}

const year = series(365);
const yearRows = daily(365);
const fifteenRows = daily(5475);
const large = series(100_000);
const spark = series(30);
const band = daily(365).map((r, i) => ({
  date: r.date,
  lower: r.sell - 20 - 5 * Math.sin(i / 9),
  upper: r.sell + 20 + 5 * Math.sin(i / 9),
  rate: r.sell + 15 * Math.sin(i / 3),
}));
const multi = [0, 1, 2].map((k) => series(1825).map((y, x) => ({ x, y: y + k * 40 })));
const bars = series(500).map((v, i) => ({ i, v: v - 1000 }));
// Data is generated outside the timing; the timed run builds the marks and renders, as a
// server does per request.
const at =
  (marks: () => Mark[], width = 720, height = 260) =>
  (): PlotOptions => ({
    width,
    height,
    marks: marks(),
  });
const workloads: [name: string, options: () => PlotOptions, runs: number][] = [
  ["typical: 365 points, 720×260", at(() => [lineY(year)]), 200],
  [
    "typical utc: 365 Date rows, 720×260 (target < 1 ms)",
    at(() => [line(yearRows, { x: "date", y: "sell" })]),
    200,
  ],
  [
    "utc 15-year daily: 5475 Date rows, 800×320 (recorded only)",
    at(() => [line(fifteenRows, { x: "date", y: "sell" })], 800, 320),
    50,
  ],
  ["large: 100k points, 720×260 (unthinned until M4)", at(() => [lineY(large)]), 20],
  [
    "sparkline: 30 points, 120×32, stretch (target < 0.1 ms)",
    () => ({
      width: 120,
      height: 32,
      stretch: true,
      y: { inset: 2 },
      marks: [
        areaY(spark, { baseline: "frame", fade: true, curve: "monotone-x" }),
        lineY(spark, { curve: "monotone-x", strokeWidth: 1.5 }),
      ],
    }),
    1000,
  ],
  [
    "band chart: 4 channels × 365, 720×260 (target < 2 ms)",
    () => ({
      width: 720,
      height: 260,
      label: "Rate",
      y: { inset: 6 },
      marks: [
        areaY(band, { x: "date", y1: "lower", y2: "upper", fillOpacity: 0.1 }),
        line(band, { x: "date", y: (r) => (r.lower + r.upper) / 2, strokeDasharray: "2 4" }),
        line(band, { x: "date", y: "upper", strokeDasharray: "6 3" }),
        line(band, { x: "date", y: "lower", strokeDasharray: "6 3" }),
        line(band, { x: "date", y: "rate", curve: "monotone-x" }),
        dot([band.at(-1)!], { x: "date", y: "rate", glow: true, fill: "currentColor" }),
      ],
    }),
    200,
  ],
  [
    "multi-line: 3 × 1825, 720×260 (target < 2 ms)",
    () => ({
      width: 720,
      height: 260,
      marks: multi.flatMap((d) => [
        line(d, { x: "x", y: "y", curve: "monotone-x" }),
        dot([d.at(-1)!], { x: "x", y: "y", r: 3, fill: "currentColor" }),
      ]),
    }),
    200,
  ],
  [
    "bars: 500 bars, 720×260 (recorded only until M4)",
    at(() => [barY(bars, { x: "i", y: "v" })]),
    200,
  ],
];
for (const [name, options, runs] of workloads) {
  const ms = median(() => plot(options()), runs, Math.ceil(runs / 10));
  const bytes = plot(options()).length;
  console.log(`${name}: ${ms.toFixed(3)} ms median, ${bytes} B output`);
}
