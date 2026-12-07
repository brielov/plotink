/**
 * V1 curves: line and area path data equal d3-shape's (`line()` / `area()` with
 * `.defined()`, `.curve()` and `.digits(2)`), on generated inputs. Expected values come
 * from d3-shape, never from our emitters.
 */
import { expect, test } from "bun:test";

import * as d3 from "d3-shape";

import { areaPath, linePath } from "../../src/engine/curve.ts";
import type { Curve } from "../../src/engine/curve.ts";
import { defined } from "../../src/engine/scale.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

const CURVES: [Curve, d3.CurveFactory][] = [
  ["linear", d3.curveLinear],
  ["monotone-x", d3.curveMonotoneX],
  ["step-after", d3.curveStepAfter],
];

/** Projected-looking coordinates: random, flat, monotone runs, duplicate and reversed x, gaps. */
function points(r: () => number): { x: Float64Array; a: Float64Array; b: Float64Array } {
  const n = r() < 0.1 ? Math.floor(r() * 3) : 2 + Math.floor(r() * 60);
  const x = new Float64Array(n);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  const shape = Math.floor(r() * 6);
  const scale = [1, 100, 1e4, 1e8][Math.floor(r() * 4)]!;
  let xv = r() * scale;
  let yv = r() * scale;
  for (let i = 0; i < n; i++) {
    if (shape === 0) xv = r() * scale; // unsorted
    else if (shape === 1) xv += r() < 0.3 ? 0 : r() * scale * 0.1; // duplicate x
    else if (shape === 2) xv -= r() * scale * 0.1; // reversed
    else xv += r() * scale * 0.1;
    if (shape === 3) yv = 5; // flat
    else if (shape === 4) yv += r() * scale * 0.1; // monotone
    else yv = r() * scale;
    x[i] = xv;
    a[i] = r() < 0.08 ? Number.NaN : yv;
    b[i] = r() < 0.05 ? Number.NaN : yv - r() * scale * 0.2;
    if (r() < 0.02) a[i] = 2e9; // undefined by our 1e9 rule
    if (i > 0 && r() < 0.1) [x[i], a[i], b[i]] = [x[i - 1]!, a[i - 1]!, b[i - 1]!]; // coincident
  }
  return { x, a, b };
}

test(
  `curve paths equal d3-shape's on ${budget(2000, 1_000_000)} generated inputs per curve`,
  () => {
    const r = rng(0xc0e);
    for (let c = 0; c < budget(2000, 1_000_000); c++) {
      const { x, a, b } = points(r);
      const idx = [...x.keys()];
      for (const [name, factory] of CURVES) {
        const where = `case ${c} ${name}: x=${x.join()} a=${a.join()} b=${b.join()}`;
        const line = d3
          .line<number>()
          .defined((i) => defined(x[i]!) && defined(a[i]!))
          .x((i) => x[i]!)
          .y((i) => a[i]!)
          .curve(factory)
          .digits(2);
        const ours = linePath(name, x, a);
        if (ours !== (line(idx) ?? "")) throw new Error(`line differs at ${where}`);
        const area = d3
          .area<number>()
          .defined((i) => defined(x[i]!) && defined(a[i]!) && defined(b[i]!))
          .x((i) => x[i]!)
          .y1((i) => a[i]!)
          .y0((i) => b[i]!)
          .curve(factory)
          .digits(2);
        if (areaPath(name, x, a, b) !== (area(idx) ?? ""))
          throw new Error(`area differs at ${where}`);
      }
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

test(
  "I7: monotone-x control points stay within their segment's y-range (sorted x)",
  () => {
    const r = rng(0x17);
    const C = /C([-\d.e]+),([-\d.e]+),([-\d.e]+),([-\d.e]+),([-\d.e]+),([-\d.e]+)/g;
    for (let c = 0; c < budget(2000, 200_000); c++) {
      const n = 3 + Math.floor(r() * 40);
      const x = new Float64Array(n);
      const y = new Float64Array(n);
      let xv = 0;
      for (let i = 0; i < n; i++) {
        xv += 0.5 + r() * 20;
        x[i] = xv;
        y[i] = r() < 0.3 ? (y[i - 1] ?? 0) : r() * 500;
      }
      // The line, and an area's top edge (the same emitter entered with line = 0).
      const area = areaPath("monotone-x", x, y, new Float64Array(n).fill(600));
      // n ≥ 3: the top edge is M and C segments only; its first L starts the bottom edge.
      const d = c % 2 ? linePath("monotone-x", x, y) : area.slice(0, area.indexOf("L"));
      let prev: [number, number] | undefined = [
        Math.round(x[0]! * 100) / 100,
        Math.round(y[0]! * 100) / 100,
      ];
      for (const m of d.matchAll(C)) {
        const [, , y1, , y2, , y3] = m.map(Number);
        const lo = Math.min(prev![1], y3!) - 0.011;
        const hi = Math.max(prev![1], y3!) + 0.011;
        if (y1! < lo || y1! > hi || y2! < lo || y2! > hi)
          throw new Error(`case ${c}: control point leaves [${lo}, ${hi}] in ${d}`);
        prev = [0, y3!];
      }
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);
