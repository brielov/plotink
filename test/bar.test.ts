import { describe, expect, test } from "bun:test";

import { areaY, barY, line, plot } from "../src/index.ts";
import type { Mark, PlotOptions } from "../src/index.ts";
import { resolve } from "../src/plot/resolve.ts";
import { checkDefs } from "./oracles/defs.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";
import { assertWellFormed } from "./oracles/xml.ts";

const size = { width: 400, height: 200 };
type Row = { k: string | number | Date | null | undefined; v: number | null };

/** Each rect as { x, y, w, h }. */
function rects(svg: string): { x: number; y: number; w: number; h: number }[] {
  return [
    ...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"\/>/g),
  ].map((m) => ({ x: +m[1]!, y: +m[2]!, w: +m[3]!, h: +m[4]! }));
}

describe("barY", () => {
  test(
    "bars property: one rect per row with a defined key and y, each at its key's band",
    () => {
      const r = rng(0xba5);
      const keys = ["a", "b", "c", "d", "e", "f"];
      for (let c = 0; c < budget(300, 30_000); c++) {
        const n = Math.floor(r() * 12);
        const rows: Row[] = Array.from({ length: n }, (_, i) => ({
          // Leading and trailing nulls, NaN, numbers in a string channel (another kind).
          k:
            i === 0 && r() < 0.3
              ? null
              : i === n - 1 && r() < 0.3
                ? undefined
                : r() < 0.05
                  ? 7
                  : keys[Math.floor(r() * 6)],
          v: r() < 0.1 ? null : r() < 0.05 ? NaN : r() * 100 - 30,
        }));
        // An empty mark beside the data takes no part (the bars preset's shape).
        const marks = [barY<Row>([], { x: "k", y: "v" }), barY(rows, { x: "k", y: "v" })];
        const svg = plot({ ...size, marks });
        const kind = rows.find((d) => d.k != null)?.k;
        const want = rows.filter(
          (d) => d.k != null && typeof d.k === typeof kind && Number.isFinite(d.v),
        );
        if (want.length === 0) {
          expect(svg).toBe("");
          continue;
        }
        assertWellFormed(svg);
        const got = rects(svg);
        expect(got.length).toBe(want.length);
        const layout = resolve({ ...size, marks })!;
        const band = layout.x.scale;
        // The domain holds every key of the right kind, whether or not its y is defined.
        const domain = [
          ...new Set(
            rows.filter((d) => d.k != null && typeof d.k === typeof kind).map((d) => d.k as string),
          ),
        ].sort();
        want.forEach((d, i) => {
          const at = new Float64Array(1);
          band.project(Float64Array.of(domain.indexOf(d.k as string)), at);
          expect(got[i]!.x).toBe(Math.round(at[0]! * 100) / 100);
          expect(got[i]!.w).toBe(band.bandwidth);
        });
      }
    },
    LONG_TIMEOUT,
  );

  test("numbers alone: y is the value, x the index; negative bars go down from 0", () => {
    const svg = plot({ ...size, marks: [barY([3, -2, 5])] });
    const r = resolve({ ...size, marks: [barY([3, -2, 5])] })!;
    expect(r.y.domain).toEqual([-2, 5]);
    const [a, b] = rects(svg);
    const zero = new Float64Array(1);
    r.y.scale.project(new Float64Array(1), zero);
    expect(a!.y + a!.h).toBeCloseTo(zero[0]!, 1);
    expect(b!.y).toBeCloseTo(zero[0]!, 1);
  });

  test("band domain: distinct keys in natural order; explicit lists keep their order and drop others", () => {
    const at = (rows: Row[], x = {}) =>
      resolve({ ...size, marks: [barY(rows, { x: "k", y: "v" })], x })!.x.labels.map((l) => l[0]);
    expect(
      at([
        { k: 10, v: 1 },
        { k: 9, v: 1 },
        { k: 10, v: 2 },
      ]),
    ).toEqual(["9", "10"]);
    expect(
      at([
        { k: "b", v: 1 },
        { k: "B", v: 1 },
        { k: "a", v: 1 },
      ]),
    ).toEqual(["B", "a", "b"]);
    expect(
      at(
        [
          { k: "a", v: 1 },
          { k: "b", v: 1 },
          { k: "z", v: 1 },
        ],
        { domain: ["b", "a"] },
      ),
    ).toEqual(["b", "a"]);
    const svg = plot({
      ...size,
      marks: [
        barY(
          [
            { k: "z", v: 1 },
            { k: "a", v: 2 },
          ],
          { x: "k", y: "v" },
        ),
      ],
      x: { domain: ["a"] },
    });
    expect(rects(svg).length).toBe(1);
    expect(
      plot({
        ...size,
        marks: [barY([{ k: "z", v: 1 }], { x: "k", y: "v" })],
        x: { domain: ["a"] },
      }),
    ).toBe("");
  });

  test("band labels: numbers through Intl in the locale, times as their time labels joined on one line", () => {
    const labels = (rows: Row[], locale?: string) =>
      resolve({ ...size, locale, marks: [barY(rows, { x: "k", y: "v" })] })!.x.labels.map(
        (l) => l[0],
      );
    expect(
      labels(
        [
          { k: 1000.5, v: 1 },
          { k: 2, v: 1 },
        ],
        "de-DE",
      ),
    ).toEqual(["2", "1.000,5"]);
    const days = [0, 1, 2].map((i) => ({ k: new Date(Date.UTC(2024, 0, 1 + i)), v: i + 1 }));
    expect(labels(days)).toEqual(["1 Jan", "2", "3"]);
    const months = [0, 1, 12].map((i) => ({ k: new Date(Date.UTC(2024, i, 1)), v: 1 }));
    expect(labels(months)).toEqual(["Jan 2024", "Feb", "Jan 2025"]);
  });

  test("band labels: every key, as Plot; on collision, thinned by the explicit-array rule", () => {
    const long = Array.from({ length: 37 }, (_, i) => ({
      k: `a long category ${String(i).padStart(3, "0")}`,
      v: i,
    }));
    // 37 long labels cannot all fit at 600: every 2nd, 3rd, 5th, 8th, then 13th band.
    expect(
      resolve({ width: 600, height: 200, marks: [barY(long, { x: "k", y: "v" })] })!.x.ticks,
    ).toEqual([0, 13, 26]);
    // Twelve short keys fit at 720: every one is labelled (Plot), not every ceil(12 / 8.3)-th.
    const months = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const m = resolve({
      width: 720,
      height: 260,
      marks: [
        barY(
          months.map((k) => ({ k, v: 1 })),
          { x: "k", y: "v" },
        ),
      ],
    })!;
    expect(m.x.ticks.length).toBe(12);
    // A numeric ticks picks every ceil(n / ticks)-th key.
    const t = resolve({
      width: 720,
      height: 260,
      x: { ticks: 4 },
      marks: [
        barY(
          months.map((k) => ({ k, v: 1 })),
          { x: "k", y: "v" },
        ),
      ],
    })!;
    expect(t.x.ticks).toEqual([0, 3, 6, 9]);
  });

  test("the §Chart kinds bars call: two marks on disjoint index keys, inner padding 0.2", () => {
    const prev = [3, 5, 2];
    const cur = [4, 6, 1];
    const o: PlotOptions = {
      ...size,
      x: { paddingInner: 0.2 },
      marks: [
        barY(
          prev.map((v, i) => ({ k: i, v })),
          { x: "k", y: "v", opacity: 0.35 },
        ),
        barY(
          cur.map((v, i) => ({ k: i + 3, v })),
          { x: "k", y: "v" },
        ),
      ],
    };
    const svg = plot(o);
    const r = resolve(o)!;
    const groups = [...svg.matchAll(/<g class="chart-bar"([^>]*)>(.*?)<\/g>/g)];
    expect(groups.length).toBe(2);
    expect(groups[0]![1]).toContain('opacity="0.35"');
    const starts = new Float64Array(6);
    r.x.scale.project(
      Float64Array.from({ length: 6 }, (_, i) => i),
      starts,
    );
    const xs = groups.flatMap((g) => rects(g[2]!).map((b) => b.x));
    expect(xs).toEqual([...starts].map((x) => Math.round(x * 100) / 100));
  });

  test("dense bands thin their labels from k = ceil(n / hint); every bar still draws", () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ k: `k${i}`, v: i }));
    const r = resolve({ ...size, marks: [barY(rows, { x: "k", y: "v" })] })!;
    expect(r.x.labels.length).toBeLessThan(100);
    expect(r.x.labels.length).toBeGreaterThan(1);
    expect(rects(plot({ ...size, marks: [barY(rows, { x: "k", y: "v" })] })).length).toBe(100);
  });

  test("log y: bars rise from the frame bottom; an explicit domain without 0 clamps the base", () => {
    const r = resolve({ ...size, marks: [barY([10, 100])], y: { type: "log" } })!;
    for (const b of rects(plot({ ...size, marks: [barY([10, 100])], y: { type: "log" } })))
      expect(b.y + b.h).toBeCloseTo(r.innerHeight, 1);
    const ih = resolve({ ...size, marks: [barY([50, 60])], y: { domain: [40, 70] } })!.innerHeight;
    for (const b of rects(plot({ ...size, marks: [barY([50, 60])], y: { domain: [40, 70] } })))
      expect(b.y + b.h).toBeCloseTo(ih, 1);
  });

  test("ticks, labels and x grid lines sit at band centres", () => {
    const o = {
      ...size,
      marks: [
        barY(
          [
            { k: "a", v: 1 },
            { k: "b", v: 2 },
          ],
          { x: "k", y: "v" },
        ),
      ],
      x: { grid: true },
    };
    const r = resolve(o)!;
    const svg = plot(o);
    const centres = rects(svg).map((b) => b.x + b.w / 2);
    const labels = [
      ...svg.matchAll(/<text class="chart-tick" x="([^"]+)" y="[^"]+" dy="0.71em">/g),
    ].map((m) => +m[1]!);
    const grid = [...svg.matchAll(/<line class="chart-grid" x1="([^"]+)" x2="\1" y1="0"/g)].map(
      (m) => +m[1]!,
    );
    expect(labels).toEqual(centres);
    expect(grid).toEqual(centres);
    expect(r.x.anchors.map((x) => Math.round(x * 100) / 100)).toEqual(centres);
  });

  test("drawable before any scale: some row has a defined key and y", () => {
    expect(
      barY(
        [
          { k: null, v: 1 },
          { k: "a", v: null },
        ],
        { x: "k", y: "v" },
      ).drawable,
    ).toBe(false);
    expect(barY([{ k: "a", v: 1 }], { x: "k", y: "v" }).drawable).toBe(true);
  });

  test("padding: Plot's 0.1 default; inner and outer apply", () => {
    const bw = (x = {}) => resolve({ ...size, marks: [barY([1, 2, 3, 4])], x })!.x.scale.bandwidth;
    expect(bw({ paddingInner: 0.5 })).toBeLessThan(bw());
    expect(bw({ padding: 0 })).toBeGreaterThan(bw());
    expect(bw({ paddingOuter: 2 })).toBeLessThan(bw());
  });

  test("paint: fill currentColor on the group; a stroke that is not none-ish drops the fill", () => {
    expect(plot({ ...size, marks: [barY([1, 2])] })).toContain(
      '<g class="chart-bar" fill="currentColor">',
    );
    expect(plot({ ...size, marks: [barY([1, 2], { stroke: "red", className: "x" })] })).toContain(
      '<g class="chart-bar x" fill="none" stroke="red" stroke-width="1">',
    );
    checkDefs(plot({ ...size, marks: [barY([1, 2], { opacity: 0.35 })] }));
  });
});

describe("D19 and errors", () => {
  const rows = [
    { k: "a", v: 1 },
    { k: "b", v: 2 },
  ];
  test("a number or time channel on a band x throws, explicit or hinted", () => {
    expect(() =>
      plot({
        ...size,
        marks: [barY(rows, { x: "k", y: "v" }), line([{ x: 1, v: 1 }], { x: "x", y: "v" })],
      }),
    ).toThrow("charts-svg: a number channel cannot use the band x scale");
    expect(() =>
      plot({ ...size, marks: [line([{ x: 1, v: 1 }], { x: "x", y: "v" })], x: { type: "band" } }),
    ).toThrow(TypeError);
    expect(() =>
      plot({
        ...size,
        marks: [
          barY(rows, { x: "k", y: "v" }),
          areaY([{ t: new Date(0), v: 1 }], { x: "t", y: "v" }),
        ],
      }),
    ).toThrow("charts-svg: a time channel cannot use the band x scale");
  });

  test("an ordinal x on a continuous scale, any ordinal y, mixed key kinds", () => {
    expect(() =>
      plot({ ...size, marks: [barY(rows, { x: "k", y: "v" })], x: { type: "linear" } }),
    ).toThrow("charts-svg: an ordinal channel cannot use the linear x scale");
    const ordinalY: Mark = {
      kind: "t",
      drawable: true,
      minRun: 1,
      channels: {
        y: {
          scale: "y",
          kind: "ordinal",
          keyKind: "string",
          codes: Uint32Array.of(0),
          keys: ["a"],
        },
      },
      render: () => "",
    };
    expect(() => plot({ ...size, marks: [ordinalY] })).toThrow(
      "charts-svg: an ordinal channel cannot use the y scale",
    );
    expect(() =>
      plot({
        ...size,
        marks: [barY(rows, { x: "k", y: "v" }), barY([{ k: 1, v: 1 }], { x: "k", y: "v" })],
      }),
    ).toThrow("charts-svg: band keys must not mix strings, numbers and Dates");
  });

  test("a channel with no defined value takes no part in kind checks", () => {
    // An empty barY (no keys) beside a line on an explicit linear x does not throw.
    expect(
      plot({
        ...size,
        x: { type: "linear" },
        marks: [
          barY<{ k: string; v: number }>([], { x: "k", y: "v" }),
          line(
            [
              { x: 1, v: 1 },
              { x: 2, v: 3 },
            ],
            { x: "x", y: "v" },
          ),
        ],
      }),
    ).toContain("chart-line");
    const svg = plot({
      ...size,
      marks: [barY(rows, { x: "k", y: "v" }), line([{ x: null, v: 1 }], { x: "x", y: "v" })],
    });
    expect(svg).toContain("chart-bar");
  });

  test("an explicit band domain names keys of the channels' kind, never mixed", () => {
    const nums = [
      { k: 1, v: 1 },
      { k: 2, v: 2 },
    ];
    const mixed = "charts-svg: band keys must not mix strings, numbers and Dates";
    const at = (domain: unknown[], data: unknown[] = nums) =>
      plot({
        ...size,
        marks: [barY(data as typeof nums, { x: "k", y: "v" })],
        x: { domain: domain as never },
      });
    expect(() => at(["a", "b"])).toThrow(mixed);
    expect(() => at([1, "a", 3])).toThrow(mixed);
    expect(() => at([new Date(0), new Date(1)])).toThrow(mixed);
    expect(() => at([1, 2], rows)).toThrow(mixed);
    expect(() => at(["a", new Date(1)], rows)).toThrow(mixed);
    expect(rects(at([2, 1])).length).toBe(2);
  });

  test("option errors", () => {
    expect(() => plot({ ...size, marks: [barY([1])], x: { paddingInner: 1.5 } })).toThrow(
      RangeError,
    );
    expect(() => plot({ ...size, marks: [barY([1])], x: { padding: -0.1 } })).toThrow(RangeError);
    expect(() => plot({ ...size, marks: [barY([1])], x: { paddingOuter: -1 } })).toThrow(
      RangeError,
    );
    expect(() => plot({ ...size, marks: [barY([1])], x: { paddingOuter: NaN } })).toThrow(
      RangeError,
    );
    expect(() => barY([1], { fillOpacity: Infinity })).toThrow(RangeError);
    expect(() =>
      plot({
        ...size,
        marks: [line([{ x: 1, v: 1 }], { x: "x", y: "v" })],
        x: { domain: ["a", "b"] },
      }),
    ).toThrow("charts-svg: x.domain must be a pair");
    expect(() => barY(3 as never)).toThrow("charts-svg: barY data must be iterable");
  });
});
