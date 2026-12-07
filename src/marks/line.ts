/**
 * `line(data, { x, y })`: a line through each datum's (x, y), in data order. Missing points
 * break the line. `lineY` is Plot's shorthand for x = index.
 */

import { linePath } from "../engine/curve.ts";
import type { Curve } from "../engine/curve.ts";
import { defined } from "../engine/scale.ts";
import { thinned } from "../engine/thin.ts";
import { fail } from "../errors.ts";
import { escapeAttr } from "../svg/write.ts";
import { numberChannel, numericValues, positionChannel, rows } from "./channel.ts";
import type { NumberChannel } from "./channel.ts";
import type { Channel } from "./channel.ts";
import { checkCurve, checkStroke, classAttr, hasRun, nonScaling, strokeAttrs } from "./mark.ts";
import type { ChannelData, Mark, RenderContext, StrokeStyle } from "./mark.ts";

export interface LineStyle extends StrokeStyle {
  curve?: Curve;
}

export type LineOptions<T> = LineStyle & {
  x: Channel<T, number | Date>;
  y: Channel<T, number>;
};

/** The line mark over materialized channels; shared by `line` and `lineY`. */
export function lineMark(kind: string, x: ChannelData, y: NumberChannel, options: LineStyle): Mark {
  checkStroke(options, kind);
  const curve = checkCurve(options.curve);
  const width = options.strokeWidth ?? 1.5;
  const stroke = escapeAttr(options.stroke ?? "currentColor");
  const extra = strokeAttrs(options);
  const cls = classAttr("chart-line", options.className);
  const xs = numericValues(x);
  return {
    kind,
    drawable: hasRun([xs, y.values], 2, Number.isFinite),
    minRun: 2,
    channels: { x, y },
    render(ctx: RenderContext): string {
      const px = new Float64Array(xs.length);
      const py = new Float64Array(xs.length);
      ctx.x.project(xs, px);
      ctx.y.project(y.values, py);
      if (!hasRun([px, py], 2, defined)) return "";
      // Past 2 points per column, thin to O(width + gaps) (D14, I8).
      const m = thinned(px, [py], ctx.width);
      return (
        `<path ${cls} d="${linePath(curve, px.subarray(0, m), py.subarray(0, m))}" fill="none" stroke="${stroke}" ` +
        `stroke-width="${width}"${extra} stroke-linejoin="round" stroke-linecap="round"${nonScaling(ctx)}/>`
      );
    },
  };
}

export function line<T>(data: Iterable<T>, options: LineOptions<T>): Mark {
  const d = rows(data, "line");
  if (typeof options !== "object" || options === null) fail("line options must be an object");
  const y = numberChannel(d, options.y, "line y", "y");
  return lineMark("line", positionChannel(d, options.x, "line x", "x"), y, options);
}
