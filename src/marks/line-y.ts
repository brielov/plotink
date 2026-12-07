/**
 * `lineY(values)`: a line through (index, value), Plot's shorthand. Missing values
 * (null, undefined, NaN, ±Infinity, non-numbers) break the line.
 */

import { checkIterable, toNumber } from "./channel.ts";
import { lineMark } from "./line.ts";
import type { LineStyle } from "./line.ts";
import type { Mark } from "./mark.ts";

export function lineY(values: Iterable<number | null | undefined>, options: LineStyle = {}): Mark {
  checkIterable(values, "lineY values");
  // An index loop for arrays: Float64Array.from's iterator-and-callback path was 31% of a
  // 100k render (perf log, full pass). A hole reads undefined either way (missing).
  let y: Float64Array;
  if (Array.isArray(values)) {
    y = new Float64Array(values.length);
    for (let i = 0; i < y.length; i++) y[i] = toNumber(values[i]);
  } else y = Float64Array.from(values, toNumber);
  const x = new Float64Array(y.length);
  for (let i = 0; i < x.length; i++) x[i] = i;
  return lineMark(
    "lineY",
    { scale: "x", kind: "number", values: x, index: true },
    { scale: "y", kind: "number", values: y },
    options,
  );
}
