/**
 * Option validation, scale inference and layout: everything plot decides before any
 * markup is written. Internal; tests import it to check layout directly.
 */

import { linearTickFormat, resolveLocale } from "../engine/format.ts";
import { linearScale, nice as niceDomain, ticks as linearTicks } from "../engine/linear.ts";
import { measure, sans } from "../engine/metrics.ts";
import type { FontMetrics } from "../engine/metrics.ts";
import { defined } from "../engine/scale.ts";
import type { Scale } from "../engine/scale.ts";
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
  /** Tick labels, or empty when the axis is hidden. */
  readonly labels: readonly string[];
  readonly grid: boolean;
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

function checkScaleOptions(axis: "x" | "y", o: ScaleOptions): void {
  if (o.type !== undefined && o.type !== "linear") unsupported(`${axis}.type "${o.type}"`);
  if (Array.isArray(o.ticks)) unsupported(`${axis}.ticks as an array`);
  checkFinite(`${axis}.ticks`, o.ticks);
  for (const k of ["inset", "padding", "paddingInner", "paddingOuter"] as const) {
    if (o[k] !== undefined) unsupported(`${axis}.${k}`);
  }
  const d = o.domain;
  if (d !== undefined) {
    const ok = d.length === 2 && d.every((v) => typeof v === "number" && Number.isFinite(v));
    if (!ok) fail(`${axis}.domain must be two finite numbers`);
  }
  if (typeof o.nice === "number") checkFinite(`${axis}.nice`, o.nice);
}

function validate(o: PlotOptions): void {
  if (typeof o !== "object" || o === null) fail("plot options must be an object");
  for (const k of ["label", "className", "id"] as const) {
    if (o[k] !== undefined && typeof o[k] !== "string") fail(`${k} must be a string`);
  }
  if (!["undefined", "string", "boolean", "function"].includes(typeof o.description)) {
    fail("description must be a string, false or a function");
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

/** The finite extent of every number channel bound to `scale`, or undefined if none. */
function extent(
  marks: readonly Mark[],
  scale: "x" | "y",
): { lo: number; hi: number; zero: boolean } | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  let zero = false;
  let bound = false;
  for (const m of marks) {
    for (const c of Object.values(m.channels)) {
      if (c.scale !== scale) continue;
      if (c.kind === "ordinal" || c.band) unsupported("a band scale");
      bound = true;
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
  return { lo, hi, zero };
}

function domainOf(o: ScaleOptions, e: { lo: number; hi: number; zero: boolean }): [number, number] {
  const d: [number, number] = o.domain
    ? [o.domain[0] as number, o.domain[1] as number]
    : [e.lo, e.hi];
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
  // d3's nice keeps a domain whose span overflows as it is, so this stays finite.
  return o.nice ? niceDomain(d, o.nice === true ? 10 : o.nice) : d;
}

function tickValues(d: readonly [number, number], count: number): number[] {
  return linearTicks(d[0], d[1], count).filter(Number.isFinite);
}

function labelsFor(
  o: ScaleOptions,
  d: readonly [number, number],
  ticks: readonly number[],
  count: number,
  locale: string,
): string[] {
  const format = linearTickFormat(d[0], d[1], count, locale);
  return ticks.map((t, i) => {
    const label = format(t);
    return o.tickFormat ? String(o.tickFormat(t, i, label)) : label;
  });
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
  const ex = extent(marks, "x");
  const ey = extent(marks, "y");
  const bound = [ex, ey].filter((e) => e !== undefined);
  if (bound.some((e) => !(e.lo <= e.hi))) return undefined;

  const fontSize = options.font?.size ?? DEFAULT_FONT_SIZE;
  const metrics = options.font?.metrics ?? sans;
  const locale = resolveLocale(options.locale);
  const m = options.margin ?? {};
  const top = m.top ?? 16;
  const right = m.right ?? 16;
  const showX = ex !== undefined && xo.axis !== false;
  const bottom = Math.max(m.bottom ?? 0, showX ? fontSize + 14 : 0);
  const minLeft = m.left ?? 0;
  const innerHeight = height - top - bottom;
  if (innerHeight <= 0 || width - minLeft - right <= 0) {
    badNumber("width, height, margin and font.size leave no inner plot");
  }

  // y first: its ticks depend only on the inner height.
  const yDomain: [number, number] = ey ? domainOf(yo, ey) : [0, 1];
  const yCount = typeof yo.ticks === "number" ? yo.ticks : innerHeight / 35;
  const yTicks = ey ? tickValues(yDomain, yCount) : [];
  let yLabels = ey && yo.axis !== false ? labelsFor(yo, yDomain, yTicks, yCount, locale) : [];
  const labelWidth = Math.max(0, ...yLabels.map((l) => measure(l, fontSize, metrics)));
  let left = minLeft;
  if (yLabels.length > 0) {
    const need = labelWidth + LABEL_GAP;
    const fits = need <= Math.max(GUTTER_CAP * width, minLeft);
    const wanted = Math.max(need, minLeft);
    if (fits && width - wanted - right > 0) left = wanted;
    else yLabels = [];
  }
  const innerWidth = width - left - right;

  const xDomain: [number, number] = ex ? domainOf(xo, ex) : [0, 1];
  const xCount = typeof xo.ticks === "number" ? xo.ticks : innerWidth / 80;
  const xTicks = ex ? tickValues(xDomain, xCount) : [];
  const xLabels = showX ? labelsFor(xo, xDomain, xTicks, xCount, locale) : [];

  const xScale = linearScale(xDomain, [0, innerWidth]);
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
