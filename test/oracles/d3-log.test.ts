/**
 * V1 log: projection, ticks, nice and tickFormat's label selection equal d3-scale's
 * `scaleLog()` (base 10) on generated positive domains. Expected values come from
 * d3-scale; the one deviation (a nice bound that overflows keeps its value, D-M3-8) is
 * encoded here from d3's own output.
 */
import { expect, test } from "bun:test";

import * as d3s from "d3-scale";

import { logLabels } from "../../src/engine/format.ts";
import { logLabelled, logNice, logScale, logTicks } from "../../src/engine/log.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

const UNITS: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

/** An en-US log label read back as a number: grouping, compact units, E notation, U+2212. */
function parseLabel(label: string): number {
  const s = label.replaceAll(",", "").replace(String.fromCharCode(0x2212), "-");
  const unit = UNITS[s.at(-1)!];
  return unit ? Number(s.slice(0, -1)) * unit : Number(s.replace("E", "e"));
}

/** d3's result, or undefined where d3 throws. */
function attempt<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch {
    return undefined;
  }
}

/** A positive domain from 5e-324 to 1.79e308: tiny, huge, narrow, wide, reversed, degenerate. */
function logDomain(r: () => number): [number, number] {
  const e = -300 + r() * 608;
  // Denormals too: a niced lower bound there underflows to 0 (D-M3-8 keeps the bound).
  const a =
    r() < 0.05
      ? 5e-324 * (r() < 0.5 ? 1 : 1 + Math.floor(r() * 1000))
      : Math.min(1.79e308, 10 ** e * (1 + r()));
  const kind = r();
  let b: number;
  // Exact k·10^i bounds, where the ticks' end-inclusion rules decide.
  if (r() < 0.1)
    return [
      (1 + Math.floor(r() * 9)) * 10 ** Math.floor(-20 + r() * 40),
      10 ** Math.floor(-20 + r() * 40),
    ];
  if (kind < 0.1) b = a;
  else if (kind < 0.4) b = a * (1 + r() * 10);
  else b = Math.min(1.79e308, a * 10 ** (r() * 40));
  return r() < 0.2 ? [b, a] : [a, b];
}

/** Ticks, labels, label selection and projection on one domain, against d3-scale. */
function checkDomain(d: [number, number], count: number, r: () => number, where: string): void {
  const ref = d3s.scaleLog().domain(d).range([0, 500]);

  const ticks = logTicks(d[0], d[1], count);
  // d3-array throws a RangeError on some denormal spans; we return no ticks there, as
  // the linear engine does, because data never throws.
  const want = attempt(() => ref.ticks(count)) ?? [];
  if (ticks.length !== want.length || ticks.some((t, i) => t !== want[i]))
    throw new Error(`ticks differ at ${where}: ${ticks.join()} vs ${want.join()}`);

  // Every label reads back as its tick (to the label's own precision for compact units).
  const labels = logLabels(want, logLabelled(d, want, count), "en-US");
  labels.forEach((l, i) => {
    if (l === "") return;
    const back = parseLabel(l);
    if (Math.abs(back - want[i]!) > Math.abs(want[i]!) * 1e-12)
      throw new Error(`label ${l} is not tick ${want[i]} at ${where}`);
  });

  const fmt = attempt(() => ref.tickFormat(count));
  if (fmt) {
    const labelled = logLabelled(d, want, count);
    want.forEach((t, i) => {
      if ((fmt(t) !== "") !== labelled[i])
        throw new Error(`label selection differs at ${where} tick ${t}`);
    });
  }

  const probes = Float64Array.from([
    d[0],
    d[1],
    Math.sqrt(d[0]) * Math.sqrt(d[1]),
    d[0] * (1 + r()),
    0,
    -1,
  ]);
  const out = new Float64Array(probes.length);
  logScale(d, [0, 500]).project(probes, out);
  probes.forEach((p, i) => {
    // The Scale contract: non-finite input projects to NaN.
    const exp = p > 0 && p < Infinity ? ref(p) : Number.NaN;
    if (!Object.is(out[i], exp) && !(Number.isNaN(out[i]!) && Number.isNaN(exp)))
      throw new Error(`projection differs at ${where} for ${p}: ${out[i]} vs ${exp}`);
  });
}

test(
  `log scale equals d3-scale on ${budget(2000, 1_000_000)} generated domains`,
  () => {
    const r = rng(0x109);
    for (let c = 0; c < budget(2000, 1_000_000); c++) {
      const d = logDomain(r);
      const count = Math.floor(r() * 51);
      const where = `case ${c}: domain ${d[0]}, ${d[1]} count ${count}`;
      const niced = d3s.scaleLog().domain(d).nice().domain() as [number, number];
      const expNice = niced.map((v, i) => (v > 0 && v < Infinity ? v : d[i]!)) as [number, number];
      const ours = logNice(d);
      if (ours[0] !== expNice[0] || ours[1] !== expNice[1])
        throw new Error(`nice differs at ${where}: ${ours.join()} vs ${expNice.join()}`);
      // Raw and niced domains: niced bounds are exact powers of ten, the tick edge cases.
      checkDomain(d, count, r, where);
      checkDomain(ours, count, r, `${where} (niced)`);
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);
