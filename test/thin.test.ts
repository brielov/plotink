/**
 * I8, thinning: `thin` against a reference written here from the architecture's rule
 * (group into runs, keep first/last/argmin/argmax per edge, sort, dedupe; one point per gap),
 * on generated series of every order, with gaps, off-frame points and one or two edges.
 */
import { expect, test } from "bun:test";

import { thin } from "../src/engine/thin.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";

const ok = (v: number) => Number.isFinite(v) && Math.abs(v) < 1e9;

/** The rule, over plain arrays: the kept indices in order. */
export function reference(px: readonly number[], ys: readonly (readonly number[])[]): number[] {
  const kept: number[] = [];
  const isDefined = (i: number) => ok(px[i]!) && ys.every((y) => ok(y[i]!));
  let i = 0;
  while (i < px.length) {
    if (!isDefined(i)) {
      kept.push(i);
      while (i < px.length && !isDefined(i)) i++;
      continue;
    }
    const column = Math.floor(px[i]!);
    const run: number[] = [];
    while (i < px.length && isDefined(i) && Math.floor(px[i]!) === column) run.push(i++);
    const pick = new Set([run[0]!, run.at(-1)!]);
    for (const y of ys) {
      let lo = run[0]!;
      let hi = run[0]!;
      for (const k of run) {
        if (y[k]! < y[lo]!) lo = k;
        if (y[k]! > y[hi]!) hi = k;
      }
      pick.add(lo).add(hi);
    }
    kept.push(...[...pick].sort((a, b) => a - b));
  }
  return kept;
}

interface Series {
  px: number[];
  ys: number[][];
}

function generate(r: () => number, width: number, edges: number): Series {
  const n = 1 + Math.floor(r() * 3 * width);
  const order = r();
  const xs = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * width;
    if (order < 0.3) return t; // ascending
    if (order < 0.45) return width - t; // descending
    if (order < 0.6) return r() * width; // shuffled
    if (order < 0.75) return Math.floor(r() * 8) + 0.5; // repeated columns
    return t * 1.4 - width * 0.2; // ascending, partly off-frame (negative px)
  });
  const shape = r();
  let v = 0;
  const value = () => {
    if (shape < 0.2) return 5; // constant
    if (shape < 0.4) return r() < 0.05 ? (r() - 0.5) * 1000 : r(); // spiky
    return (v += r() - 0.5); // random walk
  };
  const gapRate = r() < 0.5 ? 0 : r() * 0.3;
  const hole = () => [Number.NaN, Infinity, -Infinity, 2e9][Math.floor(r() * 4)]!;
  const ys = Array.from({ length: edges }, () => xs.map(() => value()));
  for (let i = 0; i < n; i++) {
    const lead = (i < 2 || i >= n - 2) && r() < 0.2;
    if (lead || r() < gapRate) {
      if (r() < 0.3) xs[i] = hole();
      else ys[Math.floor(r() * edges)]![i] = hole();
    }
  }
  return { px: xs, ys };
}

function run(s: Series): { m: number; px: Float64Array; ys: Float64Array[] } {
  const px = Float64Array.from(s.px);
  const ys = s.ys.map((y) => Float64Array.from(y));
  return { m: thin(px, ys), px, ys };
}

const same = (a: number, b: number) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b));

test(
  `I8: thin keeps exactly the rule's points on ${budget(500, 50_000)} generated series`,
  () => {
    const r = rng(0x18);
    for (let c = 0; c < budget(500, 50_000); c++) {
      const width = 5 + Math.floor(r() * 60);
      const edges = r() < 0.5 ? 1 : 2;
      const s = generate(r, width, edges);
      const want = reference(s.px, s.ys);
      const got = run(s);
      const where = { toString: () => `case ${c}: ${JSON.stringify(s)}` };
      if (got.m !== want.length) throw new Error(`kept ${got.m}, want ${want.length} at ${where}`);
      want.forEach((k, w) => {
        if (!same(got.px[w]!, s.px[k]!) || s.ys.some((y, j) => !same(got.ys[j]![w]!, y[k]!)))
          throw new Error(`point ${w} is not source ${k} at ${where}`);
      });
      // Per run, at most 2 + 2 × edges defined points (4 for a line, 6 for two edges).
      let runLength = 0;
      let column = Number.NaN;
      for (let w = 0; w < got.m; w++) {
        const defined = ok(got.px[w]!) && got.ys.every((y) => ok(y[w]!));
        const col = Math.floor(got.px[w]!);
        runLength = defined && col === column ? runLength + 1 : defined ? 1 : 0;
        column = defined ? col : Number.NaN;
        // Consecutive kept points of one column can come from two runs only across a gap,
        // and a gap is kept: so a streak of one column is one run.
        if (runLength > 2 + 2 * edges) throw new Error(`run over the bound at ${where}`);
      }
    }
  },
  LONG_TIMEOUT,
);

test(
  "I8: gap-free ascending series keep at most 4 (6 for two edges) points per column",
  () => {
    const r = rng(0x19);
    for (let c = 0; c < budget(200, 5000); c++) {
      const width = 10 + Math.floor(r() * 200);
      const edges = r() < 0.5 ? 1 : 2;
      const n = 2 * width + Math.floor(r() * 18 * width);
      let v = 0;
      const px = Array.from({ length: n }, (_, i) => (i / n) * width);
      const ys = Array.from({ length: edges }, () => px.map(() => (v += r() - 0.5)));
      const got = run({ px, ys });
      const perColumn = new Map<number, number>();
      for (let w = 0; w < got.m; w++) {
        const col = Math.floor(got.px[w]!);
        perColumn.set(col, (perColumn.get(col) ?? 0) + 1);
      }
      for (const [col, count] of perColumn)
        if (count > 2 + 2 * edges) throw new Error(`column ${col} keeps ${count} at case ${c}`);
      expect(got.m).toBeLessThanOrEqual((2 + 2 * edges) * (width + 1));
    }
  },
  LONG_TIMEOUT,
);

test("thin: fixed cases", () => {
  // One column of five points: first, argmin, argmax, last.
  expect(run({ px: [0.1, 0.2, 0.3, 0.4, 0.5], ys: [[3, 1, 2, 9, 4]] }).m).toBe(4);
  // Ties keep the first occurrence; a constant run keeps first and last.
  const tie = run({ px: [0.1, 0.2, 0.3, 0.4], ys: [[5, 5, 5, 5]] });
  expect([...tie.px.subarray(0, tie.m)]).toEqual([0.1, 0.4]);
  const inner = run({ px: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], ys: [[5, 1, 1, 9, 9, 3]] });
  expect([...inner.px.subarray(0, inner.m)]).toEqual([0.1, 0.2, 0.4, 0.6]);
  // Gaps collapse to one point and are never bridged.
  const gap = run({ px: [0.1, Number.NaN, Number.NaN, 0.2, 0.3], ys: [[1, 1, 1, 2, 3]] });
  expect(gap.m).toBe(4);
  expect(Number.isNaN(gap.px[1]!)).toBe(true);
  // Columns are floor(px): -0.5 and 0.5 are different columns.
  expect(run({ px: [-0.5, -0.4, 0.4, 0.5], ys: [[1, 2, 3, 4]] }).m).toBe(4);
  expect(run({ px: [], ys: [[]] }).m).toBe(0);
});
