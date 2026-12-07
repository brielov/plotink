/**
 * Plot-level generator: random data and options must never make plot() throw, and every
 * output must be "" or a well-formed SVG with no NaN, Infinity or ∞ (I5). I9 is checked
 * independently: "" exactly when no run of two points is defined under the resolved scales.
 */
import { expect, test } from "bun:test";

import * as d3s from "d3-scale";

import { measure, sans } from "../../src/engine/metrics.ts";
import { areaY, barY, line, lineY, plot } from "../../src/index.ts";
import type { PlotOptions, ScaleOptions } from "../../src/index.ts";
import { resolve } from "../../src/plot/resolve.ts";
import { checkDefs } from "./defs.ts";
import { LONG_TIMEOUT, budget, domain, magnitude, rng } from "./random.ts";
import { assertWellFormed } from "./xml.ts";

const SEED = 0x9107;
const I5 = /NaN|Infinity|∞/;

function data(r: () => number): (number | null)[] {
  const shape = r();
  const n = shape < 0.05 ? 0 : shape < 0.1 ? 1 : Math.floor(r() * 60) + 2;
  if (shape >= 0.1 && shape < 0.15) return Array.from({ length: n }, () => null);
  const [lo, hi] = domain(r);
  const gaps = r() < 0.3;
  return Array.from({ length: n }, (_, i) => {
    if (gaps && i % 2 === 1) return null;
    const k = r();
    if (k < 0.05) return null;
    if (k < 0.07) return NaN;
    if (k < 0.08) return r() < 0.5 ? Infinity : -Infinity;
    if (k < 0.1) return magnitude(r);
    return lo + (hi - lo) * r();
  });
}

/** A positive domain from 5e-324 to 1.79e308, either order. */
function logPair(r: () => number): [number, number] {
  const at = () => (r() < 0.05 ? 5e-324 : Math.min(1.79e308, 10 ** (-320 + r() * 628)));
  return [at(), at()];
}

/** The y domain Plot would use, built independently: explicit or extent, then zero. */
function yDomain(
  values: readonly (number | null)[],
  y: ScaleOptions,
): [number, number] | undefined {
  const finite = values.filter((v): v is number => Number.isFinite(v));
  if (finite.length === 0) return undefined;
  const d: [number, number] = y.domain
    ? [y.domain[0] as number, y.domain[1] as number]
    : [Math.min(...finite), Math.max(...finite)];
  if (y.zero) {
    // Plot's createScaleQ: replace the endpoint nearer zero, keeping the order.
    const [min, max] = [Math.min(...d), Math.max(...d)];
    if (min > 0 || max < 0) {
      if ((Math.sign(d[1] - d[0]) || 1) !== Math.sign(min)) d[1] = 0;
      else d[0] = 0;
    }
  }
  return d;
}

/**
 * I9's expected answer from d3-scale, not from resolve(): drawable iff two consecutive
 * values project to |py| < 1e9. x is the index on [0, n − 1], which always projects inside.
 */
function expectDrawable(
  values: readonly (number | null)[],
  o: PlotOptions,
  zeroBaseline = false,
): boolean {
  const y = o.y ?? {};
  const log = y.type === "log";
  // On log, data ≤ 0 is missing (D20). An area's zero baseline is a real 0 in an inferred
  // linear extent, as Plot's implicit stack makes it (the bottom edge is clamped, so it
  // never decides drawability).
  const extentValues = log
    ? values.filter((v) => v !== null && v > 0)
    : zeroBaseline && !y.domain && values.length > 0
      ? [...values, 0]
      : values;
  const d = yDomain(extentValues, y);
  if (d === undefined) return false;
  const innerHeight = o.height - 16 - (o.font!.size! + 14);
  let scale: (v: number) => number;
  if (log) {
    const s = d3s.scaleLog().domain(d);
    // D-M3-8: a nice bound that overflows (or underflows) keeps its value.
    if (y.nice)
      s.domain(
        s
          .copy()
          .nice()
          .domain()
          .map((v, i) => (v > 0 && v < Infinity ? v : d[i]!)),
      );
    scale = s.range([innerHeight, 0]);
  } else {
    const s = d3s.scaleLinear().domain(d).range([innerHeight, 0]);
    if (y.nice) s.nice(y.nice === true ? 10 : y.nice);
    scale = s;
  }
  const ok = (v: number | null) => {
    if (!Number.isFinite(v) || (log && !(v! > 0))) return false;
    const p = scale(v!);
    return Number.isFinite(p) && Math.abs(p) < 1e9;
  };
  for (let i = 1; i < values.length; i++) if (ok(values[i - 1]!) && ok(values[i]!)) return true;
  return false;
}

test(
  "random lineY plots never throw, stay well-formed and satisfy I5 and I9",
  () => {
    const r = rng(SEED);
    const cases = budget(500, 50_000);
    for (let c = 0; c < cases; c++) {
      const values = data(r);
      const fontSize = r() < 0.8 ? 12.5 : 8 + r() * 10;
      const minHeight = 16 + 3 * fontSize + 16;
      const options: PlotOptions = {
        width: 120 + Math.floor(r() * 1480),
        height: Math.ceil(minHeight + r() * (800 - minHeight)),
        label: r() < 0.5 ? "Series" : undefined,
        locale: r() < 0.5 ? "en-US" : "es-AR",
        font: { size: fontSize },
        x: r() < 0.2 ? { grid: true } : {},
        y:
          r() < 0.25
            ? {
                type: "log",
                nice: r() < 0.5 ? true : undefined,
                domain: r() < 0.2 ? logPair(r) : undefined,
              }
            : {
                nice: r() < 0.5 ? true : r() < 0.5 ? 5 : undefined,
                domain: r() < 0.2 ? domain(r) : undefined,
                zero: r() < 0.2 ? true : undefined,
              },
        marks: [],
      };
      const curve = (["linear", "monotone-x", "step-after"] as const)[Math.floor(r() * 3)];
      const area = r() < 0.35;
      const frame = area && r() < 0.3;
      options.marks = [
        area
          ? areaY(values, { curve, baseline: frame ? "frame" : undefined, fade: r() < 0.5 })
          : lineY(values, { curve }),
      ];
      const where = `seed ${SEED} case ${c}: ${JSON.stringify({ ...options, marks: values.map(String) })}`;
      let svg: string;
      try {
        svg = plot(options);
      } catch (e) {
        throw new Error(`threw at ${where}: ${String(e)}`);
      }
      if (svg !== "") {
        try {
          assertWellFormed(svg);
        } catch (e) {
          throw new Error(`malformed at ${where}: ${String(e)}`);
        }
        if (I5.test(svg)) throw new Error(`I5 at ${where}: ${svg}`);
        try {
          checkDefs(svg);
        } catch (e) {
          throw new Error(`defs at ${where}: ${String(e)}`);
        }
      }
      // I9 against an independent expectation, plus: a non-empty chart draws a line.
      const zeroBaseline = area && !frame;
      if ((svg !== "") !== expectDrawable(values, options, zeroBaseline))
        throw new Error(`I9 at ${where}`);
      if (svg !== "" && !/class="chart-(line|area)" d="M[^"]*[LC]/.test(svg)) {
        throw new Error(`I9: frame without a line at ${where}`);
      }
      // Layout invariant: a shown y gutter fits its widest label and stays under the cap.
      const layout = resolve(options);
      if (layout && layout.y.labels.length > 0) {
        const widest = Math.max(...layout.y.labels.map((l) => measure(l[0]!, fontSize, sans)));
        if (layout.margin.left < widest + 8 || layout.margin.left > 0.4 * options.width) {
          throw new Error(`layout at ${where}: left ${layout.margin.left}, widest ${widest}`);
        }
      }
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

/** Daily-to-yearly date rows with gaps, invalid Dates and nulls; y from `data`. */
function timeRows(r: () => number): { d: Date | null; v: number | null }[] {
  const values = data(r);
  const start = Date.UTC(1900 + Math.floor(r() * 200), Math.floor(r() * 12), 1);
  const step = [6e4, 36e5, 864e5, 6048e5, 2592e6, 31536e6][Math.floor(r() * 6)]!;
  return values.map((v, i) => {
    const k = r();
    const d = k < 0.03 ? null : k < 0.05 ? new Date(NaN) : new Date(start + i * step);
    return { d, v };
  });
}

/**
 * I9 for a time-x line, from d3-scale: drawable iff two consecutive rows have a valid Date
 * and a y projecting to |py| < 1e9. Returns undefined when the answer depends on the inner
 * height the layout settles (one or two x label lines), so the case is not judged.
 */
function expectTimeDrawable(
  rows: { d: Date | null; v: number | null }[],
  o: PlotOptions,
): boolean | undefined {
  const ok = rows.map((row) => Number.isFinite(row.d?.getTime() ?? NaN));
  const values = rows.map((row, i) => (ok[i] ? row.v : null));
  // Every bottom the layout may pick: two or one label lines, the x axis degraded away
  // (F/2 for the y labels), or no axes. Judged only where they all agree.
  const F = o.font!.size!;
  const answers = [14 + 2 * F, 14 + F, F / 2, 0].map((bottom) => {
    const d = yDomain(values, o.y ?? {});
    if (d === undefined) return false;
    const ih = o.height - Math.max(16, F / 2) - bottom;
    const scale = d3s.scaleLinear().domain(d).range([ih, 0]);
    if (o.y?.nice) scale.nice(o.y.nice === true ? 10 : o.y.nice);
    const def = (v: number | null) => Number.isFinite(v) && Math.abs(scale(v!)) < 1e9;
    for (let i = 1; i < values.length; i++) if (def(values[i - 1]!) && def(values[i]!)) return true;
    return false;
  });
  return answers.every((a) => a === answers[0]) ? answers[0] : undefined;
}

test(
  "random time-x line plots never throw, stay well-formed and satisfy I5 and I9",
  () => {
    const r = rng(SEED + 1);
    const cases = budget(500, 50_000);
    for (let c = 0; c < cases; c++) {
      const rows = timeRows(r);
      const fontSize = r() < 0.8 ? 12.5 : 8 + r() * 10;
      // The options-only minimum, so the degrade band (IH < 2F) is generated too.
      const minHeight = Math.max(16, fontSize / 2) + 14 + fontSize + 1;
      const options: PlotOptions = {
        width: 120 + Math.floor(r() * 1480),
        height: Math.ceil(minHeight + r() * (800 - minHeight)),
        locale: ["en-US", "es-AR", "de-DE"][Math.floor(r() * 3)],
        font: { size: fontSize },
        x: { nice: r() < 0.3 ? true : undefined, grid: r() < 0.2 ? true : undefined },
        y: { nice: r() < 0.5 ? true : undefined },
        marks: [line(rows, { x: "d", y: "v" })],
      };
      const where = `seed ${SEED + 1} case ${c}: ${JSON.stringify({ ...options, marks: rows })}`;
      let svg: string;
      try {
        svg = plot(options);
      } catch (e) {
        throw new Error(`threw at ${where}: ${String(e)}`);
      }
      if (svg !== "") {
        assertWellFormed(svg);
        if (I5.test(svg)) throw new Error(`I5 at ${where}: ${svg}`);
        if (!/class="chart-line" d="M[^"]*L/.test(svg))
          throw new Error(`frame without a line at ${where}`);
      }
      const want = expectTimeDrawable(rows, options);
      if (want !== undefined && (svg !== "") !== want) throw new Error(`I9 at ${where}`);
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

test(
  "random barY plots never throw, stay well-formed and satisfy I5 and I9",
  () => {
    const r = rng(0xba7);
    const keys = ["a", "b", "c", "dd", "e", 1, 2, 30];
    for (let c = 0; c < budget(500, 50_000); c++) {
      const values = data(r);
      const strings = r() < 0.6;
      const rows = values.map((v) => ({
        k: r() < 0.08 ? null : strings ? keys[Math.floor(r() * 5)] : keys[5 + Math.floor(r() * 3)],
        v,
      }));
      const log = r() < 0.2;
      const fontSize = r() < 0.8 ? 12.5 : 8 + r() * 10;
      const minHeight = 16 + 3 * fontSize + 16;
      const options: PlotOptions = {
        width: 120 + Math.floor(r() * 1480),
        height: Math.ceil(minHeight + r() * (800 - minHeight)),
        font: { size: fontSize },
        x: r() < 0.3 ? { paddingInner: r(), paddingOuter: r() * 2 } : {},
        y: log ? { type: "log" } : { nice: r() < 0.5 ? true : undefined },
        marks: [barY(rows, { x: "k", y: "v", opacity: r() < 0.5 ? 0.35 : undefined })],
      };
      const where = `seed 0xba7 case ${c}: ${JSON.stringify({ ...options, marks: rows })}`;
      let svg: string;
      try {
        svg = plot(options);
      } catch (e) {
        throw new Error(`threw at ${where}: ${String(e)}`);
      }
      // I9, independently: a bar draws iff its key is defined and y is finite (> 0 on log);
      // the y domain covers every value, so a defined y projects into the frame.
      const want = rows.some((d) => d.k != null && Number.isFinite(d.v) && (!log || d.v! > 0));
      if ((svg !== "") !== want) throw new Error(`I9 at ${where}`);
      if (svg === "") continue;
      assertWellFormed(svg);
      if (I5.test(svg)) throw new Error(`I5 at ${where}`);
      checkDefs(svg);
      if (!/<rect /.test(svg)) throw new Error(`I9: frame without a bar at ${where}`);
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);
