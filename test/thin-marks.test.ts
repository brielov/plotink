/**
 * Thinning in the marks (M4 CP2): below the trigger nothing changes (milestone-3 goldens);
 * above it each mark's path is d3-shape's over the points the I8 reference keeps; scenario 6
 * (corrected): a 15-year span keeps ≤ 4 points per column whatever the sampling.
 */
import { expect, test } from "bun:test";

import * as d3 from "d3-shape";

import { fixtures } from "../gallery/fixtures.ts";
import { linearScale } from "../src/engine/linear.ts";
import { defined } from "../src/engine/scale.ts";
import { areaY, line, lineY, plot } from "../src/index.ts";
import type { RenderContext } from "../src/marks/mark.ts";
import { withoutDesc } from "./oracles/normalize.ts";
import { LONG_TIMEOUT, budget, rng } from "./oracles/random.ts";
import { reference } from "./oracles/thin-reference.ts";

const WIDTH = 600;
const HEIGHT = 200;

function ctx(x0: number, x1: number, y0: number, y1: number): RenderContext {
  return {
    x: linearScale([x0, x1], [0, WIDTH]),
    y: linearScale([y0, y1], [HEIGHT, 0]),
    width: WIDTH,
    height: HEIGHT,
    stretch: false,
    def: () => "url(#m)",
  };
}

const pathOf = (svg: string) => /\sd="([^"]*)"/.exec(svg)?.[1] ?? "";
const curves = [
  ["linear", d3.curveLinear],
  ["monotone-x", d3.curveMonotoneX],
  ["step-after", d3.curveStepAfter],
] as const;

test("below the trigger, every gallery fixture renders as at milestone-3", async () => {
  const want = (await Bun.file(`${import.meta.dir}/fixtures/m3-gallery.json`).json()) as Record<
    string,
    string
  >;
  // The 15-year sign-off fixtures (5,479 points) cross the trigger: they are meant to change.
  const thins = (title: string) => title.startsWith("sign-off: 15-year");
  for (const [title, svg] of fixtures) {
    const key = `fixtures: ${title}`;
    if (thins(title) || !(key in want)) continue;
    // Normalized (M5 CP2): the default description adds <desc>, which also changes def ids.
    expect(`${title} ${Bun.hash(withoutDesc(svg())).toString(36)}`).toBe(`${title} ${want[key]}`);
  }
});

test("trigger: n = 2 × width is milestone-3's output; one more point thins", async () => {
  const golden = (await Bun.file(`${import.meta.dir}/fixtures/trigger-m3.json`).json()) as {
    even: string;
    clustered: string;
  };
  const values = Array.from({ length: 400 }, (_, i) => Math.sin(i / 7) * 10 + Math.sin(i / 1.3));
  expect(plot({ width: 200, height: 50, stretch: true, marks: [lineY(values)] })).toBe(golden.even);
  // 400 points, the first five in column 0 with an interior non-extreme: unthinned at 2 × width
  // (a `≥` trigger would drop it), thinned with one more point.
  const clustered = (extra: number) => {
    const xs = [
      0,
      0.1,
      0.2,
      0.3,
      0.4,
      ...Array.from({ length: 395 + extra }, (_, i) => 1 + (i * 198) / (395 + extra)),
    ];
    const data = xs.map((x, i) => ({ x, y: i === 2 ? 0.5 : i % 2 }));
    return plot({
      width: 200,
      height: 50,
      stretch: true,
      x: { domain: [0, 200] },
      marks: [line(data, { x: "x", y: "y" })],
    });
  };
  expect(clustered(0)).toBe(golden.clustered);
  const vertices = (pathOf(clustered(1)).match(/[ML]/g) ?? []).length;
  expect(vertices).toBeLessThan(401);
});

function walk(r: () => number, n: number, gaps: number): number[] {
  let v = 0;
  return Array.from({ length: n }, () => (r() < gaps ? Number.NaN : (v += r() - 0.5)));
}

test(
  "mark wiring: lineY, line, areaY (y; y1 and y2) paths are d3's over the reference's points",
  () => {
    const r = rng(0x4ce);
    for (let c = 0; c < budget(40, 2000); c++) {
      const n = 2 * WIDTH + 1 + Math.floor(r() * 4000);
      const gaps = r() < 0.5 ? 0 : r() * 0.05;
      const ys = walk(r, n, gaps);
      const lows = ys.map((y) => y - 1 - r());
      const xs = Array.from({ length: n }, (_, i) => (r() < 0.2 ? r() * n : r() < 0.2 ? n - i : i));
      const k = ctx(0, n, -60, 60);
      const px = new Float64Array(n);
      const pt = new Float64Array(n);
      const pb = new Float64Array(n);
      k.x.project(Float64Array.from(xs), px);
      k.y.project(Float64Array.from(ys), pt);
      k.y.project(Float64Array.from(lows), pb);
      const zero = new Float64Array(1);
      k.y.project(zero, zero);
      const y0 = Math.min(Math.max(zero[0]!, 0), HEIGHT);
      const rows = xs.map((x, i) => ({ x, y: ys[i]!, lo: lows[i]! }));
      const one = reference([...px], [[...pt]]);
      const two = reference([...px], [[...pt], [...pb]]);
      const ok = (i: number) => defined(px[i]!) && defined(pt[i]!);
      for (const [name, curve] of curves) {
        const lineWant =
          d3
            .line<number>()
            .x((i) => px[i]!)
            .y((i) => pt[i]!)
            .defined(ok)
            .curve(curve)
            .digits(2)(one) ?? "";
        const where = `case ${c} ${name}, n ${n}`;
        expect(`${where} ${pathOf(line(rows, { x: "x", y: "y", curve: name }).render(k))}`).toBe(
          `${where} ${lineWant}`,
        );
        const areaWant =
          d3
            .area<number>()
            .x((i) => px[i]!)
            .y1((i) => pt[i]!)
            .y0(y0)
            .defined(ok)
            .curve(curve)
            .digits(2)(one) ?? "";
        expect(`${where} ${pathOf(areaY(rows, { x: "x", y: "y", curve: name }).render(k))}`).toBe(
          `${where} ${areaWant}`,
        );
        const bandWant =
          d3
            .area<number>()
            .x((i) => px[i]!)
            .y1((i) => pt[i]!)
            .y0((i) => pb[i]!)
            .defined((i) => ok(i) && defined(pb[i]!))
            .curve(curve)
            .digits(2)(two) ?? "";
        const band = areaY(rows, { x: "x", y1: "lo", y2: "y", curve: name }).render(k);
        expect(`${where} ${pathOf(band)}`).toBe(`${where} ${bandWant}`);
      }
      // lineY: x is the index.
      const ky = ctx(0, n - 1, -60, 60);
      const qx = new Float64Array(n);
      const qy = new Float64Array(n);
      ky.x.project(Float64Array.from(ys.keys()), qx);
      ky.y.project(Float64Array.from(ys), qy);
      const want =
        d3
          .line<number>()
          .x((i) => qx[i]!)
          .y((i) => qy[i]!)
          .defined((i) => defined(qx[i]!) && defined(qy[i]!))
          .digits(2)(reference([...qx], [[...qy]])) ?? "";
      expect(`case ${c} lineY ${pathOf(lineY(ys).render(ky))}`).toBe(`case ${c} lineY ${want}`);
    }
  },
  LONG_TIMEOUT,
);

test("the lineChart pair: the line's vertices are the area's top edge", () => {
  const r = rng(0x9a1);
  const n = 5000;
  const rows = walk(r, n, 0).map((y, x) => ({ x, y }));
  const k = ctx(0, n, -60, 60);
  const coords = (d: string) => [...d.matchAll(/[ML]([^MLZ]+)/g)].map((m) => m[1]!);
  const lineVertices = coords(pathOf(line(rows, { x: "x", y: "y" }).render(k)));
  const areaVertices = coords(pathOf(areaY(rows, { x: "x", y: "y" }).render(k)));
  expect(lineVertices.length).toBeLessThan(n / 2);
  expect(areaVertices.slice(0, lineVertices.length)).toEqual(lineVertices);
});

test("scenario 6: a 15-year span keeps ≤ 4 vertices per column, sampled daily or 4× a day", () => {
  const r = rng(0x56);
  const start = Date.UTC(2010, 0, 1);
  const series = (i: number) => 1000 + 200 * Math.sin(i / 30) + 50 * Math.sin(i / 3) + i / 10;
  for (const perDay of [1, 4]) {
    for (const shape of ["series", "walk"] as const) {
      const n = 5475 * perDay;
      let v = 1000;
      const marks = [0, 1, 2].map((k) =>
        line(
          Array.from({ length: n }, (_, i) => ({
            date: new Date(start + (i * 864e5) / perDay),
            y: (shape === "series" ? series(i / perDay) : (v += r() - 0.5)) + k * 40,
          })),
          { x: "date", y: "y" },
        ),
      );
      const svg = plot({ width: 800, height: 320, marks });
      const inner = /translate\(([\d.]+),/.exec(svg)!;
      const innerWidth = 800 - Number(inner[1]) - 16;
      const paths = [...svg.matchAll(/class="chart-line" d="([^"]*)"/g)].map((m) => m[1]!);
      expect(paths.length).toBe(3);
      for (const d of paths) {
        const vertices = (d.match(/[ML]/g) ?? []).length;
        expect(vertices).toBeLessThanOrEqual(4 * Math.ceil(innerWidth) + 1);
      }
    }
  }
});
