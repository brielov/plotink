/**
 * `lineY(values)`: a line through (index, value), Plot's shorthand. Missing values
 * (null, undefined, NaN, ±Infinity, non-numbers) break the line.
 */

import { defined } from "../engine/scale.ts";
import { escapeAttr, num } from "../svg/write.ts";
import { checkStroke, classAttr, hasRun, strokeAttrs } from "./mark.ts";
import type { Mark, RenderContext, StrokeStyle } from "./mark.ts";

export interface LineStyle extends StrokeStyle {
  curve?: "linear" | "monotone-x" | "step-after";
}

function toNumber(v: unknown): number {
  return typeof v === "number" ? v : Number.NaN;
}

/** Reads `values` once into a Float64Array. */
function materialize(values: Iterable<number | null | undefined>): Float64Array {
  if (Array.isArray(values)) {
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i++) out[i] = toNumber(values[i]);
    return out;
  }
  const list: number[] = [];
  for (const v of values) list.push(toNumber(v));
  return Float64Array.from(list);
}

/**
 * Appends the linear path for projected points to `d`, in d3-path's form. Undefined points
 * break the line; a one-point segment is `Mx,yZ`, as d3-shape's curveLinear writes it.
 */
function linearPath(px: Float64Array, py: Float64Array): string {
  let d = "";
  let run = 0;
  for (let i = 0; i < px.length; i++) {
    const x = px[i]!;
    const y = py[i]!;
    if (defined(x) && defined(y)) {
      d += `${run === 0 ? "M" : "L"}${num(x)},${num(y)}`;
      run++;
    } else {
      if (run === 1) d += "Z";
      run = 0;
    }
  }
  if (run === 1) d += "Z";
  return d;
}

export function lineY(values: Iterable<number | null | undefined>, options: LineStyle = {}): Mark {
  checkStroke(options);
  if (options.curve !== undefined && options.curve !== "linear") {
    throw new TypeError(`charts-svg: curve "${options.curve}" is not supported yet`);
  }
  const y = materialize(values);
  const x = new Float64Array(y.length);
  for (let i = 0; i < x.length; i++) x[i] = i;
  const width = options.strokeWidth ?? 1.5;
  const stroke = escapeAttr(options.stroke ?? "currentColor");
  const extra = strokeAttrs(options);
  const cls = classAttr("chart-line", options.className);
  return {
    kind: "lineY",
    drawable: hasRun([y], 2, Number.isFinite),
    minRun: 2,
    channels: {
      x: { scale: "x", kind: "number", values: x },
      y: { scale: "y", kind: "number", values: y },
    },
    render(ctx: RenderContext): string {
      const px = new Float64Array(x.length);
      const py = new Float64Array(y.length);
      ctx.x.project(x, px);
      ctx.y.project(y, py);
      if (!hasRun([px, py], 2, defined)) return "";
      return (
        `<path ${cls} d="${linearPath(px, py)}" fill="none" stroke="${stroke}" ` +
        `stroke-width="${num(width)}"${extra} stroke-linejoin="round" stroke-linecap="round"/>`
      );
    },
  };
}
