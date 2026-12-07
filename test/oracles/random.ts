/** Seeded generators shared by the oracle tests, so every failure is reproducible. */

/** mulberry32: a small, fast, seedable PRNG returning floats in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Number of cases for an oracle: the short budget, or the long one under CHARTS_SVG_LONG. */
export function budget(short: number, long: number): number {
  return process.env.CHARTS_SVG_LONG === "1" ? long : short;
}

/** A value spread over magnitudes 1e-300..1e308, with sign, or a few special shapes. */
export function magnitude(r: () => number): number {
  const shape = r();
  if (shape < 0.05) return 0;
  if (shape < 0.1) return Math.round((r() - 0.5) * 200);
  const exp = Math.floor(r() * 608) - 300;
  const sign = r() < 0.3 ? -1 : 1;
  return sign * Math.min(Number.MAX_VALUE, (1 + r() * 9) * Math.pow(10, exp));
}

/** A domain pair: ordinary, reversed, degenerate, tiny or huge spans. */
export function domain(r: () => number): [number, number] {
  const shape = r();
  if (shape < 0.05) {
    const v = magnitude(r);
    return [v, v];
  }
  if (shape < 0.4) {
    // An ordinary data range: an offset plus a span of a related magnitude.
    const base = (r() - 0.3) * Math.pow(10, Math.floor(r() * 12) - 3);
    const span = Math.pow(10, Math.floor(r() * 10) - 4) * (0.5 + r() * 9);
    return r() < 0.2 ? [base + span, base] : [base, base + span];
  }
  const a = magnitude(r);
  const b = magnitude(r);
  return [a, b];
}

/** Per-test timeout for oracle tests: bun's default 5 s is too short for the long budget. */
export const LONG_TIMEOUT = 600_000;
