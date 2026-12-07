/**
 * Option validation, scale inference and layout: everything plot decides before any
 * markup is written. Internal; tests import it to check layout directly.
 */

import { logLabels, numberLabels, resolveLocale } from "../engine/format.ts";
import { linearScale, nice as niceDomain, ticks as linearTicks } from "../engine/linear.ts";
import { logLabelled, logNice, logScale, logTicks } from "../engine/log.ts";
import { measure, sans } from "../engine/metrics.ts";
import type { FontMetrics } from "../engine/metrics.ts";
import { defined } from "../engine/scale.ts";
import type { Scale } from "../engine/scale.ts";
import { timeLabels } from "../engine/time-format.ts";
import { utcNice, utcTicks } from "../engine/utc.ts";
import { badNumber, checkFinite, fail, unsupported } from "../errors.ts";
import { hasRun } from "../marks/mark.ts";
import type { Mark } from "../marks/mark.ts";

/** Projects plain numbers through a scale. */
export function project(values: readonly number[], scale: Scale): Float64Array {
  const out = new Float64Array(values.length);
  scale.project(Float64Array.from(values), out);
  return out;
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
  readonly labels: Labels;
  /** x only: each label's anchored position, its tick clamped so the label stays inside. */
  readonly anchors: readonly number[];
  readonly grid: boolean;
}

type ScaleType = "linear" | "utc" | "log";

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
  const allowed = axis === "x" ? ["linear", "utc", "log"] : ["linear", "log"];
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
    if (o.type === "log" && isDate(d[0])) fail(`${axis}.domain of a log scale must be numbers`);
    if (o.type === "log" && !(+d[0]! > 0 && +d[1]! > 0)) {
      badNumber(`${axis}.domain of a log scale must be numbers > 0`);
    }
  }
  if (o.type === "log" && o.zero === true) fail(`${axis}.zero cannot apply to a log scale`);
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
  if (o.font?.metrics !== undefined) checkMetrics(o.font.metrics);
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
): { lo: number; hi: number; time: boolean } | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  let time = false;
  let bound = false;
  for (const m of marks) {
    for (const c of Object.values(m.channels)) {
      if (c.scale !== scale) continue;
      if (c.kind === "ordinal" || c.band) {
        if (type !== undefined) fail(`a string channel cannot use the ${type} ${scale} scale`);
        unsupported("a band scale");
      }
      if (c.kind === "time" && type === "log")
        fail(`a time channel cannot use the log ${scale} scale`);
      bound = true;
      if (c.kind === "time") time = true;
      // A zero baseline is a real 0 in the data (Plot's implicit stackY gives y1 = 0, even
      // for rows with no y), so it joins the extent; on log it adds nothing (D20).
      if (c.baseline === "zero" && type !== "log" && c.values.length > 0) {
        lo = Math.min(lo, 0);
        hi = Math.max(hi, 0);
      }
      // On log, data ≤ 0 is missing (D20); the bound stays NaN-free.
      const floor = type === "log" ? 0 : -Infinity;
      // Index loop: for…of over a typed array is ~16× slower in JSC (perf-log, M1 guard).
      const values = c.values;
      for (let i = 0; i < values.length; i++) {
        const v = values[i]!;
        if (!(v > floor && v < Infinity)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
  }
  if (!bound) return undefined;
  return { lo, hi, time };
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

/** A width table: 224 finite non-negative advances (code points 32–255) and a finite fallback, in em. */
function checkMetrics(t: FontMetrics): void {
  const w = (t as Partial<FontMetrics> | null)?.widths as unknown;
  const ok =
    (Array.isArray(w) || w instanceof Float32Array || w instanceof Float64Array) &&
    w.length >= 224 &&
    Array.prototype.every.call(w, (v: unknown) => typeof v === "number" && v >= 0 && v < Infinity);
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
): number[] {
  if (Array.isArray(o.ticks)) {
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
): Labels {
  const base: Labels =
    type === "utc"
      ? timeLabels(ticks, locale).map((l) => l.slice(0, lines))
      : type === "log"
        ? logLabels(ticks, logLabelled(d, ticks, count), locale).map((l) => [l])
        : numberLabels(ticks, d[0], d[1], count, locale).map((l) => [l]);
  if (!o.tickFormat) return base;
  return ticks.map((t, i) => {
    // Plot hands tickFormat to d3's log tickFormat, which skips unlabelled ticks.
    if (type === "log" && base[i]![0] === "") return [""];
    const value = type === "utc" ? new Date(t) : t;
    const parts = String(o.tickFormat!(value, i, base[i]!.join("\n"))).split("\n");
    if (lines < 2 || parts.length === 1) return [parts.join(" ")];
    return [parts[0]!, parts.slice(1).join(" ")];
  });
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
function scaleOf(type: ScaleType, d: readonly [number, number], range: [number, number]): Scale {
  return type === "log" ? logScale(d, range) : linearScale(d, range, type);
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
  // validate() admits only linear, utc and log so far.
  const xTypeOption = xo.type as ScaleType | undefined;
  const yType: ScaleType = yo.type === "log" ? "log" : "linear";
  const ex = extent(marks, "x", xTypeOption);
  const ey = extent(marks, "y", yo.type as ScaleType | undefined);
  const bound = [ex, ey].filter((e) => e !== undefined);
  if (bound.some((e) => !(e.lo <= e.hi))) return undefined;

  const fontSize = options.font?.size ?? DEFAULT_FONT_SIZE;
  const metrics = options.font?.metrics ?? sans;
  const locale = resolveLocale(options.locale);
  const m = options.margin ?? {};
  const right = m.right ?? 16;
  const minLeft = m.left ?? 0;
  const xAxis = ex !== undefined && xo.axis !== false;
  const yAxis = ey !== undefined && yo.axis !== false;
  // Plot's inference: an explicit type, then a Date domain, then any time channel.
  const xType: ScaleType = xTypeOption ?? (isDate(xo.domain?.[0]) || ex?.time ? "utc" : "linear");
  // Margins come from options and kinds, never from labels (layout order, step 2).
  // While y labels may show, top and bottom keep F/2 so the end labels stay inside.
  const yRoom = yo.axis !== false ? fontSize / 2 : 0;
  const top = Math.max(m.top ?? 16, yRoom);
  const bottomFor = (lines: number) =>
    Math.max(m.bottom ?? 0, lines > 0 ? 14 + lines * fontSize : yRoom);
  // The inner-size check depends on options only, so it assumes one line of x labels.
  if (height - top - bottomFor(xo.axis !== false ? 1 : 0) <= 0 || width - minLeft - right <= 0) {
    badNumber("width, height, margin and font.size leave no inner plot");
  }
  const yDomain: [number, number] = ey ? domainOf(yo, yType, ey) : [0, 1];
  const xDomain: [number, number] = ex ? domainOf(xo, xType, ex) : [0, 1];
  const measureLine = (text: string) => measure(text, fontSize, metrics);

  /**
   * Fits one axis: from the hinted count, reduce (count × 0.75, or every k-th value of an
   * explicit array) until `ok` accepts the labels, at most 20 rounds. Below 2 labels the
   * axis shows none (architecture degrade rule); the grid keeps the last ticks.
   */
  function fit(
    o: ScaleOptions,
    type: ScaleType,
    d: readonly [number, number],
    hint: number,
    lines: number,
    ok: (ticks: readonly number[], labels: Labels) => boolean,
  ): { ticks: number[]; labels: Labels } {
    let count = countOf(o, hint);
    const all = tickValues(o, type, d, count);
    let ticks = all;
    for (let round = 0; ; round++) {
      const labels = labelsFor(o, type, d, ticks, count, locale, lines);
      // Never a single label: under two, the axis shows none (degrade rule).
      if (ok(ticks, labels)) return { ticks, labels: shown(labels) < 2 ? [] : labels };
      if (round === 20 || ticks.length <= 2) return { ticks, labels: [] };
      let next: number[];
      if (Array.isArray(o.ticks)) {
        const k = Math.ceil(all.length / Math.max(1, Math.floor((ticks.length - 1) * 0.75)));
        next = all.filter((_, i) => i % k === 0);
      } else {
        count = Math.min(count, ticks.length - 1) * 0.75;
        next = tickValues(o, type, d, count);
      }
      if (next.length < 2) return { ticks, labels: [] };
      ticks = next;
    }
  }

  /** One layout at `lines` x label lines (0 = no x axis), following §Layout's order. */
  function attempt(lines: number): Resolved | undefined {
    const bottom = bottomFor(lines);
    const innerHeight = height - top - bottom;
    const yScale = scaleOf(yType, yDomain, [innerHeight, 0]);
    // y boxes: [Y − F/2, Y + F/2], ≥ F/2 apart. They are always inside the viewBox: ticks
    // lie in [0, IH], and top and bottom are ≥ F/2 while the y axis is on.
    const yOk = (ticks: readonly number[], labels: Labels) => {
      const at = ticks.filter((_, i) => visible(labels[i]!));
      const ys = project(at, yScale).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) if (ys[i]! - ys[i - 1]! < 1.5 * fontSize) return false;
      return true;
    };
    // An axis without labels has nothing to fit: its grid keeps the hinted ticks.
    const yFit = ey
      ? fit(yo, yType, yDomain, innerHeight / 35, 1, yAxis ? yOk : () => true)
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
    const xScale = scaleOf(xType, xDomain, [0, innerWidth]);
    // x boxes share X′ per tick, clamped into the viewBox (and right of the y labels when
    // a big font makes the bottom y label reach the x band); rows ≥ F/2 apart.
    const lo = fontSize > 16 && yLabels.length > 0 ? 0 : -left;
    const hi = innerWidth + right;
    const anchors = (ticks: readonly number[], labels: Labels) => {
      const xs = project(ticks, xScale);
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
      ? fit(xo, xType, xDomain, innerWidth / 80, lines, lines > 0 ? xOk : () => true)
      : { ticks: [], labels: [] };
    const xLabels = lines > 0 ? xFit.labels : [];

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
        ticks: xFit.ticks,
        labels: xLabels,
        anchors: xLabels.length > 0 ? anchors(xFit.ticks, xLabels)! : [],
        grid: ex !== undefined && xo.grid === true,
      },
      y: {
        scale: yScale,
        domain: yDomain,
        ticks: yFit.ticks,
        labels: yLabels,
        anchors: [],
        grid: ey !== undefined && yo.grid !== false,
      },
      marks: drawable,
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
