/**
 * d3-scale's `scaleBand` over n keys (domain indices 0..n − 1), with Plot's `autoScaleRound`:
 * when `round` is unset, rounding is on if it would waste at most 30 units.
 */

import type { Scale } from "./scale.ts";

interface BandOptions {
  paddingInner: number;
  paddingOuter: number;
  align: number;
  /** Explicit rounding; undefined lets Plot's 30-unit rule decide. */
  round: boolean | undefined;
}

interface Band extends Scale {
  readonly step: number;
  /** Band start of each domain index. */
  readonly starts: Float64Array;
}

/** Plot's `roundError`: the space rounding would waste on both ends of the range. */
function roundError(n: number, extent: number, o: BandOptions): number {
  const m = n - o.paddingInner;
  const step = extent / Math.max(1, m + o.paddingOuter * 2);
  return (step - Math.floor(step)) * m;
}

/**
 * d3's band scale over `n` keys on `range`; `project` maps domain indices to band starts,
 * less `origin`. Rounding works on `range` as given, so pass the absolute range (the inner
 * one plus the left margin) and the margin as `origin` for pixel-aligned bars, as Plot.
 */
export function bandScale(
  n: number,
  range: readonly [number, number],
  o: BandOptions,
  origin = 0,
): Band {
  const [r0, r1] = range;
  const reverse = r1 < r0;
  let start = reverse ? r1 : r0;
  const stop = reverse ? r0 : r1;
  const round = o.round ?? roundError(n, stop - start, o) <= 30;
  let step = (stop - start) / Math.max(1, n - o.paddingInner + o.paddingOuter * 2);
  if (round) step = Math.floor(step);
  start += (stop - start - step * (n - o.paddingInner)) * o.align;
  let bandwidth = step * (1 - o.paddingInner);
  if (round) {
    start = Math.round(start);
    bandwidth = Math.round(bandwidth);
  }
  const starts = new Float64Array(n);
  for (let i = 0; i < n; i++) starts[reverse ? n - 1 - i : i] = start + step * i - origin;
  return {
    type: "band",
    bandwidth,
    step,
    starts,
    project(src, dst) {
      for (let i = 0; i < src.length; i++) {
        const k = src[i]!;
        dst[i] = k >= 0 && k < n && Number.isInteger(k) ? starts[k]! : Number.NaN;
      }
    },
  };
}
