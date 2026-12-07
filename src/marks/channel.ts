/**
 * Channel materialization: one pass over a mark's data into typed arrays (architecture
 * §Channels), with Plot's kind inference and coercion.
 */

import { clip } from "../engine/utc.ts";
import { fail } from "../errors.ts";
import type { ChannelData } from "./mark.ts";

/** A field name, or an accessor called with each datum and its index (Plot's channels). */
export type Channel<T, V> = (keyof T & string) | ((d: T, i: number) => V | null | undefined);

/** Plot's number coercion (`x == null ? NaN : Number(x)`); symbols are missing, not thrown. */
export function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  // A Date's own time value: `Number(date)` takes the Symbol.toPrimitive → valueOf path,
  // ~10× slower per row (perf-log, M2 guard). Differs only for subclasses overriding them.
  if (v instanceof Date) return v.getTime();
  if (v == null || typeof v === "symbol") return Number.NaN;
  // A value whose conversion throws (a Temporal object, a null-prototype object) is missing.
  try {
    return Number(v);
  } catch {
    return Number.NaN;
  }
}

/** Throws `<what> must be iterable` unless `value` is. */
export function checkIterable(value: unknown, what: string): void {
  if (
    value == null ||
    typeof (value as Partial<Iterable<unknown>>)[Symbol.iterator] !== "function"
  ) {
    fail(`${what} must be iterable`);
  }
}

/** A numeric channel's data. */
export type NumberChannel = ChannelData & { kind: "number"; values: Float64Array };

/** Reads `data` once into an array, rejecting what is not iterable. */
export function rows<T>(data: Iterable<T>, mark: string): T[] {
  checkIterable(data, `${mark} data`);
  // A plain array is read in place (copying was a quarter of a 100k render, perf log); other
  // iterables, and Array subclasses that may override their iterator, are copied once.
  return Array.isArray(data) && Object.getPrototypeOf(data) === Array.prototype
    ? (data as T[])
    : Array.from(data);
}

function accessor<T>(channel: Channel<T, unknown>, name: string): (d: T, i: number) => unknown {
  if (typeof channel === "function") return channel;
  if (typeof channel === "string")
    return (d) => (d == null ? undefined : (d as Record<string, unknown>)[channel]);
  return fail(`${name} must be a field name or a function`);
}

/** A quantitative channel: Plot's number coercion; Dates give their epoch ms. */
export function numberChannel<T>(
  data: readonly T[],
  channel: Channel<T, unknown>,
  name: string,
  scale: "x" | "y",
): NumberChannel {
  const get = accessor(channel, name);
  const values = new Float64Array(data.length);
  for (let i = 0; i < data.length; i++) values[i] = toNumber(get(data[i]!, i));
  return { scale, kind: "number", values };
}

/**
 * A position channel whose kind comes from its first non-nullish value, as Plot infers it:
 * a Date makes it `time`, a string or boolean `ordinal`, anything else `number`. One pass
 * over the data; raw values are kept only for an ordinal channel. In a time channel a later
 * string is missing (deviation: Plot parses ISO strings there, D-M2-3), and numbers go
 * through TimeClip as Plot's `new Date(x)` does.
 */
export function positionChannel<T>(
  data: readonly T[],
  channel: Channel<T, unknown>,
  name: string,
  scale: "x" | "y",
): ChannelData {
  const get = accessor(channel, name);
  const values = new Float64Array(data.length);
  let kind: "number" | "time" | undefined;
  for (let i = 0; i < data.length; i++) {
    const v = get(data[i]!, i);
    if (kind === undefined && v != null) {
      if (typeof v === "string" || typeof v === "boolean") return ordinalFrom(data, get, i, scale);
      kind = v instanceof Date ? "time" : "number";
    }
    if (kind === "time") {
      // A plain Date's time value is already TimeClipped: clip was a fifth of a 100k Date
      // lineChart (perf log). Subclasses may override getTime, so they are clipped.
      if (v instanceof Date && Object.getPrototypeOf(v) === Date.prototype) values[i] = v.getTime();
      else values[i] = clip(typeof v === "string" ? Number.NaN : toNumber(v));
    } else values[i] = toNumber(v);
  }
  const c: ChannelData = { scale, kind: kind ?? "number", values };
  return channel === index ? { ...c, index: true } : c;
}

/** Plot's shorthand accessors: no x is the index; no y, on data of numbers, is the value. */
export const index = (_: unknown, i: number): number => i;
export const identity = (v: unknown): number => v as number;

/**
 * A position channel's values for a continuous mark. An ordinal channel reads as all
 * missing: plot reports it (D19 on the resolved scale), so it never draws.
 */
export function numericValues(c: ChannelData): Float64Array {
  return c.kind === "ordinal" ? new Float64Array(c.codes.length).fill(Number.NaN) : c.values;
}

/** The code of a missing key: no key table entry, never interned (plan §Data layout). */
export const MISSING = 0xffffffff;

type KeyKind = "string" | "number" | "time";

/** The key kind of a value, or undefined for a missing one. */
function kindOf(v: unknown): KeyKind | undefined {
  if (typeof v === "string" || typeof v === "boolean") return "string";
  if (typeof v === "number") return Number.isFinite(v) ? "number" : undefined;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : "time";
  return undefined;
}

/**
 * An ordinal channel: keys interned in first-seen order, their kind from the first defined
 * value (strings and booleans as `String(v)`, finite numbers, valid Dates as epoch ms after
 * TimeClip). Missing values and values of another kind keep the code MISSING.
 */
function ordinalFrom<T>(
  data: readonly T[],
  get: (d: T, i: number) => unknown,
  start: number,
  scale: "x" | "y",
): ChannelData & { kind: "ordinal" } {
  const codeOf = new Map<string | number, number>();
  const keys: (string | number)[] = [];
  const codes = new Uint32Array(data.length).fill(MISSING);
  let kind: KeyKind | undefined;
  for (let i = start; i < data.length; i++) {
    const v = get(data[i]!, i);
    const k = kindOf(v);
    if (k === undefined) continue;
    kind ??= k;
    if (k !== kind) continue;
    const key =
      k === "string" ? String(v) : k === "number" ? (v as number) : clip((v as Date).getTime());
    let code = codeOf.get(key);
    if (code === undefined) codeOf.set(key, (code = keys.push(key) - 1));
    codes[i] = code;
  }
  // A channel with no keys carries any keyKind; plot ignores it (keys.length === 0).
  return { scale, kind: "ordinal", keyKind: kind ?? "string", codes, keys };
}

/** An ordinal channel on a band scale (barY's x), whatever the kind of its keys. */
export function ordinalChannel<T>(
  data: readonly T[],
  channel: Channel<T, unknown>,
  name: string,
  scale: "x" | "y",
): ChannelData & { kind: "ordinal" } {
  return { ...ordinalFrom(data, accessor(channel, name), 0, scale), band: true };
}
