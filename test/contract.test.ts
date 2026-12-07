/**
 * The error contract (architecture §Errors): whatever a caller passes as options, plot and
 * the marks return a string or throw a `charts-svg: ` TypeError or RangeError, never a raw
 * engine error or an internal one. Hostile values per option: wrong types, nullish, NaN,
 * ±Infinity, huge finite numbers and sparse arrays (whose holes `forEach` would skip).
 */

import { expect, test } from "bun:test";

import {
  areaY,
  bars,
  barY,
  dot,
  line,
  lineChart,
  lineY,
  multiLineChart,
  plot,
  ruleX,
  ruleY,
  sans,
  sparkline,
} from "../src/index.ts";
import type { Mark } from "../src/index.ts";

/** `v` with a hole at index `at`: a slot that is absent, not undefined. */
function holed(v: readonly unknown[], at: number): unknown[] {
  const a: unknown[] = [];
  a.length = v.length + 1; // every slot a hole until written
  v.forEach((x, i) => {
    a[i < at ? i : i + 1] = x;
  });
  return a;
}
/** `v` with a leading and with a trailing hole. */
const hole = (...v: unknown[]): unknown[][] => [holed(v, 0), holed(v, v.length)];
const SCALARS: unknown[] = [
  null,
  Number.NaN,
  Infinity,
  -Infinity,
  -1,
  0,
  1e307,
  -1e307,
  "x",
  "",
  true,
  {},
  [],
  () => 1,
  Symbol("s"),
];
const ARRAYS: unknown[] = [
  ...hole(1, 2),
  ...hole("a", "b"),
  [null, 1],
  [Number.NaN, 1],
  [1e307, -1e307],
  [new Date(Number.NaN), new Date(0)],
];
const HOSTILE = [...SCALARS, ...ARRAYS];

const broken: string[] = [];

/** Runs `f`: a string result, or a prefixed TypeError/RangeError that is not internal. */
function holds(what: string, f: () => unknown): void {
  let r: unknown;
  try {
    r = f();
  } catch (e) {
    const ok =
      (e instanceof TypeError || e instanceof RangeError) &&
      e.message.startsWith("charts-svg: ") &&
      !e.message.includes("internal error");
    if (!ok) broken.push(`${what}: ${(e as Error).constructor.name} ${(e as Error).message}`);
    return;
  }
  if (typeof r !== "string" && (typeof r !== "object" || r === null)) {
    broken.push(`${what}: returned ${typeof r}`);
  }
}

/** Every broken case, one per line (deduplicated), so one run shows them all. */
function report(): void {
  const all = [...new Set(broken.splice(0))];
  expect(all.join("\n")).toBe("");
}

const rows = [
  { x: 1, y: 2 },
  { x: 2, y: 5 },
  { x: 3, y: 3 },
];
const draw = (m: Mark, o: object = {}) => plot({ width: 360, height: 200, marks: [m], ...o });

const MARK_OPTIONS = [
  "stroke",
  "fill",
  "strokeDasharray",
  "className",
  "strokeWidth",
  "strokeOpacity",
  "opacity",
  "fillOpacity",
  "curve",
  "r",
  "glow",
  "baseline",
  "fade",
];
const MARKS: [string, (o: unknown) => Mark][] = [
  ["line", (o) => line(rows, { x: "x", y: "y", ...(o as object) })],
  ["lineY", (o) => lineY([1, 2, 3], o as never)],
  ["areaY", (o) => areaY(rows, { x: "x", y: "y", ...(o as object) })],
  ["dot", (o) => dot(rows, { x: "x", y: "y", ...(o as object) })],
  ["barY", (o) => barY(rows, { x: "x", y: "y", ...(o as object) })],
  ["ruleX", (o) => ruleX([1, 2], o as never)],
  ["ruleY", (o) => ruleY([1, 2], o as never)],
];

test("every mark: hostile options objects and option values", () => {
  for (const [name, make] of MARKS) {
    for (const o of SCALARS) holds(`${name}(…, ${String(o)})`, () => draw(make(o)));
    for (const k of MARK_OPTIONS) {
      for (const v of HOSTILE) holds(`${name} ${k}: ${String(v)}`, () => draw(make({ [k]: v })));
    }
  }
  report();
});

const PLOT_OPTIONS = [
  "width",
  "height",
  "label",
  "description",
  "locale",
  "stretch",
  "className",
  "id",
  "font",
  "margin",
  "x",
  "y",
  "marks",
];
const SCALE_OPTIONS = [
  "type",
  "domain",
  "nice",
  "zero",
  "inset",
  "padding",
  "paddingInner",
  "paddingOuter",
  "ticks",
  "tickFormat",
  "axis",
  "grid",
];

test("plot: hostile top-level, font, margin and scale options", () => {
  const marks = [line(rows, { x: "x", y: "y" })];
  const bars = [barY(rows, { x: "x", y: "y" })];
  for (const v of HOSTILE) {
    for (const k of PLOT_OPTIONS)
      holds(`plot ${k}: ${String(v)}`, () =>
        plot({ width: 360, height: 200, marks, [k]: v } as never),
      );
    for (const k of ["size", "metrics"])
      holds(`font.${k}: ${String(v)}`, () =>
        plot({ width: 360, height: 200, marks, font: { [k]: v } } as never),
      );
    for (const k of ["top", "right", "bottom", "left"])
      holds(`margin.${k}: ${String(v)}`, () =>
        plot({ width: 360, height: 200, marks, margin: { [k]: v } } as never),
      );
    for (const axis of ["x", "y"]) {
      for (const k of SCALE_OPTIONS) {
        for (const m of [marks, bars])
          holds(`${axis}.${k}: ${String(v)}`, () =>
            plot({ width: 360, height: 200, marks: m, [axis]: { [k]: v } } as never),
          );
      }
    }
  }
  for (const v of SCALARS) holds(`plot(${String(v)})`, () => plot(v as never));
  report();
});

test("font.metrics: a sparse or short width table is refused", () => {
  const marks = [lineY([1, 5, 3, 8])];
  const widths = holed([...sans.widths].slice(0, 16).concat([...sans.widths].slice(17)), 16);
  expect(1 in widths && !(16 in widths) && widths.length === sans.widths.length).toBe(true);
  expect(() =>
    plot({ width: 360, height: 240, font: { metrics: { widths, fallback: 0.6 } as never }, marks }),
  ).toThrow("charts-svg: font.metrics");
});

test("sizes past what can be drawn are a RangeError, and end quickly", () => {
  const t = performance.now();
  for (const k of ["width", "height"]) {
    expect(() => plot({ width: 360, height: 200, [k]: 1e8, marks: [lineY([1, 2, 3])] })).toThrow(
      RangeError,
    );
  }
  expect(() =>
    plot({ width: 360, height: 200, x: { ticks: 1e8 }, marks: [lineY([1, 2, 3])] }),
  ).toThrow(RangeError);
  expect(() =>
    plot({ width: 360, height: 200, font: { size: 1e307 }, marks: [lineY([1, 2])] }),
  ).toThrow(RangeError);
  expect(() => dot(rows, { x: "x", y: "y", r: 1e307 })).toThrow(RangeError);
  expect(performance.now() - t).toBeLessThan(500);
  // The bounds themselves still draw.
  expect(plot({ width: 1e6, height: 200, marks: [lineY([1, 2, 3])] })).toContain("<path");
});

test("plot refuses options of the wrong kind instead of ignoring them", () => {
  const marks = [lineY([1, 5, 3, 8])];
  const kinds: Record<string, unknown[]> = {
    x: ["utc", 1, true, null, []],
    y: ["log", 1, true, null, []],
    font: [14, "sans", true, null, []],
    margin: [20, "20", true, null, []],
    locale: [5, true, null, ["de-DE"], {}],
    description: [true, 1, null, {}],
    label: [1, true, null, {}],
  };
  for (const [k, values] of Object.entries(kinds)) {
    for (const v of values) {
      expect(
        () => plot({ width: 360, height: 200, marks, [k]: v } as never),
        `${k}: ${String(v)}`,
      ).toThrow(TypeError);
    }
  }
});

test("extreme but valid combinations: a string with no NaN, or a prefixed non-internal error", () => {
  const rule = { x: [ruleX([0])], y: [ruleY([0])] };
  const cases: [string, object][] = [];
  for (const axis of ["x", "y"] as const) {
    for (const domain of [
      [-1e308, 1e308],
      [-1.7e308, 1.7e308],
      [0, 1e308],
    ]) {
      for (const ticks of [[1e308], [-1e308, 0, 1e308], 3, undefined]) {
        for (const extra of [{}, { grid: true }, { nice: true }, { tickFormat: () => "t" }]) {
          cases.push([
            `${axis} ${String(domain)} ${String(ticks)} ${JSON.stringify(extra)}`,
            { marks: rule[axis], [axis]: { domain, ticks, ...extra } },
          ]);
        }
      }
    }
  }
  for (const domain of [
    [0, 1e16],
    [-1e16, 0],
    [0, 8.64e15],
  ]) {
    for (const ticks of [[1e15, 9e15], 5, undefined]) {
      cases.push([
        `utc ${String(domain)} ${String(ticks)}`,
        { marks: [ruleX([1e15])], x: { type: "utc", domain, ticks } },
      ]);
    }
  }
  for (const [what, o] of cases) {
    holds(what, () => {
      const svg = plot({ width: 360, height: 200, ...o } as never);
      if (/NaN|Infinity/.test(svg)) broken.push(`${what}: NaN or Infinity in output`);
      return svg;
    });
  }
  report();
});

test("a number past the Date range on a utc x is missing, as an invalid Date is", () => {
  const rows = [
    { t: Date.UTC(2020, 0, 1), y: 1 },
    { t: Date.UTC(2020, 6, 1), y: 3 },
    { t: Date.UTC(2021, 0, 1), y: 2 },
  ];
  const path = (r: { t: number | Date; y: number }[], o: object) =>
    plot({ width: 560, height: 280, marks: [line(r, { x: "t", y: "y" })], ...o }).match(
      /<path[^>]*d="([^"]*)"/,
    )![1];
  for (const bad of [1.6e17, -1.6e17, 8.64e15 + 1]) {
    expect(path([...rows, { t: bad, y: 2 }], { x: { type: "utc" } })).toBe(
      path(rows, { x: { type: "utc" } }),
    );
    // Inferred utc: a Date series beside the number row.
    const dates = rows.map((d) => ({ ...d, t: new Date(d.t) }));
    expect(path([...dates, { t: bad, y: 2 }], {})).toBe(path(dates, {}));
  }
});

test("a huge width table is refused without copying it", () => {
  const widths: number[] = [];
  widths.length = 2 ** 31; // all holes: copying it would allocate gigabytes
  const t = performance.now();
  expect(() =>
    plot({
      width: 360,
      height: 200,
      font: { metrics: { widths, fallback: 0.6 } as never },
      marks: [lineY([1, 2])],
    }),
  ).toThrow("charts-svg: font.metrics");
  expect(performance.now() - t).toBeLessThan(100);
});

test("data values whose conversion throws are gaps in every mark and preset", () => {
  const T = (
    globalThis as {
      Temporal?: Record<string, { from?: unknown; fromEpochMilliseconds?: (n: number) => unknown }>;
    }
  ).Temporal;
  const hostile: unknown[] = [
    Object.create(null),
    {
      valueOf: () => {
        throw new Error("no");
      },
      toString: () => {
        throw new Error("no");
      },
    },
    {
      [Symbol.toPrimitive]: () => {
        throw new Error("no");
      },
    },
    Symbol("s"),
    1n,
  ];
  if (T?.Instant?.fromEpochMilliseconds) hostile.push(T.Instant.fromEpochMilliseconds(0));
  for (const v of hostile) {
    const rows = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: v, y: v },
      { x: 3, y: 3 },
      { x: 4, y: v },
    ];
    const what = String(typeof v === "symbol" ? "symbol" : Object.prototype.toString.call(v));
    holds(`line ${what}`, () => draw(line(rows as never, { x: "x", y: "y" })));
    holds(`areaY ${what}`, () => draw(areaY(rows as never, { x: "x", y: "y" })));
    holds(`dot ${what}`, () => draw(dot(rows as never, { x: "x", y: "y" })));
    holds(`barY ${what}`, () => draw(barY(rows as never, { x: "x", y: "y" })));
    holds(`lineY ${what}`, () => draw(lineY([1, v as never, 2, 3])));
    holds(`ruleX ${what}`, () => draw(ruleX([1, v])));
    holds(`ruleY ${what}`, () => draw(ruleY([1, v])));
    holds(`lineChart ${what}`, () =>
      lineChart(rows as never, { width: 360, height: 200, x: "x", y: "y" }),
    );
    holds(`multiLineChart ${what}`, () =>
      multiLineChart([{ data: rows as never }], { width: 360, height: 200 }),
    );
    holds(`sparkline ${what}`, () => sparkline([1, v as never, 2]));
    holds(`bars ${what}`, () => bars([1, v as never, 2]));
  }
  report();
});
