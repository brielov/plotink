/**
 * `areaY(data, { x, y })`: the area between a baseline and y over x, or between y1 and y2.
 * With `y`, the baseline is y = 0 (a real 0 in the y extent, as Plot's implicit stack
 * gives it), or the frame bottom with `baseline: "frame"` or on a log scale (D20).
 */

import { areaPath } from "../engine/curve.ts";
import type { Curve } from "../engine/curve.ts";
import { defined } from "../engine/scale.ts";
import { fail, unsupported } from "../errors.ts";
import { numberChannel, positionChannel, rows } from "./channel.ts";
import type { Channel, NumberChannel } from "./channel.ts";
import { fadeMask } from "./defs.ts";
import { checkCurve, checkFill, classAttr, fillAttrs, hasRun } from "./mark.ts";
import type { ChannelData, FillStyle, Mark, RenderContext } from "./mark.ts";

export interface AreaOptions<T> extends FillStyle {
  x?: Channel<T, number | Date>;
  y?: Channel<T, number>;
  y1?: Channel<T, number>;
  y2?: Channel<T, number>;
  curve?: Curve;
  fade?: boolean;
  baseline?: "zero" | "frame";
}

export function areaY<T>(data: Iterable<T>, options: AreaOptions<T>): Mark {
  const d = rows(data, "areaY");
  if (typeof options !== "object" || options === null) fail("areaY options must be an object");
  checkFill(options);
  const curve = checkCurve(options.curve);
  const baseline = options.baseline ?? "zero";
  if (baseline !== "zero" && baseline !== "frame") fail(`baseline must be "zero" or "frame"`);
  const { y1: o1, y2: o2 } = options;
  if ((o1 === undefined) !== (o2 === undefined)) fail("areaY needs both y1 and y2, or y");
  if (o1 !== undefined && options.y !== undefined) fail("areaY takes y, or y1 and y2, not both");
  // Plot's shorthand: data of numbers with no y is y = the value, x = the index.
  const x: ChannelData = positionChannel(d, options.x ?? ((_: T, i: number) => i), "areaY x", "x");
  if (x.kind === "ordinal") unsupported("an ordinal x on areaY");
  let channels: Record<string, ChannelData>;
  let top: NumberChannel;
  let bottom: NumberChannel | undefined;
  if (o1 !== undefined) {
    const y1 = numberChannel(d, o1, "areaY y1", "y");
    top = numberChannel(d, o2!, "areaY y2", "y");
    bottom = y1;
    channels = { x, y1, y2: top };
  } else {
    top = numberChannel(d, options.y ?? ((v: T) => v as number), "areaY y", "y");
    if (baseline === "zero") top = { ...top, baseline: "zero" };
    channels = { x, y: top };
  }
  const xs = x.values;
  const tops = top.values;
  const bottoms = bottom?.values;
  const cls = classAttr("chart-area", options.className);
  const paint = fillAttrs(options, "currentColor");
  return {
    kind: "areaY",
    drawable: hasRun(bottoms ? [xs, tops, bottoms] : [xs, tops], 2, Number.isFinite),
    minRun: 2,
    channels,
    render(ctx: RenderContext): string {
      const n = xs.length;
      const px = new Float64Array(n);
      const pt = new Float64Array(n);
      const pb = new Float64Array(n);
      ctx.x.project(xs, px);
      ctx.y.project(tops, pt);
      if (bottoms) ctx.y.project(bottoms, pb);
      else pb.fill(bottomEdge(ctx, baseline));
      if (!hasRun([px, pt, pb], 2, defined)) return "";
      const mask = options.fade ? ` mask="${fadeMask(ctx)}"` : "";
      return `<path ${cls} d="${areaPath(curve, px, pt, pb)}"${paint}${mask}/>`;
    },
  };
}

/**
 * The bottom edge with `y`: the frame bottom (`ctx.height`, inset not subtracted) with
 * `baseline: "frame"` or on log, where y(0) is NaN; else y(0) clamped into the frame
 * (D-M3-7).
 */
function bottomEdge(ctx: RenderContext, baseline: "zero" | "frame"): number {
  if (baseline === "frame") return ctx.height;
  const zero = new Float64Array(1);
  ctx.y.project(new Float64Array(1), zero);
  const y = zero[0]!;
  return Number.isNaN(y) ? ctx.height : Math.min(Math.max(y, 0), ctx.height);
}
