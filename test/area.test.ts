import { describe, expect, test } from "bun:test";

import * as d3 from "d3-shape";

import { linearScale } from "../src/engine/linear.ts";
import { logScale } from "../src/engine/log.ts";
import { defined } from "../src/engine/scale.ts";
import { areaY, plot } from "../src/index.ts";
import type { RenderContext } from "../src/marks/mark.ts";
import { resolve } from "../src/plot/resolve.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";
import { assertWellFormed } from "./oracles/xml.ts";

function ctx(n: number, d0: number, d1: number, log = false): RenderContext {
  return {
    x: linearScale([0, Math.max(1, n - 1)], [0, 600]),
    y: log ? logScale([d0, d1], [200, 0]) : linearScale([d0, d1], [200, 0]),
    width: 600,
    height: 200,
    stretch: false,
    def: () => {
      throw new Error("areaY registers no defs without fade");
    },
  };
}

function pathOf(svg: string): string {
  return /\sd="([^"]*)"/.exec(svg)?.[1] ?? "";
}

/** d3-shape's area over (index, value) with y0 fixed or per point, at two decimals. */
function d3Area(
  c: RenderContext,
  top: readonly number[],
  bottom: (i: number) => number,
  curve: d3.CurveFactory,
): string {
  const n = top.length;
  const px = new Float64Array(n);
  const pt = new Float64Array(n);
  c.x.project(
    Float64Array.from(top, (_, i) => i),
    px,
  );
  c.y.project(Float64Array.from(top), pt);
  return (
    d3
      .area<number>()
      .defined((i) => defined(px[i]!) && defined(pt[i]!) && defined(bottom(i)))
      .x((i) => px[i]!)
      .y1((i) => pt[i]!)
      .y0(bottom)
      .curve(curve)
      .digits(2)([...px.keys()]) ?? ""
  );
}

describe("areaY", () => {
  test(
    "with y: the path is d3-shape's area down to y(0), for every curve",
    () => {
      const r = rng(0xa4ea);
      const curves = [
        ["linear", d3.curveLinear],
        ["monotone-x", d3.curveMonotoneX],
        ["step-after", d3.curveStepAfter],
      ] as const;
      for (let c = 0; c < budget(300, 30_000); c++) {
        const n = Math.floor(r() * 40);
        const values = Array.from({ length: n }, () => (r() < 0.1 ? NaN : r() * 200 - 50));
        const [d0, d1] = r() < 0.5 ? [-60, 160] : [10 + r() * 50, 200];
        const k = ctx(n, d0, d1);
        const zero = new Float64Array(1);
        k.y.project(new Float64Array(1), zero);
        const y0 = Math.min(Math.max(zero[0]!, 0), 200);
        for (const [name, factory] of curves) {
          const got = pathOf(areaY(values, { curve: name }).render(k));
          // minRun 2: without two consecutive defined points the mark draws nothing.
          const run = values.some(
            (v, i) => i > 0 && Number.isFinite(v) && Number.isFinite(values[i - 1]),
          );
          const want = run ? d3Area(k, values, () => y0, factory) : "";
          if (got !== want) throw new Error(`case ${c} ${name}: ${got} vs ${want}`);
        }
      }
      expect(true).toBe(true);
    },
    LONG_TIMEOUT,
  );

  test("with y1 and y2: the area between them, missing either edge breaks it", () => {
    const rows = [
      { x: 0, lo: 1, hi: 3 },
      { x: 1, lo: 2, hi: 4 },
      { x: 2, lo: null, hi: 5 },
      { x: 3, lo: 1, hi: 2 },
      { x: 4, lo: 0, hi: 1 },
    ];
    const k = ctx(5, 0, 5);
    const svg = areaY(rows, { x: "x", y1: "lo", y2: "hi" }).render(k);
    const hi = rows.map((d) => d.hi);
    const lo = new Float64Array(5);
    k.y.project(
      Float64Array.from(rows, (d) => d.lo ?? NaN),
      lo,
    );
    expect(pathOf(svg)).toBe(d3Area(k, hi, (i) => lo[i]!, d3.curveLinear));
    expect(pathOf(svg).match(/M/g)?.length).toBe(2);
  });

  test("baseline frame and log put the bottom edge at the frame bottom", () => {
    const frame = pathOf(areaY([5, 6, 7], { baseline: "frame" }).render(ctx(3, 0, 10)));
    expect(frame).toEndWith("L600,200L300,200L0,200Z");
    const log = pathOf(areaY([5, 50, 500], {}).render(ctx(3, 1, 1000, true)));
    expect(log).toEndWith("L600,200L300,200L0,200Z");
  });

  test("y(0) outside an explicit domain is clamped into the frame (D-M3-7)", () => {
    const above = pathOf(areaY([150, 160], {}).render(ctx(2, 100, 200)));
    expect(above).toEndWith("L600,200L0,200Z");
    const below = pathOf(areaY([-150, -160], {}).render(ctx(2, -200, -100)));
    expect(below).toEndWith("L600,0L0,0Z");
  });

  test("paint follows Plot: fill currentColor; a given stroke turns the default fill off", () => {
    expect(areaY([1, 2], {}).render(ctx(2, 0, 2))).toMatch(/ fill="currentColor"\/>$/);
    // Plot's isNoneish: a "none" stroke is no stroke, so the default fill stays.
    expect(areaY([1, 2], { stroke: " None " }).render(ctx(2, 0, 2))).toMatch(
      / fill="currentColor" stroke=" None "/,
    );
    const stroked = areaY([1, 2], { stroke: "red" }).render(ctx(2, 0, 2));
    expect(stroked).toMatch(/ fill="none" stroke="red" stroke-width="1"\/>$/);
    const both = areaY([1, 2], { fill: "blue", fillOpacity: 0.2, className: "band" }).render(
      ctx(2, 0, 2),
    );
    expect(both).toMatch(
      /^<path class="chart-area band" d="[^"]+" fill="blue" fill-opacity="0.2"\/>$/,
    );
  });

  test("errors", () => {
    expect(() => areaY([1], { y1: (d) => d })).toThrow(
      "charts-svg: areaY needs both y1 and y2, or y",
    );
    expect(() => areaY([1], { y: (d) => d, y1: (d) => d, y2: (d) => d })).toThrow(
      "charts-svg: areaY takes y, or y1 and y2, not both",
    );
    expect(() => areaY([1], { fillOpacity: NaN })).toThrow(RangeError);
    expect(() => areaY([1], { baseline: "top" as never })).toThrow(
      'charts-svg: baseline must be "zero" or "frame"',
    );
    expect(() => areaY([1], { curve: "basis" as never })).toThrow("charts-svg: curve must be");
    expect(() =>
      plot({
        width: 300,
        height: 120,
        marks: [areaY([{ k: "a", v: 1 }], { x: "k" as never, y: "v" })],
      }),
    ).toThrow(
      "charts-svg: an ordinal x on areaY is not supported yet (pass numbers or Dates, not strings)",
    );
    expect(() => areaY(5 as never, {})).toThrow("charts-svg: areaY data must be iterable");
  });
});

describe("areaY in plot", () => {
  const size = { width: 400, height: 240 };

  test("an implied baseline puts 0 in the inferred domain, even with zero: false (Plot's stack)", () => {
    const at = (o = {}) => resolve({ ...size, marks: [areaY([50, 80, 70], {})], ...o })!.y.domain;
    expect(at()).toEqual([0, 80]);
    expect(at({ y: { zero: false } })).toEqual([0, 80]);
    expect(at({ y: { domain: [40, 90] } })).toEqual([40, 90]);
    expect(resolve({ ...size, marks: [areaY([50, 80], { baseline: "frame" })] })!.y.domain).toEqual(
      [50, 80],
    );
    expect(
      resolve({ ...size, marks: [areaY([50, 80], {})], y: { type: "log" } })!.y.domain,
    ).toEqual([50, 80]);
  });

  test("renders well-formed under I5, and draws nothing without two defined points", () => {
    const svg = plot({ ...size, marks: [areaY([1, null, 3, 4, NaN, 6], { curve: "monotone-x" })] });
    assertWellFormed(svg);
    expect(svg).not.toMatch(/NaN|Infinity/);
    expect(svg).toMatch(/<path class="chart-area"/);
    expect(plot({ ...size, marks: [areaY([1, null, 3], {})] })).toBe("");
  });
});

test("areaY without options names the fix", () => {
  expect(() => areaY([1, 2, 3], undefined as never)).toThrow(
    /^charts-svg: areaY options must be an object \(\{\} for the defaults\)$/,
  );
});
