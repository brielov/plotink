/**
 * V4: every tick label lies inside the viewBox, labels on one axis are ≥ F/2 apart, and
 * boxes of different axes do not overlap (I6). Labels are parsed from the output and
 * re-measured with the chart's metrics under the plan's box model, never read from
 * resolve(). Liveness: the axes are not simply dropped where labels clearly fit.
 */
import { expect, test } from "bun:test";

import { measure, sans } from "../../src/engine/metrics.ts";
import { barY, line, lineY, plot } from "../../src/index.ts";
import type { PlotOptions } from "../../src/index.ts";
import { resolve } from "../../src/plot/resolve.ts";
import { LONG_TIMEOUT, budget, domain, rng } from "./random.ts";
import { assertWellFormed, parseXml } from "./xml.ts";

type Box = {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  axis: "x" | "y";
  row: number;
  tick: number;
};

/** The tick label boxes of an SVG, from its markup alone. */
function boxes(svg: string): {
  boxes: Box[];
  vb: [number, number];
  tx: number;
  ty: number;
  ih: number;
} {
  const nodes = parseXml(svg);
  const [, , W, H] = nodes[0]!.attributes.viewBox!.split(" ").map(Number);
  const g = nodes.find((n) => n.name === "g" && n.attributes.transform)!;
  const [tx, ty] = g.attributes.transform!.slice(10, -1).split(",").map(Number) as [number, number];
  const out: Box[] = [];
  let axis: "x" | "y" | undefined;
  let font = 0;
  let tick = -1;
  let ih = 0;
  for (const n of nodes) {
    const cls = n.attributes.class ?? "";
    if (cls.startsWith("chart-axis")) {
      axis = cls.endsWith("-x") ? "x" : "y";
      font = Number(n.attributes["font-size"]);
      continue;
    }
    if (n.name === "text" && cls === "chart-tick") {
      tick++;
      const x = Number(n.attributes.x);
      const y = Number(n.attributes.y);
      const w = measure(n.text ?? "", font, sans);
      if (axis === "y")
        out.push({ x0: x - w, x1: x, y0: y - font / 2, y1: y + font / 2, axis, row: 0, tick });
      else {
        ih = y - 8;
        out.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + font, axis: "x", row: 0, tick });
      }
    } else if (n.name === "tspan") {
      const x = Number(n.attributes.x);
      const w = measure(n.text ?? "", font, sans);
      const y = ih + 8 + font;
      out.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + font, axis: "x", row: 1, tick });
    }
  }
  return { boxes: out, vb: [W!, H!], tx, ty, ih };
}

const EPS = 1e-6;

function checkLayout(svg: string, font: number, where: string): Box[] {
  const { boxes: bs, vb, tx, ty, ih } = boxes(svg);
  // The plot is not inverted: x labels sit below a positive inner height, and y labels
  // (centred on their ticks) lie within it.
  if (bs.some((b) => b.axis === "x")) {
    if (!(ih > 0)) throw new Error(`inner height ${ih} at ${where}`);
    for (const b of bs)
      if (b.axis === "y" && ((b.y0 + b.y1) / 2 < -0.01 || (b.y0 + b.y1) / 2 > ih + 0.01))
        throw new Error(`y label outside the plot at ${where}`);
  }
  for (const b of bs) {
    // Containment in the viewBox, in root coordinates.
    if (
      b.x0 + tx < -0.01 ||
      b.x1 + tx > vb[0] + 0.01 ||
      b.y0 + ty < -0.01 ||
      b.y1 + ty > vb[1] + 0.01
    )
      throw new Error(`label outside the viewBox at ${where}: ${JSON.stringify(b)}`);
  }
  // Never a single label on an axis (degrade rule: under two, none).
  for (const axis of ["x", "y"] as const)
    if (bs.filter((b) => b.axis === axis && b.row === 0).length === 1)
      throw new Error(`a lone ${axis} label at ${where}`);
  // Same-axis gaps: y consecutive vertically; x per row, consecutive horizontally.
  const ys = bs.filter((b) => b.axis === "y").sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < ys.length; i++)
    if (ys[i]!.y0 - ys[i - 1]!.y1 < font / 2 - 0.02) throw new Error(`y gap at ${where}`);
  for (const row of [0, 1]) {
    const xs = bs.filter((b) => b.axis === "x" && b.row === row).sort((a, b) => a.x0 - b.x0);
    for (let i = 1; i < xs.length; i++)
      if (xs[i]!.x0 - xs[i - 1]!.x1 < font / 2 - 0.02)
        throw new Error(`x gap (row ${row}) at ${where}`);
  }
  // Boxes of different axes: no overlap of positive area.
  for (const a of bs.filter((b) => b.axis === "y"))
    for (const b of bs.filter((b) => b.axis === "x")) {
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ox > 0.02 + EPS && oy > 0.02 + EPS) throw new Error(`axes overlap at ${where}`);
    }
  return bs;
}

const DAY = 864e5;

function makeCase(r: () => number): { options: PlotOptions; liveness: boolean } {
  const font = r() < 0.6 ? 12.5 : 8 + Math.floor(r() * 17);
  const time = r() < 0.5;
  const xAxisOff = r() < 0.08;
  const yAxisOff = r() < 0.08;
  const margin =
    r() < 0.15
      ? { top: Math.floor(r() * 30), bottom: Math.floor(r() * 40), left: Math.floor(r() * 60) }
      : undefined;
  const minH = Math.max(margin?.top ?? 16, font / 2) + Math.max(margin?.bottom ?? 0, 14 + font) + 1;
  // From below the smallest width that renders (the 'no inner plot' error is skipped).
  const width = r() < 0.1 ? 20 + Math.floor(r() * 120) : 120 + Math.floor(r() * 1480);
  const height = Math.ceil(minH + (r() < 0.15 ? r() * 3 * font : r() * (800 - minH)));
  const n = 2 + Math.floor(r() * 400);
  const [lo, hi] = r() < 0.15 ? domain(r) : [r() * 1000 - 500, r() * 1e6];
  const ys = Array.from(
    { length: n },
    (_, i) => lo + ((hi - lo) * i) / (n - 1) + (r() - 0.5) * (hi - lo) * 0.1,
  );
  // Log scales: data ≤ 0 is missing; unlabelled minor ticks write no text (CP2).
  const yLog = r() < 0.25;
  let xLog = false;
  let band = false;
  let mark;
  let xMag = n;
  if (time) {
    const span = [6e4 * 30, 36e5 * 30, DAY * 20, DAY * 365, DAY * 365 * 15, DAY * 365 * 400][
      Math.floor(r() * 6)
    ]!;
    const start =
      r() < 0.05 ? 8.64e15 - span : Date.UTC(1950 + Math.floor(r() * 100), Math.floor(r() * 12), 1);
    const rows = ys.map((v, i) => ({ d: new Date(start + (span * i) / (n - 1)), v }));
    mark = line(rows, { x: "d", y: "v" });
  } else {
    const plain = r() < 0.7;
    const [x0, x1] = plain ? [0, n] : domain(r);
    // Liveness only judges plain index domains: generated extremes (1e-148, 1e300) have
    // labels that cannot fit at any width.
    xMag = plain ? n : Infinity;
    const rows = ys.map((v, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), v }));
    mark = r() < 0.5 ? lineY(ys) : line(rows, { x: "x", y: "v" });
    xLog = r() < 0.2;
    // Band axes: string or number keys, thinned labels at band centres.
    if (r() < 0.2) {
      const numeric = r() < 0.5;
      mark = barY(
        ys.map((v, i) => ({ k: numeric ? x0 + i * 7 : `key ${i}`, v })),
        { x: "k", y: "v" },
      );
      xLog = false;
      band = true;
    }
    if (mark.kind === "lineY") xMag = n;
  }
  const options: PlotOptions = {
    width,
    height,
    font: { size: font },
    locale: ["en-US", "es-AR", "de-DE"][Math.floor(r() * 3)],
    margin,
    x: {
      type: xLog ? "log" : undefined,
      axis: xAxisOff ? false : undefined,
      nice: r() < 0.3 ? true : undefined,
      inset: r() < 0.2 ? r() * 0.1 * width : undefined,
      // A random two-line tickFormat exercises the L = 2 path on any scale type.
      tickFormat:
        r() < 0.1 ? (_v: unknown, i: number) => (i % 2 ? `t${i}\nline ${i}` : `${i}`) : undefined,
    },
    y: {
      type: yLog ? "log" : undefined,
      axis: yAxisOff ? false : undefined,
      nice: r() < 0.5 ? true : undefined,
      inset: r() < 0.2 ? r() * 0.1 * height : undefined,
      // Explicit arrays (thinned by every k-th value), dense enough to need thinning.
      ticks:
        r() < 0.1
          ? ((k) =>
              Array.from({ length: k }, (_, i) => lo * (1 - i / (k - 1)) + hi * (i / (k - 1))))(
              2 + Math.floor(r() * 60),
            )
          : undefined,
    },
    marks: [mark],
  };
  // An inset the options-only check rejects is dropped: V4 checks layouts, not that error.
  for (let tries = 0; tries < 2; tries++) {
    try {
      resolve(options);
      break;
    } catch (e) {
      const axis = /charts-svg: ([xy])\.inset/.exec(String(e))?.[1] as "x" | "y" | undefined;
      if (axis === undefined) break; // the main loop owns every other error
      // Independently of resolve: the plan's least extents. A rejection below them is a bug.
      const top = Math.max(margin?.top ?? 16, yAxisOff ? 0 : font / 2);
      const room = yAxisOff ? 0 : font / 2;
      const bottom = Math.max(margin?.bottom ?? 0, xAxisOff ? room : 14 + 2 * font);
      const least =
        axis === "x"
          ? width - (yAxisOff ? (margin?.left ?? 0) : Math.max(0.4 * width, margin?.left ?? 0)) - 16
          : height - top - bottom;
      const inset = options[axis]!.inset!;
      if (2 * inset < least)
        throw new Error(`${axis}.inset ${inset} rejected under ${least}: ${String(e)}`);
      options[axis] = { ...options[axis], inset: undefined };
    }
  }

  const iwRough = width - 0.4 * width - 16;
  // Degrade (IH < 2F) legitimately drops the axis; liveness is for charts with room.
  const roomy = height - 16 - (14 + 2 * font) >= 2 * font;
  const liveness =
    roomy &&
    !xLog &&
    !band &&
    !xAxisOff &&
    !margin &&
    font <= 16 &&
    iwRough >= 400 &&
    xMag <= 1e15 &&
    Math.abs(lo) <= 1e15 &&
    Math.abs(hi) <= 1e15;
  return { options, liveness };
}

test(
  `V4: ${budget(500, 50_000)} generated charts keep labels inside, apart and alive`,
  () => {
    const r = rng(0x1a4);
    for (let c = 0; c < budget(500, 50_000); c++) {
      const { options, liveness } = makeCase(r);
      const where = `case ${c}: ${JSON.stringify({ ...options, marks: undefined })}`;
      let svg: string;
      try {
        svg = plot(options);
      } catch (e) {
        if (e instanceof RangeError && e.message.includes("no inner plot")) continue;
        throw new Error(`threw at ${where}: ${String(e)}`);
      }
      if (svg === "") continue;
      assertWellFormed(svg);
      if (/NaN|Infinity/.test(svg)) throw new Error(`I5 at ${where}`);
      const bs = checkLayout(svg, options.font!.size!, where);
      if (liveness && bs.filter((b) => b.axis === "x" && b.row === 0).length < 2)
        throw new Error(`liveness: fewer than 2 x labels at ${where}`);
    }
    expect(true).toBe(true);
  },
  LONG_TIMEOUT,
);

test("liveness at the Goal's sizes: a 1-year and a 15-year daily series show ≥ 3 labels per axis", () => {
  for (const years of [1, 15]) {
    const rows = Array.from({ length: 365 * years }, (_, i) => ({
      date: new Date(Date.UTC(2010, 0, 1) + i * DAY),
      sell: 1000 + 300 * Math.sin(i / 40) + i * 0.3,
    }));
    for (const [width, height] of [
      [360, 240],
      [560, 280],
      [800, 320],
    ] as const)
      for (const locale of ["en-US", "es-AR"]) {
        const svg = plot({ width, height, locale, marks: [line(rows, { x: "date", y: "sell" })] });
        const bs = checkLayout(svg, 12.5, `${years}y ${width}x${height} ${locale}`);
        const x = bs.filter((b) => b.axis === "x" && b.row === 0).length;
        const y = bs.filter((b) => b.axis === "y").length;
        if (x < 3 || y < 3)
          throw new Error(`${years}y ${width}x${height} ${locale}: x ${x}, y ${y}`);
      }
  }
});
