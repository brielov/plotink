/**
 * V1 utc: the UTC engine against d3-time and d3-scale's scaleUtc. Expected values come
 * from d3 only.
 */
import { expect, test } from "bun:test";

import * as d3s from "d3-scale";
import * as d3t from "d3-time";

import { utcNice, utcTickInterval, utcTicks } from "../../src/engine/utc.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

const SEED = 0x7157;
const CASES = budget(2_000, 1_000_000);
const MS_SPANS = [1, 1e3, 6e4, 36e5, 864e5, 6048e5, 2592e6, 31536e6, 1.5768e13];

/** A time domain: spans from 1 ms to 500 years, often starting on a boundary. */
function timeDomain(r: () => number): [number, number] {
  const shape = r();
  // Boundaries: midnight, month or year starts, leap days, the epoch, far past and future.
  const year = Math.floor(r() * 2400) - 200;
  const base =
    shape < 0.3
      ? Date.UTC(year, Math.floor(r() * 12), r() < 0.2 ? 29 : 1)
      : shape < 0.35
        ? 0
        : Date.UTC(1970 + Math.floor(r() * 80), 0, 1) + Math.floor(r() * 31536e6);
  if (r() < 0.04) return [base, base];
  // Fractional ms (numbers on a utc scale): d3 truncates them through Date.
  if (r() < 0.1) return [base + r() * 0.999 - 0.5, base + 1 + r() * 5000.5];
  const unit = MS_SPANS[Math.floor(r() * MS_SPANS.length)]!;
  const span = Math.max(1, Math.round(unit * (0.2 + r() * 30)));
  const end = Math.min(8.64e15, base + span);
  return r() < 0.2 ? [end, base] : [base, end];
}

function list(a: readonly (number | Date)[]): string {
  return a.map((v) => String(+v)).join();
}

test(
  `utc engine equals d3 on ${CASES} generated domains`,
  () => {
    const r = rng(SEED);
    for (let c = 0; c < CASES; c++) {
      const [d0, d1] = timeDomain(r);
      const count = r() < 0.33 ? r() * 50 : Math.floor(r() * 51);
      const where = `seed ${SEED} case ${c}: domain [${d0}, ${d1}] count ${count}`;

      const ours = list(utcTicks(d0, d1, count));
      const theirs = list(d3t.utcTicks(new Date(d0), new Date(d1), count));
      if (ours !== theirs) throw new Error(`utcTicks differ at ${where}\n${ours}\n${theirs}`);

      const iv = utcTickInterval(Math.min(d0, d1), Math.max(d0, d1), count);
      const ref = d3t.utcTickInterval(
        new Date(Math.min(d0, d1)),
        new Date(Math.max(d0, d1)),
        count,
      );
      if ((iv === null) !== (ref === null)) throw new Error(`interval null differs at ${where}`);
      if (iv && ref) {
        const probe =
          Math.min(d0, d1) +
          Math.floor(r() * (Math.abs(d1 - d0) + 1)) +
          (r() < 0.3 ? r() - 0.5 : 0);
        const a = [iv.floor(probe), iv.ceil(probe), iv.offset(probe, 3), iv.offset(probe, -2)];
        const b = [
          +ref.floor(new Date(probe)),
          +ref.ceil(new Date(probe)),
          +ref.offset(new Date(probe), 3),
          +ref.offset(new Date(probe), -2),
        ];
        if (list(a) !== list(b))
          throw new Error(`interval ops differ at ${where} probe ${probe}\n${list(a)}\n${list(b)}`);
      }

      const niceCount = r() < 0.5 ? 10 : count;
      // scaleUtc rounds a numeric domain (d3-scale time.js); resolve() does the same first.
      const rd: [number, number] = [Math.round(d0), Math.round(d1)];
      const ourNice = list(utcNice(rd, niceCount));
      const theirNice = list(d3s.scaleUtc().domain(rd).nice(niceCount).domain());
      if (ourNice !== theirNice) {
        throw new Error(`nice(${niceCount}) differs at ${where}\n${ourNice}\n${theirNice}`);
      }
    }
  },
  LONG_TIMEOUT,
);

test("utc engine equals d3 at the edges of the Date range and on fixed cases", () => {
  const MAX = 8.64e15;
  const cases: [number, number, number][] = [
    [MAX - 5e3, MAX, 10],
    [-MAX, -MAX + 2e3, 10],
    [MAX - 31536e6 * 30, MAX, 5],
    [-MAX, -MAX + 31536e6 * 30, 5],
    [Date.UTC(2024, 0, 1), Date.UTC(2025, 0, 1), 0],
    [-0.4, 4472.3, 2], // fractional bounds near an interval midpoint: TimeClip decides
    [Date.UTC(2024, 1, 28), Date.UTC(2024, 2, 2), 10],
    [Date.UTC(2023, 11, 31, 23, 59, 59, 990), Date.UTC(2024, 0, 1, 0, 0, 0, 10), 10],
  ];
  for (const [d0, d1, count] of cases) {
    const where = `[${d0}, ${d1}] count ${count}`;
    const ours = list(utcTicks(d0, d1, count));
    const theirs = list(d3t.utcTicks(new Date(d0), new Date(d1), count));
    if (ours !== theirs) throw new Error(`utcTicks differ at ${where}\n${ours}\n${theirs}`);
    const iv = utcTickInterval(d0, d1, count);
    const ref = d3t.utcTickInterval(new Date(d0), new Date(d1), count);
    const mid = Math.floor((d0 + d1) / 2);
    if (
      list(iv ? [iv.floor(mid), iv.ceil(mid)] : []) !==
      list(ref ? [ref.floor(new Date(mid)), ref.ceil(new Date(mid))] : [])
    )
      throw new Error(`utcTickInterval differs at ${where}`);
    const rd: [number, number] = [Math.round(d0), Math.round(d1)];
    const ourNice = list(utcNice(rd, count || 10));
    const theirNice = list(
      d3s
        .scaleUtc()
        .domain(rd)
        .nice(count || 10)
        .domain(),
    );
    if (ourNice !== theirNice)
      throw new Error(`nice differs at ${where}\n${ourNice}\n${theirNice}`);
  }
});

test("utc ticks terminate where d3's filtered intervals loop forever (the Date range end)", () => {
  // d3.utcTicks never returns here: hour.every(6) filters past 8.64e15, where t is NaN.
  const MAX = 8.64e15;
  const ticks = utcTicks(MAX - 864e5 * 3, MAX, 10);
  expect(ticks.length).toBe(13);
  expect(ticks.every((t, i) => t <= MAX && (i === 0 || t > ticks[i - 1]!))).toBe(true);
});

test("utc ticks equal d3 when the target step is exactly an interval (bisect right)", () => {
  const start = Date.UTC(2026, 0, 1);
  for (const [span, count] of [
    [10 * 864e5, 10],
    [20 * 864e5, 10],
    [60 * 6e4, 4],
    [12 * 36e5, 4],
    [70 * 864e5, 10],
  ] as const) {
    const ours = utcTicks(start, start + span, count);
    const theirs = d3s
      .scaleUtc()
      .domain([start, start + span])
      .ticks(count)
      .map(Number);
    expect(ours).toEqual(theirs);
  }
});
