/**
 * Render-time workloads: median of repeated runs after warm-up; results go to
 * docs/perf-log.md. With `--check` (the gate, I11), a workload with a target fails when its
 * median misses the target in three consecutive attempts, and every output is checked once:
 * non-empty when drawable, and for the thinning workloads at most k × (⌈width⌉ + 1 + g)
 * vertices per path (k = 4 per line; an area writes both edges: 8 with one, 12 with two), g the data's gaps (⌈width⌉ bounds the inner width), so a trigger that
 * never fires fails.
 */
import { responsive } from "../gallery/figure.ts";
import {
  areaY,
  barY,
  bars as barsPreset,
  dot,
  line,
  lineChart,
  lineY,
  multiLineChart,
  plot,
  sparkline,
} from "../src/index.ts";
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
const largeRows = daily(100_000);
const spark = series(30);
const band = daily(365).map((r, i) => ({
  date: r.date,
  lower: r.sell - 20 - 5 * Math.sin(i / 9),
  upper: r.sell + 20 + 5 * Math.sin(i / 9),
  rate: r.sell + 15 * Math.sin(i / 3),
}));
const multi = [0, 1, 2].map((k) => series(1825).map((y, x) => ({ x, y: y + k * 40 })));
const bars = series(500).map((v, i) => ({ i, v: v - 1000 }));
const everySecond = large.map((v, i) => (i % 2 === 1 ? Number.NaN : v));
const everyThird = large.map((v, i) => (i % 3 === 2 ? Number.NaN : v));
const descending = large.map((y, i) => ({ x: large.length - i, y }));
const constant = large.map(() => 42);
const huge = large.map((v) => v * 1e15);
const extreme = large.map((_, i) => 1e308 * (0.5 + 0.4 * Math.sin(i / 300)));
const corridor = large.map((y, i) => ({ i, lo: y - 20 - 10 * Math.sin(i / 7), hi: y + 20 }));
// Data is generated outside the timing; the timed run builds the marks and renders, as a
// server does per request.
const at =
  (marks: () => Mark[], width = 720, height = 260) =>
  (): PlotOptions => ({
    width,
    height,
    marks: marks(),
  });
interface Workload {
  name: string;
  /** The plot() call timed; or `render`, a whole render (a preset or a figure). */
  options?: () => PlotOptions;
  render?: () => string;
  runs: number;
  /** Median target in ms, checked by `--check`. */
  target?: number;
  /** Values whose gaps bound the thinned output; set on the thinning workloads. */
  thins?: readonly number[];
  /** Vertices per run in the bound: 4 (a line, the default), 8 or 12 (areas). */
  perRun?: number;
  /** The chart is "": no mark has anything to draw. */
  empty?: true;
}

const preset = { width: 720, height: 260, label: "Sell price", x: "date", y: "sell" } as const;
const series3 = multi.map((data, k) => ({ data, label: `S${k}` }));

const workloads: Workload[] = [
  {
    name: "preset lineChart: 365 Date rows, 720×260",
    render: () => lineChart(yearRows, preset),
    runs: 200,
    target: 2,
  },
  {
    name: "preset responsive(lineChart): 365 Date rows, default sizes",
    render: () => responsive((size) => lineChart(yearRows, { ...preset, ...size })),
    runs: 100,
    target: 3,
  },
  {
    name: "preset sparkline: 30 values",
    render: () => sparkline(spark, { label: "Spark" }),
    runs: 1000,
    target: 0.1,
  },
  {
    name: "preset bars: 30 values",
    render: () =>
      barsPreset(
        spark.map((v) => v - 1000),
        { label: "Bars" },
      ),
    runs: 1000,
    target: 0.1,
  },
  {
    name: "preset multiLineChart: 3 × 1825, 720×260",
    render: () => multiLineChart(series3, { width: 720, height: 260, label: "Rates", suffix: "%" }),
    runs: 200,
    target: 2,
  },
  { name: "typical: 365 points, 720×260", options: at(() => [lineY(year)]), runs: 200 },
  {
    name: "typical utc: 365 Date rows, 720×260",
    options: at(() => [line(yearRows, { x: "date", y: "sell" })]),
    runs: 200,
    target: 1,
  },
  {
    name: "utc 15-year daily: 5475 Date rows, 800×320",
    options: at(() => [line(fifteenRows, { x: "date", y: "sell" })], 800, 320),
    runs: 50,
    thins: fifteenRows.map((r) => r.sell),
  },
  {
    name: "large: 100k points, 720×260",
    options: at(() => [lineY(large)]),
    runs: 20,
    target: 20,
    thins: large,
  },
  {
    name: "preset lineChart: 100k Date rows, 720×260",
    render: () => lineChart(largeRows, preset),
    runs: 20,
  },
  {
    name: "large labelled: 100k points, default description, 720×260",
    options: () => ({ width: 720, height: 260, label: "Large", marks: [lineY(large)] }),
    runs: 20,
    thins: large,
  },
  {
    name: "sparkline: 30 points, 120×32, stretch",
    options: () => ({
      width: 120,
      height: 32,
      stretch: true,
      y: { inset: 2 },
      marks: [
        areaY(spark, { baseline: "frame", fade: true, curve: "monotone-x" }),
        lineY(spark, { curve: "monotone-x", strokeWidth: 1.5 }),
      ],
    }),
    runs: 1000,
    target: 0.1,
  },
  {
    name: "band chart: 4 channels × 365, 720×260",
    options: () => ({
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
    runs: 200,
    target: 2,
  },
  {
    name: "multi-line: 3 × 1825, 720×260",
    options: at(() =>
      multi.flatMap((d) => [
        line(d, { x: "x", y: "y", curve: "monotone-x" }),
        dot([d.at(-1)!], { x: "x", y: "y", r: 3, fill: "currentColor" }),
      ]),
    ),
    runs: 200,
    target: 2,
  },
  {
    name: "bars: 500 bars, 720×260",
    options: at(() => [barY(bars, { x: "i", y: "v" })]),
    runs: 200,
    target: 30,
  },
  {
    name: "large area: 100k, areaY (one edge), 720×260",
    options: at(() => [areaY(large, {})]),
    runs: 20,
    target: 30,
    thins: large,
    perRun: 8,
  },
  {
    name: "large band: 100k, areaY y1/y2, 720×260",
    options: at(() => [areaY(corridor, { x: "i", y1: "lo", y2: "hi" })]),
    runs: 20,
    target: 30,
    thins: large,
    perRun: 12,
  },
  {
    name: "adversarial: 100k, NaN every 2nd (no run of two)",
    options: at(() => [lineY(everySecond)]),
    runs: 20,
    target: 30,
    empty: true,
  },
  {
    name: "adversarial: 100k, NaN every 3rd (runs of two)",
    options: at(() => [lineY(everyThird)]),
    runs: 20,
    target: 30,
    // Gaps finer than a column keep output O(n) by design: this bound cannot fail; the
    // check here is that the path is drawn at all.
    thins: everyThird,
  },
  {
    name: "adversarial: 100k, line with descending x",
    options: at(() => [line(descending, { x: "x", y: "y" })]),
    runs: 20,
    target: 30,
    thins: large,
  },
  {
    name: "adversarial: 100k, constant",
    options: at(() => [lineY(constant)]),
    runs: 20,
    target: 30,
    thins: constant,
  },
  {
    name: "adversarial: 100k, scaled to 1e15",
    options: at(() => [lineY(huge)]),
    runs: 20,
    target: 30,
    thins: huge,
  },
  {
    name: "adversarial: 100k, 1e308 × (0.5 + 0.4 sin)",
    options: at(() => [lineY(extreme)]),
    runs: 20,
    target: 30,
    thins: extreme,
  },
];

/** Maximal stretches of undefined values. */
function gaps(values: readonly number[]): number {
  let g = 0;
  for (let i = 0; i < values.length; i++)
    if (!Number.isFinite(values[i]!) && (i === 0 || Number.isFinite(values[i - 1]!))) g++;
  return g;
}

/** The timed render of a workload. */
const draw = (w: Workload): string => (w.render ? w.render() : plot(w.options!()));

/** Problems with a workload's output, or none. */
function outputProblems(w: Workload): string[] {
  const svg = draw(w);
  const paths = [...svg.matchAll(/class="chart-(?:line|area)" d="([^"]*)"/g)].map((m) => m[1]!);
  if (w.empty) return svg === "" ? [] : ['expected "" (nothing drawable)'];
  const problems: string[] = [];
  if (!/<path [^>]*d="[^"]+"|<rect /.test(svg)) problems.push("nothing drawn");
  if (w.thins) {
    const bound = (w.perRun ?? 4) * (Math.ceil(w.options!().width) + 1 + gaps(w.thins));
    for (const d of paths) {
      if (/[^MLZ\d.,\s-]/.test(d)) problems.push("a curved path: its vertices are not counted");
      const vertices = (d.match(/[ML]/g) ?? []).length;
      if (vertices > bound) problems.push(`${vertices} vertices > ${bound}`);
    }
    if (paths.length === 0) problems.push("no line or area path");
  }
  return problems;
}

const flags = process.argv.slice(2);
const unknown = flags.filter((f) => f !== "--check");
if (unknown.length > 0) {
  console.error(`usage: bun scripts/bench.ts [--check] (unknown: ${unknown.join(" ")})`);
  process.exit(2);
}
const check = flags.includes("--check");
let failed = false;
for (const w of workloads) {
  const once = () => median(() => draw(w), w.runs, Math.ceil(w.runs / 10));
  let ms = once();
  for (let attempt = 1; check && w.target !== undefined && ms >= w.target && attempt < 3; attempt++)
    ms = once();
  const bytes = draw(w).length;
  const target = w.target === undefined ? "" : ` (target < ${w.target} ms)`;
  console.log(`${w.name}: ${ms.toFixed(3)} ms median${target}, ${bytes} B output`);
  if (!check) continue;
  const problems = outputProblems(w);
  if (w.target !== undefined && ms >= w.target) problems.push("missed its target 3 times");
  for (const p of problems) console.error(`  FAIL ${w.name}: ${p}`);
  if (problems.length > 0) failed = true;
}
if (failed) process.exit(1);
