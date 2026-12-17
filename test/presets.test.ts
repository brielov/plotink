/**
 * Presets (M5 CP3): each equals its architecture §Chart kinds `plot()` call byte for byte
 * over generated data; the latest-point dot reads the last present row at its real index;
 * `multiLineChart` draws exactly the series the README predicate keeps; option errors name
 * the preset; V3 and the def checks hold with hostile strings in every string option.
 */
import { describe, expect, test } from "bun:test";

import {
  areaY,
  barY,
  bars,
  dot,
  line,
  lineChart,
  lineY,
  multiLineChart,
  plot,
  ruleY,
  sparkline,
} from "../src/index.ts";
import type { SeriesInput } from "../src/index.ts";
import { checkDefs } from "./oracles/defs.ts";
import { budget, rng } from "./oracles/random.ts";
import { assertWellFormed } from "./oracles/xml.ts";

type Row = { t: Date | number | null; v: number | null | undefined };

/** Rows of Dates or numbers with nulls, sometimes trailing nulls, all-null or one point. */
function rows(r: () => number): Row[] {
  const n = Math.floor(r() * 30);
  const dates = r() < 0.5;
  const allNull = r() < 0.08;
  const out: Row[] = [];
  for (let i = 0; i < n; i++) {
    const bad = r();
    const t =
      bad < 0.05
        ? null
        : bad < 0.1
          ? dates
            ? new Date(Number.NaN)
            : Number.NaN
          : dates
            ? new Date(Date.UTC(2024, 0, 1 + i))
            : i * 3;
    const v = allNull || r() < 0.15 ? (r() < 0.5 ? null : undefined) : (r() - 0.3) * 100;
    out.push({ t, v });
  }
  if (r() < 0.3) for (let i = 0; i < 3; i++) out.push({ t: out.length, v: null });
  return out;
}

/**
 * How a line reads its x, written out independently of the preset: the kind is the first
 * non-null value's (a Date: time, else number); time reads strings as missing and clips at
 * ±8.64e15; the reading is a Date for time, a number otherwise, undefined when missing.
 */
function lineReadsX(xs: readonly unknown[]): (v: unknown) => number | Date | undefined {
  const time = xs.find((v) => v != null) instanceof Date;
  return (v) => {
    if (v == null || (time && typeof v === "string")) return undefined;
    const n = v instanceof Date ? v.getTime() : Number(v);
    if (!Number.isFinite(n) || (time && Math.abs(n) > 8.64e15)) return undefined;
    return time ? new Date(n) : n;
  };
}

/** The spec's present row: the line reads x, and y is finite (> 0 on log). */
function present(x: number | Date | undefined, y: unknown, log: boolean): boolean {
  if (y == null || x === undefined) return false;
  const yn = Number(y);
  return Number.isFinite(yn) && (!log || yn > 0);
}

describe("preset ≡ call", () => {
  test("lineChart, with field and function channels, linear and log", () => {
    const r = rng(0x5c1);
    for (let c = 0; c < budget(300, 5000); c++) {
      const data = rows(r);
      const log = r() < 0.4;
      const color = r() < 0.5 ? "red" : undefined;
      const label = r() < 0.7 ? "Price" : undefined;
      // A y that depends on the index: the dot must read it at the row's real index.
      const fy = (d: Row, i: number) => (d.v == null ? d.v : d.v + i);
      const byFn = r() < 0.5;
      const y = byFn ? fy : ("v" as const);
      const yAt = (k: number) => (byFn ? fy(data[k]!, k) : data[k]!.v);
      // An x that depends on the index too, kept ascending.
      const fx = (d: Row, i: number) =>
        d.t instanceof Date ? new Date(d.t.getTime() + i * 1000) : d.t == null ? d.t : d.t + i / 2;
      const xFn = r() < 0.5;
      const x = xFn ? fx : ("t" as const);
      const xAt = (k: number) => (xFn ? fx(data[k]!, k) : data[k]!.t);
      const readX = lineReadsX(data.map((_, i) => xAt(i)));
      let k = data.length - 1;
      while (k >= 0 && !present(readX(xAt(k)), yAt(k), log)) k--;
      const fill = color === undefined ? {} : { fill: color };
      const want = plot({
        width: 720,
        height: 260,
        ...(label === undefined ? {} : { label }),
        y: { type: log ? "log" : "linear", inset: 8 },
        marks: [
          areaY(data, {
            x,
            y,
            baseline: "frame",
            fade: true,
            fillOpacity: 0.2,
            curve: "monotone-x",
            ...fill,
          }),
          line(data, {
            x,
            y,
            curve: "monotone-x",
            ...(color === undefined ? {} : { stroke: color }),
            strokeWidth: 1.75,
          }),
          ...(k < 0
            ? []
            : [
                dot([{ x: readX(xAt(k)), y: Number(yAt(k)) }], {
                  x: "x",
                  y: "y",
                  glow: true,
                  fill: color ?? "currentColor",
                }),
              ]),
        ],
      });
      const got = lineChart(data, { width: 720, height: 260, label, x, y, color, log });
      expect(got).toBe(want);
    }
  });

  test("multiLineChart, with a suffix and the default description", () => {
    const r = rng(0x5c2);
    for (let c = 0; c < budget(200, 3000); c++) {
      const series: SeriesInput[] = [];
      for (let s = 0, n = Math.floor(r() * 4); s < n; s++) {
        const data = rows(r).map((d) => ({ x: d.t ?? 0, y: d.v }));
        series.push({
          data,
          ...(r() < 0.7 ? { color: ["red", "blue", "green"][s % 3]! } : {}),
          ...(r() < 0.5 ? { label: `S${s}` } : {}),
        });
      }
      const suffix = r() < 0.5 ? "%" : undefined;
      // The README predicate: a series is drawn when its plain line is drawable.
      const drawn = series
        .map((s, n) => ({ s, n }))
        .filter(({ s }) => line(s.data, { x: "x", y: "y" }).drawable);
      const lastOf = (s: SeriesInput) => {
        const readX = lineReadsX(s.data.map((d) => d.x));
        let k = s.data.length - 1;
        while (k >= 0 && !present(readX(s.data[k]!.x), s.data[k]!.y, false)) k--;
        return { x: readX(s.data[k]!.x), y: Number(s.data[k]!.y) };
      };
      const want = plot({
        width: 720,
        height: 260,
        label: "Rates",
        ...(suffix === undefined ? {} : { y: { tickFormat: (_v, _i, s) => s + suffix } }),
        marks: drawn.flatMap(({ s }) => [
          line(s.data, {
            x: "x",
            y: "y",
            curve: "monotone-x",
            ...(s.color === undefined ? {} : { stroke: s.color }),
          }),
          dot([lastOf(s)], {
            x: "x",
            y: "y",
            r: 3,
            fill: s.color ?? "currentColor",
          }),
        ]),
        description: (f) =>
          `Rates. ${drawn.map(({ s, n }) => `${s.label ?? `Series ${n + 1}`} ${f.y(lastOf(s).y!)}${suffix ?? ""}`).join("; ")}.`,
      });
      expect(multiLineChart(series, { width: 720, height: 260, label: "Rates", suffix })).toBe(
        want,
      );
    }
  });

  test("multiLineChart escapes the suffix once and respects description overrides", () => {
    const series = [
      {
        data: [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      },
    ];
    const opts = { width: 360, height: 240, label: "Rates", suffix: "<&" };
    expect(multiLineChart(series, opts)).toMatch(/<desc>Rates\. Series 1 [^<]+&lt;&amp;\.<\/desc>/);
    expect(multiLineChart(series, { ...opts, description: "Custom" })).toContain(
      "<desc>Custom</desc>",
    );
    expect(multiLineChart(series, { ...opts, description: false })).not.toContain("<desc>");
  });

  test("sparkline and bars, default and given sizes", () => {
    const r = rng(0x5c3);
    for (let c = 0; c < budget(300, 5000); c++) {
      const values = rows(r).map((d) => d.v);
      const color = r() < 0.5 ? "red" : undefined;
      const size = r() < 0.5 ? {} : { width: 200, height: 40 };
      const { width = 120, height = 32 } = size as { width?: number; height?: number };
      const label = r() < 0.5 ? "Spark" : undefined;
      const common = {
        width,
        height,
        stretch: true,
        ...(label === undefined ? {} : { label }),
      };
      const spark = plot({
        ...common,
        y: { inset: 2 },
        marks: [
          areaY(values, {
            baseline: "frame",
            fade: true,
            curve: "monotone-x",
            ...(color === undefined ? {} : { fill: color }),
          }),
          lineY(values, {
            curve: "monotone-x",
            strokeWidth: 1.5,
            ...(color === undefined ? {} : { stroke: color }),
          }),
        ],
      });
      expect(sparkline(values, { ...size, label, color })).toBe(spark);
      const n = values.length;
      const finite = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      const min = Math.min(...finite);
      const fill = color === undefined ? {} : { fill: color };
      const want = plot({
        ...common,
        x: { paddingInner: 0.2 },
        marks: [
          barY(
            values.slice(0, -1).map((v, i) => ({ i, v })),
            { x: "i", y: "v", opacity: 0.35, ...fill },
          ),
          barY([{ i: n - 1, v: values.at(-1) }], { x: "i", y: "v", ...fill }),
          ...(min < 0 ? [ruleY([0], { className: "chart-zero" })] : []),
        ],
      });
      expect(bars(values, { ...size, label, color })).toBe(want);
    }
  });
});

describe("the latest-point dot and drawn series", () => {
  const circles = (svg: string) => [...svg.matchAll(/<circle [^>]*>/g)].map((m) => m[0]);

  test("lineChart skips trailing nulls, and on log, values ≤ 0", () => {
    const data = [
      { t: 0, v: 5 },
      { t: 1, v: 8 },
      { t: 2, v: -1 },
      { t: 3, v: null },
    ];
    const lin = lineChart(data, { width: 400, height: 200, x: "t", y: "v" });
    const log = lineChart(data, { width: 400, height: 200, x: "t", y: "v", log: true });
    // The dot centre is the last circle; compare with a dot placed by hand.
    const cx = (svg: string) =>
      circles(svg)
        .at(-1)!
        .match(/cx="([^"]+)"/)![1];
    const byHand = (o: { type: "linear" | "log" }, x: number, y: number) =>
      plot({
        width: 400,
        height: 200,
        y: { ...o, inset: 8 },
        marks: [
          areaY(data, {
            x: "t",
            y: "v",
            baseline: "frame",
            fade: true,
            fillOpacity: 0.2,
            curve: "monotone-x",
          }),
          line(data, { x: "t", y: "v", curve: "monotone-x", strokeWidth: 1.75 }),
          dot([{ x, y }], { x: "x", y: "y", glow: true, fill: "currentColor" }),
        ],
      });
    expect(lin).toBe(byHand({ type: "linear" }, 2, -1));
    expect(log).toBe(byHand({ type: "log" }, 1, 8));
    expect(cx(lin)).not.toBe(cx(log));
  });

  test("no present row → no dot", () => {
    const svg = lineChart(
      [
        { t: 0, v: null },
        { t: 1, v: null },
      ],
      { width: 400, height: 200, x: "t", y: "v" },
    );
    expect(svg).toBe("");
    const one = lineChart(
      [
        { t: 0, v: 1 },
        { t: null, v: 2 },
      ],
      { width: 400, height: 200, x: "t", y: "v" },
    );
    // One present row: no line or area, but its glow dot (halo, dot, core) still draws.
    expect(circles(one).length).toBe(3);
    expect(one).not.toContain("chart-line");
  });

  test("multiLineChart draws series in order, skipping undrawable ones", () => {
    const series: SeriesInput[] = [
      {
        color: "red",
        data: [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
        ],
      },
      {
        color: "gray",
        data: [
          { x: 0, y: 1 },
          { x: 1, y: null },
          { x: 2, y: 3 },
        ],
      },
      {
        color: "blue",
        data: [
          { x: 0, y: 2 },
          { x: 1, y: 4 },
          { x: 2, y: null },
        ],
      },
    ];
    const svg = multiLineChart(series, { width: 400, height: 200, label: "M" });
    expect(
      [...svg.matchAll(/class="chart-line" d="[^"]*"[^>]* stroke="([^"]+)"/g)].map((m) => m[1]),
    ).toEqual(["red", "blue"]);
    expect(svg).toContain("<desc>M. Series 1 2.000; Series 3 4.000.</desc>");
    expect(multiLineChart([series[1]!], { width: 400, height: 200, label: "M" })).toBe("");
    expect(multiLineChart([], { width: 400, height: 200 })).toBe("");
    expect(
      multiLineChart(series, { width: 400, height: 200, label: "M", description: false }),
    ).not.toContain("<desc>");
  });
});

test("without color, markers are solid currentColor, as with color: currentColor", () => {
  const h = [1, 3, 2].map((v, t) => ({ t, v }));
  const o = { width: 400, height: 200, x: "t", y: "v" } as const;
  expect(lineChart(h, o)).toBe(lineChart(h, { ...o, color: "currentColor" }));
  const s = [{ data: h.map(({ t, v }) => ({ x: t, y: v })) }];
  expect(multiLineChart(s, { width: 400, height: 200 })).toBe(
    multiLineChart([{ ...s[0]!, color: "currentColor" }], { width: 400, height: 200 }),
  );
});

test("bars: a zero rule only when the minimum finite value is below 0", () => {
  const zero = (v: (number | null)[]) => bars(v).includes("chart-zero");
  expect(zero([0, 2, 3])).toBe(false);
  expect(zero([null, 2, -0.5])).toBe(true);
  expect(zero([null, 2, 3])).toBe(false);
});

test("bad data values are gaps, never errors; extra series keys are ignored", () => {
  const d = [
    { t: 0, v: 1 },
    { t: 1, v: 2 },
    { t: 2, v: Symbol("y") as never },
    { t: Symbol("x") as never, v: 3 },
  ];
  const svg = lineChart(d, { width: 400, height: 200, x: "t", y: "v" });
  expect(svg).toContain("<circle");
  const rec = { id: 3, label: "USD", data: d.map(({ t, v }) => ({ x: t, y: v })) };
  expect(multiLineChart([rec], { width: 400, height: 200 })).toContain("chart-line");
  // sparkline and bars take no font: one passed anyway is ignored, not checked.
  const spark = sparkline([1, 2, 3]);
  expect(sparkline([1, 2, 3], { font: "x" } as never)).toBe(spark);
});

test("data is read once: one-shot iterables work", () => {
  const rowsOf = function* () {
    for (let i = 0; i < 5; i++) yield { t: i, v: i * i };
  };
  const want = lineChart([...rowsOf()], { width: 400, height: 200, x: "t", y: "v" });
  expect(lineChart(rowsOf(), { width: 400, height: 200, x: "t", y: "v" })).toBe(want);
  const vals = function* () {
    yield* [3, 1, 4, 1, 5];
  };
  expect(sparkline(vals())).toBe(sparkline([3, 1, 4, 1, 5]));
  expect(bars(vals())).toBe(bars([3, 1, 4, 1, 5]));
});

describe("errors name the preset", () => {
  const ok = { width: 400, height: 200, x: "t", y: "v" } as const;
  const data = [{ t: 0, v: 1 }];
  const cases: [string, () => unknown, RegExp][] = [
    [
      "options",
      () => lineChart(data, null as never),
      /^plotink: lineChart options must be an object$/,
    ],
    [
      "width",
      () => lineChart(data, { ...ok, width: "1" as never }),
      /lineChart width must be a number/,
    ],
    [
      "height",
      () => lineChart(data, { ...ok, height: undefined as never }),
      /lineChart height must be a number/,
    ],
    [
      "x",
      () => lineChart(data, { ...ok, x: 1 as never }),
      /lineChart x must be a field name or a function/,
    ],
    ["y", () => lineChart(data, { ...ok, y: undefined as never }), /lineChart y must be/],
    [
      "color",
      () => lineChart(data, { ...ok, color: 1 as never }),
      /lineChart color must be a string/,
    ],
    [
      "log",
      () => lineChart(data, { ...ok, log: "yes" as never }),
      /lineChart log must be a boolean/,
    ],
    [
      "label",
      () => lineChart(data, { ...ok, label: 1 as never }),
      /lineChart label must be a string/,
    ],
    [
      "description",
      () => lineChart(data, { ...ok, description: true as never }),
      /lineChart description must be a string, false or a function/,
    ],
    [
      "locale",
      () => lineChart(data, { ...ok, locale: 1 as never }),
      /lineChart locale must be a string/,
    ],
    [
      "font",
      () => lineChart(data, { ...ok, font: "x" as never }),
      /lineChart font must be an object/,
    ],
    ["className", () => lineChart(data, { ...ok, className: 1 as never }), /lineChart className/],
    ["id", () => lineChart(data, { ...ok, id: 1 as never }), /lineChart id must be a string/],
    ["data", () => lineChart(1 as never, ok), /lineChart data/],
    [
      "multi series",
      () => multiLineChart({} as never, { width: 1, height: 1 }),
      /multiLineChart series must be an array/,
    ],
    [
      "multi entry",
      () => multiLineChart([null as never], { width: 1, height: 1 }),
      /multiLineChart series\[0\] options must be an object/,
    ],
    [
      "multi data",
      () => multiLineChart([{ data: {} as never }], { width: 1, height: 1 }),
      /multiLineChart series\[0\] data must be an array/,
    ],
    [
      "multi color",
      () => multiLineChart([{ data: [], color: 1 as never }], { width: 1, height: 1 }),
      /multiLineChart series\[0\] color/,
    ],
    [
      "multi label",
      () => multiLineChart([{ data: [], label: 1 as never }], { width: 1, height: 1 }),
      /multiLineChart series\[0\] label/,
    ],
    [
      "multi suffix",
      () => multiLineChart([], { width: 1, height: 1, suffix: 1 as never }),
      /multiLineChart suffix must be a string/,
    ],
    [
      "multi options",
      () => multiLineChart([], undefined as never),
      /multiLineChart options must be an object/,
    ],
    [
      "sparkline options",
      () => sparkline([1], null as never),
      /sparkline options must be an object/,
    ],
    [
      "sparkline width",
      () => sparkline([1], { width: "2" as never }),
      /sparkline width must be a number/,
    ],
    [
      "sparkline color",
      () => sparkline([1], { color: 1 as never }),
      /sparkline color must be a string/,
    ],
    ["sparkline values", () => sparkline(1 as never), /sparkline values/],
    ["bars height", () => bars([1], { height: "2" as never }), /bars height must be a number/],
    ["bars description", () => bars([1], { description: 1 as never }), /bars description/],
    ["bars values", () => bars(null as never), /bars values/],
  ];
  // Every shared field, on each preset that takes it.
  const bad: Record<string, unknown> = {
    width: "1",
    height: "1",
    label: 1,
    description: 1,
    locale: 1,
    font: "f",
    className: 1,
    id: 1,
  };
  for (const [field, v] of Object.entries(bad)) {
    const m = { width: 1, height: 1, [field]: v };
    cases.push([
      `multi ${field}`,
      () => multiLineChart([], m as never),
      new RegExp(`^plotink: multiLineChart ${field} must be`),
    ]);
    if (field === "font") continue;
    cases.push([
      `sparkline ${field}`,
      () => sparkline([1], { [field]: v } as never),
      new RegExp(`^plotink: sparkline ${field} must be`),
    ]);
    cases.push([
      `bars ${field}`,
      () => bars([1], { [field]: v } as never),
      new RegExp(`^plotink: bars ${field} must be`),
    ]);
  }
  cases.push([
    "bars color",
    () => bars([1], { color: 1 as never }),
    /^plotink: bars color must be a string$/,
  ]);
  for (const [field, call, message] of cases)
    test(field, () => {
      expect(call).toThrow(TypeError);
      expect(call).toThrow(message);
    });
});

test("V3 and def checks with hostile strings in every string option", () => {
  const ch = String.fromCharCode;
  for (const h of ['<&">', "]]>", ch(1), ch(0xd800), ch(0xffff), "😀"]) {
    const data = [1, 3, 2, 5].map((v, t) => ({ t, v }));
    const outs = [
      lineChart(data, {
        width: 400,
        height: 200,
        x: "t",
        y: "v",
        label: h,
        className: h,
        color: h,
      }),
      lineChart(data, { width: 400, height: 200, x: "t", y: "v", label: h, description: h }),
      multiLineChart([{ data: data.map(({ t, v }) => ({ x: t, y: v })), color: h, label: h }], {
        width: 400,
        height: 200,
        label: h,
        suffix: h,
        className: h,
      }),
      sparkline([1, 3, 2], { label: h, color: h, className: h, description: h }),
      bars([1, -3, 2], { label: h, color: h, className: h }),
    ];
    for (const svg of outs) {
      assertWellFormed(svg);
      checkDefs(svg);
    }
  }
});

test("bars: one bar per value, the last emphasized at the right end; gaps do not hide a negative", () => {
  const svg = bars([3, Number.NaN, -2, 4]);
  const groups = [...svg.matchAll(/<g class="chart-bar"([^>]*)>([\s\S]*?)<\/g>/g)];
  expect(groups.length).toBe(2);
  const xs = (g: string) => [...g.matchAll(/<rect x="([^"]+)"/g)].map((m) => Number(m[1]));
  const faded = xs(groups[0]![2]!);
  const last = xs(groups[1]![2]!);
  expect(groups[0]![1]).toContain('opacity="0.35"');
  expect(faded.length).toBe(2);
  expect(last.length).toBe(1);
  // Four bands, so the last value's bar starts in the last quarter of the 120-wide frame.
  expect(last[0]!).toBeGreaterThan(90);
  expect(Math.max(...faded)).toBeLessThan(last[0]!);
  expect(svg).toContain("chart-zero");
});

test("barY refuses null options with the library's error", () => {
  expect(() => barY([1], null as never)).toThrow("plotink: barY options must be an object");
});

describe("the latest-point dot reads x as the line does", () => {
  test("a last row the line reads as missing or coerces does not throw or change the axis", () => {
    const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i));
    const size = { width: 400, height: 200 };
    const timeRows = [
      { t: day(0), v: 1 },
      { t: day(1), v: 2 },
      { t: "", v: 3 },
    ];
    expect(() => lineChart(timeRows as never, { ...size, x: "t", y: "v" })).not.toThrow();
    const numRows = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: "3" as never, y: 3 },
    ];
    expect(() => multiLineChart([{ data: numRows }], size)).not.toThrow();
    expect(() => lineChart(numRows, { ...size, x: "x", y: "y" })).not.toThrow();
    // A Date last in a number series is missing to the line; the axis stays linear.
    const mixed = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: day(3) as never, y: 3 },
    ];
    expect(lineChart(mixed, { ...size, x: "x", y: "y" })).not.toContain(">2024<");
  });

  test("generated mixed-type rows: whenever line draws, the presets draw too", () => {
    const r = rng(41);
    const kinds = [
      () => r() * 100,
      () => String(Math.round(r() * 100)),
      () => r() < 0.5,
      () => new Date(Date.UTC(2020, 0, 1 + Math.floor(r() * 900))),
      () => "",
      () => " ",
      () => null,
      () => Number.NaN,
      () => 8.64e15 + 1,
    ];
    const pick = () => kinds[Math.floor(r() * kinds.length)]!();
    for (let c = 0; c < budget(300, 20_000); c++) {
      const base =
        r() < 0.5 ? () => r() * 100 : () => new Date(Date.UTC(2020, 0, 1 + Math.floor(r() * 900)));
      const rows = Array.from({ length: 2 + Math.floor(r() * 6) }, () => ({
        x: r() < 0.7 ? base() : pick(),
        y: r() < 0.8 ? r() * 10 : pick(),
      }));
      if (!line(rows as never, { x: "x", y: "y" }).drawable) continue;
      const size = { width: 400, height: 200 };
      const where = `case ${c}: ${JSON.stringify(rows)}`;
      try {
        lineChart(rows as never, { ...size, x: "x", y: "y" });
        multiLineChart([{ data: rows as never }], size);
      } catch (e) {
        throw new Error(`${where}: ${(e as Error).message}`);
      }
    }
  });
});

test("bars draws the zero rule for every value barY draws below zero", () => {
  for (const v of [-3, "-3", -3n, " -3 "]) {
    expect(bars([5, v as never, 4])).toContain("chart-zero");
    expect(bars([5, 3, v as never])).toContain("chart-zero");
  }
  expect(bars([5, "3" as never, 4])).not.toContain("chart-zero");
});

test("multiLineChart: lines, dots and described series agree, over mixed Date and number series", () => {
  const r = rng(77);
  const xs = [
    () => new Date(Date.UTC(2024, 0, 1 + Math.floor(r() * 300))),
    () => Date.UTC(2024, 0, 1 + Math.floor(r() * 300)),
    () => 8.64e15 + (r() < 0.5 ? 0 : 1),
    () => -8.64e15 - 1,
    () => 1.7e16 * r(),
    () => r() * 100,
    () => null,
  ];
  for (let c = 0; c < budget(300, 10_000); c++) {
    const series = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, s) => ({
      label: `S${s}`,
      data: Array.from({ length: 2 + Math.floor(r() * 5) }, (_, i) => ({
        x: xs[Math.floor(r() * xs.length)]!(),
        y: i,
      })),
    }));
    const svg = multiLineChart(series as never, { width: 500, height: 240, label: "M" });
    const where = `case ${c}: ${JSON.stringify(series)}`;
    const lines = svg.match(/class="chart-line"/g)?.length ?? 0;
    const dots = svg.match(/class="chart-dot"/g)?.length ?? 0;
    const named = (svg.match(/<desc>[^<]*/)?.[0].match(/S\d/g) ?? []).length;
    expect(`${where} → ${lines} ${dots} ${named}`).toBe(`${where} → ${lines} ${lines} ${lines}`);
  }
});
