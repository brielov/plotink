import { describe, expect, test } from "bun:test";

import * as d3 from "d3-shape";

import { linePath } from "../src/engine/curve.ts";
import { linearScale } from "../src/engine/linear.ts";
import { defined } from "../src/engine/scale.ts";
import { lineY } from "../src/marks/line-y.ts";
import type { RenderContext } from "../src/marks/mark.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";
import { parseXml } from "./oracles/xml.ts";

function ctx(n: number, d0: number, d1: number): RenderContext {
  return {
    x: linearScale([0, Math.max(1, n - 1)], [0, 600]),
    y: linearScale([d0, d1], [200, 0]),
    width: 600,
    height: 200,
    stretch: false,
    def: () => {
      throw new Error("lineY registers no defs");
    },
  };
}

function pathOf(svg: string): string {
  const d = /\sd="([^"]*)"/.exec(svg);
  return d ? d[1]! : "";
}

describe("lineY", () => {
  test("reads a one-shot iterable once", () => {
    let reads = 0;
    function* gen() {
      reads++;
      yield 1;
      yield 2;
      yield 3;
    }
    const m = lineY(gen());
    expect(reads).toBe(1);
    expect(m.drawable).toBe(true);
    expect(pathOf(m.render(ctx(3, 1, 3)))).toBe("M0,200L300,100L600,0");
  });

  test("drawable needs two consecutive finite values", () => {
    expect(lineY([]).drawable).toBe(false);
    expect(lineY([1]).drawable).toBe(false);
    expect(lineY([1, null, 2, undefined, 3]).drawable).toBe(false);
    expect(lineY([1, NaN, Infinity, 2, 3]).drawable).toBe(true);
    expect(lineY([null, 4, -Infinity, 5]).drawable).toBe(false);
  });

  test("gaps break the line; a one-point segment is Mx,yZ", () => {
    const svg = lineY([0, 1, null, 2, null, 3, 4]).render(ctx(7, 0, 4));
    expect(pathOf(svg)).toBe("M0,200L100,150M300,100ZM500,50L600,0");
  });

  test("a lone last point closes with Z", () => {
    expect(pathOf(lineY([0, 1, null, 2]).render(ctx(4, 0, 2)))).toBe("M0,200L200,100M600,0Z");
  });

  test("x projections beyond the coordinate limit are missing too", () => {
    const c = { ...ctx(3, 0, 3), x: linearScale([0, 1e-9], [0, 600]) };
    expect(lineY([1, 2, 3]).render(c)).toBe("");
    const partial = { ...ctx(4, 0, 4), x: linearScale([0, 1], [0, 6e8]) };
    expect(pathOf(lineY([0, 1, 2, 3]).render(partial))).toBe("M0,200L600000000,150");
  });

  test("renders nothing when no run of two points is defined under the scales", () => {
    expect(lineY([1, 2, 3]).render(ctx(3, 0, 1e-9))).toBe("");
    expect(lineY([1, null, 3]).render(ctx(3, 1, 3))).toBe("");
  });

  test("writes the path element with default and given styles in a fixed order", () => {
    expect(lineY([0, 1]).render(ctx(2, 0, 1))).toBe(
      '<path class="chart-line" d="M0,200L600,0" fill="none" stroke="currentColor" ' +
        'stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>',
    );
    const styled = lineY([0, 1], {
      stroke: 'red"<',
      strokeWidth: 2,
      strokeOpacity: 0.5,
      strokeDasharray: "4 2",
      opacity: 0.9,
      className: "a&b",
    }).render(ctx(2, 0, 1));
    expect(styled).toBe(
      '<path class="chart-line a&amp;b" d="M0,200L600,0" fill="none" stroke="red&quot;&lt;" ' +
        'stroke-width="2" stroke-opacity="0.5" stroke-dasharray="4 2" opacity="0.9" ' +
        'stroke-linejoin="round" stroke-linecap="round"/>',
    );
    parseXml(`<svg>${styled}</svg>`);
  });

  test("coerces values like Plot: Number(x), with null, undefined and symbols missing", () => {
    const m = lineY(["1", "2", 3n, null, undefined, Symbol("s"), "x"] as never);
    const y = m.channels.y!;
    expect(y.kind === "number" && [...y.values]).toEqual([1, 2, 3, NaN, NaN, NaN, NaN]);
  });

  test("rejects values that are not iterable", () => {
    for (const bad of [undefined, null, 5, {}]) {
      expect(() => lineY(bad as never)).toThrow(/^charts-svg: lineY values must be iterable$/);
    }
  });

  test("rejects invalid options", () => {
    expect(() => lineY([1, 2], { strokeWidth: NaN })).toThrow(RangeError);
    expect(() => lineY([1, 2], { opacity: Infinity })).toThrow("charts-svg: opacity");
    expect(() => lineY([1, 2], { curve: "basis" as never })).toThrow(
      'charts-svg: curve must be "linear", "monotone-x" or "step-after"',
    );
    expect(() => lineY([1, 2], { fill: "red" } as never)).toThrow("not supported yet");
  });

  test("curves: monotone-x writes cubic segments, step-after right angles", () => {
    const smooth = lineY([0, 2, 1, 3], { curve: "monotone-x" }).render(ctx(4, 0, 3));
    expect(smooth).toMatch(/ d="M[^"]*C/);
    const step = lineY([0, 2, 1], { curve: "step-after" }).render(ctx(3, 0, 2));
    expect(step).not.toMatch(/ d="[^"]*C/);
    expect(step.match(/L/g)?.length).toBe(4); // two steps, each a horizontal and a vertical
    // The mark hands its curve to the engine unchanged.
    const k = ctx(4, 0, 3);
    const px = new Float64Array(4);
    const py = new Float64Array(4);
    k.x.project(Float64Array.from([0, 1, 2, 3]), px);
    k.y.project(Float64Array.from([0, 2, 1, 3]), py);
    expect(pathOf(smooth)).toBe(linePath("monotone-x", px, py));
  });

  test("style numbers are written exactly", () => {
    const svg = lineY([0, 1], { strokeWidth: 0.004, strokeOpacity: 0.125 }).render(ctx(2, 0, 1));
    expect(svg).toContain('stroke-width="0.004" stroke-opacity="0.125"');
  });

  test(
    "path equals d3-shape's line().defined().digits(2) on random gapped data",
    () => {
      const r = rng(0x11e);
      for (let c = 0; c < budget(500, 50_000); c++) {
        const n = Math.floor(r() * 40);
        const values = Array.from({ length: n }, () => {
          const k = r();
          return k < 0.15 ? null : k < 0.2 ? NaN : (r() - 0.5) * Math.pow(10, Math.floor(r() * 17));
        });
        const c0 = ctx(n, -5e7, 5e7);
        const px = new Float64Array(n);
        const py = new Float64Array(n);
        c0.x.project(Float64Array.from(values.keys()), px);
        c0.y.project(
          Float64Array.from(values, (v) => v ?? NaN),
          py,
        );
        const want =
          d3
            .line<number>()
            .x((i) => px[i]!)
            .y((i) => py[i]!)
            .defined((i) => defined(px[i]!) && defined(py[i]!))
            .digits(2)([...values.keys()]) ?? "";
        const got = pathOf(lineY(values).render(c0));
        const hasTwo = /L/.test(want);
        if (got !== (hasTwo ? want : "")) {
          throw new Error(`case ${c}: ${JSON.stringify(values)}\n${got}\n${want}`);
        }
      }
      expect(true).toBe(true);
    },
    LONG_TIMEOUT,
  );
});
