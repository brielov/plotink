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
  return v == null || typeof v === "symbol" ? Number.NaN : Number(v);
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
  return Array.from(data);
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
      if (typeof v === "string" || typeof v === "boolean") return ordinal(data, get, i, v, scale);
      kind = v instanceof Date ? "time" : "number";
    }
    if (kind === "time") {
      const t = typeof v === "string" ? Number.NaN : toNumber(v);
      values[i] = clip(t);
    } else values[i] = toNumber(v);
  }
  return { scale, kind: kind ?? "number", values };
}

/**
 * An ordinal channel from index `start` on (everything before it was nullish), keys
 * interned in first-seen order. Keys are strings for now; M3's band keys follow the
 * architecture's `keyKind` (a later Date must not become a host-time-zone string).
 */
function ordinal<T>(
  data: readonly T[],
  get: (d: T, i: number) => unknown,
  start: number,
  first: unknown,
  scale: "x" | "y",
): ChannelData {
  const index = new Map<string, number>();
  const keys: string[] = [];
  const codes = new Uint32Array(data.length);
  for (let i = start; i < data.length; i++) {
    const key = String(i === start ? first : get(data[i]!, i));
    let code = index.get(key);
    if (code === undefined) index.set(key, (code = keys.push(key) - 1));
    codes[i] = code;
  }
  return { scale, kind: "ordinal", keyKind: "string", codes, keys };
}
