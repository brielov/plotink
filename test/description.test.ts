/**
 * The default description (M5 CP2, architecture §Accessibility). Expected text is built
 * from the data with Intl and d3, never from the library's formatters. The strip-and-
 * compare check holds every gallery fixture to its checkpoint 1 output, minus `<desc>`.
 */
import { describe, expect, test } from "bun:test";

import { tickStep } from "d3-array";
import { precisionFixed } from "d3-format";

import { fixtures } from "../gallery/fixtures.ts";
import { areaY, dot, line, lineY, plot } from "../src/index.ts";
import type { PlotOptions } from "../src/index.ts";
import { resolve } from "../src/plot/resolve.ts";
import snapshot from "./fixtures/m5-cp1-gallery.json";
import { withoutDesc } from "./oracles/normalize.ts";
import { assertWellFormed } from "./oracles/xml.ts";

const descOf = (svg: string) => /<desc>([^<]*)<\/desc>/.exec(svg)?.[1];
const fixed = (p: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: p, maximumFractionDigits: p });
const two = fixed(2);
/** The description precision by the spec, computed with d3 from the resolved y axis. */
function yFormat(opts: PlotOptions): Intl.NumberFormat {
  const { ticks, domain } = resolve(opts)!.y;
  const step = ticks.length > 1 ? ticks[1]! - ticks[0]! : tickStep(domain[0], domain[1], 10);
  return fixed(precisionFixed(Math.abs(step)) + 2);
}
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

test("every gallery fixture equals its checkpoint 1 output once <desc> is stripped", () => {
  const want = snapshot as Record<string, string>;
  expect(fixtures.length).toBe(Object.keys(want).length);
  for (const [title, render] of fixtures) {
    const got = Bun.hash(withoutDesc(render())).toString(36);
    expect(`${title}: ${got}`).toBe(`${title}: ${want[title]}`);
  }
});

describe("wording", () => {
  test("index x (lineY): first and last y, then the y range", () => {
    const series = Array.from({ length: 365 }, (_, i) => 1000 + 200 * Math.sin(i / 30) + i);
    const svg = plot({ width: 720, height: 260, label: "Sell price", marks: [lineY(series)] });
    // The y ticks step by 100: precision 0, + 2.
    const [lo, hi] = [Math.min(...series), Math.max(...series)];
    expect(descOf(svg)).toBe(
      `Sell price. ${two.format(series[0]!)} – ${two.format(series.at(-1)!)}. ${two.format(lo)} – ${two.format(hi)}.`,
    );
  });

  test("time x: dates in UTC medium style, with each end's y", () => {
    const v = [5, 3, 9, 4];
    const rows = v.map((y, i) => ({ t: new Date(Date.UTC(2024, 0, 1 + i)), y }));
    const svg = plot({
      width: 400,
      height: 200,
      label: "Daily",
      marks: [line(rows, { x: "t", y: "y" })],
    });
    expect(descOf(svg)).toBe(
      `Daily. ${day.format(rows[0]!.t)} (5.00) – ${day.format(rows[3]!.t)} (4.00). 3.00 – 9.00.`,
    );
  });

  test("numeric x is written through the y precision; areaY without x drops x", () => {
    const rows = [
      { x: 10, y: 1 },
      { x: 20, y: 3 },
    ];
    const both = (label: string, f: Intl.NumberFormat) =>
      `${label}. ${f.format(10)} (${f.format(1)}) – ${f.format(20)} (${f.format(3)}). ${f.format(1)} – ${f.format(3)}.`;
    const opts: PlotOptions = {
      width: 400,
      height: 200,
      label: "N",
      marks: [line(rows, { x: "x", y: "y" })],
    };
    expect(yFormat(opts).format(1)).toBe("1.000"); // y ticks step by 0.2
    expect(descOf(plot(opts))).toBe(both("N", yFormat(opts)));
    const area: PlotOptions = {
      width: 400,
      height: 200,
      label: "A",
      marks: [areaY([3, 4, 5], {})],
    };
    const g = yFormat(area);
    expect(descOf(plot(area))).toBe(
      `A. ${g.format(3)} – ${g.format(5)}. ${g.format(3)} – ${g.format(5)}.`,
    );
    const areaX: PlotOptions = { ...opts, label: "A", marks: [areaY(rows, { x: "x", y: "y" })] };
    expect(descOf(plot(areaX))).toBe(both("A", yFormat(areaX)));
  });

  test("only points with defined projections count (log drops y ≤ 0)", () => {
    const pts: [number, number][] = [
      [0, -1],
      [1, 10],
      [2, 100],
      [3, 0],
    ];
    const svg = plot({
      width: 400,
      height: 200,
      label: "Log",
      y: { type: "log" },
      marks: [line(pts, { x: (d) => d[0], y: (d) => d[1] })],
    });
    expect(descOf(svg)).toBe("Log. 1 (10) – 2 (100). 10 – 100.");
    // A missing x drops the point too, even with its y present.
    const gaps: [number, number][] = [
      [Number.NaN, 50],
      [1, 10],
      [2, 100],
      [Number.NaN, 1],
    ];
    const x = plot({
      width: 400,
      height: 200,
      label: "Log",
      y: { type: "log" },
      marks: [line(gaps, { x: (d) => d[0], y: (d) => d[1] })],
    });
    expect(descOf(x)).toBe("Log. 1 (10) – 2 (100). 10 – 100.");
  });

  test("the first drawn series mark is used; dots and y1/y2 bands give none", () => {
    const first = lineY([null, null, 1]);
    const svg = plot({
      width: 400,
      height: 200,
      label: "S",
      marks: [dot([{ x: 0, y: 9 }], { x: "x", y: "y" }), first, lineY([4, 6])],
    });
    expect(descOf(svg)).toBe("S. 4.00 – 6.00. 4.00 – 6.00.");
    const band = plot({
      width: 400,
      height: 200,
      label: "B",
      marks: [areaY([3, 4, 5], { y1: (d) => d - 1, y2: (d) => d })],
    });
    expect(descOf(band)).toBeUndefined();
    const dots = plot({
      width: 400,
      height: 200,
      label: "D",
      marks: [dot([{ x: 1, y: 2 }], { x: "x", y: "y" })],
    });
    expect(descOf(dots)).toBeUndefined();
  });

  test("label, description: string, false and function", () => {
    const base: PlotOptions = { width: 400, height: 200, marks: [lineY([1, 2])] };
    const f = yFormat(base);
    expect(descOf(plot(base))).toBeUndefined();
    expect(descOf(plot({ ...base, label: "L", description: false }))).toBeUndefined();
    expect(descOf(plot({ ...base, label: "L", description: "mine" }))).toBe("mine");
    expect(descOf(plot({ ...base, description: (g) => g.y(1.5) }))).toBe(f.format(1.5));
    expect(descOf(plot({ ...base, label: "<&>" }))).toBe(
      `&lt;&amp;&gt;. ${f.format(1)} – ${f.format(2)}. ${f.format(1)} – ${f.format(2)}.`,
    );
    assertWellFormed(plot({ ...base, label: "<&>" }));
  });

  test("with fewer than 2 y ticks, precision comes from 10 ticks over the y domain", () => {
    const opts: PlotOptions = {
      width: 400,
      height: 40,
      stretch: true,
      y: { ticks: [] },
      label: "Tiny",
      marks: [lineY([0.0012, 0.0015, 0.0013])],
    };
    const r = resolve(opts)!;
    expect(r.y.ticks.length).toBeLessThan(2);
    const [d0, d1] = r.y.domain;
    const f = fixed(precisionFixed(Math.abs(tickStep(d0, d1, 10))) + 2);
    expect(descOf(plot(opts))).toBe(
      `Tiny. ${f.format(0.0012)} – ${f.format(0.0013)}. ${f.format(0.0012)} – ${f.format(0.0015)}.`,
    );
    expect(descOf(plot(opts))).not.toContain("0.00 ");
  });

  test("with fewer than 2 y ticks, the compact range is judged on the domain ends", () => {
    const opts: PlotOptions = {
      width: 120,
      height: 32,
      stretch: true,
      y: { ticks: [] },
      label: "B",
      marks: [lineY([1.2e9, 3.4e9])],
    };
    const c = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
    expect(descOf(plot(opts))).toBe(
      `B. ${c.format(1.2e9)} – ${c.format(3.4e9)}. ${c.format(1.2e9)} – ${c.format(3.4e9)}.`,
    );
    // The same data with its ticks reads the same.
    expect(descOf(plot({ ...opts, y: {} }))).toBe(descOf(plot(opts)));
  });
});

test("the default description writes x as its scale does: epoch ms on a utc x read as dates", () => {
  const t0 = Date.UTC(2024, 0, 1);
  const ms = [
    { t: t0, v: 1 },
    { t: t0 + 30 * 864e5, v: 2 },
  ];
  const utc = plot({
    width: 720,
    height: 260,
    label: "L",
    x: { type: "utc" },
    marks: [line(ms, { x: "t", y: "v" })],
  });
  expect(utc).toContain("<desc>L. Jan 1, 2024 (1.000) – Jan 31, 2024 (2.000).");
  const dates = ms.map((d) => ({ t: new Date(d.t), v: d.v }));
  const same = plot({
    width: 720,
    height: 260,
    label: "L",
    marks: [line(dates, { x: "t", y: "v" })],
  });
  expect(same.match(/<desc>[^<]*/)![0]).toBe(utc.match(/<desc>[^<]*/)![0]);
});
