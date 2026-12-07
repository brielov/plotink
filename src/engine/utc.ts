/**
 * UTC intervals, ticks and nice, ported from d3-time 3.1 (`interval.js`, `ticks.js` and the
 * UTC intervals) and d3-scale 4 (`time.js` `nice`). Times are epoch milliseconds, not Date
 * objects; one scratch Date does the calendar arithmetic. Tick placement depends on the
 * exact field filters below, so keep them as d3 has them: the tests compare against d3.
 */

import { tickStep } from "./linear.ts";
import { MAX_TIME } from "./scale.ts";

/** A d3-time interval on epoch milliseconds. */
export interface Interval {
  floor(t: number): number;
  offset(t: number, step: number): number;
  ceil(t: number): number;
  range(start: number, stop: number): number[];
}

interface Countable extends Interval {
  every(step: number): Interval | null;
}

export const SECOND = 1000;
export const MINUTE = SECOND * 60;
export const HOUR = MINUTE * 60;
export const DAY = HOUR * 24;
const WEEK = DAY * 7;
const MONTH = DAY * 30;
const YEAR = DAY * 365;

const scratch = new Date(0);

/** The module's scratch Date set to `t` (callers are synchronous, so sharing it is safe). */
export function at(t: number): Date {
  scratch.setTime(t);
  return scratch;
}

type Floor = (t: number) => number;
type Offset = (t: number, step: number) => number;

/**
 * d3-time's `timeInterval`, minus the parts the ticker never calls. Inputs pass through
 * TimeClip first, as d3's `new Date(+date)` does, so fractional ms truncate.
 */
function interval(floori: Floor, offseti: Offset): Interval {
  const self: Interval = {
    floor: (t) => floori(clip(t)),
    offset: (t, step) => offseti(clip(t), Math.floor(step)),
    ceil: (t) => floori(offseti(floori(clip(t) - 1), 1)),
    range(start, stop) {
      const out: number[] = [];
      let t = self.ceil(start);
      if (!(t < stop)) return out; // also NaN
      let previous: number;
      do {
        out.push((previous = t));
        t = floori(offseti(t, 1));
      } while (previous < t && t < stop);
      return out;
    },
  };
  return self;
}

/**
 * d3-time's `interval.filter`: the instants for which `test` holds. Deviation: the loops
 * also stop once t leaves the Date range (NaN), where d3 loops forever.
 */
function filtered(floori: Floor, offseti: Offset, test: (t: number) => boolean): Interval {
  const keep = (t: number) => Number.isNaN(t) || test(t);
  return interval(
    (t) => {
      if (!Number.isNaN(t)) while (((t = floori(t)), !keep(t))) t -= 1;
      return t;
    },
    (t, step) => {
      if (!Number.isNaN(t)) {
        if (step < 0) {
          while (++step <= 0) while (((t = offseti(t, -1)), !keep(t)));
        } else {
          while (--step >= 0) while (((t = offseti(t, 1)), !keep(t)));
        }
      }
      return t;
    },
  );
}

/** An interval with d3's `every`: steps > 1 keep the instants whose field divides by step. */
function countable(floori: Floor, offseti: Offset, field: (t: number) => number): Countable {
  const base = interval(floori, offseti);
  return {
    ...base,
    every(step) {
      step = Math.floor(step);
      if (!Number.isFinite(step) || !(step > 0)) return null;
      if (!(step > 1)) return base;
      return filtered(floori, offseti, (t) => field(t) % step === 0);
    },
  };
}

/** ECMAScript TimeClip, which every `Date#setTime` in d3 applies. */
export function clip(t: number): number {
  return Math.abs(t) <= MAX_TIME ? Math.trunc(t) + 0 : Number.NaN;
}

function fixed(unit: number, field: (t: number) => number): Countable {
  return countable(
    (t) => clip(t - (((t % unit) + unit) % unit)),
    (t, step) => clip(t + step * unit),
    field,
  );
}

const utcSecond = fixed(SECOND, (t) => at(t).getUTCSeconds());
const utcMinute = fixed(MINUTE, (t) => at(t).getUTCMinutes());
const utcHour = fixed(HOUR, (t) => at(t).getUTCHours());
// d3-time's ticker uses unixDay: its every(k) keeps days since the epoch divisible by k.
const unixDay = countable(
  (t) => at(t).setUTCHours(0, 0, 0, 0),
  (t, step) => {
    const d = at(t);
    return d.setUTCDate(d.getUTCDate() + step);
  },
  (t) => Math.floor(t / DAY),
);
const utcSunday = interval(
  (t) => {
    const d = at(t);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 7) % 7));
    return d.setUTCHours(0, 0, 0, 0);
  },
  (t, step) => {
    const d = at(t);
    return d.setUTCDate(d.getUTCDate() + step * 7);
  },
);
const utcMonth = countable(
  (t) => {
    const d = at(t);
    d.setUTCDate(1);
    return d.setUTCHours(0, 0, 0, 0);
  },
  (t, step) => {
    const d = at(t);
    return d.setUTCMonth(d.getUTCMonth() + step);
  },
  (t) => at(t).getUTCMonth(),
);

/** d3-time's optimized `utcYear.every(k)`. */
function utcYears(k: number): Interval | null {
  k = Math.floor(k);
  if (!Number.isFinite(k) || !(k > 0)) return null;
  return interval(
    (t) => {
      const d = at(t);
      d.setUTCFullYear(Math.floor(d.getUTCFullYear() / k) * k);
      d.setUTCMonth(0, 1);
      return d.setUTCHours(0, 0, 0, 0);
    },
    (t, step) => {
      const d = at(t);
      return d.setUTCFullYear(d.getUTCFullYear() + step * k);
    },
  );
}

/** d3-time's optimized `millisecond.every(k)`. */
function milliseconds(k: number): Interval | null {
  k = Math.floor(k);
  if (!Number.isFinite(k) || !(k > 0)) return null;
  return interval(
    (t) => clip(Math.floor(t / k) * k),
    (t, step) => clip(t + step * k),
  );
}

export const utcYear: Countable = { ...utcYears(1)!, every: utcYears };
export { utcMonth, unixDay as utcDay, utcHour, utcMinute, utcSecond };

type Entry = readonly [Countable | "week", number, number];
const TICK_INTERVALS: readonly Entry[] = [
  [utcSecond, 1, SECOND],
  [utcSecond, 5, 5 * SECOND],
  [utcSecond, 15, 15 * SECOND],
  [utcSecond, 30, 30 * SECOND],
  [utcMinute, 1, MINUTE],
  [utcMinute, 5, 5 * MINUTE],
  [utcMinute, 15, 15 * MINUTE],
  [utcMinute, 30, 30 * MINUTE],
  [utcHour, 1, HOUR],
  [utcHour, 3, 3 * HOUR],
  [utcHour, 6, 6 * HOUR],
  [utcHour, 12, 12 * HOUR],
  [unixDay, 1, DAY],
  [unixDay, 2, 2 * DAY],
  ["week", 1, WEEK],
  [utcMonth, 1, MONTH],
  [utcMonth, 3, 3 * MONTH],
  [utcYear, 1, YEAR],
];

/** d3-time's `utcTickInterval`: the interval for about `count` ticks over [start, stop]. */
export function utcTickInterval(start: number, stop: number, count: number): Interval | null {
  start = clip(start);
  stop = clip(stop);
  const target = Math.abs(stop - start) / count;
  // bisector(step).right: the number of entries whose step ≤ target; NaN searches past all.
  let i = 0;
  if (!Number.isNaN(target))
    while (i < TICK_INTERVALS.length && TICK_INTERVALS[i]![2] <= target) i++;
  else i = TICK_INTERVALS.length;
  if (i === TICK_INTERVALS.length) return utcYears(tickStep(start / YEAR, stop / YEAR, count));
  if (i === 0) return milliseconds(Math.max(tickStep(start, stop, count), 1));
  const lower = TICK_INTERVALS[i - 1]!;
  const upper = TICK_INTERVALS[i]!;
  const [t, step] = target / lower[2] < upper[2] / target ? lower : upper;
  if (t === "week") return utcSunday;
  return t.every(step);
}

/** d3-time's `utcTicks`: calendar ticks over [start, stop], reversed with the domain. */
export function utcTicks(start: number, stop: number, count: number): number[] {
  start = clip(start);
  stop = clip(stop);
  const reverse = stop < start;
  if (reverse) [start, stop] = [stop, start];
  const iv = utcTickInterval(start, stop, count);
  const out = iv ? iv.range(start, stop + 1) : []; // inclusive stop
  return reverse ? out.reverse() : out;
}

/** d3-scale's calendar `nice(count)`: floor the start and ceil the end to the tick interval. */
export function utcNice(domain: readonly [number, number], count = 10): [number, number] {
  domain = [clip(domain[0]), clip(domain[1])];
  const iv = utcTickInterval(domain[0], domain[1], count);
  if (!iv) return [domain[0], domain[1]];
  const reverse = domain[1] < domain[0];
  const lo = reverse ? domain[1] : domain[0];
  const hi = reverse ? domain[0] : domain[1];
  const d: [number, number] = [iv.floor(lo), iv.ceil(hi)];
  return reverse ? [d[1], d[0]] : d;
}
