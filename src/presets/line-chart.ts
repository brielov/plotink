/**
 * `lineChart` and `multiLineChart`: each is exactly its architecture §Chart kinds `plot()`
 * call, with a latest-point dot on each line's last present row.
 */

import { fail } from "../errors.ts";
import { areaY } from "../marks/area.ts";
import { checkIterable } from "../marks/channel.ts";
import type { Channel } from "../marks/channel.ts";
import { dot } from "../marks/dot.ts";
import { line } from "../marks/line.ts";
import type { Mark } from "../marks/mark.ts";
import { plot } from "../plot.ts";
import { SHARED, checkOptions, lastPresent, plotFields } from "./options.ts";
import type { PresetOptions } from "./options.ts";

export interface LineChartOptions<T> extends PresetOptions {
  x: Channel<T, number | Date>;
  y: Channel<T, number>;
  /** Fill and stroke; default `currentColor`. */
  color?: string;
  /** A log y scale. */
  log?: boolean;
}

/** An area to the frame bottom, a monotone line and a glow dot on the last present point. */
export function lineChart<T>(data: Iterable<T>, options: LineChartOptions<T>): string {
  const o = checkOptions(
    "lineChart",
    options,
    { ...SHARED, x: "channel", y: "channel", color: "string", log: "boolean" },
    ["width", "height", "x", "y"],
  );
  checkIterable(data, "lineChart data");
  const rows = Array.from(data);
  const { x, y, color, log } = o;
  const subject = line(rows, { x, y, curve: "monotone-x", stroke: color, strokeWidth: 1.75 });
  const marks: Mark[] = [
    areaY(rows, {
      x,
      y,
      baseline: "frame",
      fade: true,
      fillOpacity: 0.2,
      curve: "monotone-x",
      fill: color,
    }),
    subject,
  ];
  const last = lastPresent(subject, log === true);
  // `color` defaults to currentColor; a dot without a fill would draw Plot's hollow ring.
  if (last) marks.push(dot([last], { x: "x", y: "y", glow: true, fill: color ?? "currentColor" }));
  return plot({
    ...plotFields(o),
    width: o.width,
    height: o.height,
    y: { type: log ? "log" : "linear", inset: 8 },
    marks,
  });
}

export interface SeriesInput {
  data: readonly { x: number | Date; y: number | null | undefined }[];
  color?: string;
  /** The series' name in the default description. */
  label?: string;
}

/** A series entry's own fields; other keys (an `id` from a record) are ignored. */
const SERIES = { data: "object", color: "string", label: "string" } as const;

export interface MultiLineChartOptions extends PresetOptions {
  /** Appended to each y tick label, e.g. `"%"`. */
  suffix?: string;
}

/**
 * One monotone line and a dot per drawn series, in input order. A series is drawn exactly
 * when `line(s.data, { x: "x", y: "y" }).drawable` is true (§Drawability).
 */
export function multiLineChart(
  series: readonly SeriesInput[],
  options: MultiLineChartOptions,
): string {
  const o = checkOptions("multiLineChart", options, { ...SHARED, suffix: "string" }, [
    "width",
    "height",
  ]);
  if (!Array.isArray(series)) fail("multiLineChart series must be an array");
  const marks: Mark[] = [];
  const lasts: [string, unknown][] = [];
  for (let n = 0; n < series.length; n++) {
    const s: unknown = series[n];
    checkOptions(`multiLineChart series[${n}]`, s, SERIES, ["data"]);
    const { data, color, label } = s as SeriesInput;
    if (!Array.isArray(data)) fail(`multiLineChart series[${n}] data must be an array`);
    const l = line(data, { x: "x", y: "y", curve: "monotone-x", stroke: color });
    if (!l.drawable) continue;
    marks.push(l);
    const last = lastPresent(l);
    if (last) {
      marks.push(dot([last], { x: "x", y: "y", r: 3, fill: color ?? "currentColor" }));
      lasts.push([label ?? `Series ${n + 1}`, last.y]);
    }
  }
  const { suffix, label, description } = o;
  return plot({
    ...plotFields(o),
    width: o.width,
    height: o.height,
    y: suffix === undefined ? undefined : { tickFormat: (_v, _i, s) => s + suffix },
    description:
      description === undefined && label
        ? (f) => `${label}. ${lasts.map(([name, v]) => `${name} ${f.y(Number(v))}`).join("; ")}.`
        : description,
    marks,
  });
}
