import { expect, test } from "bun:test";

import { num } from "../src/svg/write.ts";

/** The reference: d3-path's digits(2) rounding as a double, printed by String. */
const reference = (v: number) => String(Math.round(v * 100) / 100);

test("num writes what String(Math.round(v × 100) / 100) writes, on every magnitude", () => {
  const edge = [
    0,
    -0,
    0.004,
    -0.004,
    0.005,
    -0.005,
    1.005,
    2.675,
    -2.675,
    0.07,
    -0.07,
    0.1,
    99.995,
    9.0072e13,
    1e13 + 0.07,
    1e15,
    1e21,
    5e-7,
    -0.01,
  ];
  for (const v of edge) expect(num(v)).toBe(reference(v));
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200_000; i++) {
    const v = (r() - 0.5) * 2 * 10 ** (r() * 18 - 3);
    if (num(v) !== reference(v)) throw new Error(`num(${v}) = ${num(v)}, want ${reference(v)}`);
  }
  expect(() => num(Number.NaN)).toThrow("internal error");
  expect(() => num(Infinity)).toThrow("internal error");
});

test("path data writes every coordinate as the reference does (the byte writer)", async () => {
  const { linePath, areaPath } = await import("../src/engine/curve.ts");
  const edge = [
    0,
    -0,
    0.004,
    -0.005,
    1.005,
    2.675,
    -2.675,
    99.995,
    21474836.47,
    21474836.48,
    -21474836.475,
    1e13 + 0.07,
    9.0072e13,
    5e-7,
  ];
  let s = 23;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Coordinates under the 1e9 limit (defined), at every magnitude, both signs.
  const values = [
    ...edge,
    ...Array.from({ length: 20_000 }, () => (r() - 0.5) * 2 * 10 ** (r() * 12 - 3)),
  ].filter((v) => Math.abs(v) < 1e9);
  const px = Float64Array.from(values, (_, i) => i);
  const py = Float64Array.from(values);
  const want = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${reference(i)},${reference(v)}`)
    .join("");
  expect(linePath("linear", px, py)).toBe(want);
  // The emitter path (moveTo/lineTo, closePath) on a two-point area of every value.
  for (const v of values.slice(0, 2000)) {
    const a = areaPath(
      "linear",
      Float64Array.of(0, 1),
      Float64Array.of(v, v),
      Float64Array.of(0, 0),
    );
    expect(a).toBe(`M0,${reference(v)}L1,${reference(v)}L1,0L0,0Z`);
  }
  expect(() => linePath("linear", Float64Array.of(0, 1), Float64Array.of(1, 2e9))).not.toThrow();
});
