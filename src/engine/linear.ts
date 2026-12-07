/**
 * Linear scale, ticks and nice, ported from d3-array 3.2 (`ticks.js`) and d3-scale 4
 * (`linear.js`, `continuous.js`). The arithmetic is kept line for line: the tick tests
 * compare against d3 itself, so any "simplification" here is a behaviour change.
 */

import { MAX_TIME } from "./scale.ts";
import type { Scale } from "./scale.ts";

const e10 = Math.sqrt(50);
const e5 = Math.sqrt(10);
const e2 = Math.sqrt(2);

/**
 * d3's tick specification: integer indices i1..i2 and an increment. A negative increment
 * means "divide by -inc", which keeps ticks such as 0.1 exact instead of 0.1000…02.
 */
function tickSpec(start: number, stop: number, count: number): [number, number, number] {
  const step = (stop - start) / Math.max(0, count);
  const power = Math.floor(Math.log10(step));
  const error = step / Math.pow(10, power);
  const factor = error >= e10 ? 10 : error >= e5 ? 5 : error >= e2 ? 2 : 1;
  let i1: number;
  let i2: number;
  let inc: number;
  if (power < 0) {
    inc = Math.pow(10, -power) / factor;
    i1 = Math.round(start * inc);
    i2 = Math.round(stop * inc);
    if (i1 / inc < start) ++i1;
    if (i2 / inc > stop) --i2;
    inc = -inc;
  } else {
    inc = Math.pow(10, power) * factor;
    i1 = Math.round(start / inc);
    i2 = Math.round(stop / inc);
    if (i1 * inc < start) ++i1;
    if (i2 * inc > stop) --i2;
  }
  if (i2 < i1 && 0.5 <= count && count < 2) return tickSpec(start, stop, count * 2);
  return [i1, i2, inc];
}

/** Round values spanning [start, stop], about `count` of them (d3-array `ticks`). */
export function ticks(start: number, stop: number, count: number): number[] {
  if (!(count > 0)) return [];
  if (start === stop) return [start];
  const reverse = stop < start;
  const [i1, i2, inc] = reverse ? tickSpec(stop, start, count) : tickSpec(start, stop, count);
  if (!(i2 >= i1)) return [];
  const n = i2 - i1 + 1;
  const out: number[] = [];
  if (reverse) {
    if (inc < 0) for (let i = 0; i < n; ++i) out.push((i2 - i) / -inc);
    else for (let i = 0; i < n; ++i) out.push((i2 - i) * inc);
  } else {
    if (inc < 0) for (let i = 0; i < n; ++i) out.push((i1 + i) / -inc);
    else for (let i = 0; i < n; ++i) out.push((i1 + i) * inc);
  }
  return out;
}

/** d3-array `tickIncrement`: the step, or its negated inverse when the step is below 1. */
export function tickIncrement(start: number, stop: number, count: number): number {
  return tickSpec(start, stop, count)[2];
}

/** d3-array `tickStep`: the signed distance between adjacent ticks. */
export function tickStep(start: number, stop: number, count: number): number {
  const reverse = stop < start;
  const inc = reverse ? tickIncrement(stop, start, count) : tickIncrement(start, stop, count);
  return (reverse ? -1 : 1) * (inc < 0 ? 1 / -inc : inc);
}

/**
 * d3-scale's `linear.nice(count)`: extends [d0, d1] outward to round values, keeping the
 * domain's direction. At most ten passes, as in d3.
 */
export function nice(domain: readonly [number, number], count = 10): [number, number] {
  const d: [number, number] = [domain[0], domain[1]];
  let i0 = 0;
  let i1 = 1;
  let start = d[0];
  let stop = d[1];
  let prestep: number | undefined;
  let step: number;
  let maxIter = 10;
  if (stop < start) {
    step = start;
    start = stop;
    stop = step;
    i0 = 1;
    i1 = 0;
  }
  while (maxIter-- > 0) {
    step = tickIncrement(start, stop, count);
    if (step === prestep) {
      d[i0] = start;
      d[i1] = stop;
      return d;
    } else if (step > 0) {
      start = Math.floor(start / step) * step;
      stop = Math.ceil(stop / step) * step;
    } else if (step < 0) {
      start = Math.ceil(start * step) / step;
      stop = Math.floor(stop * step) / step;
    } else {
      break;
    }
    prestep = step;
  }
  return d;
}

/**
 * d3's `scaleLinear().domain(domain).range(range)`, with a batch `project`. A degenerate
 * domain maps every value to the middle of the range, as d3's `normalize` does.
 */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
  type: "linear" | "utc" = "linear",
): Scale {
  let d0 = domain[0];
  let d1 = domain[1];
  let r0 = range[0];
  let r1 = range[1];
  // d3's bimap: a descending domain is normalized over its reversed form.
  if (d1 < d0) {
    [d0, d1] = [d1, d0];
    [r0, r1] = [r1, r0];
  }
  const span = d1 - d0;
  const constant = Number.isNaN(span) ? Number.NaN : 0.5;
  // Finite values only; on utc also none past the Date range, as Plot's `new Date(x)` makes it.
  const limit = type === "utc" ? MAX_TIME : Number.MAX_VALUE;
  return {
    type,
    bandwidth: 0,
    project(src, dst) {
      for (let i = 0; i < src.length; i++) {
        const v = src[i]!;
        if (!(Math.abs(v) <= limit)) {
          dst[i] = Number.NaN;
          continue;
        }
        const t = span ? (v - d0) / span : constant;
        // d3's interpolateNumber: a * (1 - t) + b * t.
        dst[i] = r0 * (1 - t) + r1 * t;
      }
    },
  };
}
