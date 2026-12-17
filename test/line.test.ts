import { describe, expect, test } from "bun:test";

import { line, lineY, plot } from "../src/index.ts";
import type { PlotOptions } from "../src/index.ts";
import { resolve } from "../src/plot/resolve.ts";
import { assertWellFormed, parseXml } from "./oracles/xml.ts";

const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 864e5);
const history = Array.from({ length: 365 }, (_, i) => ({ date: day(i), sell: 1000 + i }));
const base = { width: 720, height: 260 };

function xLabels(svg: string): string[] {
  const nodes = parseXml(svg);
  const start = nodes.findIndex((n) => n.attributes.class === "chart-axis chart-axis-x");
  return nodes
    .slice(start + 1)
    .filter((n) => n.name === "text" || n.name === "tspan")
    .map((n) => (n.name === "tspan" ? `+${n.text}` : (n.text ?? "")));
}

describe("line", () => {
  test("Date x infers a utc scale with calendar ticks and two-line labels", () => {
    const options: PlotOptions = { ...base, marks: [line(history, { x: "date", y: "sell" })] };
    const svg = plot(options);
    assertWellFormed(svg);
    const r = resolve(options)!;
    expect(r.x.scale.type).toBe("utc");
    expect(r.margin.bottom).toBe(14 + 2 * 12.5);
    expect(r.x.ticks.every((t) => new Date(t).getUTCDate() === 1)).toBe(true); // month ticks
    const labels = xLabels(svg);
    expect(labels.slice(0, 3)).toEqual(["Jan", "+2024", "Feb"]);
    expect(labels.filter((l) => l.startsWith("+"))).toEqual(["+2024"]);
  });

  test("field and function accessors read the same data", () => {
    const a = plot({ ...base, marks: [line(history, { x: "date", y: "sell" })] });
    const b = plot({
      ...base,
      marks: [line(history, { x: (d) => d.date, y: (d, i) => history[i]!.sell })],
    });
    expect(b).toBe(a);
  });

  test("numbers infer linear; numbers on an explicit utc scale are epoch ms (Plot)", () => {
    const pts = [
      { x: 0, y: 1 },
      { x: 864e5 * 60, y: 2 },
    ];
    expect(resolve({ ...base, marks: [line(pts, { x: "x", y: "y" })] })!.x.scale.type).toBe(
      "linear",
    );
    const r = resolve({ ...base, x: { type: "utc" }, marks: [line(pts, { x: "x", y: "y" })] })!;
    expect(r.x.scale.type).toBe("utc");
    expect(r.x.labels[0]).toEqual(["4", "Jan"]); // weekly ticks from 1970-01-04
  });

  test("a Date domain decides utc, and Dates on an explicit linear scale are their ms", () => {
    const r = resolve({ ...base, x: { domain: [day(0), day(100)] }, marks: [lineY([1, 2, 3])] })!;
    expect(r.x.scale.type).toBe("utc");
    const l = resolve({
      ...base,
      x: { type: "linear" },
      marks: [line(history, { x: "date", y: "sell" })],
    })!;
    expect(l.x.scale.type).toBe("linear");
    expect(l.x.domain).toEqual([+day(0), +day(364)]);
  });

  test("an all-null x channel beside a Date line does not throw", () => {
    const empty = line(
      [
        { d: null, v: 1 },
        { d: null, v: 2 },
      ],
      { x: "d", y: "v" },
    );
    const svg = plot({ ...base, marks: [empty, line(history, { x: "date", y: "sell" })] });
    expect(
      resolve({ ...base, marks: [empty, line(history, { x: "date", y: "sell" })] })!.x.scale.type,
    ).toBe("utc");
    expect(svg).toContain("chart-line");
    expect(plot({ ...base, marks: [line([], { x: "d", y: "v" }), lineY([1, 2])] })).toContain(
      "chart-line",
    );
  });

  test("numbers in a time channel go through TimeClip, as Plot's new Date(x)", () => {
    const data = [
      { d: day(0), v: 1 },
      { d: 1e16, v: 2 },
      { d: +day(2) + 0.7, v: 3 },
    ];
    const c = line(data, { x: "d", y: "v" }).channels.x as { values: Float64Array };
    expect([...c.values]).toEqual([+day(0), Number.NaN, +day(2)]);
  });
  test("a Date subclass's own getTime goes through TimeClip; plain Dates are their time value", () => {
    class Odd extends Date {
      override getTime(): number {
        return super.getTime() + 0.7;
      }
    }
    class Far extends Date {
      override getTime(): number {
        return 1e16;
      }
    }
    const data = [
      { d: day(0), v: 1 },
      { d: new Odd(+day(1)), v: 2 },
      { d: new Far(0), v: 3 },
      { d: new Date(-0), v: 4 },
    ];
    const c = line(data, { x: "d", y: "v" }).channels.x as { values: Float64Array };
    expect([...c.values]).toEqual([+day(0), +day(1), Number.NaN, 0]);
    expect(Object.is(c.values[3], 0)).toBe(true);
  });
  test("invalid Dates and later strings in a time channel are missing", () => {
    const data = [
      { d: day(0), v: 1 },
      { d: new Date(NaN), v: 2 },
      { d: "2024-01-03", v: 3 },
      { d: day(3), v: 4 },
      { d: day(4), v: 5 },
    ];
    const r = resolve({ ...base, marks: [line(data, { x: "d", y: "v" })] })!;
    expect(r.marks[0]!.channels.x!.kind).toBe("time");
    const values = (r.marks[0]!.channels.x as { values: Float64Array }).values;
    expect([...values].map((v) => Number.isNaN(v))).toEqual([false, true, true, false, false]);
  });

  test("strings: an ordinal x on line is not supported yet; on an explicit continuous scale a TypeError", () => {
    const s = [
      { k: "a", v: 1 },
      { k: "b", v: 2 },
    ];
    expect(() => plot({ ...base, marks: [line(s, { x: "k", y: "v" })] })).toThrow(
      /^plotink: an ordinal x on line is not supported yet \(pass numbers or Dates, not strings\)$/,
    );
    const b = [{ k: true, v: 1 }];
    expect(() => plot({ ...base, marks: [line(b, { x: "k", y: "v" })] })).toThrow(
      /ordinal x on line/,
    );
    for (const type of ["utc", "linear"] as const) {
      expect(() => plot({ ...base, x: { type }, marks: [line(s, { x: "k", y: "v" })] })).toThrow(
        TypeError,
      );
      expect(() =>
        plot({ ...base, x: { type }, marks: [line(s, { x: "k", y: "v" })] }),
      ).not.toThrow(/not supported/);
    }
  });

  test("bad data and options throw plotink errors", () => {
    expect(() => line(5 as never, { x: "a", y: "b" })).toThrow(
      /^plotink: line data must be iterable$/,
    );
    expect(() => line([], null as never)).toThrow(/^plotink: line options must be an object$/);
    expect(() => line([{}] as { b: number }[], { x: 5 as never, y: "b" })).toThrow(
      /must be a field name or a function/,
    );
  });
});

describe("explicit domains and ticks", () => {
  const options = (x: PlotOptions["x"]): PlotOptions => ({
    ...base,
    x,
    marks: [line(history, { x: "date", y: "sell" })],
  });
  test("invalid Dates and non-finite ticks are RangeErrors; mixed pairs TypeErrors", () => {
    expect(() => plot(options({ domain: [new Date(NaN), day(1)] }))).toThrow(RangeError);
    expect(() => plot(options({ ticks: [day(1), new Date(NaN)] }))).toThrow(RangeError);
    expect(() => plot(options({ ticks: [Infinity] }))).toThrow(RangeError);
    expect(() => plot(options({ domain: [0, day(1)] }))).toThrow(TypeError);
    expect(() => plot(options({ ticks: ["a" as never] }))).toThrow(TypeError);
  });
  test("ticks outside the domain are dropped, the rest deduplicated in position order", () => {
    const r = resolve(options({ ticks: [day(400), day(200), day(10), day(200), day(-5)] }))!;
    expect(r.x.ticks).toEqual([+day(10), +day(200)]);
    const rev = resolve({
      ...base,
      x: { domain: [9, 0], ticks: [1, 5, 3] },
      marks: [lineY([1, 2])],
    })!;
    expect(rev.x.ticks).toEqual([5, 3, 1]);
  });
  test("explicit number ticks use count 10 for precision, as Plot", () => {
    // At height 600 the hint alone would give two decimals ("0.25").
    const r = resolve({
      ...base,
      height: 600,
      y: { domain: [0, 1], ticks: [0.25, 0.5] },
      marks: [lineY([0, 1])],
    })!;
    expect(r.y.labels).toEqual([["0.3"], ["0.5"]]);
  });
  test("tickFormat receives each exact quarter even when its default label rounds", () => {
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
    const r = resolve({
      ...base,
      locale: "es-AR",
      y: { ticks, tickFormat: (value) => number.format(Number(value)) + " %" },
      marks: [lineY(ticks)],
    })!;
    expect(r.y.labels).toEqual([["0 %"], ["0,25 %"], ["0,5 %"], ["0,75 %"], ["1 %"]]);
  });
  test("a numeric utc domain is rounded to whole ms, as scaleUtc", () => {
    const r = resolve({
      ...base,
      x: { type: "utc", domain: [0.4, 1000.6] },
      marks: [lineY([1, 2])],
    })!;
    expect(r.x.domain).toEqual([0, 1001]);
  });
  test("utc nice floors and ceils to the tick interval", () => {
    const r = resolve(options({ nice: true }))!;
    expect(r.x.domain).toEqual([+day(0), Date.UTC(2025, 0, 1)]);
  });
  test("tickFormat on utc gets a Date and what would render; its result renders as returned", () => {
    const seen: string[] = [];
    const svg = plot(
      options({
        tickFormat: (v, i, s) => {
          seen.push(`${(v as Date).toISOString().slice(0, 7)}|${s}`);
          return i === 0 ? "A\nB\nC" : s.toUpperCase();
        },
      }),
    );
    expect(seen.slice(0, 2)).toEqual(["2024-01|Jan\n2024", "2024-02|Feb"]);
    expect(xLabels(svg).slice(0, 3)).toEqual(["A", "+B C", "FEB"]);
  });
});

describe("time layout", () => {
  const chart = (o: Partial<PlotOptions> = {}) =>
    resolve({ ...base, marks: [line(history, { x: "date", y: "sell" })], ...o })!;

  test("a short utc chart drops the year line first (IH < 2F)", () => {
    // Two lines leave IH = 75 − 16 − 39 = 20 < 25; one line leaves 32.5.
    const r = chart({ height: 75 });
    expect(r.margin.bottom).toBe(26.5);
    expect(r.innerHeight).toBe(32.5);
    expect(r.x.labels.length).toBeGreaterThan(0);
    expect(r.x.labels.every((l) => l.length === 1)).toBe(true);
  });

  test("then the x axis, and the chart never inverts (CP4 review: height 45)", () => {
    const r = chart({ height: 45, width: 360 });
    expect(r.x.labels).toEqual([]);
    expect(r.margin.bottom).toBe(6.25); // F/2 for the bottom y label
    expect(r.innerHeight).toBe(22.75);
  });

  test("a utc axis whose labels have no line 2 gives the line back", () => {
    const years = Array.from({ length: 16 }, (_, i) => ({
      date: new Date(Date.UTC(2010 + i, 0, 1)),
      v: i,
    }));
    const r = resolve({ ...base, marks: [line(years, { x: "date", y: "v" })] })!;
    expect(r.x.labels.map((l) => l.join("|"))).toContain("2010");
    expect(r.margin.bottom).toBe(26.5);
  });

  test("with the x axis off, bottom keeps F/2 for the y labels", () => {
    expect(chart({ x: { axis: false } }).margin.bottom).toBe(6.25);
    expect(chart({ x: { axis: false }, y: { axis: false } }).margin.bottom).toBe(0);
  });
});

describe("acceptance fixes (M2)", () => {
  const days = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ date: day(i), sell: 1000 + 300 * Math.sin(i / 20) }));
  test("an axis never shows a single label: under two, it shows none", () => {
    for (const n of [20, 30, 400])
      for (let width = 40; width <= 140; width += 2)
        for (const height of [60, 80, 200]) {
          const r = resolve({ width, height, marks: [line(days(n), { x: "date", y: "sell" })] })!;
          expect([r.x.labels.length, r.y.labels.length]).not.toContain(1);
        }
  });
  test("font.metrics must be a width table", () => {
    const bad = [
      "sans",
      {},
      { widths: [1, 2], fallback: 0.5 },
      { widths: "7q7q", fallback: 0.584 },
      { widths: new Float32Array(224).fill(Number.NaN), fallback: 0.5 },
      { widths: new Float32Array(224).fill(0.5), fallback: Number.NaN },
    ];
    for (const metrics of bad)
      expect(() =>
        plot({ ...base, font: { metrics: metrics as never }, marks: [lineY([1, 2])] }),
      ).toThrow(/^plotink: font\.metrics/);
    const ok = { widths: new Float32Array(224).fill(0.5), fallback: 0.5 };
    expect(plot({ ...base, font: { metrics: ok }, marks: [lineY([1, 2])] })).toContain("<svg");
  });
});

test("every curve draws finite paths when a pixel gap is sub-normal (data never throws)", async () => {
  const { areaY, lineChart } = await import("../src/index.ts");
  for (const gap of [Number.MIN_VALUE, 1e-320, 1e-310, 1e-300]) {
    const xs = [
      [0, gap, 1, 2], // at the start
      [0, 1, 1 + gap, 2], // in the middle
      [0, 1, 2 - gap, 2], // at the end
    ];
    for (const x of xs) {
      const data = x.map((v, i) => ({ x: v, y: [1, 0, 0.5, 2][i]! }));
      for (const curve of ["linear", "monotone-x"] as const) {
        const svgs = [
          plot({ width: 640, height: 240, marks: [line(data, { x: "x", y: "y", curve })] }),
          plot({ width: 640, height: 240, marks: [areaY(data, { x: "x", y: "y", curve })] }),
        ];
        for (const svg of svgs) {
          expect(svg).toContain("<path");
          expect(svg).not.toMatch(/NaN|Infinity/);
        }
      }
      expect(lineChart(data, { width: 640, height: 240, x: "x", y: "y" })).not.toMatch(
        /NaN|Infinity/,
      );
    }
  }
});
