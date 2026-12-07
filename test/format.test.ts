import { describe, expect, test } from "bun:test";

import * as d3a from "d3-array";
import * as d3f from "d3-format";
import * as d3s from "d3-scale";

import {
  cacheSize,
  linearTickFormat,
  precisionFixed,
  resolveLocale,
} from "../src/engine/format.ts";
import { ticks } from "../src/engine/linear.ts";
import { measure, mono, sans } from "../src/engine/metrics.ts";
import { budget, domain, rng } from "./oracles/random.ts";

describe("precisionFixed", () => {
  test("equals d3-format's within Intl's range", () => {
    const r = rng(0xf0);
    for (let c = 0; c < budget(2_000, 100_000); c++) {
      const step = Math.pow(10, Math.floor(r() * 200) - 100) * (1 + r() * 9);
      const want = Math.min(100, d3f.precisionFixed(step));
      if (precisionFixed(step) !== want) throw new Error(`step ${step}`);
    }
    expect(precisionFixed(0.1)).toBe(1);
    expect(precisionFixed(1)).toBe(0);
    expect(precisionFixed(250)).toBe(0);
  });
  test("is clamped to [0, 100], with NaN as 0", () => {
    expect(precisionFixed(1e-300)).toBe(100);
    expect(precisionFixed(Number.NaN)).toBe(0);
    expect(precisionFixed(Infinity)).toBe(0);
    expect(precisionFixed(0)).toBe(0);
  });
});

describe("linearTickFormat", () => {
  test("labels ticks like d3's tickFormat(count, ',f') in en-US", () => {
    const r = rng(0xfa);
    for (let c = 0; c < budget(500, 20_000); c++) {
      const [d0, d1] = domain(r);
      const count = 1 + Math.floor(r() * 12);
      if (d0 === d1) continue; // deviation: degenerate domains format at precision 0
      // d3-format prints fixed notation for any magnitude; Intl agrees up to 1e21.
      if (Math.abs(d0) > 1e20 || Math.abs(d1) > 1e20) continue;
      // d3-format clamps fixed precision at 20; we clamp at Intl's 100.
      if (precisionFixed(d3a.tickStep(d0, d1, count)) > 20) continue;
      const ref = d3s.scaleLinear().domain([d0, d1]).tickFormat(count, ",f");
      const ours = linearTickFormat(d0, d1, count, "en-US");
      for (const t of ticks(d0, d1, count)) {
        const want = ref(t).replace("−", "-");
        if (ours(t) !== want)
          throw new Error(`[${d0}, ${d1}] ${count} tick ${t}: ${ours(t)} vs ${want}`);
      }
    }
    expect(true).toBe(true);
  });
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
    expect(linearTickFormat(0, 1, 10, "not a locale!!")(0.5)).toBe("0.5");
  });
  test("keeps at most 64 cached formatters", () => {
    for (let p = 0; p < 101; p++) linearTickFormat(0, Math.pow(10, -p), 1, "en-US");
    expect(cacheSize()).toBeLessThanOrEqual(64);
  });
});

describe("metrics", () => {
  test("measure sums advances in em times size", () => {
    expect(measure("10", 10, sans)).toBeCloseTo(11.12, 5);
    expect(measure("1.5", 10, sans)).toBeCloseTo(13.9, 5);
    expect(measure("ab", 10, mono)).toBeCloseTo(12, 5);
    expect(measure(String.fromCharCode(0xa0), 10, sans)).toBeCloseTo(2.78, 5);
    expect(measure("€", 10, sans)).toBeCloseTo(6, 5);
    expect(measure("😀", 10, sans)).toBeCloseTo(6, 5);
    expect(measure("", 10, sans)).toBe(0);
  });
});
