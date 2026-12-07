/**
 * V1: the linear engine against d3 itself. Expected values come from d3-array and
 * d3-scale, never from our own code.
 */
import { expect, test } from "bun:test";

import * as d3a from "d3-array";
import * as d3s from "d3-scale";

import { linearScale, nice, tickIncrement, tickStep, ticks } from "../../src/engine/linear.ts";
import { LONG_TIMEOUT, budget, domain, rng } from "./random.ts";

const SEED = 0x5eed;
const CASES = budget(2_000, 1_000_000);

function same(a: number, b: number): boolean {
  return Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)) || a === b;
}

function sameList(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => same(v, b[i]!));
}

test(
  `linear engine equals d3 on ${CASES} generated domains`,
  () => {
    const r = rng(SEED);
    for (let c = 0; c < CASES; c++) {
      const [d0, d1] = domain(r);
      // Plot passes fractional hints (innerHeight / 35), so a third of the counts are fractional.
      const count = r() < 0.33 ? r() * 50 : Math.floor(r() * 51);
      const where = `seed ${SEED} case ${c}: domain [${d0}, ${d1}] count ${count}`;

      const ours = ticks(d0, d1, count);
      const theirs = d3a.ticks(d0, d1, count);
      if (!sameList(ours, theirs))
        throw new Error(`ticks differ at ${where}\n${ours.join()}\n${theirs.join()}`);

      if (!same(tickIncrement(d0, d1, count), d3a.tickIncrement(d0, d1, count))) {
        throw new Error(`tickIncrement differs at ${where}`);
      }
      if (!same(tickStep(d0, d1, count), d3a.tickStep(d0, d1, count))) {
        throw new Error(`tickStep differs at ${where}`);
      }

      const niceCount = r() < 0.5 ? 10 : count;
      const ourNice = nice([d0, d1], niceCount);
      const theirNice = d3s.scaleLinear().domain([d0, d1]).nice(niceCount).domain();
      if (!sameList(ourNice, theirNice)) {
        throw new Error(
          `nice(${niceCount}) differs at ${where}\n${ourNice.join()}\n${theirNice.join()}`,
        );
      }

      const range: [number, number] = r() < 0.5 ? [0, 720] : [260, 0];
      const scale = linearScale([d0, d1], range);
      const ref = d3s.scaleLinear().domain([d0, d1]).range(range);
      const samples = new Float64Array([d0, d1, (d0 + d1) / 2, d0 + (d1 - d0) * r(), ...ours]);
      const out = new Float64Array(samples.length);
      scale.project(samples, out);
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i]!;
        if (!Number.isFinite(v)) continue; // ±Infinity input is missing for us (D-M1-6)
        if (!same(out[i]!, ref(v))) {
          throw new Error(`project(${v}) differs at ${where}: ${out[i]} vs ${ref(v)}`);
        }
      }
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

test("non-finite input projects to NaN", () => {
  const scale = linearScale([0, 1], [0, 100]);
  const out = new Float64Array(3);
  scale.project(new Float64Array([Number.NaN, Infinity, -Infinity]), out);
  expect([...out].every(Number.isNaN)).toBe(true);
});

test("factor thresholds at exactly √50, √10 and √2 match d3", () => {
  for (const e of [Math.sqrt(50), Math.sqrt(10), Math.sqrt(2)]) {
    for (const scale of [1, 1e-3, 1e5]) {
      const stop = e * scale;
      for (const count of [1, 0.5]) {
        expect(ticks(0, stop / count, count)).toEqual(d3a.ticks(0, stop / count, count));
        expect(tickIncrement(0, stop, 1)).toBe(d3a.tickIncrement(0, stop, 1));
      }
    }
  }
});
