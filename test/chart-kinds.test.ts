/**
 * The architecture's §Chart kinds calls, verbatim: each preset will be exactly one of these
 * plot calls (M5), so each must render here, with the shape its kind promises.
 */
import { describe, expect, test } from "bun:test";

import { areaY, barY, dot, line, lineY, plot, ruleY } from "../src/index.ts";
import { checkDefs } from "./oracles/defs.ts";
import { assertWellFormed } from "./oracles/xml.ts";

const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i));
const ok = (svg: string) => {
  assertWellFormed(svg);
  checkDefs(svg);
  expect(svg).not.toMatch(/NaN|Infinity/);
  return svg;
};

describe("§Chart kinds", () => {
  test("lineChart, linear and log", () => {
    const data = [3, 5, 4, 8, 7, 12].map((v, i) => ({ t: day(i), v }));
    const last = data.at(-1)!;
    for (const log of [false, true]) {
      const svg = ok(
        plot({
          width: 720,
          height: 260,
          label: "Price",
          y: { type: log ? "log" : "linear", inset: 8 },
          marks: [
            areaY(data, {
              x: "t",
              y: "v",
              baseline: "frame",
              fade: true,
              fillOpacity: 0.2,
              curve: "monotone-x",
              fill: "red",
            }),
            line(data, { x: "t", y: "v", curve: "monotone-x", stroke: "red", strokeWidth: 1.75 }),
            // The last present row, read at its index (M5 amendment of §Chart kinds).
            dot([{ x: last.t, y: last.v }], { x: "x", y: "y", glow: true, fill: "red" }),
          ],
        }),
      );
      expect(svg).toContain("chart-area");
      expect(svg).toContain("chart-line");
      expect(svg.match(/<circle /g)!.length).toBe(3);
    }
  });

  test("band chart, with a function description", () => {
    const d = [0, 1, 2, 3, 4].map((i) => ({
      date: day(i),
      lower: 1 + i,
      upper: 3 + i,
      rate: 2 + i * 1.1,
    }));
    const last = d.at(-1)!;
    const svg = ok(
      plot({
        width: 720,
        height: 260,
        label: "Rate band",
        y: { inset: 6 },
        marks: [
          areaY(d, { x: "date", y1: "lower", y2: "upper", fill: "var(--band)", fillOpacity: 0.1 }),
          line(d, {
            x: "date",
            y: (r) => (r.lower + r.upper) / 2,
            strokeDasharray: "2 4",
            className: "mid",
          }),
          line(d, { x: "date", y: "upper", stroke: "var(--upper)", strokeDasharray: "6 3" }),
          line(d, { x: "date", y: "lower", stroke: "var(--lower)", strokeDasharray: "6 3" }),
          line(d, { x: "date", y: "rate", curve: "monotone-x", stroke: "var(--accent)" }),
          dot([d.at(-1)!], { x: "date", y: "rate", glow: true, fill: "var(--accent)" }),
        ],
        description: (f) =>
          `Band ${f.y(last.lower)} – ${f.y(last.upper)}, rate ${f.y(last.rate)} on ${f.x(last.date)}.`,
      }),
    );
    expect(svg).toContain("<desc>Band 5.00 – 7.00, rate 6.40 on Jan 5, 2024.</desc>");
    expect(svg.match(/class="chart-line/g)!.length).toBe(4);
  });

  test("multiLineChart with a suffix through defaultLabel", () => {
    const series = [
      { color: "red", data: [1, 2, 3].map((y, x) => ({ x, y })) },
      { color: "blue", data: [2, 1, 4].map((y, x) => ({ x, y })) },
    ];
    const svg = ok(
      plot({
        width: 720,
        height: 260,
        label: "Series",
        y: { tickFormat: (_v, _i, s) => s + "%" },
        marks: series.flatMap((s) => [
          line(s.data, { x: "x", y: "y", curve: "monotone-x", stroke: s.color }),
          dot([s.data.at(-1)!], { x: "x", y: "y", r: 3, fill: s.color }),
        ]),
      }),
    );
    expect(svg).toMatch(/>\d(\.\d)?%<\/text>/);
  });

  test("sparkline", () => {
    const values = [4, 6, 5, 8, 7, 9, 12];
    const svg = ok(
      plot({
        width: 120,
        height: 32,
        stretch: true,
        label: "Spark",
        y: { inset: 2 },
        marks: [
          areaY(values, { baseline: "frame", fade: true, curve: "monotone-x" }),
          lineY(values, { curve: "monotone-x", strokeWidth: 1.5 }),
        ],
      }),
    );
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('vector-effect="non-scaling-stroke"');
    expect(svg).not.toContain("chart-axis");
  });

  test("bars, with and without a negative value", () => {
    for (const values of [
      [3, 5, 2, 6],
      [3, -5, 2, 6],
    ]) {
      const n = values.length;
      const min = Math.min(...values);
      const svg = ok(
        plot({
          width: 120,
          height: 32,
          stretch: true,
          label: "Bars",
          x: { paddingInner: 0.2 },
          marks: [
            barY(
              values.slice(0, -1).map((v, i) => ({ i, v })),
              { x: "i", y: "v", opacity: 0.35 },
            ),
            barY([{ i: n - 1, v: values.at(-1)! }], { x: "i", y: "v" }),
            ...(min < 0 ? [ruleY([0], { className: "chart-zero" })] : []),
          ],
        }),
      );
      expect(svg.match(/<rect /g)!.length).toBe(n);
      expect(svg.includes('class="chart-rule chart-zero"')).toBe(min < 0);
      expect(svg).not.toContain("chart-axis");
    }
  });
});
