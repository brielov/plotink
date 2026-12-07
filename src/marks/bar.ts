/**
 * `barY(data, { x, y })`: one bar per datum on a band x, from y = 0 to y. The baseline's 0
 * is a real 0 in the y extent (Plot's implicit stack); on log the bars rise from the frame
 * bottom (D20). Rows sharing a key overlap: we never stack (D-M3-6).
 */

import { defined } from "../engine/scale.ts";
import { fail } from "../errors.ts";
import { num } from "../svg/write.ts";
import { MISSING, numberChannel, ordinalChannel, rows } from "./channel.ts";
import type { Channel } from "./channel.ts";
import { checkFill, classAttr, fillAttrs, nonScaling, zeroLine } from "./mark.ts";
import type { FillStyle, Mark, RenderContext } from "./mark.ts";

export interface BarOptions<T> extends FillStyle {
  x?: Channel<T, string | number | Date>;
  y?: Channel<T, number>;
}

export function barY<T>(data: Iterable<T>, options: BarOptions<T> = {}): Mark {
  const d = rows(data, "barY");
  if (typeof options !== "object" || options === null) fail("barY options must be an object");
  checkFill(options);
  // Plot's shorthand: data of numbers with no y is y = the value; no x is the index.
  const x = ordinalChannel(d, options.x ?? ((_: T, i: number) => i), "barY x", "x");
  const y = numberChannel(d, options.y ?? ((v: T) => v as number), "barY y", "y");
  const codes = x.codes;
  const ys = y.values;
  let drawable = false;
  for (let i = 0; i < ys.length && !drawable; i++) {
    drawable = codes[i] !== MISSING && Number.isFinite(ys[i]);
  }
  const group = `<g ${classAttr("chart-bar", options.className)}${fillAttrs(options, "currentColor")}>`;
  return {
    kind: "barY",
    drawable,
    minRun: 1,
    channels: { x, y: { ...y, baseline: "zero" } },
    render(ctx: RenderContext): string {
      const band = ctx.xBand;
      if (band === undefined) return "";
      const py = new Float64Array(ys.length);
      ctx.y.project(ys, py);
      const base = zeroLine(ctx);
      const w = num(ctx.x.bandwidth);
      let bars = "";
      for (let i = 0; i < ys.length; i++) {
        const code = codes[i]!;
        if (code === MISSING) continue;
        const bx = band[code]!;
        const by = py[i]!;
        if (!defined(bx) || !defined(by)) continue;
        bars += `<rect x="${num(bx)}" y="${num(Math.min(by, base))}" width="${w}" height="${num(Math.abs(by - base))}"/>`;
      }
      if (!bars) return "";
      const vector = options.stroke === undefined ? "" : nonScaling(ctx);
      return `${group.slice(0, -1)}${vector}>${bars}</g>`;
    },
  };
}
