/** Render-time workloads. Median of repeated runs after warm-up; results go to docs/perf-log.md. */
import { areaY, barY, line, lineY, plot } from "../src/index.ts";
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
