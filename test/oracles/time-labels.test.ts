/**
 * Time labels against Plot's rule, re-derived here from Plot 0.6's source
 * (`inferTimeFormat`, `formatTimeInterval`, `formatConditional`) on d3-time and
 * d3-time-format, with Plot's own strftime formats in en-US. Never from our code.
 */
import { expect, test } from "bun:test";

import * as d3t from "d3-time";
import * as d3f from "d3-time-format";

import { timeLabels } from "../../src/engine/time-format.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

const DAY = 864e5;
const SPANS = [500, 3e4, 6e5, 36e5, 864e5, 6048e5, 2592e6, 31536e6, 31536e7, 31536e8];

type Plot = { name: string; f1: (d: Date) => string; f2?: (d: Date) => string } | undefined;

function plotFormat(ticks: Date[]): Plot {
  const u = d3f.utcFormat;
  let step: number | undefined;
  for (let i = 1; i < ticks.length; i++) {
    const g = Math.abs(+ticks[i]! - +ticks[i - 1]!);
    if (step === undefined || g > step) step = g;
  }
  if ((step as number) < 1000) return { name: "millisecond", f1: u(".%L"), f2: u(":%M:%S") };
  const table: [string, d3t.TimeInterval, number][] = [
    ["year", d3t.utcYear, Infinity],
    ["month", d3t.utcMonth, Infinity],
    ["day", d3t.unixDay, 6 * 30 * DAY],
    ["hour", d3t.utcHour, 3 * DAY],
    ["minute", d3t.utcMinute, 6 * 36e5],
    ["second", d3t.utcSecond, 30 * 6e4],
  ];
  for (const [name, interval, max] of table) {
    if ((step as number) > max) break;
    if (name === "hour" && !step) break;
    if (ticks.every((d) => +interval.floor(d) >= +d)) {
      const f: Record<string, [string, string?]> = {
        year: ["%Y"],
        month: ["%b", "%Y"],
        day: ["%-d", "%b"],
        hour: ["%-I %p", "%b %-d"],
        // Deviation D-M2-2: Plot has ["%-I:%M", "%p"] and [":%S", "%-I:%M"]; Intl's en-US hour
        // and minute carry AM/PM, and minute ticks put the date on line 2.
        minute: ["%-I:%M %p", "%b %-d"],
        second: [":%S", "%-I:%M %p"],
      };
      const [a, b] = f[name]!;
      return { name, f1: u(a), f2: b ? u(b) : undefined };
    }
  }
  return undefined;
}

/** Plot's formatConditional for a bottom axis, returning the label's lines. */
function plotLabels(ticks: Date[]): { name: string; lines: string[][] } {
  const p = plotFormat(ticks);
  if (!p) return { name: "iso", lines: [] };
  const order = Math.sign(+ticks.at(-1)! - +ticks[0]!);
  return {
    name: p.name,
    lines: ticks.map((d, i) => {
      const f1 = p.f1(d);
      if (!p.f2) return [f1];
      const j = i - order;
      const f2 = p.f2(d);
      return i !== j && ticks[j] !== undefined && f2 === p.f2(ticks[j]!) ? [f1] : [f1, f2];
    }),
  };
}

test(
  `time labels follow Plot's rule on ${budget(2000, 100_000)} generated tick sets (en-US)`,
  () => {
    const r = rng(0x71e);
    for (let c = 0; c < budget(2000, 100_000); c++) {
      const start =
        Date.UTC(1900 + Math.floor(r() * 200), Math.floor(r() * 12), 1 + Math.floor(r() * 28)) +
        (r() < 0.5 ? 0 : Math.floor(r() * DAY));
      const span = SPANS[Math.floor(r() * SPANS.length)]! * (0.3 + r() * 5);
      const count = 1 + Math.floor(r() * 12);
      let ticks = d3t.utcTicks(new Date(start), new Date(start + span), count);
      if (r() < 0.2) ticks = ticks.reverse();
      if (r() < 0.1) ticks = ticks.slice(0, 1);
      if (ticks.length === 0) continue;
      const where = `case ${c}: ${ticks.map((d) => d.toISOString()).join(" ")}`;
      const want = plotLabels(ticks);
      const ours = timeLabels(ticks.map(Number), "en-US");
      if (want.name === "iso") {
        if (!ours.every((l, i) => l.length === 1 && l[0] === isoOf(ticks[i]!)))
          throw new Error(`iso fallback differs at ${where}: ${JSON.stringify(ours)}`);
        continue;
      }
      ours.forEach((l, i) => {
        // ICU separates AM/PM with U+202F; strftime with a space.
        const got = l.join("|").replace(new RegExp("\\u202f", "g"), " ");
        const exp = want.lines[i]!.join("|");
        if (got !== exp) throw new Error(`labels differ at ${where} tick ${i}: ${got} vs ${exp}`);
      });
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

test(
  "time labels follow Plot's step limits on explicit tick arrays near each limit",
  () => {
    // Ticks aligned to a unit but not to the next larger one, with the largest gap just
    // under, at or over Plot's limit for that unit (6 months, 3 days, 6 hours, 30 minutes).
    const r = rng(0x5734);
    const units: [number, number][] = [
      [DAY, 6 * 30 * DAY],
      [36e5, 3 * DAY],
      [6e4, 6 * 36e5],
      [1e3, 30 * 6e4],
    ];
    for (let c = 0; c < budget(2000, 100_000); c++) {
      const [unit, limit] = units[c % units.length]!;
      const base = Date.UTC(2000 + Math.floor(r() * 50), Math.floor(r() * 12), 2) + unit * 7;
      const gap = limit + unit * (Math.floor(r() * 3) - 1);
      const ticks = [new Date(base), new Date(base + unit * 3), new Date(base + unit * 3 + gap)];
      const want = plotLabels(ticks);
      const ours = timeLabels(ticks.map(Number), "en-US");
      const got = ours.map((l) => l.join("|").replace(new RegExp("\\u202f", "g"), " "));
      const exp =
        want.name === "iso" ? ticks.map((d) => isoOf(d)) : want.lines.map((l) => l.join("|"));
      if (got.join() !== exp.join())
        throw new Error(`case ${c} unit ${unit} gap ${gap}: ${got.join()} vs ${exp.join()}`);
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

/** isoformat's output, from Date#toISOString with the zero parts dropped. */
function isoOf(d: Date): string {
  return d
    .toISOString()
    .replace(/T00:00:00\.000Z$/, "")
    .replace(/:00\.000Z$/, "Z")
    .replace(/\.000Z$/, "Z");
}

test("time label goldens in es-AR", () => {
  const d = (...a: [number, number, number?, number?]) =>
    Date.UTC(a[0], a[1], a[2] ?? 1, a[3] ?? 0);
  expect(timeLabels([d(2024, 10), d(2024, 11), d(2025, 0), d(2025, 1)], "es-AR")).toEqual([
    ["nov", "2024"],
    ["dic"],
    ["ene", "2025"],
    ["feb"],
  ]);
  expect(timeLabels([d(2025, 1), d(2025, 0), d(2024, 11)], "es-AR")).toEqual([
    ["feb"],
    ["ene", "2025"],
    ["dic", "2024"],
  ]);
  expect(timeLabels([d(2010, 0), d(2015, 0), d(2020, 0)], "es-AR")).toEqual([
    ["2010"],
    ["2015"],
    ["2020"],
  ]);
  expect(timeLabels([d(2024, 0, 30), d(2024, 1, 1)], "es-AR")).toEqual([
    ["30", "ene"],
    ["1", "feb"],
  ]);
  const P = String.fromCharCode(0x20);
  const nb = (t: string) => t.replace(new RegExp("[\\u00a0\\u202f]", "g"), P);
  const h = (...a: number[]) => Date.UTC(a[0]!, a[1]!, a[2]!, a[3]!, a[4] ?? 0);
  // Hours across midnight and a year: line 2 is the date where it changes.
  const hours = timeLabels([h(2024, 11, 31, 18), h(2025, 0, 1, 0), h(2025, 0, 1, 6)], "es-AR");
  expect(hours.map((l) => l.map(nb))).toEqual([
    ["6 p. m.", "31 dic"],
    ["12 a. m.", "1 ene"],
    ["6 a. m."],
  ]);
  // Minutes across a year, and the same reversed (time order decides line 2).
  const mins = [h(2024, 11, 31, 23, 50), h(2024, 11, 31, 23, 55), h(2025, 0, 1, 0, 0)];
  expect(timeLabels(mins, "es-AR").map((l) => l.map(nb))).toEqual([
    ["11:50 p. m.", "31 dic"],
    ["11:55 p. m."],
    ["12:00 a. m.", "1 ene"],
  ]);
  expect(timeLabels([...mins].reverse(), "es-AR").map((l) => l.map(nb))).toEqual([
    ["12:00 a. m.", "1 ene"],
    ["11:55 p. m."],
    ["11:50 p. m.", "31 dic"],
  ]);
  expect(timeLabels([h(2024, 0, 1, 6), h(2024, 0, 1, 12)], "de-DE").map((l) => l.map(nb))).toEqual([
    ["06 Uhr", "1. Jan."],
    ["12 Uhr"],
  ]);
});

test("years before 1 use isoformat's signed years, so the axis stays in order", () => {
  const y = (n: number) => new Date(0).setUTCFullYear(n, 0, 1);
  expect(timeLabels([y(-400), y(-200), y(0), y(200), y(400)], "en-US")).toEqual([
    ["-000400"],
    ["-000200"],
    ["0000"],
    ["0200"],
    ["0400"],
  ]);
  const months = [new Date(0).setUTCFullYear(0, 11, 1), y(1)];
  expect(timeLabels(months, "en-US")).toEqual([
    ["Dec", "0000"],
    ["Jan", "0001"],
  ]);
  expect(timeLabels([y(2000), y(2010)], "en-US")).toEqual([["2000"], ["2010"]]);
  // A single tick on a non-boundary instant: no interval fits, so isoformat's string.
  expect(timeLabels([Date.UTC(2024, 0, 5, 13, 7, 22, 120)], "en-US")).toEqual([
    ["2024-01-05T13:07:22.120Z"],
  ]);
});
