/**
 * Tick label formatting. Precision follows d3-scale's `tickFormat` for a linear scale:
 * `precisionFixed(tickStep(d0, d1, count))`; the digits come from `Intl.NumberFormat`.
 */

import { tickStep } from "./linear.ts";

const DEFAULT_LOCALE = "en-US";
const CACHE_LIMIT = 64;
const cache = new Map<string, Intl.NumberFormat>();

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

function formatter(locale: string, digits: number): Intl.NumberFormat {
  const key = `${locale}|${digits}`;
  let f = cache.get(key);
  if (f === undefined) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    f = new Intl.NumberFormat(resolveLocale(locale), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    cache.set(key, f);
  }
  return f;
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
 * d3's `scale.tickFormat(count)` in precision. Any `locale` string is accepted (D18).
 */
export function linearTickFormat(
  d0: number,
  d1: number,
  count: number,
  locale: string,
): (value: number) => string {
  const f = formatter(locale, precisionFixed(tickStep(d0, d1, count)));
  return (value) => f.format(value);
}

/** Number of cached formatters; exported for the cache-bound test. */
export function cacheSize(): number {
  return cache.size;
}
