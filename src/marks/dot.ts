/**
 * `dot(data, { x, y })`: a circle per defined point. Plot's defaults: no fill, a
 * currentColor stroke of width 1.5, radius 3; a fill that is not none-ish turns the
 * default stroke off. `glow` adds a halo of radius 3r under the radial alpha mask and an
 * inner dot in `var(--chart-surface)`, the page background (D11, D-M3-5, D-M5-3).
 */

import { defined } from "../engine/scale.ts";
import { MAX_SIZE, badNumber, checkBoolean, fail } from "../errors.ts";
import { escapeAttr, num } from "../svg/write.ts";
import { identity, index, numberChannel, numericValues, positionChannel, rows } from "./channel.ts";
import type { Channel } from "./channel.ts";
import { glowMask } from "./defs.ts";
import { checkFill, classAttr, hasRun, noneish, strokeAttrs } from "./mark.ts";
import type { FillStyle, Mark, RenderContext } from "./mark.ts";

export interface DotOptions<T> extends FillStyle {
  x?: Channel<T, number | Date>;
  y?: Channel<T, number>;
  r?: number;
  glow?: boolean;
}

/** The inner glow dot's share of the radius. */
const CORE = 0.4;

export function dot<T>(data: Iterable<T>, options: DotOptions<T>): Mark {
  const d = rows(data, "dot");
  if (typeof options !== "object" || options === null) fail("dot options must be an object");
  checkBoolean("glow", options.glow);
  checkFill(options, "dot");
  const r = options.r ?? 3;
  // Bounded: a radius past the coordinate range draws nothing anyway, and 3 × r must stay finite.
  if (typeof r !== "number" || !(r >= 0 && r <= MAX_SIZE))
    badNumber(`r must be a number in [0, ${MAX_SIZE}]`);
  const x = positionChannel(d, options.x ?? index, "dot x", "x");
  const y = numberChannel(d, options.y ?? identity, "dot y", "y");
  const xs = numericValues(x);
  const filled = !noneish(options.fill);
  const fill = escapeAttr(options.fill ?? "none");
  const stroke = escapeAttr(options.stroke ?? (filled ? "none" : "currentColor"));
  let paint = ` fill="${fill}"`;
  if (stroke !== "none")
    paint += ` stroke="${stroke}" stroke-width="${options.strokeWidth ?? 1.5}"`;
  if (options.fillOpacity !== undefined) paint += ` fill-opacity="${options.fillOpacity}"`;
  paint += strokeAttrs(options);
  const halo = escapeAttr(
    filled ? options.fill! : noneish(options.stroke) ? "currentColor" : options.stroke!,
  );
  const cls = classAttr("chart-dot", options.className);
  return {
    kind: "dot",
    drawable: hasRun([xs, y.values], 1, Number.isFinite),
    minRun: 1,
    channels: { x, y },
    render(ctx: RenderContext): string {
      const px = new Float64Array(xs.length);
      const py = new Float64Array(xs.length);
      ctx.x.project(xs, px);
      ctx.y.project(y.values, py);
      const mask = options.glow ? glowMask(ctx) : "";
      let out = "";
      for (let i = 0; i < px.length; i++) {
        if (!defined(px[i]!) || !defined(py[i]!)) continue;
        const at = `cx="${num(px[i]!)}" cy="${num(py[i]!)}"`;
        if (mask) out += `<circle ${at} r="${num(3 * r)}" fill="${halo}" mask="${mask}"/>`;
        out += `<circle ${at} r="${num(r)}"${paint}/>`;
        if (mask) out += `<circle ${at} r="${num(CORE * r)}" fill="var(--chart-surface)"/>`;
      }
      return out ? `<g ${cls}>${out}</g>` : "";
    },
  };
}
