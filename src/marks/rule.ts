/**
 * `ruleX(values)` and `ruleY(values)`: a line across the inner plot at each defined value,
 * vertical for x and horizontal for y. The values join their scale's domain.
 */

import { defined } from "../engine/scale.ts";
import { escapeAttr, num } from "../svg/write.ts";
import { checkIterable, positionChannel } from "./channel.ts";
import { checkStroke, classAttr, nonScaling, strokeAttrs } from "./mark.ts";
import type { Mark, RenderContext, StrokeStyle } from "./mark.ts";

export type RuleOptions = StrokeStyle;

function rule(kind: "ruleX" | "ruleY", data: Iterable<unknown>, options: RuleOptions): Mark {
  checkIterable(data, `${kind} values`);
  checkStroke(options);
  const scale = kind === "ruleX" ? "x" : "y";
  const values = Array.from(data);
  const c = positionChannel(values, (v: unknown) => v, `${kind} values`, scale);
  const vs = c.kind === "ordinal" ? new Float64Array(values.length).fill(Number.NaN) : c.values;
  const paint =
    ` stroke="${escapeAttr(options.stroke ?? "currentColor")}" stroke-width="${options.strokeWidth ?? 1}"` +
    strokeAttrs(options);
  const cls = classAttr("chart-rule", options.className);
  return {
    kind,
    drawable: vs.some(Number.isFinite),
    minRun: 1,
    channels: { [scale]: c },
    render(ctx: RenderContext): string {
      const p = new Float64Array(vs.length);
      (scale === "x" ? ctx.x : ctx.y).project(vs, p);
      const end = num(scale === "x" ? ctx.height : ctx.width);
      let out = "";
      for (const v of p) {
        if (!defined(v)) continue;
        const at = num(v);
        out +=
          scale === "x"
            ? `<line x1="${at}" x2="${at}" y1="0" y2="${end}"/>`
            : `<line x1="0" x2="${end}" y1="${at}" y2="${at}"/>`;
      }
      return out ? `<g ${cls}${paint}${nonScaling(ctx)}>${out}</g>` : "";
    },
  };
}

export function ruleX(data: Iterable<unknown>, options: RuleOptions = {}): Mark {
  return rule("ruleX", data, options);
}

export function ruleY(data: Iterable<unknown>, options: RuleOptions = {}): Mark {
  return rule("ruleY", data, options);
}
