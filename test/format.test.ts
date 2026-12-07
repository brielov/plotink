import { describe, expect, test } from "bun:test";

import * as d3a from "d3-array";
import * as d3f from "d3-format";
import * as d3s from "d3-scale";

import {
  cacheSize,
  logLabels,
  dateFormat,
  linearTickFormat,
  numberLabels,
  precisionFixed,
  resolveLocale,
} from "../src/engine/format.ts";
import { ticks } from "../src/engine/linear.ts";
import { measure, mono, sans } from "../src/engine/metrics.ts";
import { timeLabels } from "../src/engine/time-format.ts";
import { line, plot } from "../src/index.ts";
import { LONG_TIMEOUT, budget, domain, rng } from "./oracles/random.ts";

describe("precisionFixed", () => {
  test(
    "equals d3-format's within Intl's range",
    () => {
      const r = rng(0xf0);
      for (let c = 0; c < budget(2_000, 100_000); c++) {
        const step = Math.pow(10, Math.floor(r() * 200) - 100) * (1 + r() * 9);
        const want = Math.min(100, d3f.precisionFixed(step));
        if (precisionFixed(step) !== want) throw new Error(`step ${step}`);
      }
      expect(precisionFixed(0.1)).toBe(1);
      expect(precisionFixed(1)).toBe(0);
      expect(precisionFixed(250)).toBe(0);
    },
    LONG_TIMEOUT,
  );
  test("is clamped to [0, 100], with NaN as 0", () => {
    expect(precisionFixed(1e-300)).toBe(100);
    expect(precisionFixed(Number.NaN)).toBe(0);
    expect(precisionFixed(Infinity)).toBe(0);
    expect(precisionFixed(0)).toBe(0);
  });
});

describe("linearTickFormat", () => {
  test(
    "V6: labels ticks exactly like d3's tickFormat(count) in en-US, U+2212 included",
    () => {
      const r = rng(0xfa);
      for (let c = 0; c < budget(500, 20_000); c++) {
        const [d0, d1] = domain(r);
        const count = 1 + Math.floor(r() * 12);
        if (d0 === d1) continue; // deviation: degenerate domains format at precision 0
        // d3-format prints fixed notation for any magnitude; Intl agrees up to 1e21.
        if (Math.abs(d0) > 1e20 || Math.abs(d1) > 1e20) continue;
        // d3-format clamps fixed precision at 20; we clamp at Intl's 100.
        if (precisionFixed(d3a.tickStep(d0, d1, count)) > 20) continue;
        const ref = d3s.scaleLinear().domain([d0, d1]).tickFormat(count);
        const ts = ticks(d0, d1, count);
        const ours = numberLabels(ts, d0, d1, count, "en-US");
        // D13's compact range, decided from d3's labels (not ours), is covered by goldens.
        const d3Labels = ts.map((t) => ref(t));
        const compact =
          Math.max(0, ...d3Labels.map((l) => l.length)) > 7 &&
          Math.max(0, ...ts.map(Math.abs)) >= 1e4;
        ts.forEach((t, i) => {
          if (compact) return; // D13's compact range is covered by goldens
          if (ours[i] !== ref(t))
            throw new Error(`[${d0}, ${d1}] ${count} tick ${t}: ${ours[i]} vs ${ref(t)}`);
        });
      }
      expect(true).toBe(true);
    },
    LONG_TIMEOUT,
  );
  test("degenerate domains format at precision 0 (deviation from d3's default of 6)", () => {
    expect(linearTickFormat(5, 5, 10, "en-US")(5)).toBe("5");
  });
  test("rounds values that are not ticks to the tick precision", () => {
    expect(linearTickFormat(0, 10, 10, "en-US")(1.2345)).toBe("1");
    expect(linearTickFormat(0, 1, 10, "en-US")(0.123)).toBe("0.1");
  });
  test("uses the locale's separators", () => {
    expect(linearTickFormat(0, 1, 10, "es-AR")(0.5)).toBe("0,5");
    expect(linearTickFormat(0, 20000, 4, "es-AR")(15000)).toBe("15.000");
  });
  test("falls back to en-US for malformed and unsupported locales", () => {
    expect(resolveLocale(undefined)).toBe("en-US");
    expect(resolveLocale("not a locale!!")).toBe("en-US");
    expect(resolveLocale("es-AR")).toBe("es-AR");
    expect(resolveLocale("qaa")).toBe("en-US");
  });
  test("keeps at most 64 cached formatters, evicting the oldest", () => {
    for (let p = 0; p < 101; p++) linearTickFormat(0, Math.pow(10, -p), 1, "en-US");
    expect(cacheSize()).toBe(64);
    const f = dateFormat("en-US", { year: "numeric" });
    expect(dateFormat("en-US", { year: "numeric" })).toBe(f);
    for (let p = 0; p < 63; p++) linearTickFormat(0, Math.pow(10, -p - 1), 1, "de-DE");
    expect(dateFormat("en-US", { year: "numeric" })).toBe(f); // the newest survives
    for (let p = 0; p < 64; p++) linearTickFormat(0, Math.pow(10, -p - 1), 1, "es-AR");
    expect(dateFormat("en-US", { year: "numeric" })).not.toBe(f); // the oldest goes
  });
});

describe("numberLabels", () => {
  const M = String.fromCharCode(0x2212);
  const NB = String.fromCharCode(0xa0);
  test("D16: negatives use U+2212 and -0 prints as 0", () => {
    expect(numberLabels([-1, -0.5, 0, 0.5], -1, 0.5, 3, "en-US")).toEqual([
      `${M}1.0`,
      `${M}0.5`,
      "0.0",
      "0.5",
    ]);
    expect(numberLabels([-0, -0], -1, 1, 2, "de-DE")).toEqual(["0", "0"]);
    expect(numberLabels([-1500], -2000, 0, 2, "es-AR")).toEqual([`${M}1.500`]);
  });
  test("D13: compact labels are exact, with the fewest fraction digits", () => {
    expect(numberLabels([5e5, 1e6, 1.5e6], 4e5, 1.6e6, 5, "en-US")).toEqual([
      "500.0K",
      "1.0M",
      "1.5M",
    ]);
    expect(numberLabels([1e6, 2e6, 3e6], 1e6, 3e6, 2, "en-US")).toEqual(["1M", "2M", "3M"]);
    expect(numberLabels([1e6, 1.5e6], 1e6, 1.5e6, 1, "es-AR")).toEqual([`1,0${NB}M`, `1,5${NB}M`]);
    expect(numberLabels([-2e7, 0, 2e7], -2e7, 2e7, 3, "en-US")).toEqual([`${M}20M`, "0", "20M"]);
    expect(numberLabels([1.2345e9, 1.2346e9], 1.2345e9, 1.2346e9, 1, "en-US")).toEqual([
      "1,234,500,000",
      "1,234,600,000",
    ]); // no d ≤ 3 is exact: fixed labels stay
  });
  test("D13: the thresholds are > 7 characters and max |tick| ≥ 1e4, digits up to 3", () => {
    // 8 characters with the minus sign: compact.
    expect(numberLabels([-100000, 0], -100000, 0, 1, "en-US")).toEqual([`${M}100K`, "0"]);
    // 7 characters: fixed.
    expect(numberLabels([0, 100000], 0, 100000, 1, "en-US")).toEqual(["0", "100,000"]);
    // Precision 1 makes "10,000.0" (8 characters) at max 1.5e4: compact.
    expect(numberLabels([10000, 15000], 0, 1, 10, "en-US")).toEqual(["10K", "15K"]);
    // Max |tick| exactly 1e4 is in the range.
    expect(numberLabels([5000, 10000], 0, 1, 10, "en-US")).toEqual(["5K", "10K"]);
    // A step far below the unit: exact at 6 digits but all equal, so fixed labels stay.
    expect(numberLabels([1e9, 1e9 + 200, 1e9 + 400], 1e9, 1e9 + 400, 2, "en-US")).toEqual([
      "1,000,000,000",
      "1,000,000,200",
      "1,000,000,400",
    ]);
    // Three fraction digits are needed and allowed.
    expect(numberLabels([1.235e6, 1.236e6], 1.235e6, 1.236e6, 1, "en-US")).toEqual([
      "1.235M",
      "1.236M",
    ]);
  });
  test("D13: wide labels below 1e4 stay fixed; es-AR thousands compact", () => {
    expect(numberLabels([-1000, -999], -1000, -999, 10, "en-US")).toEqual([
      `${M}1,000.0`,
      `${M}999.0`,
    ]);
    expect(numberLabels([5e5, 1e6, 1.5e6], 4e5, 1.6e6, 5, "es-AR")).toEqual([
      `500,0${NB}k`,
      `1,0${NB}M`,
      `1,5${NB}M`,
    ]);
  });
  test("D13: short labels and small magnitudes stay fixed", () => {
    expect(numberLabels([0, 5000, 10000], 0, 10000, 2, "en-US")).toEqual(["0", "5,000", "10,000"]);
    expect(numberLabels([0.001, 0.002], 0.001, 0.002, 1, "en-US")).toEqual(["0.001", "0.002"]);
  });
});

const NOTO = "/usr/share/fonts/noto/NotoSans-Regular.ttf";
const hasNoto = await Bun.file(NOTO).exists();

describe("metrics", () => {
  test.skipIf(!hasNoto)("sans is exactly what scripts/metrics.ts generates", async () => {
    const { generate } = await import("../scripts/metrics.ts");
    const { widths, fallback } = await generate("--helvetica", NOTO);
    expect([...sans.widths].map((w) => Math.round(w * 1000) / 1000)).toEqual(widths);
    expect(sans.fallback).toBe(fallback);
  });
  test("measure sums advances in em times size", () => {
    // Digits: max(Helvetica 0.556, Noto Sans 0.572); ".": max(0.278, 0.268).
    expect(measure("10", 10, sans)).toBeCloseTo(11.44, 5);
    expect(measure("1.5", 10, sans)).toBeCloseTo(14.22, 5);
    expect(measure("ab", 10, mono)).toBeCloseTo(12, 5);
    expect(measure(String.fromCharCode(0xa0), 10, sans)).toBeCloseTo(2.78, 5);
    // Outside 32–255: the fallback, Helvetica's minus (0.584), so U+2212 is never short.
    expect(measure("€", 10, sans)).toBeCloseTo(5.84, 5);
    expect(measure(String.fromCharCode(0x2212), 10, sans)).toBeCloseTo(5.84, 5);
    expect(measure("😀", 10, sans)).toBeCloseTo(5.84, 5);
    expect(measure("", 10, sans)).toBe(0);
  });
});

test("log labels: scientific below 1e-4 and from 1e15, compact from 1e4", () => {
  expect(logLabels([1e-5, 1e-4, 1e4, 9e14, 1e15], [true, true, true, true, true], "en-US")).toEqual(
    ["1E−5", "0.0001", "10K", "900T", "1E15"],
  );
});

test("irregular time ticks fall back to isoformat, its year signed past 9999", () => {
  expect(timeLabels([Date.UTC(9999, 5, 1, 0, 0, 0, 7), Date.UTC(10000, 0, 3, 5)], "en-US")).toEqual(
    [["9999-06-01T00:00:00.007Z"], ["+010000-01-03T05:00Z"]],
  );
});

describe("time labels in locales whose default calendar is not Gregorian", () => {
  const texts = (svg: string) =>
    [...(svg.match(/chart-axis-x[\s\S]*?<\/g>/)?.[0] ?? "").matchAll(/>([^<]+)</g)].map(
      (m) => m[1]!,
    );
  const gregory = (locale: string, o: Intl.DateTimeFormatOptions, t: number) =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC", calendar: "gregory" }).format(t);

  for (const locale of ["fa-IR", "ar-SA", "th-TH", "he-IL", "ja-JP-u-ca-japanese"]) {
    test(`${locale}: each year and month label names its tick's Gregorian year or month`, () => {
      const years = [
        { d: new Date(Date.UTC(2020, 0, 1)), v: 1 },
        { d: new Date(Date.UTC(2025, 0, 1)), v: 2 },
      ];
      const ys = texts(
        plot({ width: 800, height: 320, locale, marks: [line(years, { x: "d", y: "v" })] }),
      );
      expect(ys).toEqual(
        [2020, 2021, 2022, 2023, 2024, 2025].map((y) =>
          gregory(locale, { year: "numeric" }, Date.UTC(y, 0, 1)),
        ),
      );
      const months = [
        { d: new Date(Date.UTC(2021, 0, 1)), v: 1 },
        { d: new Date(Date.UTC(2021, 5, 1)), v: 2 },
      ];
      const ms = texts(
        plot({ width: 800, height: 320, locale, marks: [line(months, { x: "d", y: "v" })] }),
      );
      const want = [0, 1, 2, 3, 4, 5].map((m) =>
        gregory(locale, { month: "short" }, Date.UTC(2021, m, 1)),
      );
      // The first label carries the year as a second line.
      expect(ms.filter((t) => want.includes(t))).toEqual(want);
    });
  }
});

describe("time labels in locales with native digits", () => {
  const texts = (svg: string) =>
    [...(svg.match(/chart-axis-x[\s\S]*?<\/g>/)?.[0] ?? "").matchAll(/>([^<]+)</g)].map(
      (m) => m[1]!,
    );
  const t0 = Date.UTC(2024, 0, 1, 10, 30);
  // One domain per interval that labels through Intl or the padded parts: ms, s, min, h, day, month, year.
  const spans = [
    40,
    60_000,
    3_600_000,
    86_400_000,
    30 * 86_400_000,
    300 * 86_400_000,
    5 * 365 * 86_400_000,
  ];
  for (const locale of ["fa-IR", "ar-EG"]) {
    test(`${locale}: no ASCII digit in any time label`, () => {
      for (const span of spans) {
        const rows = [
          { d: new Date(t0), v: 1 },
          { d: new Date(t0 + span), v: 2 },
        ];
        const labels = texts(
          plot({ width: 720, height: 260, locale, marks: [line(rows, { x: "d", y: "v" })] }),
        );
        expect(labels.length).toBeGreaterThan(0);
        expect(`${span}: ${labels.filter((l) => /[0-9]/.test(l)).join("|")}`).toBe(`${span}: `);
      }
    });
  }
});

test("exactLabel writes each number at its fewest exact significant digits (integers too)", async () => {
  const { exactLabel } = await import("../src/engine/format.ts");
  const search = (t: number) => {
    for (let p = 1; p < 17; p++) if (+t.toPrecision(p) === t) return p;
    return 17;
  };
  const reference = (v: number) =>
    new Intl.NumberFormat("en-US", { maximumSignificantDigits: search(v) })
      .format(v)
      .replace("-", "−");
  let s = 31;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const values = [0, 1, -1, 10, 1200, -3400000, 9007199254740991, 1e15, 0.5, 1.25, -2.675, 1e-7];
  for (let i = 0; i < 20_000; i++) {
    const int = Math.round((r() - 0.5) * 10 ** (r() * 15)) * 10 ** Math.floor(r() * 3);
    values.push(int, (r() - 0.5) * 10 ** (r() * 8 - 2));
  }
  for (const v of values)
    if (exactLabel(v, "en-US") !== reference(v))
      throw new Error(`${v}: ${exactLabel(v, "en-US")} ≠ ${reference(v)}`);
});
