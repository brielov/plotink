/**
 * `sparkline` and `bars`: small stretch charts for table rows, each exactly its
 * architecture §Chart kinds `plot()` call. Default size 120 × 32.
 */

import { areaY } from "../marks/area.ts";
import { barY } from "../marks/bar.ts";
import { checkIterable, toNumber } from "../marks/channel.ts";
import { lineY } from "../marks/line-y.ts";
import { ruleY } from "../marks/rule.ts";
import { plot } from "../plot.ts";
import type { PlotOptions } from "../plot/resolve.ts";
import { SHARED, checkOptions, plotFields } from "./options.ts";

export interface SparklineOptions {
  width?: number;
  height?: number;
  label?: string;
  description?: PlotOptions["description"];
  locale?: string;
  /** Fill and stroke; default `currentColor`. */
  color?: string;
  className?: string;
  id?: string;
}

export type BarsOptions = SparklineOptions;

type Value = number | null | undefined;

/** The shared fields less `font`, which sparkline and bars do not take. */
const { font: _font, ...FIELDS } = SHARED;

function setup(name: string, values: Iterable<Value>, options: SparklineOptions) {
  const o = checkOptions(name, options, { ...FIELDS, color: "string" });
  checkIterable(values, `${name} values`);
  return {
    o,
    v: Array.from(values),
    base: {
      ...plotFields(o, FIELDS),
      width: o.width ?? 120,
      height: o.height ?? 32,
      stretch: true,
    },
  };
}

/** A stretch line with a faded area to the frame bottom. */
export function sparkline(values: Iterable<Value>, options: SparklineOptions = {}): string {
  const { o, v, base } = setup("sparkline", values, options);
  return plot({
    ...base,
    y: { inset: 2 },
    marks: [
      areaY(v, { baseline: "frame", fade: true, curve: "monotone-x", fill: o.color }),
      lineY(v, { curve: "monotone-x", strokeWidth: 1.5, stroke: o.color }),
    ],
  });
}

/** Stretch bars by index, the last one emphasized; a zero rule when a value is negative. */
export function bars(values: Iterable<Value>, options: BarsOptions = {}): string {
  const { o, v, base } = setup("bars", values, options);
  const n = v.length;
  let min = Infinity;
  // Coerced as barY reads y, so every bar drawn below zero gets the rule.
  for (const x of v) {
    const y = toNumber(x);
    if (Number.isFinite(y)) min = Math.min(min, y);
  }
  return plot({
    ...base,
    x: { paddingInner: 0.2 },
    marks: [
      barY(
        v.slice(0, -1).map((y, i) => ({ i, v: y })),
        { x: "i", y: "v", opacity: 0.35, fill: o.color },
      ),
      barY([{ i: n - 1, v: v.at(-1) }], { x: "i", y: "v", fill: o.color }),
      ...(min < 0 ? [ruleY([0], { className: "chart-zero" })] : []),
    ],
  });
}
