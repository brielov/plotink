/**
 * `line(data, { x, y })`: a line through each datum's (x, y), in data order. Missing points
 * break the line. `lineY` is Plot's shorthand for x = index.
 */

import { defined } from "../engine/scale.ts";
import { fail, unsupported } from "../errors.ts";
import { escapeAttr, num } from "../svg/write.ts";
import { numberChannel, positionChannel, rows } from "./channel.ts";
import type { Channel } from "./channel.ts";
import { checkStroke, classAttr, hasRun, strokeAttrs } from "./mark.ts";
import type { ChannelData, Mark, RenderContext, StrokeStyle } from "./mark.ts";

export interface LineStyle extends StrokeStyle {
  curve?: "linear" | "monotone-x" | "step-after";
}

export type LineOptions<T> = LineStyle & {
  x: Channel<T, number | Date>;
  y: Channel<T, number>;
};

/**
 * Returns the linear path for projected points, in d3-path's form. Undefined points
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

/** The line mark over materialized channels; shared by `line` and `lineY`. */
export function lineMark(
  kind: string,
  x: ChannelData,
  y: ChannelData & { values: Float64Array },
  options: LineStyle,
): Mark {
  checkStroke(options);
  if (options.curve !== undefined && options.curve !== "linear") {
    unsupported(`curve "${options.curve}"`);
  }
  const width = options.strokeWidth ?? 1.5;
  const stroke = escapeAttr(options.stroke ?? "currentColor");
  const extra = strokeAttrs(options);
  const cls = classAttr("chart-line", options.className);
  const xs = x.kind === "ordinal" ? undefined : x.values;
  return {
    kind,
    drawable: xs !== undefined && hasRun([xs, y.values], 2, Number.isFinite),
    minRun: 2,
    channels: { x, y },
    render(ctx: RenderContext): string {
      if (xs === undefined) return "";
      const px = new Float64Array(xs.length);
      const py = new Float64Array(xs.length);
      ctx.x.project(xs, px);
      ctx.y.project(y.values, py);
      if (!hasRun([px, py], 2, defined)) return "";
      return (
        `<path ${cls} d="${linearPath(px, py)}" fill="none" stroke="${stroke}" ` +
        `stroke-width="${width}"${extra} stroke-linejoin="round" stroke-linecap="round"/>`
      );
    },
  };
}

export function line<T>(data: Iterable<T>, options: LineOptions<T>): Mark {
  const d = rows(data, "line");
  if (typeof options !== "object" || options === null) fail("line options must be an object");
  const y = numberChannel(d, options.y, "line y", "y") as ChannelData & { values: Float64Array };
  return lineMark("line", positionChannel(d, options.x, "line x", "x"), y, options);
}
