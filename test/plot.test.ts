import { describe, expect, test } from "bun:test";

import { measure, sans } from "../src/engine/metrics.ts";
import { areaY, barY, dot, line, lineY, plot, ruleX, ruleY } from "../src/index.ts";
import type { Mark, PlotOptions } from "../src/index.ts";
import { resolve } from "../src/plot/resolve.ts";
import { assertWellFormed, parseXml } from "./oracles/xml.ts";

const I5 = /NaN|Infinity|∞/;
const series = Array.from({ length: 365 }, (_, i) => 1000 + 200 * Math.sin(i / 30) + i);
const goal: PlotOptions = { width: 720, height: 260, label: "Sell price", marks: [lineY(series)] };

function check(svg: string): string {
  assertWellFormed(svg);
  expect(svg).not.toMatch(I5);
  return svg;
}

async function golden(name: string, svg: string): Promise<void> {
  const file = Bun.file(`${import.meta.dir}/fixtures/${name}.svg`);
  if (process.env.UPDATE_GOLDEN === "1") {
    await Bun.write(file, svg);
    return;
  }
  if (!(await file.exists()))
    throw new Error(`missing golden ${name}; run UPDATE_GOLDEN=1 bun test`);
  expect(svg).toBe(await file.text());
}

describe("plot output", () => {
  test("the milestone's goal chart matches its golden", async () => {
    await golden("goal", check(plot(goal)));
  });

  test("structure follows the output contract", () => {
    const nodes = parseXml(plot(goal));
    const root = nodes[0]!;
    expect(root.name).toBe("svg");
    expect(root.attributes).toEqual({
      viewBox: "0 0 720 260",
      class: "chart",
      role: "img",
      "aria-label": "Sell price",
    });
    const names = nodes.slice(2).map((n) => n.attributes.class ?? n.name);
    const firstAxis = names.indexOf("chart-axis chart-axis-y");
    expect(names[0]).toBe("g");
    expect(names.slice(1, firstAxis).every((n) => n === "chart-grid")).toBe(true);
    expect(names.indexOf("chart-axis chart-axis-x")).toBeGreaterThan(firstAxis);
    expect(names.at(-1)).toBe("chart-line");
    // A labelled chart without `description` gets the default one (M5); no defs here.
    expect(nodes[1]!.name).toBe("desc");
    expect(nodes.filter((n) => n.name === "desc").length).toBe(1);
    expect(nodes.some((n) => n.name === "defs")).toBe(false);
  });

  test("label, description and className are escaped; empty label is hidden", () => {
    const hostile = 'a<b>&"c\r\n\t' + String.fromCharCode(1, 0xffff);
    const svg = check(plot({ ...goal, label: hostile, description: hostile, className: hostile }));
    const [root, desc] = parseXml(svg);
    const clean = 'a<b>&"c\r\n\t' + String.fromCharCode(0xfffd, 0xfffd);
    expect(root!.attributes["aria-label"]).toBe(clean);
    expect(root!.attributes.class).toBe(`chart ${clean}`);
    expect(desc).toEqual({ name: "desc", attributes: {}, text: clean });
    for (const label of [undefined, ""]) {
      const r = parseXml(plot({ ...goal, label }))[0]!;
      expect(r.attributes["aria-hidden"]).toBe("true");
      expect(r.attributes.role).toBeUndefined();
    }
    expect(plot({ ...goal, description: false })).not.toContain("<desc>");
  });

  test("zero rule iff the y grid is on and the domain strictly contains 0", () => {
    expect(plot({ ...goal, marks: [lineY([-1, 2])] })).toContain('class="chart-zero"');
    expect(plot({ ...goal, marks: [lineY([0, 2])] })).not.toContain('class="chart-zero"');
    expect(plot({ ...goal, marks: [lineY([-1, 2])], y: { grid: false } })).not.toContain(
      "chart-zero",
    );
  });

  test("x grid is off by default and vertical when on", () => {
    expect(plot(goal)).not.toMatch(/class="chart-grid" x1="[^0]/);
    const svg = plot({ ...goal, x: { grid: true } });
    expect(svg).toMatch(/<line class="chart-grid" x1="91.2" x2="91.2" y1="0" y2="217.5"/);
  });

  test("axis: false omits the labels and their margin", () => {
    const r = resolve({ ...goal, x: { axis: false }, y: { axis: false } })!;
    expect(r.margin).toEqual({ top: 16, right: 16, bottom: 0, left: 0 });
    const svg = plot({ ...goal, x: { axis: false }, y: { axis: false } });
    expect(svg).not.toContain("chart-axis");
    expect(svg).toContain("chart-grid");
  });

  test("tickFormat receives value, index and default label", () => {
    const calls: unknown[] = [];
    const svg = plot({
      ...goal,
      marks: [lineY([0, 10])],
      y: { ticks: 2, tickFormat: (v, i, d) => (calls.push([v, i, d]), `<${d}>`) },
    });
    expect(calls).toEqual([
      [0, 0, "0"],
      [5, 1, "5"],
      [10, 2, "10"],
    ]);
    expect(svg).toContain(">&lt;5&gt;</text>");
  });

  test("locale and font size reach the labels", () => {
    const svg = plot({ ...goal, locale: "es-AR", font: { size: 10 } });
    expect(svg).toContain(">1.100</text>");
    expect(svg).toContain('font-size="10"');
    expect(plot({ ...goal, locale: "not a locale!!" })).toBe(plot(goal));
  });
});

describe("layout", () => {
  test("the y gutter fits the widest label", () => {
    const r = resolve(goal)!;
    const widest = Math.max(...r.y.labels.map((l) => measure(l[0]!, 12.5, sans)));
    expect(r.margin.left).toBe(widest + 8);
    expect(r.margin.bottom).toBe(12.5 + 14);
    expect(r.innerWidth).toBe(720 - r.margin.left - 16);
  });

  test("margin values are floors", () => {
    const r = resolve({ ...goal, margin: { left: 100, bottom: 50, top: 0, right: 0 } })!;
    // Top keeps F/2 while the y axis is on, so the top label stays inside (M2 layout).
    expect(r.margin).toEqual({ top: 6.25, right: 0, bottom: 50, left: 100 });
    const off = resolve({ ...goal, y: { axis: false }, margin: { top: 0 } })!;
    expect(off.margin.top).toBe(0);
  });

  test("labels wider than 40% of the width are dropped, not thrown", () => {
    const r = resolve({ width: 120, height: 200, marks: [lineY([0, 1e60])] })!;
    expect(r.y.labels).toEqual([]);
    expect(r.margin.left).toBe(0);
    const kept = resolve({
      width: 120,
      height: 200,
      margin: { left: 100 },
      marks: [lineY([0, 1e9])],
    })!;
    expect(kept.margin.left).toBe(100);
    expect(kept.y.labels.length).toBeGreaterThan(0);
  });

  test("ticks use Plot's hints: innerHeight / 35 and innerWidth / 80", () => {
    const r = resolve(goal)!;
    expect(r.y.ticks).toEqual([1000, 1100, 1200, 1300, 1400]);
    expect(r.x.ticks[1]).toBe(50);
  });
});

describe("degenerate data never throws", () => {
  const cases: Record<string, (number | null)[]> = {
    "span overflows to Infinity": [-1e308, 1e308],
    "nice overflows": [-1.7e308, 1.7e308],
    "tiny span": [0, 1e-300],
    "huge labels": [0, 1e60],
    constant: [5, 5, 5],
    "lone points": [1, null, 2, null, 3],
  };
  for (const [name, values] of Object.entries(cases)) {
    test(name, () => {
      for (const nice of [false, true]) {
        const svg = plot({ width: 300, height: 120, y: { nice }, marks: [lineY(values)] });
        if (svg !== "") check(svg);
      }
    });
  }

  test("tick values that are not finite are dropped", () => {
    expect(
      resolve({ width: 300, height: 120, marks: [lineY([-1e308, 0, 1, 1e308])] })!.y.ticks,
    ).toEqual([]);
  });

  test("nice keeps an overflowing domain unchanged", () => {
    const r = resolve({
      width: 300,
      height: 120,
      y: { nice: true },
      marks: [lineY([-1.7e308, 0, 1, 1.7e308])],
    });
    expect(r?.y.domain).toEqual([-1.7e308, 1.7e308]);
  });
});

describe("I9: empty output", () => {
  test('"" when nothing is drawable', () => {
    for (const marks of [
      [],
      [lineY([])],
      [lineY([1])],
      [lineY([1, null, 2])],
      [lineY([null, null])],
    ]) {
      expect(plot({ width: 300, height: 120, marks })).toBe("");
    }
    expect(
      plot({ width: 300, height: 120, y: { domain: [0, 1e-9] }, marks: [lineY([1, 2])] }),
    ).toBe("");
  });

  test("a mark with no defined value on a scale does not hide a drawable rule", () => {
    const size = { width: 300, height: 120 };
    const cases = [
      [ruleY([0]), dot([{ x: null, y: 1 }], { x: "x", y: "y" })],
      [ruleY([1, 2]), ruleX([])],
      [ruleY([1, 2]), ruleX([null, Number.NaN])],
      [ruleX([3]), lineY([null, null])],
    ];
    for (const marks of cases) expect(plot({ ...size, marks })).toContain('class="chart-rule"');
    // Alone, those marks still draw nothing.
    expect(plot({ ...size, marks: [ruleX([null])] })).toBe("");
  });

  test('"" wins over the inner-size error on empty data', () => {
    expect(plot({ width: 10, height: 10, marks: [lineY([])] })).toBe("");
    expect(plot({ width: 10, height: 10, marks: [] })).toBe("");
    expect(() => plot({ width: 10, height: 10, marks: [lineY([1, 2])] })).toThrow(RangeError);
  });
});

describe("I1: determinism", () => {
  test("A, then B with another locale and font size, then A again are byte-identical", () => {
    const a = plot(goal);
    plot({ ...goal, locale: "es-AR", font: { size: 9 } });
    expect(plot(goal)).toBe(a);
  });
});

describe("log scale", () => {
  const growth = Array.from({ length: 50 }, (_, i) => 3 * 1.2 ** i);
  const log = (o: Partial<PlotOptions> = {}) =>
    plot({ width: 400, height: 300, marks: [lineY(growth)], y: { type: "log" }, ...o });

  test("renders labelled decades; unlabelled ticks keep their grid line but write no text", () => {
    const svg = check(log());
    const texts = [...svg.matchAll(/<text class="chart-tick"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts).not.toContain("");
    const r = resolve({ width: 400, height: 300, marks: [lineY(growth)], y: { type: "log" } })!;
    expect(r.y.labels.some((l) => l[0] === "")).toBe(true);
    expect(svg.match(/class="chart-grid"/g)?.length).toBe(r.y.ticks.length);
  });

  test("data ≤ 0 is missing, and all-missing data draws nothing", () => {
    const svg = check(
      plot({ width: 400, height: 300, marks: [lineY([0, -1, 10, 100])], y: { type: "log" } }),
    );
    expect(svg).toMatch(/<path class="chart-line"/);
    expect(plot({ width: 400, height: 300, marks: [lineY([0, -1, -5])], y: { type: "log" } })).toBe(
      "",
    );
  });

  test("tickFormat is called only for labelled ticks, with the index over all ticks", () => {
    const seen: [number, string][] = [];
    log({ y: { type: "log", tickFormat: (_v, i, d) => (seen.push([i, d]), `${d}%`) } });
    const r = resolve({ width: 400, height: 300, marks: [lineY(growth)], y: { type: "log" } })!;
    const want = r.y.labels.flatMap((l, i) =>
      l[0] === "" ? [] : [[i, l[0]!] as [number, string]],
    );
    expect(seen).toEqual(want);
  });

  test('a label is missing only when all its lines are ""', () => {
    const days = Array.from({ length: 40 }, (_, i) => ({
      t: new Date(Date.UTC(2024, 0, 1 + i * 10)),
      v: i,
    }));
    const svg = check(
      plot({
        width: 720,
        height: 260,
        marks: [line(days, { x: "t", y: "v" })],
        x: { tickFormat: (_v, i) => (i % 2 ? "\nsecond" : "") },
      }),
    );
    expect(svg).toContain(">second</tspan>");
    expect(svg).not.toMatch(/<text class="chart-tick"[^>]*><\/text>/);
  });

  test("nice extends to whole decades", () => {
    const r = resolve({
      width: 400,
      height: 300,
      marks: [lineY([3, 450])],
      y: { type: "log", nice: true },
    })!;
    expect(r.y.domain).toEqual([1, 1000]);
  });

  test("errors: a domain bound ≤ 0, zero, and a time channel", () => {
    expect(() => log({ y: { type: "log", domain: [0, 10] } })).toThrow(
      "charts-svg: y.domain of a log scale must be numbers > 0",
    );
    expect(() => log({ y: { type: "log", domain: [-10, -1] } })).toThrow(RangeError);
    expect(() =>
      log({ x: { type: "log", domain: [new Date(1), new Date(2)] }, y: { type: "log" } }),
    ).toThrow(TypeError);
    expect(() => log({ y: { type: "log", zero: true } })).toThrow(
      "charts-svg: y.zero cannot apply to a log scale",
    );
    const dates = [
      { t: new Date(0), v: 1 },
      { t: new Date(1e10), v: 2 },
    ];
    expect(() =>
      plot({
        width: 400,
        height: 300,
        marks: [line(dates, { x: "t", y: "v" })],
        x: { type: "log" },
      }),
    ).toThrow("charts-svg: a time channel cannot use the log x scale");
  });
});

describe("option coverage", () => {
  const unsupported: [string, Partial<PlotOptions>][] = [
    ["a utc y scale", { y: { type: "utc" } }],
    ["a Date y domain", { y: { domain: [new Date(0), new Date(1)] } }],
  ];
  for (const [name, o] of unsupported) {
    test(`${name} throws "not supported yet"`, () => {
      expect(() => plot({ ...goal, ...o })).toThrow(/^charts-svg: .*not supported yet$/);
    });
  }

  const invalid: [string, Partial<PlotOptions>][] = [
    ["width NaN", { width: NaN }],
    ["width 0", { width: 0 }],
    ["height -1", { height: -1 }],
    ["font.size 0", { font: { size: 0 } }],
    ["font.size NaN", { font: { size: NaN } }],
    ["margin.left -1", { margin: { left: -1 } }],
    ["margin.top NaN", { margin: { top: NaN } }],
    ["margins leave no plot", { margin: { left: 400, right: 400 } }],
    ["domain not finite", { y: { domain: [0, Infinity] } }],
    ["domain of dates", { y: { domain: [new Date(0), new Date(1)] } }],
    ["domain of three", { y: { domain: [0, 1, 2] } }],
    ["invalid id", { id: "1abc" }],
    ["label not a string", { label: 5 as never }],
    ["className not a string", { className: {} as never }],
    ["description of a number", { description: 5 as never }],
    ["marks not an array", { marks: {} as never }],
    ["a mark that is not one", { marks: [{}] as never }],
    ["ticks Infinity", { y: { ticks: Infinity } }],
    ["x.ticks -Infinity", { x: { ticks: -Infinity } }],
  ];
  for (const [name, o] of invalid) {
    test(`${name} is a programmer error`, () => {
      expect(() => plot({ ...goal, ...o })).toThrow(/^charts-svg: /);
    });
  }

  test("missing options are a programmer error", () => {
    expect(() => plot(undefined as never)).toThrow(/^charts-svg: plot options must be an object$/);
  });

  test("bad numbers are RangeErrors; wrong kinds are TypeErrors", () => {
    expect(() => plot({ ...goal, y: { ticks: Infinity } })).toThrow(RangeError);
    expect(() => plot({ ...goal, margin: { left: -1 } })).toThrow(RangeError);
    expect(() => plot({ ...goal, width: 0 })).toThrow(RangeError);
    expect(() => plot({ ...goal, y: { domain: [new Date(0), new Date(1)] } })).toThrow(TypeError);
    expect(() => plot({ ...goal, id: "1" })).toThrow(TypeError);
    expect(() => plot({ ...goal, y: { ticks: "5" as never } })).toThrow(TypeError);
    expect(() => lineY([1, 2], { strokeWidth: "2" as never })).toThrow(TypeError);
  });

  test("explicit domain, nice and zero apply", () => {
    expect(resolve({ ...goal, y: { domain: [0, 3000] } })!.y.domain).toEqual([0, 3000]);
    expect(resolve({ ...goal, y: { nice: true } })!.y.domain).toEqual([900, 1450]);
    expect(resolve({ ...goal, y: { zero: true } })!.y.domain[0]).toBe(0);
    // Plot: zero applies to explicit domains too and keeps their direction.
    expect(resolve({ ...goal, y: { domain: [5, 10], zero: true } })!.y.domain).toEqual([0, 10]);
    expect(resolve({ ...goal, y: { domain: [10, 5], zero: true } })!.y.domain).toEqual([10, 0]);
    expect(
      resolve({ ...goal, marks: [lineY([-3, -2])], y: { domain: [-10, -5], zero: true } })!.y
        .domain,
    ).toEqual([-10, 0]);
    expect(resolve({ ...goal, y: { domain: [-5, 10], zero: true } })!.y.domain).toEqual([-5, 10]);
    // Plot's orderof(domain) || 1: a degenerate domain counts as ascending.
    expect(resolve({ ...goal, marks: [lineY([5, 5, 5])], y: { zero: true } })!.y.domain).toEqual([
      0, 5,
    ]);
    expect(resolve({ ...goal, y: { domain: [5, 5], zero: true } })!.y.domain).toEqual([0, 5]);
    expect(resolve({ ...goal, marks: [lineY([-5, -5])], y: { zero: true } })!.y.domain).toEqual([
      -5, 0,
    ]);
    expect(resolve({ ...goal, marks: [lineY([0, 87])], y: { nice: 2 } })!.y.domain).toEqual([
      0, 100,
    ]);
    const baseline: Mark = {
      kind: "test",
      drawable: true,
      minRun: 1,
      channels: {
        y: { scale: "y", kind: "number", values: new Float64Array([5, 9]), baseline: "zero" },
      },
      render: () => "",
    };
    expect(resolve({ ...goal, marks: [lineY(series), baseline] })!.y.domain[0]).toBe(0);
    expect(
      resolve({ ...goal, marks: [lineY(series), baseline], y: { zero: false } })!.y.domain[0],
    ).toBe(0); // Plot's stack: the baseline's 0 is data, so zero: false keeps it
    const empty: Mark = {
      ...baseline,
      channels: {
        y: { scale: "y", kind: "number", values: new Float64Array([NaN]), baseline: "zero" },
      },
    };
    expect(resolve({ ...goal, marks: [lineY(series), empty] })!.y.domain[0]).toBe(0);
    expect(resolve({ ...goal, marks: [lineY([0, 87])], y: { nice: true } })!.y.domain).toEqual([
      0, 90,
    ]);
  });

  test("font.metrics changes the measured gutter", () => {
    const wide = { widths: new Float32Array(224).fill(1), fallback: 1 };
    expect(resolve({ ...goal, font: { metrics: wide } })!.margin.left).toBe(5 * 12.5 + 8);
  });
});

describe("defs", () => {
  const withDef = (fill: string): Mark => ({
    kind: "test",
    drawable: true,
    minRun: 1,
    channels: {},
    render: (ctx) => {
      const a = ctx.def("mask", { "mask-type": "alpha" }, "<rect/>");
      const b = ctx.def("mask", { x: 1 }, "");
      return `<rect fill="${fill}" mask="url(#${a})" clip="${b}"/>`;
    },
  });

  test("ids are a hash of the whole SVG, stable and prefixed", () => {
    const one = plot({ ...goal, marks: [lineY(series), withDef("a")] });
    check(one);
    const ids = [...one.matchAll(/id="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^c[0-9a-z]+-0$/);
    expect(ids[1]).toBe(ids[0]!.replace(/-0$/, "-1"));
    expect(one).toContain(`mask="url(#${ids[0]})"`);
    expect(one).toContain("<defs><mask");
    expect(plot({ ...goal, marks: [lineY(series), withDef("a")] })).toBe(one);
    const other = plot({ ...goal, marks: [lineY(series), withDef("b")] });
    expect(other.match(/id="([^"]+)"/)![1]).not.toBe(ids[0]);
    const custom = plot({ ...goal, id: "spark", marks: [lineY(series), withDef("a")] });
    expect(custom).toMatch(/id="spark[0-9a-z]+-0"/);
    expect(one).not.toContain(String.fromCharCode(0xffff));
  });
});

describe("axes off (CP6 review)", () => {
  const ys = Array.from({ length: 50 }, (_, i) => Math.sin(i / 5));
  test("an axis-free sparkline only needs room for itself", () => {
    const r = resolve({
      width: 100,
      height: 20,
      x: { axis: false },
      y: { axis: false },
      marks: [lineY(ys)],
    })!;
    expect(r.margin.bottom).toBe(0);
    expect(r.innerHeight).toBe(4);
  });
  test("a grid without its axis keeps the hinted ticks", () => {
    const r = resolve({
      width: 800,
      height: 300,
      x: { axis: false, grid: true },
      marks: [lineY(ys)],
    })!;
    expect(r.x.ticks).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45]);
    const big = resolve({
      width: 800,
      height: 300,
      font: { size: 30 },
      y: { axis: false },
      marks: [lineY(ys)],
    })!;
    const hinted = resolve({ width: 800, height: 300, font: { size: 30 }, marks: [lineY(ys)] })!;
    expect(big.y.ticks.length).toBeGreaterThan(hinted.y.ticks.length);
  });
});

test("boolean options and tickFormat are checked (M3 acceptance F1, R1)", () => {
  const at = (o: object) => () =>
    plot({ width: 300, height: 150, marks: [lineY([1, 2, 3])], ...o } as never);
  const msg = (name: string) => `charts-svg: ${name} must be a boolean`;
  expect(at({ stretch: "yes" })).toThrow(msg("stretch"));
  expect(at({ y: { grid: "no" } })).toThrow(msg("y.grid"));
  expect(at({ x: { axis: 0 } })).toThrow(msg("x.axis"));
  expect(at({ y: { zero: "true" } })).toThrow(msg("y.zero"));
  expect(at({ y: { nice: "yes" } })).toThrow(msg("y.nice"));
  expect(at({ y: { tickFormat: "%d" } })).toThrow("charts-svg: y.tickFormat must be a function");
  // Checked even when the axis is off: options never depend on what draws.
  expect(at({ x: { axis: false, tickFormat: 3 } })).toThrow(
    "charts-svg: x.tickFormat must be a function",
  );
  expect(() => areaY([1, 2], { fade: "yes" } as never)).toThrow(msg("fade"));
  expect(() => dot([1, 2], { glow: 1 } as never)).toThrow(msg("glow"));
  // Valid forms still pass.
  expect(
    at({ stretch: false, y: { grid: false, nice: 5, zero: true }, x: { axis: false } })(),
  ).toContain("<svg");
});

test("a tickFormat returning null or undefined draws no label text (acceptance R4)", () => {
  const svg = plot({
    width: 300,
    height: 150,
    y: { tickFormat: () => undefined as never },
    marks: [lineY([1, 2, 3])],
  });
  expect(svg).not.toContain("undefined");
});

test("a zero line only where the y domain straddles 0, not where it ends there", () => {
  const zero = (ys: number[]) =>
    plot({ width: 200, height: 100, marks: [lineY(ys)] }).includes("chart-zero");
  expect(zero([-5, -1, 0])).toBe(false);
  expect(zero([0, 1, 5])).toBe(false);
  expect(zero([-5, -1, 1])).toBe(true);
});

test("a stroke width of 0 is kept, not read as unset", () => {
  const rows = [
    { x: 1, y: 1 },
    { x: 2, y: 3 },
  ];
  const svg = (m: Mark) => plot({ width: 200, height: 100, marks: [m] });
  expect(svg(line(rows, { x: "x", y: "y", strokeWidth: 0 }))).toMatch(
    /class="chart-line"[^>]* stroke-width="0"/,
  );
  expect(svg(areaY([1, 3, 2], { stroke: "red", strokeWidth: 0 }))).toMatch(
    /class="chart-area"[^>]* stroke-width="0"/,
  );
});

test("I9 metamorphic: adding a mark with no defined value never changes the output", () => {
  const size = { width: 400, height: 200 };
  const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i));
  const bases: Mark[][] = [
    [
      line(
        [
          { x: 1e16, y: 1 },
          { x: 2e16, y: 2 },
          { x: 3e16, y: 3 },
        ],
        { x: "x", y: "y" },
      ),
    ],
    [
      line(
        [
          { x: day(0), y: 1 },
          { x: day(5), y: 3 },
        ],
        { x: "x", y: "y" },
      ),
    ],
    [lineY([3, 1, 4, 1, 5])],
    [
      areaY(
        [
          { x: 1, y: 2 },
          { x: 2, y: -1 },
        ],
        { x: "x", y: "y" },
      ),
    ],
    [ruleY([0, 2])],
  ];
  const inert = (): Mark[] => [
    ruleX([null]),
    ruleX([new Date(Number.NaN)]),
    ruleY([Number.NaN]),
    dot([{ x: null, y: null }], { x: "x", y: "y" }),
    dot([{ x: new Date(Number.NaN), y: 2 }], { x: "x", y: "y" }),
    line([{ x: new Date(Number.NaN), y: 1 }], { x: "x", y: "y" }),
  ];
  for (const marks of bases) {
    const want = plot({ ...size, marks });
    expect(want).not.toBe("");
    for (const extra of inert()) expect(plot({ ...size, marks: [...marks, extra] })).toBe(want);
  }
});

test("an axis thinned from thousands of keys or explicit ticks keeps labels when a few fit", () => {
  const size = { width: 720, height: 260 };
  for (const n of [500, 3_000, 10_000]) {
    const rows = Array.from({ length: n }, (_, i) => ({
      d: new Date(Date.UTC(2000, 0, 1 + i)),
      k: `k${i}`,
      v: 1 + (i % 7),
    }));
    const axis = (svg: string) =>
      (svg.match(/chart-axis-x[\s\S]*?<\/g>/)?.[0].match(/<text/g) ?? []).length;
    for (const svg of [
      plot({ ...size, marks: [barY(rows, { x: "d", y: "v" })] }),
      plot({ ...size, marks: [barY(rows, { x: "k", y: "v" })] }),
      plot({
        ...size,
        x: { ticks: rows.map((r) => r.d) },
        marks: [line(rows, { x: "d", y: "v" })],
      }),
    ]) {
      expect(axis(svg)).toBeGreaterThanOrEqual(2);
    }
  }
});

test("drawability finds a run that spans the projection's chunks, and only a real run", () => {
  const size = { width: 400, height: 200 };
  for (const at of [0, 254, 255, 256, 510, 598]) {
    const v: (number | null)[] = Array.from({ length: 600 }, () => null);
    v[at] = 1;
    v[at + 1] = 2;
    expect(plot({ ...size, marks: [lineY(v)] }), `run at ${at}`).toContain("<path");
    // Alternating points never make a run of two.
    const lone = Array.from({ length: 600 }, (_, i) => (i % 2 === 0 ? 1 : null));
    expect(plot({ ...size, marks: [lineY(lone)] })).toBe("");
  }
});

test("skipping hopeless thinning rounds draws what formatting every round draws", async () => {
  const { budget, rng } = await import("./oracles/random.ts");
  const r = rng(2027);
  // `tickFormat` returning the default label writes the same text but turns the skip off.
  const same = (_v: unknown, _i: number, d: string) => d;
  let axes = 0;
  for (let c = 0; c < budget(60, 1500); c++) {
    const n = 2 + Math.floor(r() ** 2 * 2500);
    const step = [864e5, 3600e3, 30 * 864e5][Math.floor(r() * 3)]!;
    const rows = Array.from({ length: n }, (_, i) => ({
      d: new Date(Date.UTC(2000, 0, 1) + i * step),
      i: i * 7,
      v: 1 + (i % 7),
    }));
    const base = {
      width: 120 + Math.floor(r() * 1000),
      height: 200,
      ...(r() < 0.4 ? { font: { size: 6 + r() * 20 } } : {}),
    };
    const kind = Math.floor(r() * 3);
    const x = kind === 2 ? { ticks: rows.map((q) => q.i) } : {};
    const marks =
      kind === 0
        ? [barY(rows, { x: "d", y: "v" })]
        : kind === 1
          ? [barY(rows, { x: "i", y: "v" })]
          : [line(rows, { x: "i", y: "v" })];
    const want = plot({ ...base, x: { ...x, tickFormat: same }, marks });
    if (want.includes("chart-axis-x")) axes++;
    expect(plot({ ...base, x, marks }), `case ${c}: n ${n}`).toBe(want);
  }
  expect(axes).toBeGreaterThan(0);
});

test("an untyped y with a time channel drops values past the Date range (current rule; D1 is open)", () => {
  const r = resolve({
    width: 400,
    height: 200,
    marks: [lineY([0, 5, 1e16]), ruleY([new Date(0)])],
  })!;
  expect(Math.max(...r.y.domain)).toBeLessThan(1e16);
  const alone = resolve({ width: 400, height: 200, marks: [lineY([0, 5, 1e16])] })!;
  expect(Math.max(...alone.y.domain)).toBeGreaterThanOrEqual(1e16);
});
