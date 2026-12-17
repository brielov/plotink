/**
 * `lineChart` and `multiLineChart`: each is exactly its architecture §Chart kinds `plot()`
 * call, with a latest-point dot on each line's last present row.
 */

import { MAX_TIME } from "../engine/scale.ts";
import { fail } from "../errors.ts";
import { areaY } from "../marks/area.ts";
import { rows } from "../marks/channel.ts";
import type { Channel } from "../marks/channel.ts";
import { dot } from "../marks/dot.ts";
import { line } from "../marks/line.ts";
import type { Mark } from "../marks/mark.ts";
import { plot } from "../plot.ts";
import { SHARED, checkOptions, plotFields } from "./options.ts";
import type { PresetOptions } from "./options.ts";

export interface LineChartOptions<T> extends PresetOptions {
  x: Channel<T, number | Date>;
  y: Channel<T, number>;
  /** Fill and stroke; default `currentColor`. */
  color?: string;
  /** A log y scale. */
  log?: boolean;
}

/** Whether `l` keeps two consecutive points (as `drawable` asks) with x in the Date range. */
function inDateRange(l: Mark): boolean {
  const { x, y } = l.channels;
  if (!x || !y || x.kind === "ordinal" || y.kind === "ordinal") return false;
  let run = 0;
  for (let i = 0; i < x.values.length; i++) {
    const ok = Math.abs(x.values[i]!) <= MAX_TIME && Number.isFinite(y.values[i]);
    run = ok ? run + 1 : 0;
    if (run >= 2) return true;
  }
  return false;
}

/**
 * The latest-point dot's row: the last point `line` draws, read from its own channels
 * (already coerced as the line reads them), y > 0 on log, x inside the Date range on utc; a time x comes back as a Date, so
 * the dot's channel takes the line's kind. Undefined when there is none.
 */
function lastPresent(
  line: Mark,
  log = false,
  utc = false,
): { x: number | Date; y: number } | undefined {
  const { x, y } = line.channels;
  if (!x || !y || x.kind === "ordinal" || y.kind === "ordinal") return undefined;
  for (let k = y.values.length - 1; k >= 0; k--) {
    const xv = x.values[k]!;
    const yv = y.values[k]!;
    if (!Number.isFinite(xv) || !Number.isFinite(yv) || (log && yv <= 0)) continue;
    if (utc && Math.abs(xv) > MAX_TIME) continue; // missing on a utc x (the Date range)
    return { x: x.kind === "time" ? new Date(xv) : xv, y: yv };
  }
  return undefined;
}

/** An area to the frame bottom, a monotone line and a glow dot on the last present point. */
export function lineChart<T>(data: Iterable<T>, options: LineChartOptions<T>): string {
  const o = checkOptions(
    "lineChart",
    options,
    { ...SHARED, x: "channel", y: "channel", color: "string", log: "boolean" },
    ["width", "height", "x", "y"],
  );
  // Read once (a plain array in place), shared by the area and the line.
  const d = rows(data, "lineChart");
  const { x, y, color, log } = o;
  const subject = line(d, { x, y, curve: "monotone-x", stroke: color, strokeWidth: 1.75 });
  const marks: Mark[] = [
    areaY(d, {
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
  /** Appended to each y tick label and each last value in the default description, e.g. `"%"`. */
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
  const drawn: { l: Mark; color?: string; name: string }[] = [];
  for (let n = 0; n < series.length; n++) {
    const s: unknown = series[n];
    checkOptions(`multiLineChart series[${n}]`, s, SERIES, ["data"]);
    const { data, color, label } = s as SeriesInput;
    if (!Array.isArray(data)) fail(`multiLineChart series[${n}] data must be an array`);
    const l = line(data, { x: "x", y: "y", curve: "monotone-x", stroke: color });
    if (l.drawable) drawn.push({ l, color, name: label ?? `Series ${n + 1}` });
  }
  // A Date series makes x utc, where a number past the Date range is missing: a series with
  // no point left there draws nothing, so it gets no dot and no place in the description.
  const utc = drawn.some(({ l }) => l.channels.x?.kind === "time");
  const marks: Mark[] = [];
  const lasts: [string, number][] = [];
  for (const { l, color, name } of drawn) {
    if (utc && !inDateRange(l)) continue;
    const last = lastPresent(l, false, utc);
    if (!last) continue;
    marks.push(l, dot([last], { x: "x", y: "y", r: 3, fill: color ?? "currentColor" }));
    lasts.push([name, last.y]);
  }
  const { suffix, label, description } = o;
  return plot({
    ...plotFields(o),
    width: o.width,
    height: o.height,
    y: suffix === undefined ? undefined : { tickFormat: (_v, _i, s) => s + suffix },
    description:
      description === undefined && label
        ? (f) =>
            `${label}. ${lasts.map(([name, v]) => `${name} ${f.y(v)}${suffix ?? ""}`).join("; ")}.`
        : description,
    marks,
  });
}
