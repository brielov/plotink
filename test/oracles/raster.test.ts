/**
 * V5, the raster oracle (architecture §Verification, amended in M4): resvg renders the path
 * of every point and the path of the points `thin` keeps, black on white (stroke 1.75; areas
 * filled), under the same fractional x translate a fitted left margin gives, at 1×.
 * - Lines: every dark pixel (< 128) of either image has a dark pixel within 1 px in the
 *   other, for all but 0.2% of the dark pixels.
 * - Areas: in every pixel column (under the same translate), the kept polyline's filled
 *   extent reaches the full one's within 0.5 px, against the neighbouring columns too, for
 *   all but 0.2% of the columns. Geometry, not raster: a dense noisy fill's extremes are
 *   hairline tips of faint coverage, which thinning renders as wider, darker tips (texture,
 *   M4 evidence in the plan's Amendments); its shape is what thinning must keep.
 * Grey-level differences (> 16 and > 64 levels, the spike's metric) are reported.
 */
import { expect, test } from "bun:test";

import { Resvg } from "@resvg/resvg-js";

import { areaPath, linePath } from "../../src/engine/curve.ts";
import type { Curve } from "../../src/engine/curve.ts";
import { thin } from "../../src/engine/thin.ts";
import { LONG_TIMEOUT, budget, rng } from "./random.ts";

const CURVES: Curve[] = ["linear", "monotone-x", "step-after"];

interface Case {
  width: number;
  height: number;
  px: Float64Array;
  pt: Float64Array;
  pb: Float64Array | undefined;
  curve: Curve;
  shift: number;
}

function makeCase(r: () => number): Case {
  const width = 200 + Math.floor(r() * 600);
  const height = 100 + Math.floor(r() * 200);
  const n = r() < 0.05 ? 100_000 : 2 * width + 1 + Math.floor(r() * 20_000);
  const shape = r();
  let v = 0;
  // Chart-like shapes: a random walk (prices), a trend with small noise, sparse spikes, and
  // a sine whose period is ≥ 8 px. Periods are in pixels, not samples: a signal faster than
  // a pixel is texture, not a line (I8 covers thinning's correctness on any data).
  const period = 8 + r() * 100;
  const raw = Array.from({ length: n }, (_, i) => {
    const x = (i / n) * width;
    if (shape < 0.35) return (v += r() - 0.5);
    if (shape < 0.6) return Math.sin(x / 60) + x / width + (r() - 0.5) * 0.05;
    if (shape < 0.8) return r() < 0.002 ? (r() - 0.5) * 20 : Math.sin(x / 40) * 0.2; // spikes
    return Math.sin((2 * Math.PI * x) / period);
  });
  const lo = Math.min(...raw.slice(0, 1e5));
  const hi = Math.max(...raw.slice(0, 1e5));
  const order = r();
  const gaps = r() < 0.3 ? r() * 0.01 : 0;
  const px = Float64Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * width;
    if (order < 0.6) return t;
    if (order < 0.8) return width - t;
    return r() * width; // shuffled
  });
  const pt = Float64Array.from(raw, (y) =>
    r() < gaps ? Number.NaN : 4 + ((hi - y) / (hi - lo || 1)) * (height - 8),
  );
  // A band's lower edge: the top at a varying distance plus its own noise, so thinning
  // that follows one edge only fails.
  const pb =
    r() < 0.3
      ? Float64Array.from(pt, (y, i) =>
          Math.min(height - 2, y + 15 + 10 * Math.sin(i / 500) + r() * 20),
        )
      : undefined;
  return {
    width,
    height,
    px,
    pt,
    pb,
    curve: CURVES[Math.floor(r() * 3)]!,
    shift: r(),
  };
}

function svg(c: Case, d: string, area: boolean): string {
  const paint = area ? 'fill="#000"' : 'fill="none" stroke="#000" stroke-width="1.75"';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c.width + 1} ${c.height}">` +
    `<rect width="100%" height="100%" fill="#fff"/>` +
    `<g transform="translate(${c.shift},0)"><path d="${d}" ${paint} stroke-linejoin="round" stroke-linecap="round"/></g></svg>`
  );
}

function pixels(source: string, zoom: number): Uint8Array {
  return new Resvg(source, { fitTo: { mode: "zoom", value: zoom } }).render().pixels;
}

/** Shares of all pixels whose largest channel difference exceeds 16 and 64 levels. */
function greyLevels(a: Uint8Array, b: Uint8Array): [number, number] {
  let over16 = 0;
  let over64 = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.abs(a[i]! - b[i]!);
    if (d > 16) over16++;
    if (d > 64) over64++;
  }
  return [over16 / (a.length / 4), over64 / (a.length / 4)];
}

const dark = (p: Uint8Array, w: number, x: number, y: number) =>
  x >= 0 && x < w && y >= 0 && p[(y * w + x) * 4]! < 128;

/** Share of dark pixels in either image with no dark pixel within 1 px in the other. */
function shapeMisses(a: Uint8Array, b: Uint8Array, w: number): number {
  const h = a.length / 4 / w;
  const near = (p: Uint8Array, x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (y + dy < h && dark(p, w, x + dx, y + dy)) return true;
    return false;
  };
  let ink = 0;
  let miss = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const da = dark(a, w, x, y);
      const db = dark(b, w, x, y);
      if (da || db) ink++;
      if ((da && !near(b, x, y)) || (db && !near(a, x, y))) miss++;
    }
  return ink === 0 ? 0 : miss / ink;
}

/** The filled extent of an area's polyline over [a, b), sampled along each segment. */
function extent(
  px: Float64Array,
  top: Float64Array,
  bottom: Float64Array,
  a: number,
  b: number,
): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i + 1 < px.length; i++) {
    const x0 = px[i]!;
    const x1 = px[i + 1]!;
    if (!Number.isFinite(top[i]! + top[i + 1]! + bottom[i]! + bottom[i + 1]!)) continue;
    if (Math.max(x0, x1) < a || Math.min(x0, x1) >= b) continue;
    for (let s = 0; s <= 16; s++) {
      const x = x0 + ((x1 - x0) * s) / 16;
      if (x < a || x >= b) continue;
      lo = Math.min(lo, top[i]! + ((top[i + 1]! - top[i]!) * s) / 16);
      hi = Math.max(hi, bottom[i]! + ((bottom[i + 1]! - bottom[i]!) * s) / 16);
    }
  }
  return [lo, hi];
}

/**
 * Areas: share of pixel columns (under the case's translate) whose filled extent in one
 * polyline reaches more than 0.5 px past the other's over the neighbouring columns. A
 * dense fill's extremes are hairline tips whose raster coverage is faint, so the raster
 * cannot judge the outline; the geometry can.
 */
function outlineMisses(c: Case, kept: [Float64Array, Float64Array, Float64Array]): number {
  const full: [Float64Array, Float64Array, Float64Array] = [c.px, c.pt, c.pb!];
  const column = (e: typeof full, x: number) => extent(...e, x - c.shift, x + 1 - c.shift);
  const reaches = (e: typeof full, f: typeof full, x: number) => {
    const [lo, hi] = column(e, x);
    if (lo > hi) return false;
    let top = Infinity;
    let bottom = -Infinity;
    for (let k = x - 1; k <= x + 1; k++) {
      const [l, h] = column(f, k);
      top = Math.min(top, l);
      bottom = Math.max(bottom, h);
    }
    return lo < top - 0.5 || hi > bottom + 0.5;
  };
  let miss = 0;
  for (let x = 0; x <= c.width; x++) if (reaches(full, kept, x) || reaches(kept, full, x)) miss++;
  return miss / (c.width + 1);
}

/** A case's points after `thin` (or a mutant), and the two paths: all points and kept. */
function paths(
  c: Case,
  thinner = thin,
): { full: string; thinned: string; kept: [Float64Array, Float64Array, Float64Array] } {
  const px = Float64Array.from(c.px);
  const pt = Float64Array.from(c.pt);
  const pb = c.pb ? Float64Array.from(c.pb) : new Float64Array(0);
  const m = thinner(px, c.pb ? [pt, pb] : [pt]);
  const kept: [Float64Array, Float64Array, Float64Array] = [
    px.subarray(0, m),
    pt.subarray(0, m),
    c.pb ? pb.subarray(0, m) : pb,
  ];
  if (c.pb)
    return {
      full: areaPath(c.curve, c.px, c.pt, c.pb),
      thinned: areaPath(c.curve, ...kept),
      kept,
    };
  return {
    full: linePath(c.curve, c.px, c.pt),
    thinned: linePath(c.curve, kept[0], kept[1]),
    kept,
  };
}

interface Result {
  /** Lines: shape misses; areas: outline misses. */
  miss: number;
  grey: [number, number];
}

function compare(c: Case, thinner = thin): Result {
  const { full, thinned, kept } = paths(c, thinner);
  const area = c.pb !== undefined;
  const a = pixels(svg(c, full, area), 1);
  const b = pixels(svg(c, thinned, area), 1);
  return {
    miss: area ? outlineMisses(c, kept) : shapeMisses(a, b, c.width + 1),
    grey: greyLevels(a, b),
  };
}

const LINE_LIMIT = 0.002;
const AREA_LIMIT = 0.002;

const total = budget(20, 500);
const parts = 5;
for (let part = 0; part < parts; part++) {
  test(
    `V5: thinned paths raster like the full ones (part ${part + 1} of ${parts}, ${total / parts} series)`,
    () => {
      const r = rng(0x55 + part);
      let worstGrey = 0;
      let worstGrey64 = 0;
      for (let c = 0; c < total / parts; c++) {
        const k = makeCase(r);
        const { miss, grey } = compare(k);
        worstGrey = Math.max(worstGrey, grey[0]);
        worstGrey64 = Math.max(worstGrey64, grey[1]);
        const limit = k.pb ? AREA_LIMIT : LINE_LIMIT;
        if (miss > limit) {
          const order =
            k.px[0]! < k.px[1]! ? "ascending" : k.px[0]! > k.px.at(-1)! ? "descending" : "shuffled";
          const what = `${k.curve} ${k.pb ? "area" : "line"}, ${order} x, n ${k.px.length}, width ${k.width}`;
          throw new Error(`part ${part} case ${c} (${what}): ${(miss * 100).toFixed(3)}% misses`);
        }
      }
      console.log(
        `V5 part ${part + 1}: worst grey-level share > 16 levels ${(worstGrey * 100).toFixed(2)}%, > 64 ${(worstGrey64 * 100).toFixed(2)}%`,
      );
      expect(true).toBe(true);
    },
    LONG_TIMEOUT,
  );
}

test("V5 is live: dropping argmin fails the line check; one edge fails the area check", () => {
  // Dips and peaks every 40 points (about 2 px): a rule without argmin loses the dips.
  const n = 6000;
  const width = 300;
  const height = 200;
  const px = Float64Array.from({ length: n }, (_, i) => (i / (n - 1)) * width);
  const pt = Float64Array.from({ length: n }, (_, i) =>
    i % 40 === 13 ? height - 50 : i % 40 === 27 ? 20 : 100 + Math.sin(i / 50) * 3,
  );
  const line: Case = { width, height, px, pt, pb: undefined, curve: "linear", shift: 0.37 };
  expect(compare(line).miss).toBeLessThanOrEqual(LINE_LIMIT);
  // First, last and argmax per column of the first edge only.
  const dropMin = (x: Float64Array, ys: readonly Float64Array[]) => {
    const y = ys[0]!;
    let w = 0;
    let i = 0;
    while (i < x.length) {
      const col = Math.floor(x[i]!);
      let j = i;
      let top = i;
      while (j < x.length && Math.floor(x[j]!) === col) {
        if (y[j]! > y[top]!) top = j;
        j++;
      }
      for (const k of [...new Set([i, top, j - 1])].sort((p, q) => p - q)) {
        x[w] = x[k]!;
        for (const e of ys) e[w] = e[k]!;
        w++;
      }
      i = j;
    }
    return w;
  };
  expect(compare(line, dropMin).miss).toBeGreaterThan(LINE_LIMIT);
  // An area whose bottom edge dips mid-column on its own: thinning on the top edge alone
  // loses the dips.
  const top = Float64Array.from({ length: n }, (_, i) => 60 + Math.sin(i / 300) * 10);
  const bottom = Float64Array.from({ length: n }, (_, i) => (i % 40 === 27 ? 190 : 120));
  const area: Case = { width, height, px, pt: top, pb: bottom, curve: "linear", shift: 0.37 };
  expect(compare(area).miss).toBeLessThanOrEqual(AREA_LIMIT);
  const topOnly = (x: Float64Array, ys: readonly Float64Array[]) => {
    const m = thin(x, [ys[0]!, Float64Array.from(ys[0]!)]);
    // Compact the bottom edge to the same kept indices, found by matching x.
    const keep = new Map<number, number>();
    for (let i = 0; i < px.length; i++) keep.set(px[i]!, i);
    for (let w = 0; w < m; w++) ys[1]![w] = bottom[keep.get(x[w]!)!]!;
    return m;
  };
  expect(compare(area, topOnly).miss).toBeGreaterThan(AREA_LIMIT);
});
