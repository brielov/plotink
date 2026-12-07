/**
 * d3-scale's `scaleLog` at base 10, for positive domains only (D-M3-8): projection,
 * `ticks`, `nice` and the label selection of `tickFormat`. Values ≤ 0 project to NaN.
 */

import { ticks as linearTicks } from "./linear.ts";
import type { Scale } from "./scale.ts";

/** d3's `pow10`: exact powers of ten through the literal `1e<k>`. */
function pow10(x: number): number {
  return Number.isFinite(x) ? +`1e${x}` : x < 0 ? 0 : x;
}

/** d3's log scale `(domain, range)` with a batch `project`; the domain is positive. */
export function logScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): Scale {
  let d0 = Math.log(domain[0]);
  let d1 = Math.log(domain[1]);
  let r0 = range[0];
  let r1 = range[1];
  // d3's bimap over the transformed domain, reversed when descending.
  if (d1 < d0) {
    [d0, d1] = [d1, d0];
    [r0, r1] = [r1, r0];
  }
  const span = d1 - d0;
  const constant = Number.isNaN(span) ? Number.NaN : 0.5;
  return {
    type: "log",
    bandwidth: 0,
    project(src, dst) {
      for (let i = 0; i < src.length; i++) {
        const v = src[i]!;
        if (!(v > 0 && v < Infinity)) {
          dst[i] = Number.NaN;
          continue;
        }
        const t = span ? (Math.log(v) - d0) / span : constant;
        dst[i] = r0 * (1 - t) + r1 * t;
      }
    },
  };
}

/** d3's log `ticks(count)` at base 10 for a positive domain, in domain order. */
export function logTicks(a: number, b: number, count: number): number[] {
  const reverse = b < a;
  const u = reverse ? b : a;
  const v = reverse ? a : b;
  let i = Math.log10(u);
  let j = Math.log10(v);
  let z: number[] = [];
  if (j - i < count) {
    i = Math.floor(i);
    j = Math.ceil(j);
    for (; i <= j; ++i) {
      for (let k = 1; k < 10; ++k) {
        const t = i < 0 ? k / pow10(-i) : k * pow10(i);
        if (t < u) continue;
        if (t > v) break;
        z.push(t);
      }
    }
    if (z.length * 2 < count) z = linearTicks(u, v, count);
  } else {
    z = linearTicks(i, j, Math.min(j - i, count)).map(pow10);
  }
  return reverse ? z.reverse() : z;
}

/**
 * d3's log `nice()`: the domain out to whole powers of ten. Deviation (D-M3-8): a bound
 * that would overflow to Infinity (or underflow to 0) keeps its un-niced value.
 */
export function logNice(d: readonly [number, number]): [number, number] {
  const reverse = d[1] < d[0];
  const lo = reverse ? d[1] : d[0];
  const hi = reverse ? d[0] : d[1];
  let nlo = pow10(Math.floor(Math.log10(lo)));
  let nhi = pow10(Math.ceil(Math.log10(hi)));
  if (!(nlo > 0)) nlo = lo;
  if (!(nhi < Infinity)) nhi = hi;
  return reverse ? [nhi, nlo] : [nlo, nhi];
}

/**
 * Which ticks d3's log `tickFormat(count)` labels (the rest get ""): those whose leading
 * digit is at most k = max(1, 10 · count / ticks), over the domain's own tick set.
 */
export function logLabelled(
  d: readonly [number, number],
  ticks: readonly number[],
  count: number,
): boolean[] {
  const k = Math.max(1, (10 * count) / logTicks(d[0], d[1], 10).length);
  return ticks.map((t) => {
    let i = t / pow10(Math.round(Math.log10(t)));
    if (i * 10 < 10 - 0.5) i *= 10;
    return i <= k;
  });
}
