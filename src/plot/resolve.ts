/**
 * Option validation, scale inference and layout: everything plot decides before any
 * markup is written. Internal; tests import it to check layout directly.
 */

import { bandScale } from "../engine/band.ts";
import type { Formatters } from "../engine/format.ts";
import { exactLabel, logLabels, numberLabels, resolveLocale } from "../engine/format.ts";
import { linearScale, nice as niceDomain, ticks as linearTicks } from "../engine/linear.ts";
import { logLabelled, logNice, logScale, logTicks } from "../engine/log.ts";
import { measure, sans } from "../engine/metrics.ts";
import type { FontMetrics } from "../engine/metrics.ts";
import { MAX_TIME, defined } from "../engine/scale.ts";
import type { Scale } from "../engine/scale.ts";
import { timeLabels } from "../engine/time-format.ts";
import { utcNice, utcTicks } from "../engine/utc.ts";
import {
  MAX_SIZE,
  MAX_TICKS,
  badNumber,
  checkBoolean,
  checkFinite,
  fail,
  unsupported,
} from "../errors.ts";
import { MISSING } from "../marks/channel.ts";
import type { ChannelData, Mark } from "../marks/mark.ts";

/** Projects plain numbers through a scale. */
export function project(values: readonly number[], scale: Scale): Float64Array {
  const out = new Float64Array(values.length);
  scale.project(Float64Array.from(values), out);
  return out;
}

/** x tick positions: band centres (start + bandwidth / 2); continuous scales have bandwidth 0. */
export function tickPositions(ticks: readonly number[], scale: Scale): Float64Array {
  const xs = project(ticks, scale);
  for (let i = 0; i < xs.length; i++) xs[i]! += scale.bandwidth / 2;
  return xs;
}

/** Tick labels, each as its lines. */
type Labels = readonly (readonly string[])[];

export interface ScaleOptions {
  type?: "linear" | "log" | "utc" | "band";
  domain?: readonly [number | Date, number | Date] | readonly (string | number | Date)[];
  nice?: boolean | number;
  zero?: boolean;
  inset?: number;
  padding?: number;
  paddingInner?: number;
  paddingOuter?: number;
  ticks?: number | readonly (number | Date | string)[];
  tickFormat?: (value: number | Date | string, index: number, defaultLabel: string) => string;
  axis?: boolean;
  grid?: boolean;
}

export type { Formatters };

export interface PlotOptions {
  width: number;
  height: number;
  marks: readonly Mark[];
  label?: string;
  description?: string | false | ((f: Formatters) => string);
  x?: ScaleOptions;
  y?: ScaleOptions;
  locale?: string;
  font?: { size?: number; metrics?: FontMetrics };
  margin?: Partial<{ top: number; right: number; bottom: number; left: number }>;
  stretch?: boolean;
  className?: string;
  id?: string;
}

/** One resolved axis: its scale, domain, ticks and their labels. */
interface ResolvedScale {
  readonly scale: Scale;
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
  /** Tick labels as their lines (one, or two on utc), or empty when the axis is hidden. */
  readonly labels: Labels;
  /** x only: each label's anchored position, its tick clamped so the label stays inside. */
  readonly anchors: readonly number[];
  readonly grid: boolean;
}

type ScaleType = Scale["type"];

/** A band scale's keys in domain order, and their kind. */
interface BandKeys {
  readonly keys: readonly (string | number)[];
  readonly kind: "string" | "number" | "time";
}

export interface Resolved {
  readonly width: number;
  readonly height: number;
  readonly margin: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly fontSize: number;
  /** The resolved locale (D18). */
  readonly locale: string;
  /** Margins 0, no axes or grid; the SVG stretches to its box (§Stretch). */
  readonly stretch: boolean;
  readonly x: ResolvedScale;
  readonly y: ResolvedScale;
  /** The marks that are drawable under the resolved scales, in order. */
  readonly marks: readonly Mark[];
  /** Per drawable mark: on a band x, the band start of each of its own keys (NaN outside the domain). */
  readonly xBands: readonly (Float64Array | undefined)[];
}

const DEFAULT_FONT_SIZE = 12.5;
const ID = /^[A-Za-z][\w-]*$/;
const LABEL_GAP = 8;
const GUTTER_CAP = 0.4;

/** A size in (0, MAX_SIZE]: past that nothing can be drawn (the 1e9 coordinate limit). */
function positive(name: string, v: unknown): void {
  if (typeof v !== "number" || !(v > 0 && v <= MAX_SIZE)) {
    badNumber(`${name} must be a number in (0, ${MAX_SIZE}]`);
  }
}

/** Each element of `list`, holes included as undefined (`forEach` and `some` skip them). */
function each<V>(list: readonly V[], f: (v: V | undefined, i: number) => void): void {
  for (let i = 0; i < list.length; i++) f(list[i], i);
}

function isDate(v: unknown): v is Date {
  return v instanceof Date;
}

/** A number or Date option value as a number; invalid values are a RangeError. */
function finiteValue(name: string, v: unknown): number {
  if (typeof v !== "number" && !isDate(v)) fail(`${name} must be numbers or Dates`);
  const n = +v;
  if (!Number.isFinite(n)) badNumber(`${name} must be finite numbers or valid Dates`);
  return n;
}

function checkScaleOptions(axis: "x" | "y", o: ScaleOptions): void {
  const allowed = axis === "x" ? ["linear", "utc", "log", "band"] : ["linear", "log"];
  if (o.type !== undefined && typeof o.type !== "string") fail(`${axis}.type must be a string`);
  if (o.type !== undefined && !allowed.includes(o.type)) unsupported(`${axis}.type "${o.type}"`);
  checkFinite(`${axis}.ticks`, Array.isArray(o.ticks) ? undefined : o.ticks);
  if (typeof o.ticks === "number" && !(o.ticks >= 0 && o.ticks <= MAX_TICKS)) {
    badNumber(`${axis}.ticks must be a count in [0, ${MAX_TICKS}] or an array`);
  }
  // Band ticks may be string keys; anywhere else a string tick is never inside the domain.
  if (Array.isArray(o.ticks)) {
    each(o.ticks, (t) => {
      if (axis === "y" || typeof t !== "string") finiteValue(`${axis}.ticks`, t);
    });
  }
  checkFinite(`${axis}.inset`, o.inset);
  if (o.inset !== undefined && o.inset < 0) badNumber(`${axis}.inset must be ≥ 0`);
  for (const k of ["padding", "paddingInner"] as const) {
    checkFinite(`${axis}.${k}`, o[k]);
    if (o[k] !== undefined && !(o[k] >= 0 && o[k] <= 1))
      badNumber(`${axis}.${k} must be in [0, 1]`);
  }
  checkFinite(`${axis}.paddingOuter`, o.paddingOuter);
  if (o.paddingOuter !== undefined && o.paddingOuter < 0) {
    badNumber(`${axis}.paddingOuter must be ≥ 0`);
  }
  const d = o.domain;
  if (d !== undefined && !Array.isArray(d)) fail(`${axis}.domain must be an array`);
  // A band domain is a list of keys; whether a list is allowed depends on the resolved type.
  const list =
    axis === "x" &&
    d !== undefined &&
    (o.type === "band" || d.length !== 2 || d.some((v) => typeof v === "string"));
  if (list) {
    if (o.type !== undefined && o.type !== "band") fail(`${axis}.domain must be a pair`);
    each(d, (v) => {
      if (typeof v !== "string") finiteValue(`${axis}.domain`, v);
    });
  } else if (d !== undefined) {
    if (d.length !== 2) fail(`${axis}.domain must be a pair`);
    each(d, (v) => finiteValue(`${axis}.domain`, v));
    if (isDate(d[0]) !== isDate(d[1])) fail(`${axis}.domain must not mix numbers and Dates`);
    if (axis === "y" && isDate(d[0])) unsupported("a utc y scale");
    if (o.type === "log" && isDate(d[0])) fail(`${axis}.domain of a log scale must be numbers`);
    if (o.type === "log" && !(+d[0]! > 0 && +d[1]! > 0)) {
      badNumber(`${axis}.domain of a log scale must be numbers > 0`);
    }
  }
  if (o.type === "log" && o.zero === true) fail(`${axis}.zero cannot apply to a log scale`);
  if (typeof o.nice === "number") checkFinite(`${axis}.nice`, o.nice);
  else checkBoolean(`${axis}.nice`, o.nice);
  for (const k of ["zero", "axis", "grid"] as const) checkBoolean(`${axis}.${k}`, o[k]);
  if (o.tickFormat !== undefined && typeof o.tickFormat !== "function") {
    fail(`${axis}.tickFormat must be a function`);
  }
}

function validate(o: PlotOptions): void {
  if (typeof o !== "object" || o === null) fail("plot options must be an object");
  for (const k of ["label", "className", "id", "locale"] as const) {
    if (o[k] !== undefined && typeof o[k] !== "string") fail(`${k} must be a string`);
  }
  if (
    o.description !== undefined &&
    o.description !== false &&
    !["string", "function"].includes(typeof o.description)
  ) {
    fail("description must be a string, false or a function");
  }
  for (const k of ["x", "y", "font", "margin"] as const) {
    const v: unknown = o[k];
    if (v !== undefined && (typeof v !== "object" || v === null || Array.isArray(v))) {
      fail(`${k} must be an object`);
    }
  }
  if (!Array.isArray(o.marks)) fail("marks must be an array");
  each(o.marks, (m, i) => {
    if (typeof m !== "object" || m === null || typeof m.render !== "function" || !m.channels) {
      fail(`marks[${i}] is not a mark`);
    }
  });
  checkBoolean("stretch", o.stretch);
  // Options only, so data never decides it: a dot's circles cannot stretch.
  if (o.stretch === true && o.marks.some((m) => m.kind === "dot")) {
    fail("dot cannot be used in a stretch plot");
  }
  positive("width", o.width);
  positive("height", o.height);
  if (o.font?.size !== undefined) positive("font.size", o.font.size);
  if (o.font?.metrics !== undefined) checkMetrics(o.font.metrics);
  for (const [k, v] of Object.entries(o.margin ?? {})) {
    checkFinite(`margin.${k}`, v);
    if (v !== undefined && v < 0) badNumber(`margin.${k} must be ≥ 0`);
  }
  if (o.id !== undefined && !ID.test(o.id)) fail(`id must match ${String(ID)}`);
  checkScaleOptions("x", o.x ?? {});
  checkScaleOptions("y", o.y ?? {});
}

/** Whether a time channel with a defined value is bound to `scale` (only such a one binds it). */
function timeBound(marks: readonly Mark[], scale: "x" | "y"): boolean {
  return marks.some((m) =>
    Object.values(m.channels).some(
      (c) => c.scale === scale && c.kind === "time" && c.values.some(Number.isFinite),
    ),
  );
}

/**
 * The finite extent of every channel bound to `scale`, or undefined if none is bound. D19
 * on the resolved scale: only barY's ordinal x reaches a band scale, and nothing else does.
 * A channel with no defined value takes no part. On a utc scale a number past the Date range
 * is missing, as Plot's `new Date(x)` makes it (a time channel is already clipped).
 */
function extent(
  marks: readonly Mark[],
  scale: "x" | "y",
  type: ScaleType | undefined,
  utc: boolean,
): { lo: number; hi: number } | undefined {
  const limit = utc ? MAX_TIME : Infinity;
  let lo = Infinity;
  let hi = -Infinity;
  let bound = false;
  for (const m of marks) {
    for (const c of Object.values(m.channels)) {
      if (c.scale !== scale) continue;
      if (c.kind === "ordinal") {
        if (c.keys.length === 0) continue;
        if (scale === "y") fail("an ordinal channel cannot use the y scale");
        if (type !== undefined && type !== "band") {
          fail(`an ordinal channel cannot use the ${type} ${scale} scale`);
        }
        if (!c.band) {
          fail(
            `an ordinal x on ${m.kind} is not supported yet (pass numbers or Dates, not strings)`,
          );
        }
        // A band's domain is its keys (bandKeys); the numeric extent only marks it bound.
        bound = true;
        lo = hi = 0;
        continue;
      }
      if (type === "band") {
        if (c.values.some(Number.isFinite)) {
          fail(`a ${c.kind} channel cannot use the band ${scale} scale`);
        }
        continue;
      }
      if (c.kind === "time" && type === "log")
        fail(`a time channel cannot use the log ${scale} scale`);
      // A zero baseline is a real 0 in the data (Plot's implicit stackY gives y1 = 0, even
      // for rows with no y), so it joins the extent; on log it adds nothing (D20).
      let some = c.baseline === "zero" && type !== "log" && c.values.length > 0;
      if (some) {
        lo = Math.min(lo, 0);
        hi = Math.max(hi, 0);
      }
      // On log, data ≤ 0 is missing (D20); the bound stays NaN-free.
      const floor = type === "log" ? 0 : -Infinity;
      // Index loop: for…of over a typed array is ~16× slower in JSC (perf-log, M1 guard).
      const values = c.values;
      for (let i = 0; i < values.length; i++) {
        const v = values[i]!;
        if (!(v > floor && v < Infinity) || Math.abs(v) > limit) continue;
        some = true;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      // No defined value: the channel takes no part (its mark is not drawable on this scale).
      if (!some) continue;
      bound = true;
    }
  }
  if (!bound) return undefined;
  return { lo, hi };
}

/**
 * A band x's keys: the explicit domain list as given, or the union of every ordinal x
 * channel's keys, distinct, in natural ascending order (Plot's `ascendingDefined`). Key
 * kinds must agree; a channel with no keys takes no part.
 */
function bandKeys(marks: readonly Mark[], o: ScaleOptions): BandKeys {
  let kind: BandKeys["kind"] | undefined;
  const all = new Set<string | number>();
  for (const mk of marks) {
    for (const c of Object.values(mk.channels)) {
      if (c.scale !== "x" || c.kind !== "ordinal" || c.keys.length === 0) continue;
      if (kind !== undefined && c.keyKind !== kind) {
        fail("band keys must not mix strings, numbers and Dates");
      }
      kind = c.keyKind;
      for (const k of c.keys) all.add(k);
    }
  }
  if (o.domain) {
    // An explicit domain names keys of one kind, the channels' kind.
    for (const v of o.domain) {
      const k = typeof v === "string" ? "string" : isDate(v) ? "time" : "number";
      if (kind !== undefined && k !== kind)
        fail("band keys must not mix strings, numbers and Dates");
      kind = k;
    }
    const keys = [...new Set(o.domain.map((v) => (isDate(v) ? v.getTime() : v)))];
    return { keys, kind: kind ?? "string" };
  }
  const keys = [...all];
  if (kind === "string") keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  else keys.sort((a, b) => (a as number) - (b as number));
  return { keys, kind: kind ?? "string" };
}

function domainOf(
  o: ScaleOptions,
  type: ScaleType,
  e: { lo: number; hi: number },
): [number, number] {
  const d: [number, number] = o.domain ? [+o.domain[0]!, +o.domain[1]!] : [e.lo, e.hi];
  // d3-scale's scaleUtc rounds numeric domain values to whole milliseconds.
  if (type === "utc") [d[0], d[1]] = [Math.round(d[0]), Math.round(d[1])];
  // Plot: an explicit `zero` applies to any domain (a zero baseline is already in the
  // extent). The endpoint nearer zero becomes 0, so the domain keeps its direction.
  if (type !== "log" && o.zero === true) {
    const min = Math.min(d[0], d[1]);
    const max = Math.max(d[0], d[1]);
    if (min > 0 || max < 0) {
      if ((Math.sign(d[1] - d[0]) || 1) !== Math.sign(min)) d[1] = 0;
      else d[0] = 0;
    }
  }
  if (!o.nice) return d;
  if (type === "log") return logNice(d);
  const count = o.nice === true ? 10 : o.nice;
  // d3's nice keeps a domain whose span overflows as it is, so this stays finite.
  return type === "utc" ? utcNice(d, count) : niceDomain(d, count);
}

/**
 * The 224 widths in use, by index: `every` skips holes (a sparse table would measure NaN),
 * and a copy of a huge array would allocate before refusing it.
 */
function widthsOk(w: ArrayLike<unknown>): boolean {
  for (let i = 0; i < 224; i++) {
    const v = w[i];
    if (typeof v !== "number" || !(v >= 0 && v < Infinity)) return false;
  }
  return true;
}

/** A width table: 224 finite non-negative advances (code points 32–255) and a finite fallback, in em. */
function checkMetrics(t: FontMetrics): void {
  const w = (t as Partial<FontMetrics> | null)?.widths as unknown;
  const ok =
    (Array.isArray(w) || w instanceof Float32Array || w instanceof Float64Array) &&
    w.length >= 224 &&
    widthsOk(w as ArrayLike<unknown>);
  const fallback = (t as Partial<FontMetrics> | null)?.fallback;
  if (!ok || typeof fallback !== "number" || !(fallback >= 0 && fallback < Infinity)) {
    fail(
      "font.metrics must be { widths, fallback } with 224 finite non-negative widths (import { sans, mono })",
    );
  }
}

/**
 * The ticks for a domain: the scale's own at `count`, or an explicit array kept inside the
 * domain, deduplicated and in position order (deviation from Plot, which keeps the array
 * as given: a label outside the domain cannot lie in the frame, I6).
 */
function tickValues(
  o: ScaleOptions,
  type: ScaleType,
  d: readonly [number, number],
  count: number,
  band?: BandKeys,
): number[] {
  if (band) {
    // Band ticks are domain indices: an explicit array names keys; otherwise every k-th
    // band from the first (every band unless `ticks` is a count). `fit` thins either as an
    // explicit array when labels collide.
    if (Array.isArray(o.ticks)) {
      const wanted = new Set(o.ticks.map((t) => (isDate(t) ? t.getTime() : t)));
      return band.keys.flatMap((k, i) => (wanted.has(k) ? [i] : []));
    }
    // Plot labels every key of a band axis; a numeric `ticks` picks every k-th instead.
    const n = band.keys.length;
    const k = typeof o.ticks === "number" ? Math.max(1, Math.ceil(n / Math.max(count, 1e-9))) : 1;
    return Array.from({ length: Math.ceil(n / k) }, (_, i) => i * k);
  }
  if (Array.isArray(o.ticks)) {
    // A span that overflows projects every tick to NaN (R1); computed ticks are NaN there too.
    if (!Number.isFinite(d[1] - d[0])) return [];
    const lo = Math.min(d[0], d[1]);
    const hi = Math.max(d[0], d[1]);
    const inside = [...new Set(o.ticks.map(Number))].filter((t) => t >= lo && t <= hi);
    return inside.sort((a, b) => (d[1] < d[0] ? b - a : a - b));
  }
  const ticks =
    type === "utc"
      ? utcTicks(d[0], d[1], count)
      : type === "log"
        ? logTicks(d[0], d[1], count)
        : linearTicks(d[0], d[1], count);
  return ticks.filter(Number.isFinite);
}

/**
 * Tick labels as lines. On utc, line 2 shows only where Plot's rule shows it, and only when
 * the axis has room for two lines. `tickFormat` gets exactly what would render and its
 * result is rendered as returned, split on newlines.
 */
function labelsFor(
  o: ScaleOptions,
  type: ScaleType,
  d: readonly [number, number],
  ticks: readonly number[],
  count: number,
  locale: string,
  lines: number,
  band?: BandKeys,
): Labels {
  const keyAt = (t: number) => band!.keys[t]!;
  const base: Labels = band
    ? bandLabels(ticks.map(keyAt), band.kind, locale)
    : type === "utc"
      ? timeLabels(ticks, locale).map((l) => l.slice(0, lines))
      : type === "log"
        ? logLabels(ticks, logLabelled(d, ticks, count), locale).map((l) => [l])
        : numberLabels(ticks, d[0], d[1], count, locale).map((l) => [l]);
  if (!o.tickFormat) return base;
  return ticks.map((t, i) => {
    // Plot hands tickFormat to d3's log tickFormat, which skips unlabelled ticks.
    if (type === "log" && base[i]![0] === "") return [""];
    const value = band
      ? band.kind === "time"
        ? new Date(keyAt(t))
        : keyAt(t)
      : type === "utc"
        ? new Date(t)
        : t;
    // A nullish result is no label, as Plot leaves a missing text channel undrawn.
    const parts = String(o.tickFormat!(value, i, base[i]!.join("\n")) ?? "").split("\n");
    if (lines < 2 || parts.length === 1) return [parts.join(" ")];
    return [parts[0]!, parts.slice(1).join(" ")];
  });
}

/** Band key labels, one line each (D-M3-3): strings as written, numbers through Intl, times as their time labels joined. */
function bandLabels(
  keys: readonly (string | number)[],
  kind: BandKeys["kind"],
  locale: string,
): Labels {
  // One line: a time label's two lines joined, so a month or year change stays readable.
  if (kind === "time") return timeLabels(keys as number[], locale).map((l) => [l.join(" ")]);
  return keys.map((k) => [keyLabel(k, kind, locale)]);
}

/** A string or number band key's label, which depends on the key alone. */
function keyLabel(key: string | number, kind: BandKeys["kind"], locale: string): string {
  return kind === "string" ? String(key) : exactLabel(key as number, locale);
}

/** Whether a label shows: one whose lines are all "" (an unlabelled log tick) is no label. */
function visible(label: readonly string[]): boolean {
  return label.some((line) => line !== "");
}

/** How many labels show. */
function shown(labels: Labels): number {
  let n = 0;
  for (const l of labels) if (visible(l)) n++;
  return n;
}

/** The scale for a resolved type. */
function scaleOf(
  type: Exclude<ScaleType, "band">,
  d: readonly [number, number],
  range: [number, number],
): Scale {
  return type === "log" ? logScale(d, range) : linearScale(d, range, type);
}

/** The tick count: the option, Plot's count of 10 for an explicit array, or the hint. */
function countOf(o: ScaleOptions, hint: number): number {
  return typeof o.ticks === "number" ? o.ticks : Array.isArray(o.ticks) ? 10 : hint;
}

/**
 * Whether some `minRun` consecutive points have every channel defined once projected:
 * `hasRun` over the projected columns, projected a chunk at a time and stopped at the first
 * run, so a drawable series pays for its first points, not all of them (render projects
 * them again; perf log, full pass). A missing or out-of-domain band key is undefined.
 */
function projectedRun(
  channels: readonly ChannelData[],
  minRun: number,
  xBand: Float64Array | undefined,
  xScale: Scale,
  yScale: Scale,
): boolean {
  const first = channels[0]!;
  const n = first.kind === "ordinal" ? first.codes.length : first.values.length;
  const chunk = Math.min(n, 256);
  const buffers = channels.map(() => new Float64Array(chunk));
  let run = 0;
  for (let start = 0; start < n; start += chunk) {
    const end = Math.min(n, start + chunk);
    for (let j = 0; j < channels.length; j++) {
      const c = channels[j]!;
      const out = buffers[j]!;
      if (c.kind === "ordinal") {
        for (let i = start; i < end; i++) {
          const code = c.codes[i]!;
          out[i - start] = code === MISSING || !xBand ? Number.NaN : xBand[code]!;
        }
      } else {
        (c.scale === "x" ? xScale : yScale).project(
          c.values.subarray(start, end),
          out.subarray(0, end - start),
        );
      }
    }
    for (let i = 0; i < end - start; i++) {
      let all = true;
      for (let j = 0; j < buffers.length && all; j++) all = defined(buffers[j]![i]!);
      if (!all) run = 0;
      else if (++run >= minRun) return true;
    }
  }
  return false;
}

/**
 * Resolves `options` into scales and layout, or returns undefined when the chart has
 * nothing to draw (plot then returns ""). Throws only for programmer errors.
 */
export function resolve(options: PlotOptions): Resolved | undefined {
  validate(options);
  const { width, height, marks } = options;
  const xo = options.x ?? {};
  const yo = options.y ?? {};
  if (marks.length === 0) return undefined;
  // Plot's inference: an explicit type, then barY's band hint, then utc from a Date domain or
  // a time channel, then linear. extent gets only the explicit type or hint: an inferred
  // utc never makes a channel an error.
  const banded = marks.some((mk) =>
    Object.values(mk.channels).some((c) => c.scale === "x" && c.band),
  );
  const xTypeOption = xo.type ?? (banded ? "band" : undefined);
  const xType: ScaleType =
    xTypeOption ?? (isDate(xo.domain?.[0]) || timeBound(marks, "x") ? "utc" : "linear");
  const yType = yo.type === "log" ? "log" : "linear";
  const ex = extent(marks, "x", xTypeOption, xType === "utc");
  // y is never utc; an untyped y with a time channel still drops values past the Date range.
  const ey = extent(
    marks,
    "y",
    yo.type as ScaleType | undefined,
    yo.type === undefined && timeBound(marks, "y"),
  );
  // No defined value on any scale: "" before any layout error (I9).
  if (ex === undefined && ey === undefined) return undefined;

  const fontSize = options.font?.size ?? DEFAULT_FONT_SIZE;
  const metrics = options.font?.metrics ?? sans;
  const locale = resolveLocale(options.locale);
  const stretch = options.stretch === true;
  // Under stretch: margins 0, no axes, no grid (§Stretch).
  const m = stretch ? { top: 0, right: 0, bottom: 0, left: 0 } : (options.margin ?? {});
  const xAxisOn = !stretch && xo.axis !== false;
  const yAxisOn = !stretch && yo.axis !== false;
  const right = m.right ?? 16;
  const minLeft = m.left ?? 0;
  const xAxis = ex !== undefined && xAxisOn;
  const yAxis = ey !== undefined && yAxisOn;
  if (xType === "utc" && xo.domain?.some((v) => Math.abs(+v) > MAX_TIME)) {
    badNumber(`x.domain of a utc scale must lie within ±${MAX_TIME} ms (the Date range)`);
  }
  const band = xType === "band" ? bandKeys(marks, xo) : undefined;
  if (band && band.keys.length === 0) return undefined;
  if (
    !band &&
    xo.domain &&
    (xo.domain.length !== 2 || xo.domain.some((v) => typeof v === "string"))
  ) {
    fail("x.domain must be a pair");
  }
  if (!band && Array.isArray(xo.ticks) && xo.ticks.some((t) => typeof t === "string")) {
    fail("x.ticks must be numbers or Dates");
  }
  // Margins come from options and kinds, never from labels (layout order, step 2).
  // While y labels may show (a bound y with its axis on), top and bottom keep F/2 so the
  // end labels stay inside. The size checks below depend on options only, so they keep
  // the room whenever the axis is on (conservative).
  const room = (on: boolean) => (on ? fontSize / 2 : 0);
  const topFor = (on: boolean) => Math.max(m.top ?? 16, room(on));
  const bottomWith = (on: boolean, lines: number) =>
    Math.max(m.bottom ?? 0, lines > 0 ? 14 + lines * fontSize : room(on));
  const top = topFor(yAxis);
  const bottomFor = (lines: number) => bottomWith(yAxis, lines);
  // The inner-size check assumes one line of x labels.
  const checkTop = topFor(yAxisOn);
  if (
    height - checkTop - bottomWith(yAxisOn, xAxisOn ? 1 : 0) <= 0 ||
    width - minLeft - right <= 0
  ) {
    badNumber("width, height, margin and font.size leave no inner plot");
  }
  // inset: never inverts, by the smallest inner size layout can give (D-M3-7).
  const insetX = xo.inset ?? 0;
  const insetY = yo.inset ?? 0;
  // y labels may take up to the gutter cap, unless the y axis is off (always under stretch).
  const leastWidth = width - (yAxisOn ? Math.max(GUTTER_CAP * width, minLeft) : minLeft) - right;
  const leastHeight = height - checkTop - bottomWith(yAxisOn, xAxisOn ? 2 : 0);
  if (insetX > 0 && 2 * insetX >= leastWidth) badNumber("x.inset leaves no inner width");
  if (insetY > 0 && 2 * insetY >= leastHeight) badNumber("y.inset leaves no inner height");
  const yDomain: [number, number] = ey ? domainOf(yo, yType, ey) : [0, 1];
  const xDomain: [number, number] = band
    ? [0, band.keys.length - 1]
    : ex
      ? domainOf(xo, xType, ex)
      : [0, 1];
  const measureLine = (text: string) => measure(text, fontSize, metrics);

  /**
   * Fits one axis: from the hinted count, reduce (count × 0.75, or every k-th value of an
   * explicit array) until `ok` accepts the labels, at most 20 rounds for counts. Below 2 labels the
   * axis shows none (architecture degrade rule); the grid keeps the last ticks.
   */
  function fit(
    o: ScaleOptions,
    type: ScaleType,
    d: readonly [number, number],
    hint: number,
    lines: number,
    ok: (ticks: readonly number[], labels: Labels) => boolean,
    hopeless?: (count: number) => boolean,
  ): { ticks: number[]; labels: Labels } {
    const bk = type === "band" ? band : undefined;
    let count = countOf(o, hint);
    const all = tickValues(o, type, d, count, bk);
    let ticks = all;
    // String and number band keys label alone, the same in every round: each is formatted
    // once, when a round first needs it (the hopeless skip leaves most of a long number axis
    // unformatted). Time keys label against their neighbours, and a tickFormat gets the
    // round's index, so those format per round.
    const own = bk && bk.kind !== "time" && !o.tickFormat ? bk : undefined;
    const memo: string[][] = []; // by band index
    const thinned = Array.isArray(o.ticks) || bk !== undefined;
    for (let round = 0; ; round++) {
      // A round `hopeless` rules out fails `ok` whatever its labels: skip formatting them.
      // The next k depends only on the count, so the rounds that follow are the same.
      if (!(thinned && hopeless?.(ticks.length))) {
        const labels = own
          ? ticks.map((t) => (memo[t] ??= [keyLabel(own.keys[t]!, own.kind, locale)]))
          : labelsFor(o, type, d, ticks, count, locale, lines, bk);
        // Never a single label: under two, the axis shows none (degrade rule).
        if (ok(ticks, labels)) return { ticks, labels: shown(labels) < 2 ? [] : labels };
      }
      // Counts give up after 20 rounds; every-k-th thinning starts from every value (n can be
      // thousands) and runs until it fits or under 2 labels are left: each round shrinks.
      if ((round === 20 && !thinned) || ticks.length <= 2) return { ticks, labels: [] };
      let next: number[];
      // Band ticks thin as an explicit array too, from every band (§Band axes, amended CP7).
      if (thinned) {
        let k = Math.ceil(all.length / Math.max(1, Math.floor((ticks.length - 1) * 0.75)));
        while (Math.ceil(all.length / k) >= ticks.length) k++;
        next = all.filter((_, i) => i % k === 0);
      } else {
        count = Math.min(count, ticks.length - 1) * 0.75;
        next = tickValues(o, type, d, count, bk);
      }
      if (next.length < 2) return { ticks, labels: [] };
      ticks = next;
    }
  }

  /** One layout at `lines` x label lines (0 = no x axis), following §Layout's order. */
  function attempt(lines: number): Resolved | undefined {
    const bottom = bottomFor(lines);
    const innerHeight = height - top - bottom;
    const yScale = scaleOf(yType, yDomain, [innerHeight - insetY, insetY]);
    // y boxes: [Y − F/2, Y + F/2], ≥ F/2 apart. They are always inside the viewBox: ticks
    // lie in [0, IH], and top and bottom are ≥ F/2 while the y axis is on.
    const yOk = (ticks: readonly number[], labels: Labels) => {
      const at = ticks.filter((_, i) => visible(labels[i]!));
      const ys = project(at, yScale).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) if (ys[i]! - ys[i - 1]! < 1.5 * fontSize) return false;
      return true;
    };
    // The count hint is Plot's: the range's extent (inset applied) over the tick spacing.
    // An axis without labels has nothing to fit: its grid keeps the hinted ticks.
    const yFit = ey
      ? fit(yo, yType, yDomain, (innerHeight - 2 * insetY) / 35, 1, yAxis ? yOk : () => true)
      : { ticks: [], labels: [] };
    let yLabels = yAxis ? yFit.labels : [];
    let labelWidth = 0;
    for (const l of yLabels) labelWidth = Math.max(labelWidth, measureLine(l[0]!));
    let left = minLeft;
    if (yLabels.length > 0) {
      const need = labelWidth + LABEL_GAP;
      const fits = need <= Math.max(GUTTER_CAP * width, minLeft);
      const wanted = Math.max(need, minLeft);
      if (fits && width - wanted - right > 0) left = wanted;
      else yLabels = [];
    }
    const innerWidth = width - left - right;
    const xScale = band
      ? bandScale(
          band.keys.length,
          [left + insetX, left + innerWidth - insetX],
          {
            paddingInner: xo.paddingInner ?? xo.padding ?? 0.1,
            paddingOuter: xo.paddingOuter ?? xo.padding ?? 0.1,
            align: 0.5,
            // A stretched viewBox scales every pixel, so rounding there buys nothing.
            round: stretch ? false : undefined,
          },
          left,
        )
      : scaleOf(xType as Exclude<ScaleType, "band">, xDomain, [insetX, innerWidth - insetX]);
    // x boxes share X′ per tick, clamped into the viewBox (and right of the y labels when
    // a big font makes the bottom y label reach the x band); rows ≥ F/2 apart.
    const lo = fontSize > 16 && yLabels.length > 0 ? 0 : -left;
    const hi = innerWidth + right;
    const anchors = (ticks: readonly number[], labels: Labels) => {
      const xs = tickPositions(ticks, xScale);
      const out: number[] = [];
      for (let i = 0; i < ticks.length; i++) {
        const half = Math.max(...labels[i]!.map(measureLine)) / 2;
        if (lo + half > hi - half) return undefined;
        out.push(Math.min(Math.max(xs[i]!, lo + half), hi - half));
      }
      return out;
    };
    const xOk = (ticks: readonly number[], labels: Labels) => {
      const at = anchors(ticks, labels);
      if (at === undefined) return false;
      const order = at.map((_, i) => i).sort((a, b) => at[a]! - at[b]!);
      for (let row = 0; row < 2; row++) {
        let edge = -Infinity;
        for (const i of order) {
          const text = labels[i]![row];
          if (text === undefined || text === "") continue;
          const half = measureLine(text) / 2;
          if (at[i]! - half - edge < fontSize / 2) return false;
          edge = at[i]! + half;
        }
      }
      return true;
    };
    const xFit = ex
      ? fit(
          xo,
          xType,
          xDomain,
          (innerWidth - 2 * insetX) / 80,
          lines,
          lines > 0 ? xOk : () => true,
          // xOk needs F/2 between neighbouring non-empty labels, all anchored in [lo, hi]:
          // n labels that cannot be "" (no tickFormat, no string keys, no log) need
          // (n − 1) F/2 of room. Thousands of band keys would format every round otherwise.
          lines > 0 && !xo.tickFormat && band?.kind !== "string" && xType !== "log"
            ? (n) => ((n - 1) * fontSize) / 2 > hi - lo
            : undefined,
        )
      : { ticks: [], labels: [] };
    const xLabels = lines > 0 ? xFit.labels : [];

    // Per mark, the band start of each of its keys: NaN for keys outside an explicit domain.
    const keyIndex = band ? new Map(band.keys.map((k, i) => [k, i])) : undefined;
    const bandOf = (mark: Mark): Float64Array | undefined => {
      const c = mark.channels.x;
      if (!keyIndex || c?.kind !== "ordinal") return undefined;
      const out = new Float64Array(c.keys.length);
      xScale.project(
        Float64Array.from(c.keys, (k) => keyIndex.get(k) ?? -1),
        out,
      );
      return out;
    };
    const drawable: Mark[] = [];
    const xBands: (Float64Array | undefined)[] = [];
    for (const mark of marks) {
      const xBand = bandOf(mark);
      const channels = Object.values(mark.channels);
      const ok =
        channels.length === 0
          ? mark.drawable
          : projectedRun(channels, mark.minRun, xBand, xScale, yScale);
      if (ok) {
        drawable.push(mark);
        xBands.push(xBand);
      }
    }
    if (drawable.length === 0) return undefined;
    return {
      width,
      height,
      margin: { top, right, bottom, left },
      innerWidth,
      innerHeight,
      fontSize,
      locale,
      stretch,
      x: {
        scale: xScale,
        domain: xDomain,
        ticks: xFit.ticks,
        labels: xLabels,
        anchors: xLabels.length > 0 ? anchors(xFit.ticks, xLabels)! : [],
        grid: !stretch && ex !== undefined && xo.grid === true,
      },
      y: {
        scale: yScale,
        domain: yDomain,
        ticks: yFit.ticks,
        labels: yLabels,
        anchors: [],
        grid: !stretch && ey !== undefined && yo.grid !== false,
      },
      marks: drawable,
      xBands,
    };
  }

  // Degrade (step 5): the year line goes first, then the x axis, while IH < 2F.
  let lines = !xAxis ? 0 : xType === "utc" ? 2 : 1;
  while (lines > 0 && height - top - bottomFor(lines) < 2 * fontSize) lines--;
  const r = attempt(lines);
  // Step 4: a utc axis whose fitted labels have no line 2 gives the line back.
  if (r && lines === 2 && r.x.labels.every((l) => l.length < 2)) {
    const one = attempt(1);
    if (one && one.x.labels.length >= r.x.labels.length) return one;
  }
  return r;
}
