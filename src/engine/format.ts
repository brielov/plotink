/**
 * Tick label formatting. Precision follows d3-scale's `tickFormat` for a linear scale:
 * `precisionFixed(tickStep(d0, d1, count))`; the digits come from `Intl`. Negative labels
 * use U+2212 and −0 prints as 0, as in d3-format (D16).
 */

import { tickStep } from "./linear.ts";

const DEFAULT_LOCALE = "en-US";
const CACHE_LIMIT = 64;
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
const MINUS = String.fromCharCode(0x2212);

/**
 * The locale to format in: the given one if the runtime supports it, else en-US (D18).
 * Malformed tags fall back instead of throwing.
 */
export function resolveLocale(locale: string | undefined): string {
  if (locale === undefined) return DEFAULT_LOCALE;
  try {
    const [supported] = Intl.NumberFormat.supportedLocalesOf(locale);
    return supported ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * A cached Intl formatter. Construction costs ~72 µs for a DateTimeFormat (M2 spike), so
 * formatters are kept; the bound evicts the oldest entry, since locales may be request data.
 */
function cached<F extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => F): F {
  let f = cache.get(key) as F | undefined;
  if (f === undefined) {
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    f = make();
    cache.set(key, f);
  }
  return f;
}

/** A cached `Intl.NumberFormat` for an already resolved locale. */
function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  return cached(
    `n|${locale}|${JSON.stringify(options)}`,
    () => new Intl.NumberFormat(locale, options),
  );
}

/**
 * A cached `Intl.DateTimeFormat` in UTC for an already resolved locale. Always Gregorian:
 * the ticks sit on Gregorian days, months and years, so a locale whose default calendar is
 * another (fa-IR, ar-SA) keeps its digits and names but not its year and month boundaries.
 * `key` is the options' cache key, for callers that format per tick and compute it once.
 */
export function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
  key = JSON.stringify(options),
): Intl.DateTimeFormat {
  return cached(
    `d|${locale}|${key}`,
    () => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC", calendar: "gregory" }),
  );
}

/** `v` zero-padded to `width` digits in the locale's digits (time labels' `:05`, `.250`). */
export function paddedInteger(v: number, width: number, locale: string): string {
  return numberFormat(locale, { minimumIntegerDigits: width, useGrouping: false }).format(v);
}

function fixed(locale: string, digits: number): Intl.NumberFormat {
  return numberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: "negative",
  });
}

function compact(locale: string, min: number, max: number): Intl.NumberFormat {
  return numberFormat(locale, {
    notation: "compact",
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    signDisplay: "negative",
  });
}

function minus(label: string): string {
  return label.replace("-", MINUS);
}

/** d3-format's exponent of |x| in scientific notation, or NaN for 0 and non-finite x. */
function exponent(x: number): number {
  if (!Number.isFinite(x) || x === 0) return Number.NaN;
  const s = Math.abs(x).toExponential();
  return Number(s.slice(s.indexOf("e") + 1));
}

/**
 * d3-format `precisionFixed`, clamped to what Intl accepts: [0, 100]. NaN (a zero or
 * non-finite step, from a degenerate domain) gives 0, where d3 keeps its default of 6.
 */
export function precisionFixed(step: number): number {
  const p = Math.max(0, -exponent(Math.abs(step)));
  return Number.isNaN(p) ? 0 : Math.min(100, p);
}

/**
 * Returns a formatter for the ticks of the linear domain [d0, d1] at `count`, matching
 * d3's `scale.tickFormat(count)`. `locale` must come from `resolveLocale`.
 */
export function linearTickFormat(
  d0: number,
  d1: number,
  count: number,
  locale: string,
): (value: number) => string {
  const f = fixed(locale, precisionFixed(tickStep(d0, d1, count)));
  return (value) => minus(f.format(value));
}

/** D13's compact range: the widest label is over 7 characters and max |tick| ≥ 1e4. */
function compactRange(ticks: readonly number[], labels: readonly string[]): boolean {
  // Index loops: a spread into Math.max overflows the stack on huge tick counts.
  let widest = 0;
  let largest = 0;
  for (let i = 0; i < ticks.length; i++) {
    widest = Math.max(widest, labels[i]!.length);
    largest = Math.max(largest, Math.abs(ticks[i]!));
  }
  return widest > 7 && largest >= 1e4;
}

/**
 * Labels for number ticks: d3's fixed labels, or compact ones when the widest fixed label
 * is over 7 characters and max |tick| ≥ 1e4 (D13). Compact labels use the fewest fraction
 * digits d ≤ 3 at which every tick is exact in its compact unit and the labels are distinct
 * (D-M2-5). If no d works, the fixed labels stay.
 */
export function numberLabels(
  ticks: readonly number[],
  d0: number,
  d1: number,
  count: number,
  locale: string,
): string[] {
  const format = linearTickFormat(d0, d1, count, locale);
  const labels = ticks.map(format);
  if (!compactRange(ticks, labels)) return labels;
  const full = compact(locale, 0, 6);
  const exactLabels = ticks.map((t) => full.format(t));
  for (let d = 0; d <= 3; d++) {
    const short = compact(locale, 0, d);
    if (!ticks.every((t, i) => short.format(t) === exactLabels[i])) continue;
    const f = compact(locale, d, d);
    const out = ticks.map((t) => minus(f.format(t)));
    if (new Set(out).size === out.length) return out;
  }
  return labels;
}

/** Number of cached formatters; exported for the cache-bound test. */
export function cacheSize(): number {
  return cache.size;
}

/** The fewest significant digits (1–17) that write `t` exactly. */
function exactDigits(t: number): number {
  // A safe integer's are its digits without trailing zeros: no toPrecision search (500
  // band keys spent a quarter of the render there; perf log, full pass).
  if (Number.isSafeInteger(t) && t !== 0) {
    let m = Math.abs(t);
    while (m % 10 === 0) m /= 10;
    let d = 1;
    for (let p = 10; p <= m; p *= 10) d++;
    return d;
  }
  for (let p = 1; p < 17; p++) if (+t.toPrecision(p) === t) return p;
  return 17;
}

/**
 * Labels for log ticks (D-M3-1): d3's label selection (`labelled`; the rest get ""),
 * rendered by Intl at each tick's fewest exact significant digits (d3 trims to exact), so
 * linear-fallback ticks such as 1005 keep their digits. Compact from 1e4; scientific below
 * 1e-4 or from 1e15, where plain digits would run to hundreds of characters. Ticks are
 * positive.
 */
export function logLabels(
  ticks: readonly number[],
  labelled: readonly boolean[],
  locale: string,
): string[] {
  return ticks.map((t, i) => {
    if (!labelled[i]) return "";
    const notation = t < 1e-4 || t >= 1e15 ? "scientific" : t >= 1e4 ? "compact" : "standard";
    return minus(
      numberFormat(locale, { notation, maximumSignificantDigits: exactDigits(t) }).format(t),
    );
  });
}

/** A number at its exact significant digits through Intl, with U+2212 (band number keys). */
export function exactLabel(v: number, locale: string): string {
  return minus(numberFormat(locale, { maximumSignificantDigits: exactDigits(v) }).format(v));
}

/** Formatters for a function `description` (architecture §Accessibility). */
export interface Formatters {
  x(v: number | Date): string;
  y(v: number): string;
}

/**
 * The description formatters (architecture §Accessibility): dates in `dateStyle: "medium"`
 * (UTC); numbers, x and y alike, at the y tick precision + 2 in fixed notation, or compact
 * with 3 significant digits on a log y or when the y ticks are in D13's compact range. A
 * missing value (nullish, NaN, ±Infinity, an invalid Date) prints "".
 */
export function valueFormatters(
  yTicks: readonly number[],
  yDomain: readonly [number, number],
  yLog: boolean,
  locale: string,
): Formatters {
  // Fewer than 2 ticks (only with an explicit `ticks` list or count): the step of 10 ticks
  // over the domain, and the domain ends stand in for the tick labels below.
  const step = Math.abs(
    yTicks.length > 1 ? yTicks[1]! - yTicks[0]! : tickStep(yDomain[0], yDomain[1], 10),
  );
  const p = precisionFixed(step);
  const tick = fixed(locale, p);
  const shown = yTicks.length > 1 ? yTicks : yDomain;
  const labels = shown.map((t) => tick.format(t));
  const f =
    yLog || compactRange(shown, labels)
      ? numberFormat(locale, {
          notation: "compact",
          maximumSignificantDigits: 3,
          signDisplay: "negative",
        })
      : fixed(locale, Math.min(100, p + 2));
  const number = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? minus(f.format(v)) : "";
  const date = dateFormat(locale, { dateStyle: "medium" });
  return {
    x: (v) =>
      v instanceof Date ? (Number.isFinite(v.getTime()) ? date.format(v) : "") : number(v),
    y: number,
  };
}
