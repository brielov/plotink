/**
 * V2, the Plot differential: Observable Plot, run under linkedom, gets the same data, our
 * margins and our first tick count, and must agree with us on every scale's domain and
 * range, band starts, bandwidth and step, and the y (and linear x) ticks. Our ticks may be
 * a reduction of Plot's (our label fitting thins them, D-M2): then they must equal d3's
 * ticks of the same domain at the reduced count Plot would get. Mark sets: line; area with
 * and without y1; bars with number, date and string x (distinct x per mark: Plot stacks);
 * explicit nice, zero, inset and padding; log y.
 */
import { expect, test } from "bun:test";

import * as Plot from "@observablehq/plot";
import * as d3 from "d3-array";
import { parseHTML } from "linkedom";

import { areaY, barY, line, plot } from "../../src/index.ts";
import type { Mark, PlotOptions } from "../../src/index.ts";
import { resolve } from "../../src/plot/resolve.ts";
import { LONG_TIMEOUT, budget, domain, rng } from "./random.ts";

const { document } = parseHTML("<!doctype html><html><body></body></html>");

/** Equal to 1e-9 of the larger magnitude (both pass through the same IEEE steps). */
function close(a: number, b: number): boolean {
  return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function same(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => close(v, b[i]!));
}

type Row = { x: number | string | Date; y: number | null; y1?: number };

interface Case {
  options: PlotOptions;
  plotMarks: (d: Row[]) => Plot.Markish[];
  rows: Row[];
  /** Bar cases: a second barY whose keys repeat some of the first's, so the union counts. */
  extra: Row[];
  kind: "line" | "area" | "area-y1" | "bar-number" | "bar-date" | "bar-string";
}

function makeCase(r: () => number): Case {
  const n = 2 + Math.floor(r() * 30);
  const [lo, hi] = domain(r);
  const kind = (["line", "area", "area-y1", "bar-number", "bar-date", "bar-string"] as const)[
    Math.floor(r() * 6)
  ]!;
  const log = r() < 0.2 && kind !== "area-y1";
  const value = () => {
    if (r() < 0.05) return null;
    const v = lo + (hi - lo) * r();
    return log ? Math.abs(v) + 1e-3 : v;
  };
  const x0 = Math.floor(r() * 1000);
  const day = Date.UTC(2020, 0, 1);
  let at = x0;
  const rows: Row[] = Array.from({ length: n }, (_, i) => {
    at += 1 + Math.floor(r() * 5); // distinct x: Plot stacks rows that share one
    const y = value();
    const x =
      kind === "bar-string"
        ? `k${String(i).padStart(2, "0")}`
        : kind === "bar-date"
          ? new Date(day + i * 864e5)
          : at;
    return kind === "area-y1" ? { x, y, y1: (y ?? 0) - Math.abs(hi - lo) * r() } : { x, y };
  });
  // Bars: rows in random order, so the domain must be sorted, not taken in data order.
  if (kind.startsWith("bar")) {
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [rows[i], rows[j]] = [rows[j]!, rows[i]!];
    }
  }
  const extra: Row[] =
    kind.startsWith("bar") && r() < 0.5
      ? rows.filter(() => r() < 0.4).map((d) => ({ x: d.x, y: value() }))
      : [];
  const width = 400 + Math.floor(r() * 1000);
  const height = 300 + Math.floor(r() * 500);
  const pad =
    kind.startsWith("bar") && r() < 0.4 ? { paddingInner: r(), paddingOuter: r() * 2 } : {};
  const x = {
    nice: !kind.startsWith("bar") && r() < 0.3 ? true : undefined,
    inset: r() < 0.25 ? Math.floor(r() * 20) : undefined,
    ...pad,
  };
  const y = {
    type: log ? ("log" as const) : undefined,
    nice: r() < 0.4 ? true : undefined,
    zero: !log && r() < 0.2 ? true : undefined,
    inset: r() < 0.25 ? Math.floor(r() * 20) : undefined,
    ticks: r() < 0.3 ? 2 + Math.floor(r() * 10) : undefined,
  };
  let mark: Mark;
  let plotMarks: Case["plotMarks"];
  if (kind === "line") {
    mark = line(rows, { x: "x", y: "y" } as never);
    plotMarks = (d) => [Plot.line(d, { x: "x", y: "y" })];
  } else if (kind === "area") {
    mark = areaY(rows, { x: "x", y: "y" } as never);
    plotMarks = (d) => [Plot.areaY(d, { x: "x", y: "y" })];
  } else if (kind === "area-y1") {
    mark = areaY(rows, { x: "x", y1: "y1", y2: "y" } as never);
    plotMarks = (d) => [Plot.areaY(d, { x: "x", y1: "y1", y2: "y" })];
  } else {
    mark = barY(rows, { x: "x", y: "y" } as never);
    // Separate barY marks never stack each other in Plot (a stack is per mark).
    plotMarks = (d) => [Plot.barY(d, { x: "x", y: "y" }), Plot.barY(extra, { x: "x", y: "y" })];
  }
  const marks = extra.length > 0 ? [mark, barY(extra, { x: "x", y: "y" } as never)] : [mark];
  return { options: { width, height, x, y, marks }, plotMarks, rows, extra, kind };
}

/**
 * Whether `ours` is d3's ticks of the domain at a count our fitting reaches from `count`:
 * each round takes min(count, ticks − 1) × 0.75 of the previous round's ticks (D-M2).
 */
function reducedTicks(d: readonly number[], count: number, ours: readonly number[]): boolean {
  let c = count;
  for (let j = 0; j <= 20; j++) {
    const t = d3.ticks(d[0]!, d[1]!, c);
    if (same(t, ours)) return true;
    if (t.length <= 2) return false;
    c = Math.min(c, t.length - 1) * 0.75;
  }
  return false;
}

test(
  `V2: Plot agrees on domains, ranges, bands and ticks on ${budget(300, 20_000)} generated charts`,
  () => {
    const r = rng(0x2d1f);
    let compared = 0;
    for (let c = 0; c < budget(300, 20_000); c++) {
      const k = makeCase(r);
      const layout = resolve(k.options);
      if (layout === undefined) continue;
      const where = `case ${c} (${k.kind}): ${JSON.stringify({ ...k.options, marks: k.rows })}`;
      const { margin: m, innerWidth: iw, innerHeight: ih } = layout;
      const xo = k.options.x!;
      const yo = k.options.y!;
      // Plot's own count rule, independent of ours: the range's extent (after inset) over
      // the tick spacing. Plot gets no count unless the case sets one.
      const yCount = typeof yo.ticks === "number" ? yo.ticks : (ih - 2 * (yo.inset ?? 0)) / 35;
      const xCount = (iw - 2 * (xo.inset ?? 0)) / 80;
      const bars = k.kind.startsWith("bar");
      const fig = Plot.plot({
        document,
        width: k.options.width,
        height: k.options.height,
        marginTop: m.top,
        marginRight: m.right,
        marginBottom: m.bottom,
        marginLeft: m.left,
        // A band x is explicit for Plot, which otherwise warns about Dates on every case.
        x: bars ? { ...xo, type: "band" } : xo,
        y: yo,
        marks: k.plotMarks(k.rows),
      } as never) as unknown as { scale(name: string): Plot.Scale & Record<string, unknown> };
      const px = fig.scale("x");
      const py = fig.scale("y");
      const fail = (what: string, ours: unknown, theirs: unknown) => {
        throw new Error(
          `${what} differs at ${where}: ours ${String(ours)}, Plot ${String(theirs)}`,
        );
      };
      // y: domain and range (inset applied after layout).
      const yd = (py.domain as unknown[]).map(Number);
      if (!same(layout.y.domain, yd)) fail("y domain", layout.y.domain, yd);
      const yr = (py.range as number[]).map((v) => v - m.top);
      const ourYr = [ih - (yo.inset ?? 0), yo.inset ?? 0];
      if (!same(ourYr, yr)) fail("y range", ourYr, yr);
      const probe = new Float64Array(2);
      layout.y.scale.project(Float64Array.from(layout.y.domain), probe);
      // Plot's own projection of the domain ends (a collapsed one maps to the middle).
      const yScale = py as unknown as { apply: (v: unknown) => number };
      const theirsY = yd.map((v) => yScale.apply(v) - m.top);
      if (!same([...probe], theirsY)) fail("y projection", [...probe], theirsY);
      // y ticks (linear): Plot's at our count, or a reduction our fitting made.
      if (!yo.type) {
        const theirs = d3.ticks(yd[0]!, yd[1]!, yCount);
        if (!same(layout.y.ticks, theirs) && !reducedTicks(yd, yCount, layout.y.ticks))
          fail("y ticks", layout.y.ticks, theirs);
      }
      // x: band starts, bandwidth and step; or domain, range and linear ticks.
      if (bars) {
        // Per key, end to end: each drawn bar's x in plot()'s output is Plot's band start.
        const svg = plot(k.options);
        const xs = [...svg.matchAll(/<rect x="([^"]+)"/g)].map((mm) => Number(mm[1]));
        const scaleX = px as unknown as { apply: (v: unknown) => number };
        const drawn = [...k.rows, ...k.extra].filter((d) => d.y !== null && Number.isFinite(d.y));
        const want = drawn.map((d) => scaleX.apply(d.x) - m.left);
        if (xs.length !== want.length || xs.some((x, i) => Math.abs(x - want[i]!) > 0.0051))
          fail("bar x per key", xs, want);
        const keys = px.domain as (string | number | Date)[];
        const labelsOrder = keys.map((v) => (v instanceof Date ? v.getTime() : v));
        const ourKeys = [
          ...new Set(
            [...k.rows, ...k.extra].map((d) => (d.x instanceof Date ? d.x.getTime() : d.x)),
          ),
        ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        if (
          !same(
            labelsOrder.map((_, i) => i),
            ourKeys.map((_, i) => i),
          ) ||
          labelsOrder.some((v, i) => v !== ourKeys[i])
        )
          fail("band domain", ourKeys, labelsOrder);
        if (!close(layout.x.scale.bandwidth, px.bandwidth as number))
          fail("bandwidth", layout.x.scale.bandwidth, px.bandwidth);
        const starts = new Float64Array(keys.length);
        layout.x.scale.project(
          Float64Array.from(keys, (_, i) => i),
          starts,
        );
        const scale = px as unknown as { apply: (v: unknown) => number };
        const theirs = keys.map((v) => scale.apply(v) - m.left);
        if (!same([...starts], theirs)) fail("band starts", [...starts], theirs);
      } else {
        const xd = (px.domain as unknown[]).map(Number);
        if (!same(layout.x.domain, xd)) fail("x domain", layout.x.domain, xd);
        const xr = (px.range as number[]).map((v) => v - m.left);
        const ourXr = [xo.inset ?? 0, iw - (xo.inset ?? 0)];
        if (!same(ourXr, xr)) fail("x range", ourXr, xr);
        if (layout.x.scale.type === "linear") {
          const theirs = d3.ticks(xd[0]!, xd[1]!, xCount);
          if (!same(layout.x.ticks, theirs) && !reducedTicks(xd, xCount, layout.x.ticks))
            fail("x ticks", layout.x.ticks, theirs);
        }
      }
      compared++;
    }
    // The generator must reach Plot on most cases, or it detects nothing.
    expect(compared).toBeGreaterThan(budget(300, 20_000) * 0.8);
  },
  LONG_TIMEOUT,
);
