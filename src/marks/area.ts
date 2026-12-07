/**
 * `areaY(data, { x, y })`: the area between a baseline and y over x, or between y1 and y2.
 * With `y`, the baseline is y = 0 (a real 0 in the y extent, as Plot's implicit stack
 * gives it), or the frame bottom with `baseline: "frame"` or on a log scale (D20).
 */

import { areaPath } from "../engine/curve.ts";
import type { Curve } from "../engine/curve.ts";
import { defined } from "../engine/scale.ts";
import { thinned } from "../engine/thin.ts";
import { checkBoolean, fail } from "../errors.ts";
import { identity, index, numberChannel, numericValues, positionChannel, rows } from "./channel.ts";
import type { Channel, NumberChannel } from "./channel.ts";
import { fadeMask } from "./defs.ts";
import {
  checkCurve,
  checkFill,
  classAttr,
  fillAttrs,
  hasRun,
  nonScaling,
  zeroLine,
} from "./mark.ts";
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
  checkBoolean("fade", options.fade);
  const curve = checkCurve(options.curve);
  const baseline = options.baseline ?? "zero";
  if (baseline !== "zero" && baseline !== "frame") fail(`baseline must be "zero" or "frame"`);
  const { y1: o1, y2: o2 } = options;
  if ((o1 === undefined) !== (o2 === undefined)) fail("areaY needs both y1 and y2, or y");
  if (o1 !== undefined && options.y !== undefined) fail("areaY takes y, or y1 and y2, not both");
  const x: ChannelData = positionChannel(d, options.x ?? index, "areaY x", "x");
  let channels: Record<string, ChannelData>;
  let top: NumberChannel;
  let bottom: NumberChannel | undefined;
  if (o1 !== undefined) {
    const y1 = numberChannel(d, o1, "areaY y1", "y");
    top = numberChannel(d, o2!, "areaY y2", "y");
    bottom = y1;
    channels = { x, y1, y2: top };
  } else {
    top = numberChannel(d, options.y ?? identity, "areaY y", "y");
    if (baseline === "zero") top = { ...top, baseline: "zero" };
    channels = { x, y: top };
  }
  const xs = numericValues(x);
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
      ctx.x.project(xs, px);
      ctx.y.project(tops, pt);
      let pb: Float64Array;
      let m: number;
      if (bottoms) {
        pb = new Float64Array(n);
        ctx.y.project(bottoms, pb);
        if (!hasRun([px, pt, pb], 2, defined)) return "";
        m = thinned(px, [pt, pb], ctx.width);
      } else {
        // A one-edge area's bottom is a constant, always defined: it neither decides
        // drawability nor thins, and is filled at the kept length.
        if (!hasRun([px, pt], 2, defined)) return "";
        m = thinned(px, [pt], ctx.width);
        pb = new Float64Array(m).fill(baseline === "frame" ? ctx.height : zeroLine(ctx));
      }
      const mask = options.fade ? ` mask="${fadeMask(ctx)}"` : "";
      const vector = options.stroke === undefined ? "" : nonScaling(ctx);
      return `<path ${cls} d="${areaPath(curve, px.subarray(0, m), pt.subarray(0, m), pb.subarray(0, m))}"${paint}${mask}${vector}/>`;
    },
  };
}
