/**
 * Preset option checks and the pieces presets share (M5 §Presets). Every field's type is
 * checked here, so an error names the preset, not the `plot()` option it feeds.
 */

import { fail } from "../errors.ts";
import { toNumber } from "../marks/channel.ts";
import type { Channel } from "../marks/channel.ts";
import type { PlotOptions } from "../plot/resolve.ts";

/** Shared preset options, passed to `plot()` as they are. */
export interface PresetOptions {
  width: number;
  height: number;
  label?: string;
  description?: PlotOptions["description"];
  locale?: string;
  font?: PlotOptions["font"];
  className?: string;
  id?: string;
}

type Kind = "string" | "number" | "boolean" | "object" | "description" | "channel";

const WHAT: Record<Kind, string> = {
  string: "a string",
  number: "a number",
  boolean: "a boolean",
  object: "an object",
  description: "a string, false or a function",
  channel: "a field name or a function",
};

function is(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case "description":
      return typeof v === "string" || v === false || typeof v === "function";
    case "channel":
      return typeof v === "string" || typeof v === "function";
    case "object":
      return typeof v === "object" && v !== null;
    default:
      return typeof v === kind;
  }
}

type Fields = Readonly<Record<string, Kind>>;

/** The shared preset fields, checked and passed to `plot()` as they are. */
export const SHARED: Fields = {
  width: "number",
  height: "number",
  label: "string",
  description: "description",
  locale: "string",
  font: "object",
  className: "string",
  id: "string",
};

/**
 * Checks `o` is an object whose `fields` have their kinds (other keys are ignored);
 * `required` fields must be present. Returns `o` for chaining.
 */
export function checkOptions<O>(
  name: string,
  o: O,
  fields: Fields,
  required: readonly string[] = [],
): O {
  if (typeof o !== "object" || o === null) fail(`${name} options must be an object`);
  const rec = o as Record<string, unknown>;
  for (const [field, kind] of Object.entries(fields)) {
    const v = rec[field];
    if (v === undefined && !required.includes(field)) continue;
    if (!is(kind, v)) fail(`${name} ${field} must be ${WHAT[kind]}`);
  }
  return o;
}

/** The `shared` fields of `o` that are set, ready to spread into a `plot()` call. */
export function plotFields(o: object, shared: Fields = SHARED): Partial<PresetOptions> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(shared)) {
    const v = (o as Record<string, unknown>)[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** `{ [key]: v }` when v is set, else `{}`: an undefined option is left out of a call. */
export function given<K extends string, V>(key: K, v: V | undefined): { [P in K]?: V } {
  return (v === undefined ? {} : { [key]: v }) as { [P in K]?: V };
}

/**
 * The last present row of `rows` for the latest-point dot: y not nullish and finite under
 * the channels' coercion (`toNumber`; > 0 on log), x likewise (a valid Date or a number).
 * Read through the caller's channels at the row's real index. Undefined when none.
 */
export function lastPresent<T>(
  rows: readonly T[],
  x: Channel<T, unknown>,
  y: Channel<T, unknown>,
  log = false,
): { x: unknown; y: unknown } | undefined {
  const read = (c: Channel<T, unknown>, d: T, k: number): unknown =>
    typeof c === "function" ? c(d, k) : d == null ? undefined : (d as Record<string, unknown>)[c];
  for (let k = rows.length - 1; k >= 0; k--) {
    const d = rows[k]!;
    const yk = read(y, d, k);
    if (yk == null) continue;
    const yn = toNumber(yk);
    if (!Number.isFinite(yn) || (log && yn <= 0)) continue;
    const xk = read(x, d, k);
    if (xk != null && Number.isFinite(toNumber(xk))) return { x: xk, y: yk };
  }
  return undefined;
}
