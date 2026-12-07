import { describe, expect, test } from "bun:test";

import { areaY, barY, dot, line, lineY, plot, ruleX, ruleY } from "../src/index.ts";
import type { PlotOptions } from "../src/index.ts";
import { resolve } from "../src/plot/resolve.ts";
import { num } from "../src/svg/write.ts";
import { checkDefs } from "./oracles/defs.ts";
import { assertWellFormed } from "./oracles/xml.ts";

const size = { width: 400, height: 200 };
const circles = (svg: string) =>
  [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"([^>]*)\/>/g)].map((m) => ({
    cx: +m[1]!,
    cy: +m[2]!,
    r: +m[3]!,
    rest: m[4]!,
  }));

describe("dot", () => {
  test("one circle per defined point, Plot's defaults: no fill, stroke 1.5, r 3", () => {
    const rows = [
      { x: 1, y: 2 },
      { x: null, y: 3 },
      { x: 3, y: NaN },
      { x: 4, y: 5 },
    ];
    const svg = plot({ ...size, marks: [dot(rows, { x: "x", y: "y" })] });
    assertWellFormed(svg);
    const c = circles(svg);
    expect(c.length).toBe(2);
    expect(c[0]!.r).toBe(3);
    expect(c[0]!.rest).toBe(' fill="none" stroke="currentColor" stroke-width="1.5"');
    expect(svg).toContain('<g class="chart-dot">');
  });

  test("a given fill turns the default stroke off; an explicit stroke stays", () => {
    expect(circles(plot({ ...size, marks: [dot([1, 2], { fill: "red" })] }))[0]!.rest).toBe(
      ' fill="red"',
    );
    expect(
      circles(
        plot({ ...size, marks: [dot([1, 2], { fill: "red", stroke: "blue", strokeWidth: 2 })] }),
      )[0]!.rest,
    ).toBe(' fill="red" stroke="blue" stroke-width="2"');
    expect(circles(plot({ ...size, marks: [dot([1, 2], { fill: " none " })] }))[0]!.rest).toContain(
      'stroke="currentColor"',
    );
  });

  test("glow: a 3r halo under the radial mask, the dot, an inner dot in --chart-text", () => {
    const svg = plot({ ...size, marks: [dot([1, 2], { r: 4, glow: true, fill: "red" })] });
    checkDefs(svg);
    const c = circles(svg);
    expect(c.length).toBe(6);
    expect(c[0]!.r).toBe(12);
    expect(c[0]!.rest).toMatch(/^ fill="red" mask="url\(#[^"]+\)"$/);
    expect(c[1]!.r).toBe(4);
    expect(c[2]!.r).toBeCloseTo(1.6, 5);
    expect(c[2]!.rest).toBe(' fill="var(--chart-surface)"');
    expect(svg.match(/<radialGradient /g)!.length).toBe(1);
  });

  test("errors and drawability", () => {
    expect(() => dot([1], { r: -1 })).toThrow(RangeError);
    expect(() => dot([1], { r: Infinity })).toThrow(RangeError);
    expect(() => dot([1], { r: "3" as never })).toThrow(RangeError);
    expect(() => dot([1], null as never)).toThrow("charts-svg: dot options must be an object");
    expect(dot([{ x: null, y: 1 }], { x: "x", y: "y" }).drawable).toBe(false);
    expect(() =>
      plot({ ...size, marks: [dot([{ k: "a", v: 1 }], { x: "k" as never, y: "v" })] }),
    ).toThrow(
      "charts-svg: an ordinal x on dot is not supported yet (pass numbers or Dates, not strings)",
    );
  });
});

describe("rules", () => {
  test("lines across the inner plot at each defined value; values join the domain", () => {
    const o: PlotOptions = {
      ...size,
      marks: [lineY([1, 2, 3]), ruleY([0, 10, NaN, null]), ruleX([5])],
    };
    const r = resolve(o)!;
    expect(r.y.domain[0]).toBeLessThanOrEqual(0);
    expect(r.y.domain[1]).toBeGreaterThanOrEqual(10);
    expect(r.x.domain[1]).toBeGreaterThanOrEqual(5);
    const svg = plot(o);
    assertWellFormed(svg);
    const ys = [...svg.matchAll(/<g class="chart-rule"[^>]*>(.*?)<\/g>/g)];
    expect(ys.length).toBe(2);
    expect(ys[0]![0]).toContain('stroke="currentColor" stroke-width="1"');
    expect(ys[0]![1]!.match(/<line /g)!.length).toBe(2);
    expect(ys[0]![1]).toContain(`x1="0" x2="${num(r.innerWidth)}"`);
    expect(ys[1]![1]).toMatch(new RegExp(`y1="0" y2="${num(r.innerHeight)}"`));
  });

  test("Dates on ruleX make a utc x; strings are a TypeError-free D19 report; no value draws nothing", () => {
    expect(resolve({ ...size, marks: [ruleX([new Date(0), new Date(864e5)])] })!.x.scale.type).toBe(
      "utc",
    );
    expect(plot({ ...size, marks: [ruleY([null, NaN])] })).toBe("");
    expect(() => plot({ ...size, marks: [ruleX(["a"])] })).toThrow(
      "charts-svg: an ordinal x on ruleX is not supported yet (pass numbers or Dates, not strings)",
    );
    expect(() => ruleX(3 as never)).toThrow("charts-svg: ruleX values must be iterable");
    expect(() => ruleY([1], { strokeWidth: NaN })).toThrow(RangeError);
    expect(() => ruleY([1], { fill: "red" } as never)).toThrow(
      "charts-svg: fill on ruleY is not supported yet",
    );
    expect(() => lineY([1], { fillOpacity: 1 } as never)).toThrow(
      "charts-svg: fillOpacity on lineY is not supported yet",
    );
  });
});

describe("stretch", () => {
  const spark = (marks: PlotOptions["marks"]): PlotOptions => ({
    width: 120,
    height: 32,
    stretch: true,
    marks,
  });

  test("the sparkline call: no axes or grid, margins 0, non-scaling strokes, stretch root", () => {
    const svg = plot(
      spark([areaY([3, 1, 4, 1, 5], { fade: true, fillOpacity: 0.3 }), lineY([3, 1, 4, 1, 5])]),
    );
    assertWellFormed(svg);
    checkDefs(svg);
    expect(svg).toStartWith(
      '<svg viewBox="0 0 120 32" preserveAspectRatio="none" class="chart chart-stretch"',
    );
    expect(svg).toContain('<g transform="translate(0,0)">');
    expect(svg).not.toContain("chart-axis");
    expect(svg).not.toContain("chart-grid");
    expect(svg).not.toContain("chart-zero");
    expect(svg).toMatch(/<path class="chart-line"[^>]* vector-effect="non-scaling-stroke"\/>/);
    // An area without a stroke has nothing to keep from scaling.
    expect(svg).not.toMatch(/<path class="chart-area"[^>]*vector-effect/);
    const r = resolve(spark([lineY([3, 1])]))!;
    expect([r.innerWidth, r.innerHeight]).toEqual([120, 32]);
  });

  test("the bars call: bands fill the width unrounded; className follows chart-stretch", () => {
    const o = { ...spark([barY([1, 2, 3])]), className: "mini" };
    const svg = plot(o);
    expect(svg).toContain('class="chart chart-stretch mini"');
    expect(resolve(o)!.x.scale.bandwidth).toBeCloseTo((120 / (3 - 0.1 + 0.2)) * 0.9, 10);
    expect(plot({ ...o, marks: [barY([1, 2], { stroke: "red" })] })).toContain(
      'stroke="red" stroke-width="1" vector-effect="non-scaling-stroke">',
    );
    expect(plot(spark([lineY([1, 2]), ruleY([1.5])]))).toMatch(
      /<g class="chart-rule"[^>]*vector-effect="non-scaling-stroke">/,
    );
  });

  test("margin and axis options are ignored; dot throws", () => {
    const r = resolve({
      ...spark([lineY([1, 2])]),
      margin: { left: 30, top: 5 },
      x: { grid: true },
    })!;
    expect(r.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(r.x.grid).toBe(false);
    expect(() => plot(spark([lineY([1, 2]), dot([1, 2], {})]))).toThrow(
      "charts-svg: dot cannot be used in a stretch plot",
    );
    // Options decide it, not data: an empty or undefined dot throws too.
    for (const d of [[], [null]]) {
      expect(() => plot(spark([dot(d, {})]))).toThrow(
        "charts-svg: dot cannot be used in a stretch plot",
      );
    }
  });

  test("no zero line either, though the data crosses 0", () => {
    expect(plot(spark([lineY([-1, 1])]))).not.toContain("chart-zero");
  });

  test("without stretch, strokes scale normally", () => {
    expect(plot({ ...size, marks: [lineY([1, 2])] })).not.toContain("vector-effect");
  });
});

describe("inset", () => {
  test("shrinks each range by the inset on both ends", () => {
    const o = (x = {}, y = {}): PlotOptions => ({
      ...size,
      marks: [
        line(
          [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
          { x: "x", y: "y" },
        ),
      ],
      x,
      y,
    });
    const r = resolve(o({ inset: 10, nice: false } as never, { inset: 6, nice: false } as never))!;
    const p = new Float64Array(2);
    r.x.scale.project(Float64Array.of(0, 1), p);
    expect([...p]).toEqual([10, r.innerWidth - 10]);
    r.y.scale.project(Float64Array.of(0, 1), p);
    expect([...p]).toEqual([r.innerHeight - 6, 6]);
    const band = resolve({ ...size, marks: [barY([1, 2])], x: { inset: 20, padding: 0 } })!;
    band.x.scale.project(Float64Array.of(0), p);
    // Rounded in absolute pixels (Plot): the start lands on a whole pixel past the margin.
    expect(p[0]! + band.margin.left).toBe(Math.round(band.margin.left + 20));
  });

  test("stretch keeps marks inside through inset", () => {
    const r = resolve({
      width: 120,
      height: 32,
      stretch: true,
      y: { inset: 2 },
      marks: [lineY([0, 1])],
    })!;
    const p = new Float64Array(2);
    r.y.scale.project(Float64Array.of(0, 1), p);
    expect([...p]).toEqual([30, 2]);
  });

  test("options-only inversion check: 2 × inset ≥ the least inner extent throws, data never decides", () => {
    // 400 wide: least width = 400 − 0.4 × 400 − 16 = 224; inset 112 inverts, 111.9 does not.
    for (const marks of [[lineY([1, 2])], [lineY([1e9, 2e9])]]) {
      expect(() => plot({ ...size, marks, x: { inset: 112 } })).toThrow(RangeError);
      expect(() => plot({ ...size, marks, x: { inset: 111.9 } })).not.toThrow();
    }
    // 200 high: least height = 200 − 16 − (14 + 2 × 12.5) = 145.
    expect(() => plot({ ...size, marks: [lineY([1, 2])], y: { inset: 72.5 } })).toThrow(RangeError);
    expect(() => plot({ ...size, marks: [lineY([1, 2])], y: { inset: 72.4 } })).not.toThrow();
    // x.axis false: the bottom keeps only F/2: 200 − 16 − 6.25 = 177.75.
    expect(() =>
      plot({ ...size, marks: [lineY([1, 2])], x: { axis: false }, y: { inset: 88.8 } }),
    ).not.toThrow();
    expect(() =>
      plot({ ...size, marks: [lineY([1, 2])], x: { axis: false }, y: { inset: 88.9 } }),
    ).toThrow(RangeError);
    // Under stretch, the full size.
    expect(() =>
      plot({ width: 120, height: 32, stretch: true, y: { inset: 15.9 }, marks: [lineY([1, 2])] }),
    ).not.toThrow();
    expect(() =>
      plot({ width: 120, height: 32, stretch: true, y: { inset: 16 }, marks: [lineY([1, 2])] }),
    ).toThrow(RangeError);
    expect(() =>
      plot({ width: 120, height: 32, stretch: true, x: { inset: 59.9 }, marks: [lineY([1, 2])] }),
    ).not.toThrow();
    expect(() =>
      plot({ width: 120, height: 32, stretch: true, x: { inset: 60 }, marks: [lineY([1, 2])] }),
    ).toThrow(RangeError);
    // y.axis false: no gutter; least width = 400 − margin.left 10 − 16 = 374.
    const noY = { ...size, y: { axis: false }, margin: { left: 10 }, marks: [lineY([1, 2])] };
    expect(() => plot({ ...noY, x: { inset: 186.9 } })).not.toThrow();
    expect(() => plot({ ...noY, x: { inset: 187 } })).toThrow(RangeError);
    expect(() => plot({ ...size, marks: [lineY([1, 2])], x: { inset: -1 } })).toThrow(RangeError);
    expect(() => plot({ ...size, marks: [lineY([1, 2])], y: { inset: NaN } })).toThrow(RangeError);
    expect(() => plot({ ...size, marks: [lineY([1, 2])], x: { inset: 0 } })).not.toThrow();
  });
});

describe("yRoom", () => {
  test("top and bottom keep F/2 only when a y scale is bound and its axis is on", () => {
    const o = {
      width: 300,
      height: 100,
      margin: { top: 0, bottom: 0 },
      x: { axis: false },
    } as const;
    expect(resolve({ ...o, marks: [lineY([1, 2])] })!.margin.top).toBe(6.25);
    expect(resolve({ ...o, y: { axis: false }, marks: [lineY([1, 2])] })!.margin.top).toBe(0);
    // ruleX alone binds no y: no y labels, so no room.
    const rx = resolve({ ...o, marks: [ruleX([1, 2])] })!;
    expect([rx.margin.top, rx.margin.bottom]).toEqual([0, 0]);
  });
});
