/** Render-time workloads. Median of repeated runs after warm-up; results go to docs/perf-log.md. */
import { lineY, plot } from "../src/index.ts";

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

const workloads: [name: string, n: number, runs: number][] = [
  ["typical: 365 points, 720×260", 365, 200],
  ["large: 100k points, 720×260 (unthinned until M4)", 100_000, 20],
];
for (const [name, n, runs] of workloads) {
  const values = series(n);
  const ms = median(
    () => plot({ width: 720, height: 260, marks: [lineY(values)] }),
    runs,
    Math.ceil(runs / 10),
  );
  const bytes = plot({ width: 720, height: 260, marks: [lineY(values)] }).length;
  console.log(`${name}: ${ms.toFixed(3)} ms median, ${bytes} B output`);
}
