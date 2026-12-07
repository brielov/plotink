/**
 * Option validation, scale inference and layout: everything plot decides before any
 * markup is written. Internal; tests import it to check layout directly.
 */

import { numberLabels, resolveLocale } from "../engine/format.ts";
import { linearScale, nice as niceDomain, ticks as linearTicks } from "../engine/linear.ts";
import { measure, sans } from "../engine/metrics.ts";
import type { FontMetrics } from "../engine/metrics.ts";
import { defined } from "../engine/scale.ts";
import type { Scale } from "../engine/scale.ts";
import { timeLabels } from "../engine/time-format.ts";
import { utcNice, utcTicks } from "../engine/utc.ts";
import { badNumber, checkFinite, fail, unsupported } from "../errors.ts";
import { hasRun } from "../marks/mark.ts";
import type { Mark } from "../marks/mark.ts";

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

export interface Formatters {
  x(v: number | Date): string;
  y(v: number): string;
}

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
export interface ResolvedScale {
  readonly scale: Scale;
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
  /** Tick labels as their lines (one, or two on utc), or empty when the axis is hidden. */
  readonly labels: readonly (readonly string[])[];
  readonly grid: boolean;
}

type ScaleType = "linear" | "utc";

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
  readonly x: ResolvedScale;
  readonly y: ResolvedScale;
  /** The marks that are drawable under the resolved scales, in order. */
  readonly marks: readonly Mark[];
}

const DEFAULT_FONT_SIZE = 12.5;
const ID = /^[A-Za-z][\w-]*$/;
const LABEL_GAP = 8;
const GUTTER_CAP = 0.4;

function positive(name: string, v: unknown): void {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
    badNumber(`${name} must be a finite number > 0`);
  }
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
  const allowed = axis === "x" ? ["linear", "utc"] : ["linear"];
  if (o.type !== undefined && !allowed.includes(o.type)) unsupported(`${axis}.type "${o.type}"`);
  checkFinite(`${axis}.ticks`, Array.isArray(o.ticks) ? undefined : o.ticks);
  if (Array.isArray(o.ticks)) o.ticks.forEach((t) => finiteValue(`${axis}.ticks`, t));
  for (const k of ["inset", "padding", "paddingInner", "paddingOuter"] as const) {
    if (o[k] !== undefined) unsupported(`${axis}.${k}`);
  }
  const d = o.domain;
  if (d !== undefined) {
    if (d.length !== 2) fail(`${axis}.domain must be a pair`);
    d.forEach((v) => finiteValue(`${axis}.domain`, v));
    if (isDate(d[0]) !== isDate(d[1])) fail(`${axis}.domain must not mix numbers and Dates`);
    if (axis === "y" && isDate(d[0])) unsupported("a utc y scale");
  }
  if (typeof o.nice === "number") checkFinite(`${axis}.nice`, o.nice);
}

function validate(o: PlotOptions): void {
  if (typeof o !== "object" || o === null) fail("plot options must be an object");
  for (const k of ["label", "className", "id"] as const) {
    if (o[k] !== undefined && typeof o[k] !== "string") fail(`${k} must be a string`);
  }
  if (!["undefined", "string", "boolean", "function"].includes(typeof o.description)) {
    fail("description must be a string or false");
  }
  if (!Array.isArray(o.marks)) fail("marks must be an array");
  o.marks.forEach((m, i) => {
    if (typeof m !== "object" || m === null || typeof m.render !== "function" || !m.channels) {
      fail(`marks[${i}] is not a mark`);
    }
  });
  positive("width", o.width);
  positive("height", o.height);
  if (o.font?.size !== undefined) positive("font.size", o.font.size);
  for (const [k, v] of Object.entries(o.margin ?? {})) {
    checkFinite(`margin.${k}`, v);
    if (v !== undefined && v < 0) badNumber(`margin.${k} must be ≥ 0`);
  }
  if (o.id !== undefined && !ID.test(o.id)) fail(`id must match ${String(ID)}`);
  if (typeof o.description === "function") unsupported("a function description");
  if (o.stretch) unsupported("stretch");
  checkScaleOptions("x", o.x ?? {});
  checkScaleOptions("y", o.y ?? {});
}

/**
 * The finite extent of every channel bound to `scale`, whether any is a time channel, or
 * undefined if none is bound. An ordinal channel is an error until band scales exist.
 */
function extent(
  marks: readonly Mark[],
  scale: "x" | "y",
  type: ScaleType | undefined,
): { lo: number; hi: number; zero: boolean; time: boolean } | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  let zero = false;
  let time = false;
  let bound = false;
  for (const m of marks) {
    for (const c of Object.values(m.channels)) {
      if (c.scale !== scale) continue;
      if (c.kind === "ordinal" || c.band) {
        if (type !== undefined) fail(`a string channel cannot use the ${type} ${scale} scale`);
        unsupported("a band scale");
      }
      bound = true;
      if (c.kind === "time") time = true;
      if (c.baseline === "zero") zero = true;
      // Index loop: for…of over a typed array is ~16× slower in JSC (perf-log, M1 guard).
      const values = c.values;
      for (let i = 0; i < values.length; i++) {
        const v = values[i]!;
        if (!Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  if (!bound) return undefined;
  return { lo, hi, zero, time };
}

function domainOf(
  o: ScaleOptions,
  type: ScaleType,
  e: { lo: number; hi: number; zero: boolean },
): [number, number] {
  const d: [number, number] = o.domain ? [+o.domain[0]!, +o.domain[1]!] : [e.lo, e.hi];
  // d3-scale's scaleUtc rounds numeric domain values to whole milliseconds.
  if (type === "utc") [d[0], d[1]] = [Math.round(d[0]), Math.round(d[1])];
  // Plot: an explicit `zero` applies to any domain; a zero baseline only to an inferred one.
  // The endpoint nearer zero becomes 0, so the domain keeps its direction.
  if (o.zero === true || (!o.domain && e.zero && o.zero !== false)) {
    const min = Math.min(d[0], d[1]);
    const max = Math.max(d[0], d[1]);
    if (min > 0 || max < 0) {
      if ((Math.sign(d[1] - d[0]) || 1) !== Math.sign(min)) d[1] = 0;
      else d[0] = 0;
    }
  }
  if (!o.nice) return d;
  const count = o.nice === true ? 10 : o.nice;
  // d3's nice keeps a domain whose span overflows as it is, so this stays finite.
  return type === "utc" ? utcNice(d, count) : niceDomain(d, count);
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
): number[] {
  if (Array.isArray(o.ticks)) {
    const lo = Math.min(d[0], d[1]);
    const hi = Math.max(d[0], d[1]);
    const inside = [...new Set(o.ticks.map(Number))].filter((t) => t >= lo && t <= hi);
    return inside.sort((a, b) => (d[1] < d[0] ? b - a : a - b));
  }
  const ticks = type === "utc" ? utcTicks(d[0], d[1], count) : linearTicks(d[0], d[1], count);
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
): string[][] {
  const base: (readonly string[])[] =
    type === "utc"
      ? timeLabels(ticks, locale).map((l) => l.slice(0, lines))
      : numberLabels(ticks, d[0], d[1], count, locale).map((l) => [l]);
  if (!o.tickFormat) return base.map((l) => [...l]);
  return ticks.map((t, i) => {
    const value = type === "utc" ? new Date(t) : t;
    const parts = String(o.tickFormat!(value, i, base[i]!.join("\n"))).split("\n");
    if (lines < 2 || parts.length === 1) return [parts.join(" ")];
    return [parts[0]!, parts.slice(1).join(" ")];
  });
}

/** The tick count: the option, Plot's count of 10 for an explicit array, or the hint. */
function countOf(o: ScaleOptions, hint: number): number {
  return typeof o.ticks === "number" ? o.ticks : Array.isArray(o.ticks) ? 10 : hint;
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
  // validate() admits only linear and utc so far.
  const ex = extent(marks, "x", xo.type as ScaleType | undefined);
  const ey = extent(marks, "y", yo.type as ScaleType | undefined);
  const bound = [ex, ey].filter((e) => e !== undefined);
  if (bound.some((e) => !(e.lo <= e.hi))) return undefined;

  const fontSize = options.font?.size ?? DEFAULT_FONT_SIZE;
  const metrics = options.font?.metrics ?? sans;
  const locale = resolveLocale(options.locale);
  const m = options.margin ?? {};
  const top = m.top ?? 16;
  const right = m.right ?? 16;
  const showX = ex !== undefined && xo.axis !== false;
  // Plot's inference: an explicit type, then a Date domain, then any time channel.
  const xType: ScaleType =
    (xo.type as ScaleType | undefined) ?? (isDate(xo.domain?.[0]) || ex?.time ? "utc" : "linear");
  const lines = !showX ? 0 : xType === "utc" ? 2 : 1;
  const bottom = Math.max(m.bottom ?? 0, lines > 0 ? 14 + lines * fontSize : 0);
  const minLeft = m.left ?? 0;
  const innerHeight = height - top - bottom;
  // The inner-size check depends on options only, so it assumes one line of x labels.
  const optionsBottom = Math.max(m.bottom ?? 0, showX ? 14 + fontSize : 0);
  if (height - top - optionsBottom <= 0 || width - minLeft - right <= 0) {
    badNumber("width, height, margin and font.size leave no inner plot");
  }

  // y first: its ticks depend only on the inner height.
  const yDomain: [number, number] = ey ? domainOf(yo, "linear", ey) : [0, 1];
  const yCount = countOf(yo, innerHeight / 35);
  const yTicks = ey ? tickValues(yo, "linear", yDomain, yCount) : [];
  let yLabels =
    ey && yo.axis !== false ? labelsFor(yo, "linear", yDomain, yTicks, yCount, locale, 1) : [];
  let labelWidth = 0;
  for (const l of yLabels) labelWidth = Math.max(labelWidth, measure(l[0]!, fontSize, metrics));
  let left = minLeft;
  if (yLabels.length > 0) {
    const need = labelWidth + LABEL_GAP;
    const fits = need <= Math.max(GUTTER_CAP * width, minLeft);
    const wanted = Math.max(need, minLeft);
    if (fits && width - wanted - right > 0) left = wanted;
    else yLabels = [];
  }
  const innerWidth = width - left - right;

  const xDomain: [number, number] = ex ? domainOf(xo, xType, ex) : [0, 1];
  const xCount = countOf(xo, innerWidth / 80);
  const xTicks = ex ? tickValues(xo, xType, xDomain, xCount) : [];
  const xLabels = showX ? labelsFor(xo, xType, xDomain, xTicks, xCount, locale, lines) : [];

  const xScale = linearScale(xDomain, [0, innerWidth], xType);
  const yScale = linearScale(yDomain, [innerHeight, 0]);
  const drawable = marks.filter((mark) => {
    const columns: Float64Array[] = [];
    for (const c of Object.values(mark.channels)) {
      if (c.kind === "ordinal") continue;
      const out = new Float64Array(c.values.length);
      (c.scale === "x" ? xScale : yScale).project(c.values, out);
      columns.push(out);
    }
    return columns.length === 0 ? mark.drawable : hasRun(columns, mark.minRun, defined);
  });
  if (drawable.length === 0) return undefined;

  return {
    width,
    height,
    margin: { top, right, bottom, left },
    innerWidth,
    innerHeight,
    fontSize,
    x: {
      scale: xScale,
      domain: xDomain,
      ticks: xTicks,
      labels: xLabels,
      grid: ex !== undefined && xo.grid === true,
    },
    y: {
      scale: yScale,
      domain: yDomain,
      ticks: yTicks,
      labels: yLabels,
      grid: ey !== undefined && yo.grid !== false,
    },
    marks: drawable,
  };
}
