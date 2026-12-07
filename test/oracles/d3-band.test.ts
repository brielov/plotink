/**
 * V1 band: starts, bandwidth and step equal d3-scale's `scaleBand()` on generated inputs
 * (n 1–100, padding, align, ranges either way, explicit and automatic rounding). With
 * `round` unset, the expectation applies Plot's `autoScaleRound`, transcribed from Plot's
 * source (plot.js `roundError`), to choose d3's rounding.
 */
import { expect, test } from "bun:test";

import * as d3s from "d3-scale";

import { bandScale } from "../../src/engine/band.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

function plotRoundError(n: number, extent: number, inner: number, outer: number): number {
  const m = n - inner;
  const step = Math.abs(extent) / Math.max(1, m + outer * 2);
  return (step - Math.floor(step)) * m;
}

test(
  `band scale equals d3-scale on ${budget(2000, 1_000_000)} generated cases`,
  () => {
    const r = rng(0xba4d);
    for (let c = 0; c < budget(2000, 1_000_000); c++) {
      let n = 1 + Math.floor(r() * 100);
      let inner = r() < 0.2 ? 0 : r() < 0.1 ? 1 : r();
      let outer = r() < 0.2 ? 0 : r() * 3;
      const align = r() < 0.5 ? 0.5 : r();
      const a = r() * 100;
      const b = a + (r() < 0.1 ? 0 : 1 + r() * 2000);
      const range: [number, number] = r() < 0.2 ? [b, a] : [a, b];
      // Plot's rule at its edge: 60 bands of step k + 0.5 waste exactly 30 units.
      const edge = r() < 0.05;
      if (edge) [n, inner, outer] = [60, 0, 0];
      if (edge) [range[0], range[1]] = [0, 60 * Math.floor(1 + r() * 30) + 30];
      const pick = r();
      const round = pick < 0.3 ? true : pick < 0.6 ? false : undefined;
      const where = `case ${c}: n ${n} inner ${inner} outer ${outer} align ${align} range ${range.join()} round ${round}`;
      const ref = d3s
        .scaleBand<number>()
        .domain(Array.from({ length: n }, (_, i) => i))
        .range(range)
        .paddingInner(inner)
        .paddingOuter(outer)
        .align(align)
        .round(round ?? plotRoundError(n, range[1] - range[0], inner, outer) <= 30);
      const ours = bandScale(n, range, { paddingInner: inner, paddingOuter: outer, align, round });
      if (!Object.is(ours.bandwidth, ref.bandwidth()) && ours.bandwidth !== ref.bandwidth())
        throw new Error(`bandwidth differs at ${where}: ${ours.bandwidth} vs ${ref.bandwidth()}`);
      if (ours.step !== ref.step()) throw new Error(`step differs at ${where}`);
      const idx = Float64Array.from({ length: n + 2 }, (_, i) => i - 1);
      const out = new Float64Array(idx.length);
      ours.project(idx, out);
      idx.forEach((k, i) => {
        const want = k >= 0 && k < n ? ref(k)! : Number.NaN;
        if (!Object.is(out[i], want) && out[i] !== want)
          throw new Error(`start of ${k} differs at ${where}: ${out[i]} vs ${want}`);
      });
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);
