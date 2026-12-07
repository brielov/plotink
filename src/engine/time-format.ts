/**
 * Time tick labels, ported from Plot 0.6 (`inferTimeFormat`, `formatTimeInterval`,
 * `formatConditional`) with d3's strftime formats replaced by `Intl` in UTC (D-M2-1).
 * Each label is one or two lines; line 2 shows only where it changes (the year line, D10).
 */

import { dateFormat } from "./format.ts";
import {
  DAY,
  HOUR,
  MINUTE,
  SECOND,
  utcDay,
  utcHour,
  utcMinute,
  utcMonth,
  utcSecond,
  utcYear,
} from "./utc.ts";
import type { Interval } from "./utc.ts";

const MONTH = DAY * 30;

/** One tick label: line 1, and line 2 when it is shown. */
export type TimeLabel = readonly [string] | readonly [string, string];

type Part = (t: number, locale: string) => string;

const D = new Date(0);
const pad = (v: number, width: number) => String(v).padStart(width, "0");
const intl =
  (options: Intl.DateTimeFormatOptions): Part =>
  (t, locale) =>
    dateFormat(locale, options).format(t);

const year = intl({ year: "numeric" });
const month = intl({ month: "short" });
const day = intl({ day: "numeric" });
const hour = intl({ hour: "numeric" });
const hourMinute = intl({ hour: "numeric", minute: "2-digit" });
const monthDay = intl({ month: "short", day: "numeric" });
// Intl does not zero-pad a lone second or minute, so these are assembled here.
const seconds: Part = (t) => (D.setTime(t), `:${pad(D.getUTCSeconds(), 2)}`);
const millis: Part = (t) => (D.setTime(t), `.${pad(D.getUTCMilliseconds(), 3)}`);
const minuteSeconds: Part = (t) => (
  D.setTime(t),
  `:${pad(D.getUTCMinutes(), 2)}:${pad(D.getUTCSeconds(), 2)}`
);

/** Plot's `utcFormatIntervals`: name, interval, largest tick step it may label, formats. */
const FORMATS: readonly (readonly [Interval, number, Part, Part | undefined])[] = [
  [utcYear, Infinity, year, undefined],
  [utcMonth, Infinity, month, year],
  [utcDay, 6 * MONTH, day, month],
  [utcHour, 3 * DAY, hour, monthDay],
  // Deviation (D-M2-2): Plot's line 2 here is AM/PM, which 24-hour locales lack.
  [utcMinute, 6 * HOUR, hourMinute, monthDay],
  [utcSecond, 30 * MINUTE, seconds, hourMinute],
];
const MILLIS = [millis, minuteSeconds] as const;

/** isoformat's `format`, which Plot's `formatDefault` uses when no interval fits. */
function iso(t: number): string {
  D.setTime(t);
  const y = D.getUTCFullYear();
  const h = D.getUTCHours();
  const m = D.getUTCMinutes();
  const s = D.getUTCSeconds();
  const ms = D.getUTCMilliseconds();
  const yy = y < 0 ? `-${pad(-y, 6)}` : y > 9999 ? `+${pad(y, 6)}` : pad(y, 4);
  const time =
    h || m || s || ms
      ? `T${pad(h, 2)}:${pad(m, 2)}${s || ms ? `:${pad(s, 2)}${ms ? `.${pad(ms, 3)}` : ""}` : ""}Z`
      : "";
  return `${yy}-${pad(D.getUTCMonth() + 1, 2)}-${pad(D.getUTCDate(), 2)}${time}`;
}

/** Plot's `inferTimeFormat` over the tick values: the two line formats, or undefined. */
function inferFormat(ticks: readonly number[]): readonly [Part, Part | undefined] | undefined {
  let step: number | undefined;
  for (let i = 1; i < ticks.length; i++) {
    const gap = Math.abs(ticks[i]! - ticks[i - 1]!);
    if (step === undefined || gap > step) step = gap;
  }
  if (step !== undefined && step < SECOND) return MILLIS;
  for (const [interval, maxStep, line1, line2] of FORMATS) {
    if (step !== undefined && step > maxStep) break;
    if (interval === utcHour && !step) break; // a single tick
    if (ticks.every((t) => interval.floor(t) >= t)) return [line1, line2];
  }
  return undefined;
}

/**
 * Labels for UTC ticks in `locale` (already resolved). Line 2 shows unless it equals line 2
 * of the chronologically previous tick (Plot's `formatConditional` with `orderof`).
 */
export function timeLabels(ticks: readonly number[], locale: string): TimeLabel[] {
  const format = inferFormat(ticks);
  if (format === undefined) return ticks.map((t) => [iso(t)]);
  const [line1, line2] = format;
  if (line2 === undefined) return ticks.map((t) => [line1(t, locale)]);
  const first = ticks[0]!;
  const last = ticks[ticks.length - 1]!;
  const order = last > first ? 1 : last < first ? -1 : 0;
  const seconds = ticks.map((t) => line2(t, locale));
  return ticks.map((t, i) => {
    const j = i - order;
    const shown = i === j || seconds[j] === undefined || seconds[j] !== seconds[i];
    return shown ? [line1(t, locale), seconds[i]!] : [line1(t, locale)];
  });
}
