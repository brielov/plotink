/**
 * Preset option checks and the pieces presets share (M5 §Presets). Every field's type is
 * checked here, so an error names the preset, not the `plot()` option it feeds.
 */

import { fail } from "../errors.ts";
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

/**
 * The `shared` fields of `o`, for a `plot()` call. An undefined field passes through:
 * `plot()` and the marks read an undefined option as an absent one.
 */
export function plotFields(o: object, shared: Fields = SHARED): Partial<PresetOptions> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(shared)) out[k] = (o as Record<string, unknown>)[k];
  return out;
}
