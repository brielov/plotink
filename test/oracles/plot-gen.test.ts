/**
 * Plot-level generator: random data and options must never make plot() throw, and every
 * output must be "" or a well-formed SVG with no NaN, Infinity or ∞ (I5). I9 is checked
 * independently: "" exactly when no run of two points is defined under the resolved scales.
 */
import { expect, test } from "bun:test";

import { lineY, plot } from "../../src/index.ts";
import type { PlotOptions } from "../../src/index.ts";
import { budget, domain, magnitude, rng } from "./random.ts";
import { assertWellFormed } from "./xml.ts";

const SEED = 0x9107;
const I5 = /NaN|Infinity|∞/;

function data(r: () => number): (number | null)[] {
  const shape = r();
  const n = shape < 0.05 ? 0 : shape < 0.1 ? 1 : Math.floor(r() * 60) + 2;
  if (shape >= 0.1 && shape < 0.15) return Array.from({ length: n }, () => null);
  const [lo, hi] = domain(r);
  const gaps = r() < 0.3;
  return Array.from({ length: n }, (_, i) => {
    if (gaps && i % 2 === 1) return null;
    const k = r();
    if (k < 0.05) return null;
    if (k < 0.07) return NaN;
    if (k < 0.08) return r() < 0.5 ? Infinity : -Infinity;
    if (k < 0.1) return magnitude(r);
    return lo + (hi - lo) * r();
  });
}

/** Two consecutive finite values: drawable whenever the domain is inferred from the data. */
function finiteRun(values: readonly (number | null)[]): boolean {
  for (let i = 1; i < values.length; i++) {
    if (Number.isFinite(values[i - 1]) && Number.isFinite(values[i])) return true;
  }
  return false;
}

test("random lineY plots never throw, stay well-formed and satisfy I5 and I9", () => {
  const r = rng(SEED);
  const cases = budget(500, 50_000);
  for (let c = 0; c < cases; c++) {
    const values = data(r);
    const fontSize = r() < 0.8 ? 12.5 : 8 + r() * 10;
    const minHeight = 16 + 3 * fontSize + 16;
    const options: PlotOptions = {
      width: 120 + Math.floor(r() * 1480),
      height: Math.ceil(minHeight + r() * (800 - minHeight)),
      label: r() < 0.5 ? "Series" : undefined,
      locale: r() < 0.5 ? "en-US" : "es-AR",
      font: { size: fontSize },
      x: r() < 0.2 ? { grid: true } : {},
      y: {
        nice: r() < 0.5 ? true : r() < 0.5 ? 5 : undefined,
        domain: r() < 0.2 ? domain(r) : undefined,
        zero: r() < 0.2 ? true : undefined,
      },
      marks: [lineY(values)],
    };
    const where = `seed ${SEED} case ${c}: ${JSON.stringify({ ...options, marks: values.map(String) })}`;
    let svg: string;
    try {
      svg = plot(options);
    } catch (e) {
      throw new Error(`threw at ${where}: ${String(e)}`);
    }
    if (svg !== "") {
      try {
        assertWellFormed(svg);
      } catch (e) {
        throw new Error(`malformed at ${where}: ${String(e)}`);
      }
      if (I5.test(svg)) throw new Error(`I5 at ${where}: ${svg}`);
    }
    // I9, both directions, without trusting plot's own drawability check: a non-empty
    // chart draws a line, and finite runs on an inferred domain always draw.
    if (svg !== "" && !/class="chart-line" d="M[^"]*L/.test(svg)) {
      throw new Error(`I9: frame without a line at ${where}`);
    }
    if (svg === "" && !options.y?.domain && finiteRun(values)) {
      throw new Error(`I9: "" for drawable data at ${where}`);
    }
  }
  expect(true).toBe(true);
});
