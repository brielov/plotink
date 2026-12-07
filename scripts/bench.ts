/** Render-time workloads. Median of repeated runs after warm-up; results go to docs/perf-log.md. */
import { line, lineY, plot } from "../src/index.ts";
import type { Mark } from "../src/index.ts";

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
// Data is generated outside the timing; the timed run builds the mark and renders, as a
// server does per request.
const workloads: [name: string, mark: () => Mark, runs: number, size?: [number, number]][] = [
  ["typical: 365 points, 720×260", () => lineY(year), 200],
  [
    "typical utc: 365 Date rows, 720×260 (target < 1 ms)",
    () => line(yearRows, { x: "date", y: "sell" }),
    200,
  ],
  [
    "utc 15-year daily: 5475 Date rows, 800×320 (recorded only)",
    () => line(fifteenRows, { x: "date", y: "sell" }),
    50,
    [800, 320],
  ],
  ["large: 100k points, 720×260 (unthinned until M4)", () => lineY(large), 20],
];
for (const [name, mark, runs, [width, height] = [720, 260]] of workloads) {
  const ms = median(() => plot({ width, height, marks: [mark()] }), runs, Math.ceil(runs / 10));
  const bytes = plot({ width, height, marks: [mark()] }).length;
  console.log(`${name}: ${ms.toFixed(3)} ms median, ${bytes} B output`);
}
