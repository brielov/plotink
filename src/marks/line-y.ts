/**
 * `lineY(values)`: a line through (index, value), Plot's shorthand. Missing values
 * (null, undefined, NaN, ±Infinity, non-numbers) break the line.
 */

import { fail } from "../errors.ts";
import { toNumber } from "./channel.ts";
import { lineMark } from "./line.ts";
import type { LineStyle } from "./line.ts";
import type { Mark } from "./mark.ts";

export function lineY(values: Iterable<number | null | undefined>, options: LineStyle = {}): Mark {
  if (
    values == null ||
    typeof (values as Partial<Iterable<unknown>>)[Symbol.iterator] !== "function"
  ) {
    fail("lineY values must be iterable");
  }
  const y = Float64Array.from(values, toNumber);
  const x = new Float64Array(y.length);
  for (let i = 0; i < x.length; i++) x[i] = i;
  return lineMark(
    "lineY",
    { scale: "x", kind: "number", values: x },
    { scale: "y", kind: "number", values: y },
    options,
  );
}
