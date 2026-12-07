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
