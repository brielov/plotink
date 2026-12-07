import { describe, expect, test } from "bun:test";

import { lineY, line, plot } from "../src/index.ts";
import type { Formatters, PlotOptions } from "../src/index.ts";

const size = { width: 400, height: 200 };
/** The Formatters plot passes to a function description. */
function formattersOf(o: Omit<PlotOptions, "description">): Formatters {
  let f: Formatters | undefined;
  plot({
    ...o,
    description: (g) => {
      f = g;
      return "";
    },
  });
  return f!;
}
const MINUS = "−";

describe("Formatters", () => {
  test("numbers at the y tick precision + 2, fixed, x and y alike", () => {
    // y ticks step 0.5 → precision 1 → 3 digits.
    const f = formattersOf({ ...size, marks: [lineY([0, 1, 2, 3])], y: { ticks: 6 } });
    expect(f.y(1.23456)).toBe("1.235");
    expect(f.x(2)).toBe("2.000");
    expect(f.y(-1)).toBe(`${MINUS}1.000`);
    // integer step 20 → precision 0 → 2 digits.
    const g = formattersOf({ ...size, marks: [lineY([0, 100])] });
    expect(g.y(37.5)).toBe("37.50");
  });

  test("compact with 3 significant digits on log y and in D13's compact range", () => {
    expect(formattersOf({ ...size, marks: [lineY([1, 1e6])], y: { type: "log" } }).y(123456)).toBe(
      "123K",
    );
    const big = formattersOf({ ...size, marks: [lineY([0, 12_345_678])] });
    expect(big.y(12_345_678)).toBe("12.3M");
    expect(big.y(-0)).toBe("0");
    expect(big.y(-1_500_000)).toBe("\u22121.5M");
    // A narrow log domain is compact too, though its labels are short.
    expect(formattersOf({ ...size, marks: [lineY([1, 100])], y: { type: "log" } }).y(12.345)).toBe(
      "12.3",
    );
    // Labels over 7 characters but max < 1e4: fixed.
    expect(formattersOf({ ...size, marks: [lineY([0, 0.00001])] }).y(0.0000052)).toBe("0.00000520");
    // max ≥ 1e4 but labels ≤ 7 characters: fixed.
    expect(formattersOf({ ...size, marks: [lineY([0, 50_000])] }).y(12_345)).toBe("12,345.00");
  });

  test("dates in dateStyle medium, UTC, in the locale", () => {
    const days = [0, 1].map((i) => ({ t: new Date(Date.UTC(2024, 2, 9 + i, 23, 30)), v: i }));
    const f = formattersOf({ ...size, marks: [line(days, { x: "t", y: "v" })] });
    expect(f.x(new Date(Date.UTC(2024, 2, 9, 23, 30)))).toBe("Mar 9, 2024");
    const es = formattersOf({ ...size, locale: "es-AR", marks: [line(days, { x: "t", y: "v" })] });
    expect(es.x(new Date(Date.UTC(2024, 2, 9)))).toBe(
      new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(
        Date.UTC(2024, 2, 9),
      ),
    );
    expect(es.y(1.5)).toContain(",");
  });

  test("a missing value prints empty", () => {
    const f = formattersOf({ ...size, marks: [lineY([0, 1])] });
    for (const v of [NaN, Infinity, null, undefined]) expect(f.y(v as never)).toBe("");
    expect(f.x(new Date(NaN))).toBe("");
  });
});

describe("function description", () => {
  test("its String() result goes into <desc>, escaped; empty writes none", () => {
    const svg = plot({ ...size, marks: [lineY([1, 2])], description: (f) => `a < ${f.y(2)} & b` });
    expect(svg).toContain("<desc>a &lt; 2.000 &amp; b</desc>");
    expect(plot({ ...size, marks: [lineY([1, 2])], description: () => "" })).not.toContain(
      "<desc>",
    );
    expect(plot({ ...size, marks: [lineY([1, 2])], description: (() => 42) as never })).toContain(
      "<desc>42</desc>",
    );
    expect(() => plot({ ...size, marks: [lineY([1, 2])], description: 3 as never })).toThrow(
      "charts-svg: description must be a string, false or a function",
    );
  });

  test("it is not called when nothing draws", () => {
    let called = false;
    expect(plot({ ...size, marks: [lineY([])], description: () => ((called = true), "x") })).toBe(
      "",
    );
    expect(called).toBe(false);
  });
});
